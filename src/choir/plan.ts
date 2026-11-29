/**
 * Score → gestures, through the engine's own lyric and singing planners (main thread: they
 * allocate). Melody and timing come from the score; how a Moppet colours them is character.ts.
 */
import { EnglishG2P, lyricsToSyllables, planPhrases, planSong } from "@chimera/wasm/engine.ts";
import { midiToHz } from "./singerCore.ts";
import type { Gesture, Syllable } from "@chimera/wasm/types.ts";
import type { Piece, ScoreEvent, Track } from "./music.ts";
import type { MoppetVoice } from "./voices.ts";

import { beatSeconds, LEAD_IN } from "./timeline.ts";
export { beatSeconds, LEAD_IN, pieceSeconds, TAIL } from "./timeline.ts";

export interface TrackPlan {
  id: string;
  gestures: Gesture[];
  firstMidi: number;
  /** when this singer's last gesture has finished (s, on the timeline) */
  end: number;
  /** this piece lets the voice's velum recipe colour its vowels */
  nasal: boolean;
}

/**
 * A sung line's syllables, with its holds: `_` straight after a syllable holds its vowel onto one
 * more note per mark ("ma_ny" sings ma-a-ny over three notes, "made__" holds "made" over three).
 * The engine's own mark, a lone "-" or "~" between words, holds the syllable before it too.
 * A hold is a melisma syllable: the vowel carries on to the next note's pitch, and the held
 * syllable's closing consonants wait for the last of its notes.
 */
export function sungSyllables(text: string): Syllable[] {
  if (!text.includes("_")) return lyricsToSyllables(text);
  const syl = lyricsToSyllables(text.replace(/_/g, ""));
  // where each mark falls: the syllable that ends at or after the letters before it, per word
  const holds: number[] = []; // after which syllable, once per mark
  let base = 0;
  for (const word of text.match(/[A-Za-z'][A-Za-z'\-_]*/g) ?? []) {
    const clean = word.replace(/_/g, "");
    const pieces = lyricsToSyllables(clean).map((s) => s.text.length);
    let letters = 0;
    for (const ch of word) {
      if (ch !== "_") {
        letters++;
        continue;
      }
      let k = 0, end = pieces[0] ?? 0;
      while (k < pieces.length - 1 && end < letters) end += pieces[++k];
      holds.push(base + k);
    }
    base += pieces.length;
  }
  if (base !== syl.length) throw new Error(`can't place the holds in "${text}"`);
  const out: Syllable[] = [];
  syl.forEach((s, i) => {
    const n = holds.filter((h) => h === i).length;
    out.push(n ? { ...s, phraseEnd: false } : s);
    for (let j = 0; j < n; j++) out.push({ text: "~", onset: [], nucleus: s.nucleus, coda: [], melisma: true, wordEnd: s.wordEnd, phraseEnd: j === n - 1 && s.phraseEnd });
  });
  return out;
}

/** Attach the line's syllables before splitting the performance at MIDI rests. */
function trackArticulation(track: Track): Map<ScoreEvent, Syllable> {
  const result = new Map<ScoreEvent, Syllable>();
  const lines = new Map<number, { syllables: Syllable[]; used: number }>();
  for (const event of track.events) {
    if (event.line !== undefined && track.phrases) {
      const line = lines.get(event.line) ?? { syllables: sungSyllables(track.phrases[event.line]), used: 0 };
      if (!line.syllables.length) throw new Error(`${track.id}: empty lyric line`);
      result.set(event, line.syllables[line.used % line.syllables.length]);
      line.used++;
      lines.set(event.line, line);
    } else {
      const syllables = lyricsToSyllables(event.text);
      if (syllables.length !== 1) throw new Error(`${track.id}: expected one syllable for "${event.text}", found ${syllables.length}`);
      result.set(event, syllables[0]);
    }
  }
  for (const [index, line] of lines) {
    if (line.used % line.syllables.length) throw new Error(`${track.id}: lyric line ${index+1} has ${line.syllables.length} syllables for ${line.used} notes`);
  }
  return result;
}

/** The dictionary lives in the engine, one per page: any instance reads it (load it before planning). */
const g2p = new EnglishG2P();

/**
 * A skit's lines, spoken: each line through the speech planner at the Moppet's speaking pitch,
 * starting on its beat and sped up only if the planner's natural pace would run past its slot.
 */
function planSpeech(track: Track, piece: Piece, v: MoppetVoice): TrackPlan {
  const gestures: Gesture[] = [];
  const beat = beatSeconds(piece);
  let end = LEAD_IN;
  for (const e of track.events) {
    const phrases = g2p.toPhrases(e.text);
    if (!phrases.length) continue;
    const t0 = LEAD_IN + e.beat * beat, slot = e.beats * beat;
    const opts = { body: v.body, t0, f0: midiToHz(e.midi) };
    let plan = planPhrases(phrases, opts);
    if (plan.end - t0 > slot) plan = planPhrases(phrases, { ...opts, rate: Math.min(1.6, (plan.end - t0) / slot) });
    gestures.push(...plan.gestures);
    end = Math.max(end, plan.end + 0.3);
  }
  return { id: track.id, gestures, firstMidi: track.events[0].midi, end, nasal: true };
}

/**
 * Populate CHIMERA's native vocal-attack timing (`voiceLag` + `onsetShare`, see `crates/chimera/src/phonetics/sing.rs`
 * and `mandarin.rs`) when a front end leaves them unset:
 * - MIDI note-on (`t0`) and note duration (`beats`) stay 100% on the exact MIDI grid.
 * - `voiceLag` tucks a consonant's burst/aspiration (Voice Onset Time) just ahead of the beat so vocal fold
 *   phonation blooms right on the beat instead of lagging behind an aspirated stop or fricative.
 * - `onsetShare` (0.55) scales consonant clusters inside fast 8th/16th notes so vowels keep full body.
 */
function withSungAttack(syl: Syllable): Syllable {
  if (syl.melisma || !syl.onset.length) return syl;
  if (syl.voiceLag !== undefined && syl.onsetShare !== undefined) return syl;
  const last = syl.onset[syl.onset.length - 1]!;
  const prev = syl.onset[syl.onset.length - 2];
  let lag = syl.voiceLag;
  if (lag === undefined) {
    const ipa = last.ipa;
    if (ipa === "p" || ipa === "t" || ipa === "k") {
      const deaspirated = prev?.ipa === "s" || last.aspirated === false;
      lag = deaspirated ? 0.015 : (last.vot ?? 0.048);
    } else if (ipa === "tʃ") {
      lag = 0.036;
    } else if (ipa === "s" || ipa === "ʃ" || ipa === "f" || ipa === "θ" || ipa === "h") {
      lag = 0.028;
    } else if (ipa === "b" || ipa === "d" || ipa === "g" || ipa === "dʒ" || ipa === "v" || ipa === "ð" || ipa === "z" || ipa === "ʒ") {
      lag = 0.014;
    }
  }
  return {
    ...syl,
    ...(lag !== undefined && lag > 0 ? { voiceLag: lag } : {}),
    onsetShare: syl.onsetShare ?? 0.55,
  };
}

export function planTrack(track: Track, piece: Piece, v: MoppetVoice): TrackPlan {
  if (piece.kind === "skit") return planSpeech(track, piece, v);
  const gestures: Gesture[] = [];
  const beat = beatSeconds(piece);
  // Keep sung vowels oral and clear; resting velum posture supplies subtle character colour.
  const nasal = false;
  const syllables = trackArticulation(track);
  const isFrontLead = Boolean(piece.lead && track.id === piece.lead && track.phrases?.length);
  let group: ScoreEvent[] = [];
  let end = LEAD_IN;
  const flush = () => {
    if (!group.length) return;
    const notes = group.map((e) => {
      const syl = syllables.get(e)!;
      return {
        midi: e.midi,
        beats: e.beats,
        syl: isFrontLead ? withSungAttack(syl) : syl,
      };
    });
    // Exact MIDI beat grid (`t0 = LEAD_IN + beat * beatSeconds`, `beats = e.beats`).
    const plan = planSong(notes, { body: v.body, bpm: piece.bpm, t0: LEAD_IN + group[0].beat * beat, vibrato: v.vibrato });
    gestures.push(...plan.gestures);
    end = Math.max(end, plan.end + 0.3);
    group = [];
  };
  for (const e of track.events) {
    const last = group[group.length - 1];
    if (last && (Math.abs(last.beat + last.beats - e.beat) > 1e-6 || (track.phrases && last.line !== e.line))) flush();
    group.push(e);
  }
  flush();
  return { id: track.id, gestures, firstMidi: track.events[0].midi, end, nasal };
}
