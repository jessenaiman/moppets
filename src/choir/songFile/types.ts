import type { RoundLyrics } from "../musicTypes.ts";
import type { Skit, Song } from "../songTypes.ts";

export type SongFile =
  | { kind: "song"; id: string; tab: string; style?: SongStyleName; song: Song }
  | { kind: "skit"; id: string; skit: Skit }
  | { kind: "round"; id: string; sets: RoundLyrics[] };

export type SongStyleName = "solo" | "chamber" | "pocket" | "cue-band" | "spare-parts";

export interface SongStylePreset {
  readonly bass?: string;
  readonly breath?: number;
  readonly beat?: { text: string; swing: number };
  readonly seats?: readonly [string, number][];
  readonly stage?: readonly string[] | "lead";
}

export const SONG_STYLES: Readonly<Record<SongStyleName, SongStylePreset>> = {
  solo: { bass: "none", seats: [], stage: "lead" },
  chamber: { bass: "none", seats: [] },
  "spare-parts": { bass: "none", breath: 0.4 },
  "cue-band": {
    bass: "none",
    seats: [],
    stage: ["cue", "neon", "tabby", "gruff", "clank", "watt", "chip", "zap"],
    beat: { text: "B . t . | Pf . t K | B . t . | Pf . t .", swing: 0.12 },
  },
  pocket: {
    seats: [["neon", 0], ["watt", 2], ["tabby", 4], ["gruff", 2]],
    stage: ["tabby", "neon", "watt", "cue", "gruff", "clank"],
    beat: { text: "B . t K | . t B . | t B . K | . B t .", swing: 0.05 },
  },
};

export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export class SongFileError extends Error {
  constructor(readonly file: string, readonly line: number, message: string) {
    super(`${file}:${line}: ${message}`);
  }
}
