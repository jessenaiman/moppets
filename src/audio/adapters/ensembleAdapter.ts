import type { EnsembleAudioPort, FromSinger, MixerIn, MixerOut, SingerWorkerHandle } from "../../choir/audioPorts.ts";
import mixerUrl from "../../worklet/mixer.ts?worker&url";
import { audio } from "../audio.ts";

const MAX_POOLED_WORKERS = 12;
const WARM_POOL_COUNT = 6;
const idleSingerWorkers: Worker[] = [];

const createRawSingerWorker = () =>
  new Worker(new URL("../singer.worker.ts", import.meta.url), { type: "module" });

if (typeof window !== "undefined" && typeof Worker !== "undefined") {
  const warmPool = () => {
    while (idleSingerWorkers.length < WARM_POOL_COUNT) idleSingerWorkers.push(createRawSingerWorker());
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => warmPool(), { timeout: 1200 });
  else setTimeout(warmPool, 250);
}

function decodeToMono(decoded: AudioBuffer): Float32Array {
  const chCount = decoded.numberOfChannels, srcLen = decoded.length;
  const mono = new Float32Array(srcLen);
  if (chCount === 1) { mono.set(decoded.getChannelData(0)); return mono; }
  const inv = 1 / chCount;
  for (let c = 0; c < chCount; c++) {
    const ch = decoded.getChannelData(c);
    for (let i = 0; i < srcLen; i++) mono[i]! += ch[i]! * inv;
  }
  return mono;
}

function resampleMono(mono: Float32Array, fromRate: number, targetRate: number): Float32Array {
  if (fromRate === targetRate || mono.length <= 1) return mono;
  const ratio = fromRate / targetRate;
  const out = new Float32Array(Math.max(1, Math.round(mono.length / ratio)));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio, idx = Math.floor(pos), frac = pos - idx;
    const a = mono[Math.min(idx, mono.length - 1)]!;
    const b = mono[Math.min(idx + 1, mono.length - 1)]!;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export class BrowserEnsembleAudioAdapter implements EnsembleAudioPort {
  private mixerNode: AudioWorkletNode | null = null;
  private mixerLoading: Promise<void> | null = null;
  private onMessageCb: ((msg: MixerOut) => void) | null = null;
  private onInterruptedCb: (() => void) | null = null;

  constructor() {
    audio.onRebuilt(() => {
      if (this.mixerNode) {
        try { this.mixerNode.port.onmessage = null; this.mixerNode.disconnect(); } catch { /* ignore closed context */ }
      }
      this.mixerNode = null;
      this.mixerLoading = null;
      this.onInterruptedCb?.();
    });
  }

  sampleRate(): number { return audio.sampleRate; }
  isRunning(): boolean { return audio.ctx?.state === "running"; }

  audibleContextSeconds(): number | null {
    const ctx = audio.ctx;
    if (!ctx) return null;
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) return stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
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
        const mixer = new AudioWorkletNode(ctx, "choir-mixer", { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1] });
        audio.connect(mixer);
        ctx.addEventListener("statechange", () => { if (audio.ctx === ctx && ctx.state !== "running") this.onInterruptedCb?.(); });
        mixer.port.onmessage = (e: MessageEvent<MixerOut>) => {
          const data = e.data;
          if (data.type === "pos") audio.noteLoad(data.buffering && data.underruns > 0 ? Math.max(1.2, data.load) : data.load);
          this.onMessageCb?.(data);
        };
        this.mixerNode = mixer;
      })
      .finally(() => { this.mixerLoading = null; });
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
    const decoded = await ctx.decodeAudioData((await res.arrayBuffer()).slice(0));
    return resampleMono(decodeToMono(decoded), decoded.sampleRate, targetSampleRate);
  }

  spawnSinger(onMessage: (msg: FromSinger) => void, onError: (message: string) => void): SingerWorkerHandle {
    const worker = idleSingerWorkers.pop() ?? createRawSingerWorker();
    let released = false;
    worker.onmessage = (e: MessageEvent<FromSinger | { type: "reset-ack" }>) => {
      if (released || e.data?.type === "reset-ack") return;
      if (e.data.type === "progress" && e.data.rtf > 0.92) audio.noteLoad(e.data.rtf);
      onMessage(e.data);
    };
    worker.onerror = (e) => { if (!released) onError(e.message); };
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
          if (idleSingerWorkers.length < MAX_POOLED_WORKERS) idleSingerWorkers.push(worker);
          else worker.terminate();
        };
        try { worker.postMessage({ type: "reset" }); return; } catch { worker.onmessage = null; }
        worker.terminate();
      },
    };
  }
}
