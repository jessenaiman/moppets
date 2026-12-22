import type { Gesture } from "@chimera/wasm/types.ts";
import { writeGestures } from "@chimera/wasm/wire.ts";
import { CHARACTER_TAG, characterGesture, shapeGesture, singingSource } from "../character.ts";
import type { MoppetArtic, MoppetSource, MoppetVoice } from "../voices.ts";
import { ARTIC_KEYS, MAX_RECORDS, SCHEDULE_AHEAD, SOURCE_KEYS, TELE, TELE_HEADER, type EngineExports, type SingerConfig } from "./types.ts";

const REST_TAIL = 0.8, REST_LEAD = 0.25, REST_MIN = 1.5;

function busyIntervals(gestures: Gesture[], compact = false): [number, number][] {
  const lead = compact ? 0.08 : REST_LEAD;
  const tail = compact ? 0.22 : REST_TAIL;
  const minGap = compact ? 0.25 : REST_MIN;
  const spans: [number, number][] = [];
  for (const g of gestures) {
    if (g.label === "character") continue;
    const a = g.t0 - g.rampIn - lead;
    const b = g.t1 + g.rampOut + (g.releaseHold ?? 0) + tail;
    const last = spans[spans.length - 1];
    if (last && a <= last[1] + minGap) last[1] = Math.max(last[1], b);
    else spans.push([a, b]);
  }
  return spans;
}

export class SingerCore {
  private readonly h: number;
  readonly stem: Float32Array;
  rendered = 0;
  tele: Float32Array | null = null;
  recordSize = 0;
  telePosted = 0;
  private charTag = CHARACTER_TAG;
  private voice: MoppetVoice;
  private pending: Gesture[];
  private nextPending = 0;
  private readonly firstGestureFrame: number;
  private busy: [number, number][];
  private busyAt = 0;
  private nextBrightness = 0;
  private nextActing = 0;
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
    this.patch(SOURCE_KEYS, { f0: cfg.firstF0, voiced: 1 });
    x.moppet_set_source(h);
    this.pending = [characterGesture(cfg.voice, 0, cfg.frames / cfg.sampleRate, CHARACTER_TAG), ...cfg.gestures]
      .sort((a, b) => a.t0 - a.rampIn - (b.t0 - b.rampIn));
    this.busy = busyIntervals(this.pending, !!cfg.compactRests);
    const first = this.pending.find((g) => g.label !== "character");
    this.firstGestureFrame = first ? Math.max(0, Math.floor((first.t0 - first.rampIn) * cfg.sampleRate)) : cfg.frames;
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

  private drip(): void {
    const clock = this.rendered / this.cfg.sampleRate;
    const from = this.nextPending;
    while (this.nextPending < this.pending.length && this.pending[this.nextPending].t0 - this.pending[this.nextPending].rampIn < clock + SCHEDULE_AHEAD && this.nextPending - from < MAX_RECORDS) {
      this.nextPending++;
    }
    if (this.nextPending === from) return;
    const part = this.pending.slice(from, this.nextPending).map((raw) => {
      const g = raw.label === "character" ? raw : shapeGesture(raw, this.voice, !!this.cfg.nasal, this.cfg.speech);
      return { ...g, t0: g.t0 - clock, t1: g.t1 - clock };
    });
    const written = writeGestures(this.x.memory.buffer, this.x.moppet_records(this.h), part, MAX_RECORDS);
    this.x.moppet_schedule(this.h, written, 0, from === 0 ? 1 : 0);
  }

  setSource(s: Partial<MoppetSource>): void {
    this.patch(SOURCE_KEYS, (this.cfg.speech ? s : singingSource(s)) as Record<string, number>);
    this.x.moppet_set_source(this.h);
  }

  setCharacter(artic: MoppetArtic): void {
    const now = this.x.moppet_clock(this.h);
    const old = this.charTag;
    this.charTag = old + 1;
    this.voice = { ...this.voice, artic };
    const g = characterGesture(this.voice, 0, this.cfg.frames / this.cfg.sampleRate - now, this.charTag);
    const n = writeGestures(this.x.memory.buffer, this.x.moppet_records(this.h), [g], 1);
    this.x.moppet_schedule(this.h, n, 0, 0);
    this.x.moppet_release(this.h, old);
  }

  private resting(): boolean {
    const t = this.rendered / this.cfg.sampleRate;
    while (this.busyAt < this.busy.length && this.busy[this.busyAt][1] < t) this.busyAt++;
    const next = this.busy[this.busyAt];
    return !next || t < next[0];
  }

  private applyBrightnessEvents(n: number): void {
    if (!this.cfg.brightnessEvents) return;
    const until = (this.rendered + n) / this.cfg.sampleRate;
    while (this.nextBrightness < this.cfg.brightnessEvents.length && this.cfg.brightnessEvents[this.nextBrightness]!.time <= until) {
      this.setSource({ brightness: this.cfg.brightnessEvents[this.nextBrightness]!.value });
      this.nextBrightness++;
    }
  }

  private applyActingEvents(n: number): void {
    const events = this.cfg.actingEvents;
    if (!events?.length) return;
    const until = (this.rendered + n) / this.cfg.sampleRate;
    let latest: Partial<MoppetSource> | null = null;
    while (this.nextActing < events.length && events[this.nextActing]!.time <= until) {
      latest = events[this.nextActing]!.source;
      this.nextActing++;
    }
    if (latest) this.setSource(latest);
  }

  private applySpeechModulation(skip: number, n: number): void {
    const mod = this.cfg.speech && this.voice.speechModulation;
    if (!mod) return;
    const step = (2 * Math.PI * mod.hz) / this.cfg.sampleRate;
    const depth = Math.min(1, Math.max(0, mod.depth));
    const trim = 1 / Math.sqrt(1 + depth * depth * 0.5);
    for (let i = this.rendered + skip; i < this.rendered + n; i++) this.stem[i] *= trim * (1 + depth * Math.sin(step * i));
  }

  step(): number {
    const { hop, frames } = this.cfg;
    const n = Math.min(hop, frames - this.rendered);
    if (n <= 0) return 0;
    const resting = this.resting();
    if (!resting && this.nextPending < this.pending.length) this.drip();
    if (!resting) {
      this.applyActingEvents(n);
      this.applyBrightnessEvents(n);
    }
    const hop0InitialRest = this.rendered === 0 && this.firstGestureFrame >= hop;
    if ((resting || hop0InitialRest) && (!this.wantTele || this.tele)) {
      this.rendered += n;
      if (this.wantTele) this.restRecord(this.rendered / hop - 1);
      return n;
    }
    const p = this.x.moppet_render(this.h, n);
    const skip = Math.min(n, Math.max(0, this.firstGestureFrame - this.rendered));
    if (skip < n) this.stem.set(new Float32Array(this.x.memory.buffer, p + skip * 4, n - skip), this.rendered + skip);
    this.applySpeechModulation(skip, n);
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
    if (index % 1) return;
    const x = this.x;
    const p = x.moppet_telemetry(this.h);
    const head = new Float64Array(x.memory.buffer, p, TELE_HEADER);
    const size = TELE_HEADER + head[TELE.nArtic] + 3 * (head[TELE.nPh] + head[TELE.nOr]) + 2 * head[TELE.nScope];
    if (!this.tele) { this.recordSize = size; this.tele = new Float32Array(size * Math.ceil(this.cfg.frames / this.cfg.hop)); }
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
