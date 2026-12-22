import { parseScore as rawParseScore, type ScoreV2 } from "vextab/parse";
import { accompanimentChannels, authoredBandParts } from "../band.ts";
import type { Piece, ScoreEvent, Track } from "../music.ts";
import { resolvePerformerIdentity } from "../performer.ts";
import type { MoppetVoice } from "../voices.ts";
import { fracBeats, snap, vexPitchToMidi } from "./helpers.ts";

export const parseScore = (source: string): ScoreV2 => rawParseScore(source, { capacity: "large" });

export interface VexTabPartOption {
  readonly id: string;
  readonly label: string;
  readonly kind: "conductor" | "singer" | "band" | "drums";
}

export function listVexTabParts(piece: Piece, voices: readonly MoppetVoice[], studio404 = true): VexTabPartOption[] {
  const out: VexTabPartOption[] = [{ id: "conductor", label: "Conductor", kind: "conductor" }];
  for (const tr of piece.tracks) {
    if (!tr.events.length) continue;
    const v = voices.find((x) => x.id === tr.id);
    out.push({ id: tr.id, label: v ? resolvePerformerIdentity(v, studio404, piece.title).name : tr.id, kind: "singer" });
  }
  const band = authoredBandParts(piece);
  if (band.some((b) => b.id !== "drums" && b.notes.length > 0) || (piece.pluck?.length ?? 0) > 0) {
    out.push({ id: "band", label: "Keys / Bass", kind: "band" });
  }
  if ((piece.beat?.notes?.length ?? 0) > 0 || band.some((b) => b.id === "drums" && b.notes.length > 0) || accompanimentChannels(piece).drumNotes.length > 0) {
    out.push({ id: "drums", label: "Drums", kind: "drums" });
  }
  return out;
}

export function applyVexTabToPiece(source: string, basePiece: Piece): { piece: Piece; score: ScoreV2 } {
  const score = parseScore(source);
  const nextMeter = score.meter || basePiece.meter;
  const barBeats = fracBeats(nextMeter || "4/4");
  const tracks: Track[] = basePiece.tracks.map((tr) => {
    const voice = score.parts.find((p) => p.id === tr.id && p.kind === "staff")?.staves[0]?.voices[0];
    if (!voice) return tr;
    const events: ScoreEvent[] = [];
    const words: string[] = [];
    for (const ev of voice.events) {
      if (ev.kind !== "attack" || !ev.heads.length || !("pitch" in ev.heads[0]!)) continue;
      const beat = (ev.bar - 1) * barBeats + fracBeats(ev.at);
      const beats = fracBeats(ev.duration);
      const head = ev.heads[0]!;
      const midi = vexPitchToMidi(head.pitch);
      const prev = events[events.length - 1];
      if (head.marks.some((m) => m.kind === "tie") && prev && prev.midi === midi && Math.abs(prev.beat + prev.beats - beat) < 0.05) {
        prev.beats = snap(prev.beats + beats);
        continue;
      }
      const lyr = ev.marks.find((m) => m.kind === "lyric");
      const text = lyr && lyr.kind === "lyric" ? lyr.text : "";
      if (text) words.push(lyr && lyr.kind === "lyric" && lyr.hyphen ? `${text}-` : text);
      events.push({ beat: snap(beat), beats: snap(beats), midi, text: text || "la" });
    }
    const phrase = words.join(" ").replace(/-\s+/g, "");
    return { ...tr, events, phrases: phrase ? [phrase] : tr.phrases };
  });
  return {
    score,
    piece: { ...basePiece, bpm: score.playback?.tempo ?? basePiece.bpm, ...(nextMeter ? { meter: nextMeter } : {}), beats: Math.max(basePiece.beats, score.measureCount * barBeats), tracks },
  };
}
