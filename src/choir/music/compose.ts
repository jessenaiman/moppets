import { chordInfo, KEYS, scalePitch, type Chord, type KeyName, type Piece, type ScoreEvent, type Track } from "../musicTypes.ts";
import { SONG_FILES } from "../songs.ts";
import { ROUND_GROUPS, voices as defaultVoices } from "../voices.ts";
import type { RoundLyrics } from "../musicTypes.ts";

export const RANGES: Record<string, [number, number]> = Object.fromEntries(defaultVoices.map((v) => [v.id, v.register]));
export const roundWords = (line: string) => line.replace(/[^A-Za-z' ]+/g, " ").trim().split(/\s+/);
const ROUND_LYRICS: readonly RoundLyrics[] = SONG_FILES.flatMap((f) => (f.kind === "round" ? f.sets : []));
export type RoundLyricsId = string;

export function pickNear(choices: number[], prev: number, random: () => number, maxLeap = 7): number {
  const near = choices.filter((n) => Math.abs(n - prev) <= maxLeap);
  const pool = near.length ? near : choices;
  const weights = pool.map((n) => 1 / (1 + Math.abs(n - prev) * 0.55));
  let x = random() * weights.reduce((a, b) => a + b, 0);
  return pool.find((_, i) => (x -= weights[i]) <= 0) ?? pool[pool.length - 1];
}

const ROUND_DEGREES = [[0, 2, 3, 5, 4, 6, 2, 0], [2, 4, 5, 7, 6, 8, 4, 2], [4, 2, 7, 5, 8, 6, 7, 4], [7, 4, 3, 7, 4, 8, 4, 7]];
const ROUND_OCTAVES: Record<string, number> = Object.fromEntries(defaultVoices.map((v) => [v.id, v.octave]));

export function makeRound({ key = "D" as KeyName, bpm = 108, repeats = 2, lyrics = "jam" as RoundLyricsId | RoundLyrics, sets = ROUND_LYRICS } = {}): Piece {
  if (!(key in KEYS) || ![1, 2, 3].includes(repeats) || bpm < 60 || bpm > 180) throw Error("Invalid round settings");
  const chosen: RoundLyrics | undefined = typeof lyrics === "object" ? lyrics : sets.find((l) => l.id === lyrics);
  if (!chosen && lyrics !== "mixed") throw Error("Invalid round lyrics");
  if (chosen && (chosen.lines.length !== 4 || chosen.lines.some((l) => roundWords(l).length !== 8))) throw Error("A round needs four lines of eight words");
  const lastEnd = (ROUND_GROUPS.length - 1) * 8 + 32 * repeats, finale = lastEnd + 2;
  const FINAL_DEGREE: Record<string, number> = { neon: 0, cue: 2, clank: 0, watt: 4, gruff: 0, tabby: 2 };
  const tracks: Track[] = ROUND_GROUPS.flatMap((group, g) =>
    group.map((id) => {
      const set: RoundLyrics = chosen ?? sets[g % sets.length];
      const events: ScoreEvent[] = [];
      for (let r = 0; r < repeats; r++)
        for (let phrase = 0; phrase < 4; phrase++) {
          const words = roundWords(set.lines[phrase]);
          for (let j = 0; j < 8; j++) events.push({ beat: g * 8 + r * 32 + phrase * 8 + j, beats: 1, midi: scalePitch(ROUND_DEGREES[phrase][j], key, "major") + ROUND_OCTAVES[id], text: words[j], line: phrase });
        }
      events.push({ beat: finale, beats: 4, midi: scalePitch(FINAL_DEGREE[id] ?? 0, key, "major") + ROUND_OCTAVES[id], text: roundWords(set.last)[0], line: 4 });
      return { id, entrance: g * 8, events, phrases: [...set.lines, `${roundWords(set.last)[0]}!`] };
    }),
  );
  const chords: Chord[] = [];
  for (let b = 0; b < lastEnd; b += 2) chords.push({ ...chordInfo([0, 3, 4, 0][Math.floor(b / 2) % 4], key, "major"), beat: b, beats: 2 });
  chords.push({ ...chordInfo(0, key, "major"), beat: finale, beats: 4 });
  return {
    kind: "round", title: chosen ? chosen.title : "Three Rounds at Once", key, mode: "major", bpm, repeats, beats: finale + 4, chords, tracks,
    description: chosen ? "A three-part round · three pairs of Moppets · each pair enters eight beats after the last · I–IV–V–I" : "A three-part round with three sets of words: each pair sings its own, and everyone lands on their own last word together",
  };
}
