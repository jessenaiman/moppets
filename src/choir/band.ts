/**
 * The Moppets' MIDI accompaniment channels: bass, keys, drums, xylophone, guitar, and synth,
 * represented as standard General MIDI channels/programs and rendered directly through CHIMERA's
 * physical voice and beatbox engines (`midiChannels.ts`). This file is pure (the mixer worklet
 * imports it through `mix.ts`): no WASM, no DOM, no audio context.
 */
import { beatsPerBar } from "./meter.ts";
import type { BandChannelSpec, BandId, BandNote, BandPart, BeatNote, Chord, Piece } from "./musicTypes.ts";

export type { BandChannelSpec, BandId, BandNote, BandPart };
/** GM channels & Studio 404 CHIMERA cast mapping: each MIDI channel maps to a physical voice or beatbox. */
export const BAND_SETUP: Record<BandId, BandChannelSpec> = {
  bass: { program: 33, channel: 10, name: "Bass", voiceId: "gruff", syllable: "dum", maxVoices: 1, gain: 0.38 },
  keys: { program: 4, channel: 11, name: "Electric piano", voiceId: "clacker", syllable: "da", maxVoices: 1, gain: 0.2 },
  drums: { program: 0, channel: 9, name: "Drum kit", voiceId: "click", syllable: "B", maxVoices: 1, gain: 0.12 },
  guitar: { program: 29, channel: 12, name: "Guitar", voiceId: "fuzz", syllable: "wah", maxVoices: 1, gain: 0.24 },
  arp: { program: 80, channel: 13, name: "Synth", voiceId: "zap", syllable: "zee", maxVoices: 1, gain: 0.19 },
  xylophone: { program: 13, channel: 14, name: "Xylophone", voiceId: "moonbell", syllable: "ting", maxVoices: 1, gain: 0.18 },
};

/** Classic 1980s/1990s retro MIDI synth instrument bank metadata (`S-51`). */
export const RETRO_SYNTH_BANK = {
  "synth-bass": { bandId: "bass" as const, program: 38, label: "80s Analog Synth Bass", cutoffBrightness: 0.42 },
  "retro-clav": { bandId: "keys" as const, program: 7, label: "90s Retro Clav / EP", cutoffBrightness: 0.68 },
  "synth-lead": { bandId: "arp" as const, program: 81, label: "80s Sawtooth Polysynth Lead", cutoffBrightness: 0.88 },
  "overdrive-synth": { bandId: "guitar" as const, program: 30, label: "90s Overdrive Synth Guitar", cutoffBrightness: 0.78 },
} as const;
/** GM drum notes */
export const KICK = 36, SIDE_STICK = 37, SNARE = 38, HAT = 42, BRUSH = 44, OPEN_HAT = 46, CRASH = 49;

let enabled = true;
/** The band switch (the Moppet store sets it). Off: no band in playback, WAVs or MIDI. */
export function setBandEnabled(on: boolean): void {
  enabled = on;
}
export const bandEnabled = () => enabled;

/** Returns true when a track only contains instrumental `"bom"` bass pad notes (no sung lyric lines). */
export function isBomBassTrack(track: {
  readonly phrases?: readonly string[];
  readonly events: readonly { readonly text: string }[];
}): boolean {
  if (track.phrases?.length || track.events.length === 0) return false;
  return track.events.every((e) => e.text.trim().toLowerCase() === "bom");
}

const memo = new WeakMap<Piece, BandPart[]>();
/** The band for a piece: its own parts, or an arrangement of its chords (none for a skit, or when off). */
export function bandFor(piece: Piece): BandPart[] {
  if (!enabled || piece.kind === "skit") return [];
  let parts = memo.get(piece);
  if (parts) return parts;
  if (piece.band) {
    memo.set(piece, piece.band);
    return piece.band;
  }
  const arranged = arrange(piece);
  const bomTracks = piece.tracks.filter(isBomBassTrack);
  if (bomTracks.length > 0 && !arranged.some((p) => p.id === "bass" && p.notes.length > 0)) {
    const bomNotes: BandNote[] = bomTracks.flatMap((t) =>
      t.events.map((e) => ({ beat: e.beat, beats: e.beats, midi: e.midi, vel: 84 })),
    );
    arranged.unshift({
      id: "bass",
      channel: BAND_SETUP.bass.channel,
      program: BAND_SETUP.bass.program,
      notes: bomNotes,
    });
  }
  memo.set(piece, (parts = arranged));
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

/** Roll simultaneous block-chord notes into a single consolidated electric-piano pass so keys never spawn redundant WASM workers. */
function rollChordDyads(rawNotes: readonly BandNote[]): BandNote[] {
  if (rawNotes.length <= 1) return [...rawNotes];
  const sorted = [...rawNotes].sort((a, b) => a.beat - b.beat || a.midi - b.midi);
  const out: BandNote[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && Math.abs(sorted[j]!.beat - sorted[i]!.beat) < 0.025) j++;
    const cluster = sorted.slice(i, j);
    if (cluster.length === 1) {
      out.push(cluster[0]!);
    } else {
      const low = cluster[0]!;
      const high = cluster[cluster.length - 1]!;
      const dur = Math.max(low.beats, high.beats);
      if (dur >= 0.36) {
        const grace = Math.min(0.14, dur * 0.28);
        out.push({ ...low, beats: grace, vel: Math.round((low.vel ?? 64) * 0.9) });
        out.push({ ...high, beat: +(low.beat + grace).toFixed(4), beats: +(dur - grace).toFixed(4) });
      } else {
        out.push(high);
      }
    }
    i = j;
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
    const sourceNotes = spec.maxVoices === 1 && part.id === "keys" ? rollChordDyads(part.notes) : part.notes;
    const lanes = splitChannelLanes(sourceNotes, spec.maxVoices);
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

export function arrange(piece: Piece): BandPart[] {
  const chords = piece.chords;
  if (!chords.length) return [];
  const end = Math.max(...chords.map((c) => c.beat + c.beats));
  const ballad = piece.bpm < 92;
  const barBeats = Math.max(3, Math.round(beatsPerBar(piece.meter)));
  const waltz = barBeats === 3;
  // swung songs push the off-beat eighth late, as the beatbox does
  const off = 0.5 + (piece.beat?.swing ?? 0) * 0.17;
  const bass: BandNote[] = [], keys: BandNote[] = [], guitar: BandNote[] = [], arp: BandNote[] = [], drums: BandNote[] = [];
  const gruffSolo = piece.stage?.length === 1 && piece.stage[0] === "gruff";
  const hasIntro = piece.sections?.[0]?.name === "Intro";
  const sectionAt = (beat: number) => (piece.sections?.filter((s) => s.beat <= beat + 1e-6).at(-1)?.name ?? "").toLowerCase();
  for (const c of chords) {
    const root = near(c.tones[0], 38), fifth = near(c.tones[2], root + 7);
    const sec = sectionAt(c.beat);
    const isChorus = sec.includes("chorus") || sec.includes("finale") || sec.includes("reprise");
    const isPreOrBridge = sec.includes("pre") || sec.includes("bridge") || sec.includes("break") || sec.includes("showdown");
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
      // Intro bar: warm bass root + fifth pickup + gentle keys + crisp 90s MIDI guitar fifth stab
      bass.push({ beat: c.beat, beats: 0.75, midi: root, vel: 84 });
      if (c.beats >= 3) bass.push({ beat: c.beat + 2, beats: 0.5, midi: fifth, vel: 78 });
      voicing.slice(0, 2).forEach((m) => keys.push({ beat: c.beat, beats: Math.max(2, c.beats - 0.5), midi: m, vel: 52 }));
      guitar.push({ beat: c.beat + 0.5, beats: 0.5, midi: near(c.tones[2] ?? c.tones[0], 59), vel: 78 });
      continue;
    }
    for (let b = c.beat; b < c.beat + c.beats - 1e-6; b++) {
      const inBar = ((Math.round(b) % barBeats) + barBeats) % barBeats;
      const first = Math.abs(b - c.beat) < 1e-6;
      const secNow = sectionAt(b);
      const barIsChorus = secNow.includes("chorus") || secNow.includes("finale") || secNow.includes("reprise");
      const barIsPreOrBridge = secNow.includes("pre") || secNow.includes("bridge") || secNow.includes("break") || secNow.includes("showdown");
      // Detached plucked bass groove (`1 ... 2-& | 3 ... 4-&`) on exact 16th-note MIDI subdivisions
      // (`0.75` dotted-eighth roots, `0.25` sixteenth pickups) with clean release gaps before re-strikes.
      if (first || inBar === 0) {
        bass.push({ beat: b, beats: 0.75, midi: root, vel: 94 });
      } else if (inBar === 1 && b + off < c.beat + c.beats - 0.1) {
        bass.push({ beat: b + off, beats: 0.25, midi: fifth, vel: 78 });
      } else if (inBar === 2) {
        bass.push({ beat: b, beats: 0.75, midi: barIsChorus && root + 12 <= 52 ? root + 12 : fifth, vel: 88 });
      }
      const next = chordAt(chords, b + 1);
      if (b >= barBeats * 2 && inBar === barBeats - 1 && next && next !== c) {
        bass.push({ beat: b + off, beats: 0.25, midi: near(next.tones[0], root) - 1, vel: 74 });
      }
      // Keys: non-overlapping 2-voice eighth/dotted-eighth MIDI voicings so total worker count stays lean
      if (inBar === 0 && b < barBeats * 2) {
        for (const m of voicing.slice(0, 2)) keys.push({ beat: b, beats: 0.75, midi: m, vel: 48 });
      } else if (inBar === 1 || inBar === 3 || (barBeats >= 5 && inBar === barBeats - 1)) {
        for (const m of voicing.slice(0, 2)) keys.push({ beat: b, beats: 0.5, midi: m, vel: 56 });
      }
      // 90s MIDI Overdrive Guitar (`fuzz`): Chorus/Bridge downbeat pick + 2-bar phrase turnaround licks
      if ((barIsChorus || barIsPreOrBridge) && inBar === 0) {
        guitar.push({ beat: b, beats: 0.5, midi: near(c.tones[0], 55), vel: 88 });
      }
      if (Math.floor(b / barBeats) % 2 === 1 && inBar === barBeats - 1 && b + 0.75 <= c.beat + c.beats + 1e-6) {
        guitar.push({ beat: b + 0.5, beats: 0.25, midi: near(c.tones[1] ?? c.tones[0], 60), vel: 84 });
        guitar.push({ beat: b + 0.75, beats: 0.25, midi: near(c.tones[2] ?? c.tones[0], 64), vel: 92 });
      }
      // 90s Synthesizer (`zap`): sparkling upper-octave arpeggiator in Pre-Chorus, Bridge & Chorus
      if (barIsChorus || barIsPreOrBridge) {
        if (inBar === 0) {
          arp.push({ beat: b + 0.5, beats: 0.5, midi: near(c.tones[0], 74), vel: 76 });
        } else if (inBar === 2) {
          arp.push({ beat: b + 0.5, beats: 0.5, midi: near(c.tones[1] ?? c.tones[0], 76), vel: 80 });
        } else if (barIsChorus && inBar === barBeats - 1) {
          arp.push({ beat: b + 0.5, beats: 0.5, midi: near(c.tones[2] ?? c.tones[0], 79), vel: 84 });
        }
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
      const inBar = ((Math.round(b) % barBeats) + barBeats) % barBeats;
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
  return [
    part("bass", bass),
    part("keys", keys),
    ...(guitar.length ? [part("guitar", guitar)] : []),
    ...(arp.length ? [part("arp", arp)] : []),
    ...(drums.length ? [part("drums", drums)] : []),
  ];
}
