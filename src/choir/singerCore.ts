/**
 * One Moppet's engine instance, independent of where it runs (a Web Worker in the app, bun in
 * tests). Renders forward, keeps the stem, and records the engine's telemetry block every `hop`
 * frames so the puppets and instrument views can follow what was actually rendered.
 */
import { CONTROL_KEYS, writeGestures, writeSteps, fromUtf8, utf8 } from "@chimera/wasm/wire.ts";
import type { BeatStep } from "@chimera/wasm/types.ts";
import type { Gesture } from "@chimera/wasm/types.ts";
import { beatAccent, HUM_DOWN, HUM_FROM } from "./band.ts";
import type { BeatNote } from "./music.ts";
import { CHARACTER_TAG, characterGesture, shapeGesture, singingSource } from "./character.ts";
import type { MoppetArtic, MoppetSource, MoppetVoice } from "./voices.ts";

type Fn = (...a: number[]) => number;
export type EngineExports = { memory: WebAssembly.Memory } & Record<string, Fn>;

export const ARTIC_KEYS: readonly string[] = CONTROL_KEYS.slice(0, 17);
export const SOURCE_KEYS = ["f0", "glide", "pressure", "breathiness", "tension", "fry", "roughness", "vibratoDepth", "vibratoRate", "drift", "voiced", "brightness"];
export const TELE_HEADER = 16;
/** indices into a telemetry record */
export const TELE = { f0: 3, voicing: 4, pLung: 5, outRms: 6, gate: 9, clock: 10, nArtic: 11, nPh: 12, nOr: 13, nScope: 14 } as const;
/** engine state update rate for the views: every hop frames at ~60 Hz */
export const hopFor = (sampleRate: number) => Math.round(sampleRate / 60);
const MAX_RECORDS = 4000;
/**
 * Gestures reach the engine this far ahead of the clock. Blending walks every scheduled gesture
 * each control step, so handing over a whole round at once cost more than real time.
 */
const SCHEDULE_AHEAD = 0.5;

export interface SingerConfig {
  sampleRate: number;
  frames: number;
  hop: number;
  voice: MoppetVoice;
  /** the score's gestures, before this voice colours them */
  gestures: Gesture[];
  firstF0: number;
  /** let the velum recipe colour the vowels (solo-voiced pieces) */
  nasal?: boolean;
  speech?: boolean;
  /** Optional CC 74 brightness automation events */
  brightnessEvents?: { time: number; value: number }[];
  /** Skip WASM telemetry marshalling for audio-only accompaniment stems (default true). */
  recordTelemetry?: boolean;
  /** Use tighter rest-parking thresholds for staccato accompaniment stems. */
  compactRests?: boolean;
}

/** Ring-out after a singer's last gesture before the engine may be parked (and how soon before an onset it wakes). */
const REST_TAIL = 0.8, REST_LEAD = 0.25;
const REST_MIN = 1.5;

/** Merged spans when a singer sounds, not counting the held character posture. Rests shorter than restMin stay rendered. */
function busyIntervals(gestures: Gesture[], compact = false): [number, number][] {
  const lead = compact ? 0.08 : REST_LEAD;
  const tail = compact ? 0.22 : REST_TAIL;
  const minGap = compact ? 0.25 : REST_MIN;
  const spans: [number, number][] = [];
  for (const g of gestures) {
    if (g.label === "character") continue;
    const a = g.t0 - g.rampIn - lead, b = g.t1 + g.rampOut + (g.releaseHold ?? 0) + tail;
    const last = spans[spans.length - 1];
    if (last && a <= last[1] + minGap) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  return spans;
}

export function midiToHz(m: number): number {
  return 440 * 2 ** ((m - 69) / 12);
}

export class SingerCore {
  private readonly h: number;
  readonly stem: Float32Array;
  rendered = 0;
  /** one record per hop; allocated at the first snapshot (its size depends on the body) */
  tele: Float32Array | null = null;
  recordSize = 0;
  telePosted = 0;
  private charTag = CHARACTER_TAG;
  private voice: MoppetVoice;
  /** gestures not yet given to the engine, soonest first */
  private pending: Gesture[];
  private nextPending = 0;
  private readonly firstGestureFrame: number;
  /** intervals when this singer is making sound (gesture onsets to ring-out), for skipping long rests */
  private busy: [number, number][];
  private busyAt = 0;
  private nextBrightness = 0;
  private readonly wantTele: boolean;

  constructor(private readonly x: EngineExports, private readonly cfg: SingerConfig) {
    const h = (this.h = x.moppet_new(cfg.sampleRate));
    this.voice = cfg.voice;
    this.wantTele = cfg.recordTelemetry !== false;
    this.stem = new Float32Array(cfg.frames);
    x.moppet_set_body(h, cfg.voice.body.female, cfg.voice.body.child, cfg.voice.size ?? 1);
    this.patch(ARTIC_KEYS, { ...cfg.voice.artic } as Record<string, number>);
    x.moppet_set_artic(h, 2);
    this.setSource(cfg.voice.source);
    // the pitch and breath the planner's gestures start from; every sung note sets its own f0
    this.patch(SOURCE_KEYS, { f0: cfg.firstF0, voiced: 1 });
    x.moppet_set_source(h);
    this.pending = [characterGesture(cfg.voice, 0, cfg.frames / cfg.sampleRate, CHARACTER_TAG), ...cfg.gestures].sort((a, b) => a.t0 - a.rampIn - (b.t0 - b.rampIn));
    this.busy = busyIntervals(this.pending, !!cfg.compactRests);
    const first = this.pending.find(g => g.label !== "character");
    this.firstGestureFrame = first ? Math.max(0, Math.floor((first.t0-first.rampIn)*cfg.sampleRate)) : cfg.frames;
    // Read the initial pose without sounding a block during a written rest.
    if (this.wantTele) this.record(0);
  }

  private values(): Float64Array {
    return new Float64Array(this.x.memory.buffer, this.x.moppet_values(this.h), 32).fill(NaN);
  }

  private patch(keys: readonly string[], values: Partial<Record<string, number>>): void {
    const v = this.values();
    for (const [k, val] of Object.entries(values)) {
      const i = keys.indexOf(k);
      if (i >= 0 && typeof val === "number") v[i] = val;
    }
  }

  /** Hand over gestures now due inside the schedule window. Times stay absolute on the timeline. */
  private drip(): void {
    const clock = this.timeline;
    const from = this.nextPending;
    while (this.nextPending < this.pending.length && this.pending[this.nextPending].t0 - this.pending[this.nextPending].rampIn < clock + SCHEDULE_AHEAD && this.nextPending - from < MAX_RECORDS) this.nextPending++;
    const n = this.nextPending - from;
    if (n === 0) return;
    // moppet_schedule places times relative to the voice clock
    const part = this.pending.slice(from, this.nextPending).map((raw) => {
      // the character posture is a live gesture of its own (setCharacter)
      const g = raw.label === "character" ? raw : shapeGesture(raw, this.voice, !!this.cfg.nasal, this.cfg.speech);
      return { ...g, t0: g.t0 - clock, t1: g.t1 - clock };
    });
    const written = writeGestures(this.x.memory.buffer, this.x.moppet_records(this.h), part, MAX_RECORDS);
    this.x.moppet_schedule(this.h, written, 0, from === 0 ? 1 : 0);
  }

  /** Breathiness, roughness and friends: take effect at the render head. */
  setSource(s: Partial<MoppetSource>): void {
    this.patch(SOURCE_KEYS, (this.cfg.speech ? s : singingSource(s)) as Record<string, number>);
    this.x.moppet_set_source(this.h);
  }

  /** Swap the held larynx/epilarynx/false-fold posture at the render head (the old one ramps out). */
  setCharacter(artic: MoppetArtic): void {
    const now = this.x.moppet_clock(this.h);
    const old = this.charTag;
    this.charTag = old + 1;
    this.voice = { ...this.voice, artic };
    // relative to the voice clock, which moppet_schedule adds
    const g = characterGesture(this.voice, 0, this.cfg.frames / this.cfg.sampleRate - now, this.charTag);
    const n = writeGestures(this.x.memory.buffer, this.x.moppet_records(this.h), [g], 1);
    this.x.moppet_schedule(this.h, n, 0, 0);
    this.x.moppet_release(this.h, old);
  }

  private get timeline(): number {
    return this.rendered / this.cfg.sampleRate;
  }

  /** In a long rest, between phrases: the airway has decayed, and rendering its silence costs a lot. */
  private resting(): boolean {
    const t = this.timeline;
    while (this.busyAt < this.busy.length && this.busy[this.busyAt][1] < t) this.busyAt++;
    const next = this.busy[this.busyAt];
    return !next || t < next[0];
  }

  /** Render the next chunk (at most one hop) into the stem and record its telemetry. Returns frames rendered. */
  step(): number {
    const { hop, frames } = this.cfg;
    const n = Math.min(hop, frames - this.rendered);
    if (n <= 0) return 0;
    const resting = this.resting();
    // gestures are placed relative to the voice clock, and it stands still while the engine rests,
    // so they are handed over only once it runs again (or the entrance would arrive that much late)
    if (!resting && this.nextPending < this.pending.length) this.drip();
    if (!resting && this.cfg.brightnessEvents) {
      const until = (this.rendered + n) / this.cfg.sampleRate;
      while (
        this.nextBrightness < this.cfg.brightnessEvents.length &&
        this.cfg.brightnessEvents[this.nextBrightness]!.time <= until
      ) {
        this.setSource({ brightness: this.cfg.brightnessEvents[this.nextBrightness]!.value });
        this.nextBrightness++;
      }
    }
    // S-20 Req 3: Eliminate 24-worker beat-0 WASM stall! When a stem starts in an initial rest
    // (`firstGestureFrame >= hop`), reuse the constructor pose snapshot on hop 0 without forcing
    // simultaneous `moppet_render` across silent stems.
    const hop0InitialRest = this.rendered === 0 && this.firstGestureFrame >= hop;
    if ((resting || hop0InitialRest) && (!this.wantTele || this.tele)) {
      // skip the engine: the stem stays exactly silent, and the views hold their last pose, not singing
      this.rendered += n;
      if (this.wantTele) this.restRecord(this.rendered / hop - 1);
      return n;
    }
    const p = this.x.moppet_render(this.h, n);
    // The airway warms up before the first scored gesture. Keep that preroll
    // out of both the audio and the visual envelope, including partial hops.
    const skip = Math.min(n,Math.max(0,this.firstGestureFrame-this.rendered));
    if(skip<n) this.stem.set(new Float32Array(this.x.memory.buffer,p+skip*4,n-skip),this.rendered+skip);
    // Amplitude modulation of the spoken signal only. Absolute sample phase stays
    // continuous across worklet blocks, and the carrier is silent between words.
    const mod = this.cfg.speech && this.voice.speechModulation;
    if (mod) {
      const step = 2 * Math.PI * mod.hz / this.cfg.sampleRate;
      const depth = Math.min(1, Math.max(0, mod.depth));
      const trim = 1 / Math.sqrt(1 + depth * depth * 0.5);
      for (let i = this.rendered + skip; i < this.rendered + n; i++) {
        this.stem[i] *= trim * (1 + depth * Math.sin(step * i));
      }
    }
    this.rendered += n;
    if (this.wantTele) {
      const index = this.rendered / hop - 1;
      this.record(index);
      if (this.rendered <= this.firstGestureFrame && Number.isInteger(index) && this.tele) {
        this.tele[index * this.recordSize + TELE.outRms] = 0;
        this.tele[index * this.recordSize + TELE.voicing] = 0;
      }
    }
    return n;
  }

  private record(index: number): void {
    if (index % 1) return; // the short final chunk carries no telemetry slot of its own
    const x = this.x, p = x.moppet_telemetry(this.h);
    const head = new Float64Array(x.memory.buffer, p, TELE_HEADER);
    const nArtic = head[TELE.nArtic], nPh = head[TELE.nPh], nOr = head[TELE.nOr], nScope = head[TELE.nScope];
    const size = TELE_HEADER + nArtic + 3 * (nPh + nOr) + 2 * nScope;
    if (!this.tele) {
      this.recordSize = size;
      this.tele = new Float32Array(size * Math.ceil(this.cfg.frames / this.cfg.hop));
    }
    if (size !== this.recordSize) throw new Error(`telemetry layout changed: ${size} != ${this.recordSize}`);
    this.tele.set(new Float64Array(x.memory.buffer, p, size), index * size);
  }

  private restRecord(index: number): void {
    if (index % 1 || !this.tele) return;
    const r = this.recordSize, at = index * r;
    if (index > 0) this.tele.copyWithin(at, at - r, at);
    this.tele[at + TELE.outRms] = 0;
    this.tele[at + TELE.voicing] = 0;
  }

  dispose(): void {
    this.x.moppet_free(this.h);
  }
}

export interface CueConfig {
  sampleRate: number;
  frames: number;
  hop: number;
  /** a beatbox stem */
  beat?: { steps: (BeatStep | null)[]; notes?: BeatNote[]; bpm: number; swing: number; startSeconds: number; ready: Record<string, number>; mic?: boolean };
  /** a creature stem: `calls` fire on the timeline */
  creature?: { id: string; calls: { id: string; seconds: number }[] };
  /** Skip WASM telemetry marshalling when unused (default false). */
  recordTelemetry?: boolean;
}

/** A beatbox or creature stem on the shared timeline, rendered like a singer (one hop per step). */
export class CueCore {
  private readonly h: number;
  readonly stem: Float32Array;
  rendered = 0;
  tele: Float32Array | null = null;
  recordSize = 0;
  telePosted = 0;
  private started = false;
  private readonly beatStartFrame: number;
  private nextHit = 0;
  private readonly horizon: number;
  private readonly calls: { index: number; frame: number }[] = [];

  constructor(private readonly x: EngineExports, private readonly cfg: CueConfig) {
    const h = (this.h = cfg.beat ? x.moppet_new(cfg.sampleRate) : x.engine_new(cfg.sampleRate));
    this.horizon = x.moppet_beat_preroll_seconds();
    this.stem = new Float32Array(cfg.frames);
    this.beatStartFrame = cfg.beat ? Math.round((cfg.beat.startSeconds - this.horizon) * cfg.sampleRate) : 0;
    if (cfg.beat) {
      x.moppet_set_close_mic(h, cfg.beat.mic === false ? 0 : 1);
      const v = new Float64Array(x.memory.buffer, x.moppet_values(h), 32).fill(NaN);
      for (const [k, val] of Object.entries(cfg.beat.ready)) {
        const i = ARTIC_KEYS.indexOf(k);
        if (i >= 0) v[i] = val;
      }
      x.moppet_set_artic(h, 2);
    }
    if (cfg.creature) {
      const bytes = utf8(JSON.stringify({ id: cfg.creature.id, params: {} }));
      const p = x.chimera_alloc(bytes.length);
      new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
      const status = x.engine_set_creature(h, p, bytes.length);
      x.chimera_free(p, bytes.length);
      const info = JSON.parse(fromUtf8(new Uint8Array(x.memory.buffer, x.chimera_result_ptr(), x.chimera_result_len()))) as { calls: string[]; error?: string };
      if (status !== 0) throw new Error(info.error ?? "creature");
      for (const c of cfg.creature.calls) {
        const index = info.calls.indexOf(c.id);
        if (index < 0) throw new Error(`no call ${c.id} in ${cfg.creature.id}`);
        this.calls.push({ index, frame: Math.round(c.seconds * cfg.sampleRate) });
      }
    }
  }

  step(): number {
    const { hop, frames, sampleRate, beat } = this.cfg;
    let n = Math.min(hop, frames - this.rendered);
    if (n <= 0) return 0;
    if (beat?.notes) {
      const spb = 60 / beat.bpm;
      const until = (this.rendered+n)/sampleRate + this.horizon;
      while (this.nextHit < beat.notes.length) {
        const event = beat.notes[this.nextHit];
        const hit = beat.startSeconds + event.beat*spb;
        if (hit > until) break;
        const humNote = event.id === "m" ? (event.midi >= HUM_FROM ? event.midi - HUM_DOWN : event.midi) : undefined;
        writeSteps(this.x.memory.buffer,this.x.moppet_records(this.h),[{id:event.id,note:humNote,accent:beatAccent(event.vel)}]);
        this.x.moppet_beat_hit_at(this.h,hit,event.beats*spb);
        this.nextHit++;
      }
    } else if (beat && !this.started && this.rendered < this.beatStartFrame) {
      n = Math.min(n, this.beatStartFrame - this.rendered);
    } else if (beat && !this.started) {
      this.started = true;
      const c = writeSteps(this.x.memory.buffer, this.x.moppet_records(this.h), beat.steps);
      this.x.moppet_set_beat(this.h, 1, c, beat.bpm, beat.swing, 1);
    }
    for (const c of this.calls) if (c.frame >= this.rendered && c.frame < this.rendered + n) this.x.engine_play_call(this.h, c.index, NaN, NaN);
    // a creature's silent airway decays into denormals: skip the engine between calls
    if (this.cfg.creature && !this.calls.some((c) => this.rendered + n >= c.frame - hop && this.rendered < c.frame + 6 * sampleRate)) {
      this.rendered += n;
      return n;
    }
    const p = beat ? this.x.moppet_render(this.h, n) : this.x.engine_render(this.h, n);
    this.stem.set(new Float32Array(this.x.memory.buffer, p, n), this.rendered);
    this.rendered += n;
    if (beat && this.cfg.recordTelemetry) this.record(this.rendered / hop - 1);
    return n;
  }

  private record(index: number): void {
    if (index % 1) return;
    const x = this.x;
    const p = this.cfg.beat ? x.moppet_telemetry(this.h) : x.engine_telemetry(this.h);
    const head = new Float64Array(x.memory.buffer, p, TELE_HEADER);
    const nArtic = head[TELE.nArtic], nPh = head[TELE.nPh], nOr = head[TELE.nOr], nScope = head[TELE.nScope];
    const size = TELE_HEADER + nArtic + 3 * (nPh + nOr) + 2 * nScope;
    if (!this.tele) {
      this.recordSize = size;
      this.tele = new Float32Array(size * Math.ceil(this.cfg.frames / this.cfg.hop));
    }
    if (size !== this.recordSize) return;
    this.tele.set(new Float64Array(x.memory.buffer, p, size), index * size);
  }

  dispose(): void {
    if (this.cfg.beat) this.x.moppet_free(this.h);
    else this.x.engine_free(this.h);
  }
}
