import { describe, expect, it } from "bun:test";
import { bandFor, isBomBassTrack } from "./band.ts";
import {
  capNonEnsembleCast,
  isEnsembleSong,
  MAX_NON_ENSEMBLE_CAST,
  resolveRiserCastIds,
} from "./songCasting.ts";
import { SONGBOOK } from "./songbook.ts";
import type { Piece } from "./musicTypes.ts";

describe("S-50 Non-Ensemble 5-Performer Cap & Bom Bass Routing", () => {
  it("identifies Ensemble songs vs regular songs", () => {
    expect(isEnsembleSong("intro")).toBe(true);
    expect(isEnsembleSong("The First Hello")).toBe(true);
    expect(isEnsembleSong({ title: "The First Hello" })).toBe(true);
    expect(isEnsembleSong({ title: "Custom Show", ensemble: true })).toBe(true);
    expect(isEnsembleSong("tabby-solo")).toBe(false);
    expect(isEnsembleSong({ id: "found", title: "Found Object" })).toBe(false);
  });

  it("caps non-Ensemble cast at MAX_NON_ENSEMBLE_CAST (5) while prioritizing leadCastId", () => {
    const raw = ["watt", "cue", "tabby", "clank", "fuzz", "click", "thrum"];
    const capped = capNonEnsembleCast(raw, { id: "found", title: "Found Object" }, "tabby");
    expect(capped.length).toBe(MAX_NON_ENSEMBLE_CAST);
    expect(capped[0]).toBe("tabby");

    const ensemble = capNonEnsembleCast(raw, { id: "intro", title: "The First Hello" }, "tabby");
    expect(ensemble.length).toBe(raw.length);
  });

  it("caps resolveRiserCastIds for non-Ensemble songs and allows full riser for Ensemble songs", () => {
    const nonEnsemblePiece = {
      kind: "motesong",
      title: "Found Object",
      lead: "tabby",
      key: "C",
      mode: "major",
      bpm: 100,
      beats: 16,
      chords: [],
      tracks: [],
      sections: [],
      description: "",
      stage: ["tabby", "watt", "cue", "band"],
    } as unknown as Piece;

    const riser = resolveRiserCastIds(nonEnsemblePiece, ["tabby", "watt", "cue"]);
    expect(3 + riser.length).toBeLessThanOrEqual(MAX_NON_ENSEMBLE_CAST);

    const ensemblePiece = {
      ...nonEnsemblePiece,
      title: "The First Hello",
    } as unknown as Piece;
    const ensembleRiser = resolveRiserCastIds(ensemblePiece, ["tabby", "watt", "cue"]);
    expect(ensembleRiser.length).toBeGreaterThan(2);
  });

  it("routes pure 'bom' bass-pad tracks to MIDI band bass without spawning an extra singer", () => {
    const mockPiece = {
      kind: "motesong",
      title: "Test Bom Piece",
      lead: "tabby",
      key: "C",
      mode: "major",
      bpm: 100,
      beats: 8,
      chords: [{ degree: 0, tones: [0, 4, 7], beat: 0, beats: 4 }],
      sections: [],
      description: "",
      tracks: [
        {
          id: "tabby",
          phrases: ["hello world"],
          events: [{ beat: 0, beats: 2, midi: 60, text: "", line: 0 }],
        },
        {
          id: "clank",
          events: [
            { beat: 0, beats: 2, midi: 36, text: "bom" },
            { beat: 2, beats: 2, midi: 43, text: "bom" },
          ],
        },
      ],
    } as unknown as Piece;

    expect(isBomBassTrack(mockPiece.tracks[0]!)).toBe(false);
    expect(isBomBassTrack(mockPiece.tracks[1]!)).toBe(true);

    const band = bandFor(mockPiece);
    const bassPart = band.find((b) => b.id === "bass");
    expect(bassPart).toBeDefined();
    expect(bassPart!.channel).toBe(10);
    expect(bassPart!.program).toBe(33);
    expect(bassPart!.notes.length).toBe(2);

    // Check real SONGBOOK piece: pure "bom" pad bass is routed to piece.band, not a singing track
    const foundEntry = SONGBOOK.find((s) => s.id === "found");
    if (foundEntry) {
      const piece = foundEntry.make();
      const bomOnlyTracks = piece.tracks.filter(isBomBassTrack);
      expect(bomOnlyTracks.length).toBe(0);
    }
  });
});
