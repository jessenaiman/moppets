import { candidates, chordInfo, rng, scalePitch, type Chord, type KeyName, type Piece, type ScaleMode, type Track } from "../musicTypes.ts";
import { CREATURE_CALLS, findGroove, findMode, findPalette, findProgression } from "../theory.ts";
import { pickNear, RANGES } from "./compose.ts";

const MOPPET_WORDS = ["jam", "hat", "sock", "toast", "stitch", "felt", "thread", "lamp", "key", "spool", "bow", "star", "friend", "song", "red", "door", "squeak", "hum", "dust", "shine"];

export interface InventOptions {
  seed: number;
  key: KeyName;
  mode: ScaleMode;
  progression: string;
  groove: string;
  palette: string;
  soul: boolean;
}

export const DEFAULT_INVENTION: InventOptions = { seed: 404, key: "D", mode: "major", progression: "doowop", groove: "bossa", palette: "beatband", soul: true };

function inventPassage(random: () => number, tracks: Record<string, Track>, degrees: number[], o: InventOptions, at: number, words: boolean, leadId = "cue"): Chord[] {
  const { key, mode } = o;
  const groove = findGroove(o.groove);
  const chords: Chord[] = [];
  const lead = tracks[leadId];
  let previous = scalePitch(0, key, mode) + (leadId === "cue" ? 12 : 0);
  degrees.forEach((degree, b) => {
    const bar = at + b, triad = [degree, degree + 2, degree + 4];
    chords.push({ ...chordInfo(degree, key, mode), beat: bar * 4, beats: 4 });
    const lastBar = b === degrees.length - 1;
    const rhythm = lastBar ? [1, 1, 2] : groove.cells[Math.floor(random() * groove.cells.length)];
    let beat = 0;
    rhythm.forEach((dur, j) => {
      const strong = Math.abs(beat % 2) < 1e-9, last = lastBar && j === rhythm.length - 1;
      let pool = candidates(strong ? triad : [0, 1, 2, 3, 4, 5, 6], key, mode, RANGES[leadId]);
      if (!strong) { const near = pool.filter((n) => Math.abs(n - previous) <= 2); if (near.length) pool = near; }
      const midi = last ? candidates([0], key, mode, RANGES[leadId]).sort((a, c) => Math.abs(a - previous) - Math.abs(c - previous))[0] : pickNear(pool, previous, random);
      lead.events.push({ beat: bar * 4 + beat, beats: dur, midi, text: words ? MOPPET_WORDS[Math.floor(random() * MOPPET_WORDS.length)] : groove.scat[Math.floor(random() * groove.scat.length)], strong });
      previous = midi; beat += dur;
    });
    const seats: [string, number][] = [["neon", triad[0]], ["watt", triad[1]], ["tabby", triad[2]], ["gruff", triad[(b + 1) % 3]]];
    for (const [id, member] of seats) {
      if (id === leadId) continue;
      const t = tracks[id], range = RANGES[id];
      for (let p = 0; p < 4; p += groove.pad) {
        const midi = pickNear(candidates([member], key, mode, range), t.events[t.events.length - 1]?.midi ?? (range[0] + range[1]) / 2, random, 7);
        t.events.push({ beat: bar * 4 + p, beats: groove.pad, midi, text: id === "gruff" ? "bom" : id === "tabby" ? "oo" : "doo" });
      }
    }
    const bass = tracks.clank, roots = candidates([degree], key, mode, RANGES.clank), fifths = candidates([degree + 4], key, mode, RANGES.clank);
    let b2 = 0;
    groove.bass.forEach((dur, i) => {
      bass.events.push({ beat: bar * 4 + b2, beats: dur, midi: pickNear(i % 2 === 1 && fifths.length ? fifths : roots, bass.events[bass.events.length - 1]?.midi ?? 44, random, 12), text: "bom" });
      b2 += dur;
    });
  });
  return chords;
}

export function invent(options: Partial<InventOptions> = {}): Piece {
  const o: InventOptions = { ...DEFAULT_INVENTION, ...options };
  const groove = findGroove(o.groove), mode = findMode(o.mode), progression = findProgression(o.progression), palette = findPalette(o.palette);
  const random = rng(o.seed);
  const degrees = [...progression.degrees, mode.approach, 0];
  const tracks: Record<string, Track> = Object.fromEntries(Object.keys(RANGES).map((id) => [id, { id, events: [] }]));
  const chords = inventPassage(random, tracks, degrees, o, 0, false);
  let barsUsed = 8;
  if (o.soul) {
    chords.push(...inventPassage(random, tracks, degrees, o, barsUsed, true, "watt")); barsUsed += 8;
    chords.push(...inventPassage(random, tracks, [3, mode.approach, 3, 0], o, barsUsed, true, "tabby")); barsUsed += 4;
    chords.push(...inventPassage(random, tracks, degrees, o, barsUsed, false)); barsUsed += 8;
    const tag = barsUsed * 4;
    chords.push({ ...chordInfo(mode.approach, o.key, o.mode), beat: tag, beats: 2 }, { ...chordInfo(0, o.key, o.mode), beat: tag + 2, beats: 6 });
    for (const [id, deg] of [["cue", 0], ["neon", 2], ["watt", 4], ["tabby", 7], ["gruff", 4], ["clank", 0]] as [string, number][]) {
      tracks[id].events.push({ beat: tag + 2, beats: 6, midi: candidates([deg], o.key, o.mode, RANGES[id]).pop()!, text: "Jam" });
    }
    barsUsed += 2;
  }
  const cameos: Piece["cameos"] = [];
  palette.creatures.forEach((creature, i) => {
    const calls = CREATURE_CALLS[creature] ?? [];
    for (let bar = 7 + i * 2; bar < barsUsed - 2; bar += 8) cameos.push({ creature, call: calls[Math.floor(random() * calls.length)], beat: bar * 4 + 2 });
  });
  const mood = `${progression.label.split(" · ")[0]} in ${o.key} ${mode.label} · ${groove.label} · ${palette.label}${o.soul ? " · Moppet-soul arrangement" : ""}`;
  return { kind: "school", title: "A Small & Strange Invention", seed: o.seed >>> 0, key: o.key, mode: o.mode, bpm: groove.bpm, beats: barsUsed * 4, chords, tracks: Object.keys(RANGES).map((id) => tracks[id]), description: mood, beat: palette.beatbox ? groove.beat : undefined, cameos: cameos.length ? cameos : undefined };
}
