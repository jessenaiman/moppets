import { buildSong } from "./songbook.ts";
import { catalogSong } from "./songs.ts";
import type { Piece } from "./musicTypes.ts";

export {
  KEYS, noteName, SCALES, scalePitch,
  type BeatNote, type Chord, type KeyName, type Piece, type RoundLyrics,
  type ScaleMode, type ScoreEvent, type Track,
} from "./musicTypes.ts";
export { makeRound, roundWords, type RoundLyricsId } from "./music/compose.ts";
export { DEFAULT_INVENTION, invent } from "./music/invent.ts";

export function makeSolo(v: { id: string; name: string; lyrics: readonly string[] }): Piece {
  const piece = buildSong(catalogSong("intro"), { verses: [v], solo: true });
  return { ...piece, kind: "solo", title: `${v.name}’s introduction`, description: `${v.name} alone, in this voice’s current settings` };
}
