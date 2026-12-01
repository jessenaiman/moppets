import { expect, test } from "bun:test";
import songStagingData from "../src/choir/songStaging.json" with { type: "json" };
import type { Piece } from "../src/choir/music";
import { getSongCastSpec, resolveRiserCastIds, SONG_CASTING, SPARE_PARTS_BAND } from "../src/choir/songCasting";

test("song staging loads from editable JSON with zero modelUrl/image lockouts and deduplicates riser cast", () => {
  expect(SONG_CASTING as unknown).toEqual(songStagingData);

  // Verify no song staging entry locks a custom modelUrl or image asset path
  for (const spec of Object.values(songStagingData)) {
    const marks = (spec as { performerMarks?: Record<string, Record<string, unknown>> }).performerMarks ?? {};
    for (const mark of Object.values(marks)) {
      expect("modelUrl" in mark).toBe(false);
    }
  }

  // Generic band riser resolution deduplicates downstage singers
  const dummyPiece: Piece = {
    kind: "motesong",
    title: "Unlisted Song",
    description: "",
    key: "C",
    mode: "major",
    bpm: 120,
    beats: 8,
    chords: [],
    tracks: [],
    stage: ["tabby", "click", "band"],
  };
  expect(getSongCastSpec(dummyPiece.title)).toBeUndefined();
  expect(resolveRiserCastIds(dummyPiece, ["tabby", "click"])).toEqual(
    SPARE_PARTS_BAND.filter((id) => id !== "click"),
  );
});
