import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseSongFile } from "../src/choir/songFile";
import { buildSong } from "../src/choir/songbook";
import { getSongCastSpec, resolveRiserCastIds } from "../src/choir/songCasting";

test("Hoot keeps each singer bound to their own voice and Canopy stage mark", () => {
  const parsed = parseSongFile(readFileSync("songs/tally-audition.song", "utf8"), "songs/tally-audition.song");
  expect(parsed.kind).toBe("song");
  if (parsed.kind !== "song") return;
  const piece = buildSong(parsed.song);

  expect(piece.stage).toEqual(["tally", "deck", "click"]);
  expect(piece.tracks.map((t) => t.id)).toEqual(["tally", "deck", "click"]);
  expect(resolveRiserCastIds(piece, piece.stage!)).toEqual(["clank"]);

  const spec = getSongCastSpec(piece.title);
  expect(spec?.voiceToCast).toBeUndefined();
  expect(spec?.performerMarks?.tally).toBeDefined();
  expect(spec?.performerMarks?.deck).toBeDefined();
  expect(spec?.performerMarks?.click).toBeDefined();
  expect(spec?.performerMarks?.click?.instrument).toBeUndefined();
});
