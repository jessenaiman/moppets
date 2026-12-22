import type { Gesture } from "@chimera/wasm/types.ts";
import { BEND_RANGE, BREATH_MAX, breathFor, MPE_BEND_RANGE, PRESSURE_DEPTH, SLIDE_LANDING_MS } from "../character.ts";
import type { ScoreEvent, Track } from "../music.ts";
import { midiToHz } from "../singerCore.ts";
import { LEAD_IN } from "../timeline.ts";
import type { MoppetVoice } from "../voices.ts";

export interface BrightnessEvent {
  time: number;
  value: number;
}

function splitBreathGesture(
  g: Gesture,
  noteSpans: readonly { t0: number; t1: number; midi: number; baseBreath: number }[],
  pEvents: readonly { t: number; note?: number; value: number }[],
  maxMul: number,
): Gesture[] {
  const cuts = new Set<number>([g.t0, g.t1]);
  for (const ns of noteSpans) if (ns.t0 > g.t0 + 1e-4 && ns.t0 < g.t1 - 1e-4) cuts.add(ns.t0);
  for (const p of pEvents) if (p.t > g.t0 + 1e-4 && p.t < g.t1 - 1e-4) cuts.add(p.t);
  const pts = [...cuts].sort((a, b) => a - b);
  const out: Gesture[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if (b - a < 1e-4) continue;
    const tMid = (a + b) * 0.5;
    let active = noteSpans[0]!;
    for (const ns of noteSpans) { if (tMid >= ns.t0 - 1e-6) active = ns; else break; }
    let extra = 0;
    for (const p of pEvents) { if (p.t > tMid + 1e-6) break; if (p.note === undefined || p.note === active.midi) extra = PRESSURE_DEPTH * p.value; }
    out.push({ ...g, t0: a, t1: b, rampIn: i === 0 ? g.rampIn : 0.012, rampOut: i === pts.length - 2 ? g.rampOut : 0.012, targets: { ...g.targets, breath: Math.min(maxMul, active.baseBreath * (1 + extra)) } });
  }
  return out;
}

export function applyVelocityAndPressure(
  gestures: Gesture[],
  group: readonly ScoreEvent[],
  pressures: readonly { beat: number; note?: number; value: number }[] | undefined,
  beatSec: number,
  voicePressure: number,
): Gesture[] {
  if (!group.some((e) => e.vel !== undefined) && !pressures?.length) return gestures;
  const maxMul = BREATH_MAX / Math.max(1, voicePressure || 9);
  const noteSpans = group.map((e) => ({ t0: LEAD_IN + e.beat * beatSec, t1: LEAD_IN + (e.beat + e.beats) * beatSec, midi: e.midi, baseBreath: e.vel !== undefined ? breathFor(e.vel) : 1 }));
  const pEvents = (pressures ?? []).map((p) => ({ t: LEAD_IN + p.beat * beatSec, note: p.note, value: Math.max(0, Math.min(1, p.value)) }));
  const out: Gesture[] = [];
  for (const g of gestures) {
    if (g.label !== "breath") out.push(g);
    else out.push(...splitBreathGesture(g, noteSpans, pEvents, maxMul));
  }
  return out;
}

export function buildMidiBendGestures(track: Track, beatSec: number): Gesture[] {
  const bends = track.midiExpression?.bends;
  if (!bends?.length || !track.events.length) return [];
  const bendRange = track.midiExpression?.mpe && (track.channel ?? 0) >= 1 ? MPE_BEND_RANGE : BEND_RANGE;
  const out: Gesture[] = [];
  for (const ev of track.events) {
    const n0 = LEAD_IN + ev.beat * beatSec, n1 = LEAD_IN + (ev.beat + ev.beats) * beatSec;
    const cuts = new Set<number>([n0, n1]);
    for (const b of bends) { const bt = LEAD_IN + b.beat * beatSec; if (bt > n0 + 1e-4 && bt < n1 - 1e-4) cuts.add(bt); }
    const pts = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!, midBeat = ((a + b) * 0.5 - LEAD_IN) / beatSec;
      let val = 0;
      for (const bd of bends) { if (bd.beat <= midBeat + 1e-6) val = bd.value; else break; }
      if (Math.abs(val) <= 1e-4) continue;
      out.push({ t0: a, t1: b, rampIn: 0.015, rampOut: 0.03, strength: 30, targets: { f0: midiToHz(ev.midi + val * bendRange) }, label: "bend" });
    }
  }
  return out;
}

export function buildBrightnessEvents(track: Track, beatSec: number, v: MoppetVoice): BrightnessEvent[] | undefined {
  const slides = track.midiExpression?.slides;
  if (!slides?.length || !track.events.length) return undefined;
  const baseBrightness = v.source.brightness ?? 0.25;
  const landingSec = SLIDE_LANDING_MS / 1000;
  const timed = slides.map((s) => ({ time: LEAD_IN + s.beat * beatSec, value: s.value })).sort((a, b) => a.time - b.time);
  const out: BrightnessEvent[] = [];
  for (const ev of track.events) {
    const n0 = LEAD_IN + ev.beat * beatSec, n1 = LEAD_IN + (ev.beat + ev.beats) * beatSec;
    let origin = 0.5;
    for (const s of timed) { if (s.time <= n0 + landingSec + 1e-6) origin = s.value; else break; }
    out.push({ time: n0, value: baseBrightness });
    for (const s of timed) {
      if (s.time <= n0 + landingSec + 1e-6 || s.time >= n1) continue;
      out.push({ time: s.time, value: Math.max(0, Math.min(1, baseBrightness + (s.value - origin))) });
    }
  }
  return out.length ? out : undefined;
}
