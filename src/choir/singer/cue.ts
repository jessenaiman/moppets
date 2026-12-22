import { fromUtf8, utf8, writeSteps } from "@chimera/wasm/wire.ts";
import { beatAccent, HUM_DOWN, HUM_FROM } from "../band.ts";
import { ARTIC_KEYS, TELE, TELE_HEADER, type CueConfig, type EngineExports } from "./types.ts";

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
    if (cfg.creature) this.initCreature(h, cfg.creature);
  }

  private initCreature(h: number, creature: NonNullable<CueConfig["creature"]>): void {
    const x = this.x;
    const bytes = utf8(JSON.stringify({ id: creature.id, params: {} }));
    const p = x.chimera_alloc(bytes.length);
    new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
    const status = x.engine_set_creature(h, p, bytes.length);
    x.chimera_free(p, bytes.length);
    const info = JSON.parse(fromUtf8(new Uint8Array(x.memory.buffer, x.chimera_result_ptr(), x.chimera_result_len()))) as { calls: string[]; error?: string };
    if (status !== 0) throw new Error(info.error ?? "creature");
    for (const c of creature.calls) {
      const index = info.calls.indexOf(c.id);
      if (index < 0) throw new Error(`no call ${c.id} in ${creature.id}`);
      this.calls.push({ index, frame: Math.round(c.seconds * this.cfg.sampleRate) });
    }
  }

  step(): number {
    const { hop, frames, sampleRate, beat } = this.cfg;
    let n = Math.min(hop, frames - this.rendered);
    if (n <= 0) return 0;
    if (beat?.notes) {
      const spb = 60 / beat.bpm;
      const until = (this.rendered + n) / sampleRate + this.horizon;
      while (this.nextHit < beat.notes.length) {
        const event = beat.notes[this.nextHit]!;
        const hit = beat.startSeconds + event.beat * spb;
        if (hit > until) break;
        const humNote = event.id === "m" ? (event.midi >= HUM_FROM ? event.midi - HUM_DOWN : event.midi) : undefined;
        writeSteps(this.x.memory.buffer, this.x.moppet_records(this.h), [{ id: event.id, note: humNote, accent: beatAccent(event.vel) }]);
        this.x.moppet_beat_hit_at(this.h, hit, event.beats * spb);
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
    const size = TELE_HEADER + head[TELE.nArtic] + 3 * (head[TELE.nPh] + head[TELE.nOr]) + 2 * head[TELE.nScope];
    if (!this.tele) { this.recordSize = size; this.tele = new Float32Array(size * Math.ceil(this.cfg.frames / this.cfg.hop)); }
    if (size !== this.recordSize) return;
    this.tele.set(new Float64Array(x.memory.buffer, p, size), index * size);
  }

  dispose(): void {
    if (this.cfg.beat) this.x.moppet_free(this.h);
    else this.x.engine_free(this.h);
  }
}
