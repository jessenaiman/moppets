/**
 * Native VexFlow 5.11.0 Score Engine (`EasyScore.compose`, `Sheet`, `ContinuousLayout`,
 * `PercussionMap`, `Publication`, `ScoreNavigation`).
 *
 * Replaces hand-rolled staff/lyric/chord layout with VexFlow 5.11.0's built-in composition,
 * `SystemTextLanes` (`textLanes: "system"`), multimeasure rests (`compressRests: true`),
 * rehearsal marks (`boundaries`), drum-set `PercussionMap` + sticking, condensed choir staves,
 * extracted single-singer parts, and `ScoreNavigation` hit-testing.
 */
import {
  Annotation,
  BarlineType,
  EasyScore,
  PercussionMap,
  Publication,
  ScoreNavigation,
  StaveNote,
  StemmableNote,
  type CommitHook,
  type ContinuousBoundary,
  type ContinuousSpan,
  type EasyScoreComposition,
  type EasyScoreCompositionSpec,
  type EasyScoreContent,
  type EasyScoreMeasureSpec,
  type EasyScoreStaveSpec,
  type EasyScoreVoiceSpec,
  type PercussionInstrument,
  type StickingAssignment,
} from "vexflow";

interface LeadMark {
  note: string;
  text: string;
}
interface LyricMark extends LeadMark {
  elideWith?: string;
  hyphenAfter?: boolean;
  extendTo?: string;
}
import { accompanimentChannels, bandFor, CRASH, HAT, KICK, OPEN_HAT, SIDE_STICK, SNARE } from "../choir/band.ts";
import { measures } from "../choir/meter.ts";
import type { Piece, ScoreEvent, Track } from "../choir/music.ts";
import { resolvePerformerIdentity } from "../choir/performer.ts";
import { sungSyllables } from "../choir/plan.ts";
import { clefForVoice, vexKeySignature } from "../choir/staffMath.ts";
import { resolveVoiceColorPair } from "../choir/voiceColors.ts";
import type { MoppetVoice } from "../choir/voices.ts";

export type ScoreInkTheme = "paper" | "dark";
export type ScoreLayoutMode = "condensed" | "open";

export interface VexSingerPart {
  id: string;
  name: string;
  clef: "treble" | "bass";
  meanMidi: number;
  color: string;
  track: Track;
  syllables: { text: string; hyphenAfter: boolean; melisma: boolean }[];
}

export interface NoteMeta {
  id: string;
  voiceId: string;
  voiceName: string;
  eventIndex: number;
  beat: number;
  endBeat: number;
  midi: number;
  syllable: string;
  color: string;
  isBand?: boolean;
}

export interface RenderedRowCursor {
  rowIndex: number;
  firstMeasure: number;
  lastMeasure: number;
  startBeat: number;
  endBeat: number;
  yTop: number;
  yBottom: number;
  anchors: { beat: number; x: number }[];
  barBoxes: { startBeat: number; endBeat: number; x: number; width: number; rect: SVGRectElement }[];
  cursorLine: SVGLineElement;
  cursorCap: SVGPolygonElement;
  focusBox: SVGRectElement;
}

export interface RenderedVexScore {
  svg: SVGSVGElement;
  composition: EasyScoreComposition;
  navigation: ScoreNavigation;
  noteMeta: Map<string, NoteMeta>;
  soundingNotes: {
    id: string;
    meta: NoteMeta;
    el: SVGGElement;
    cx: number;
    cy: number;
    rowIndex: number;
  }[];
  lyricEls: { fromBeat: number; toBeat: number; el: SVGElement }[];
  rows: RenderedRowCursor[];
  updateAtBeat: (beat: number | null, sounding: boolean) => number;
}

/** Quantization step in quarter-note beats: 1/16th of a beat = 64th note (exact binary fraction). */
const STEP = 0.0625;
const BAND_STEP = 0.25;
const DUR_TABLE: readonly { beats: number; dur: string; dots: number; token: string; restToken: string }[] = [
  { beats: 4, dur: "w", dots: 0, token: "w", restToken: "w/r" },
  { beats: 3, dur: "h", dots: 1, token: "h.", restToken: "h/r." },
  { beats: 2, dur: "h", dots: 0, token: "h", restToken: "h/r" },
  { beats: 1.5, dur: "q", dots: 1, token: "q.", restToken: "q/r." },
  { beats: 1, dur: "q", dots: 0, token: "q", restToken: "q/r" },
  { beats: 0.75, dur: "8", dots: 1, token: "8.", restToken: "8/r." },
  { beats: 0.5, dur: "8", dots: 0, token: "8", restToken: "8/r" },
  { beats: 0.375, dur: "16", dots: 1, token: "16.", restToken: "16/r." },
  { beats: 0.25, dur: "16", dots: 0, token: "16", restToken: "16/r" },
  { beats: 0.125, dur: "32", dots: 0, token: "32", restToken: "32/r" },
  { beats: 0.0625, dur: "64", dots: 0, token: "64", restToken: "64/r" },
];

const SHARP_SPELLING = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLAT_SPELLING = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const FLAT_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm", "Abm"]);

const STUDIO_DRUM_KIT: readonly PercussionInstrument[] = [
  { id: "kick", label: "Kick", line: 1.5, stem: "down" },
  { id: "tom", label: "Tom", line: 2.5, stem: "up" },
  { id: "snare", label: "Snare", line: 3.5, stem: "up" },
  { id: "rim", label: "Rimshot", line: 3.5, head: "cross", stem: "up" },
  { id: "hat", label: "Closed hi-hat", line: 5.5, head: "cross", stem: "up" },
  { id: "openHat", label: "Open hi-hat", line: 5.5, head: "circle-cross", stem: "up" },
  { id: "crash", label: "Crash", line: 6.0, head: "cross", stem: "up" },
];
const PERCUSSION_MAP = new PercussionMap(STUDIO_DRUM_KIT);

function snapBeat(x: number): number {
  return Math.round(x / STEP) * STEP;
}

function decomposeBeats(totalBeats: number): typeof DUR_TABLE[number][] {
  let rem = Math.max(0, Math.round(totalBeats / STEP));
  const out: typeof DUR_TABLE[number][] = [];
  for (const entry of DUR_TABLE) {
    const units = Math.round(entry.beats / STEP);
    while (rem >= units) {
      out.push(entry);
      rem -= units;
    }
  }
  return out;
}

function midiToEasyPitch(midi: number, useFlats: boolean): string {
  const m = Math.max(24, Math.min(96, Math.round(midi)));
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  const name = (useFlats ? FLAT_SPELLING : SHARP_SPELLING)[pc]!;
  return `${name}${oct}`;
}

function extractTrackSyllables(track: Track): { text: string; hyphenAfter: boolean; melisma: boolean }[] {
  const byLine = new Map<number, { text: string; hyphenAfter: boolean; melisma: boolean }[]>();
  const seen = new Map<number, number>();

  return track.events.map((e) => {
    if (e.line === undefined) {
      const raw = (e.text ?? "").trim();
      return { text: raw, hyphenAfter: false, melisma: raw === "–" || raw === "_" };
    }
    if (track.lines && !track.phrases) {
      const words = track.lines[e.line]?.split(/\s+/) ?? [];
      const k = seen.get(e.line) ?? 0;
      seen.set(e.line, k + 1);
      const raw = words[k] ?? "";
      return { text: raw, hyphenAfter: false, melisma: false };
    }
    if (!track.phrases) {
      return { text: (e.text ?? "").trim(), hyphenAfter: false, melisma: false };
    }
    if (!byLine.has(e.line)) {
      try {
        const syls = sungSyllables(track.phrases[e.line] ?? "");
        byLine.set(
          e.line,
          syls.map((s, idx) => {
            const next = syls[idx + 1];
            const isMel = Boolean(s.melisma) || s.text === "~";
            const nextIsMel = Boolean(next?.melisma) || next?.text === "~";
            return {
              text: isMel ? "" : s.text,
              hyphenAfter: !isMel && !s.wordEnd && Boolean(next && !nextIsMel),
              melisma: isMel,
            };
          }),
        );
      } catch {
        byLine.set(e.line, []);
      }
    }
    const k = seen.get(e.line) ?? 0;
    seen.set(e.line, k + 1);
    const list = byLine.get(e.line)!;
    if (!list.length) return { text: (e.text ?? "").trim(), hyphenAfter: false, melisma: false };
    return list[k % list.length]!;
  });
}

export function buildSingerParts(
  piece: Piece,
  voices: readonly MoppetVoice[],
  studio404: boolean,
  inkTheme: ScoreInkTheme,
  lyricsReady: boolean,
): VexSingerPart[] {
  return piece.tracks
    .filter((t) => t.events.length > 0)
    .map((t, idx) => {
      const v = voices.find((x) => x.id === t.id);
      const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : null;
      const colors = resolveVoiceColorPair(ident?.artKey ?? t.id, idx, ident?.color);
      const midis = t.events.map((e) => e.midi);
      const meanMidi = midis.length ? midis.reduce((a, b) => a + b, 0) / midis.length : 60;
      return {
        id: t.id,
        name: ident?.name ?? t.id,
        clef: clefForVoice(midis, v?.register),
        meanMidi,
        color: inkTheme === "dark" ? colors.stage : colors.paper,
        track: t,
        syllables: lyricsReady
          ? extractTrackSyllables(t)
          : t.events.map((e) => ({ text: e.text || "", hyphenAfter: false, melisma: false })),
      };
    });
}

interface BuiltVoiceBar {
  voiceSpec: EasyScoreVoiceSpec;
  syllables: LyricMark[];
  firstItemId?: string;
  hasSoundingNotes: boolean;
}

function buildMonophonicMeasureVoice(
  partId: string,
  events: readonly ScoreEvent[],
  syllables: readonly { text: string; hyphenAfter: boolean; melisma: boolean }[],
  barStart: number,
  barEnd: number,
  clef: "treble" | "bass",
  useFlats: boolean,
  useSkipForRests: boolean,
  stem: "auto" | "up" | "down",
  color: string,
  voiceName: string,
  noteMeta: Map<string, NoteMeta>,
  noteColorById: Map<string, string>,
  ties: ContinuousSpan[],
  prevTailByEvent: Map<number, string>,
  isBand = false,
): BuiltVoiceBar {
  const barLen = snapBeat(barEnd - barStart);
  const restPitch = clef === "bass" ? "D3" : "B4";

  // Slice events overlapping [barStart, barEnd), enforcing monophony inside the bar
  const slices: {
    evIndex: number;
    ev: ScoreEvent;
    relStart: number;
    relEnd: number;
    startsInBar: boolean;
    continuesPastBar: boolean;
  }[] = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    const evStart = snapBeat(ev.beat);
    const evEnd = Math.max(evStart + STEP, snapBeat(ev.beat + ev.beats));
    if (evEnd <= barStart + 1e-6 || evStart >= barEnd - 1e-6) continue;
    const relStart = Math.max(0, snapBeat(evStart - barStart));
    const relEnd = Math.min(barLen, snapBeat(evEnd - barStart));
    if (relEnd - relStart < STEP - 1e-6) continue;
    const prev = slices[slices.length - 1];
    if (prev && relStart < prev.relEnd) {
      prev.relEnd = relStart;
      if (prev.relEnd - prev.relStart < STEP - 1e-6) slices.pop();
    }
    slices.push({
      evIndex: i,
      ev,
      relStart,
      relEnd,
      startsInBar: evStart >= barStart - 1e-6,
      continuesPastBar: evEnd > barEnd + 1e-6,
    });
  }

  const items: EasyScoreContent[] = [];
  const barSyllables: LyricMark[] = [];
  let cursor = 0;
  let firstItemId: string | undefined;
  let seq = 0;

  const pushRestRange = (durBeats: number) => {
    for (const d of decomposeBeats(durBeats)) {
      const id = `r_${partId}_${Math.round(barStart * 16)}_${seq++}`;
      if (!firstItemId && !useSkipForRests) firstItemId = id;
      if (useSkipForRests) {
        items.push({ skip: { duration: d.dur, dots: d.dots }, id });
      } else {
        items.push(`${restPitch}/${d.restToken}[id="${id}"]`);
      }
    }
  };

  for (const s of slices) {
    if (s.relStart > cursor + 1e-6) {
      pushRestRange(s.relStart - cursor);
      cursor = s.relStart;
    }
    const durs = decomposeBeats(s.relEnd - s.relStart);
    if (!durs.length) continue;
    const pitch = midiToEasyPitch(s.ev.midi, useFlats);
    const subIds: string[] = [];

    durs.forEach((d, subIdx) => {
      const id = `n_${partId}_${s.evIndex}_${Math.round((barStart + cursor) * 16)}_${subIdx}`;
      if (!firstItemId) firstItemId = id;
      subIds.push(id);
      items.push(`${pitch}/${d.token}[id="${id}"]`);
      noteColorById.set(id, color);
      const subStart = barStart + cursor;
      cursor = snapBeat(cursor + d.beats);
      const sylInfo = syllables[s.evIndex];
      noteMeta.set(id, {
        id,
        voiceId: partId,
        voiceName,
        eventIndex: s.evIndex,
        beat: s.ev.beat,
        endBeat: s.ev.beat + s.ev.beats,
        midi: s.ev.midi,
        syllable: sylInfo?.text || s.ev.text || "oo",
        color,
        isBand,
      });
    });

    // Connect incoming cross-bar tie
    const incoming = prevTailByEvent.get(s.evIndex);
    if (incoming && subIds[0]) {
      ties.push({ kind: "tie", id: `tie_${incoming}_${subIds[0]}`, from: incoming, to: subIds[0] });
    }
    // Connect internal split sub-notes within the bar
    for (let k = 0; k < subIds.length - 1; k++) {
      ties.push({ kind: "tie", id: `tie_${subIds[k]}_${subIds[k + 1]}`, from: subIds[k]!, to: subIds[k + 1]! });
    }
    if (s.continuesPastBar && subIds.length) {
      prevTailByEvent.set(s.evIndex, subIds[subIds.length - 1]!);
    } else {
      prevTailByEvent.delete(s.evIndex);
    }

    // Add lyric syllable on the attack note (if it starts in this bar and carries text)
    if (s.startsInBar && !isBand && subIds[0]) {
      const syl = syllables[s.evIndex];
      const clean = syl?.text?.trim() ?? "";
      if (clean && !syl?.melisma) {
        const mark: LyricMark = { note: subIds[0], text: clean };
        if (syl?.hyphenAfter) mark.hyphenAfter = true;
        barSyllables.push(mark);
      }
    }
  }

  if (barLen > cursor + 1e-6) {
    pushRestRange(barLen - cursor);
  }

  return {
    voiceSpec: { notes: items, stem, autoBeam: true },
    syllables: barSyllables,
    firstItemId,
    hasSoundingNotes: slices.length > 0,
  };
}

function buildChordedBandMeasureVoice(
  bandId: string,
  notes: readonly { beat: number; beats: number; midi: number }[],
  barStart: number,
  barEnd: number,
  clef: "treble" | "bass",
  useFlats: boolean,
  color: string,
  noteColorById: Map<string, string>,
): EasyScoreVoiceSpec {
  const barLen = snapBeat(barEnd - barStart);
  const restPitch = clef === "bass" ? "D3" : "B4";
  const snapBand = (x: number) => Math.round(x / BAND_STEP) * BAND_STEP;

  // Group simultaneous attacks onto a 16th-note band grid so micro-timing doesn't clutter with 32nd/64th rests.
  const byStart = new Map<number, { midis: number[]; relEnd: number; rawEnd: number }>();
  for (const n of notes) {
    const rawStart = n.beat;
    const rawStop = Math.max(rawStart + STEP, n.beat + n.beats);
    if (rawStop <= barStart + 1e-6 || rawStart >= barEnd - 1e-6) continue;
    const clampedStart = Math.max(0, rawStart - barStart);
    const clampedEnd = Math.min(barLen, rawStop - barStart);
    const relStart = snapBand(clampedStart);
    if (relStart >= barLen - 1e-6) continue;
    const rawEnd = Math.min(barLen, clampedEnd);
    const relEnd = Math.min(barLen, Math.max(relStart + BAND_STEP, snapBand(rawEnd)));
    if (relEnd - relStart < STEP - 1e-6) continue;
    const key = Math.round(relStart / BAND_STEP);
    const cur = byStart.get(key);
    if (cur) {
      if (!cur.midis.includes(n.midi)) cur.midis.push(n.midi);
      cur.relEnd = Math.min(cur.relEnd, relEnd);
      cur.rawEnd = Math.min(cur.rawEnd, rawEnd);
    } else {
      byStart.set(key, { midis: [n.midi], relEnd, rawEnd });
    }
  }

  const attacks = [...byStart.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => ({
      relStart: k * BAND_STEP,
      relEnd: v.relEnd,
      rawEnd: v.rawEnd,
      midis: v.midis.sort((a, b) => a - b).slice(0, 4),
    }));

  for (let i = 0; i < attacks.length; i++) {
    const att = attacks[i]!;
    const nextStart = i + 1 < attacks.length ? attacks[i + 1]!.relStart : barLen;
    if (att.relEnd > nextStart) {
      att.relEnd = nextStart;
    } else {
      // Fill minor articulation gaps (e.g. 0.85/beat walking bass or 3.8-beat ringout) cleanly to the next attack/barline.
      const interval = nextStart - att.relStart;
      const rawSpan = Math.min(interval, Math.max(0, att.rawEnd - att.relStart));
      if (interval > 1e-6 && rawSpan / interval >= 0.72) {
        att.relEnd = nextStart;
      }
    }
  }

  const items: EasyScoreContent[] = [];
  let cursor = 0;
  let seq = 0;

  const pushRests = (durBeats: number) => {
    for (const d of decomposeBeats(durBeats)) {
      items.push(`${restPitch}/${d.restToken}[id="br_${bandId}_${Math.round(barStart * 16)}_${seq++}"]`);
    }
  };

  for (const att of attacks) {
    if (att.relEnd - att.relStart < STEP - 1e-6) continue;
    if (att.relStart > cursor + 1e-6) {
      pushRests(att.relStart - cursor);
      cursor = att.relStart;
    }
    for (const d of decomposeBeats(att.relEnd - att.relStart)) {
      const id = `bn_${bandId}_${Math.round((barStart + cursor) * 16)}_${seq++}`;
      const pitches = att.midis.map((m) => midiToEasyPitch(m, useFlats));
      const expr = pitches.length === 1 ? `${pitches[0]}/${d.token}[id="${id}"]` : `(${pitches.join(" ")})/${d.token}[id="${id}"]`;
      items.push(expr);
      noteColorById.set(id, color);
      cursor = snapBeat(cursor + d.beats);
    }
  }

  if (barLen > cursor + 1e-6) pushRests(barLen - cursor);
  return { notes: items, stem: "auto", autoBeam: true };
}

interface ClippedEventRef {
  part: VexSingerPart;
  evIndex: number;
  ev: ScoreEvent;
  relStart: number;
  relEnd: number;
  startsInBar: boolean;
  continuesPastBar: boolean;
}

interface ChordSpan {
  relStart: number;
  relEnd: number;
  refs: ClippedEventRef[];
}

interface CombinedClefBarResult {
  voices: BuiltVoiceBar[];
  syllablesByPart: Map<string, LyricMark[]>;
}

/**
 * Universal CHIMERA shared-staff voice combiner (`sharedStaff.ts` `rhythmicLanes`):
 * "Singers with the same rhythm form a chord. Independent rhythms get separate stems."
 * Each notehead inside a shared chord retains its singer's exact ink via `noteHeadColorsById`
 * (`StaveNote.setKeyStyle`), with unison noteheads split across participating singers' colors.
 */
function buildCombinedClefMeasure(
  staffId: string,
  clef: "treble" | "bass",
  members: readonly VexSingerPart[],
  barStart: number,
  barEnd: number,
  useFlats: boolean,
  ensembleStemColor: string,
  noteMeta: Map<string, NoteMeta>,
  noteColorById: Map<string, string>,
  noteHeadColorsById: Map<string, string[][]>,
  ties: ContinuousSpan[],
  prevTailByRef: Map<string, { noteId: string; headIdx: number }>,
  emittedTieKeys: Set<string>,
): CombinedClefBarResult {
  const barLen = snapBeat(barEnd - barStart);
  const restPitch = clef === "bass" ? "D3" : "B4";
  const syllablesByPart = new Map<string, LyricMark[]>();

  const within: ClippedEventRef[] = [];
  for (const part of members) {
    for (let evIndex = 0; evIndex < part.track.events.length; evIndex++) {
      const ev = part.track.events[evIndex]!;
      const evStart = snapBeat(ev.beat);
      const evEnd = Math.max(evStart + STEP, snapBeat(ev.beat + ev.beats));
      if (evEnd <= barStart + 1e-6 || evStart >= barEnd - 1e-6) continue;
      const relStart = Math.max(0, snapBeat(evStart - barStart));
      const relEnd = Math.min(barLen, snapBeat(evEnd - barStart));
      if (relEnd - relStart < STEP - 1e-6) continue;
      within.push({
        part,
        evIndex,
        ev,
        relStart,
        relEnd,
        startsInBar: evStart >= barStart - 1e-6,
        continuesPastBar: evEnd > barEnd + 1e-6,
      });
    }
  }

  if (within.length === 0) {
    let seq = 0;
    let firstItemId: string | undefined;
    const restItems = decomposeBeats(barLen).map((d) => {
      const id = `gr_${staffId}_${Math.round(barStart * 16)}_${seq++}`;
      if (!firstItemId) firstItemId = id;
      return `${restPitch}/${d.restToken}[id="${id}"]`;
    });
    return {
      voices: [{ voiceSpec: { notes: restItems, stem: "auto", autoBeam: true }, syllables: [], firstItemId, hasSoundingNotes: false }],
      syllablesByPart,
    };
  }

  // Group identical `[relStart, relEnd]` spans into chords; pack independent rhythms into separate stem lanes
  const bySpanKey = new Map<string, ChordSpan>();
  for (const ref of within) {
    const k = `${Math.round(ref.relStart / STEP)}:${Math.round(ref.relEnd / STEP)}`;
    let span = bySpanKey.get(k);
    if (!span) {
      span = { relStart: ref.relStart, relEnd: ref.relEnd, refs: [] };
      bySpanKey.set(k, span);
    }
    span.refs.push(ref);
  }

  const rawLanes: ChordSpan[][] = [];
  const sortedSpans = [...bySpanKey.values()].sort((a, b) => a.relStart - b.relStart || a.relEnd - b.relEnd);
  for (const span of sortedSpans) {
    const free = rawLanes.find((lane) => (lane[lane.length - 1]?.relEnd ?? 0) <= span.relStart + 1e-6);
    if (free) free.push(span);
    else rawLanes.push([span]);
  }

  // Order lanes so primary melodic/lexical lines starting earliest take Lane 0 (stems UP)
  const laneStats = rawLanes.map((lane) => {
    const allRefs = lane.flatMap((s) => s.refs);
    const hasLyrics = allRefs.some((r) => r.ev.line !== undefined);
    const earliest = lane[0]?.relStart ?? barLen;
    const totalBeats = lane.reduce((sum, s) => sum + (s.relEnd - s.relStart), 0);
    const meanPitch = allRefs.reduce((sum, r) => sum + r.ev.midi, 0) / Math.max(1, allRefs.length);
    return { lane, hasLyrics, earliest, totalBeats, meanPitch };
  });
  laneStats.sort(
    (a, b) =>
      Number(b.hasLyrics) - Number(a.hasLyrics) ||
      a.earliest - b.earliest ||
      b.totalBeats - a.totalBeats ||
      b.meanPitch - a.meanPitch,
  );
  const lanes = laneStats.map((x) => x.lane);

  let seq = 0;
  const builtVoices: BuiltVoiceBar[] = lanes.map((lane, laneIdx) => {
    const items: EasyScoreContent[] = [];
    let cursor = 0;
    let firstItemId: string | undefined;
    const stemDir: "auto" | "up" | "down" = lanes.length === 1 ? "auto" : laneIdx === 0 ? "up" : "down";

    const pushGap = (fromRel: number, durBeats: number) => {
      let subAt = fromRel;
      for (const d of decomposeBeats(durBeats)) {
        const subEnd = snapBeat(subAt + d.beats);
        const otherSounding =
          laneIdx > 0 ||
          within.some((w) => w.relStart < subEnd - 1e-6 && w.relEnd > subAt + 1e-6);
        const id = `gr_${staffId}_${laneIdx}_${Math.round(barStart * 16)}_${seq++}`;
        if (!firstItemId && !otherSounding) firstItemId = id;
        if (otherSounding) {
          items.push({ skip: { duration: d.dur, dots: d.dots }, id });
        } else {
          items.push(`${restPitch}/${d.restToken}[id="${id}"]`);
        }
        subAt = subEnd;
      }
    };

    for (const span of lane) {
      if (span.relStart > cursor + 1e-6) {
        pushGap(cursor, span.relStart - cursor);
        cursor = span.relStart;
      }
      const durs = decomposeBeats(span.relEnd - span.relStart);
      if (!durs.length) continue;

      const byMidi = new Map<number, ClippedEventRef[]>();
      for (const r of span.refs) {
        const arr = byMidi.get(r.ev.midi) ?? [];
        arr.push(r);
        byMidi.set(r.ev.midi, arr);
      }
      const heads = [...byMidi.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([midi, refs]) => ({
          midi,
          pitch: midiToEasyPitch(midi, useFlats),
          refs,
          colors: [...new Set(refs.map((r) => r.part.color))],
        }));

      const distinctVoiceColors = [...new Set(span.refs.map((r) => r.part.color))];
      const stemColor = distinctVoiceColors.length === 1 ? distinctVoiceColors[0]! : ensembleStemColor;
      const subIds: string[] = [];

      durs.forEach((d) => {
        const id = `gn_${staffId}_${laneIdx}_${Math.round((barStart + cursor) * 16)}_${seq++}`;
        if (!firstItemId) firstItemId = id;
        subIds.push(id);
        const expr =
          heads.length === 1
            ? `${heads[0]!.pitch}/${d.token}[id="${id}"]`
            : `(${heads.map((h) => h.pitch).join(" ")})/${d.token}[id="${id}"]`;
        items.push(expr);
        noteColorById.set(id, stemColor);
        noteHeadColorsById.set(id, heads.map((h) => h.colors));

        const topHead = heads[heads.length - 1]!;
        const topRef = topHead.refs[0]!;
        const topSyl = topRef.part.syllables[topRef.evIndex]?.text || topRef.ev.text || "oo";
        noteMeta.set(id, {
          id,
          voiceId: distinctVoiceColors.length === 1 ? topRef.part.id : span.refs.map((r) => r.part.id).join("+"),
          voiceName:
            distinctVoiceColors.length === 1
              ? topRef.part.name
              : [...new Set(span.refs.map((r) => r.part.name))].join(" + "),
          eventIndex: topRef.evIndex,
          beat: topRef.ev.beat,
          endBeat: topRef.ev.beat + topRef.ev.beats,
          midi: topHead.midi,
          syllable: topSyl,
          color: topRef.part.color,
        });
        cursor = snapBeat(cursor + d.beats);
      });

      // Ties per chord-head (`fromHead` / `toHead`) across bars and across split durations within the bar
      heads.forEach((head, headIdx) => {
        for (const r of head.refs) {
          const refKey = `${r.part.id}:${r.evIndex}`;
          const incoming = prevTailByRef.get(refKey);
          if (incoming && subIds[0]) {
            const tieKey = `${incoming.noteId}:${incoming.headIdx}->${subIds[0]}:${headIdx}`;
            if (!emittedTieKeys.has(tieKey)) {
              emittedTieKeys.add(tieKey);
              ties.push({
                kind: "tie",
                id: `gtie_${emittedTieKeys.size}`,
                from: incoming.noteId,
                to: subIds[0],
                fromHead: incoming.headIdx,
                toHead: headIdx,
              });
            }
          }
          if (r.continuesPastBar && subIds.length) {
            prevTailByRef.set(refKey, { noteId: subIds[subIds.length - 1]!, headIdx });
          } else {
            prevTailByRef.delete(refKey);
          }
        }
        for (let k = 0; k < subIds.length - 1; k++) {
          const tieKey = `${subIds[k]}:${headIdx}->${subIds[k + 1]}:${headIdx}`;
          if (!emittedTieKeys.has(tieKey)) {
            emittedTieKeys.add(tieKey);
            ties.push({
              kind: "tie",
              id: `gtie_${emittedTieKeys.size}`,
              from: subIds[k]!,
              to: subIds[k + 1]!,
              fromHead: headIdx,
              toHead: headIdx,
            });
          }
        }
      });

      // Attach lyrics on notes that start in this bar
      if (subIds[0]) {
        for (const r of span.refs) {
          if (!r.startsInBar) continue;
          const syl = r.part.syllables[r.evIndex];
          const clean = (syl?.text || r.ev.text || "").trim();
          if (clean && !syl?.melisma) {
            const mark: LyricMark = { note: subIds[0], text: clean };
            if (syl?.hyphenAfter) mark.hyphenAfter = true;
            const list = syllablesByPart.get(r.part.id) ?? [];
            list.push(mark);
            syllablesByPart.set(r.part.id, list);
          }
        }
      }
    }

    if (barLen > cursor + 1e-6) pushGap(cursor, barLen - cursor);

    return {
      voiceSpec: { notes: items, stem: stemDir, autoBeam: true },
      syllables: [],
      firstItemId,
      hasSoundingNotes: lane.length > 0,
    };
  });

  return { voices: builtVoices, syllablesByPart };
}

function gmToKitId(midi: number): string | null {
  if (midi === 35 || midi === KICK) return "kick";
  if (midi === SIDE_STICK || midi === 39 || midi === 56 || midi === 75) return "rim";
  if (midi === SNARE || midi === 40) return "snare";
  if (midi === OPEN_HAT) return "openHat";
  if (midi === CRASH || midi === 52 || midi === 55 || midi === 57) return "crash";
  if (midi === 41 || midi === 43 || midi === 45 || midi === 47 || midi === 48 || midi === 50) return "tom";
  if (midi === HAT || midi === 44 || midi === 51 || midi === 53 || midi === 59) return "hat";
  return Number.isFinite(midi) ? "rim" : null;
}

function buildDrumMeasureVoice(
  drumHits: readonly { beat: number; kitIds: string[] }[],
  barStart: number,
  barEnd: number,
  color: string,
  noteColorById: Map<string, string>,
  stickingIds: { id: string; hand: "R" | "L" }[],
): EasyScoreVoiceSpec {
  const barLen = snapBeat(barEnd - barStart);
  const inBar = drumHits
    .filter((h) => h.beat >= barStart - 1e-6 && h.beat < barEnd - 1e-6)
    .map((h) => ({ relStart: Math.max(0, snapBeat(h.beat - barStart)), kitIds: h.kitIds }))
    .sort((a, b) => a.relStart - b.relStart);

  const items: EasyScoreContent[] = [];
  let cursor = 0;
  let seq = 0;

  const pushRests = (durBeats: number) => {
    for (const d of decomposeBeats(durBeats)) {
      items.push(`B4/${d.restToken}[id="dr_r_${Math.round(barStart * 16)}_${seq++}"]`);
    }
  };

  for (let i = 0; i < inBar.length; i++) {
    const cur = inBar[i]!;
    if (cur.relStart > cursor + 1e-6) {
      pushRests(cur.relStart - cursor);
      cursor = cur.relStart;
    }
    const nextStart = i + 1 < inBar.length ? inBar[i + 1]!.relStart : barLen;
    const hitDur = Math.min(0.5, Math.max(STEP, snapBeat(nextStart - cursor)));
    const durs = decomposeBeats(hitDur);
    if (durs[0]) {
      const id = `dr_${Math.round((barStart + cursor) * 16)}_${seq++}`;
      const struct = PERCUSSION_MAP.note(cur.kitIds, durs[0].dur);
      if (durs[0].dots > 0) struct.dots = durs[0].dots;
      items.push({ note: struct, id });
      noteColorById.set(id, color);
      const stepIdx = Math.round((barStart + cursor) * 4);
      stickingIds.push({ id, hand: stepIdx % 2 === 0 ? "R" : "L" });
      cursor = snapBeat(cursor + durs[0].beats);
      for (const restD of durs.slice(1)) {
        items.push(`B4/${restD.restToken}[id="dr_r_${Math.round(barStart * 16)}_${seq++}"]`);
        cursor = snapBeat(cursor + restD.beats);
      }
    }
  }

  if (barLen > cursor + 1e-6) pushRests(barLen - cursor);
  return { notes: items, stem: "auto", autoBeam: true };
}

export interface BuildScoreOptions {
  voices: readonly MoppetVoice[];
  studio404: boolean;
  inkTheme: ScoreInkTheme;
  lyricsReady: boolean;
  visibleVoiceIds: readonly string[] | "all";
  layoutMode: ScoreLayoutMode;
  showBand: boolean;
}

function ensureUnisonGradient(svg: SVGSVGElement | null, colors: readonly string[]): string {
  if (colors.length <= 1 || !svg) return colors[0] ?? "#2A2118";
  const gradId = `vf-head-${colors.map((c) => c.replace(/[^a-zA-Z0-9]/g, "")).join("-")}`;
  if (!svg.querySelector(`#${gradId}`)) {
    const ns = "http://www.w3.org/2000/svg";
    let defs = svg.querySelector("defs");
    if (!defs) {
      defs = document.createElementNS(ns, "defs");
      svg.insertBefore(defs, svg.firstChild);
    }
    const grad = document.createElementNS(ns, "linearGradient");
    grad.setAttribute("id", gradId);
    colors.forEach((col, i) => {
      for (const edge of [i, i + 1]) {
        const stop = document.createElementNS(ns, "stop");
        stop.setAttribute("offset", String(edge / colors.length));
        stop.setAttribute("stop-color", col);
        grad.appendChild(stop);
      }
    });
    defs.appendChild(grad);
  }
  return `url(#${gradId})`;
}

export interface BuiltScoreBundle {
  spec: EasyScoreCompositionSpec;
  noteMeta: Map<string, NoteMeta>;
  noteColorById: Map<string, string>;
  noteHeadColorsById: Map<string, string[][]>;
  verseColors: Map<string, string>;
  stickingIds: { id: string; hand: "R" | "L" }[];
  bars: ReturnType<typeof measures>;
  commitHook: CommitHook;
}

export function buildPieceCompositionSpec(piece: Piece, opts: BuildScoreOptions): BuiltScoreBundle {
  const allParts = buildSingerParts(piece, opts.voices, opts.studio404, opts.inkTheme, opts.lyricsReady);
  const selectedParts =
    opts.visibleVoiceIds === "all"
      ? allParts
      : allParts.filter((p) => opts.visibleVoiceIds.includes(p.id));
  const activeParts = selectedParts.length > 0 ? selectedParts : allParts;

  const bars = measures(piece);
  const keySig = vexKeySignature(piece.key, piece.mode);
  const useFlats = FLAT_KEYS.has(keySig);
  const noteMeta = new Map<string, NoteMeta>();
  const noteColorById = new Map<string, string>();
  const noteHeadColorsById = new Map<string, string[][]>();
  const noteLyricColorById = new Map<string, string>();
  const sharedLyricNoteIds = new Set<string>();
  const verseColors = new Map<string, string>();
  const spans: ContinuousSpan[] = [];
  const stickingIds: { id: string; hand: "R" | "L" }[] = [];

  for (const p of activeParts) verseColors.set(p.id, p.color);

  // Universal Grand Staff layout (`docs/mockups/score-grandstaff-vexflow.html` & `sharedStaff.ts`):
  // - Default Condensed Score mode (`layoutMode === "condensed" && visibleVoiceIds === "all"`):
  //   ALWAYS one universal 2-stave braced Grand Staff (`grand-treble` + `grand-bass`), combining all
  //   voices onto Treble & Bass clefs (`Singers with the same rhythm form a chord; independent rhythms
  //   get separate stems`) and color-coding each notehead to show who is singing!
  // - Extracted single-singer filter or explicit `Open` Choir mode: 1 staff per selected singer.
  const useGrandStaff = opts.layoutMode === "condensed" && opts.visibleVoiceIds === "all";
  const ensembleStemColor = opts.inkTheme === "dark" ? "#CFC6B6" : "#3D352C";

  const staffGroups: {
    id: string;
    name?: string;
    shortName?: string;
    clef: "treble" | "bass";
    members: VexSingerPart[];
    combinedGrandClef?: boolean;
  }[] = [];

  if (useGrandStaff) {
    const trebleMembers = activeParts.filter((p) => p.clef === "treble");
    const bassMembers = activeParts.filter((p) => p.clef === "bass");
    staffGroups.push(
      {
        id: "grand-treble",
        clef: "treble",
        members: trebleMembers,
        combinedGrandClef: true,
      },
      {
        id: "grand-bass",
        clef: "bass",
        members: bassMembers,
        combinedGrandClef: true,
      },
    );
  } else {
    for (const p of activeParts) {
      staffGroups.push({
        id: p.id,
        name: p.name,
        shortName: p.name.length <= 8 ? p.name : `${p.name.slice(0, 7)}.`,
        clef: p.clef,
        members: [p],
      });
    }
    if (staffGroups.length === 0) {
      staffGroups.push({ id: "lead", name: "Lead", shortName: "Ld.", clef: "treble", members: [] });
    }
  }

  const staves: EasyScoreStaveSpec[] = [];
  const prevTails = new Map<string, Map<number, string>>();
  const prevCombinedTails = new Map<string, Map<string, { noteId: string; headIdx: number }>>();
  const emittedTieKeys = new Set<string>();
  const trebleNormKeysByBar: Set<string>[] = bars.map(() => new Set<string>());

  staffGroups.forEach((group, groupIdx) => {
    const groupMeasures: EasyScoreMeasureSpec[] = bars.map((bar, bIdx) => {
      const timeSig = bar.signature;
      const spanBeats = snapBeat(bar.end - bar.start);
      const [num, den] = timeSig.split("/").map(Number);
      const meterBeats = (num! * 4) / den!;
      const spanOverride =
        Math.abs(spanBeats - meterBeats) > 1e-4 ? `${Math.round(spanBeats * 16)}/64` : undefined;

      let builtVoices: BuiltVoiceBar[];
      let rawVersesSource: { id: string; syllables: LyricMark[] }[];

      if (group.combinedGrandClef) {
        let refTailMap = prevCombinedTails.get(group.id);
        if (!refTailMap) {
          refTailMap = new Map();
          prevCombinedTails.set(group.id, refTailMap);
        }
        const combined = buildCombinedClefMeasure(
          group.id,
          group.clef,
          group.members,
          bar.start,
          bar.end,
          useFlats,
          ensembleStemColor,
          noteMeta,
          noteColorById,
          noteHeadColorsById,
          spans,
          refTailMap,
          emittedTieKeys,
        );
        builtVoices = combined.voices;
        rawVersesSource = group.members
          .map((m) => ({ id: m.id, syllables: combined.syllablesByPart.get(m.id) ?? [] }))
          .filter((v) => v.syllables.length > 0);
      } else if (group.members.length === 0) {
        const restPitch = group.clef === "bass" ? "D3" : "B4";
        const restItems = decomposeBeats(spanBeats).map(
          (d, k) => `${restPitch}/${d.restToken}[id="empty_${group.id}_${bIdx}_${k}"]`,
        );
        builtVoices = [{ voiceSpec: { notes: restItems }, syllables: [], hasSoundingNotes: false }];
        rawVersesSource = [];
      } else {
        const anyActiveInBar = group.members.some((m) =>
          m.track.events.some((ev) => snapBeat(ev.beat + ev.beats) > bar.start + 1e-6 && snapBeat(ev.beat) < bar.end - 1e-6),
        );
        builtVoices = group.members.map((m, mIdx) => {
          let tailMap = prevTails.get(m.id);
          if (!tailMap) {
            tailMap = new Map();
            prevTails.set(m.id, tailMap);
          }
          const useSkip = anyActiveInBar
            ? !m.track.events.some(
                (ev) => snapBeat(ev.beat + ev.beats) > bar.start + 1e-6 && snapBeat(ev.beat) < bar.end - 1e-6,
              )
            : mIdx > 0;
          return buildMonophonicMeasureVoice(
            m.id,
            m.track.events,
            m.syllables,
            bar.start,
            bar.end,
            group.clef,
            useFlats,
            useSkip,
            "auto",
            m.color,
            m.name,
            noteMeta,
            noteColorById,
            spans,
            tailMap,
          );
        });
        rawVersesSource = builtVoices
          .map((bv, idx) => ({ id: group.members[idx]!.id, syllables: bv.syllables }))
          .filter((v) => v.syllables.length > 0);
      }

      // Chord symbols on the top staff (`groupIdx === 0`), anchored to the nearest StaveNote (note or rest) across voices
      const chordMarks: LeadMark[] = [];
      if (groupIdx === 0 && piece.chords.length > 0) {
        const barChords = piece.chords.filter(
          (c) => c.beat >= bar.start - 1e-6 && c.beat < bar.end - 1e-6 && c.name,
        );
        const anchorCandidates: { id: string; relBeat: number; voiceIdx: number }[] = [];
        builtVoices.forEach((bv, vIdx) => {
          const vItems = bv.voiceSpec.notes;
          if (!Array.isArray(vItems)) return;
          let rel = 0;
          for (const it of vItems) {
            if (typeof it === "string") {
              const idMatch = /\[id="([^"]+)"\]/.exec(it);
              const durMatch = /\/([whq0-9]+)(?:\/r)?(\.*)/.exec(it);
              if (idMatch?.[1]) anchorCandidates.push({ id: idMatch[1], relBeat: rel, voiceIdx: vIdx });
              if (durMatch) {
                const tok = durMatch[1]! + (durMatch[2] ?? "");
                const dEntry = DUR_TABLE.find((x) => x.token === tok);
                if (dEntry) rel = snapBeat(rel + dEntry.beats);
              }
            } else if ("skip" in it && typeof it.skip === "object" && it.skip) {
              const tok = it.skip.duration + ".".repeat(it.skip.dots ?? 0);
              const dEntry = DUR_TABLE.find((x) => x.token === tok);
              if (dEntry) rel = snapBeat(rel + dEntry.beats);
            }
          }
        });
        const usedAnchors = new Set<string>();
        for (const c of barChords) {
          const targetRel = Math.max(0, c.beat - bar.start);
          const best = anchorCandidates
            .filter((a) => !usedAnchors.has(a.id))
            .sort(
              (a, b) =>
                Math.abs(a.relBeat - targetRel) - Math.abs(b.relBeat - targetRel) || a.voiceIdx - b.voiceIdx,
            )[0];
          if (best) {
            usedAnchors.add(best.id);
            chordMarks.push({ note: best.id, text: c.name });
          }
        }
      }

      const PAD_WORDS = new Set(["oo", "ooh", "ah", "aah", "mm", "mmm", "hmm", "bom", "dum"]);
      const rawVerses = rawVersesSource.map((rv) => {
        const normWords = rv.syllables.map((s) => s.text.toLowerCase().replace(/[^a-z0-9']/g, "")).filter(Boolean);
        const isPad = normWords.length > 0 && normWords.every((w) => PAD_WORDS.has(w));
        return {
          id: rv.id,
          syllables: rv.syllables,
          normKey: normWords.join(" "),
          isPad,
        };
      });

      // Prefer the song's lead singer first when deduplicating identical unison words on a shared clef
      if (piece.lead) {
        rawVerses.sort((a, b) => Number(b.id === piece.lead) - Number(a.id === piece.lead));
      }

      const hasLexicalWords = rawVerses.some((v) => !v.isPad);
      const verses: { id: string; syllables: LyricMark[] }[] = [];
      const seenVerseByNorm = new Map<string, { id: string; syllables: LyricMark[] }>();
      for (const rv of rawVerses) {
        if (group.members.length > 1 && hasLexicalWords && rv.isPad) continue;
        const existing = rv.normKey ? seenVerseByNorm.get(rv.normKey) : undefined;
        if (group.members.length > 1 && existing) {
          if (!piece.lead || existing.id !== piece.lead) {
            for (const s of existing.syllables) sharedLyricNoteIds.add(s.note);
          }
          continue;
        }
        // In Condensed Grand Staff mode, skip duplicating identical tutti lyrics under the bass staff
        if (useGrandStaff && groupIdx === 1 && rv.normKey && trebleNormKeysByBar[bIdx]!.has(rv.normKey)) {
          continue;
        }
        // Normalize verse IDs per lane in Grand Staff mode so sequential soloists share one baseline
        const verseLaneId = useGrandStaff
          ? `${groupIdx === 0 ? "lyric" : "bass-lyric"}-${verses.length}`
          : rv.id;
        const entry = { id: verseLaneId, syllables: rv.syllables };
        if (rv.normKey) {
          seenVerseByNorm.set(rv.normKey, entry);
          if (useGrandStaff && groupIdx === 0) trebleNormKeysByBar[bIdx]!.add(rv.normKey);
        }
        const vCol = verseColors.get(rv.id);
        if (vCol) {
          for (const s of rv.syllables) {
            if (!noteLyricColorById.has(s.note)) noteLyricColorById.set(s.note, vCol);
          }
        }
        verses.push(entry);
      }

      return {
        ...(bIdx === 0
          ? {
              clef: group.clef,
              key: keySig,
              time: timeSig,
              showTimeSignature: true,
            }
          : bar.printMeter
            ? { time: timeSig, showTimeSignature: true }
            : {}),
        ...(spanOverride ? { span: spanOverride } : {}),
        ...(bIdx === bars.length - 1 ? { endBarline: BarlineType.END } : {}),
        ...(chordMarks.length ? { chords: chordMarks } : {}),
        ...(verses.length ? { verses } : {}),
        voices: builtVoices.map((bv) => bv.voiceSpec),
      };
    });

    staves.push({
      id: group.id,
      ...(group.name ? { name: group.name } : {}),
      ...(group.shortName ? { shortName: group.shortName } : {}),
      clef: group.clef,
      key: keySig,
      time: bars[0]?.signature ?? "4/4",
      showTimeSignature: true,
      measures: groupMeasures,
    });
  });

  // Optional Band Staves (Keys, Guitar, Xylophone, Bass, and PercussionMap Drums)
  const bandStaveIds: string[] = [];
  if (opts.showBand) {
    const bandParts = bandFor(piece);
    const bandInk = opts.inkTheme === "dark" ? "#94A3B8" : "#5C5142";
    const drumInk = opts.inkTheme === "dark" ? "#F5B851" : "#7A4E1D";

    for (const bp of bandParts) {
      if (bp.id === "drums" || !bp.notes.length) continue;
      const clef: "treble" | "bass" = bp.id === "bass" ? "bass" : "treble";
      const label =
        bp.id === "bass" ? "Bass" : bp.id === "keys" ? "Keys" : bp.id === "guitar" ? "Guitar" : bp.id === "xylophone" ? "Bells" : "Synth";
      const staveId = `band-${bp.id}`;
      bandStaveIds.push(staveId);

      const bMeasures: EasyScoreMeasureSpec[] = bars.map((bar, bIdx) => {
        const timeSig = bar.signature;
        const spanBeats = snapBeat(bar.end - bar.start);
        const [num, den] = timeSig.split("/").map(Number);
        const meterBeats = (num! * 4) / den!;
        const spanOverride =
          Math.abs(spanBeats - meterBeats) > 1e-4 ? `${Math.round(spanBeats * 16)}/64` : undefined;

        return {
          ...(bIdx === 0
            ? {
                instrument: { name: label, shortName: label.slice(0, 3) + "." },
                clef,
                key: keySig,
                time: timeSig,
                showTimeSignature: true,
              }
            : bar.printMeter
              ? { time: timeSig, showTimeSignature: true }
              : {}),
          ...(spanOverride ? { span: spanOverride } : {}),
          ...(bIdx === bars.length - 1 ? { endBarline: BarlineType.END } : {}),
          voices: [buildChordedBandMeasureVoice(bp.id, bp.notes, bar.start, bar.end, clef, useFlats, bandInk, noteColorById)],
        };
      });

      staves.push({
        id: staveId,
        name: label,
        shortName: label.slice(0, 3) + ".",
        clef,
        key: keySig,
        time: bars[0]?.signature ?? "4/4",
        showTimeSignature: true,
        measures: bMeasures,
      });
    }

    // Drum-set staff via VexFlow 5.11.0 `PercussionMap` + `addStickingLine`
    // Prefer `piece.beat.notes` when defined (matching `accompanimentChannels`), then band/acc drums.
    const drumRaw = bandParts.find((b) => b.id === "drums" || b.channel === 9)?.notes ?? [];
    const beatDrums = piece.beat?.notes ?? [];
    const accDrums = accompanimentChannels(piece).drumNotes;
    const rawDrums = beatDrums.length > 0 ? beatDrums : drumRaw.length > 0 ? drumRaw : accDrums;
    const hitMap = new Map<number, Set<string>>();
    for (const n of rawDrums) {
      const kid = gmToKitId(n.midi);
      if (!kid) continue;
      const key = Math.round(n.beat / BAND_STEP);
      const set = hitMap.get(key) ?? new Set<string>();
      set.add(kid);
      hitMap.set(key, set);
    }
    if (hitMap.size > 0) {
      const drumHits = [...hitMap.entries()].map(([k, set]) => ({
        beat: k * BAND_STEP,
        kitIds: [...set].slice(0, 3),
      }));
      const staveId = "band-drums";
      bandStaveIds.push(staveId);
      const dMeasures: EasyScoreMeasureSpec[] = bars.map((bar, bIdx) => {
        const timeSig = bar.signature;
        const spanBeats = snapBeat(bar.end - bar.start);
        const [num, den] = timeSig.split("/").map(Number);
        const meterBeats = (num! * 4) / den!;
        const spanOverride =
          Math.abs(spanBeats - meterBeats) > 1e-4 ? `${Math.round(spanBeats * 16)}/64` : undefined;

        return {
          ...(bIdx === 0
            ? {
                instrument: { name: "Drums", shortName: "Dr." },
                clef: "percussion",
                key: "C",
                time: timeSig,
                showTimeSignature: true,
              }
            : bar.printMeter
              ? { time: timeSig, showTimeSignature: true }
              : {}),
          ...(spanOverride ? { span: spanOverride } : {}),
          ...(bIdx === bars.length - 1 ? { endBarline: BarlineType.END } : {}),
          voices: [buildDrumMeasureVoice(drumHits, bar.start, bar.end, drumInk, noteColorById, stickingIds)],
        };
      });
      staves.push({
        id: staveId,
        name: "Drums",
        shortName: "Dr.",
        clef: "percussion",
        key: "C",
        time: bars[0]?.signature ?? "4/4",
        showTimeSignature: true,
        measures: dMeasures,
      });
    }
  }

  // Rehearsal marks (`boundaries`) from `[section]` headers
  const boundaries: ContinuousBoundary[] = [];
  const usedBoundaryMeasures = new Set<number>();
  for (const sec of piece.sections ?? []) {
    const barIdx = bars.findIndex((b) => sec.beat >= b.start - 1e-4 && sec.beat < b.end - 1e-4);
    if (barIdx >= 0 && !usedBoundaryMeasures.has(barIdx + 1)) {
      usedBoundaryMeasures.add(barIdx + 1);
      boundaries.push({ measure: barIdx + 1, rehearsal: sec.name.trim() });
    }
  }

  // Universal Grand Staff brace on Treble + Bass; vertical choral bracket only in explicit Open mode
  const groups: { first: string; last: string; type: "brace" | "bracket"; barlines?: boolean }[] = [];
  if (staffGroups.length >= 2) {
    groups.push({
      first: staffGroups[0]!.id,
      last: staffGroups[staffGroups.length - 1]!.id,
      type: useGrandStaff ? "brace" : "bracket",
      barlines: true,
    });
  }
  if (bandStaveIds.length >= 2) {
    groups.push({
      first: bandStaveIds[0]!,
      last: bandStaveIds[bandStaveIds.length - 1]!,
      type: "bracket",
      barlines: true,
    });
  }

  const applyHeadColors = (note: StemmableNote, svg: SVGSVGElement | null) => {
    const id = note.getAttribute("id");
    const headColors = id ? noteHeadColorsById.get(id) : undefined;
    if (!headColors || !(note instanceof StaveNote) || note.isRest()) return;
    headColors.forEach((cols, k) => {
      if (!cols.length || k >= note.noteHeads.length) return;
      const fillPaint = ensureUnisonGradient(svg, cols);
      const strokePaint = cols[0]!;
      note.setKeyStyle(k, { fillStyle: fillPaint, strokeStyle: strokePaint });
    });
  };

  const commitHook: CommitHook = (_options, note) => {
    const id = note.getAttribute("id");
    const col = id ? noteColorById.get(id) : undefined;
    if (col) {
      note.setStyle({ fillStyle: col, strokeStyle: col });
      for (const mod of note.getModifiers()) {
        mod.setStyle({ fillStyle: col, strokeStyle: col });
      }
    }
    applyHeadColors(note, null);
  };

  const spec: EasyScoreCompositionSpec = {
    staves,
    stemPolicy: "active-voices",
    accidentals: "key-aware",
    signatures: "changes",
    engraving: {
      prepareNote: commitHook,
      place: (comp) => {
        for (const mNotes of comp.notes) {
          for (const sVoices of mNotes) {
            for (const vNotes of sVoices) {
              const beamStyled = new Set<unknown>();
              for (const tick of vNotes) {
                if (!(tick instanceof StemmableNote)) continue;
                const id = tick.getAttribute("id");
                const col = id ? noteColorById.get(id) : undefined;
                if (!col) continue;
                const headColors = id ? noteHeadColorsById.get(id) : undefined;
                const beam = tick.getBeam();
                if (beam && !beamStyled.has(beam)) {
                  beam.setStyle({ fillStyle: col, strokeStyle: col });
                  beamStyled.add(beam);
                }
                for (const mod of tick.getModifiers()) {
                  if (mod instanceof Annotation) {
                    const vJust = (mod as unknown as { verticalJustification?: number }).verticalJustification;
                    const isChord = vJust === 1;
                    if (isChord) {
                      const chordCol = opts.inkTheme === "dark" ? "#F5B851" : "#2A2118";
                      mod.setStyle({ fillStyle: chordCol, strokeStyle: chordCol });
                    } else if (id && sharedLyricNoteIds.has(id)) {
                      const sharedCol = opts.inkTheme === "dark" ? "#EFE8DA" : "#2A2118";
                      mod.setStyle({ fillStyle: sharedCol, strokeStyle: sharedCol });
                    } else {
                      const lyricOwnerCol = (id && noteLyricColorById.get(id)) ?? col;
                      mod.setStyle({ fillStyle: lyricOwnerCol, strokeStyle: lyricOwnerCol });
                    }
                  } else {
                    const keyIdx = typeof mod.getIndex === "function" ? mod.getIndex() : undefined;
                    const modCol =
                      keyIdx !== undefined && headColors?.[keyIdx]?.[0] ? headColors[keyIdx]![0]! : col;
                    mod.setStyle({ fillStyle: modCol, strokeStyle: modCol });
                  }
                }
                applyHeadColors(tick, null);
              }
            }
          }
        }
      },
    },
    system: {
      details: { softmaxFactor: 5 },
    },
    sheet: {
      x: 16,
      y: 20,
      rowGap: 38,
      measureGap: 0,
      measurePadding: 4,
      justify: true,
    },
    continuous: {
      textLanes: "system",
      verticalSpacing: "profile",
      mode: "balanced",
      compressRests: !useGrandStaff,
      hideEmptyStaves: !useGrandStaff,
      measureNumbers: true,
      courtesy: true,
      ...(boundaries.length ? { boundaries } : {}),
      ...(spans.length ? { spans } : {}),
      ...(groups.length ? { groups } : {}),
    },
  };

  return { spec, noteMeta, noteColorById, noteHeadColorsById, verseColors, stickingIds, bars, commitHook };
}

export function renderVexScoreSheet(
  host: HTMLDivElement,
  piece: Piece,
  width: number,
  opts: BuildScoreOptions,
): RenderedVexScore {
  host.replaceChildren();
  const safeWidth = Math.max(320, Math.floor(width));
  const bundle = buildPieceCompositionSpec(piece, opts);

  const baseInk = opts.inkTheme === "dark" ? "#F0E9DC" : "#1E1914";
  const staveLineStroke = opts.inkTheme === "dark" ? "#50483D" : "#6E6253";
  const barlineStroke = opts.inkTheme === "dark" ? "#9C9282" : "#3D352C";

  const easyScore = EasyScore.create(
    { renderer: { elementId: host as unknown as string, width: safeWidth, height: 320 } },
    { throwOnError: true },
  );
  // Built-in VexFlow 5 style inheritance across Factory, staves, clefs, signatures, rests, and marks.
  easyScore.setStyle({ fillStyle: baseInk, strokeStyle: baseInk });

  const composition = easyScore.compose(bundle.spec);

  // Style stave lines and barlines natively on VexFlow Element instances before drawing (zero SVG DOM scraping).
  for (const sysStaves of composition.staves) {
    for (const stave of sysStaves) {
      stave.setStyle({ strokeStyle: staveLineStroke, fillStyle: baseInk });
      for (const mod of stave.getModifiers()) {
        mod.setStyle({ fillStyle: baseInk, strokeStyle: barlineStroke });
      }
    }
  }

  // Attach drum sticking (`R` / `L`) when drum hits exist
  if (bundle.stickingIds.length > 0) {
    const assignments: StickingAssignment[] = [];
    for (const s of bundle.stickingIds) {
      const el = composition.getElement(s.id);
      if (el instanceof StaveNote) assignments.push({ note: el, hand: s.hand });
    }
    if (assignments.length > 0) {
      composition.sheet.addStickingLine(assignments);
    }
  }

  composition.sheet.setWidth(Math.max(280, safeWidth - 28));
  composition.sheet.format();

  // Apply SVG split gradients for unison noteheads shared by 2+ singers on the same chord attack
  const preSvg = host.querySelector("svg");
  for (const [id, headColors] of bundle.noteHeadColorsById) {
    const el = composition.getElement(id);
    if (!(el instanceof StaveNote) || el.isRest()) continue;
    headColors.forEach((cols, k) => {
      if (!cols.length || k >= el.noteHeads.length) return;
      el.setKeyStyle(k, {
        fillStyle: ensureUnisonGradient(preSvg, cols),
        strokeStyle: cols[0]!,
      });
    });
  }

  const totalHeight = Math.max(180, Math.ceil(composition.sheet.getHeight() + 32));
  easyScore.factory.getContext().resize(safeWidth, totalHeight);
  easyScore.draw();

  // SVGContext.resize sets inline pixel widths on both host and svg; clear them so zoom scales cleanly to container width
  host.style.width = "100%";
  const svg = host.querySelector("svg")!;
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.style.display = "block";
  svg.style.width = "100%";
  svg.style.maxWidth = "100%";
  svg.style.height = "auto";

  // Refit rehearsal mark boxes to actual SVG <text> bounds (ctx.stroke() inserts a <path> between <rect> and <text>)
  const rehearsalTexts = new Set(
    (bundle.spec.continuous?.boundaries ?? [])
      .map((b) => b.rehearsal?.trim())
      .filter((t): t is string => Boolean(t)),
  );
  if (rehearsalTexts.size > 0) {
    svg.querySelectorAll("text").forEach((textEl) => {
      const label = textEl.textContent?.trim() ?? "";
      if (!rehearsalTexts.has(label)) return;
      let prev: Element | null = textEl.previousElementSibling;
      for (let hops = 0; hops < 3 && prev; hops++) {
        if (prev.tagName.toLowerCase() === "rect") {
          try {
            const tb = (textEl as SVGGraphicsElement).getBBox();
            if (Number.isFinite(tb.width) && tb.width > 0) {
              prev.setAttribute("x", String(tb.x - 5));
              prev.setAttribute("y", String(tb.y - 2));
              prev.setAttribute("width", String(tb.width + 10));
              prev.setAttribute("height", String(tb.height + 4));
              prev.setAttribute("rx", "3");
            }
          } catch {
            // Offscreen / non-layout SVG fallback
          }
          break;
        }
        prev = prev.previousElementSibling;
      }
    });
  }

  // Guard viewBox margins on both left (braces/labels) and right (barlines/accidentals)
  let vbMinX = 0;
  let vbRight = safeWidth;
  let vbHeight = totalHeight;
  try {
    const bbox = svg.getBBox();
    if (Number.isFinite(bbox.x) && bbox.x < 4) {
      vbMinX = Math.floor(bbox.x - 8);
    }
    if (Number.isFinite(bbox.x) && Number.isFinite(bbox.width)) {
      vbRight = Math.max(safeWidth, Math.ceil(bbox.x + bbox.width + 8));
    }
    if (Number.isFinite(bbox.y) && Number.isFinite(bbox.height)) {
      vbHeight = Math.max(totalHeight, Math.ceil(bbox.y + bbox.height + 12));
    }
  } catch {
    // Offscreen / non-layout SVG fallback
  }
  svg.setAttribute("viewBox", `${vbMinX} 0 ${vbRight - vbMinX} ${vbHeight}`);

  const navigation = new ScoreNavigation(composition, bundle.spec.staves);

  // Build row geometry & playhead overlays from `ContinuousLayout.rows` / `Sheet.getRows()`
  const ns = "http://www.w3.org/2000/svg";
  const underLayer = document.createElementNS(ns, "g");
  underLayer.dataset.overlay = "under";
  svg.insertBefore(underLayer, svg.firstChild);

  const overLayer = document.createElementNS(ns, "g");
  overLayer.dataset.overlay = "over";
  svg.appendChild(overLayer);

  const continuous = composition.sheet.getContinuousLayout();
  const rawRows = continuous ? continuous.rows : composition.sheet.getRows();

  const rows: RenderedRowCursor[] = rawRows.map((row, rIdx) => {
    const rowMeasures: number[] =
      "measures" in row && Array.isArray(row.measures)
        ? row.measures
        : row.systems.map((_, idx) => idx + 1);
    const firstM = rowMeasures[0] ?? 1;
    const lastM = rowMeasures[rowMeasures.length - 1] ?? firstM;
    const startBeat = bundle.bars[firstM - 1]?.start ?? 0;
    const endBeat = bundle.bars[lastM - 1]?.end ?? startBeat + 4;

    // Stave vertical bounds across this row
    let yTop = row.y + 8;
    let yBottom = row.y + row.height - 6;
    const stavesInFirst = row.systems[0]?.getStaves() ?? [];
    if (stavesInFirst.length > 0) {
      yTop = stavesInFirst[0]!.getYForLine(0) - 8;
      yBottom = stavesInFirst[stavesInFirst.length - 1]!.getYForLine(4) + 10;
    }

    const barBoxes: RenderedRowCursor["barBoxes"] = [];
    const anchors: { beat: number; x: number }[] = [];

    row.systems.forEach((sys, sIdx) => {
      const mNum = rowMeasures[sIdx];
      const bar = mNum ? bundle.bars[mNum - 1] : undefined;
      const topStave = sys.getStaves()[0];
      if (!bar || !topStave) return;
      const bx = topStave.getX();
      const bw = topStave.getWidth();
      const noteStartX = Math.max(bx + 6, topStave.getNoteStartX());

      const rect = document.createElementNS(ns, "rect");
      rect.dataset.overlay = "bar";
      rect.setAttribute("x", bx.toFixed(1));
      rect.setAttribute("y", yTop.toFixed(1));
      rect.setAttribute("width", bw.toFixed(1));
      rect.setAttribute("height", Math.max(24, yBottom - yTop).toFixed(1));
      rect.setAttribute("rx", "4");
      rect.setAttribute(
        "fill",
        opts.inkTheme === "dark" ? "rgba(245, 184, 81, 0.07)" : "rgba(217, 155, 56, 0.11)",
      );
      rect.style.display = "none";
      rect.style.pointerEvents = "none";
      underLayer.appendChild(rect);

      barBoxes.push({ startBeat: bar.start, endBeat: bar.end, x: bx, width: bw, rect });
      anchors.push({ beat: bar.start, x: noteStartX });
      anchors.push({ beat: bar.end, x: bx + bw - 4 });
    });

    const focusBox = document.createElementNS(ns, "rect");
    focusBox.dataset.overlay = "focus";
    focusBox.setAttribute("rx", "7");
    focusBox.setAttribute("fill", opts.inkTheme === "dark" ? "rgba(245, 184, 81, 0.16)" : "rgba(217, 155, 56, 0.18)");
    focusBox.setAttribute("stroke", opts.inkTheme === "dark" ? "#F5B851" : "#D98A26");
    focusBox.setAttribute("stroke-width", "1.6");
    focusBox.style.display = "none";
    focusBox.style.pointerEvents = "none";
    underLayer.appendChild(focusBox);

    const cursorLine = document.createElementNS(ns, "line");
    cursorLine.dataset.overlay = "cursor";
    cursorLine.setAttribute("y1", yTop.toFixed(1));
    cursorLine.setAttribute("y2", yBottom.toFixed(1));
    cursorLine.setAttribute("stroke", opts.inkTheme === "dark" ? "#34D399" : "#0D9488");
    cursorLine.setAttribute("stroke-width", "2.2");
    cursorLine.style.display = "none";
    cursorLine.style.pointerEvents = "none";
    overLayer.appendChild(cursorLine);

    const cursorCap = document.createElementNS(ns, "polygon");
    cursorCap.dataset.overlay = "cap";
    cursorCap.setAttribute("fill", opts.inkTheme === "dark" ? "#F5B851" : "#D98A26");
    cursorCap.style.display = "none";
    cursorCap.style.pointerEvents = "none";
    overLayer.appendChild(cursorCap);

    return {
      rowIndex: rIdx,
      firstMeasure: firstM,
      lastMeasure: lastM,
      startBeat,
      endBeat,
      yTop,
      yBottom,
      anchors,
      barBoxes,
      cursorLine,
      cursorCap,
      focusBox,
    };
  });

  // Index interactive SVG note groups & refine per-row beat->X anchors using real notehead positions
  const soundingNotes: RenderedVexScore["soundingNotes"] = [];
  for (const [id, meta] of bundle.noteMeta) {
    const noteObj = composition.getElement(id);
    if (!(noteObj instanceof StaveNote) || noteObj.isRest()) continue;
    const svgGroup =
      svg.querySelector<SVGGElement>(`[id="vf-${id}"], [id="${id}"]`) ??
      (noteObj.getSVGElement() as SVGGElement | undefined);
    if (!svgGroup) continue;

    svgGroup.dataset.noteId = id;
    svgGroup.style.cursor = "pointer";
    svgGroup.setAttribute("role", "button");
    svgGroup.setAttribute("tabIndex", "0");
    svgGroup.setAttribute(
      "aria-label",
      `${meta.voiceName} · ${meta.syllable} · MIDI ${meta.midi}`,
    );

    const cx = noteObj.getNoteHeadBeginX() + noteObj.getGlyphWidth() * 0.5;
    const ys = noteObj.getYs();
    const cy = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
    const rowIdx = rows.findIndex((r) => cy >= r.yTop - 40 && cy <= r.yBottom + 40);
    const resolvedRow = rowIdx >= 0 ? rowIdx : Math.max(0, rows.findIndex((r) => meta.beat >= r.startBeat - 1e-4 && meta.beat < r.endBeat));

    if (resolvedRow >= 0 && rows[resolvedRow]) {
      rows[resolvedRow]!.anchors.push({ beat: meta.beat, x: cx });
    }
    soundingNotes.push({ id, meta, el: svgGroup, cx, cy, rowIndex: Math.max(0, resolvedRow) });
  }

  // Sort & deduplicate beat->X anchors per row for monotonic playhead interpolation
  for (const r of rows) {
    r.anchors.sort((a, b) => a.beat - b.beat || a.x - b.x);
    const dedup: { beat: number; x: number }[] = [];
    for (const a of r.anchors) {
      const prev = dedup[dedup.length - 1];
      if (prev && Math.abs(prev.beat - a.beat) < 1e-3) continue;
      if (prev && a.x < prev.x) continue;
      dedup.push(a);
    }
    r.anchors = dedup;
  }

  const interpolateRowX = (r: RenderedRowCursor, beat: number): number => {
    const pts = r.anchors;
    if (!pts.length) return 24;
    if (beat <= pts[0]!.beat) return pts[0]!.x;
    if (beat >= pts[pts.length - 1]!.beat) return pts[pts.length - 1]!.x;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      if (beat >= a.beat && beat <= b.beat) {
        const t = (beat - a.beat) / Math.max(1e-6, b.beat - a.beat);
        return a.x + t * (b.x - a.x);
      }
    }
    return pts[pts.length - 1]!.x;
  };

  const updateAtBeat = (beat: number | null, sounding: boolean): number => {
    let activeRowIdx = -1;
    if (beat !== null && beat >= 0) {
      activeRowIdx = rows.findIndex((r) => beat >= r.startBeat - 1e-4 && beat < r.endBeat);
      if (activeRowIdx < 0 && rows.length > 0 && beat >= rows[rows.length - 1]!.startBeat) {
        activeRowIdx = rows.length - 1;
      }
    }

    let minCx = Infinity, minCy = Infinity, maxCx = -Infinity, maxCy = -Infinity;
    let hasActiveHead = false;

    for (const sn of soundingNotes) {
      const on =
        sounding &&
        beat !== null &&
        !sn.meta.isBand &&
        beat >= sn.meta.beat - 0.01 &&
        beat < sn.meta.endBeat;
      sn.el.classList.toggle("choir-note-sounding", on);
      if (on && sn.rowIndex === activeRowIdx) {
        minCx = Math.min(minCx, sn.cx);
        minCy = Math.min(minCy, sn.cy);
        maxCx = Math.max(maxCx, sn.cx);
        maxCy = Math.max(maxCy, sn.cy);
        hasActiveHead = true;
      }
    }

    for (const r of rows) {
      const isRowActive = r.rowIndex === activeRowIdx && beat !== null;
      for (const bb of r.barBoxes) {
        const inBar = isRowActive && beat >= bb.startBeat - 1e-4 && beat < bb.endBeat;
        bb.rect.style.display = inBar ? "" : "none";
      }
      if (isRowActive && hasActiveHead && Number.isFinite(minCx)) {
        r.focusBox.setAttribute("x", (minCx - 13).toFixed(1));
        r.focusBox.setAttribute("y", (minCy - 13).toFixed(1));
        r.focusBox.setAttribute("width", Math.max(26, maxCx - minCx + 26).toFixed(1));
        r.focusBox.setAttribute("height", Math.max(26, maxCy - minCy + 26).toFixed(1));
        r.focusBox.style.display = "";
      } else {
        r.focusBox.style.display = "none";
      }

      if (isRowActive) {
        const x = interpolateRowX(r, beat);
        const xs = x.toFixed(2);
        r.cursorLine.setAttribute("x1", xs);
        r.cursorLine.setAttribute("x2", xs);
        r.cursorLine.style.display = "";
        const cy = r.yTop;
        r.cursorCap.setAttribute(
          "points",
          `${(x - 4.5).toFixed(2)},${cy.toFixed(2)} ${xs},${(cy - 4.5).toFixed(2)} ${(x + 4.5).toFixed(2)},${cy.toFixed(2)} ${xs},${(cy + 4.5).toFixed(2)}`,
        );
        r.cursorCap.style.display = "";
      } else {
        r.cursorLine.style.display = "none";
        r.cursorCap.style.display = "none";
      }
    }

    return activeRowIdx;
  };

  return {
    svg,
    composition,
    navigation,
    noteMeta: bundle.noteMeta,
    soundingNotes,
    lyricEls: [],
    rows,
    updateAtBeat,
  };
}

/** Render a print-ready `Publication` (`Letter` pages) in a new window or return standalone SVG markup. */
export function buildPublicationPages(piece: Piece, opts: BuildScoreOptions) {
  const bundle = buildPieceCompositionSpec(piece, { ...opts, inkTheme: "paper" });
  const offscreen = document.createElement("div");
  const meter = piece.meter?.trim() || "4/4";
  const pub = new Publication(bundle.spec);
  return pub.render(offscreen, {
    paper: "Letter",
    title: piece.title,
    subtitle: `${piece.key} ${piece.mode} · ${meter} · ${Math.round(piece.bpm)} BPM`,
    pageNumbers: true,
    noteHooks: [bundle.commitHook],
  });
}
