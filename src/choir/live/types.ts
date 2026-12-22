import type { Syllable } from "@chimera/wasm/types.ts";
import type { FromLive, LiveAudioPort } from "../audioPorts.ts";
import type { MoppetVoice } from "../voices.ts";

export type LiveMode = "off" | "puppet" | "words" | "edit";

export const KNOBS = [
  ["jaw", "Jaw open"],
  ["tbX", "Tongue back ↔ front"],
  ["tbY", "Tongue low ↔ high"],
  ["lipAp", "Lips open"],
  ["lipProt", "Lips round"],
  ["velum", "Nose"],
  ["ttY", "Tongue tip up"],
  ["labiodental", "Lip to teeth (f, v)"],
] as const;

export type MouthKey = (typeof KNOBS)[number][0];
export const MOUTH: [MouthKey, number, number, string][] = KNOBS.map(([k, label]) => [k, -1, 1, label]);

export const PAD_VOWELS = [
  ["i", "ee"], ["ɛ", "eh"], ["a", "ah"], ["ɔ", "aw"],
  ["o", "oh"], ["u", "oo"], ["ʌ", "uh"], ["m", "mm"],
] as const;

export const AH: Syllable = {
  text: "ah",
  onset: [],
  nucleus: { ipa: "ɑ", stress: 1 },
  coda: [],
  wordEnd: true,
  phraseEnd: false,
};

export const HUM_TAG = 9001;
export const HUM_LEN = 3600;
export const BEAT_HIT_LEN = 0.18;

export const bodyName = (v: MoppetVoice) =>
  v.body.child > 0.5 ? "child" : v.body.female > 0.5 ? "female" : "male";

export interface LiveState {
  mode: LiveMode;
  mpe: boolean;
  last: string;
  mouth: Partial<Record<MouthKey, number>>;
  pose: FromLive | null;
  syllables: Syllable[];
  words: string[];
  next: number;
  heldNotes: number[];
  editIndex: number;
  setCursor: (i: number) => void;
  setEditIndex: (i: number) => void;
  setMpe: (on: boolean) => void;
  setMode: (m: LiveMode) => Promise<void>;
}

export type MelodyEditHook = (midi: number, index: number) => { nextIndex: number; label: string } | null;
export type StaffMidiHook = (midi: number, velocity: number) => boolean;

export const liveHooks = {
  melodyEdit: null as MelodyEditHook | null,
  staffMidi: null as StaffMidiHook | null,
  audioPort: null as LiveAudioPort | null,
};

export function setMelodyEditHook(fn: MelodyEditHook | null): void {
  liveHooks.melodyEdit = fn;
}

export function setStaffMidiHook(fn: StaffMidiHook | null): void {
  liveHooks.staffMidi = fn;
}

export function offerStaffMidi(midi: number, velocity: number): boolean {
  return liveHooks.staffMidi ? liveHooks.staffMidi(midi, velocity) : false;
}

export function configureLive(port: LiveAudioPort): void {
  liveHooks.audioPort = port;
}
