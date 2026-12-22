/**
 * The live Moppet AudioWorklet processor: drives CHIMERA's zero-allocation Rust `Singer`,
 * MPE expression router, puppeteer mouth posture, and Beatbox `drum_pad` inside `MoppetHandle`.
 */
import { utf8, writeSteps } from "@chimera/wasm/wire.ts";
import type { FromLive, ToLive } from "../choir/audioPorts.ts";
import { ARTIC_KEYS, SOURCE_KEYS, TELE_HEADER } from "../choir/singerCore.ts";

declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare const sampleRate: number;

type Fn = (...a: number[]) => number;
type X = { memory: WebAssembly.Memory } & Record<string, Fn>;
const POST_EVERY = 6; // quanta between poses (~16 ms)

class LiveMoppet extends AudioWorkletProcessor {
  private readonly x: X;
  private readonly h: number;
  private quanta = 0;
  private load = 0;
  private disposed = false;

  constructor(o: { processorOptions: { module: WebAssembly.Module } }) {
    super();
    this.x = new WebAssembly.Instance(o.processorOptions.module, {}).exports as unknown as X;
    this.h = this.x.moppet_new(sampleRate);
    this.port.onmessage = (e: MessageEvent<ToLive>) => this.on(e.data);
  }

  private patch(keys: readonly string[], values: Record<string, number>): void {
    const v = new Float64Array(this.x.memory.buffer, this.x.moppet_values(this.h), 32).fill(NaN);
    for (const [k, n] of Object.entries(values)) {
      const i = keys.indexOf(k);
      if (i >= 0 && Number.isFinite(n)) v[i] = n;
    }
  }

  private onVoiceOrParam(m: ToLive): boolean {
    const { x, h } = this;
    if (m.type === "dispose") { x.moppet_free(h); this.disposed = true; this.port.onmessage = null; return true; }
    if (m.type === "voice") {
      x.moppet_set_body(h, m.body.female, m.body.child, m.size);
      this.patch(ARTIC_KEYS, m.artic); x.moppet_set_artic(h, 2);
      this.patch(SOURCE_KEYS, { ...m.source, voiced: 1 }); x.moppet_set_source(h);
      x.moppet_live_configure_voice(h, m.vibrato, m.source.pressure ?? 7.2, m.source.brightness ?? 0.25, m.artic.larynx ?? 0, m.artic.epilarynx ?? 0, m.artic.ventricular ?? 0, m.artic.root ?? 0);
      return true;
    }
    if (m.type === "mouth") { this.patch(ARTIC_KEYS, m.values); x.moppet_set_artic(h, 2); return true; }
    if (m.type === "source") { this.patch(SOURCE_KEYS, m.values); x.moppet_set_source(h); return true; }
    if (m.type === "gate") { x.moppet_set_gate(h, m.level); return true; }
    if (m.type === "syllables") {
      const bytes = utf8(JSON.stringify(m.syllables));
      const ptr = x.chimera_alloc(bytes.length);
      new Uint8Array(x.memory.buffer, ptr, bytes.length).set(bytes);
      x.moppet_live_set_syllables(h, ptr, bytes.length);
      x.chimera_free(ptr, bytes.length);
      return true;
    }
    return false;
  }

  private on(m: ToLive): void {
    if (this.onVoiceOrParam(m)) return;
    const { x, h } = this;
    if (m.type === "cursor") x.moppet_live_set_cursor(h, m.index);
    else if (m.type === "liveMode") x.moppet_live_set_mode(h, m.mode === "puppet" ? 1 : 0);
    else if (m.type === "mpe") x.moppet_live_set_mpe(h, m.on ? 1 : 0);
    else if (m.type === "noteOn") x.moppet_live_note_on(h, m.midi, m.velocity, m.channel);
    else if (m.type === "noteOff") x.moppet_live_note_off(h, m.midi);
    else if (m.type === "stopAll") x.moppet_live_stop_all(h);
    else if (m.type === "bend") x.moppet_live_bend(h, m.channel, m.value);
    else if (m.type === "pressure") x.moppet_live_pressure(h, m.channel, m.value);
    else if (m.type === "keyPressure") x.moppet_live_key_pressure(h, m.midi, m.value);
    else if (m.type === "slide") x.moppet_live_slide(h, m.channel, m.value);
    else if (m.type === "release") x.moppet_release(h, m.tag);
    else if (m.type === "beatHit") { writeSteps(x.memory.buffer, x.moppet_records(h), [{ id: m.id, note: m.note, accent: m.accent }]); x.moppet_beat_hit(h, m.length, m.tag ?? NaN); }
    else if (m.type === "closeMic") x.moppet_set_close_mic(h, m.on ? 1 : 0);
  }

  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    if (this.disposed) return false;
    const out = outputs[0]?.[0];
    if (!out) return true;
    const t0 = Date.now();
    const p = this.x.moppet_render(this.h, out.length);
    out.set(new Float32Array(this.x.memory.buffer, p, out.length));
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    const dt = Date.now() - t0;
    this.load += 0.05 * (dt / ((out.length / sampleRate) * 1000) - this.load);
    if (++this.quanta % POST_EVERY === 0) {
      const ptr = this.x.moppet_telemetry(this.h);
      const head = new Float64Array(this.x.memory.buffer, ptr, TELE_HEADER);
      const nArtic = Math.round(head[11] || 0);
      const nPh = Math.round(head[12] || 0);
      const nOr = Math.round(head[13] || 0);
      const need = TELE_HEADER + Math.max(12, nArtic) + 2 * (nPh + nOr);
      const t = new Float64Array(this.x.memory.buffer, ptr, need);
      const a = TELE_HEADER;
      let mouthPressure = 0;
      if (nArtic > 0 && nOr >= 3) {
        const pIdx = a + nArtic + 2 * (nPh + nOr) - 3;
        if (pIdx < t.length) mouthPressure = (t[pIdx] || 0) / 980.665;
      }
      this.port.postMessage({
        type: "pose",
        rms: t[6],
        voicing: t[4],
        f0: t[3],
        pLung: t[5],
        jaw: t[a],
        lipAp: t[a + 7],
        lipProt: t[a + 8],
        lipWidth: t[a + 9],
        labiodental: t[a + 10],
        mouthPressure,
        cursor: this.x.moppet_live_cursor(this.h),
        sounding: this.x.moppet_live_sounding_note(this.h),
        load: this.load,
      } satisfies FromLive);
    }
    return true;
  }
}

registerProcessor("live-moppet", LiveMoppet);
