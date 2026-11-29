/**
 * Deterministic 0-drift offline video renderer for Studio 404 stage videos.
 *
 * Unlike real-time MediaRecorder + Web Audio playback (which mixes AudioContext
 * outputLatency drift, AudioWorklet lookahead buffering, and variable captureStream FPS),
 * this renderer:
 *   1. Renders the exact offline 48 kHz stereo PCM audio mix via `exportWav()`.
 *   2. Prepends exact digital silence matching intro card frames and pads trailing frames
 *      so audio sample `k` corresponds identically to video frame `k / sampleRate * fps`.
 *   3. Pauses `requestAnimationFrame` and steps WebGL + Canvas 2D overlays deterministically
 *      one exact 1/30s frame at a time while `externalDriver` locks `pose()` and subtitles.
 *   4. Streams lossless/near-lossless JPEG frames + padded WAV into Vite `/__export/video-*`
 *      where `/usr/bin/ffmpeg` produces a crisp constant-frame-rate 1080p H.264/AAC `.mp4`.
 */
import {
  exportWav,
  setExternalStageClock,
  stop as stopEnsemble,
} from "../choir/ensemble.ts";
import { paintStageOverlay, stageOverlayRegistry } from "./stageOverlayPainter.ts";
import { recordingStageClip, stageCanvasRegistry, type StageClip } from "./recordClip.ts";

export const OFFLINE_VIDEO_FPS = 30;
export const OFFLINE_VIDEO_WIDTH = 1920;
export const OFFLINE_VIDEO_HEIGHT = 1080;
export const OFFLINE_INTRO_CARD_SEC = 2.4;
export const OFFLINE_OUTRO_CARD_SEC = 2.8;

export interface OfflineStageStepper {
  begin(size: { width: number; height: number }): void;
  stepFrame(timeSec: number, dtSec: number): void;
  end(): void;
}

export const stageOfflineSteppingRegistry: { current: OfflineStageStepper | null } = {
  current: null,
};

export interface OfflineTitleCardMeta {
  eyebrow: string;
  title: string;
  subtitle: string;
  credits?: string;
}

export const stageTitleMetaRegistry: { current: OfflineTitleCardMeta | null } = {
  current: null,
};

const OFFLINE_CLIP_SENTINEL = { __offlineExport: true } as unknown as StageClip;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) ** 3;
}

/** Encode stereo float PCM with exact silent lead-in and tail padding to match frame count. */
export function encodeSilentPaddedWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  leadPadSec: number,
  targetTotalSec: number,
): Uint8Array {
  const leadSamples = Math.max(0, Math.round(leadPadSec * sampleRate));
  const minSamples = leadSamples + left.length;
  const totalSamples = Math.max(minSamples, Math.round(targetTotalSec * sampleRate));
  const dataBytes = totalSamples * 4;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let pos = 44 + leadSamples * 4;
  for (let i = 0; i < left.length; i++) {
    const l = clamp(left[i] ?? 0, -1, 1);
    const r = clamp(right[i] ?? 0, -1, 1);
    view.setInt16(pos, Math.round(l * 32767), true);
    view.setInt16(pos + 2, Math.round(r * 32767), true);
    pos += 4;
  }

  return new Uint8Array(buf);
}

/** Cinema 1080p intro/outro card matching Studio 404 warm tungsten palette. */
export function paintOfflineTitleCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  meta: OfflineTitleCardMeta,
  kind: "intro" | "outro",
  elapsed: number,
  alpha: number,
): void {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  const bg = ctx.createRadialGradient(W * 0.5, H * 0.44, H * 0.05, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, "#1d1814");
  bg.addColorStop(0.55, "#110f0d");
  bg.addColorStop(1, "#070605");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle brass frame rule
  const pad = Math.round(H * 0.06);
  ctx.strokeStyle = "rgba(216, 178, 108, 0.24)";
  ctx.lineWidth = Math.max(1.5, W / 960);
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  const reveal = easeOutCubic(elapsed / 0.55);
  const riseY = (1 - reveal) * Math.round(H * 0.024);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const eyebrow =
    kind === "intro"
      ? `${meta.eyebrow} · STUDIO 404`
      : "STUDIO 404 · CHIMERA VOCAL CHOIR";
  ctx.font = `700 ${Math.round(H * 0.023)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = "#d8b26c";
  ctx.fillText(eyebrow.toUpperCase(), W * 0.5, H * 0.36 + riseY);

  const mainTitle = kind === "intro" ? meta.title : meta.title;
  ctx.font = `700 ${Math.round(H * 0.072)}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = "#f7efe1";
  ctx.fillText(mainTitle, W * 0.5, H * 0.48 + riseY);

  const sub =
    kind === "intro"
      ? meta.subtitle
      : meta.credits || "Rendered offline · Zero-drift 48 kHz CHIMERA + 30 fps WebGL";
  ctx.font = `500 ${Math.round(H * 0.025)}px "Instrument Sans", system-ui, sans-serif`;
  ctx.fillStyle = "rgba(247, 239, 225, 0.76)";
  ctx.fillText(sub, W * 0.5, H * 0.585 + riseY);

  ctx.restore();
}

export interface DeterministicVideoExportOptions {
  fileBase: string;
  width?: number;
  height?: number;
  fps?: number;
  introSec?: number;
  outroSec?: number;
  titleCards?: boolean;
  titleMeta?: OfflineTitleCardMeta;
  onProgress?: (info: {
    phase: "audio" | "frames" | "muxing" | "done";
    frame?: number;
    totalFrames?: number;
    message: string;
  }) => void;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas toBlob returned null"))),
      "image/jpeg",
      quality,
    );
  });
}

/**
 * Render an exact 0-drift 1080p H.264/AAC MP4 directly to `out/export/<fileBase>.mp4`
 * via the local Vite export bridge (`tools/song-bridge.ts`).
 */
export async function exportDeterministicStageVideo(
  opts: DeterministicVideoExportOptions,
): Promise<{ path: string; durationSec: number; frames: number; fps: number }> {
  const stepper = stageOfflineSteppingRegistry.current;
  const webglCanvas = stageCanvasRegistry.current;
  if (!stepper || !webglCanvas) {
    throw new Error("Stage renderer is not mounted yet — open the 3D stage view first.");
  }

  const width = opts.width ?? OFFLINE_VIDEO_WIDTH;
  const height = opts.height ?? OFFLINE_VIDEO_HEIGHT;
  const fps = opts.fps ?? OFFLINE_VIDEO_FPS;
  const useCards = opts.titleCards ?? true;
  const introSec = useCards ? (opts.introSec ?? OFFLINE_INTRO_CARD_SEC) : 0;
  const outroSec = useCards ? (opts.outroSec ?? OFFLINE_OUTRO_CARD_SEC) : 0;
  const meta: OfflineTitleCardMeta =
    opts.titleMeta ??
    stageTitleMetaRegistry.current ?? {
      eyebrow: "MOPPET CHOIR",
      title: opts.fileBase,
      subtitle: "Studio 404 Vocal Ensemble",
    };

  const safeBase = opts.fileBase.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "stage-export";
  const wavFile = `${safeBase}.wav`;
  const mp4File = `${safeBase}.mp4`;

  stopEnsemble();
  opts.onProgress?.({ phase: "audio", message: "Rendering 48 kHz offline CHIMERA audio..." });

  const wavResult = await exportWav();
  const introFrames = Math.round(introSec * fps);
  const songFrames = Math.ceil(wavResult.durationSec * fps);
  const outroFrames = Math.round(outroSec * fps);
  const totalFrames = introFrames + songFrames + outroFrames;
  const totalDurationSec = totalFrames / fps;

  const paddedWav = encodeSilentPaddedWav(
    wavResult.left,
    wavResult.right,
    wavResult.sampleRate,
    introFrames / fps,
    totalDurationSec,
  );

  // Upload WAV + start streaming FFmpeg encoder on the Vite bridge
  const wavCopy = new Uint8Array(paddedWav.byteLength);
  wavCopy.set(paddedWav);
  const wavRes = await fetch(`/__export/save-wav?file=${encodeURIComponent(wavFile)}`, {
    method: "POST",
    body: new Blob([wavCopy.buffer], { type: "audio/wav" }),
  });
  if (!wavRes.ok) {
    throw new Error(`Failed saving export WAV (${wavRes.status}): ${await wavRes.text()}`);
  }

  const startRes = await fetch(
    `/__export/video-start?file=${encodeURIComponent(mp4File)}&wav=${encodeURIComponent(wavFile)}&fps=${fps}`,
    { method: "POST" },
  );
  if (!startRes.ok) {
    throw new Error(`Failed starting FFmpeg muxer (${startRes.status}): ${await startRes.text()}`);
  }
  const { sessionId } = (await startRes.json()) as { sessionId: string };

  const compCanvas = document.createElement("canvas");
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext("2d");
  if (!ctx) throw new Error("Could not create 2D composite canvas");

  let songTimeSec = 0;
  recordingStageClip.owner = OFFLINE_CLIP_SENTINEL;
  setExternalStageClock({
    getTime: () => songTimeSec,
    getDuration: () => wavResult.durationSec,
    getStatus: () => "playing",
    play() {},
    pause() {},
    stop() {},
    seek(s: number) {
      songTimeSec = clamp(s, 0, wavResult.durationSec);
    },
  });
  stepper.begin({ width, height });

  try {
    const dt = 1 / fps;
    // Warm one frame at t=0 before loop so camera/lights/world settle at initial rest.
    songTimeSec = 0;
    stepper.stepFrame(0, dt);

    for (let f = 0; f < totalFrames; f++) {
      if (f < introFrames) {
        const elapsed = f / fps;
        ctx.fillStyle = "#070605";
        ctx.fillRect(0, 0, width, height);
        if (elapsed >= introSec - 0.35) {
          songTimeSec = 0;
          stepper.stepFrame(0, dt);
          ctx.drawImage(webglCanvas, 0, 0, width, height);
          const cardAlpha = clamp((introSec - elapsed) / 0.35, 0, 1);
          paintOfflineTitleCard(ctx, width, height, meta, "intro", elapsed, cardAlpha);
        } else {
          paintOfflineTitleCard(ctx, width, height, meta, "intro", elapsed, 1);
        }
      } else if (f < introFrames + songFrames) {
        const sf = f - introFrames;
        songTimeSec = sf / fps;
        stepper.stepFrame(songTimeSec, dt);
        ctx.drawImage(webglCanvas, 0, 0, width, height);
        paintStageOverlay(ctx, width, height, stageOverlayRegistry.current);
      } else {
        const of = f - (introFrames + songFrames);
        const elapsed = of / fps;
        songTimeSec = wavResult.durationSec;
        stepper.stepFrame(songTimeSec, dt);
        ctx.drawImage(webglCanvas, 0, 0, width, height);
        paintStageOverlay(ctx, width, height, stageOverlayRegistry.current);
        const fadeIn = easeOutCubic(elapsed / 0.5);
        paintOfflineTitleCard(ctx, width, height, meta, "outro", elapsed, fadeIn);
      }

      const blob = await canvasToJpegBlob(compCanvas, 0.94);
      const frameRes = await fetch(
        `/__export/video-frame?session=${encodeURIComponent(sessionId)}`,
        {
          method: "POST",
          body: blob,
        },
      );
      if (!frameRes.ok) {
        throw new Error(`FFmpeg frame pipe failed at ${f}/${totalFrames}: ${await frameRes.text()}`);
      }

      if (f % 15 === 0 || f === totalFrames - 1) {
        opts.onProgress?.({
          phase: "frames",
          frame: f + 1,
          totalFrames,
          message: `Encoding synced frames ${f + 1}/${totalFrames} (${Math.round(((f + 1) / totalFrames) * 100)}%)`,
        });
      }
    }

    opts.onProgress?.({ phase: "muxing", message: "Finalizing CFR 1080p H.264/AAC MP4..." });
    const finishRes = await fetch(
      `/__export/video-finish?session=${encodeURIComponent(sessionId)}`,
      { method: "POST" },
    );
    if (!finishRes.ok) {
      throw new Error(`FFmpeg finalize failed (${finishRes.status}): ${await finishRes.text()}`);
    }
    const done = (await finishRes.json()) as { path: string };
    opts.onProgress?.({ phase: "done", message: `Saved ${done.path}` });
    return {
      path: done.path,
      durationSec: totalDurationSec,
      frames: totalFrames,
      fps,
    };
  } finally {
    stepper.end();
    setExternalStageClock(null);
    if (recordingStageClip.owner === OFFLINE_CLIP_SENTINEL) {
      recordingStageClip.owner = null;
    }
  }
}

declare global {
  interface Window {
    __moppetOfflineExport?: typeof exportDeterministicStageVideo;
  }
}

if (typeof window !== "undefined") {
  window.__moppetOfflineExport = exportDeterministicStageVideo;
}
