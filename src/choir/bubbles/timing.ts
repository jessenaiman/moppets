/**
 * Pure note-locked word-level karaoke timing & speech-bubble text resolution.
 * Suppresses non-lexical humming/pad tokens so backing singers do not clutter lead lyrics.
 */
import { shownWords } from "../captions.ts";
import type { Piece, ScoreEvent, Track } from "../musicTypes.ts";

interface LinePass {
  readonly line: number;
  start: number;
  end: number;
  readonly events: ScoreEvent[];
}

export interface KaraokeWordSpan {
  readonly text: string;
  readonly startBeat: number;
  readonly endBeat: number;
}

export interface TrackSpeechDetail {
  readonly text: string;
  readonly startBeat: number;
  readonly endBeat: number;
  readonly words: readonly KaraokeWordSpan[];
}

/** Returns true for non-lexical humming or backing-pad syllables ("oo", "doo", "bom", "da", "mm"). */
export function isPadOnlyText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  return /^(oo+h?|bom|da+|mm+|doo+|hum+|la+|ah+)[!?.…]*$/i.test(clean);
}

function estimateSyllables(word: string): number {
  const letters = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!letters || letters.length <= 3) return 1;
  const trimmed = letters.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function parseRawTokens(rawPhrase: string): { text: string; units: number }[] {
  const parsed: { text: string; units: number }[] = [];
  for (const tok of rawPhrase.trim().split(/\s+/).filter(Boolean)) {
    const holds = (tok.match(/_/g) ?? []).length;
    const clean = shownWords(tok).trim();
    if (!clean) {
      if (parsed.length > 0) parsed[parsed.length - 1]!.units += Math.max(1, holds);
      continue;
    }
    parsed.push({ text: clean, units: estimateSyllables(clean) + holds });
  }
  return parsed;
}

/** Map raw `.song` words (including `_` melisma holds) onto the note events of a sung phrase pass. */
function mapWordsToEvents(
  rawPhrase: string,
  events: readonly ScoreEvent[],
  fallbackStart: number,
  fallbackEnd: number,
): KaraokeWordSpan[] {
  const parsed = parseRawTokens(rawPhrase);
  if (!parsed.length) return [];
  const totalUnits = Math.max(1, parsed.reduce((s, w) => s + w.units, 0));
  const sorted = [...events].sort((a, b) => a.beat - b.beat);
  if (!sorted.length) {
    const dur = Math.max(0.4, fallbackEnd - fallbackStart);
    let acc = 0;
    return parsed.map((w) => {
      const startBeat = fallbackStart + (acc / totalUnits) * dur;
      acc += w.units;
      return { text: w.text, startBeat, endBeat: Math.max(startBeat + 0.08, fallbackStart + (acc / totalUnits) * dur) };
    });
  }
  const n = sorted.length;
  let acc = 0;
  return parsed.map((w) => {
    const u0 = acc / totalUnits;
    acc += w.units;
    const u1 = acc / totalUnits;
    const f0 = u0 * n;
    const f1 = Math.max(f0 + 0.001, u1 * n);
    const i0 = Math.min(n - 1, Math.floor(f0));
    const ev0 = sorted[i0]!;
    const startBeat = ev0.beat + ev0.beats * (f0 - i0);
    const i1 = Math.min(n - 1, Math.max(i0, Math.ceil(f1) - 1));
    const ev1 = sorted[i1]!;
    const endBeat = u1 >= 0.999 ? ev1.beat + ev1.beats : ev1.beat + ev1.beats * Math.min(1, Math.max(0.15, f1 - i1));
    return { text: w.text, startBeat, endBeat: Math.max(startBeat + 0.08, endBeat) };
  });
}

/** Map spoken skit words proportionally by character weight and punctuation pauses. */
function mapSkitWords(text: string, startBeat: number, endBeat: number): KaraokeWordSpan[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const weights = tokens.map((t) => Math.max(2, t.length) + (/[.!?…]$/.test(t) ? 2.6 : /[,;:—–-]$/.test(t) ? 1.6 : 0));
  const total = Math.max(1, weights.reduce((a, b) => a + b, 0));
  const span = Math.max(0.4, endBeat - startBeat);
  let acc = 0;
  return tokens.map((t, i) => {
    const start = startBeat + (acc / total) * span;
    acc += weights[i]!;
    return { text: t, startBeat: start, endBeat: Math.max(start + 0.06, startBeat + (acc / total) * span - 0.03) };
  });
}

function collectLinePasses(track: Track): LinePass[] {
  const passes: LinePass[] = [];
  const lined = track.events.filter((e) => e.line !== undefined).sort((a, b) => a.beat - b.beat);
  for (const e of lined) {
    const prev = passes.length > 0 && passes[passes.length - 1]!.line === e.line ? passes[passes.length - 1] : undefined;
    const eEnd = e.beat + e.beats;
    if (prev && e.beat - prev.end < 4) {
      prev.end = Math.max(prev.end, eEnd);
      prev.events.push(e);
    } else {
      passes.push({ line: e.line!, start: e.beat, end: eEnd, events: [e] });
    }
  }
  return passes;
}

/** Active word-timed lyric pass for `track` at `beat`, or null when humming/resting/silent. */
export function speechDetailForTrack(piece: Piece, track: Track | undefined, beat: number): TrackSpeechDetail | null {
  if (!track || piece.kind === "school") return null;
  if (piece.kind === "skit") {
    const ev = track.events.find((e) => beat >= e.beat - 0.15 && beat < e.beat + e.beats + 0.3);
    const clean = ev?.text.trim() ?? "";
    if (!ev || !clean) return null;
    const endBeat = ev.beat + ev.beats;
    return { text: clean, startBeat: ev.beat, endBeat, words: ev.words?.length ? ev.words : mapSkitWords(clean, ev.beat, endBeat) };
  }
  if (!track.phrases) return null;
  const passes = collectLinePasses(track);
  const matches = passes.filter((p, idx) => {
    const nextStart = idx + 1 < passes.length ? passes[idx + 1]!.start : Infinity;
    const holdBeats = Math.min(1.4, Math.max(0.38, nextStart - p.end - 0.15));
    return beat >= p.start - 0.12 && beat < p.end + holdBeats;
  });
  if (!matches.length) return null;
  const pool = matches.some((p) => beat >= p.start) ? matches.filter((p) => beat >= p.start) : matches;
  const chosen = pool.reduce((best, p) => (p.start > best.start ? p : best), pool[0]!);
  const raw = track.phrases[chosen.line];
  if (!raw) return null;
  const clean = shownWords(raw);
  if (!clean || isPadOnlyText(clean)) return null;
  return { text: clean, startBeat: chosen.start, endBeat: chosen.end, words: mapWordsToEvents(raw, chosen.events, chosen.start, chosen.end) };
}
