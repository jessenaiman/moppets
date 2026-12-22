import type { BeatStep, Gesture } from "@chimera/wasm/types.ts";
import { CONTROL_KEYS } from "@chimera/wasm/wire.ts";
import type { BeatNote } from "../music.ts";
import type { MoppetSource, MoppetVoice } from "../voices.ts";

type Fn = (...a: number[]) => number;
export type EngineExports = { memory: WebAssembly.Memory } & Record<string, Fn>;

export const ARTIC_KEYS: readonly string[] = CONTROL_KEYS.slice(0, 17);
export const SOURCE_KEYS = ["f0", "glide", "pressure", "breathiness", "tension", "fry", "roughness", "vibratoDepth", "vibratoRate", "drift", "voiced", "brightness"];
export const TELE_HEADER = 16;
export const TELE = { f0: 3, voicing: 4, pLung: 5, outRms: 6, gate: 9, clock: 10, nArtic: 11, nPh: 12, nOr: 13, nScope: 14 } as const;
export const hopFor = (sampleRate: number) => Math.round(sampleRate / 60);
export const MAX_RECORDS = 4000;
export const SCHEDULE_AHEAD = 0.5;

export interface SingerConfig {
  sampleRate: number;
  frames: number;
  hop: number;
  voice: MoppetVoice;
  gestures: Gesture[];
  firstF0: number;
  nasal?: boolean;
  speech?: boolean;
  brightnessEvents?: { time: number; value: number }[];
  actingEvents?: { time: number; source: Partial<MoppetSource> }[];
  recordTelemetry?: boolean;
  compactRests?: boolean;
}

export interface CueConfig {
  sampleRate: number;
  frames: number;
  hop: number;
  beat?: { steps: (BeatStep | null)[]; notes?: BeatNote[]; bpm: number; swing: number; startSeconds: number; ready: Record<string, number>; mic?: boolean };
  creature?: { id: string; calls: { id: string; seconds: number }[] };
  recordTelemetry?: boolean;
}

export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);
