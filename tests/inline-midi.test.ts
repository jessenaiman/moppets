import { expect, test } from "bun:test";
import { midiBytes, parseMidi, scoreFromMidi } from "../src/choir/midi";
import type { Piece } from "../src/choir/music";

const song: Piece = {
  kind: "motesong", title: "Test duet", description: "", key: "G", mode: "major",
  bpm: 120, beats: 4, chords: [],
  tracks: [{ id: "tabby", phrases: ["Clip clop"], events: [
    { beat: 0, beats: 1, midi: 64, line: 0, text: "" },
    { beat: 2, beats: 1, midi: 67, line: 0, text: "" },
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
  expect(track.events[1]).toMatchObject({ added: true, midi: 69, beats: 0.5, text: "hey" });
  expect(scoreFromMidi(piece, file).piece.tracks[0]).toBe(track);
});

test("an unlabelled extra MIDI note retains the existing syllable-count safeguard", () => {
  const file = parseMidi(midiBytes(song));
  file.tracks.find(t => t.name === "tabby")!.notes.push({ beat: 3, beats: 1, midi: 67 });
  const { piece, kept } = scoreFromMidi(song, file);
  expect(kept.length).toBe(1);
  expect(piece.tracks[0]).toBe(song.tracks[0]);
});
