import type { Chord, Piece } from "./music.ts";
import { BAND_SETUP, KICK, type BandNote, type BandPart } from "./band.ts";

/** Place pitch class `pc` closest to `centre`. */
const near = (pc: number, centre: number): number => {
  const base = centre - ((((centre - pc) % 12) + 12) % 12);
  return centre - base > 6 ? base + 12 : base;
};

/** Clean triad voicing around middle C (`centre = 61`). */
function simpleTriad(chord: Pick<Chord, "tones">, centre = 61): number[] {
  const [root, third, fifth] = chord.tones;
  return [root, third, fifth].map((pc) => near(pc, centre)).sort((a, b) => a - b);
}

/** Push simultaneous sustained keys notes (no arpeggiated clutter). */
function pushSustainedChord(
  keys: BandNote[],
  notes: readonly number[],
  beat: number,
  beats: number,
  vel: number,
): void {
  const dur = Math.max(0.5, beats - 0.2);
  for (const midi of notes) {
    keys.push({ beat, beats: dur, midi, vel });
  }
}

/** Resolve active section name and start beat for `beat`. */
function sectionAtBeat(piece: Piece, beat: number): { name: string; startBeat: number } {
  const sections = piece.sections ?? [];
  let active = { name: "", beat: 0 };
  for (const s of sections) {
    if (s.beat <= beat + 1e-6) active = s;
  }
  return { name: active.name.toLowerCase(), startBeat: active.beat };
}

/**
 * Simple, intimate MIDI accompaniment for `"Found Things"`:
 * - Intro: a single soft tonic breath (D root + open fifth) in bar 1, then silence as Tracker walks on.
 * - Verse 1 Line 1: completely a cappella (zero instruments while Tracker introduces himself).
 * - Verse 1 Lines 2–4: bass root enters gently under Tabby, warm 2-note dyad under Gruff, simple triad under Clacker.
 * - Zero click-track side-stick / hi-hat ticks anywhere in the song; only a soft low heartbeat kick in Choruses 3–4.
 */
export function foundThingsBand(piece: Piece): BandPart[] {
  const chords = piece.chords;
  if (!chords.length) return [];

  const bass: BandNote[] = [];
  const keys: BandNote[] = [];
  const drums: BandNote[] = [];

  const verse1Sec = (piece.sections ?? []).find((s) => s.name.toLowerCase() === "verse 1");
  const firstVerse1ChordBeat = verse1Sec
    ? chords.find((c) => c.beat >= verse1Sec.beat - 1e-6)?.beat ?? verse1Sec.beat
    : 8;

  for (const c of chords) {
    const ctx = sectionAtBeat(piece, c.beat);
    const root = near(c.tones[0], 38);
    const fifth = near(c.tones[2], root + 7);
    const triad = simpleTriad(c, 61);

    // 1. Intro (bar 1 before quiet walk-on rest): one soft D root + open fifth breath, zero percussion.
    if (ctx.name === "intro" || c.beat === 0) {
      bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats - 0.5), midi: root, vel: 56 });
      const openFifth = [near(c.tones[0], 58), near(c.tones[2], 65)];
      pushSustainedChord(keys, openFifth, c.beat, Math.max(1.5, c.beats - 0.5), 34);
      continue;
    }

    // 2. Finale ("Belong"): warm sustained tonic chord & bass root, zero drums.
    if (ctx.name === "finale") {
      bass.push({ beat: c.beat, beats: Math.max(2, c.beats - 0.15), midi: root, vel: 76 });
      pushSustainedChord(keys, triad, c.beat, Math.max(2, c.beats - 0.15), 44);
      continue;
    }

    // 3. Verse 1: Line 1 is strictly a cappella; Lines 2–4 layer in one simple element at a time.
    if (ctx.name === "verse 1") {
      const inSungVerse1 = c.beat - firstVerse1ChordBeat;
      if (inSungVerse1 < 8 - 1e-6) {
        // Line 1 ("I was a tape left in a drawer"): zero instruments!
        continue;
      }
      if (inSungVerse1 < 16 - 1e-6) {
        // Line 2 ("I was a screen that lost its glow"): warm sustained bass root only.
        bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats - 0.25), midi: root, vel: 58 });
        continue;
      }
      if (inSungVerse1 < 24 - 1e-6) {
        // Line 3 ("I was a tangle left for dead"): bass root + quiet 2-note root/third dyad.
        bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats - 0.25), midi: root, vel: 62 });
        pushSustainedChord(keys, triad.slice(0, 2), c.beat, c.beats, 34);
        continue;
      }
      // Line 4 ("I was the keys by the back door") + reaction turnaround: bass root + simple 3-note triad.
      bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats - 0.25), midi: root, vel: 64 });
      pushSustainedChord(keys, triad, c.beat, c.beats, 38);
      continue;
    }

    // 4. Bridge: intimate sustained bass + quiet 3-note triad while Folio, Neon, and Chip walk on.
    if (ctx.name === "bridge") {
      bass.push({ beat: c.beat, beats: Math.max(1.5, c.beats - 0.25), midi: root, vel: 62 });
      pushSustainedChord(keys, triad, c.beat, c.beats, 36);
      continue;
    }

    // 5. Choruses 1–4: gradual warmth across choruses, zero click track.
    if (ctx.name.startsWith("chorus")) {
      const chorusNum =
        ctx.name === "chorus 1" ? 1
        : ctx.name === "chorus 2" ? 2
        : ctx.name === "chorus 3" ? 3
        : 4;
      const lift = (chorusNum - 1) * 3;
      const inChorus = c.beat - ctx.startBeat;
      const isLastCadence = inChorus >= 28;

      if (chorusNum === 1 || c.beats < 4) {
        bass.push({ beat: c.beat, beats: Math.max(0.9, c.beats - 0.2), midi: root, vel: 70 + lift });
      } else {
        bass.push({ beat: c.beat, beats: 1.8, midi: root, vel: 72 + lift });
        bass.push({ beat: c.beat + 2, beats: 1.75, midi: fifth, vel: 62 + lift });
      }

      pushSustainedChord(keys, triad, c.beat, c.beats, 40 + lift);

      // Soft low heartbeat kick on beat 1 only in Choruses 3 & 4 (never a click track).
      if (chorusNum >= 3 && !isLastCadence) {
        for (let b = 0; b < c.beats - 1e-6; b += 4) {
          drums.push({ beat: c.beat + b, beats: 0.25, midi: KICK, vel: chorusNum === 3 ? 36 : 42 });
        }
      }
      continue;
    }

    // 6. Verses 2 & 3: simple sustained bass + simple sustained 3-note triad, zero percussion.
    const isVerse3 = ctx.name === "verse 3";
    bass.push({ beat: c.beat, beats: isVerse3 && c.beats >= 4 ? 2.6 : Math.max(1.5, c.beats - 0.25), midi: root, vel: isVerse3 ? 68 : 65 });
    if (isVerse3 && c.beats >= 4) {
      bass.push({ beat: c.beat + 2.75, beats: 1.05, midi: fifth, vel: 54 });
    }
    pushSustainedChord(keys, triad, c.beat, c.beats, isVerse3 ? 40 : 38);
  }

  return [
    { id: "bass", channel: BAND_SETUP.bass.channel, program: BAND_SETUP.bass.program, notes: bass },
    { id: "keys", channel: BAND_SETUP.keys.channel, program: BAND_SETUP.keys.program, notes: keys },
    ...(drums.length
      ? [{ id: "drums" as const, channel: BAND_SETUP.drums.channel, program: BAND_SETUP.drums.program, notes: drums }]
      : []),
  ];
}
