import fs from "node:fs";
import path from "node:path";
import { expect, test } from "bun:test";
import type { Piece } from "../src/choir/music";
import { initEngine } from "./harness";

await initEngine();

const { midiBytes, openMidiPiece, parseMidi, scoreFromMidi } = await import("../src/choir/midi");
const { CAST } = await import("../src/choir/voices");

const song: Piece = {
  kind: "motesong", title: "Test duet", description: "", key: "G", mode: "major",
  bpm: 120, beats: 4, chords: [],
  tracks: [{ id: "tabby", phrases: ["Clip clop"], events: [
    { beat: 0, beats: 1, midi: 64, line: 0, text: "", src: { line: 4, tok: 0 } },
    { beat: 2, beats: 1, midi: 67, line: 0, text: "", src: { line: 4, tok: 1 } },
  ] }],
};

test("an inserted sung note survives a MIDI round trip between written syllables", () => {
  const edited = structuredClone(song);
  edited.tracks[0].events.splice(1, 0, { beat: 1.5, beats: 0.5, midi: 69, added: true, text: "hey" });
  const file = parseMidi(midiBytes(edited));
  const { piece, kept } = scoreFromMidi(song, file);
  expect(kept).toEqual([]);
  const track = piece.tracks[0];
  expect(track.phrases).toEqual(["Clip clop", "hey"]);
  expect(track.events.map(e => [e.beat, e.line])).toEqual([[0, 0], [1.5, 1], [2, 0]]);
  expect(track.events[0].src).toEqual({ line: 4, tok: 0 });
  expect(track.events[2].src).toEqual({ line: 4, tok: 1 });
  expect(track.events[1]).toMatchObject({ added: true, midi: 69, beats: 0.5, text: "hey" });
  expect(scoreFromMidi(piece, file).piece.tracks[0]).toBe(track);
});

test("an extra DAW MIDI note fits authored lyrics onto the new notes via fitLine", () => {
  const file = parseMidi(midiBytes(song));
  file.tracks.find(t => t.name === "tabby")!.notes.push({ beat: 3, beats: 1, midi: 67 });
  const { piece, changed, kept } = scoreFromMidi(song, file);
  expect(kept).toEqual([]);
  expect(changed).toEqual(["tabby"]);
  expect(piece.tracks[0].events.map(e => [e.beat, e.midi, e.text])).toEqual([
    [0, 64, "Clip"],
    [2, 67, "clop"],
    [3, 67, "~"],
  ]);
});

test("openMidiPiece + planMidiChannelStems map standalone MIDI channels to CHIMERA voices and beatbox", async () => {
  const { planMidiChannelStems } = await import("../src/choir/midiChannels");
  const raw = fs.readFileSync(path.resolve(import.meta.dir, "../songs/pig-went-out-to-dig.mid"));
  const file = parseMidi(new Uint8Array(raw));
  const { piece } = openMidiPiece(song, file, CAST, "pig-went-out-to-dig.mid");
  expect(piece.tracks).toHaveLength(1);
  expect(CAST.some(c => c.id === piece.tracks[0].id)).toBe(true);
  expect(piece.tracks[0].events.length).toBeGreaterThan(20);
  expect(piece.band?.map(b => b.id)).toEqual(["bass", "guitar", "keys", "arp", "drums"]);

  const stems = planMidiChannelStems(piece, CAST, 48000, Math.ceil((piece.beats * 60 / piece.bpm + 1) * 48000));
  const stemVoiceIds = stems.map(s => s.voiceId);
  expect(stemVoiceIds).toContain("gruff");
  expect(stemVoiceIds).toContain("fuzz");
  expect(stemVoiceIds).toContain("clacker");
  expect(stemVoiceIds).toContain("zap");
  expect(stemVoiceIds).toContain("click");
  const beatStem = stems.find(s => s.kind === "cue");
  expect(beatStem?.kind === "cue" ? beatStem.cue.beat?.notes?.length : 0).toBeGreaterThan(10);

  // Exported MIDI assigns distinct channels to singers (0..8, 15), GM Ch 10 (9) drums, and band (10..14)
  const exported = parseMidi(midiBytes(piece));
  const singerCh = exported.tracks.find(t => t.name === piece.tracks[0].id)?.channel;
  const bassCh = exported.tracks.find(t => t.name === "band bass")?.channel;
  const drumsCh = exported.tracks.find(t => t.name === "band drums")?.channel;
  expect(singerCh).toBe(0);
  expect(bassCh).toBe(10);
  expect(drumsCh).toBe(9);
});
