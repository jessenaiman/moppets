import * as THREE from "three";
import {
  createLineArtGait,
  drawOpenDoubleStrokeLimb,
  figureToCanvas,
  wobble,
  type LineArtGait,
} from "./lineArtRig.ts";

export interface LiveCrtMonitorUpdateParams {
  readonly timeSec: number;
  readonly beat: number;
  readonly voiceEnergy: number;
  readonly songTitle?: string;
  readonly sectionName?: string;
  readonly captionText?: string;
}

const CRT_W = 512;
const CRT_H = 456; // Matches `loc03-crt-scope.webp` 127:113 bezel aspect.
const REDRAW_INTERVAL_SEC = 1 / 15;

/**
 * Dynamic phosphor CRT screen texture mixing:
 * 1) a beat-pulsing flashing `ON AIR` zone & telemetry bar,
 * 2) a live `line-art-animation` double-stroke figure walking over a voice waveform, and
 * 3) Kerning dynamic `captionText` / `songTitle` / `sectionName` lower-third text.
 *
 * Borders stay near-black (`#020704`) so pairing it with `#FF00FF` socket compositing
 * keeps only the phosphor graphics, lyrics, and tally beacon glowing cleanly on stage.
 */
export class LiveCrtMonitorTexture {
  readonly texture: THREE.CanvasTexture | null = null;
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly ctx: CanvasRenderingContext2D | null = null;
  private readonly gait: LineArtGait;
  private lastRedrawTime = -1;
  private lastKey = "";

  constructor() {
    this.gait = createLineArtGait({ kind: "walk" });
    if (typeof document === "undefined") return;

    const canvas = document.createElement("canvas");
    canvas.width = CRT_W;
    canvas.height = CRT_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    this.canvas = canvas;
    this.ctx = ctx;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    this.texture = tex;

    this.redraw({ timeSec: 0, beat: 0, voiceEnergy: 0, songTitle: "Studio 404", sectionName: "Standby" });
  }

  update(params: LiveCrtMonitorUpdateParams): void {
    if (!this.ctx || !this.texture) return;
    const key = `${params.songTitle ?? ""}|${params.sectionName ?? ""}|${params.captionText ?? ""}`;
    const timeDue = this.lastRedrawTime < 0 || Math.abs(params.timeSec - this.lastRedrawTime) >= REDRAW_INTERVAL_SEC;
    if (!timeDue && key === this.lastKey) return;

    this.lastRedrawTime = params.timeSec;
    this.lastKey = key;
    this.redraw(params);
  }

  private redraw(params: LiveCrtMonitorUpdateParams): void {
    const ctx = this.ctx;
    const tex = this.texture;
    if (!ctx || !tex) return;

    const { timeSec, beat, voiceEnergy } = params;
    const songTitle = (params.songTitle?.trim() || "STUDIO 404").toUpperCase();
    const sectionName = (params.sectionName?.trim() || "OPENING DAY").toUpperCase();
    const liveLyric = (params.captionText?.trim() || "").toUpperCase();
    const beatFrac = ((beat % 1) + 1) % 1;
    const beatFlash = Math.pow(Math.max(0, Math.cos(beatFrac * Math.PI * 2)), 2.5);
    const beatNum = Math.max(1, Math.floor(Math.max(0, beat)) + 1);

    // Dark bezel frame keeps edges unlit outside the `#FF00FF` socket aperture.
    ctx.fillStyle = "#020704";
    ctx.fillRect(0, 0, CRT_W, CRT_H);

    const padX = 36;
    const padY = 40;
    const scrW = CRT_W - padX * 2;
    const scrH = CRT_H - padY * 2;

    const glowGrad = ctx.createRadialGradient(
      CRT_W * 0.5,
      CRT_H * 0.45,
      20,
      CRT_W * 0.5,
      CRT_H * 0.48,
      scrW * 0.68,
    );
    glowGrad.addColorStop(0, "#103a22");
    glowGrad.addColorStop(0.72, "#071d11");
    glowGrad.addColorStop(1, "#020b06");
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.roundRect(padX, padY, scrW, scrH, 20);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, padY, scrW, scrH, 20);
    ctx.clip();

    // Crisp phosphor graticule + scanlines.
    ctx.strokeStyle = "rgba(52, 211, 153, 0.16)";
    ctx.lineWidth = 1;
    for (let x = padX + 44; x < padX + scrW; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + scrH);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    for (let y = padY; y < padY + scrH; y += 6) {
      ctx.fillRect(padX, y, scrW, 2);
    }

    // Zone 1: Top Broadcast Bar & Beat-Flashing ON AIR beacon.
    const topY = padY + 32;
    const pillLit = beatFlash > 0.25 || voiceEnergy > 0.3;
    ctx.fillStyle = pillLit ? "rgba(239, 68, 68, 0.38)" : "rgba(127, 29, 29, 0.35)";
    ctx.strokeStyle = pillLit ? "#fda4af" : "#b91c1c";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(padX + 14, topY - 20, 144, 38, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pillLit ? "#ff4d4d" : "#991b1b";
    ctx.beginPath();
    ctx.arc(padX + 36, topY - 1, 8 + beatFlash * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pillLit ? "#fff1f2" : "#fca5a5";
    ctx.font = "bold 20px monospace";
    ctx.textBaseline = "middle";
    ctx.fillText("ON AIR", padX + 52, topY);

    ctx.fillStyle = "#a7f3d0";
    ctx.textAlign = "right";
    ctx.font = "bold 21px monospace";
    ctx.fillText(`TAKE 404·B${String(beatNum).padStart(3, "0")}`, padX + scrW - 14, topY);
    ctx.textAlign = "left";

    // Zone 2: Dual Oscilloscope Trace + Live `line-art-animation` Walking Figure.
    const floorY = padY + 228;
    const scopeMidY = padY + 146;

    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 4;
    ctx.beginPath();
    const samples = 56;
    const amp = 18 + voiceEnergy * 52 + beatFlash * 22;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const wx = padX + 14 + u * (scrW - 28);
      const env = Math.sin(u * Math.PI);
      const wy =
        scopeMidY +
        Math.sin(u * 14 - timeSec * 7.5) * amp * env +
        Math.cos(u * 29 + timeSec * 12) * amp * 0.28 * env;
      if (i === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(110, 231, 183, 0.58)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(padX + 14, floorY);
    ctx.lineTo(padX + scrW - 14, floorY);
    ctx.stroke();

    this.drawLineArtWalker(ctx, padX, scrW, floorY, timeSec, beatFlash);

    // Zone 3: Kerning Live Caption / Dynamic Song Title Strip.
    const barY = floorY + 14;
    const barH = padY + scrH - barY - 10;
    ctx.fillStyle = "rgba(4, 24, 14, 0.94)";
    ctx.strokeStyle = liveLyric ? "#fde68a" : "rgba(110, 231, 183, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(padX + 12, barY, scrW - 24, barH, 10);
    ctx.fill();
    ctx.stroke();

    if (liveLyric) {
      const words = liveLyric.split(/\s+/);
      let line1 = "";
      let line2 = "";
      for (const word of words) {
        if ((line1 + " " + word).trim().length <= 22 && line2.length === 0) {
          line1 = (line1 + " " + word).trim();
        } else {
          line2 = (line2 + " " + word).trim();
        }
      }
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 22px monospace";
      ctx.fillText(line1.slice(0, 24), padX + 24, barY + Math.max(28, barH * 0.34));
      ctx.fillStyle = "#ecfdf5";
      ctx.font = "bold 24px monospace";
      ctx.fillText((line2 || sectionName).slice(0, 24), padX + 24, barY + Math.max(66, barH * 0.73));
    } else {
      ctx.fillStyle = "#fde68a";
      ctx.font = "bold 22px monospace";
      ctx.fillText(sectionName.slice(0, 24), padX + 24, barY + Math.max(28, barH * 0.34));

      ctx.fillStyle = "#a7f3d0";
      ctx.font = "bold 28px monospace";
      ctx.fillText(songTitle.slice(0, 20), padX + 24, barY + Math.max(66, barH * 0.74));
    }

    ctx.restore();
    tex.needsUpdate = true;
  }

  private drawLineArtWalker(
    ctx: CanvasRenderingContext2D,
    padX: number,
    scrW: number,
    floorY: number,
    timeSec: number,
    beatFlash: number,
  ): void {
    const scale = 1.9;
    const phase = timeSec / this.gait.period;
    const pose = this.gait.pose(phase, 1);
    const travelRange = scrW - 140;
    const walkX = padX + 70 + ((timeSec * this.gait.speed * scale) % Math.max(40, travelRange));
    const dir: 1 | -1 = 1;

    const toPt = (pt: readonly [number, number]) => figureToCanvas(pt, walkX, floorY, scale, dir);
    const hip = toPt(pose.hip);
    const shoulder = toPt([pose.hip[0] + 1, pose.hip[1] - 26]);
    const headCenter = toPt([pose.hip[0] + 2, pose.hip[1] - 43]);

    const backIdx = pose.front === 0 ? 1 : 0;
    const order: readonly [0 | 1, 0 | 1] = [backIdx as 0 | 1, pose.front];

    for (const idx of order) {
      const f = pose.feet[idx];
      drawOpenDoubleStrokeLimb(ctx, [hip, toPt(f.knee), toPt(f.ankle)], {
        width: 5.5 * scale,
        penWidth: 2.5,
        fillColor: "#14532d",
        inkColor: "#86efac",
        paperRim: false,
      });
    }

    drawOpenDoubleStrokeLimb(ctx, [hip, shoulder], {
      width: 11 * scale,
      penWidth: 2.8,
      fillColor: "#166534",
      inkColor: "#bbf7d0",
      paperRim: false,
    });
    const armSwing = Math.sin(phase * Math.PI * 2) * 10;
    const hand = toPt([pose.hip[0] + 6 + armSwing, pose.hip[1] - 6]);
    drawOpenDoubleStrokeLimb(ctx, [shoulder, hand], {
      width: 4.5 * scale,
      penWidth: 2.4,
      fillColor: "#14532d",
      inkColor: "#86efac",
      paperRim: false,
    });

    const hw = 30;
    const hh = 24;
    ctx.fillStyle = "#15803d";
    ctx.strokeStyle = "#d1fae5";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(headCenter[0] - hw * 0.5, headCenter[1] - hh * 0.5, hw, hh, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = beatFlash > 0.35 ? "#fef08a" : "#a7f3d0";
    ctx.beginPath();
    ctx.arc(headCenter[0] - 5, headCenter[1] - 1, 3, 0, Math.PI * 2);
    ctx.arc(headCenter[0] + 6, headCenter[1] - 1, 3, 0, Math.PI * 2);
    ctx.fill();

    const tipX = headCenter[0] - 3 + wobble(timeSec, 2.6) * 6;
    const tipY = headCenter[1] - hh * 0.5 - 13;
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(headCenter[0], headCenter[1] - hh * 0.5);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }

  dispose(): void {
    this.texture?.dispose();
  }
}
