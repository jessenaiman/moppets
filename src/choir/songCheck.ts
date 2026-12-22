/**
 * Checks for a sung line as it is written: its syllables by the pronouncing dictionary against its
 * notes (the lyric planner needs one each), and words whose stress the rhythm turns round. Uses the
 * engine's syllable splitter, so the dictionary must be loaded (g2p.load()) for the counts to match
 * what the singers will plan.
 */
import { sungSyllables } from "./plan.ts";
import type { Lang } from "@chimera/wasm/types.ts";
import type { Song, Sung } from "./songbook.ts";

export interface LineCheck {
  /** the syllables as the dictionary splits the words */
  syllables: string[];
  notes: number;
  /** the line can be sung (one syllable per note) */
  ok: boolean;
  /** what is wrong, or "" */
  problem: string;
  /** a word sung against its stress (a hint, not an error) */
  hint: string;
}

/**
 * `start`: the line's beat in the song (from `lineStarts`), to tell strong beats from weak; a note
 * on a whole beat is strong, one between beats weak.
 */
export function checkSung(s: Pick<Sung, "words" | "rhythm">, start?: number, lang: Lang = "en"): LineCheck {
  const syl = s.words.trim() ? sungSyllables(s.words, lang) : [];
  const syllables = syl.map((x) => x.text);
  const notes = s.rhythm.length;
  const diff = syllables.length - notes;
  const problem = !syllables.length ? "no words" : diff > 0 ? `${diff} syllable${diff > 1 ? "s" : ""} too many: ${syllables.length} for ${notes} notes` : diff < 0 ? `${-diff} syllable${diff < -1 ? "s" : ""} short: ${syllables.length} for ${notes} notes` : "";
  let hint = "";
  if (!problem && start !== undefined) {
    // a word of several syllables whose stressed one falls between beats while another lands on one
    let at = start, word: { text: string; stressed: boolean; onBeat: boolean }[] = [];
    for (let i = 0; i < syl.length && !hint; i++) {
      const onBeat = Math.abs(at - Math.round(at)) < 1e-6;
      // a held note carries its syllable on; only where a syllable starts counts
      if (!syl[i].melisma) word.push({ text: syl[i].text, stressed: syl[i].nucleus.stress === 1, onBeat });
      at += s.rhythm[i];
      if (syl[i].wordEnd) {
        if (word.length > 1 && word.some((w) => w.stressed && !w.onBeat) && word.some((w) => !w.stressed && w.onBeat)) hint = `"${word.map((w) => w.text).join("")}" is sung against its stress (${word.map((w) => (w.stressed ? w.text.toUpperCase() : w.text)).join("·")})`;
        word = [];
      }
    }
  }
  return { syllables, notes, ok: !problem, problem, hint };
}

/** Every problem in a song, as "line: problem" (empty when it can all be sung). */
export function songProblems(song: Song): string[] {
  const out: string[] = [];
  const lang = song.lang ?? "en";
  for (const section of new Set(song.sections))
    for (const l of section.lines) {
      if ("rest" in l) continue;
      for (const s of [l, ...(l.with ?? [])]) {
        const c = checkSung(s, undefined, lang);
        if (!c.ok) out.push(`"${s.words}": ${c.problem}`);
      }
    }
  return out;
}
