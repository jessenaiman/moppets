import { beforeAll, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { call } from "@chimera/wasm/chimera.ts";
import { initEngine } from "../../tools/wasm-harness.ts";
import { bandFor, isBomBassTrack, RETRO_SYNTH_BANK } from "./band.ts";
import { isEnsembleSong, MAX_NON_ENSEMBLE_CAST } from "./songCasting.ts";
import { songProblems } from "./songCheck.ts";
import { parseSongFile } from "./songFile.ts";
import { SONGBOOK } from "./songbook.ts";

beforeAll(async () => {
  await initEngine();
  call("g2pLoad", {
    text: gunzipSync(
      readFileSync(new URL("../../node_modules/chimera-voice/public/data/cmudict.txt.gz", import.meta.url)),
    ).toString(),
  });
});

describe("S-51 Overdrive 404 Retro-Synth Rock-Out", () => {
  it("parses cleanly, passes songProblems with 0 syllable errors, and avoids banned words", () => {
    const raw = readFileSync(path.resolve("songs/overdrive-404.song"), "utf8");
    expect(raw).not.toMatch(/\b(puppet|muppet|henson|moopet|moppet)\b/i);

    const parsed = parseSongFile(raw, "songs/overdrive-404.song");
    expect(parsed.kind).toBe("song");
    if (parsed.kind !== "song") return;

    expect(parsed.id).toBe("overdrive-404");
    expect(parsed.song.title).toBe("Overdrive 404");
    expect(parsed.song.bpm).toBe(132);
    expect(songProblems(parsed.song)).toEqual([]);
  });

  it("is registered in SONGBOOK with <= 5 performers, zero Bom vocal fillers, and retro MIDI synth band", () => {
    const entry = SONGBOOK.find((s) => s.id === "overdrive-404");
    expect(entry).toBeDefined();
    expect(isEnsembleSong(entry!)).toBe(false);

    const piece = entry!.make();
    expect(piece.tracks.length).toBeLessThanOrEqual(MAX_NON_ENSEMBLE_CAST);
    expect(piece.tracks.length).toBe(5);
    expect(piece.tracks.some(isBomBassTrack)).toBe(false);
    expect(piece.beat).toBeDefined();

    const band = bandFor(piece);
    expect(band.some((b) => b.id === "bass" && b.notes.length > 0)).toBe(true);
    expect(band.some((b) => b.id === "keys" && b.notes.length > 0)).toBe(true);
    expect(band.some((b) => b.id === "guitar" && b.notes.length > 0)).toBe(true);
    expect(band.some((b) => b.id === "arp" && b.notes.length > 0)).toBe(true);
    expect(Object.keys(RETRO_SYNTH_BANK)).toContain("synth-bass");
    expect(Object.keys(RETRO_SYNTH_BANK)).toContain("retro-clav");
    expect(Object.keys(RETRO_SYNTH_BANK)).toContain("synth-lead");
    expect(Object.keys(RETRO_SYNTH_BANK)).toContain("overdrive-synth");
  });
});
