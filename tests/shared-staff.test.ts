import { expect, test } from "bun:test";
import { measures } from "../src/choir/meter";
import { PPQ } from "../src/choir/midi";
import { planSystemStaves } from "../src/ui/sharedStaff";

const bars = measures({ beats: 16 });
const note = (pitch: number, part: number, beat: number, beats = 1) => ({
  pitch, part, index: 0, start: beat * PPQ, end: (beat + beats) * PPQ,
});

test("alternating bass and treble phrases share a staff and keep their note references", () => {
  const notes = [note(38, 1, 0), note(69, 0, 4), note(60, 1, 12)];
  expect(planSystemStaves(notes, bars)).toEqual([
    { clefs: ["bass", "treble", "treble", "treble"], events: notes },
  ]);
});

test("nearby simultaneous voices share one clef through rests", () => {
  for (const [low, high] of [[45, 55], [54, 66], [59, 71]]) {
    const notes = [note(low, 0, 4), note(high, 1, 4)];
    const staves = planSystemStaves(notes, bars);
    expect(staves).toHaveLength(1);
    expect(new Set(staves[0].clefs).size).toBe(1);
    expect(staves[0].events).toEqual(notes);
  }
  expect(planSystemStaves([], bars)[0].clefs).toEqual(Array(4).fill("treble"));
});

test("a low note held into a high voice's bar counts toward the split", () => {
  const low = note(43, 0, 3, 2), high = note(74, 1, 4);
  expect(planSystemStaves([low, high], bars)).toEqual([
    { clefs: Array(4).fill("treble"), events: [high] },
    { clefs: Array(4).fill("bass"), events: [low] },
  ]);
});
