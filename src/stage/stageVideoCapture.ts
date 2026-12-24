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

export interface DeterministicVideoOptions {
  readonly piece: Piece;
  readonly durationSec: number;
  readonly fps?: number;
  readonly width?: number;
  readonly height?: number;
  readonly onProgress?: (frame: number, total: number) => void;
  readonly onFrameBlob: (frame: number, blob: Blob) => Promise<void>;
}

export interface DeterministicVideoResult {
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

export function hasStageCaptureTarget(): boolean {
  return activeTarget !== null;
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

/**
 * Step the live Three.js stage deterministically frame-by-frame at `fps` (default 24.0 FPS) at locked `1280x720`,
 * emitting pure HUD-free WebGL JPEG frames plus exact world-space blocking and camera curves.
 */
export async function renderDeterministicStageVideo(opts: DeterministicVideoOptions): Promise<DeterministicVideoResult> {
  const target = activeTarget;
  if (!target) throw new Error("Stage renderer is not mounted. Open the Stage view and retry.");
  const fps = opts.fps ?? 24;
  const width = opts.width ?? 1280;
  const height = opts.height ?? 720;
  const dt = 1 / fps;
  const totalFrames = Math.ceil(opts.durationSec * fps);
  const stageBlocking: Record<string, StageBlockingFrame[]> = {};
  const cameraRig: CameraRigFrame[] = [];

  if (target.waitReady) await target.waitReady();
  target.setPaused(true);
  const restoreSize = target.lockSize(width, height);
  try {
    target.resetState();
    let smoothRms = 0;
    for (let f = 0; f < totalFrames; f++) {
      const timeSec = f * dt;
      const { rmsByVoice, singingByVoice } = sampleVocalsAt(opts.piece, timeSec);
      const res = target.renderFrame({
        piece: opts.piece,
        elapsedSec: timeSec,
        timeSec,
        dt,
        rmsByVoice,
        singingByVoice,
        isPlaying: true,
        smoothRms,
      });
      smoothRms += (res.peakRms - smoothRms) * Math.min(1, dt * 10);
      for (const [id, pose] of Object.entries(res.actors)) {
        (stageBlocking[id] ??= []).push({ f, x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, clip: pose.clip });
      }
      cameraRig.push({ f, ...res.camera });
      const blob = await target.captureJpegBlob(0.92);
      await opts.onFrameBlob(f, blob);
      opts.onProgress?.(f + 1, totalFrames);
    }
    return { frames: totalFrames, fps, width, height, stageBlocking, cameraRig };
  } finally {
    restoreSize();
    target.setPaused(false);
  }
}
