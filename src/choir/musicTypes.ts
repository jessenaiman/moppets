/**
 * Pure leaf music domain types, scale/key tables, and pitch/chord helpers.
 * Zero imports from other `src/choir/` runtime modules.
 */
import type { Lang } from "@chimera/wasm/types.ts";
import type { GestureName } from "./gestures.ts";
import type { MeterChange } from "./meter.ts";

export type ScaleMode = "major" | "minor" | "aeolian" | "dorian" | "mixolydian" | "lydian" | "phrygian";
export const SCALES: Record<ScaleMode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 11],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
export const KEYS = { C: 0, "D♭": 1, D: 2, "E♭": 3, E: 4, F: 5, "F♯": 6, G: 7, "A♭": 8, A: 9, "B♭": 10, B: 11 } as const;
export type KeyName = keyof typeof KEYS;
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export interface RoundLyrics {
  id: string;
  title: string;
  lines: readonly string[];
  last: string;
}

export type SpeechLang = Lang | "ipa";

export interface ScoreEvent {
  beat: number;
  beats: number;
  midi: number;
  text: string;
  added?: boolean;
  strong?: boolean;
  vel?: number;
  line?: number;
  src?: [number, number, number, number];
  /** Exact CHIMERA segment-derived or Voicebox-aligned word spans on the piece beat grid (spoken skits). */
  words?: { text: string; startBeat: number; endBeat: number }[];
  /** Optional pre-rendered Voicebox audio clip URL for spoken skit lines. */
  audioUrl?: string;
}

export interface MidiExpression {
  bends?: { beat: number; value: number }[];
  pressures?: { beat: number; note?: number; value: number }[];
  slides?: { beat: number; value: number }[];
  mpe?: boolean;
}

export interface Track {
  channel?: number;
  program?: number;
  id: string;
  entrance?: number;
  events: ScoreEvent[];
  phrases?: string[];
  midiExpression?: MidiExpression;
}

export interface Chord {
  degree: number;
  tones: number[];
  name: string;
  roman: string;
  beat: number;
  beats: number;
}

type PieceKind = "intro" | "school" | "round" | "solo" | "motesong" | "skit";
export interface BeatNote { id: string; beat: number; beats: number; midi: number; vel: number }

export type BandId = "bass" | "keys" | "drums" | "xylophone" | "guitar" | "arp";
export interface BandNote {
  beat: number;
  beats: number;
  midi: number;
  vel: number;
}
export interface BandPart {
  id: BandId;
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

export type StageMoveTarget = "left" | "right" | "center" | "wide-left" | "wide-right" | "forward" | "back";
export type StageActionKind = "move" | "jump" | "spin" | "dance" | "celebrate" | "stall";
export type CinemaShotPreset = "wide" | "two-shot" | "closeup" | "reaction" | "low-angle";

export interface StageBlockingCue {
  beat: number;
  beats: number;
  who: string;
  action: StageActionKind;
  target?: StageMoveTarget;
}

export interface CinemaCameraCue {
  beat: number;
  beats: number;
  who?: string;
  preset: CinemaShotPreset;
  focus?: string[];
}

export interface Piece {
  midiFile?: string;
  midiNotice?: string;
  lang?: Lang;
  speechLang?: SpeechLang;
  meter?: string;
  meterChanges?: MeterChange[];
  kind: PieceKind;
  lead?: string;
  sections?: { name: string; beat: number }[];
  title: string;
  seed?: number;
  key: KeyName;
  mode: ScaleMode;
  bpm: number;
  repeats?: number;
  beats: number;
  chords: Chord[];
  tracks: Track[];
  description: string;
  world?: string;
  pluck?: (number | null)[];
  band?: BandPart[];
  beat?: { text: string; swing: number; notes?: BeatNote[] };
  cues?: { beat: number; who: string; gesture: GestureName }[];
  takes?: { beat: number; who: string; take: string; beats?: number }[];
  blocking?: StageBlockingCue[];
  cameraCues?: CinemaCameraCue[];
  stage?: string[];
  scenes?: { beat: number; beats: number; cast: string[] }[];
  cameos?: { creature: string; call: string; beat: number }[];
}

export function rng(seed: number): () => number {
  let n = Number(seed) >>> 0;
  return () => {
    n += 0x6d2b79f5;
    let t = n;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scalePitch(degree: number, key: KeyName = "D", mode: ScaleMode = "major"): number {
  const scale = SCALES[mode], oct = Math.floor(degree / 7), d = ((degree % 7) + 7) % 7;
  return 60 + KEYS[key] + scale[d] + 12 * oct;
}

function scaleName(degree: number, key: KeyName, mode: ScaleMode): string {
  const letters = ["C", "D", "E", "F", "G", "A", "B"], natural = [0, 2, 4, 5, 7, 9, 11];
  const i = (letters.indexOf(key[0]) + degree) % 7, pc = scalePitch(degree, key, mode) % 12;
  let d = (pc - natural[i] + 12) % 12;
  if (d > 6) d -= 12;
  return letters[i] + (d > 0 ? "♯".repeat(d) : "♭".repeat(-d));
}

export function noteName(n: number, key: KeyName = "C", mode: ScaleMode = "major"): string {
  const degree = SCALES[mode].findIndex((v) => (v + KEYS[key]) % 12 === n % 12);
  return (degree >= 0 ? scaleName(degree, key, mode) : NAMES[((n % 12) + 12) % 12]) + (Math.floor(n / 12) - 1);
}

export function candidates(degrees: number[], key: KeyName, mode: ScaleMode, range: [number, number]): number[] {
  const pcs = new Set(degrees.map((d) => scalePitch(d, key, mode) % 12));
  return Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i).filter((n) => pcs.has(n % 12));
}

export function chordInfo(degree: number, key: KeyName, mode: ScaleMode): Omit<Chord, "beat" | "beats"> {
  const midi = [degree, degree + 2, degree + 4].map((d) => scalePitch(d, key, mode));
  const a = midi[1] - midi[0], b = midi[2] - midi[0];
  const quality = b === 6 ? "dim" : b === 8 ? "aug" : a === 3 ? "m" : "";
  const roman = ["I", "II", "III", "IV", "V", "VI", "VII"][degree];
  return {
    degree,
    tones: midi.map((n) => n % 12),
    name: scaleName(degree, key, mode) + quality,
    roman: (a === 3 ? roman.toLowerCase() : roman) + (b === 6 ? "°" : b === 8 ? "+" : ""),
  };
}
