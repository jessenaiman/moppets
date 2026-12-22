import { chimeraModule } from "@chimera/wasm/chimera.ts";
import type { FromLive, LiveAudioPort, LiveWorkletHandle, ToLive } from "../../choir/audioPorts.ts";
import type { MoppetVoice } from "../../choir/voices.ts";
import liveUrl from "../../worklet/live.ts?worker&url";
import { audio, useAudio } from "../audio.ts";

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
    } else p.setPosition(x, y, z);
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
    node.port.postMessage({ type: "voice", body: voice.body, size: voice.size ?? 1, vibrato: voice.vibrato, artic: { ...voice.artic }, source: initialSource } satisfies ToLive);
    if (initialMouth) node.port.postMessage({ type: "mouth", values: initialMouth } satisfies ToLive);
    return {
      postMessage: (msg) => node.port.postMessage(msg),
      dispose: () => {
        try { node.port.postMessage({ type: "dispose" } satisfies ToLive); node.port.onmessage = null; node.disconnect(); } catch { /* ignore */ }
      },
    };
  }
}
