import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from "mediabunny";
import type { Piece } from "../choir/musicTypes.ts";
import { getLiveVocalTiming, vocalLevelAt, vocalPhraseActiveAt } from "../choir/vocalTiming.ts";
import type { StageBlockingFrame } from "./stageCueCurves.ts";

export interface CameraRigFrame {
  readonly f: number;
  readonly preset: string;
  readonly pos: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly fov: number;
}

export interface StageCaptureFrameResult {
  readonly peakRms: number;
  readonly actors: Record<string, { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly clip: string }>;
  readonly camera: { readonly preset: string; readonly pos: readonly [number, number, number]; readonly lookAt: readonly [number, number, number]; readonly fov: number };
}

export interface StageCaptureTarget {
  readonly canvas: HTMLCanvasElement;
  readonly getPiece?: () => Piece;
  readonly renderFrame: (params: {
    readonly piece: Piece;
    readonly elapsedSec: number;
    readonly timeSec: number;
    readonly dt: number;
    readonly rmsByVoice: Readonly<Record<string, number>>;
    readonly singingByVoice: Readonly<Record<string, boolean>>;
    readonly isPlaying: boolean;
    readonly smoothRms: number;
  }) => StageCaptureFrameResult;
  readonly setPaused: (paused: boolean) => void;
  readonly waitReady?: () => Promise<void>;
  readonly resetState: () => void;
  readonly lockSize: (width: number, height: number) => () => void;
  readonly captureFrameBlob: (mimeType?: "image/png" | "image/jpeg", quality?: number) => Promise<Blob>;
  readonly captureJpegBlob: (quality?: number) => Promise<Blob>;
}

interface StereoAudioMix {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
}

export interface DeterministicVideoOptions {
  readonly piece: Piece;
  readonly durationSec: number;
  readonly fps?: number;
  readonly width?: number;
  readonly height?: number;
  readonly audio?: StereoAudioMix;
  readonly onProgress?: (frame: number, total: number) => void;
}

export interface DeterministicVideoResult {
  readonly mp4Bytes: Uint8Array;
  readonly videoCodec: string;
  readonly audioCodec: string | null;
  readonly frames: number;
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly stageBlocking: Record<string, StageBlockingFrame[]>;
  readonly cameraRig: CameraRigFrame[];
}

let activeTarget: StageCaptureTarget | null = null;

export function registerStageCaptureTarget(target: StageCaptureTarget): () => void {
  activeTarget = target;
  if (import.meta.env.DEV && typeof window !== "undefined") {
    (window as unknown as { __moppetStageCapture?: StageCaptureTarget }).__moppetStageCapture = target;
  }
  return () => {
    if (activeTarget === target) activeTarget = null;
    if (import.meta.env.DEV && typeof window !== "undefined") {
      const w = window as unknown as { __moppetStageCapture?: StageCaptureTarget };
      if (w.__moppetStageCapture === target) delete w.__moppetStageCapture;
    }
  };
}

function currentTarget(): StageCaptureTarget | null {
  if (activeTarget) return activeTarget;
  if (typeof window !== "undefined") {
    return (window as unknown as { __moppetStageCapture?: StageCaptureTarget }).__moppetStageCapture ?? null;
  }
  return null;
}

export function hasStageCaptureTarget(): boolean {
  return currentTarget() !== null;
}

function sampleVocalsAt(piece: Piece, timeSec: number): { rmsByVoice: Record<string, number>; singingByVoice: Record<string, boolean> } {
  const timing = getLiveVocalTiming();
  const rmsByVoice: Record<string, number> = {};
  const singingByVoice: Record<string, boolean> = {};
  for (const t of piece.tracks) {
    rmsByVoice[t.id] = vocalLevelAt(timing, t.id, timeSec) ?? 0;
    singingByVoice[t.id] = Boolean(vocalPhraseActiveAt(timing, t.id, timeSec, 0.2));
  }
  return { rmsByVoice, singingByVoice };
}

function toWebAudioBuffer(mix: StereoAudioMix): AudioBuffer {
  const buf = new AudioBuffer({ length: mix.left.length, numberOfChannels: 2, sampleRate: mix.sampleRate });
  buf.copyToChannel(new Float32Array(mix.left), 0);
  buf.copyToChannel(new Float32Array(mix.right), 1);
  return buf;
}

async function createMediabunnySession(canvas: HTMLCanvasElement, width: number, height: number, fps: number, audio?: StereoAudioMix) {
  const format = new Mp4OutputFormat({ fastStart: "in-memory" });
  const bufTarget = new BufferTarget();
  const output = new Output({ format, target: bufTarget });
  const videoCodec = await getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), { width, height, frameRate: fps, quality: QUALITY_HIGH });
  if (!videoCodec) throw new Error("WebCodecs cannot encode any MP4-compatible video codec in this browser.");
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(videoSource, { frameRate: fps });

  let audioCodec: string | null = null;
  let audioSource: AudioBufferSource | null = null;
  if (audio) {
    const picked = await getFirstEncodableAudioCodec(format.getSupportedAudioCodecs(), {
      numberOfChannels: 2,
      sampleRate: audio.sampleRate,
      quality: QUALITY_HIGH,
    });
    if (picked) {
      audioCodec = picked;
      audioSource = new AudioBufferSource({ codec: picked, quality: QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
  }
  return { output, bufTarget, videoSource, audioSource, videoCodec, audioCodec };
}

/**
 * Step the live Three.js stage deterministically frame-by-frame at `fps` (default 24.0 FPS) at locked `1280x720`,
 * encoding the single-pass WebGL canvas (including `@pmndrs/uikit` speech balloons) + 48 kHz stereo audio directly
 * into a `+faststart` MP4 via `mediabunny` WebCodecs.
 */
export async function renderDeterministicStageVideo(opts: DeterministicVideoOptions): Promise<DeterministicVideoResult> {
  const target = currentTarget();
  if (!target) throw new Error("Stage renderer is not mounted. Open the Stage view and retry.");
  const fps = opts.fps ?? 24, width = opts.width ?? 1280, height = opts.height ?? 720, dt = 1 / fps;
  const totalFrames = Math.ceil(opts.durationSec * fps);
  const stageBlocking: Record<string, StageBlockingFrame[]> = {};
  const cameraRig: CameraRigFrame[] = [];

  if (target.waitReady) await target.waitReady();
  target.setPaused(true);
  const restoreSize = target.lockSize(width, height);
  const { output, bufTarget, videoSource, audioSource, videoCodec, audioCodec } = await createMediabunnySession(
    target.canvas, width, height, fps, opts.audio,
  );
  try {
    await output.start();
    if (audioSource && opts.audio) {
      await audioSource.add(toWebAudioBuffer(opts.audio));
      audioSource.close();
    }
    target.resetState();
    let smoothRms = 0;
    for (let f = 0; f < totalFrames; f++) {
      const timeSec = f * dt;
      const { rmsByVoice, singingByVoice } = sampleVocalsAt(opts.piece, timeSec);
      const res = target.renderFrame({
        piece: opts.piece, elapsedSec: timeSec, timeSec, dt,
        rmsByVoice, singingByVoice, isPlaying: true, smoothRms,
      });
      smoothRms += (res.peakRms - smoothRms) * Math.min(1, dt * 10);
      for (const [id, pose] of Object.entries(res.actors)) {
        (stageBlocking[id] ??= []).push({ f, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, clip: pose.clip });
      }
      cameraRig.push({ f, ...res.camera });
      await videoSource.add(timeSec, dt);
      opts.onProgress?.(f + 1, totalFrames);
    }
    videoSource.close();
    await output.finalize();
    if (!bufTarget.buffer) throw new Error("mediabunny BufferTarget produced empty MP4 buffer.");
    return { mp4Bytes: new Uint8Array(bufTarget.buffer), videoCodec, audioCodec, frames: totalFrames, fps, width, height, stageBlocking, cameraRig };
  } catch (err) {
    await output.cancel().catch(() => undefined);
    throw err;
  } finally {
    restoreSize();
    target.setPaused(false);
  }
}
