/**
 * Pure score-timeline math mapping playback seconds to measure/offset coordinates (`S-9`).
 * Outer-circle SVG playback plugin lives in `src/ui/vextabPlayback.ts`.
 */
import { measures } from "./meter.ts";
import type { Piece } from "./music.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";

export interface ScoreMeasureLocation {
  partIndex: number;
  measure: number;
  offset: number;
}

const GRID = 0.25;
const snap = (b: number) => Math.round(b / GRID) * GRID;

export function scoreMeasures(piece: Piece): ReturnType<typeof measures> {
  return measures(piece).filter((b) => snap(b.end - b.start) >= GRID);
}

export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreMeasureLocation | null {
  const songSec = timeSec - LEAD_IN;
  if (songSec < -0.02) return null;
  const beat = Math.max(0, songSec / beatSeconds(piece));
  const bars = scoreMeasures(piece);
  if (!bars.length) return null;
  let barIdx = bars.findIndex((b) => beat >= b.start - 1e-4 && beat < b.end - 1e-4);
  if (barIdx < 0) {
    if (beat >= bars[bars.length - 1]!.end - 1e-4) return null;
    barIdx = 0;
  }
  const bar = bars[barIdx]!;
  return {
    partIndex,
    measure: barIdx + 1,
    offset: Math.max(0, Math.min(bar.end - bar.start - 1e-4, beat - bar.start)) / 4,
  };
}
