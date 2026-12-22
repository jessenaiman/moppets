import { BAND_SETUP, type BandId } from "../band.ts";
import { loadPiece } from "../ensemble.ts";
import { withAddedLyrics } from "../midi.ts";
import { noteName } from "../music.ts";
import { sungSyllables } from "../plan.ts";
import type { MoppetState, StoreGet, StoreSet } from "./types.ts";

type RecordInput = Parameters<MoppetState["recordNote"]>[0];
type RecordResult = ReturnType<MoppetState["recordNote"]>;

function resolveSyllable(raw?: string): string {
  const clean = (raw ?? "la").trim() || "la";
  const syls = sungSyllables(clean);
  return syls.length === 1 && !syls[0]!.melisma ? clean : "la";
}

function recordBandNote(get: StoreGet, set: StoreSet, bandId: BandId, beat: number, midi: number, beats: number, vel: number): RecordResult {
  const cur = get().piece;
  const spec = BAND_SETUP[bandId];
  const piece = structuredClone(cur);
  const band = piece.band ? [...piece.band] : [];
  let part = band.find((b) => b.id === bandId);
  if (!part) {
    part = { id: bandId, channel: spec.channel, program: spec.program, notes: [] };
    band.push(part);
  }
  const existingIdx = part.notes.findIndex((n) => Math.abs(n.beat - beat) < 1e-4 && n.midi === midi);
  if (existingIdx >= 0) part.notes[existingIdx] = { beat, beats, midi, vel };
  else part.notes.push({ beat, beats, midi, vel });
  part.notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
  piece.band = band;
  piece.beats = Math.max(piece.beats, Math.ceil((beat + beats) / 4) * 4);
  const trackId = `band:${bandId}`;
  set({ piece, status: `Recorded GM ${spec.name} · ${noteName(midi, cur.key, cur.mode)} @ beat ${beat.toFixed(2)}` });
  return { ok: true, trackId, beat, midi, beats };
}

function recordVocalNote(get: StoreGet, set: StoreSet, trackId: string, beat: number, midi: number, beats: number, lyricRaw?: string): RecordResult {
  const cur = get().piece;
  const target = cur.tracks.find((t) => t.id === trackId) ?? cur.tracks[0];
  if (!target) return { ok: false, trackId, beat, midi, beats, error: "No vocal track available." };
  const lyric = resolveSyllable(lyricRaw);
  const events = target.events.filter((e) => Math.abs(e.beat - beat) >= 1e-4).map((e) => ({ ...e }));
  const insertAt = events.findIndex((e) => e.beat > beat);
  const idx = insertAt < 0 ? events.length : insertAt;
  const prev = events[idx - 1];
  if (prev && prev.beat + prev.beats > beat) prev.beats = Math.max(0.125, beat - prev.beat);
  const next = events[idx];
  const clampedBeats = next ? Math.max(0.125, Math.min(beats, next.beat - beat)) : beats;
  events.splice(idx, 0, { beat, beats: clampedBeats, midi, text: lyric, added: true });
  const piece = {
    ...cur,
    beats: Math.max(cur.beats, Math.ceil((beat + clampedBeats) / 4) * 4),
    tracks: cur.tracks.map((t) => (t.id === target.id ? withAddedLyrics({ ...t, events }) : t)),
  };
  set({ piece, status: `Recorded ${target.id} “${lyric}” · ${noteName(midi, cur.key, cur.mode)} @ beat ${beat.toFixed(2)}` });
  loadPiece(piece);
  return { ok: true, trackId: target.id, beat, midi, beats: clampedBeats };
}

export function recordNoteImpl(get: StoreGet, set: StoreSet, input: RecordInput): RecordResult {
  if (!Number.isFinite(input.beat) || !Number.isFinite(input.midi)) {
    return { ok: false, trackId: input.trackId, beat: 0, midi: 60, beats: 0.5, error: "Invalid beat or pitch." };
  }
  const step = input.quantize ?? 0.25;
  const beat = Math.max(0, Number((step > 0 ? Math.round(input.beat / step) * step : input.beat).toFixed(4)));
  const midi = Math.max(0, Math.min(127, Math.round(input.midi)));
  const beats = Number(Math.max(0.25, input.beats ?? 0.5).toFixed(4));
  const vel = Math.max(1, Math.min(127, Math.round(input.vel ?? 96)));
  const rawBandId = input.trackId.startsWith("band:") ? input.trackId.slice(5) : null;
  if (rawBandId && rawBandId in BAND_SETUP) {
    return recordBandNote(get, set, rawBandId as BandId, beat, midi, beats, vel);
  }
  if (!get().piece.tracks.some((t) => t.id === input.trackId) && input.trackId in BAND_SETUP) {
    return recordBandNote(get, set, input.trackId as BandId, beat, midi, beats, vel);
  }
  return recordVocalNote(get, set, input.trackId, beat, midi, beats, input.lyric);
}
