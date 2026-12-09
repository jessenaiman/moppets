/**
 * Spatial CHIMERA Scouting Cue, Camera AudioListener & Studio Foley Adapter (`S-29`).
 *
 * Bridges `?play` 3D map coordinates & zone acoustics into Web Audio + CHIMERA:
 *  - Binds `AudioContext.listener` to the active 3D camera pose
 *  - Routes low-latency CHIMERA `MoppetHandle` `auditionNote` cues (`live.ts`) through
 *    a 3D `PannerNode` + `zoneAcousticsBus` with zero `1.8s` lookahead delay
 *  - Synthesizes subtle spatialized Studio 404 foley (footsteps, gaffer stage snap, slate click)
 *  - Cancels cues & resets live worklet cleanly across warps / Stage Editor handoffs so zero voices stick
 */
import { ensembleStore, loadPiece, play as playEnsemble, stop as stopEnsemble } from "../choir/ensemble.ts";
import { auditionNote, resetLiveWorklet } from "../choir/live.ts";
import { moppetStore, resolveValidLesson } from "../choir/store.ts";
import type { PlaySpatialAudioPort } from "../play/playStudioController.ts";
import {
  computeSpatialPannerTarget,
  resolveActorScoutCueSpec,
  type SpatialListenerTransform,
} from "../play/playZoneAcoustics.ts";
import type { StageAcousticProfile, StageWorldId } from "../stage/stageWorlds.ts";
import { audio, useAudio } from "./audio.ts";
import type { BrowserLiveAudioAdapter } from "./choirAudioAdapters.ts";
import { zoneAcousticsBus } from "./zoneAcousticsBus.ts";

export class PlaySpatialAudioAdapter implements PlaySpatialAudioPort {
  private cueCounter = 0;
  private cueAbort: AbortController | null = null;
  private lastFootstepMs = 0;
  private noiseBuf: AudioBuffer | null = null;
  private noiseCtx: AudioContext | null = null;

  constructor(private readonly liveAdapter: BrowserLiveAudioAdapter) {}

  syncZoneAcoustics(worldId: StageWorldId, overrideProfile?: StageAcousticProfile): void {
    zoneAcousticsBus.setZone(worldId, overrideProfile);
  }

  updateListener(pose: SpatialListenerTransform): void {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== "running") return;
    const listener = ctx.listener;
    const now = ctx.currentTime;
    if (listener.positionX && listener.forwardX && listener.upX) {
      listener.positionX.setTargetAtTime(pose.posX, now, 0.02);
      listener.positionY.setTargetAtTime(pose.posY, now, 0.02);
      listener.positionZ.setTargetAtTime(pose.posZ, now, 0.02);
      listener.forwardX.setTargetAtTime(pose.forwardX, now, 0.02);
      listener.forwardY.setTargetAtTime(pose.forwardY, now, 0.02);
      listener.forwardZ.setTargetAtTime(pose.forwardZ, now, 0.02);
      listener.upX.setTargetAtTime(pose.upX, now, 0.02);
      listener.upY.setTargetAtTime(pose.upY, now, 0.02);
      listener.upZ.setTargetAtTime(pose.upZ, now, 0.02);
    } else {
      listener.setPosition(pose.posX, pose.posY, pose.posZ);
      listener.setOrientation(pose.forwardX, pose.forwardY, pose.forwardZ, pose.upX, pose.upY, pose.upZ);
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseCtx === ctx) return this.noiseBuf;
    const len = Math.max(512, Math.floor(ctx.sampleRate * 0.09));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x51a7404;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = ((seed / 0xffffffff) * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    this.noiseBuf = buf;
    this.noiseCtx = ctx;
    return buf;
  }

  private createOneShotPanner(ctx: AudioContext, x: number, y: number, z: number): PannerNode {
    const dsp = zoneAcousticsBus.getDsp();
    const target = computeSpatialPannerTarget({ x, y, z }, dsp);
    const panner = ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = target.refDistance;
    panner.maxDistance = target.maxDistance;
    panner.rolloffFactor = target.rolloffFactor;
    panner.setPosition(target.x, target.y, target.z);
    zoneAcousticsBus.connectSource(panner);
    return panner;
  }

  triggerScoutCue(params: {
    readonly castId: string;
    readonly voiceId: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }): void {
    const spec = resolveActorScoutCueSpec(params.castId, params.voiceId, this.cueCounter++);
    const store = moppetStore.getState();
    const voice =
      store.voices.find((v) => v.id === params.voiceId) ??
      store.voices[store.selected] ??
      store.voices[0];
    if (!voice) return;

    this.cueAbort?.abort();
    const abort = new AbortController();
    this.cueAbort = abort;

    void (async () => {
      try {
        await useAudio.getState().start();
        if (abort.signal.aborted) return;
        const dsp = zoneAcousticsBus.getDsp();
        const target = computeSpatialPannerTarget(params, dsp);
        this.liveAdapter.setSpatialPosition(
          target.x,
          target.y,
          target.z,
          target.refDistance,
          target.rolloffFactor,
        );
        await auditionNote(voice, spec.midi, spec.syllable, spec.durationMs, abort.signal);
      } catch {
        // Ignore gesture-locked headless environments cleanly
      }
    })();
  }

  triggerFootstep(x: number, y: number, z: number): void {
    const ctx = audio.ctx;
    if (!ctx || ctx.state !== "running") return;
    const nowMs = performance.now();
    if (nowMs - this.lastFootstepMs < 115) return;
    this.lastFootstepMs = nowMs;

    const now = ctx.currentTime;
    const panner = this.createOneShotPanner(ctx, x, y, z);
    const src = ctx.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 340 + (this.cueCounter % 3) * 45;
    filter.Q.value = 1.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter).connect(gain).connect(panner);
    src.start(now);
    src.stop(now + 0.07);
    src.onended = () => {
      try {
        panner.disconnect();
      } catch {
        // ignore
      }
    };
  }

  triggerStageSnap(x: number, y: number, z: number): void {
    void useAudio
      .getState()
      .start()
      .then(() => {
        const ctx = audio.ctx;
        if (!ctx || ctx.state !== "running") return;
        const now = ctx.currentTime;
        const panner = this.createOneShotPanner(ctx, x, y, z);
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain).connect(panner);
        osc.start(now);
        osc.stop(now + 0.13);
        osc.onended = () => {
          try {
            panner.disconnect();
          } catch {
            // ignore
          }
        };
      })
      .catch(() => {});
  }

  triggerSlateClick(x: number, y: number, z: number): void {
    void useAudio
      .getState()
      .start()
      .then(() => {
        const ctx = audio.ctx;
        if (!ctx || ctx.state !== "running") return;
        const now = ctx.currentTime;
        const panner = this.createOneShotPanner(ctx, x, y, z);
        const src = ctx.createBufferSource();
        src.buffer = this.ensureNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1400;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        src.connect(hp).connect(gain).connect(panner);
        src.start(now);
        src.stop(now + 0.05);
        src.onended = () => {
          try {
            panner.disconnect();
          } catch {
            // ignore
          }
        };
      })
      .catch(() => {});
  }

  onSongSelected(songId: string): void {
    const validLesson = resolveValidLesson(songId);
    const cur = moppetStore.getState();
    if (cur.lesson !== validLesson) {
      cur.setLesson(validLesson);
      loadPiece(moppetStore.getState().piece);
    }
  }

  startStageSong(songId: string): void {
    this.cueAbort?.abort();
    const validLesson = resolveValidLesson(songId);
    const cur = moppetStore.getState();
    if (cur.lesson !== validLesson) {
      cur.setLesson(validLesson);
    }
    loadPiece(moppetStore.getState().piece);
    void playEnsemble(() => useAudio.getState().start(), 0).catch((err) => {
      ensembleStore.setState({
        status: "idle",
        message: err instanceof Error ? err.message : "Audio playback failed",
      });
    });
  }

  stopAllScoutingAudio(): void {
    this.cueAbort?.abort();
    this.cueAbort = null;
    const st = ensembleStore.getState().status;
    if (st === "playing" || st === "buffering" || st === "preparing") {
      stopEnsemble();
    }
    resetLiveWorklet();
  }
}
