/**
 * The Moppets' MIDI accompaniment channels: bass, keys, drums, xylophone, guitar, and synth,
 * represented as standard General MIDI channels/programs and rendered directly through CHIMERA's
 * physical voice and beatbox engines (`midiChannels.ts`). This file is pure (the mixer worklet
 * imports it through `mix.ts`): no WASM, no DOM, no audio context.
 */
import type { BeatNote, Chord, Piece } from "./music.ts";
import { zapBand } from "./zapBand.ts";
import { neonBand } from "./neonBand.ts";
import { moonbeamBand } from "./moonbeamBand.ts";
import { promptBand } from "./promptBand.ts";
import { foundThingsBand } from "./foundThingsBand.ts";

export type BandId = "bass" | "keys" | "drums" | "xylophone" | "guitar" | "arp";
export interface BandNote {
  beat: number;
  beats: number;
  midi: number;
  /** 1..127 */
  vel: number;
}
export interface BandPart {
  id: BandId;
  /** General MIDI program (0-based); the kit is channel 10 (index 9) and ignores it */
  program: number;
  channel: number;
  notes: BandNote[];
}
export interface BandChannelSpec {
  program: number;
  channel: number;
  name: string;
  voiceId: string;
  syllable: string;
  maxVoices: number;
  gain: number;
}
/** GM channels & Studio 404 CHIMERA cast mapping: each MIDI channel maps to a physical voice or beatbox. */
export const BAND_SETUP: Record<BandId, BandChannelSpec> = {
  bass: { program: 33, channel: 10, name: "Bass", voiceId: "gruff", syllable: "du", maxVoices: 1, gain: 0.36 },
  keys: { program: 4, channel: 11, name: "Electric piano", voiceId: "clacker", syllable: "oo", maxVoices: 3, gain: 0.20 },
  drums: { program: 0, channel: 9, name: "Drum kit", voiceId: "click", syllable: "B", maxVoices: 1, gain: 0.12 },
  guitar: { program: 29, channel: 12, name: "Guitar", voiceId: "fuzz", syllable: "oo", maxVoices: 2, gain: 0.22 },
  arp: { program: 80, channel: 13, name: "Synth", voiceId: "zap", syllable: "oo", maxVoices: 2, gain: 0.20 },
  xylophone: { program: 13, channel: 14, name: "Xylophone", voiceId: "moonbell", syllable: "oo", maxVoices: 2, gain: 0.22 },
};
/** GM drum notes */
export const KICK = 36, SIDE_STICK = 37, SNARE = 38, HAT = 42, BRUSH = 44, OPEN_HAT = 46, CRASH = 49;

let enabled = true;
/** The band switch (the Moppet store sets it). Off: no band in playback, WAVs or MIDI. */
export function setBandEnabled(on: boolean): void {
  enabled = on;
}
export const bandEnabled = () => enabled;

const memo = new WeakMap<Piece, BandPart[]>();
/** The band for a piece: its own parts, or an arrangement of its chords (none for a skit, or when off). */
export function bandFor(piece: Piece): BandPart[] {
  if (!enabled || piece.kind === "skit") return [];
  let parts = memo.get(piece);
  if (parts) return parts;
  if (piece.band) {
    parts = piece.band;
    if (
      piece.title === "Every Button" &&
      piece.stage?.includes("zap") &&
      piece.chords.length &&
      !parts.some((b) => b.id === "xylophone")
    ) {
      const xylo = zapBand(piece).find((b) => b.id === "xylophone");
      if (xylo) parts = [...parts, xylo];
    }
    memo.set(piece, parts);
    return parts;
  }
  memo.set(piece, (parts = arrange(piece)));
  return parts;
}

/** Bars of four, from the chords; a gap in the chords is a rest. */
function chordAt(chords: readonly Chord[], beat: number): Chord | undefined {
  return chords.find((c) => beat >= c.beat - 1e-6 && beat < c.beat + c.beats - 1e-6);
}

/** The pitch class `pc` placed nearest `centre`. */
const near = (pc: number, centre: number) => {
  const base = centre - ((((centre - pc) % 12) + 12) % 12);
  return centre - base > 6 ? base + 12 : base;
};

/** Intimate felt-and-brush accompaniment for Tabby's "Ribbon and Felt" spotlight. */
function ribbonAndFeltBand(piece: Piece): BandPart[] {
  const chords = piece.chords;
  if (!chords.length) return [];
  const bass: BandNote[] = [], keys: BandNote[] = [], drums: BandNote[] = [];
  const sectionAt = (beat: number) => piece.sections?.filter((s) => s.beat <= beat + 1e-6).at(-1)?.name ?? "";
  for (const c of chords) {
    const sec = sectionAt(c.beat), root = near(c.tones[0], 38), fifth = near(c.tones[2], root + 7);
    const voicing = c.tones.map((pc) => near(pc, 62)).sort((a, b) => a - b);
    const intro = sec === "Intro", dance = sec === "dance break", bow = sec === "curtain call", finale = sec === "Finale";
    if (intro || bow || finale) {
      bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats * 0.9), midi: root, vel: finale ? 78 : 70 });
      voicing.forEach((m, i) => keys.push({ beat: c.beat + i * 0.035, beats: Math.max(1.5, c.beats * 0.9), midi: m, vel: (finale ? 54 : 46) + i * 2 }));
      if (intro) drums.push({ beat: c.beat + 2, beats: 0.25, midi: SIDE_STICK, vel: 44 }, { beat: c.beat + 3, beats: 0.25, midi: SIDE_STICK, vel: 40 });
      else if (bow) drums.push({ beat: c.beat + 1, beats: 0.35, midi: BRUSH, vel: 32 });
      continue;
    }
    bass.push({ beat: c.beat, beats: c.beats >= 3 && !dance ? 1.8 : 0.85, midi: root, vel: dance ? 84 : 76 });
    if (c.beats >= 3) bass.push({ beat: c.beat + 2, beats: 0.85, midi: fifth, vel: dance ? 72 : 62 });
    if (!dance) {
      voicing.forEach((m, i) => keys.push({ beat: c.beat + i * 0.03, beats: Math.max(0.8, c.beats * 0.85), midi: m, vel: 48 + i * 2 }));
    }
    for (let b = c.beat; b < c.beat + c.beats - 1e-6; b++) {
      const inBar = ((b % 4) + 4) % 4;
      if (dance && (inBar === 1 || inBar === 3)) for (const m of voicing) keys.push({ beat: b, beats: 0.4, midi: m, vel: 48 });
      if (inBar === 0) drums.push({ beat: b, beats: 0.4, midi: KICK, vel: dance ? 66 : 48 });
      if (inBar === 2) drums.push({ beat: b, beats: 0.3, midi: dance ? KICK : SIDE_STICK, vel: dance ? 60 : 44 });
      if (inBar === 1 || inBar === 3) drums.push({ beat: b, beats: 0.35, midi: dance ? SIDE_STICK : BRUSH, vel: dance ? 52 : 38 });
      if (dance) drums.push({ beat: b + 0.52, beats: 0.25, midi: BRUSH, vel: 32 });
    }
  }
  const part = (id: BandId, notes: BandNote[]): BandPart => ({ id, program: BAND_SETUP[id].program, channel: BAND_SETUP[id].channel, notes });
  return [part("bass", bass), part("keys", keys), ...(drums.length ? [part("drums", drums)] : [])];
}

export interface AccompanimentVocalLane {
  voiceId: string;
  syllable: string;
  channel: number;
  program: number;
  gain: number;
  notes: BandNote[];
}

function clampSingableMidi(raw: number): number {
  let m = Math.round(raw);
  while (m < 34) m += 12;
  while (m > 84) m -= 12;
  return m;
}

/** Split a polyphonic MIDI channel into monophonic voice lanes for CHIMERA's single-throat engines. */
export function splitChannelLanes(rawNotes: readonly BandNote[], maxVoices: number): BandNote[][] {
  if (!rawNotes.length) return [];
  const sorted = rawNotes
    .filter((n) => n.beats > 0.02)
    .map((n) => ({ ...n, midi: clampSingableMidi(n.midi), beats: Math.max(0.08, n.beats) }))
    .sort((a, b) => a.beat - b.beat || a.midi - b.midi);

  const lanes: BandNote[][] = [];
  for (const n of sorted) {
    let placed = false;
    for (const lane of lanes) {
      const prev = lane[lane.length - 1]!;
      if (prev.beat + prev.beats <= n.beat + 0.02) {
        if (prev.beat + prev.beats > n.beat) prev.beats = Math.max(0.06, n.beat - prev.beat);
        lane.push({ ...n });
        placed = true;
        break;
      }
    }
    if (!placed) {
      if (lanes.length < maxVoices) {
        lanes.push([{ ...n }]);
      } else {
        let best = lanes[0]!;
        for (const lane of lanes) {
          const bPrev = best[best.length - 1]!;
          const lPrev = lane[lane.length - 1]!;
          if (lPrev.beat + lPrev.beats < bPrev.beat + bPrev.beats) best = lane;
        }
        const prev = best[best.length - 1]!;
        if (n.beat - prev.beat >= 0.04) {
          prev.beats = Math.max(0.06, n.beat - prev.beat);
          best.push({ ...n });
        }
      }
    }
  }

  // Bridge micro-articulation gaps (< 0.12 beats) so rapid 16th-note runs plan as one smooth phrase.
  for (const lane of lanes) {
    for (let i = 0; i + 1 < lane.length; i++) {
      const gap = lane[i + 1]!.beat - (lane[i]!.beat + lane[i]!.beats);
      if (gap > 0 && gap < 0.12) lane[i]!.beats = lane[i + 1]!.beat - lane[i]!.beat;
    }
  }
  return lanes.filter((l) => l.length > 0);
}

/** Official CHIMERA Beatbox GM note <-> mouth-sound mapping (`crates/chimera-plugin/src/core.rs:96`). */
export const BEAT_GM: Readonly<Record<string, number>> = {
  B: 36,
  K: 37,
  Pf: 38,
  "!": 39,
  "^K": 40,
  t: 42,
  "P!": 45,
  tss: 46,
  kch: 49,
  m: 60,
};

export const HUM_FROM = 60;
export const HUM_DOWN = 24;

export function beatAccent(velocity = 100): number {
  return Math.min(1.25, Math.max(0.4, velocity / 100));
}

/** Exact port of CHIMERA `drum_pad(midi)` (`crates/chimera-plugin/src/core.rs:96`). */
export function drumPad(midi: number): string | null {
  switch (midi) {
    case 35:
    case 36:
      return "B";
    case 37:
      return "K";
    case 38:
      return "Pf";
    case 39:
      return "!";
    case 40:
      return "^K";
    case 41:
    case 43:
    case 45:
    case 47:
    case 48:
    case 50:
      return "P!";
    case 42:
    case 44:
    case 51:
    case 53:
    case 59:
      return "t";
    case 46:
      return "tss";
    case 49:
    case 52:
    case 55:
    case 57:
      return "kch";
    default:
      return null;
  }
}

const PAD_PRIORITY: Readonly<Record<string, number>> = {
  B: 5,
  Pf: 5,
  "^K": 5,
  K: 4,
  kch: 4,
  "!": 3,
  "P!": 3,
  m: 3,
  tss: 2,
  t: 1,
};

function gmDrumToBeatSound(midi: number): { id: string; priority: number } | null {
  if (midi >= HUM_FROM) return { id: "m", priority: PAD_PRIORITY.m ?? 3 };
  const pad = drumPad(midi);
  if (pad) return { id: pad, priority: PAD_PRIORITY[pad] ?? 1 };
  return null;
}

/** Convert GM Channel 10 MIDI drum notes to monophonic CHIMERA beatbox hits (`drum_pad`). */
export function drumNotesFromMidi(notes: readonly BandNote[]): BeatNote[] {
  if (!notes.length) return [];
  const mapped: Array<BeatNote & { priority: number }> = [];
  for (const n of notes) {
    const pad = gmDrumToBeatSound(n.midi);
    if (!pad) continue;
    mapped.push({ id: pad.id, priority: pad.priority, beat: n.beat, beats: Math.max(0.1, n.beats), midi: n.midi, vel: n.vel });
  }
  mapped.sort((a, b) => a.beat - b.beat || b.priority - a.priority);

  const out: BeatNote[] = [];
  for (const hit of mapped) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(hit.beat - prev.beat) < 0.04) continue;
    out.push({ id: hit.id, beat: hit.beat, beats: hit.beats, midi: hit.midi, vel: hit.vel });
  }
  return out;
}

const channelCache = new WeakMap<Piece, { enabled: boolean; vocalLanes: AccompanimentVocalLane[]; drumNotes: BeatNote[] }>();

/** Resolve all MIDI accompaniment channels for a piece into pure CHIMERA vocal lanes and beatbox notes. */
export function accompanimentChannels(piece: Piece): { vocalLanes: AccompanimentVocalLane[]; drumNotes: BeatNote[] } {
  const cached = channelCache.get(piece);
  if (cached && cached.enabled === enabled) return { vocalLanes: cached.vocalLanes, drumNotes: cached.drumNotes };

  const parts = bandFor(piece);
  const vocalLanes: AccompanimentVocalLane[] = [];
  let drumNotes: BeatNote[] = [];

  for (const part of parts) {
    if (!part.notes.length) continue;
    if (part.id === "drums" || part.channel === 9) {
      if (!piece.beat) drumNotes = drumNotesFromMidi([...drumNotes, ...part.notes]);
      continue;
    }
    const spec = BAND_SETUP[part.id] ?? BAND_SETUP.keys;
    const lanes = splitChannelLanes(part.notes, spec.maxVoices);
    const laneGain = lanes.length > 1 ? spec.gain / Math.sqrt(lanes.length) : spec.gain;
    for (const lane of lanes) {
      vocalLanes.push({
        voiceId: spec.voiceId,
        syllable: spec.syllable,
        channel: part.channel,
        program: part.program,
        gain: laneGain,
        notes: lane,
      });
    }
  }

  if (enabled && piece.pluck?.length && !parts.some((p) => p.id === "bass" && p.notes.length > 0)) {
    const pluckNotes: BandNote[] = [];
    piece.pluck.forEach((root, b) => {
      if (root !== null) pluckNotes.push({ beat: b, beats: 0.85, midi: root, vel: 72 });
    });
    const lanes = splitChannelLanes(pluckNotes, 1);
    if (lanes[0]) {
      vocalLanes.push({
        voiceId: "gruff",
        syllable: "oo",
        channel: BAND_SETUP.bass.channel,
        program: BAND_SETUP.bass.program,
        gain: 0.18,
        notes: lanes[0],
      });
    }
  }

  channelCache.set(piece, { enabled, vocalLanes, drumNotes });
  return { vocalLanes, drumNotes };
}

/** Chip's disk keeps spinning through the waits. The piano answers the long phrases. */
function stillLoadingBand(piece: Piece): BandPart[] {
  const bass: BandNote[] = [];
  const keys: BandNote[] = [];
  for (const chord of piece.chords) {
    const root = near(chord.tones[0], 38);
    const previous = bass.at(-1);
    if (previous && previous.midi === root && previous.beat + previous.beats === chord.beat && previous.beats < 8) {
      previous.beats += chord.beats;
    } else {
      bass.push({ beat: chord.beat, beats: chord.beats, midi: root, vel: 72 });
    }
    if (chord.beats !== 4) continue;
    keys.push(
      { beat: chord.beat + 3, beats: 0.23, midi: near(chord.tones[2], 70), vel: 48 },
      { beat: chord.beat + 3.5, beats: 0.22, midi: near(chord.tones[1], 67), vel: 42 },
    );
  }
  return [
    { id: "bass", ...BAND_SETUP.bass, notes: bass },
    { id: "keys", ...BAND_SETUP.keys, notes: keys },
  ];
}

export function arrange(piece: Piece): BandPart[] {
  if (piece.title === "Still Loading") return stillLoadingBand(piece);
  if (piece.title === "Borrowed Light" && (piece.stage?.includes("moonbell") || piece.stage?.includes("neon"))) return moonbeamBand(piece);
  if ((piece.title === "Line?" || piece.title === "Right on Cue") && piece.stage?.includes("cue")) return promptBand(piece);
  if (piece.title === "Take Two" && piece.stage?.includes("neon")) return neonBand(piece);
  if (piece.title === "Every Button" && piece.stage?.includes("zap") && piece.chords.length) return zapBand(piece);
  if (piece.title === "Found Things") return foundThingsBand(piece);
  if (piece.title === "Ribbon and Felt" && piece.stage?.includes("tabby")) return ribbonAndFeltBand(piece);
  const chords = piece.chords;
  if (!chords.length) return [];
  const end = Math.max(...chords.map((c) => c.beat + c.beats));
  const ballad = piece.bpm < 92;
  const waltz = piece.meter === "3/4";
  const barBeats = waltz ? 3 : 4;
  // swung songs push the off-beat eighth late, as the beatbox does
  const off = 0.5 + (piece.beat?.swing ?? 0) * 0.17;
  const bass: BandNote[] = [], keys: BandNote[] = [], drums: BandNote[] = [];
  const gruffSolo = piece.stage?.length === 1 && piece.stage[0] === "gruff";
  const hasIntro = piece.sections?.[0]?.name === "Intro";
  const sectionAt = (beat: number) => (piece.sections?.filter((s) => s.beat <= beat + 1e-6).at(-1)?.name ?? "").toLowerCase();
  for (const c of chords) {
    const root = near(c.tones[0], 38), fifth = near(c.tones[2], root + 7);
    const isChorus = sectionAt(c.beat).includes("chorus");
    if (!hasIntro && c.beat < barBeats) {
      // Vocal-first cold start (`intro: none`): let the lead sing Bar 1 completely solo, then the band follows!
      continue;
    }
    if (gruffSolo) {
      // A long downbeat and a short answering fifth leave room for the sung line.
      const finalChord = c.beat + c.beats === end;
      bass.push({ beat: c.beat, beats: finalChord ? c.beats : Math.min(1.6, c.beats), midi: root, vel: 102 });
      if (!finalChord && c.beats >= 3) {
        bass.push({ beat: c.beat + c.beats - 1, beats: 0.67, midi: fifth, vel: 88 });
      }
      continue;
    }
    const voicing = c.tones.map((pc) => near(pc, 62)).sort((a, b) => a - b);
    if (ballad) {
      // long notes: the root under a held chord
      bass.push({ beat: c.beat, beats: c.beats * 0.95, midi: root, vel: 104 });
      for (const m of voicing) keys.push({ beat: c.beat, beats: c.beats * 0.95, midi: m, vel: 76 });
      continue;
    }
    if (waltz) {
      const finalChord = c.beat + c.beats >= end - 1e-6;
      for (let b = c.beat; b < c.beat + c.beats - 1e-6; b++) {
        const inBar = ((b % 3) + 3) % 3;
        const first = Math.abs(b - c.beat) < 1e-6;
        if (finalChord && first) {
          bass.push({ beat: b, beats: Math.max(2, c.beats * 0.9), midi: root, vel: 96 });
          voicing.forEach((m, i) => keys.push({ beat: b + i * 0.04, beats: Math.max(2, c.beats * 0.9), midi: m, vel: 68 }));
          break;
        }
        if (first || inBar === 0) bass.push({ beat: b, beats: 1.4, midi: root, vel: 94 });
        else if (inBar === 2) bass.push({ beat: b, beats: 0.75, midi: fifth, vel: 68 });
        if (inBar === 1 || inBar === 2) {
          for (const m of voicing) keys.push({ beat: b, beats: 0.55, midi: m, vel: inBar === 1 ? 62 : 52 });
        }
      }
      continue;
    }
    if (c.beat < barBeats) {
      // Intro bar: warm sustained bass root + gentle settled chord, leaving space before the lead enters
      bass.push({ beat: c.beat, beats: Math.max(2, c.beats - 0.5), midi: root, vel: 78 });
      voicing.forEach((m) => keys.push({ beat: c.beat, beats: Math.max(2, c.beats - 0.5), midi: m, vel: 52 }));
      continue;
    }
    for (let b = c.beat; b < c.beat + c.beats - 1e-6; b++) {
      const inBar = ((b % 4) + 4) % 4;
      const first = Math.abs(b - c.beat) < 1e-6;
      // Detached plucked bass groove (`1 ... 2-& | 3 ... 4-&`) on exact 16th-note MIDI subdivisions
      // (`0.75` dotted-eighth roots, `0.25` sixteenth pickups) with clean release gaps before re-strikes.
      if (first || inBar === 0) {
        bass.push({ beat: b, beats: 0.75, midi: root, vel: 94 });
      } else if (inBar === 1 && b + off < c.beat + c.beats - 0.1) {
        bass.push({ beat: b + off, beats: 0.25, midi: fifth, vel: 78 });
      } else if (inBar === 2) {
        bass.push({ beat: b, beats: 0.75, midi: isChorus && root + 12 <= 52 ? root + 12 : fifth, vel: 88 });
      }
      const next = chordAt(chords, b + 1);
      if (b >= barBeats * 2 && inBar === 3 && next && next !== c) {
        bass.push({ beat: b + off, beats: 0.25, midi: near(next.tones[0], root) - 1, vel: 74 });
      }
      // Keys: non-overlapping eighth/dotted-eighth MIDI voicings (`0.75` on Bar 2 Beat 1, `0.5` on Beats 2 & 4)
      if (inBar === 0 && b < barBeats * 2) {
        for (const m of voicing) keys.push({ beat: b, beats: 0.75, midi: m, vel: 48 });
      } else if (inBar === 1 || inBar === 3) {
        for (const m of voicing) keys.push({ beat: b, beats: 0.5, midi: m, vel: 56 });
      }
    }
  }
  if (gruffSolo) return [{ id: "bass", channel: BAND_SETUP.bass.channel, program: BAND_SETUP.bass.program, notes: bass }];
  if (!piece.beat) {
    // CHIMERA mouth-beatbox pocket locked 1:1 to Gruff's bass (`B` on 1, `2-&` in chorus, and 3)
    // and Clacker's backbeat keys (`Pf` on 2 & 4), on clean 8th/16th MIDI durations (`0.5` / `0.25`).
    const drumStartBeat = barBeats * 2;
    for (let b = drumStartBeat; b < end - 1e-6; b++) {
      if (!chordAt(chords, b)) continue;
      const inBar = ((b % barBeats) + barBeats) % barBeats;
      const isChorus = sectionAt(b).includes("chorus");
      if (ballad) {
        if (inBar === 0) drums.push({ beat: b, beats: 0.5, midi: KICK, vel: 66 });
        else if (inBar === 2) drums.push({ beat: b, beats: 0.5, midi: SNARE, vel: 44 });
        else if (inBar === 3) drums.push({ beat: b + off, beats: 0.25, midi: HAT, vel: 36 });
        continue;
      }
      if (waltz) {
        if (inBar === 0) drums.push({ beat: b, beats: 0.5, midi: KICK, vel: 64 });
        else if (inBar === 2) drums.push({ beat: b, beats: 0.5, midi: BRUSH, vel: 38 });
        continue;
      }
      if (inBar === 0) {
        drums.push({ beat: b, beats: 0.5, midi: KICK, vel: 82 });
      } else if (inBar === 1) {
        drums.push({ beat: b, beats: 0.5, midi: SNARE, vel: 68 });
        if (isChorus) drums.push({ beat: b + off, beats: 0.25, midi: KICK, vel: 72 });
        else drums.push({ beat: b + off, beats: 0.25, midi: HAT, vel: 40 });
      } else if (inBar === 2) {
        drums.push({ beat: b, beats: 0.5, midi: KICK, vel: 76 });
      } else if (inBar === 3) {
        drums.push({ beat: b, beats: 0.5, midi: SNARE, vel: 72 });
        drums.push({ beat: b + off, beats: 0.25, midi: SIDE_STICK, vel: 48 });
      }
    }
  }
  const part = (id: BandId, notes: BandNote[]): BandPart => ({ id, program: BAND_SETUP[id].program, channel: BAND_SETUP[id].channel, notes });
  return [part("bass", bass), part("keys", keys), ...(drums.length ? [part("drums", drums)] : [])];
}
