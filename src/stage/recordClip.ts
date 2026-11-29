/**
 * Zero-dependency 1080p / 720p YouTube stage clip recorder modeled on CHIMERA's `src/song/record.ts`:
 *  - Composites the live 16:9 Three.js WebGL stage (`stageCanvasRegistry.current`)
 *  - Burns in the exact WYSIWYG 3D-projected speech bubbles, connected rainbow group stems,
 *    karaoke highlights, and 3D-anchored rising musical notes (`stageOverlayRegistry.current`)
 *  - Optionally renders clean 1080p animated Intro & Outro song title cards with colored cast badges
 *  - Muxes real-time Web Audio master stream (`audio.recordStream()`) into MP4 (H.264/AAC) or WebM
 */
import { RAINBOW_SPECTRUM } from "../choir/voiceColors.ts";
import { paintStageOverlay, stageOverlayRegistry } from "./stageOverlayPainter.ts";

export type ClipResolution = "1080p" | "720p";

export interface StageTitleCardCast {
  readonly name: string;
  readonly color: string;
}

export interface StageTitleCardSpec {
  readonly title: string;
  readonly subtitle?: string;
  readonly worldLabel?: string;
  readonly cast: readonly StageTitleCardCast[];
  readonly introSec?: number;
  readonly outroSec?: number;
}

export interface StageClipOptions {
  readonly resolution?: ClipResolution;
  readonly burnOverlay?: boolean;
  readonly titleCards?: StageTitleCardSpec | null;
}

export const DEFAULT_INTRO_CARD_SEC = 2.4;
export const DEFAULT_OUTRO_CARD_SEC = 2.8;

const TYPES = [
  "video/mp4;codecs=avc1.640028,mp4a.40.2",
  "video/mp4;codecs=avc1.4D4028,mp4a.40.2",
  "video/mp4;codecs=avc1.42E028,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function pickMimeType(): string | null {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof HTMLCanvasElement === "undefined" ||
    !("captureStream" in HTMLCanvasElement.prototype)
  ) {
    return null;
  }
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Shared pointer to the currently mounted live stage `<canvas>` element. */
export const stageCanvasRegistry = {
  current: null as HTMLCanvasElement | null,
};

/** Optional synchronous frame renderer exposed by `LiveStage3D` so 1080p capture stays at 30 fps even if rAF throttles. */
export const stageRenderFrameRegistry = {
  current: null as (() => void) | null,
};

/** Owned by the active `StageClip` so `LiveStage3D` knows to boost WebGL resolution for 1080p recording. */
export const recordingStageClip = {
  owner: null as StageClip | null,
  get on(): boolean {
    return this.owner !== null;
  },
};

export const canRecordClip = (): boolean => pickMimeType() !== null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function paintTitleCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  spec: StageTitleCardSpec,
  kind: "intro" | "outro",
  elapsedSec: number,
  alpha: number,
): void {
  if (alpha <= 0.005) return;
  const scale = W / 1280;
  const enter = easeOutCubic(elapsedSec / 0.55);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // Rich theatrical Studio 404 radial backdrop
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.44, H * 0.08, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, "#24151c");
  bg.addColorStop(0.55, "#110a0f");
  bg.addColorStop(1, "#060408");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle warm top-center spotlight cone glow
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.14, 10, W * 0.5, H * 0.36, W * 0.46);
  glow.addColorStop(0, "rgba(217, 167, 92, 0.22)");
  glow.addColorStop(0.5, "rgba(167, 123, 255, 0.08)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const riseY = (1 - enter) * 18 * scale;
  const centerX = W * 0.5;
  const centerY = H * 0.46 + riseY;

  // Eyebrow studio line
  const eyebrow =
    kind === "intro"
      ? (spec.subtitle ?? "STUDIO 404 · THE MOPPETS").toUpperCase()
      : "PERFORMED LIVE WITH CHIMERA VOCAL SYNTHESIS";
  ctx.font = `800 ${Math.round(16 * scale)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#D9A75C";
  ctx.fillText(eyebrow, centerX, centerY - 82 * scale);

  // Rainbow-to-gold accent rule
  const ruleW = Math.round((210 + enter * 130) * scale);
  const ruleY = centerY - 52 * scale;
  const ruleGrad = ctx.createLinearGradient(centerX - ruleW * 0.5, ruleY, centerX + ruleW * 0.5, ruleY);
  RAINBOW_SPECTRUM.forEach((c, idx) => {
    ruleGrad.addColorStop(idx / Math.max(1, RAINBOW_SPECTRUM.length - 1), c);
  });
  ctx.fillStyle = ruleGrad;
  ctx.fillRect(centerX - ruleW * 0.5, ruleY, ruleW, Math.max(3, 3.5 * scale));

  // Hero Song Title (auto-sizes for long titles)
  const titleText = spec.title || "Studio 404 Performance";
  let titlePx = Math.round(58 * scale);
  ctx.font = `800 ${titlePx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  while (ctx.measureText(titleText).width > W * 0.82 && titlePx > Math.round(28 * scale)) {
    titlePx -= Math.round(4 * scale);
    ctx.font = `800 ${titlePx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  }
  ctx.fillStyle = "#FFF8EB";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 24 * scale;
  ctx.fillText(titleText, centerX, centerY + 6 * scale);
  ctx.shadowBlur = 0;

  // Stage world / outro tagline
  const subline =
    kind === "intro"
      ? spec.worldLabel
        ? `Live on ${spec.worldLabel}`
        : "Live 3D Choir Stage"
      : "STUDIO 404 · THE MOPPETS";
  ctx.font = `600 ${Math.round(19 * scale)}px "Instrument Sans", system-ui, sans-serif`;
  ctx.fillStyle = "rgba(244, 239, 230, 0.78)";
  ctx.fillText(subline, centerX, centerY + 66 * scale);

  // Colored cast credits row
  const cast = spec.cast.slice(0, 8);
  if (cast.length > 0) {
    const pillFont = Math.round(14 * scale);
    ctx.font = `700 ${pillFont}px "JetBrains Mono", ui-monospace, monospace`;
    const dotR = 5 * scale;
    const pillPadX = 14 * scale;
    const pillH = 32 * scale;
    const pillGap = 10 * scale;
    const pillWidths = cast.map((c) => pillPadX * 2 + dotR * 2 + 8 * scale + ctx.measureText(c.name).width);
    const totalRowW = pillWidths.reduce((a, b) => a + b, 0) + Math.max(0, cast.length - 1) * pillGap;
    const startX = Math.max(36 * scale, centerX - totalRowW * 0.5);
    const pillY = centerY + 114 * scale;

    let px = startX;
    for (let i = 0; i < cast.length; i++) {
      const c = cast[i]!;
      const pw = pillWidths[i]!;
      if (px + pw > W - 36 * scale) break;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, pillY, pw, pillH, pillH * 0.5);
      ctx.fillStyle = "rgba(18, 15, 22, 0.85)";
      ctx.fill();
      ctx.strokeStyle = `${c.color}99`;
      ctx.lineWidth = 1.6 * scale;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px + pillPadX + dotR, pillY + pillH * 0.5, dotR, 0, Math.PI * 2);
      ctx.fillStyle = c.color;
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 10 * scale;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFF8EB";
      ctx.fillText(c.name, px + pillPadX + dotR * 2 + 8 * scale, pillY + pillH * 0.5);
      ctx.restore();
      px += pw + pillGap;
    }
  }

  ctx.restore();
}

export class StageClip {
  private readonly frame = document.createElement("canvas");
  private rec!: MediaRecorder;
  private readonly chunks: Blob[] = [];
  private raf = 0;
  private readonly type: string;
  private readonly width: number;
  private readonly height: number;
  private readonly burnOverlay: boolean;
  private readonly titleCards: StageTitleCardSpec | null;
  private videoTracks: MediaStreamTrack[] = [];
  private ended!: Promise<void>;
  private failed = false;
  private clipPhase: "intro" | "live" | "outro" = "live";
  private phaseStartMs = 0;
  private introCrossfadeStartMs = -1;
  private introCrossfadeSec = 0.55;
  private outroTimer: ReturnType<typeof setTimeout> | null = null;
  private tickerWorker: Worker | null = null;
  private tickerUrl: string | null = null;

  constructor(
    source: () => HTMLCanvasElement | null,
    audioStream: MediaStream,
    options?: StageClipOptions,
  ) {
    const chosen = pickMimeType();
    if (!chosen) throw new Error("MediaRecorder clip capture is not supported in this browser.");
    this.type = chosen;
    const res = options?.resolution ?? "1080p";
    this.width = res === "720p" ? 1280 : 1920;
    this.height = res === "720p" ? 720 : 1080;
    this.burnOverlay = options?.burnOverlay ?? true;
    this.titleCards = options?.titleCards ?? null;
    this.clipPhase = this.titleCards ? "intro" : "live";
    this.phaseStartMs = performance.now();

    recordingStageClip.owner = this;
    try {
      this.begin(source, audioStream);
    } catch (err) {
      this.release();
      throw err;
    }
  }

  get phase(): "intro" | "live" | "outro" {
    return this.clipPhase;
  }

  /** Crossfade smoothly out of the intro title card into the live 3D stage. */
  enterLive(fadeSec = 0.55): void {
    if (this.clipPhase !== "intro") return;
    this.clipPhase = "live";
    this.introCrossfadeStartMs = performance.now();
    this.introCrossfadeSec = Math.max(0.15, fadeSec);
  }

  private begin(source: () => HTMLCanvasElement | null, audioStream: MediaStream): void {
    const W = this.width;
    const H = this.height;
    this.frame.width = W;
    this.frame.height = H;
    const ctx = this.frame.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable for clip capture.");

    let lastPaintMs = 0;
    const paintFrame = () => {
      const now = performance.now();
      lastPaintMs = now;
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#080507";
      ctx.fillRect(0, 0, W, H);

      // 1. WebGL 3D Stage frame
      const src = source();
      const sw = src?.width ?? 0;
      const sh = src?.height ?? 0;
      if (src && sw > 0 && sh > 0) {
        const k = Math.min(W / sw, H / sh);
        ctx.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
      }

      // 2. Unified WYSIWYG 3D-projected speech bubbles, connected rainbow stems & rising notes
      if (this.burnOverlay) {
        paintStageOverlay(ctx, W, H, stageOverlayRegistry.current);
      }

      // 3. Subtle corner studio wordmark
      const wmScale = W / 1280;
      ctx.save();
      ctx.font = `700 ${Math.round(13 * wmScale)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.fillStyle = "rgba(216, 255, 243, 0.62)";
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("STUDIO 404 · CHIMERA", W - 24 * wmScale, H - 18 * wmScale);
      ctx.restore();

      // 4. Optional clean Intro & Outro YouTube title cards
      if (this.titleCards) {
        if (this.clipPhase === "intro") {
          const elapsed = (now - this.phaseStartMs) / 1000;
          paintTitleCard(ctx, W, H, this.titleCards, "intro", elapsed, 1);
        } else if (this.clipPhase === "live" && this.introCrossfadeStartMs >= 0) {
          const fadeElapsed = (now - this.introCrossfadeStartMs) / 1000;
          const fadeAlpha = 1 - clamp(fadeElapsed / this.introCrossfadeSec, 0, 1);
          if (fadeAlpha > 0.005) {
            paintTitleCard(
              ctx,
              W,
              H,
              this.titleCards,
              "intro",
              (now - this.phaseStartMs) / 1000,
              fadeAlpha,
            );
          } else {
            this.introCrossfadeStartMs = -1;
          }
        } else if (this.clipPhase === "outro") {
          const outroTotal = Math.max(1.2, this.titleCards.outroSec ?? DEFAULT_OUTRO_CARD_SEC);
          const elapsed = (now - this.phaseStartMs) / 1000;
          const fadeIn = clamp(elapsed / 0.55, 0, 1);
          paintTitleCard(ctx, W, H, this.titleCards, "outro", elapsed, fadeIn);
          // Smooth fade to black on the final 0.55s of the outro
          const blackOut = clamp((elapsed - (outroTotal - 0.55)) / 0.55, 0, 1);
          if (blackOut > 0.005) {
            ctx.save();
            ctx.globalAlpha = blackOut;
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        }
      }

      const track = this.videoTracks[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
      track?.requestFrame?.();
    };

    const draw = () => {
      paintFrame();
      this.raf = requestAnimationFrame(draw);
    };

    this.videoTracks = this.frame.captureStream(30).getVideoTracks();
    draw();

    // Unthrottled 30 Hz Web Worker fallback clock: keeps 3D stage & 1080p capture smooth at 30 fps
    // even if Chromium throttles requestAnimationFrame to 1 Hz on a backgrounded or occluded tab.
    if (typeof Worker !== "undefined" && typeof Blob !== "undefined") {
      try {
        const blob = new Blob(["setInterval(() => postMessage(0), 33);"], { type: "application/javascript" });
        this.tickerUrl = URL.createObjectURL(blob);
        this.tickerWorker = new Worker(this.tickerUrl);
        this.tickerWorker.onmessage = () => {
          if (performance.now() - lastPaintMs < 40) return;
          stageRenderFrameRegistry.current?.();
          paintFrame();
        };
      } catch {
        /* ignore if CSP/environment blocks inline Blob workers */
      }
    }
    const combined = new MediaStream([...this.videoTracks, ...audioStream.getAudioTracks()]);
    this.rec = new MediaRecorder(combined, {
      mimeType: this.type,
      videoBitsPerSecond: W >= 1920 ? 10_000_000 : 6_000_000,
    });
    this.rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.rec.onerror = () => {
      this.failed = true;
    };
    this.ended = new Promise((resolve) => {
      this.rec.onstop = () => {
        this.release();
        resolve();
      };
    });
    this.rec.start(400);
  }

  /** Hold on the animated Outro Title Card for `outroSec` seconds, then finalize & return the File. */
  async finishWithOutro(name: string): Promise<File> {
    if (!this.titleCards) return this.stop(name);
    this.clipPhase = "outro";
    this.phaseStartMs = performance.now();
    const outroMs = Math.round(Math.max(1.2, this.titleCards.outroSec ?? DEFAULT_OUTRO_CARD_SEC) * 1000);
    await new Promise<void>((resolve) => {
      this.outroTimer = setTimeout(() => {
        this.outroTimer = null;
        resolve();
      }, outroMs);
    });
    return this.stop(name);
  }

  async stop(name: string): Promise<File> {
    if (this.outroTimer) {
      clearTimeout(this.outroTimer);
      this.outroTimer = null;
    }
    cancelAnimationFrame(this.raf);
    if (recordingStageClip.owner === this) recordingStageClip.owner = null;
    if (this.rec.state !== "inactive") this.rec.stop();
    await this.ended;
    if (this.failed || this.chunks.length === 0) {
      throw new Error("Clip recording ended without media chunks.");
    }
    const baseType = this.type.split(";")[0];
    const ext = baseType === "video/mp4" ? "mp4" : "webm";
    return new File(this.chunks, `${name}.${ext}`, { type: baseType });
  }

  cancel(): void {
    if (this.outroTimer) {
      clearTimeout(this.outroTimer);
      this.outroTimer = null;
    }
    if (this.rec.state !== "inactive") this.rec.stop();
    this.release();
  }

  private release(): void {
    if (recordingStageClip.owner === this) recordingStageClip.owner = null;
    cancelAnimationFrame(this.raf);
    if (this.tickerWorker) {
      this.tickerWorker.terminate();
      this.tickerWorker = null;
    }
    if (this.tickerUrl) {
      URL.revokeObjectURL(this.tickerUrl);
      this.tickerUrl = null;
    }
    for (const t of this.videoTracks) t.stop();
  }
}
