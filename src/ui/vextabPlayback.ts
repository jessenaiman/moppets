/**
 * Outer-circle `vextab/browser` score-location adapter (`S-9`).
 */
import type { ScoreLocation } from "vextab/browser";
import { scoreMeasures, timeToScoreLocation as domainTimeToScoreLocation } from "../choir/vextabPlayback.ts";
import type { Piece } from "../choir/music.ts";

export { scoreMeasures };

export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreLocation | null {
  return domainTimeToScoreLocation(piece, timeSec, partIndex);
}
