import type { Lang, Syllable } from "@chimera/wasm/types.ts";
import { lyricsToSyllables } from "../chimera.ts";
import type { ScoreEvent, Track } from "../music.ts";

const WORD_RUN = /[^\s.,;:!?，。！？；：、\uFF64\uFF61]+/gu;

function findHoldSlots(text: string, lang: Lang): { holds: number[]; base: number } {
  const holds: number[] = [];
  let base = 0;
  for (const word of text.match(WORD_RUN) ?? []) {
    const clean = word.replace(/_/g, "");
    if (!clean || clean === "-" || clean === "~") {
      if (clean === "-" || clean === "~") base += 1;
      continue;
    }
    const pieces = lyricsToSyllables(clean, lang).map((s) => [...s.text].length);
    if (!pieces.length) continue;
    let letters = 0;
    for (const ch of word) {
      if (ch !== "_") { letters++; continue; }
      let k = 0, end = pieces[0] ?? 0;
      while (k < pieces.length - 1 && end < letters) end += pieces[++k]!;
      holds.push(base + k);
    }
    base += pieces.length;
  }
  return { holds, base };
}

export function sungSyllables(text: string, lang: Lang = "en"): Syllable[] {
  if (!text.includes("_")) return lyricsToSyllables(text, lang);
  const syl = lyricsToSyllables(text.replace(/_/g, ""), lang);
  const { holds, base } = findHoldSlots(text, lang);
  if (base !== syl.length) throw new Error(`can't place the holds in "${text}"`);
  const out: Syllable[] = [];
  syl.forEach((s, i) => {
    const n = holds.filter((h) => h === i).length;
    out.push(n ? { ...s, phraseEnd: false } : s);
    for (let j = 0; j < n; j++) {
      out.push({ text: "~", onset: [], nucleus: s.nucleus, coda: [], melisma: true, wordEnd: s.wordEnd, phraseEnd: j === n - 1 && s.phraseEnd });
    }
  });
  return out;
}

export function trackArticulation(track: Track, lang: Lang = "en"): Map<ScoreEvent, Syllable> {
  const result = new Map<ScoreEvent, Syllable>();
  const lines = new Map<number, { syllables: Syllable[]; used: number }>();
  let prevSyl: Syllable | undefined;
  for (const event of track.events) {
    if (event.line !== undefined && track.phrases) {
      const line = lines.get(event.line) ?? { syllables: sungSyllables(track.phrases[event.line], lang), used: 0 };
      if (!line.syllables.length) throw new Error(`${track.id}: empty lyric line`);
      const s = line.syllables[line.used % line.syllables.length]!;
      result.set(event, s); prevSyl = s; line.used++; lines.set(event.line, line);
    } else if ((event.text === "~" || event.text === "-") && prevSyl) {
      const held: Syllable = { text: "~", onset: [], nucleus: prevSyl.nucleus, coda: [], melisma: true, wordEnd: prevSyl.wordEnd, phraseEnd: false };
      result.set(event, held); prevSyl = held;
    } else {
      const syllables = lyricsToSyllables(event.text, lang);
      if (syllables.length !== 1) throw new Error(`${track.id}: expected one syllable for "${event.text}", found ${syllables.length}`);
      result.set(event, syllables[0]!); prevSyl = syllables[0];
    }
  }
  for (const [index, line] of lines) {
    if (line.used % line.syllables.length) throw new Error(`${track.id}: lyric line ${index + 1} has ${line.syllables.length} syllables for ${line.used} notes`);
  }
  return result;
}
