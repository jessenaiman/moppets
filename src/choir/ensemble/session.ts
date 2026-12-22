import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import type { FromSinger } from "../audioPorts.ts";
import { chimeraModule } from "../chimera.ts";
import { extraStems, type GainSection } from "../mix.ts";
import type { Piece } from "../music.ts";
import { pieceSeconds } from "../plan.ts";
import { SILENT_POSE, type Pose } from "../pose.ts";
import { hopFor, TELE, type CueConfig, type SingerConfig } from "../singerCore.ts";
import type { VocalTiming } from "../vocalTiming.ts";
import { canonicalCastId } from "../voiceColors.ts";
import { voiceLevel } from "../voiceLevels.ts";
import type { MoppetVoice } from "../voices.ts";
import type { RecordedStemBundle } from "./recordedStems.ts";
import { buildWorkerInit, computeMixPlan, spawnAccompanimentStems, spawnTrackSingers } from "./sessionSetup.ts";
import { LOOKAHEAD, post, rt, set, type Singer } from "./state.ts";
import { buildTelemetrySnapshot, readPose, writeNativeTelemetry } from "./telemetry.ts";

export class EnsembleSession {
  readonly frames: number;
  readonly sampleRate: number;
  readonly hop: number;
  readonly vocalTiming: VocalTiming;
  readonly singers: Singer[] = [];
  readonly gains: number[];
  readonly hasRecordedStems: boolean;
  section: GainSection | undefined;

  constructor(
    readonly piece: Piece,
    readonly voices: MoppetVoice[],
    sampleRate: number,
    paced: boolean,
    readonly connectToMixer = true,
    recordedStems: RecordedStemBundle | null = null,
  ) {
    rt.sessionsMade++;
    this.sampleRate = sampleRate;
    this.frames = Math.ceil(pieceSeconds(piece) * sampleRate);
    this.hop = hopFor(sampleRate);
    this.hasRecordedStems = Boolean(recordedStems && recordedStems.stems.size > 0);
    const hopCount = Math.ceil(this.frames / this.hop);
    this.vocalTiming = { framesPerSecond: sampleRate / this.hop, hops: hopCount, tracks: {} };
    const needWasm =
      piece.tracks.some((t) => t.events.length > 0 && !recordedStems?.stems.has(t.id)) ||
      extraStems(piece).length > 0;
    const module = needWasm ? chimeraModule() : null;
    const ports: MessagePort[] = [];
    const ends: number[] = [];
    const spawn = (index: number, cfg: SingerConfig | null, voice: MoppetVoice | null, pluck?: Float32Array, cue?: CueConfig) =>
      this.spawnWorker(module, paced, ports, ends, index, cfg, voice, pluck, cue);
    spawnTrackSingers(piece, voices, sampleRate, this.frames, this.hop, hopCount, recordedStems, this.vocalTiming, spawn);
    spawnAccompanimentStems(piece, voices, sampleRate, this.frames, this.hop, () => this.singers.length, spawn);
    const mixPlan = computeMixPlan(piece, sampleRate, this.hasRecordedStems, recordedStems);
    this.gains = mixPlan.gains;
    this.section = mixPlan.section;
    this.connectPorts(ports, ends);
  }

  private spawnWorker(
    module: WebAssembly.Module | null,
    paced: boolean,
    ports: MessagePort[],
    ends: number[],
    index: number,
    cfg: SingerConfig | null,
    voice: MoppetVoice | null,
    pluck?: Float32Array,
    cue?: CueConfig,
  ): Singer {
    if (!rt.audioPort) throw new Error("Ensemble audio port not configured");
    const worker = rt.audioPort.spawnSinger(
      (data) => this.onSinger(data),
      (msg) => rt.fail(`Singer ${voice?.name ?? "channel"}: ${msg}`),
    );
    rt.workersAlive++;
    const channel = new MessageChannel();
    ports.push(channel.port1);
    const init = buildWorkerInit(module, channel.port2, index, cfg, cue, pluck, this.sampleRate, paced, LOOKAHEAD);
    worker.postMessage(init, pluck ? [channel.port2, pluck.buffer] : [channel.port2]);
    const singer: Singer = {
      worker, voice, index, rendered: 0, frames: this.frames, rtf: 0,
      tele: null, recordSize: 0, nArtic: 0, nPh: 0, nOr: 0, nScope: 0, edited: false,
    };
    this.singers.push(singer);
    ends.push(this.frames);
    return singer;
  }

  private connectPorts(ports: MessagePort[], ends: number[]): void {
    if (this.connectToMixer) {
      post({ type: "setup", voiceCount: this.piece.tracks.length, ends, gains: this.gains, ports, section: this.section }, ports);
      post({ type: "voiceLevels", values: this.levels() });
    } else {
      for (const p of ports) p.close();
    }
  }

  levels(): number[] {
    return this.piece.tracks.map((t) => {
      if (rt.onScreenCastIds !== null && !rt.onScreenCastIds.has(canonicalCastId(t.id))) return 0;
      return voiceLevel(t.id);
    });
  }

  private onSinger(m: FromSinger): void {
    if (rt.session !== this) return;
    const s = this.singers[m.voiceIndex];
    if (!s) return;
    if (m.type === "progress") {
      s.rendered = m.rendered;
      s.rtf = m.rtf;
      this.onProgress();
    } else if (m.type === "telemetry") {
      this.onTelemetry(s, m);
    } else if (m.type === "error") {
      rt.fail(`${s.voice?.name ?? "Accompaniment"}: ${m.message}`);
    } else if (m.type === "stem") {
      rt.pendingStems?.deliver(m.voiceIndex, m.pcm);
    }
  }

  private onTelemetry(s: Singer, m: Extract<FromSinger, { type: "telemetry" }>): void {
    if (!s.tele) {
      s.recordSize = m.recordSize;
      s.nArtic = m.records[TELE.nArtic];
      s.nPh = m.records[TELE.nPh];
      s.nOr = m.records[TELE.nOr];
      s.nScope = m.records[TELE.nScope];
      s.tele = new Float32Array(m.recordSize * Math.ceil(this.frames / this.hop));
    }
    const dstOffset = m.from * m.recordSize;
    if (dstOffset < 0 || dstOffset + m.records.length > s.tele.length) return;
    s.tele.set(m.records, dstOffset);
    if (s.nativeTele) writeNativeTelemetry(s.nativeTele, m.from, m.recordSize, m.records);
  }

  private onProgress(): void {
    const total = this.singers.length * this.frames;
    const done = this.singers.reduce((a, s) => a + s.rendered, 0);
    const rtf = Math.max(0, ...this.singers.filter((s) => s.voice).map((s) => s.rtf));
    set({ progress: done / total, rtf });
  }

  indexOf(id: string): number {
    return this.singers.findIndex((s) => s.voice?.id === id);
  }

  telemetry(index: number, hop: number, reuseSnapshot?: TelemetryMessage): TelemetryMessage | null {
    return buildTelemetrySnapshot(this, index, hop, reuseSnapshot);
  }

  poseForVoice(id: string, hop: number): Pose {
    let fallback: Pose = SILENT_POSE;
    for (let i = 0; i < this.piece.tracks.length; i++) {
      if (this.singers[i]?.voice?.id !== id) continue;
      const p = this.pose(i, hop);
      if (p.singing || p.mouthPressure > 0.35) return p;
      if (fallback === SILENT_POSE) fallback = p;
    }
    return fallback;
  }

  pose(index: number, hop: number): Pose {
    return readPose(this, index, hop);
  }

  dispose(): void {
    for (const s of this.singers) {
      s.worker.terminate();
      rt.workersAlive--;
    }
  }
}
