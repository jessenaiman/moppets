import * as THREE from "three";
import {
  clampProjectedBubblesToViewport, groupProjectedStageBubbles, speechDetailForTrack,
  type KaraokeWordSpan, type RawProjectedBubble, type TailSide,
} from "../choir/bubbles/index.ts";
import type { Piece } from "../choir/musicTypes.ts";
import { canonicalCastId, resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { CAST } from "../choir/voices.ts";

export interface PlacedStageBalloon {
  readonly key: string;
  readonly speakerLabel: string;
  readonly speakerColors: readonly string[];
  readonly accentColor: string;
  readonly text: string;
  readonly words: readonly KaraokeWordSpan[];
  readonly leftPx: number;
  readonly topPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly tailOffsetPx: number;
  readonly tailSide: TailSide;
}

const NAME_BY_ID = new Map(CAST.map((v) => [v.id, v.name]));
const displayName = (id: string) => NAME_BY_ID.get(canonicalCastId(id)) ?? id.toUpperCase();
const _proj = new THREE.Vector3();

function measureLines(words: readonly string[], maxChars: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length > maxChars) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function estimateBalloonSize(text: string, speakerLabel: string, scale: number): { width: number; height: number } {
  const fontPx = Math.round(18 * scale);
  const lines = measureLines(text.split(/\s+/).filter(Boolean), Math.max(18, Math.min(28, Math.round(text.length * 0.72 + 12))));
  const widest = Math.max(...lines.map((l) => l.length), speakerLabel.length * 0.72, 10);
  return {
    width: Math.max(132 * scale, Math.min(340 * scale, widest * fontPx * 0.54 + 38 * scale)),
    height: Math.max(54 * scale, 28 * scale + lines.length * (fontPx * 1.28) + 18 * scale),
  };
}

function collectRawBubbles(
  camera: THREE.PerspectiveCamera, piece: Piece, beat: number,
  actorPos: ReadonlyMap<string, THREE.Vector3>, actorHeights: ReadonlyMap<string, number>, width: number, height: number,
): RawProjectedBubble[] {
  camera.updateMatrixWorld(true);
  const raw: RawProjectedBubble[] = [];
  for (const [id, wp] of actorPos) {
    _proj.set(wp.x, wp.y + (actorHeights.get(id) ?? 1.0) + 0.14, wp.z).project(camera);
    const track = piece.tracks.find((t) => canonicalCastId(t.id) === canonicalCastId(id));
    const detail = speechDetailForTrack(piece, track, beat);
    raw.push({
      id, name: displayName(id), color: resolveStageVoiceColor(id),
      text: detail?.text ?? "", words: detail?.words ?? [],
      xPx: (_proj.x * 0.5 + 0.5) * width, yPx: (1 - (_proj.y * 0.5 + 0.5)) * height,
      visible: _proj.z >= -1 && _proj.z <= 1,
    });
  }
  return raw;
}

export function projectStageBalloons(params: {
  readonly camera: THREE.PerspectiveCamera;
  readonly piece: Piece;
  readonly beat: number;
  readonly active: boolean;
  readonly actorPos: ReadonlyMap<string, THREE.Vector3>;
  readonly actorHeights: ReadonlyMap<string, number>;
  readonly width: number;
  readonly height: number;
}): PlacedStageBalloon[] {
  const { camera, piece, beat, active, actorPos, actorHeights, width, height } = params;
  if (!active || width < 100 || height < 80) return [];
  const { groups, headAnchors } = groupProjectedStageBubbles(collectRawBubbles(camera, piece, beat, actorPos, actorHeights, width, height));
  if (!groups.length) return [];
  const scale = Math.max(0.75, Math.min(1.15, height / 720));
  const sized = groups.map((group) => ({ group, ...estimateBalloonSize(group.text, group.speakerLabel, scale) }));
  const placed = clampProjectedBubblesToViewport(
    sized.map((s) => ({ id: s.group.key, anchorX: s.group.anchorX, anchorY: s.group.anchorY, width: s.width, height: s.height })),
    { width, height, top: Math.round(48 * scale), right: Math.round(18 * scale), bottom: Math.round(24 * scale), left: Math.round(18 * scale), headGap: Math.round(12 * scale), tailInset: Math.round(20 * scale) },
    headAnchors,
  );
  const byId = new Map(sized.map((s) => [s.group.key, s]));
  return placed.map((p) => {
    const s = byId.get(p.id)!;
    return {
      key: s.group.key, speakerLabel: s.group.speakerLabel, speakerColors: s.group.speakerColors,
      accentColor: s.group.accentColor, text: s.group.text, words: s.group.words,
      leftPx: p.leftPx, topPx: p.topPx, widthPx: s.width, heightPx: s.height,
      tailOffsetPx: p.tailOffsetPx, tailSide: p.tailSide,
    };
  });
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y); ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad); ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h); ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad); ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y); ctx.closePath();
}

function drawTailPath(ctx: CanvasRenderingContext2D, b: PlacedStageBalloon, scale: number): void {
  const tw = 10 * scale, th = 14 * scale;
  ctx.beginPath();
  if (b.tailSide === "bottom" || b.tailSide === "top") {
    const cx = b.leftPx + Math.max(16 * scale, Math.min(b.widthPx - 16 * scale, b.tailOffsetPx));
    const dir = b.tailSide === "bottom" ? 1 : -1;
    const edgeY = b.tailSide === "bottom" ? b.topPx + b.heightPx - 1 : b.topPx + 1;
    ctx.moveTo(cx - tw, edgeY); ctx.lineTo(cx + tw, edgeY); ctx.lineTo(cx - tw * 0.35 * dir, edgeY + th * dir);
  } else {
    const cy = b.topPx + Math.max(16 * scale, Math.min(b.heightPx - 16 * scale, b.tailOffsetPx));
    const dir = b.tailSide === "right" ? 1 : -1;
    const edgeX = b.tailSide === "right" ? b.leftPx + b.widthPx - 1 : b.leftPx + 1;
    ctx.moveTo(edgeX, cy - tw); ctx.lineTo(edgeX, cy + tw); ctx.lineTo(edgeX + th * dir, cy + tw * 0.25);
  }
  ctx.closePath();
}

function wrapWordSpans(ctx: CanvasRenderingContext2D, words: readonly KaraokeWordSpan[], maxW: number): KaraokeWordSpan[][] {
  const lines: KaraokeWordSpan[][] = [];
  let cur: KaraokeWordSpan[] = [], curW = 0;
  const spW = ctx.measureText(" ").width;
  for (const w of words) {
    const ww = ctx.measureText(w.text).width;
    if (cur.length && curW + spW + ww > maxW) { lines.push(cur); cur = [w]; curW = ww; }
    else { cur.push(w); curW += (cur.length > 1 ? spW : 0) + ww; }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

function drawSingleBalloon(ctx: CanvasRenderingContext2D, b: PlacedStageBalloon, beat: number, scale: number): void {
  ctx.save();
  ctx.fillStyle = "#291709";
  drawRoundedRectPath(ctx, b.leftPx, b.topPx + 3.5 * scale, b.widthPx, b.heightPx, 24 * scale); ctx.fill();
  drawTailPath(ctx, { ...b, topPx: b.topPx + 3.5 * scale }, scale); ctx.fill();
  ctx.fillStyle = "#fff3cf";
  drawRoundedRectPath(ctx, b.leftPx, b.topPx, b.widthPx, b.heightPx, 24 * scale); ctx.fill();
  drawTailPath(ctx, b, scale); ctx.fill();

  ctx.font = `700 ${Math.round(10 * scale)}px "JetBrains Mono", monospace`;
  ctx.textBaseline = "middle";
  const dotsW = b.speakerColors.length * 10 * scale;
  let hx = b.leftPx + (b.widthPx - (dotsW + 4 * scale + ctx.measureText(b.speakerLabel).width)) * 0.5;
  const hy = b.topPx + 14 * scale;
  for (const col of b.speakerColors) {
    ctx.beginPath(); ctx.arc(hx + 4 * scale, hy, 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = "rgba(50,25,4,0.5)"; ctx.lineWidth = 1; ctx.stroke();
    hx += 10 * scale;
  }
  ctx.fillStyle = "#795129"; ctx.textAlign = "left";
  ctx.fillText(b.speakerLabel, hx + 4 * scale, hy + 0.5 * scale);

  ctx.font = `700 ${Math.round(19 * scale)}px Fraunces, Georgia, serif`;
  const words = b.words.length ? b.words : b.text.split(/\s+/).filter(Boolean).map((text) => ({ text, startBeat: -1, endBeat: 9999 }));
  const spW = ctx.measureText(" ").width;
  let ly = b.topPx + 35 * scale;
  for (const line of wrapWordSpans(ctx, words, b.widthPx - 28 * scale)) {
    const lw = line.reduce((acc, w, idx) => acc + ctx.measureText(w.text).width + (idx > 0 ? spW : 0), 0);
    let lx = b.leftPx + (b.widthPx - lw) * 0.5;
    for (const w of line) {
      const speaking = beat >= w.startBeat - 0.05 && beat <= w.endBeat + 0.06;
      ctx.fillStyle = speaking ? "#af3912" : "#28231d";
      ctx.fillText(w.text, lx, ly - (speaking ? 1.5 * scale : 0));
      lx += ctx.measureText(w.text).width + spW;
    }
    ly += Math.round(23 * scale);
  }
  ctx.restore();
}

/** Paint standard cream `.speech-balloon` balloons onto a 2D composite canvas over the WebGL frame. */
export function drawStageBalloonsOnCanvas(ctx: CanvasRenderingContext2D, balloons: readonly PlacedStageBalloon[], beat: number, height: number): void {
  if (!balloons.length) return;
  const scale = Math.max(0.75, Math.min(1.15, height / 720));
  for (const b of balloons) drawSingleBalloon(ctx, b, beat, scale);
}
