import { expect, test } from "bun:test";
import type { Piece } from "../src/choir/music";
import { resolveRiserCastIds } from "../src/choir/songCasting";
import { castCanopyStage } from "../src/stage/canopyPerformance";

test("Hoot recasts the stage and its cues while preserving the source performance", () => {
  const note = { beat: 0, beats: 4, midi: 62, text: "oo" };
  const score: Piece = {
    title: "Hoot, Take 404", description: "", kind: "motesong", key: "C", mode: "major",
    bpm: 112, beats: 4, chords: [], stage: ["tally", "deck", "click"],
    tracks: ["tally", "deck", "click"].map(id => ({ id, events: [note] })),
    cameraCues: [{ beat: 0, beats: 4, preset: "two-shot", who: "deck", focus: ["deck", "click"] }],
  };
  const before = structuredClone(score);
  const { piece, sourceVoices } = castCanopyStage(score);
  expect(piece.stage).toEqual(["tally", "thrum", "chip", "click"]);
  expect(piece.tracks.map(t => t.id)).toEqual(["tally", "thrum", "chip"]);
  expect(sourceVoices.get("thrum")).toBe("deck");
  expect(sourceVoices.get("chip")).toBe("click");
  expect(sourceVoices.get("click")).toBeNull();
  expect(resolveRiserCastIds(piece, piece.stage!)).toEqual(["clank"]);
  expect(piece.cameraCues?.[0].focus).toEqual(["thrum", "chip"]);
  expect(piece.tracks[1].events).toBe(score.tracks[1].events);
  expect(score).toEqual(before);
  expect(castCanopyStage(piece).piece).toBe(piece);
});
