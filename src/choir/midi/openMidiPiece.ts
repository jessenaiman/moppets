import type { Lang } from "@chimera/wasm/types.ts";
import type { Piece, ScoreEvent, Track } from "../musicTypes.ts";
import { BAND_SETUP, type BandId, type BandPart } from "../band.ts";
import { fitSyllablesToMidiNotes, monophonizeMidiNotes, splitLyricsSafe } from "./fitLyrics.ts";
import { scoreFromMidi } from "./scoreFromMidi.ts";
import { BAND_TRACK_RE, normTrackId, type MidiFileData, type MidiTrackIn } from "./types.ts";

interface CastSpec {
  id: string;
  register: [number, number];
  pad?: string;
}

function inferBandId(t: MidiTrackIn): BandId | null {
  const pgm = t.program;
  if (pgm === undefined) return null;
  if (pgm >= 32 && pgm <= 39) return "bass";
  if (pgm >= 24 && pgm <= 31) return "guitar";
  if (pgm >= 8 && pgm <= 15) return "xylophone";
  if (pgm >= 80 && pgm <= 95) return "arp";
  return t.channel !== undefined && t.channel >= 10 ? "keys" : null;
}

function classifyTracks(basePiece: Piece, file: MidiFileData, knownCast: Set<string>) {
  const beatTracks = file.tracks.filter((t) => t.name.trim().startsWith("beatbox "));
  const beatHits = beatTracks
    .flatMap((t) => t.notes.map((n) => ({ ...n, id: t.name.trim().slice(8), vel: n.vel ?? 96 })))
    .sort((a, b) => a.beat - b.beat);
  const band: BandPart[] = [];
  const vocalMidiTracks: MidiTrackIn[] = [];
  for (const t of file.tracks) {
    if (!t.notes.length || beatTracks.includes(t)) continue;
    const bm = BAND_TRACK_RE.exec(t.name.trim());
    if (bm) {
      const id = bm[1]!.toLowerCase() as BandId;
      band.push({ id, program: t.program ?? BAND_SETUP[id].program, channel: t.channel ?? BAND_SETUP[id].channel, notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 80 })) });
      continue;
    }
    if (t.channel === 9) {
      band.push({ id: "drums", program: 0, channel: 9, notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85 })) });
      continue;
    }
    const idGuess = normTrackId(t.name, true);
    const bandId = !knownCast.has(idGuess) && !basePiece.tracks.some((bt) => bt.id === idGuess) ? inferBandId(t) : null;
    if (bandId) {
      band.push({ id: bandId, program: t.program!, channel: t.channel ?? BAND_SETUP[bandId].channel, notes: t.notes.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 80 })) });
      continue;
    }
    vocalMidiTracks.push(t);
  }
  return { beatHits, band, vocalMidiTracks };
}

function pickVoiceForPitch(castIds: readonly CastSpec[], usedCast: Set<string>, notes: MidiTrackIn["notes"]): string {
  const mean = notes.reduce((s, n) => s + n.midi, 0) / Math.max(1, notes.length);
  const avail = castIds.filter((c) => !usedCast.has(c.id));
  const pool = avail.length ? avail : castIds;
  return (
    pool
      .slice()
      .sort((a, b) => Math.abs((a.register[0] + a.register[1]) / 2 - mean) - Math.abs((b.register[0] + b.register[1]) / 2 - mean))[0]?.id ?? "tabby"
  );
}

function buildVocalEvents(mono: ReturnType<typeof monophonizeMidiNotes>, padWord: string, lang: Lang): ScoreEvent[] {
  if (!mono.some((n) => Boolean(n.lyric?.trim()))) {
    return mono.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: padWord }));
  }
  if (mono.every((n) => Boolean(n.lyric?.trim()))) {
    return mono.map((n, idx) => {
      const raw = n.lyric!.trim().replace(/^-+$|^~+$/, "~");
      if (raw === "~") return { beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: idx > 0 ? "~" : padWord };
      const cleaned = raw.replace(/[-_]+$/g, "").trim();
      const syls = splitLyricsSafe(cleaned, lang);
      return { beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: syls.length === 1 ? (syls[0]!.text || cleaned) : (syls[0]?.text || padWord) };
    });
  }
  const joined = mono.map((n) => n.lyric?.trim() ?? "").filter(Boolean).join(" ");
  return fitSyllablesToMidiNotes(splitLyricsSafe(joined, lang), mono, padWord);
}

function buildVocalTrack(
  m: MidiTrackIn,
  basePiece: Piece,
  file: MidiFileData,
  castIds: readonly CastSpec[],
  knownCast: Set<string>,
  usedCast: Set<string>,
): Track | null {
  const mono = monophonizeMidiNotes(m.notes);
  if (!mono.length) return null;
  const rawId = normTrackId(m.name, true);
  const baseMatch = basePiece.tracks.find((bt) => bt.id === rawId && !usedCast.has(bt.id));
  const voiceId = baseMatch ? baseMatch.id : knownCast.has(rawId) && !usedCast.has(rawId) ? rawId : pickVoiceForPitch(castIds, usedCast, mono);
  usedCast.add(voiceId);
  const hasExternalLyrics = Boolean(baseMatch) && !m.hasAddedMarker && mono.some((n) => Boolean(n.lyric?.trim()) && !baseMatch!.events.some((be) => be.text === n.lyric));
  if (baseMatch && !hasExternalLyrics) {
    const fitted = scoreFromMidi({ ...basePiece, tracks: [baseMatch] }, { ...file, tracks: [m] });
    if (fitted.piece.tracks[0]) return fitted.piece.tracks[0];
  }
  const events = buildVocalEvents(mono, castIds.find((c) => c.id === voiceId)?.pad ?? "la", basePiece.lang ?? "en");
  return {
    id: voiceId,
    channel: m.channel,
    program: m.program,
    ...(m.expression ? { midiExpression: m.expression } : {}),
    events,
    phrases: events.filter((e) => e.text !== "~" && e.text !== "-").map((e) => e.text),
  };
}

/**
 * Open any Standard MIDI File (`Load .MID`) so every channel/track with notes loads into CHIMERA
 * stems — whether edited from the current song or an external `.mid` with multilingual `FF 05` lyrics.
 */
export function openMidiPiece(
  basePiece: Piece,
  file: MidiFileData,
  castIds: readonly CastSpec[],
  fileName?: string,
): { piece: Piece; summary: string } {
  const knownCast = new Set(castIds.map((c) => c.id));
  const { beatHits, band, vocalMidiTracks } = classifyTracks(basePiece, file, knownCast);
  const usedCast = new Set<string>();
  const builtTracks: Track[] = [];
  for (const m of vocalMidiTracks) {
    const track = buildVocalTrack(m, basePiece, file, castIds, knownCast, usedCast);
    if (track) builtTracks.push(track);
  }
  const loadedLabels = builtTracks.map((t) => t.id);
  const tracks = builtTracks.length ? builtTracks : basePiece.tracks;
  const end = Math.max(4, ...tracks.flatMap((t) => t.events.map((n) => n.beat + n.beats)), ...band.flatMap((b) => b.notes.map((n) => n.beat + n.beats)), ...beatHits.map((n) => n.beat + n.beats));
  const cleanTitle = fileName ? fileName.replace(/\.(mid|midi)$/i, "") : undefined;
  const title = cleanTitle && !builtTracks.some((t) => basePiece.tracks.some((bt) => bt.id === t.id))
    ? cleanTitle.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : basePiece.title;
  const piece: Piece = {
    ...basePiece,
    title,
    midiFile: fileName ? `songs/${fileName.replace(/^songs\//, "")}` : basePiece.midiFile,
    midiNotice: undefined,
    bpm: file.bpm ? Math.max(30, Math.min(240, Math.round(file.bpm * 100) / 100)) : basePiece.bpm,
    beats: Math.ceil(end),
    meter: file.meters?.length ? (file.meters.find((m) => m.beat === 0)?.signature ?? "4/4") : basePiece.meter,
    meterChanges: file.meters?.length ? file.meters.filter((m) => m.beat > 0) : basePiece.meterChanges,
    tracks,
    stage: builtTracks.length ? [...new Set(builtTracks.map((t) => t.id)), ...(band.length ? ["band"] : [])] : basePiece.stage,
    band: band.length ? band : basePiece.band,
    ...(beatHits.length ? { beat: { text: basePiece.beat?.text ?? "", swing: basePiece.beat?.swing ?? 0, notes: beatHits } } : {}),
  };
  const summaryParts = [
    ...(loadedLabels.length ? [`vocals: ${loadedLabels.join(", ")}`] : []),
    ...(band.length ? [`MIDI channels: ${band.map((b) => b.id).join(", ")}`] : []),
    ...(beatHits.length ? ["beatbox"] : []),
  ].join(" · ");
  return { piece, summary: `Loaded ${fileName ?? "MIDI"} (${summaryParts || "no notes"}).` };
}
