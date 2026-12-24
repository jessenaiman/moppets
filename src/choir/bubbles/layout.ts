/**
 * Pure non-overlapping viewport layout and ensemble merging for projected stage speech balloons.
 */
import type { KaraokeWordSpan } from "./timing.ts";

export type TailSide = "top" | "bottom" | "left" | "right";

export interface RawProjectedBubble {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly text: string;
  readonly words: readonly KaraokeWordSpan[];
  readonly xPx: number;
  readonly yPx: number;
  readonly visible: boolean;
}

export interface MergedProjectedBubble {
  readonly key: string;
  readonly speakerLabel: string;
  readonly speakerColors: readonly string[];
  readonly accentColor: string;
  readonly text: string;
  readonly words: readonly KaraokeWordSpan[];
  readonly count: number;
  readonly anchorX: number;
  readonly anchorY: number;
}

export interface ProjectedHeadBox {
  readonly x: number;
  readonly y: number;
}

export interface ProjectedBubbleInput {
  readonly id: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportSafeInsets {
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
  readonly headGap?: number;
  readonly tailInset?: number;
}

export interface ClampedViewportBubble {
  readonly id: string;
  readonly leftPx: number;
  readonly topPx: number;
  readonly tailOffsetPx: number;
  readonly tailSide: TailSide;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function rectOverlapArea(
  ax0: number, ay0: number, ax1: number, ay1: number,
  bx0: number, by0: number, bx1: number, by1: number,
): number {
  return Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0)) * Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
}

/** Merge simultaneous identical lyrics across onstage speakers into a shared ensemble balloon. */
export function groupProjectedStageBubbles(raw: readonly RawProjectedBubble[]): {
  groups: MergedProjectedBubble[];
  headAnchors: ProjectedHeadBox[];
} {
  const headAnchors: ProjectedHeadBox[] = [];
  const order: string[] = [];
  const byText = new Map<string, { ids: string[]; names: string[]; colors: string[]; words: readonly KaraokeWordSpan[]; sumX: number; minY: number; count: number }>();
  for (const b of raw) {
    if (!b.visible) continue;
    headAnchors.push({ x: b.xPx, y: b.yPx });
    const text = b.text.trim();
    if (!text) continue;
    const prev = byText.get(text);
    if (prev) {
      if (!prev.ids.includes(b.id)) {
        prev.ids.push(b.id);
        prev.names.push(b.name.trim() || b.id);
        prev.colors.push(b.color);
      }
      prev.sumX += b.xPx;
      prev.minY = Math.min(prev.minY, b.yPx);
      prev.count += 1;
    } else {
      order.push(text);
      byText.set(text, { ids: [b.id], names: [b.name.trim() || b.id], colors: [b.color], words: b.words, sumX: b.xPx, minY: b.yPx, count: 1 });
    }
  }
  const groups = order.map((text): MergedProjectedBubble => {
    const g = byText.get(text)!;
    const upper = g.names.map((n) => n.toUpperCase());
    const speakerLabel = upper.length >= 4 ? `${upper[0]} + ${upper.length - 1} VOICES` : upper.join(" + ");
    return {
      key: `${[...g.ids].sort().join("+")}::${text}`,
      speakerLabel, speakerColors: g.colors, accentColor: g.colors[0] ?? "#d9a75c",
      text, words: g.words, count: g.count, anchorX: g.sumX / Math.max(1, g.count), anchorY: g.minY,
    };
  });
  return { groups, headAnchors };
}

interface Candidate { leftPx: number; topPx: number; tailSide: TailSide; bias: number }
interface PlacedBox { id: string; w: number; h: number; leftPx: number; topPx: number; tailOffsetPx: number; tailSide: TailSide }

function collectCandidates(
  item: ProjectedBubbleInput, w: number, h: number,
  safe: { left: number; top: number; right: number; bottom: number; maxLeft: number; maxTop: number; headGap: number },
  placed: readonly PlacedBox[],
): Candidate[] {
  const out: Candidate[] = [];
  const idealLeft = clamp(item.anchorX - w * 0.5, safe.left, safe.maxLeft);
  const idealAbove = item.anchorY - safe.headGap - h;
  const push = (l: number, t: number, tailSide: TailSide, bias: number) =>
    out.push({ leftPx: clamp(l, safe.left, safe.maxLeft), topPx: clamp(t, safe.top, safe.maxTop), tailSide, bias });
  if (idealAbove >= safe.top) {
    push(idealLeft, idealAbove, "bottom", 0);
    push(idealLeft, idealAbove - h - 8, "bottom", 12);
  }
  const shoulderTop = Math.max(safe.top, item.anchorY - 6);
  if (item.anchorX + 42 + w <= safe.right) push(item.anchorX + 42, shoulderTop, "left", 8);
  if (item.anchorX - 42 - w >= safe.left) push(item.anchorX - 42 - w, shoulderTop, "right", 8);
  if (idealAbove < safe.top) {
    push(item.anchorX + 36, safe.top, "left", 14);
    push(item.anchorX - 36 - w, safe.top, "right", 14);
    push(idealLeft, Math.max(safe.top, item.anchorY + safe.headGap + 6), "top", 22);
    push(idealLeft, safe.top, "top", 30);
  }
  for (const prev of placed) {
    if (prev.topPx + prev.h + 8 <= safe.maxTop) push(idealLeft, prev.topPx + prev.h + 8, prev.topPx > item.anchorY ? "top" : "bottom", 26);
    if (prev.topPx - h - 8 >= safe.top) push(idealLeft, prev.topPx - h - 8, "bottom", 18);
  }
  return out;
}

function aimTail(item: ProjectedBubbleInput, best: Candidate, w: number, h: number, tailMargin: number): { tailSide: TailSide; tailOffsetPx: number } {
  let side = best.tailSide;
  if (item.anchorY >= best.topPx + h) side = "bottom";
  else if (item.anchorY < best.topPx) side = "top";
  else if (item.anchorX < best.leftPx) side = "left";
  else if (item.anchorX > best.leftPx + w) side = "right";
  const span = side === "left" || side === "right" ? h : w;
  const min = Math.min(tailMargin, span * 0.5);
  const max = Math.max(min, span - min);
  const raw = side === "left" || side === "right" ? item.anchorY + 18 - best.topPx : item.anchorX - best.leftPx;
  return { tailSide: side, tailOffsetPx: clamp(raw, min, max) };
}

/** Place projected speech balloons inside safe insets with zero balloon overlap and face avoidance. */
export function clampProjectedBubblesToViewport(
  items: readonly ProjectedBubbleInput[],
  insets: ViewportSafeInsets,
  headAnchors: readonly ProjectedHeadBox[] = [],
): ClampedViewportBubble[] {
  if (!items.length) return [];
  const headGap = insets.headGap ?? 10;
  const tailMargin = insets.tailInset ?? 14;
  const left = Math.max(0, insets.left);
  const top = Math.max(0, insets.top);
  const right = Math.max(left + 48, insets.width - Math.max(0, insets.right));
  const bottom = Math.max(top + 48, insets.height - Math.max(0, insets.bottom));
  const faces = headAnchors.map((h) => ({ x0: h.x - 36, y0: h.y + 8, x1: h.x + 36, y1: h.y + 78 }));
  const order = [...items].sort((a, b) => a.anchorY - b.anchorY || a.anchorX - b.anchorX);
  const placed: PlacedBox[] = [];

  for (const item of order) {
    const w = Math.max(44, item.width);
    const h = Math.max(26, item.height);
    const maxLeft = Math.max(left, right - w);
    const maxTop = Math.max(top, bottom - h);
    const idealLeft = clamp(item.anchorX - w * 0.5, left, maxLeft);
    const idealTop = Math.max(top, item.anchorY - headGap - h);
    const cands = collectCandidates(item, w, h, { left, top, right, bottom, maxLeft, maxTop, headGap }, placed);
    let best: Candidate = cands[0] ?? { leftPx: idealLeft, topPx: top, tailSide: "top", bias: 50 };
    let bestScore = Infinity;
    for (const c of cands) {
      let bOv = 0, fOv = 0;
      for (const p of placed) bOv += rectOverlapArea(c.leftPx - 4, c.topPx - 4, c.leftPx + w + 4, c.topPx + h + 4, p.leftPx, p.topPx, p.leftPx + p.w, p.topPx + p.h);
      for (const f of faces) fOv += rectOverlapArea(c.leftPx, c.topPx, c.leftPx + w, c.topPx + h, f.x0, f.y0, f.x1, f.y1);
      const score = bOv * 10_000 + fOv * 80 + Math.hypot(c.leftPx - idealLeft, c.topPx - idealTop) * 0.15 + c.bias;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    const tail = aimTail(item, best, w, h, tailMargin);
    placed.push({ id: item.id, w, h, leftPx: best.leftPx, topPx: best.topPx, tailOffsetPx: tail.tailOffsetPx, tailSide: tail.tailSide });
  }
  return placed.map(({ id, leftPx, topPx, tailOffsetPx, tailSide }) => ({ id, leftPx, topPx, tailOffsetPx, tailSide }));
}
