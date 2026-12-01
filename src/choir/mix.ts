/** Mix-bus arithmetic shared by the live mixer worklet and WAV export, so a download is what was heard. */
import { VocalBus, vocalPans } from "./vocalBus.ts";
import type { Piece } from "./music.ts";
import { accompanimentChannels, BAND_SETUP } from "./band.ts";

export const hasAccompaniment = (piece: Piece) => {
  const ch = accompanimentChannels(piece);
  return ch.vocalLanes.length > 0 || ch.drumNotes.length > 0;
};
export const BAND_LEVEL = 0.42;

/** Direct healthy bus gain (no artificial -9 dB cut); the VocalBus peak limiter catches chorus peaks. */
export const BUS_GAIN = 0.85;
/** Stems beyond the singers and MIDI accompaniment channels: the beatbox, then each cameo creature. */
export function extraStems(piece: Piece): string[] {
  return [...(piece.beat ? ["beat"] : []), ...[...new Set((piece.cameos ?? []).map((c) => c.creature))]];
}

function channelStemGains(piece: Piece): number[] {
  const { vocalLanes, drumNotes } = accompanimentChannels(piece);
  const scale = piece.title === "Found Things" ? 0.85 : 1;
  const out = vocalLanes.map((l) => (l.gain * scale) / BUS_GAIN);
  if (drumNotes.length > 0) out.push((BAND_SETUP.drums.gain * scale) / BUS_GAIN);
  return out;
}

/** Each stem's level for a piece (voices by id, then MIDI accompaniment channels, then beat/creatures). */
export function pieceGains(piece: Piece, sampleRate: number, chorusAtSeconds: number, levels: Record<string, number>): { gains: number[]; section?: GainSection } {
  const solo = piece.kind === "intro" || piece.kind === "solo" || piece.kind === "skit";
  const lyricTracks = piece.tracks.filter((t) => t.events.some((e) => e.line !== undefined));
  const padTracks = piece.tracks.filter((t) => t.events.length > 0 && t.events.every((e) => e.line === undefined));
  const lyricCount = Math.max(1, lyricTracks.length);
  const coLeadScale = solo || lyricCount <= 1 ? 1.02 : lyricCount === 2 ? 0.86 : Math.max(0.68, 0.96 / Math.pow(lyricCount, 0.2));
  const padScale = 0.56 / Math.sqrt(Math.max(1, padTracks.length));
  const resolvedLeadId = piece.lead ?? (lyricTracks.length === 1 ? lyricTracks[0]!.id : undefined);

  const gains = piece.tracks.map((t) => {
    const base = levels[t.id] ?? 1;
    if (!t.events.length) return base * coLeadScale;
    const isPadOnly = t.events.every((e) => e.line === undefined);
    if (isPadOnly) return base * padScale;
    if (!solo && piece.kind !== "round" && t.id === resolvedLeadId) {
      // Keep the lead singer unmistakably out in front of choir pads and MIDI accompaniment.
      return base * 1.18;
    }
    return base * coLeadScale;
  });
  const accGains = channelStemGains(piece);
  gains.push(...accGains);
  const extras = extraStems(piece);
  for (const e of extras) gains.push(e === "beat" ? 0.14 : 0.4);
  const singers = piece.stage?.filter((id) => id !== "band");
  if (piece.kind === "motesong" && singers && singers.length >= 1 && singers.length <= 2 &&
      singers.length === piece.tracks.length && piece.tracks.every((track) => singers.includes(track.id))) {
    for (let i = 0; i < piece.tracks.length; i++) gains[i] *= 1.1;
  }
  let section: GainSection | undefined;
  if (piece.kind === "intro") {
    section = {
      frame: Math.floor((chorusAtSeconds - 0.25) * sampleRate),
      gains: [
        ...piece.tracks.map((t) => 0.42 * (levels[t.id] ?? 1)),
        ...accGains,
        ...extras.map((e) => (e === "beat" ? 0.24 : 0.4)),
      ],
    };
  }
  return { gains, section };
}

/** A planned level change (the introduction's solo verses are louder than its massed chorus). */
export interface GainSection {
  frame: number;
  gains: number[];
}
/** Voices enter the stereo vocal strip. Instrumental MIDI channels, beat and cameo stems join at the limiter. */
export function mixStems(stems: readonly Float32Array[], gains: readonly number[], frames: number,
  voiceCount: number, rate: number, section?: GainSection, voiceLevels: readonly number[] = []) {
  const left = new Float32Array(frames), right = new Float32Array(frames), backing = new Float32Array(frames);
  const pans = vocalPans(voiceCount);
  let nonFinite = 0;
  stems.forEach((stem, v) => {
    const pan = pans[v];
    const n = Math.min(frames, stem.length);
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(stem[i])) { nonFinite++; continue; }
      const gain = section && i >= section.frame ? section.gains[v] : gains[v];
      const value = stem[i] * gain * BUS_GAIN * (voiceLevels[v] ?? 1);
      if (pan) {
        left[i] += value * pan.left;
        right[i] += value * pan.right;
      } else backing[i] += value;
    }
  });
  const bus = new VocalBus(rate);
  bus.process(left,right,backing,frames);
  return {left, right, limited: bus.limited, peak: bus.peak, nonFinite};
}

export function wavBytes(samples: Float32Array, sampleRate: number, right?: Float32Array): ArrayBuffer {
  const channels = right ? 2 : 1;
  const b = new ArrayBuffer(44 + samples.length * 2 * channels), d = new DataView(b);
  const str = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  d.setUint32(4, b.byteLength - 8, true);
  str(8, "WAVEfmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, channels, true);
  d.setUint32(24, sampleRate, true);
  d.setUint32(28, sampleRate * 2 * channels, true);
  d.setUint16(32, 2 * channels, true);
  d.setUint16(34, 16, true);
  str(36, "data");
  d.setUint32(40, samples.length * 2 * channels, true);
  const pcm = (v: number) => Math.round(Math.max(-1, Math.min(1, v))*32767);
  for (let i=0; i<samples.length; i++) {
    const offset = 44+i*2*channels;
    d.setInt16(offset, pcm(samples[i]), true);
    if (right) d.setInt16(offset+2, pcm(right[i]), true);
  }
  return b;
}
