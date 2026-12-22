/**
 * Pure leaf songbook & skit data types shared by `songFile.ts`, `songbook.ts`, and `skits.ts`.
 */
import type { Lang } from "@chimera/wasm/types.ts";
import type { GestureName } from "./gestures.ts";
import type { CinemaShotPreset, KeyName, ScaleMode, SpeechLang, StageActionKind, StageMoveTarget } from "./musicTypes.ts";

export interface Sung {
  who?: string;
  words: string;
  degrees: number[];
  rhythm: number[];
  offset?: number;
  do?: GestureName;
  react?: GestureName;
  take?: string;
  moves?: { action: StageActionKind; target?: StageMoveTarget; beats?: number }[];
  cam?: CinemaShotPreset;
  camFocus?: string[];
}

export interface Line extends Sung {
  chords: [number, number][];
  with?: Sung[];
}

export interface Rest {
  rest: number;
  chords?: [number, number][];
}

export interface Section {
  name?: string;
  lines: (Line | Rest)[];
  choir?: boolean;
}

export interface Song {
  meter?: string;
  lang?: Lang;
  lead: string;
  title: string;
  description: string;
  world?: string;
  key: KeyName;
  mode?: ScaleMode;
  bpm: number;
  sections: Section[];
  seats: [string, number][];
  bass?: string;
  stage?: string[];
  beat?: { text: string; swing: number };
  arrangement?: "introduction";
  noIntro?: boolean;
  breath?: number;
  registers?: Record<string, number>;
  trackOrder?: string[];
  double?: { id: string; steps: number; shift: number };
  figures?: Record<string, Pick<Sung, "degrees" | "rhythm">>;
  finale?: { word: string; degree: number; notes?: Pick<Sung, "degrees" | "rhythm"> };
}

export interface SkitLine {
  who: string;
  say: string;
  do?: GestureName;
  react?: GestureName;
  take?: string;
  moves?: { action: StageActionKind; target?: StageMoveTarget; beats?: number }[];
  cam?: CinemaShotPreset;
}

export interface Skit {
  id: string;
  title: string;
  description: string;
  world?: string;
  lang?: SpeechLang;
  scenes: SkitLine[][];
}
