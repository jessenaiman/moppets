/**
 * Score → gestures, through the engine's own lyric and singing planners (main thread: they
 * allocate). Melody, MIDI velocity/expression, and timing come from the score; how a Moppet colours
 * them is character.ts.
 */
import { EnglishG2P, lyricsToSyllables, planPhrases, planSong } from "@chimera/wasm/engine.ts";
import type { Gesture, Lang, Syllable } from "@chimera/wasm/types.ts";
import {
  BEND_RANGE,
  BREATH_MAX,
  breathFor,
  MPE_BEND_RANGE,
  PRESSURE_DEPTH,
  SLIDE_LANDING_MS,
} from "./character.ts";
import type { Piece, ScoreEvent, Track } from "./music.ts";
import { midiToHz } from "./singerCore.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";
import type { MoppetVoice } from "./voices.ts";

export { beatSeconds, LEAD_IN, pieceSeconds, TAIL } from "./timeline.ts";

export interface BrightnessEvent {
  time: number;
  value: number;
}

export interface TrackPlan {
  id: string;
  gestures: Gesture[];
  firstMidi: number;
  /** when this singer's last gesture has finished (s, on the timeline) */
  end: number;
  /** this piece lets the voice's velum recipe colour its vowels */
  nasal: boolean;
  /** Optional CC 74 brightness slide automation on the singer's timeline */
  brightnessEvents?: BrightnessEvent[];
}

const WORD_RUN = /[^\s.,;:!?，。！？；：、\uFF64\uFF61]+/gu;

/**
 * A sung line's syllables, with its holds (`_` or CHIMERA's `-` / `~`) across any supported script
 * (`lang`: `"en"` or `"tr"` for Latin script; Pinyin, Hangul, Kana, Cyrillic, and Mandarin Han auto-route).
 */
export function sungSyllables(text: string, lang: Lang = "en"): Syllable[] {
  if (!text.includes("_")) return lyricsToSyllables(text, lang);
  const syl = lyricsToSyllables(text.replace(/_/g, ""), lang);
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
      if (ch !== "_") {
        letters++;
        continue;
      }
      let k = 0,
        end = pieces[0] ?? 0;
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
    for (let j = 0; j < n; j++) {
      out.push({
        text: "~",
        onset: [],
        nucleus: s.nucleus,
        coda: [],
        melisma: true,
        wordEnd: s.wordEnd,
        phraseEnd: j === n - 1 && s.phraseEnd,
      });
    }
  });
  return out;
}

/** Attach the line's syllables before splitting the performance at MIDI rests. */
function trackArticulation(track: Track, lang: Lang = "en"): Map<ScoreEvent, Syllable> {
  const result = new Map<ScoreEvent, Syllable>();
  const lines = new Map<number, { syllables: Syllable[]; used: number }>();
  let prevSyl: Syllable | undefined;
  for (const event of track.events) {
    if (event.line !== undefined && track.phrases) {
      const line = lines.get(event.line) ?? { syllables: sungSyllables(track.phrases[event.line], lang), used: 0 };
      if (!line.syllables.length) throw new Error(`${track.id}: empty lyric line`);
      const s = line.syllables[line.used % line.syllables.length]!;
      result.set(event, s);
      prevSyl = s;
      line.used++;
      lines.set(event.line, line);
    } else if ((event.text === "~" || event.text === "-") && prevSyl) {
      const held: Syllable = {
        text: "~",
        onset: [],
        nucleus: prevSyl.nucleus,
        coda: [],
        melisma: true,
        wordEnd: prevSyl.wordEnd,
        phraseEnd: false,
      };
      result.set(event, held);
      prevSyl = held;
    } else {
      const syllables = lyricsToSyllables(event.text, lang);
      if (syllables.length !== 1) {
        throw new Error(`${track.id}: expected one syllable for "${event.text}", found ${syllables.length}`);
      }
      result.set(event, syllables[0]!);
      prevSyl = syllables[0];
    }
  }
  for (const [index, line] of lines) {
    if (line.used % line.syllables.length) {
      throw new Error(`${track.id}: lyric line ${index + 1} has ${line.syllables.length} syllables for ${line.used} notes`);
    }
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
    const t0 = LEAD_IN + e.beat * beat,
      slot = e.beats * beat;
    const opts = { body: v.body, t0, f0: midiToHz(e.midi), englishSpeech: (piece.lang ?? "en") === "en" };
    let plan = planPhrases(phrases, opts);
    if (plan.end - t0 > slot) plan = planPhrases(phrases, { ...opts, rate: Math.min(1.6, (plan.end - t0) / slot) });
    gestures.push(...plan.gestures);
    end = Math.max(end, plan.end + 0.3);
  }
  return { id: track.id, gestures, firstMidi: track.events[0].midi, end, nasal: true };
}

/**
 * Shape phrase `"breath"` gestures by MIDI note velocity (`breathFor(vel)`) and channel/poly pressure
 * (`+75%` breath with 12 ms glide, capped at `BREATH_MAX`, clamped strictly within `[bg.t0, bg.t1]`).
 */
function applyVelocityAndPressure(
  gestures: Gesture[],
  group: readonly ScoreEvent[],
  pressures: readonly { beat: number; note?: number; value: number }[] | undefined,
  beatSec: number,
  voicePressure: number,
): Gesture[] {
  const hasVelocity = group.some((e) => e.vel !== undefined);
  const hasPressure = Boolean(pressures?.length);
  if (!hasVelocity && !hasPressure) return gestures;

  const maxMul = BREATH_MAX / Math.max(1, voicePressure || 9);
  const noteSpans = group.map((e) => ({
    t0: LEAD_IN + e.beat * beatSec,
    t1: LEAD_IN + (e.beat + e.beats) * beatSec,
    midi: e.midi,
    baseBreath: e.vel !== undefined ? breathFor(e.vel) : 1,
  }));
  const pEvents = (pressures ?? []).map((p) => ({
    t: LEAD_IN + p.beat * beatSec,
    note: p.note,
    value: Math.max(0, Math.min(1, p.value)),
  }));

  const breathAt = (tMid: number): number => {
    let active = noteSpans[0]!;
    for (const ns of noteSpans) {
      if (tMid >= ns.t0 - 1e-6) active = ns;
      else break;
    }
    let extra = 0;
    for (const p of pEvents) {
      if (p.t > tMid + 1e-6) break;
      if (p.note === undefined || p.note === active.midi) extra = PRESSURE_DEPTH * p.value;
    }
    return Math.min(maxMul, active.baseBreath * (1 + extra));
  };

  const out: Gesture[] = [];
  for (const g of gestures) {
    if (g.label !== "breath") {
      out.push(g);
      continue;
    }
    const cuts = new Set<number>([g.t0, g.t1]);
    for (const ns of noteSpans) {
      if (ns.t0 > g.t0 + 1e-4 && ns.t0 < g.t1 - 1e-4) cuts.add(ns.t0);
    }
    for (const p of pEvents) {
      if (p.t > g.t0 + 1e-4 && p.t < g.t1 - 1e-4) cuts.add(p.t);
    }
    const pts = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!,
        b = pts[i + 1]!;
      if (b - a < 1e-4) continue;
      out.push({
        ...g,
        t0: a,
        t1: b,
        rampIn: i === 0 ? g.rampIn : 0.012,
        rampOut: i === pts.length - 2 ? g.rampOut : 0.012,
        targets: { ...g.targets, breath: breathAt((a + b) * 0.5) },
      });
    }
  }
  return out;
}

/** Emit CHIMERA `BEND_STRENGTH = 30` pitch-bend gestures (`±2` st wheel or `±48` st MPE on Ch 2–16). */
function buildMidiBendGestures(track: Track, beatSec: number): Gesture[] {
  const bends = track.midiExpression?.bends;
  if (!bends?.length || !track.events.length) return [];
  const bendRange = track.midiExpression?.mpe && (track.channel ?? 0) >= 1 ? MPE_BEND_RANGE : BEND_RANGE;
  const out: Gesture[] = [];
  for (const ev of track.events) {
    const n0 = LEAD_IN + ev.beat * beatSec;
    const n1 = LEAD_IN + (ev.beat + ev.beats) * beatSec;
    const cuts = new Set<number>([n0, n1]);
    for (const b of bends) {
      const bt = LEAD_IN + b.beat * beatSec;
      if (bt > n0 + 1e-4 && bt < n1 - 1e-4) cuts.add(bt);
    }
    const pts = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!,
        b = pts[i + 1]!;
      const midBeat = ((a + b) * 0.5 - LEAD_IN) / beatSec;
      let val = 0;
      for (const bd of bends) {
        if (bd.beat <= midBeat + 1e-6) val = bd.value;
        else break;
      }
      if (Math.abs(val) <= 1e-4) continue;
      out.push({
        t0: a,
        t1: b,
        rampIn: 0.015,
        rampOut: 0.03,
        strength: 30,
        targets: { f0: midiToHz(ev.midi + val * bendRange) },
        label: "bend",
      });
    }
  }
  return out;
}

/** Build `CC 74` brightness slide automation relative to each note's 50 ms landing window (`docs/plugin.md:203, 212`). */
function buildBrightnessEvents(track: Track, beatSec: number, v: MoppetVoice): BrightnessEvent[] | undefined {
  const slides = track.midiExpression?.slides;
  if (!slides?.length || !track.events.length) return undefined;
  const baseBrightness = v.source.brightness ?? 0.25;
  const landingSec = SLIDE_LANDING_MS / 1000;
  const timed = slides.map((s) => ({ time: LEAD_IN + s.beat * beatSec, value: s.value })).sort((a, b) => a.time - b.time);
  const out: BrightnessEvent[] = [];

  for (const ev of track.events) {
    const n0 = LEAD_IN + ev.beat * beatSec;
    const n1 = LEAD_IN + (ev.beat + ev.beats) * beatSec;
    let origin = 0.5;
    for (const s of timed) {
      if (s.time <= n0 + landingSec + 1e-6) origin = s.value;
      else break;
    }
    out.push({ time: n0, value: baseBrightness });
    for (const s of timed) {
      if (s.time <= n0 + landingSec + 1e-6 || s.time >= n1) continue;
      const target = Math.max(0, Math.min(1, baseBrightness + (s.value - origin)));
      out.push({ time: s.time, value: target });
    }
  }
  return out.length ? out : undefined;
}

export function planTrack(track: Track, piece: Piece, v: MoppetVoice): TrackPlan {
  if (piece.kind === "skit") return planSpeech(track, piece, v);
  const gestures: Gesture[] = [];
  const beat = beatSeconds(piece);
  // Keep sung vowels oral and clear; resting velum posture supplies subtle character colour.
  const nasal = false;
  const lang: Lang = piece.lang ?? "en";
  const syllables = trackArticulation(track, lang);
  let group: ScoreEvent[] = [];
  let end = LEAD_IN;
  const flush = () => {
    if (!group.length) return;
    const notes = group.map((e) => ({ midi: e.midi, beats: e.beats, syl: syllables.get(e)! }));
    // Exact MIDI beat grid (`t0 = LEAD_IN + beat * beatSeconds`, `beats = e.beats`).
    const plan = planSong(notes, {
      body: v.body,
      bpm: piece.bpm,
      t0: LEAD_IN + group[0].beat * beat,
      vibrato: v.vibrato,
    });
    const shaped = applyVelocityAndPressure(
      plan.gestures,
      group,
      track.midiExpression?.pressures,
      beat,
      v.source.pressure ?? 9,
    );
    gestures.push(...shaped);
    end = Math.max(end, plan.end + 0.3);
    group = [];
  };
  for (const e of track.events) {
    const last = group[group.length - 1];
    if (last && (Math.abs(last.beat + last.beats - e.beat) > 1e-6 || (track.phrases && last.line !== e.line))) flush();
    group.push(e);
  }
  flush();
  const bendGestures = buildMidiBendGestures(track, beat);
  if (bendGestures.length) gestures.push(...bendGestures);
  const brightnessEvents = buildBrightnessEvents(track, beat, v);
  return {
    id: track.id,
    gestures,
    firstMidi: track.events[0].midi,
    end,
    nasal,
    ...(brightnessEvents ? { brightnessEvents } : {}),
  };
}
