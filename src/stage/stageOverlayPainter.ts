/**
 * Unified high-DPI Canvas 2D stage overlay painter shared by BOTH:
 *  1. The live 3D stage (`LiveStage3D.tsx`) at 60fps with zero React churn
 *  2. The 1080p YouTube video exporter (`recordClip.ts`) for 100% WYSIWYG burned-in lyrics & notes
 *
 * Renders:
 *  - 3D-anchored rising musical notes floating directly from each singing character's projected head
 *  - Floating 3D-tracked speech bubbles with N curved singer-colored connector stems for groups
 *  - Animated rainbow spectrum borders & glows on multi-voice group/chorus bubbles
 *  - Word-level karaoke highlight pills & cinema lower-third subtitle mode (`Bubbles | Subtitles | Off`)
 */
import { RAINBOW_SPECTRUM } from "../choir/voiceColors.ts";
import type { StageCaptionMode } from "./stageViewStore.ts";

export interface StageOverlayWord {
  readonly text: string;
  readonly startSec: number;
  readonly endSec: number;
}

export interface ProjectedBubbleMember {
  readonly id: string;
  readonly color: string;
  /** Normalized 0..1 screen X of this singer's projected 3D crown */
  readonly sx: number;
  /** Normalized 0..1 screen Y of this singer's projected 3D crown */
  readonly sy: number;
}

export interface ProjectedStageBubble {
  readonly musical?: boolean;
  readonly id: string;
  readonly speaker: string;
  readonly speakerColors: readonly string[];
  readonly isGroup: boolean;
  readonly accent: string;
  readonly text: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly words: readonly StageOverlayWord[];
  /** Damped normalized 0..1 bubble center X */
  readonly cx: number;
  /** Damped normalized 0..1 bubble top Y */
  readonly topY: number;
  /** Normalized 0..1 estimated bubble width used during 2D relaxation */
  readonly estWidth: number;
  /** Projected 3D head positions for EVERY singing member in this bubble */
  readonly members: readonly ProjectedBubbleMember[];
}

export interface StageFloatingNote {
  /** Normalized 0..1 screen X */
  x: number;
  /** Normalized 0..1 screen Y */
  y: number;
  age: number;
  life: number;
  seed: number;
  color: string;
  double: boolean;
}

export interface StageOverlaySnapshot {
  readonly captionMode: StageCaptionMode;
  readonly timeSec: number;
  readonly animTimeSec: number;
  readonly bubbles: readonly ProjectedStageBubble[];
  readonly notes: readonly StageFloatingNote[];
}

/** Shared live frame snapshot read by `StageClip` (`recordClip.ts`) for pixel-identical 1080p YouTube burn-in. */
export const stageOverlayRegistry: { current: StageOverlaySnapshot | null } = {
  current: null,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function phraseWordsAt(
  words: readonly StageOverlayWord[],
  timeSec: number,
  maxChars: number,
): readonly StageOverlayWord[] {
  if (!words.length) return [];
  let start = 0;
  let length = 0;
  const softBreak = Math.round(maxChars * 0.54);
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1];
    length += word.text.length + 1;
    if (!next || length + next.text.length > maxChars || (length >= softBreak && /[,;:.!?]$/.test(word.text))) {
      if (!next || timeSec < next.startSec) return words.slice(start, i + 1);
      start = i + 1;
      length = 0;
    }
  }
  return words.slice(start);
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function buildRainbowGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  memberColors: readonly string[],
  animTimeSec: number,
): CanvasGradient {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  // Blend active member colors into a rich rainbow ribbon when 2-3 voices sing,
  // or full vivid rainbow spectrum for 4+ chorus/all-together moments.
  const stops: string[] =
    memberColors.length >= 4
      ? [...RAINBOW_SPECTRUM]
      : memberColors.length >= 2
        ? [
            memberColors[0]!,
            "#FFD43B",
            memberColors[1]!,
            memberColors[2] ?? "#A77BFF",
            memberColors[0]!,
          ]
        : [...RAINBOW_SPECTRUM];
  const n = stops.length;
  const shift = ((animTimeSec * 0.22) % 1 + 1) % 1;
  // Rotate smoothly by sampling along the cyclic palette
  const sampleCount = 7;
  for (let i = 0; i <= sampleCount; i++) {
    const t = i / sampleCount;
    const pos = ((t + shift) % 1) * (n - 1);
    const idx = Math.floor(pos) % (n - 1);
    grad.addColorStop(t, stops[idx]!);
  }
  return grad;
}

function drawFloatingNoteGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  double: boolean,
  scale: number,
): void {
  const s = scale;
  const drawHead = (hx: number, hy: number) => {
    ctx.beginPath();
    ctx.ellipse(hx, hy, 4.6 * s, 3.4 * s, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(hx + 3.2 * s, hy - 15 * s, 1.8 * s, 15 * s);
  };
  drawHead(x, y);
  if (double) {
    drawHead(x + 11 * s, y - 3.2 * s);
    ctx.fillRect(x + 3.2 * s, y - 16.5 * s, 12.6 * s, 3.2 * s);
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 5 * s, y - 15 * s);
    ctx.quadraticCurveTo(x + 13 * s, y - 9.5 * s, x + 9.8 * s, y - 3 * s);
    ctx.quadraticCurveTo(x + 10.8 * s, y - 9.5 * s, x + 5 * s, y - 10.8 * s);
    ctx.fill();
  }
}

function paintRisingNotes(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  notes: readonly StageFloatingNote[],
): void {
  if (!notes.length) return;
  const scale = clamp(W / 1280, 0.55, 1.65);
  ctx.save();
  for (const n of notes) {
    const t = clamp(n.age / Math.max(0.1, n.life), 0, 1);
    const alpha = Math.min(1, n.age * 5.2) * (1 - t * t);
    if (alpha <= 0.01) continue;
    const px = n.x * W + Math.sin(n.age * 3.1 + n.seed) * 10 * scale;
    const py = n.y * H;
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = n.color;
    ctx.shadowColor = n.color;
    ctx.shadowBlur = 10 * scale;
    drawFloatingNoteGlyph(ctx, px, py, n.double, scale);
  }
  ctx.restore();
}

interface MeasuredWord {
  readonly word: StageOverlayWord;
  readonly width: number;
  readonly isCurrent: boolean;
  readonly isPast: boolean;
}

interface WrappedLine {
  readonly words: MeasuredWord[];
  readonly width: number;
}

function wrapKaraokeWords(
  ctx: CanvasRenderingContext2D,
  words: readonly StageOverlayWord[],
  fallbackText: string,
  timeSec: number,
  maxLineWidth: number,
  spaceW: number,
): WrappedLine[] {
  const source: readonly StageOverlayWord[] =
    words.length > 0
      ? words
      : fallbackText
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((text) => ({ text, startSec: -1, endSec: -1 }));

  const lines: WrappedLine[] = [];
  let cur: MeasuredWord[] = [];
  let curW = 0;

  for (const w of source) {
    const width = ctx.measureText(w.text).width;
    const isCurrent = w.startSec >= 0 && timeSec >= w.startSec && timeSec < w.endSec;
    const isPast = w.endSec >= 0 && timeSec >= w.endSec;
    const addW = cur.length > 0 ? spaceW + width : width;
    if (cur.length > 0 && curW + addW > maxLineWidth) {
      lines.push({ words: cur, width: curW });
      cur = [{ word: w, width, isCurrent, isPast }];
      curW = width;
    } else {
      cur.push({ word: w, width, isCurrent, isPast });
      curW += addW;
    }
  }
  if (cur.length > 0) lines.push({ words: cur, width: curW });
  return lines;
}

function paintConnectedStems(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  bubble: ProjectedStageBubble,
  W: number,
  H: number,
  scale: number,
): void {
  const members = bubble.members;
  if (!members.length) return;
  const bottomY = boxY + boxH;

  if (!bubble.isGroup || members.length === 1) {
    const m = members[0]!;
    const targetX = clamp(m.sx * W, 18 * scale, W - 18 * scale);
    const targetY = clamp(m.sy * H - 10 * scale, bottomY + 12 * scale, H - 18 * scale);
    const anchorX = clamp(targetX, boxX + 24 * scale, boxX + boxW - 24 * scale);
    const tailHalf = 10 * scale;
    const ctrlX = anchorX + (targetX - anchorX) * 0.42;
    const ctrlY = bottomY + (targetY - bottomY) * 0.52;

    // Sleek tapered comic tail pointing directly to the solo singer's head
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(anchorX - tailHalf, bottomY - 1.5);
    ctx.quadraticCurveTo(ctrlX - tailHalf * 0.35, ctrlY, targetX, targetY);
    ctx.quadraticCurveTo(ctrlX + tailHalf * 0.35, ctrlY, anchorX + tailHalf, bottomY - 1.5);
    ctx.closePath();
    ctx.fillStyle = "rgba(14, 10, 20, 0.88)";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(anchorX - tailHalf, bottomY - 0.5);
    ctx.quadraticCurveTo(ctrlX - tailHalf * 0.35, ctrlY, targetX, targetY);
    ctx.quadraticCurveTo(ctrlX + tailHalf * 0.35, ctrlY, anchorX + tailHalf, bottomY - 0.5);
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 2.3 * scale;
    ctx.lineJoin = "round";
    ctx.shadowColor = m.color;
    ctx.shadowBlur = 10 * scale;
    ctx.stroke();

    // Glowing singer crown bead
    ctx.beginPath();
    ctx.arc(targetX, targetY, 4.4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(targetX, targetY, 1.9 * scale, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 0;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Group / Chorus: connect EVERY singing member with a smooth colored curved ribbon stem!
  const sorted = [...members].sort((a, b) => a.sx - b.sx);
  const count = sorted.length;
  const edgePad = Math.min(boxW * 0.16, 26 * scale);
  const usableW = Math.max(24 * scale, boxW - edgePad * 2);

  ctx.save();
  for (let i = 0; i < count; i++) {
    const m = sorted[i]!;
    const u = count === 1 ? 0.5 : i / (count - 1);
    const rawTargetX = clamp(m.sx * W, 18 * scale, W - 18 * scale);
    const rawTargetY = m.sy * H - 6 * scale;

    // Tall performers (e.g. Gruff at 200 DU) can have their head beside or slightly above the bubble bottom:
    // route their stem cleanly from the bubble's left/right side edge so it is never hidden behind the card!
    const needsSideStem = rawTargetY < bottomY + 18 * scale;
    let startX = boxX + edgePad + u * usableW;
    let startY = bottomY - 1;
    let targetX = rawTargetX;
    let targetY = clamp(rawTargetY, bottomY + 18 * scale, H - 18 * scale);
    let cp1X = startX;
    let cp1Y = startY + Math.max(18 * scale, targetY - startY) * 0.54;
    let cp2X = targetX;
    let cp2Y = targetY - Math.max(18 * scale, targetY - startY) * 0.36;

    if (needsSideStem) {
      const attachLeft = rawTargetX <= boxX + boxW * 0.5;
      startX = attachLeft ? boxX + 2 : boxX + boxW - 2;
      startY = boxY + boxH * 0.62;
      // If head X is tucked slightly under the card corner, push the visible anchor bead right onto the outer brow
      targetX = attachLeft
        ? Math.min(rawTargetX, boxX - 18 * scale)
        : Math.max(rawTargetX, boxX + boxW + 18 * scale);
      targetX = clamp(targetX, 18 * scale, W - 18 * scale);
      targetY = clamp(Math.max(rawTargetY + 14 * scale, boxY + boxH * 0.72), boxY + 14 * scale, H - 18 * scale);
      const midX = (startX + targetX) * 0.5;
      cp1X = midX;
      cp1Y = startY + 6 * scale;
      cp2X = targetX;
      cp2Y = targetY - 16 * scale;
    }

    // Soft wide colored glow aura behind the connector ribbon
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, targetX, targetY);
    ctx.strokeStyle = m.color;
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 8.5 * scale;
    ctx.lineCap = "round";
    ctx.shadowColor = m.color;
    ctx.shadowBlur = 12 * scale;
    ctx.stroke();

    // Crisp dark contrast sheath so the stem reads cleanly over bright stage lights
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, targetX, targetY);
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = "rgba(12, 9, 18, 0.85)";
    ctx.lineWidth = 5.4 * scale;
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Vivid singer-colored core stem
    const stemGrad = ctx.createLinearGradient(startX, startY, targetX, targetY);
    stemGrad.addColorStop(0, m.color);
    stemGrad.addColorStop(0.75, m.color);
    stemGrad.addColorStop(1, "#ffffff");
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(cp1X, cp1Y, cp2X, cp2Y, targetX, targetY);
    ctx.globalAlpha = 0.96;
    ctx.strokeStyle = stemGrad;
    ctx.lineWidth = 3.1 * scale;
    ctx.shadowColor = m.color;
    ctx.shadowBlur = 8 * scale;
    ctx.stroke();

    // Anchor node directly above/beside this singer's head
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(targetX, targetY, 5.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.shadowColor = m.color;
    ctx.shadowBlur = 12 * scale;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(targetX, targetY, 2.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 0;
    ctx.fill();

    // Junction bead where this singer's stem meets the group bubble border
    ctx.beginPath();
    ctx.arc(startX, startY + (needsSideStem ? 0 : 0.5), 3.6 * scale, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.fill();
  }
  ctx.restore();
}

/** A small thought bubble with a dotted tail, colored for the individual backing singer. */
function paintHum(ctx: CanvasRenderingContext2D, b: ProjectedStageBubble, W: number, H: number, time: number) {
  const scale = clamp(W / 1000, 0.6, 1.65);
  const size = Math.round(18 * scale);
  const text = "♪ " + b.text.replace(/[!.…]+$/, "");
  const h = 32 * scale;
  ctx.save();
  ctx.font = `italic 700 ${size}px "Instrument Sans", system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 24 * scale;
  const cx = clamp(b.cx * W, w / 2 + 4, W - w / 2 - 4);
  const cy = clamp(b.topY * H + h / 2 + Math.sin((time - b.startSec) * 5) * 1.5 * scale, h / 2 + 3, H - h / 2);
  const member = b.members[0];
  ctx.fillStyle = "#241d26"; ctx.strokeStyle = b.accent; ctx.lineWidth = 2 * scale;
  if (member) for (const [t, radius] of [[0.32, 3.5], [0.64, 2]]) {
    ctx.beginPath();
    ctx.arc(cx + (member.sx * W - cx) * t, cy + h / 2 + (member.sy * H - cy - h / 2) * t, radius * scale, 0, 2 * Math.PI);
    ctx.fill(); ctx.stroke();
  }
  roundedRectPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff5df"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + scale);
  ctx.restore();
}

function paintBubbleCard(
  ctx: CanvasRenderingContext2D,
  bubble: ProjectedStageBubble,
  W: number,
  H: number,
  timeSec: number,
  animTimeSec: number,
): void {
  const scale = clamp(W / 1280, 0.56, 1.65);
  const headerFontPx = clamp(Math.round(13.5 * scale), 10, 24);
  const lyricFontPx = clamp(Math.round(22.5 * scale), 13, 38);
  const lyricLineH = Math.round(lyricFontPx * 1.28);
  const padX = Math.round(18 * scale);
  const padTop = Math.round(10 * scale);
  const padBot = Math.round(12 * scale);
  const headerGap = Math.round(6 * scale);
  const maxBoxW = W * (bubble.isGroup ? 0.58 : 0.45);
  const maxContentW = Math.max(120 * scale, maxBoxW - padX * 2);

  const phrase = phraseWordsAt(bubble.words, timeSec, bubble.isGroup ? 48 : 40);

  ctx.save();
  ctx.font = `700 ${lyricFontPx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  const spaceW = ctx.measureText(" ").width;
  const wrapped = wrapKaraokeWords(ctx, phrase, bubble.text, timeSec, maxContentW, spaceW);

  ctx.font = `800 ${headerFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  const speakerLabel = bubble.speaker.toUpperCase();
  const colors = bubble.speakerColors.length ? bubble.speakerColors : [bubble.accent];
  const shownDots = colors.slice(0, 6);
  const dotR = 4.1 * scale;
  const dotGap = 4.2 * scale;
  const dotsW = shownDots.length > 0 ? shownDots.length * (dotR * 2) + (shownDots.length - 1) * dotGap + 8 * scale : 0;
  const speakerW = ctx.measureText(speakerLabel).width + dotsW;

  const widestLyric = wrapped.reduce((m, l) => Math.max(m, l.width), 0);
  const contentW = Math.max(speakerW, widestLyric);
  const boxW = Math.min(maxBoxW, Math.max(124 * scale, contentW + padX * 2));
  const boxH = padTop + headerFontPx + headerGap + wrapped.length * lyricLineH + padBot;

  const minX = 16 * scale;
  const maxX = Math.max(minX, W - boxW - 16 * scale);
  const boxX = clamp(bubble.cx * W - boxW * 0.5, minX, maxX);
  const maxY = Math.max(16 * scale, H * 0.62 - boxH);
  const boxY = clamp(bubble.topY * H, 14 * scale, maxY);
  const radius = Math.round(18 * scale);

  // 1. Draw connected curved stems underneath the bubble card so borders stay crisp
  paintConnectedStems(ctx, boxX, boxY, boxW, boxH, bubble, W, H, scale);

  // 2. Frosted dark cinema card with subtle glass sheen & colored/rainbow outer aura
  ctx.save();
  roundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.shadowColor = bubble.isGroup ? "rgba(167, 123, 255, 0.42)" : `${bubble.accent}55`;
  ctx.shadowBlur = 22 * scale;
  ctx.shadowOffsetY = 6 * scale;
  ctx.fillStyle = "rgba(14, 10, 20, 0.87)";
  ctx.fill();

  // Inner top sheen
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const sheen = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.55);
  sheen.addColorStop(0, "rgba(255, 250, 240, 0.11)");
  sheen.addColorStop(1, "rgba(255, 250, 240, 0.0)");
  ctx.fillStyle = sheen;
  ctx.fill();

  // Vibrant rainbow border on groups, unified voice-color border on solos
  const borderGrad = bubble.isGroup
    ? buildRainbowGradient(ctx, boxX, boxY, boxX + boxW, boxY + boxH, colors, animTimeSec)
    : null;
  ctx.lineWidth = (bubble.isGroup ? 3.0 : 2.3) * scale;
  ctx.strokeStyle = borderGrad ?? bubble.accent;
  ctx.stroke();

  // Subtle inner rim highlight
  roundedRectPath(ctx, boxX + 2, boxY + 2, boxW - 4, boxH - 4, Math.max(4, radius - 2));
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255, 248, 235, 0.12)";
  ctx.stroke();
  ctx.restore();

  // 3. Speaker badge row (glowing member dots + speaker name)
  const headerCenterY = boxY + padTop + headerFontPx * 0.54;
  let cursorX = boxX + (boxW - speakerW) * 0.5;
  for (let i = 0; i < shownDots.length; i++) {
    const c = shownDots[i]!;
    const dx = cursorX + dotR;
    ctx.save();
    ctx.beginPath();
    ctx.arc(dx, headerCenterY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.shadowColor = c;
    ctx.shadowBlur = 8 * scale;
    ctx.fill();
    ctx.restore();
    cursorX += dotR * 2 + dotGap;
  }
  if (shownDots.length > 0) cursorX += 4 * scale;

  ctx.font = `800 ${headerFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (bubble.isGroup) {
    ctx.fillStyle = buildRainbowGradient(
      ctx,
      cursorX,
      headerCenterY,
      cursorX + Math.max(80 * scale, speakerW - dotsW),
      headerCenterY,
      colors,
      animTimeSec + 0.35,
    );
  } else {
    ctx.fillStyle = bubble.accent;
  }
  ctx.fillText(speakerLabel, cursorX, headerCenterY);

  // 4. Karaoke lyric lines with active-word luminous pill & underline
  ctx.font = `700 ${lyricFontPx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const textStartY = boxY + padTop + headerFontPx + headerGap + lyricFontPx * 0.88;

  for (let li = 0; li < wrapped.length; li++) {
    const line = wrapped[li]!;
    let wx = boxX + (boxW - line.width) * 0.5;
    const wy = textStartY + li * lyricLineH;

    for (let wi = 0; wi < line.words.length; wi++) {
      const item = line.words[wi]!;
      if (item.isCurrent) {
        const pillPadX = 5.5 * scale;
        const pillTop = wy - lyricFontPx * 0.88;
        const pillH = lyricFontPx * 1.14;
        ctx.save();
        roundedRectPath(ctx, wx - pillPadX, pillTop, item.width + pillPadX * 2, pillH, 7 * scale);
        ctx.fillStyle = bubble.isGroup
          ? buildRainbowGradient(ctx, wx - pillPadX, pillTop, wx + item.width + pillPadX, pillTop + pillH, colors, animTimeSec)
          : bubble.accent;
        ctx.globalAlpha = 0.34;
        ctx.fill();

        // Crisp underline bar
        ctx.globalAlpha = 1;
        ctx.fillStyle = bubble.isGroup
          ? buildRainbowGradient(ctx, wx, wy, wx + item.width, wy, colors, animTimeSec)
          : bubble.accent;
        ctx.fillRect(wx, wy + 3.5 * scale, item.width, Math.max(2, 2.8 * scale));
        ctx.restore();

        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = bubble.isGroup ? "rgba(255,255,255,0.65)" : bubble.accent;
        ctx.shadowBlur = 10 * scale;
        ctx.fillText(item.word.text, wx, wy);
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = item.isPast ? "#FFF8EB" : "rgba(255, 248, 235, 0.74)";
        ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
        ctx.shadowBlur = 4 * scale;
        ctx.shadowOffsetY = 1.5 * scale;
        ctx.fillText(item.word.text, wx, wy);
        ctx.restore();
      }
      wx += item.width + spaceW;
    }
  }
  ctx.restore();
}

function paintCinemaSubtitleBar(
  ctx: CanvasRenderingContext2D,
  bubbles: readonly ProjectedStageBubble[],
  W: number,
  H: number,
  timeSec: number,
  animTimeSec: number,
): void {
  if (!bubbles.length) return;
  const primary =
    bubbles.find((b) => timeSec >= b.startSec && timeSec <= b.endSec) ?? bubbles[bubbles.length - 1]!;
  const scale = clamp(W / 1280, 0.58, 1.65);
  const speakerPx = clamp(Math.round(13.5 * scale), 10, 22);
  const lyricPx = clamp(Math.round(23 * scale), 13, 36);
  const phrase = phraseWordsAt(primary.words, timeSec, 56);
  const colors = primary.speakerColors.length ? primary.speakerColors : [primary.accent];
  const shownDots = colors.slice(0, 6);

  ctx.save();
  ctx.font = `800 ${speakerPx}px "JetBrains Mono", ui-monospace, monospace`;
  const speakerLabel = primary.speaker.toUpperCase();
  const speakerTextW = ctx.measureText(speakerLabel).width;

  ctx.font = `700 ${lyricPx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  const spaceW = ctx.measureText(" ").width;
  const dotR = 4.2 * scale;
  const dotGap = 4 * scale;
  const dotsW = shownDots.length * (dotR * 2) + Math.max(0, shownDots.length - 1) * dotGap;
  const gap = 10 * scale;
  const padX = 18 * scale;
  const maxBarW = W * 0.9;
  const maxLyricW = Math.max(180 * scale, maxBarW - padX * 2 - dotsW - speakerTextW - gap * 2);
  const wrapped = wrapKaraokeWords(ctx, phrase, primary.text, timeSec, maxLyricW, spaceW);
  const firstLine = wrapped[0];
  const lyricW = firstLine?.width ?? 0;

  const barW = Math.min(maxBarW, padX * 2 + dotsW + gap + speakerTextW + gap + lyricW);
  const barH = Math.round(lyricPx * 1.9);
  const barX = (W - barW) * 0.5;
  const barY = H - barH - 20 * scale;
  const radius = barH * 0.5;

  roundedRectPath(ctx, barX, barY, barW, barH, radius);
  ctx.fillStyle = "rgba(10, 11, 16, 0.84)";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 18 * scale;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.lineWidth = (primary.isGroup ? 2.6 : 1.9) * scale;
  ctx.strokeStyle = primary.isGroup
    ? buildRainbowGradient(ctx, barX, barY, barX + barW, barY, colors, animTimeSec)
    : primary.accent;
  ctx.stroke();

  const cy = barY + barH * 0.5;
  let cx = barX + padX;
  for (const c of shownDots) {
    ctx.beginPath();
    ctx.arc(cx + dotR, cy, dotR, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    cx += dotR * 2 + dotGap;
  }
  cx += gap - dotGap;

  ctx.font = `800 ${speakerPx}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = primary.isGroup
    ? buildRainbowGradient(ctx, cx, cy, cx + speakerTextW, cy, colors, animTimeSec)
    : primary.accent;
  ctx.fillText(speakerLabel, cx, cy);
  cx += speakerTextW + gap;

  ctx.font = `700 ${lyricPx}px "Instrument Sans", "Geist Variable", system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  if (firstLine) {
    for (const item of firstLine.words) {
      if (item.isCurrent) {
        ctx.fillStyle = primary.isGroup
          ? buildRainbowGradient(ctx, cx, cy, cx + item.width, cy, colors, animTimeSec)
          : primary.accent;
        ctx.fillRect(cx, cy + lyricPx * 0.54, item.width, Math.max(2, 2.5 * scale));
        ctx.fillStyle = "#ffffff";
      } else {
        ctx.fillStyle = item.isPast ? "#FFF8EB" : "rgba(255, 248, 235, 0.72)";
      }
      ctx.fillText(item.word.text, cx, cy);
      cx += item.width + spaceW;
    }
  }
  ctx.restore();
}

/**
 * Paint the complete 2D stage overlay (3D-anchored rising colored notes + connected rainbow bubbles
 * or lower-third cinema subtitles) onto `ctx` at dimensions `(W, H)`.
 */
export function paintStageOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  snapshot: StageOverlaySnapshot | null,
): void {
  if (!snapshot || W <= 2 || H <= 2) return;
  paintRisingNotes(ctx, W, H, snapshot.notes);
  if (snapshot.captionMode === "off" || snapshot.bubbles.length === 0) return;
  if (snapshot.captionMode === "subtitles") {
    paintCinemaSubtitleBar(ctx, snapshot.bubbles, W, H, snapshot.timeSec, snapshot.animTimeSec);
    return;
  }
  for (const b of snapshot.bubbles) {
    if (b.musical) paintHum(ctx, b, W, H, snapshot.timeSec);
    else paintBubbleCard(ctx, b, W, H, snapshot.timeSec, snapshot.animTimeSec);
  }
}
