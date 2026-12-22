import { measures } from "../meter.ts";
import type { KeyName, Piece, ScaleMode, ScoreEvent, Track } from "../music.ts";
import { sungSyllables } from "../plan.ts";
import type { BandId } from "../band.ts";

export const GRID = 0.25;
export const snap = (b: number) => Math.round(b / GRID) * GRID;
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const SEMI: Record<string, number> = { C: 0, "D♭": 1, Db: 1, D: 2, "E♭": 3, Eb: 3, E: 4, F: 5, "F♯": 6, "F#": 6, G: 7, "A♭": 8, Ab: 8, A: 9, "B♭": 10, Bb: 10, B: 11 };
const MODE_SHIFT: Record<ScaleMode, number> = { major: 0, lydian: 7, mixolydian: 5, dorian: 10, minor: 3, aeolian: 3, phrygian: 8 };
const MAJOR_SIG: readonly [string, boolean][] = [
  ["C", false], ["Db", true], ["D", false], ["Eb", true], ["E", false], ["F", true],
  ["F#", false], ["G", false], ["Ab", true], ["A", false], ["Bb", true], ["B", false],
];
export const DUR_ATOMS = [[4, ":w"], [3, ":h."], [2, ":h"], [1.5, ":q."], [1, ":q"], [0.75, ":8."], [0.5, ":8"], [0.25, ":16"]] as const;

/** Extracted 5-LOC helper replacing archived 720-LOC `bubbles.ts`. */
export function isPadOnlyText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  return /^(oo+h?|bom|da+|mm+|doo+)[!?.…]*$/i.test(clean);
}

export function vexKeySignature(key: KeyName, mode: ScaleMode = "major"): { keyToken: string; useFlats: boolean } {
  const [keyToken, useFlats] = MAJOR_SIG[((SEMI[key] ?? 0) + (MODE_SHIFT[mode] ?? 0)) % 12] ?? ["C", false];
  return { keyToken, useFlats };
}

export function midiToVexPitch(midi: number, useFlats: boolean): string {
  const m = Math.max(24, Math.min(96, Math.round(midi)));
  return `${(useFlats ? FLATS : SHARPS)[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}

export function vexPitchToMidi(pitch: string): number {
  const m = /^([A-Ga-g])([#bn]{0,2})(-?\d+)$/.exec(pitch.trim());
  if (!m) return 60;
  let semi = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[m[1]!.toUpperCase()] ?? 0;
  for (const acc of m[2]!) semi += acc === "#" ? 1 : acc === "b" ? -1 : 0;
  return (Number(m[3]!) + 1) * 12 + semi;
}

export function splitDuration(beats: number): (typeof DUR_ATOMS)[number][] {
  let rem = Math.max(0, snap(beats)), guard = 0;
  const out: (typeof DUR_ATOMS)[number][] = [];
  while (rem >= GRID - 1e-6 && guard++ < 32) {
    const atom = DUR_ATOMS.find(([b]) => b <= rem + 1e-6) ?? DUR_ATOMS[7];
    out.push(atom);
    rem = snap(rem - atom[0]);
  }
  return out;
}

export const cleanText = (s = "") => s.replace(/\\/g, "").replace(/"/g, "'").replace(/\s+/g, " ").trim();
export const aliasId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "v";
export const fracBeats = (f: string) => { const [n, d] = f.split("/").map(Number); return n && d ? (n * 4) / d : 1; };

export interface Syl { text: string; hyphen: boolean; melisma: boolean }

export interface ScoreNoteRef {
  readonly start: number;
  readonly end: number;
  readonly kind?: "vocal" | "band";
  readonly trackId: string;
  readonly bandPartId?: BandId;
  readonly program?: number;
  readonly channel?: number;
  readonly eventIndex: number;
  readonly singerName: string;
  readonly ink: string;
  readonly midi: number;
  readonly beat: number;
  readonly beats: number;
  readonly lyric: string;
  readonly lineIndex?: number;
}

export type RefPayload = Omit<ScoreNoteRef, "start" | "end">;
export interface EventItem { beat: number; beats: number; midi: number; lyric?: Syl; singerName?: string; inkAlias?: string; cueAlias?: string; ref?: RefPayload }
export interface BarSlice { relStart: number; relEnd: number; midis: number[]; startsFromPrevBar: boolean; lyric?: Syl; inkAlias?: string; cueAlias?: string; ref?: RefPayload }
export interface BarSpec { start: number; end: number; signature: string; printMeter: boolean; rehearsal?: string }

export function trackSyllables(track: Track, lang: Piece["lang"] = "en"): Syl[] {
  const byLine = new Map<number, ScoreEvent[]>();
  for (const ev of track.events) if (ev.line !== undefined) byLine.set(ev.line, [...(byLine.get(ev.line) ?? []), ev]);
  const map = new Map<ScoreEvent, Syl>();
  for (const [li, evs] of byLine) {
    const phrase = track.phrases?.[li] ?? "";
    const syls = phrase ? sungSyllables(phrase, lang) : [];
    evs.forEach((ev, i) => {
      const s = syls[i], raw = (s?.text || ev.text || "").trim();
      map.set(ev, { text: raw, hyphen: Boolean(s && !s.wordEnd && syls[i + 1] && !syls[i + 1]!.melisma), melisma: Boolean(s?.melisma || raw === "~" || raw === "-") });
    });
  }
  return track.events.map((ev) => map.get(ev) ?? { text: isPadOnlyText((ev.text || "").trim()) ? "" : (ev.text || "").trim(), hyphen: false, melisma: ev.text === "~" || ev.text === "-" });
}

export function buildBars(piece: Piece, meter: string): BarSpec[] {
  const meterBeats = fracBeats(meter);
  const rawBars = measures(piece).filter((b) => snap(b.end - b.start) >= GRID);
  const secByBar = new Map<number, string>();
  let lastMarkNorm = "";
  for (const sec of piece.sections ?? []) {
    const idx = rawBars.findIndex((b) => sec.beat >= b.start - 1e-4 && sec.beat < b.end - 1e-4);
    const norm = sec.name.trim().toLowerCase();
    if (idx >= 0 && !secByBar.has(idx) && norm !== lastMarkNorm) { secByBar.set(idx, sec.name.trim()); lastMarkNorm = norm; }
  }
  return (rawBars.length ? rawBars : [{ start: 0, end: meterBeats, signature: meter, printMeter: true }]).map((b, i) => ({
    start: snap(b.start), end: Math.max(snap(b.start) + fracBeats(b.signature || meter), snap(b.end)),
    signature: b.signature || meter, printMeter: i > 0 && Boolean(b.printMeter), rehearsal: secByBar.get(i),
  }));
}

export function sliceBars(bars: readonly BarSpec[], items: readonly EventItem[], withCues: boolean): BarSlice[][] {
  let prevSinger = "";
  return bars.map((bar) => {
    const barLen = snap(bar.end - bar.start);
    const active = items.filter((it) => snap(it.beat + it.beats) > bar.start + 1e-6 && snap(it.beat) < bar.end - 1e-6).sort((a, b) => a.beat - b.beat || b.midi - a.midi);
    const byStart = new Map<number, EventItem[]>();
    for (const it of active) { const s = Math.max(0, snap(it.beat - bar.start)); byStart.set(s, [...(byStart.get(s) ?? []), it]); }
    const starts = [...byStart.keys()].sort((a, b) => a - b);
    return starts.flatMap((relS, idx) => {
      const grp = byStart.get(relS)!, nextS = idx + 1 < starts.length ? starts[idx + 1]! : barLen;
      const relE = Math.max(relS + GRID, Math.min(nextS, Math.max(...grp.map((g) => Math.min(barLen, snap(g.beat + g.beats - bar.start))))));
      if (relE <= relS + 1e-6 || relS >= barLen - 1e-6) return [];
      const pri = grp.find((g) => g.lyric?.text && !g.lyric.melisma) ?? grp[0]!;
      const startsInBar = snap(pri.beat) >= bar.start - 1e-6;
      const cueAlias = withCues && startsInBar && pri.singerName && pri.singerName !== prevSinger ? ((prevSinger = pri.singerName), pri.cueAlias) : undefined;
      return [{ relStart: relS, relEnd: relE, midis: grp.map((g) => g.midi), startsFromPrevBar: relS < 1e-6 && grp.some((g) => snap(g.beat) < bar.start - 1e-6), lyric: startsInBar ? pri.lyric : undefined, inkAlias: pri.inkAlias, cueAlias, ref: startsInBar ? pri.ref : undefined }];
    });
  });
}
