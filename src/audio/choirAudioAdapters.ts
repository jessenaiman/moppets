/**
 * Outer-circle WebAudio / AudioWorklet / Worker adapters for `EnsembleAudioPort` and `LiveAudioPort` (`S-9`, `S-19`).
 * Owns `?worker&url` worklet URLs, `AudioWorkletNode`, `GainNode`, pooled `singer.worker.ts` reuse,
 * and automatic `48 kHz -> 32 kHz` overload load forwarding.
 */
import { chimeraModule } from "@chimera/wasm/chimera.ts";
import type {
  EnsembleAudioPort,
  FromLive,
  FromSinger,
  LiveAudioPort,
  LiveWorkletHandle,
  MixerIn,
  MixerOut,
  SingerWorkerHandle,
  ToLive,
} from "../choir/audioPorts.ts";
import type { MoppetVoice } from "../choir/voices.ts";
import liveUrl from "../worklet/live.ts?worker&url";
import mixerUrl from "../worklet/mixer.ts?worker&url";
import { audio, useAudio } from "./audio.ts";

const MAX_POOLED_WORKERS = 12;
const WARM_POOL_COUNT = 6;
const idleSingerWorkers: Worker[] = [];

function createRawSingerWorker(): Worker {
  return new Worker(new URL("./singer.worker.ts", import.meta.url), { type: "module" });
}

if (typeof window !== "undefined" && typeof Worker !== "undefined") {
  const warmPool = () => {
    while (idleSingerWorkers.length < WARM_POOL_COUNT) {
      idleSingerWorkers.push(createRawSingerWorker());
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => warmPool(), { timeout: 1200 });
  } else {
    setTimeout(warmPool, 250);
  }
}

export class BrowserEnsembleAudioAdapter implements EnsembleAudioPort {
  private mixerNode: AudioWorkletNode | null = null;
  private mixerLoading: Promise<void> | null = null;
  private onMessageCb: ((msg: MixerOut) => void) | null = null;
  private onInterruptedCb: (() => void) | null = null;

  constructor() {
    audio.onRebuilt(() => {
      if (this.mixerNode) {
        try {
          this.mixerNode.port.onmessage = null;
          this.mixerNode.disconnect();
        } catch {
          // ignore closed context
        }
      }
      this.mixerNode = null;
      this.mixerLoading = null;
      this.onInterruptedCb?.();
    });
  }

  sampleRate(): number {
    return audio.sampleRate;
  }

  isRunning(): boolean {
    return audio.ctx?.state === "running";
  }

  audibleContextSeconds(): number | null {
    const ctx = audio.ctx;
    if (!ctx) return null;
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      return stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
    }
    return ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
  }

  async ensureMixer(onMessage: (msg: MixerOut) => void, onInterrupted: () => void): Promise<void> {
    this.onMessageCb = onMessage;
    this.onInterruptedCb = onInterrupted;
    if (this.mixerNode) return;
    const ctx = audio.ctx;
    if (!ctx) throw new Error("AudioContext not started");
    this.mixerLoading ??= ctx.audioWorklet
      .addModule(mixerUrl)
      .then(() => {
        if (audio.ctx !== ctx) return;
        const mixer = new AudioWorkletNode(ctx, "choir-mixer", {
          numberOfInputs: 0,
          numberOfOutputs: 2,
          outputChannelCount: [2, 1],
        });
        audio.connect(mixer);
        ctx.addEventListener("statechange", () => {
          if (audio.ctx === ctx && ctx.state !== "running") this.onInterruptedCb?.();
        });
        mixer.port.onmessage = (e: MessageEvent<MixerOut>) => {
          const data = e.data;
          if (data.type === "pos") {
            const effectiveLoad = data.buffering && data.underruns > 0 ? Math.max(1.2, data.load) : data.load;
            audio.noteLoad(effectiveLoad);
          }
          this.onMessageCb?.(data);
        };
        this.mixerNode = mixer;
      })
      .finally(() => {
        this.mixerLoading = null;
      });
    await this.mixerLoading;
  }

  postMixer(msg: MixerIn, transfer: Transferable[] = []): void {
    this.mixerNode?.port.postMessage(msg, transfer);
  }

  async decodeAudioUrl(url: string, targetSampleRate: number): Promise<Float32Array> {
    const ctx = audio.ctx;
    if (!ctx) throw new Error("AudioContext not started");
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch skit audio ${url} (${res.status})`);
    const raw = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(raw.slice(0));
    const chCount = decoded.numberOfChannels;
    const srcLen = decoded.length;
    const mono = new Float32Array(srcLen);
    if (chCount === 1) {
      mono.set(decoded.getChannelData(0));
    } else {
      const inv = 1 / chCount;
      for (let c = 0; c < chCount; c++) {
        const ch = decoded.getChannelData(c);
        for (let i = 0; i < srcLen; i++) mono[i]! += ch[i]! * inv;
      }
    }
    if (decoded.sampleRate === targetSampleRate || srcLen <= 1) return mono;
    const ratio = decoded.sampleRate / targetSampleRate;
    const outLen = Math.max(1, Math.round(srcLen / ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const a = mono[Math.min(idx, srcLen - 1)]!;
      const b = mono[Math.min(idx + 1, srcLen - 1)]!;
      out[i] = a + (b - a) * frac;
    }
    return out;
  }

  spawnSinger(
    onMessage: (msg: FromSinger) => void,
    onError: (message: string) => void,
  ): SingerWorkerHandle {
    const worker = idleSingerWorkers.pop() ?? createRawSingerWorker();
    let released = false;
    worker.onmessage = (e: MessageEvent<FromSinger | { type: "reset-ack" }>) => {
      if (released || e.data?.type === "reset-ack") return;
      if (e.data.type === "progress" && e.data.rtf > 0.92) {
        audio.noteLoad(e.data.rtf);
      }
      onMessage(e.data);
    };
    worker.onerror = (e) => {
      if (!released) onError(e.message);
    };
    return {
      postMessage: (msg, transfer) => {
        if (released) return;
        if (transfer) worker.postMessage(msg, transfer);
        else worker.postMessage(msg);
      },
      terminate: () => {
        if (released) return;
        released = true;
        worker.onerror = null;
        worker.onmessage = (ev: MessageEvent<{ type?: string }>) => {
          if (ev.data?.type !== "reset-ack") return;
          worker.onmessage = null;
          if (idleSingerWorkers.length < MAX_POOLED_WORKERS) {
            idleSingerWorkers.push(worker);
          } else {
            worker.terminate();
          }
        };
        try {
          worker.postMessage({ type: "reset" });
          return;
        } catch {
          worker.onmessage = null;
        }
        worker.terminate();
      },
    };
  }
}

export class BrowserLiveAudioAdapter implements LiveAudioPort {
  private volumeNode: GainNode | null = null;
  private pannerNode: PannerNode | null = null;
  private workletModulePromise?: Promise<void>;
  private workletModuleCtx: AudioContext | null = null;

  constructor() {
    audio.onRebuilt(() => {
      this.volumeNode = null;
      this.pannerNode = null;
      this.workletModulePromise = undefined;
      this.workletModuleCtx = null;
    });
  }

  async startAudio(): Promise<void> {
    await useAudio.getState().start();
  }

  async ensureOutput(): Promise<void> {
    await useAudio.getState().start();
    const ctx = audio.ctx!;
    if (!this.volumeNode || this.volumeNode.context !== ctx) {
      this.volumeNode = ctx.createGain();
      this.pannerNode = ctx.createPanner();
      this.pannerNode.panningModel = "HRTF";
      this.pannerNode.distanceModel = "inverse";
      this.pannerNode.refDistance = 2.0;
      this.pannerNode.maxDistance = 28;
      this.pannerNode.rolloffFactor = 1.0;
      this.volumeNode.connect(this.pannerNode);
      audio.connect(this.pannerNode);
    }
    if (this.workletModuleCtx !== ctx) {
      this.workletModuleCtx = ctx;
      this.workletModulePromise = ctx.audioWorklet.addModule(liveUrl).catch((err) => {
        this.workletModulePromise = undefined;
        this.workletModuleCtx = null;
        throw err;
      });
    }
  }

  setGain(gain: number): void {
    if (!this.volumeNode) return;
    this.volumeNode.gain.setTargetAtTime(gain, this.volumeNode.context.currentTime, 0.01);
  }

  setSpatialPosition(x: number, y: number, z: number, refDistance = 2.0, rolloffFactor = 1.0): void {
    const p = this.pannerNode;
    if (!p || !audio.ctx) return;
    const now = audio.ctx.currentTime;
    p.refDistance = refDistance;
    p.rolloffFactor = rolloffFactor;
    if (p.positionX) {
      p.positionX.setTargetAtTime(x, now, 0.02);
      p.positionY.setTargetAtTime(y, now, 0.02);
      p.positionZ.setTargetAtTime(z, now, 0.02);
    } else {
      p.setPosition(x, y, z);
    }
  }

  async openWorklet(
    voice: MoppetVoice,
    initialSource: Record<string, number>,
    initialMouth: Record<string, number> | null,
    onPose: (pose: FromLive) => void,
  ): Promise<LiveWorkletHandle> {
    await this.ensureOutput();
    const ctx = audio.ctx!;
    await this.workletModulePromise;

    const node = new AudioWorkletNode(ctx, "live-moppet", {
      numberOfInputs: 0,
      outputChannelCount: [1],
      processorOptions: { module: chimeraModule() },
    });
    node.port.onmessage = (e: MessageEvent<FromLive>) => {
      if (e.data?.type === "pose") {
        if (typeof e.data.load === "number") audio.noteLoad(e.data.load);
        onPose(e.data);
      }
    };
    node.connect(this.volumeNode!);
    node.port.postMessage({
      type: "voice",
      body: voice.body,
      size: voice.size ?? 1,
      vibrato: voice.vibrato,
      artic: { ...voice.artic },
      source: initialSource,
    } satisfies ToLive);
    if (initialMouth) {
      node.port.postMessage({ type: "mouth", values: initialMouth } satisfies ToLive);
    }

    return {
      postMessage: (msg) => node.port.postMessage(msg),
      dispose: () => {
        try {
          node.port.postMessage({ type: "dispose" } satisfies ToLive);
          node.port.onmessage = null;
          node.disconnect();
        } catch {
          // ignore closed context
        }
      },
    };
  }
}
