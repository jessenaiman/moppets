import { fitLine } from "@chimera/song/fit.ts";
import type { Lang, Syllable } from "@chimera/wasm/types.ts";
import { chimeraReady, lyricsToSyllables } from "../chimera.ts";
import type { ScoreEvent } from "../musicTypes.ts";
import type { MidiTrackIn } from "./types.ts";

export function monophonizeMidiNotes(notes: MidiTrackIn["notes"]) {
  const sorted = notes
    .filter((n) => n.beats > 0.02)
    .map((n) => ({ ...n, beats: Math.max(0.08, n.beats) }))
    .sort((a, b) => a.beat - b.beat || b.midi - a.midi);
  const out: typeof sorted = [];
  for (const n of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(n.beat - prev.beat) < 0.02) continue;
    if (prev && prev.beat + prev.beats > n.beat) prev.beats = Math.max(0.06, n.beat - prev.beat);
    out.push(n);
  }
  return out;
}

export function splitLyricsSafe(text: string, lang: Lang = "en"): Syllable[] {
  if (chimeraReady()) return lyricsToSyllables(text, lang);
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => ({
      text: w,
      onset: [],
      nucleus: { ipa: "ɑ" },
      coda: [],
      wordEnd: true,
      phraseEnd: false,
    }));
}

/**
 * Fit `syls` onto `mono` MIDI notes using CHIMERA's official `fitLine` (`@chimera/song/fit.ts`),
 * preserving authored MIDI beat positions whenever note counts match and advancing beats cleanly otherwise.
 */
export function fitSyllablesToMidiNotes(
  syls: Syllable[],
  mono: readonly { beat: number; beats: number; midi: number; vel?: number }[],
  padWord: string,
): ScoreEvent[] {
  if (!mono.length) return [];
  if (!syls.length) {
    return mono.map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, vel: n.vel ?? 85, text: padWord }));
  }
  const fitted = fitLine(
    syls,
    mono.map((n) => [n.midi, n.beats] as const),
  );
  if (fitted.notes.length === mono.length) {
    return fitted.notes.map((fn, i) => ({
      beat: mono[i]!.beat,
      beats: mono[i]!.beats,
      midi: fn.midi,
      vel: mono[i]!.vel ?? 85,
      text: fn.syl.melisma ? "~" : fn.syl.text || padWord,
    }));
  }
  let cursor = mono[0]!.beat;
  const meanVel = Math.round(mono.reduce((s, n) => s + (n.vel ?? 85), 0) / mono.length);
  return fitted.notes.map((fn) => {
    const ev: ScoreEvent = {
      beat: cursor,
      beats: fn.beats,
      midi: fn.midi,
      vel: meanVel,
      text: fn.syl.melisma ? "~" : fn.syl.text || padWord,
    };
    cursor += fn.beats;
    return ev;
  });
}
