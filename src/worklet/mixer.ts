/**
 * The choir's mixer: one AudioWorklet node on the app's single AudioContext. Stems arrive from
 * the singer Workers tagged with their absolute frame on the shared timeline, so every voice is
 * sample-aligned by construction. If any stem has not arrived the timeline waits (silence, counted
 * as an underrun) instead of letting voices drift apart.
 * Output 0: the mix. Output 1: the inspected Moppet alone, for the analysers.
 */
import { BUS_GAIN, type GainSection } from "../choir/mix.ts";
import { VocalBus, vocalPans } from "../choir/vocalBus.ts";
import type { MixerIn, MixerOut } from "./mixerProtocol.ts";

declare const sampleRate: number;
declare const currentFrame: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

interface Chunk {
  frame: number;
  pcm: Float32Array;
}

const POST_EVERY = 8; // quanta between position messages to the main thread (~21 ms)
const TELL_EVERY = 32; // quanta between playhead notices to each singer (~85 ms): each one costs audio-thread time

class MixerProcessor extends AudioWorkletProcessor {
  private generation = 0;
  /** chunks tagged with a generation whose "play" has not arrived yet (ports are unordered across threads) */
  private early: { voice: number; generation: number; chunk: Chunk }[] = [];
  private queues: Chunk[][] = [];
  private ends: number[] = [];
  private gains: number[] = [];
  private section: GainSection | undefined;
  private ports: MessagePort[] = [];
  private playing = false;
  private frame = 0;
  private solo = 0;
  private voiceLevels: number[] = [];
  private previousVoiceLevels: number[] = [];
  private soloMix = -1;
  private underruns = 0;
  private underrunFrames = 0;
  private buffering = false;
  /** which stem last made the timeline wait */
  private missing = -1;
  private quanta = 0;
  private load = 0;
  private bus = new VocalBus(sampleRate);
  private pans = vocalPans(0);
  private backing = new Float32Array(128);
  private soloBuf = new Float32Array(128);

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<MixerIn>) => this.handle(e.data);
  }

  private setup(m: Extract<MixerIn, { type: "setup" }>): void {
    this.queues = m.ends.map(() => []);
    this.ends = m.ends;
    this.voiceLevels = [];
    this.previousVoiceLevels = [];
    this.gains = m.gains;
    this.section = m.section;
    for (const p of this.ports) p.close();
    this.ports = m.ports;
    m.ports.forEach((p) => { p.onmessage = (ev: MessageEvent<MixerIn>) => this.handle(ev.data); });
    this.pans = vocalPans(m.voiceCount);
    this.early.length = 0;
    this.playing = false;
    this.frame = 0;
    this.soloMix = -1;
    this.underruns = this.underrunFrames = 0;
  }

  private handle(m: MixerIn): void {
    if (m.type === "setup") return this.setup(m);
    if (m.type === "chunk") {
      if (m.voice >= this.queues.length || m.generation < this.generation) return;
      if (m.generation > this.generation) this.early.push({ voice: m.voice, generation: m.generation, chunk: { frame: m.frame, pcm: m.pcm } });
      else this.queues[m.voice].push({ frame: m.frame, pcm: m.pcm });
    } else if (m.type === "play") {
      this.bus = new VocalBus(sampleRate);
      this.generation = m.generation;
      this.frame = m.frame;
      this.queues.forEach((q) => (q.length = 0));
      for (const e of this.early) if (e.generation === m.generation) this.queues[e.voice].push(e.chunk);
      this.early.length = 0;
      this.playing = true;
      this.buffering = true;
      this.tellPlayhead();
    } else if (m.type === "pause") { this.playing = false; this.post(); }
    else if (m.type === "clear") { this.playing = false; this.generation = m.generation; this.early.length = 0; this.queues.forEach((q) => (q.length = 0)); }
    else if (m.type === "gains") this.gains = m.gains;
    else if (m.type === "voiceLevels") { this.voiceLevels = m.values; if (!this.playing) this.previousVoiceLevels = m.values.slice(); }
    else if (m.type === "solo") this.solo = m.voice;
    else if (m.type === "soloMix") this.soloMix = m.voice;
  }

  private tellPlayhead(): void {
    for (const p of this.ports) p.postMessage({ playhead: this.frame });
  }

  private post(contextFrame = currentFrame): void {
    const m: MixerOut = { type: "pos", generation: this.generation, frame: this.frame, contextFrame, playing: this.playing, underruns: this.underruns, underrunFrames: this.underrunFrames, load: this.load, limited: this.bus.limited, peak: this.bus.peak, buffering: this.buffering, missing: this.missing };
    this.port.postMessage(m);
  }

  /** Start and recover with a reserve across all stems. Workers render 300 ms ahead. */
  private ready(quantum: number): boolean {
    const from = this.frame;
    const to = from + (this.buffering ? Math.max(quantum, Math.ceil(sampleRate * 0.18)) : quantum);
    for (let v = 0; v < this.queues.length; v++) {
      if (from >= this.ends[v]) continue;
      const q = this.queues[v];
      while (q.length && q[0].frame + q[0].pcm.length <= from) q.shift();
      let at = from;
      for (const c of q) {
        if (c.frame > at) break;
        at = c.frame + c.pcm.length;
        if (at >= to || at >= this.ends[v]) break;
      }
      if (at < to && at < this.ends[v]) {
        this.missing = v;
        return false;
      }
    }
    return true;
  }

  private mixVoice(v: number, n: number, left: Float32Array, right: Float32Array, solo: Float32Array, soloActive: boolean): void {
    const g = soloActive
      ? (v === this.soloMix ? 1 : 0) * BUS_GAIN
      : (this.section && this.frame >= this.section.frame ? this.section.gains[v] : this.gains[v]) * BUS_GAIN;
    const pan = this.pans[v];
    const level = this.voiceLevels[v] ?? 1;
    const previousLevel = this.previousVoiceLevels[v] ?? 1;
    const step = (level - previousLevel) / n;
    this.previousVoiceLevels[v] = level;
    const isSolo = v === this.solo;
    const q = this.queues[v];
    let i = 0, f = this.frame;
    for (let c = 0; c < q.length && i < n; c++) {
      const { frame, pcm } = q[c];
      const off = f - frame;
      if (off >= pcm.length) continue;
      const take = Math.min(n - i, pcm.length - off);
      for (let k = 0; k < take; k++) {
        const s = pcm[off + k];
        if (!Number.isFinite(s)) continue;
        const idx = i + k;
        const gain = !soloActive && this.section && this.frame < this.section.frame && this.frame + idx >= this.section.frame ? this.section.gains[v] * BUS_GAIN : g;
        const value = s * gain * (previousLevel + step * (idx + 1));
        if (pan) { left[idx] += value * pan.left; right[idx] += value * pan.right; }
        else this.backing[idx] += value;
        if (isSolo) solo[idx] = s;
      }
      i += take; f += take;
    }
    while (q.length && q[0].frame + q[0].pcm.length <= this.frame + n) q.shift();
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0], soloOut = outputs[1];
    if (!out || !out[0] || !this.playing) { for (const o of outputs) for (const ch of o) ch.fill(0); return true; }
    const n = out[0].length;
    if (!this.ready(n)) {
      if (!this.buffering) { this.underruns++; this.buffering = true; }
      this.underrunFrames += n;
      for (const o of outputs) for (const ch of o) ch.fill(0);
      if (++this.quanta % POST_EVERY === 0) this.post(currentFrame + n);
      if (this.quanta % TELL_EVERY === 0) this.tellPlayhead();
      return true;
    }
    this.buffering = false;
    const t0 = Date.now(), [left, right] = out, solo = this.soloBuf;
    left.fill(0); right.fill(0); this.backing.fill(0); solo.fill(0);
    const soloActive = this.soloMix >= 0 && this.soloMix < this.queues.length;
    for (let v = 0; v < this.queues.length; v++) if (this.frame < this.ends[v]) this.mixVoice(v, n, left, right, solo, soloActive);
    this.bus.process(left, right, this.backing, n);
    if (soloOut) for (const ch of soloOut) ch.set(solo);
    this.frame += n;
    this.load += 0.05 * ((Date.now() - t0) / ((n / sampleRate) * 1000) - this.load);
    if (++this.quanta % POST_EVERY === 0) this.post(currentFrame + n);
    if (this.quanta % TELL_EVERY === 0) this.tellPlayhead();
    if (this.frame >= (this.ends.length ? Math.max(...this.ends) : 0)) {
      this.playing = false;
      this.port.postMessage({ type: "ended", generation: this.generation, frame: this.frame, underruns: this.underruns, underrunFrames: this.underrunFrames } satisfies MixerOut);
    }
    return true;
  }
}

registerProcessor("choir-mixer", MixerProcessor);
