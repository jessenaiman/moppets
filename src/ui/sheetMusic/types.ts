import type { PlaybackOverlay, ScoreLayoutMap } from "vextab/browser";
import type { ScoreHitRegion } from "vexflow";
import type { BandId } from "../../choir/band.ts";

export interface RenderedApi {
  layoutMap: ScoreLayoutMap;
  hitTest: (x: number, y: number) => ScoreHitRegion | undefined;
  rangeFor: (id: string, revision: string) => { start: number; end: number } | undefined;
  source: string;
  partCount: number;
}

export interface SelectedNote {
  trackId: string;
  eventIndex: number;
}

export interface DragState {
  trackId: string;
  eventIndex: number;
  startY: number;
  baseMidi: number;
  appliedDelta: number;
  moved: boolean;
  alt: boolean;
}

export interface SingerSpec {
  id: string;
  name: string;
  paper: string;
  dark: string;
}

export interface SheetRefs {
  api: React.MutableRefObject<RenderedApi | null>;
  overlay: React.MutableRefObject<PlaybackOverlay | null>;
  scrollWrap: React.RefObject<HTMLDivElement | null>;
  scoreHost: React.RefObject<HTMLDivElement | null>;
  lastSystem: React.MutableRefObject<number>;
  lastScrollAt: React.MutableRefObject<number>;
}

export const DUR_CHOICES = [
  { label: "1/16", beats: 0.25 },
  { label: "1/8", beats: 0.5 },
  { label: "1/4", beats: 1 },
  { label: "1/2", beats: 2 },
  { label: "1", beats: 4 },
] as const;

export const parseBandTrackId = (trackId: string): BandId | null =>
  trackId.startsWith("band:") ? (trackId.slice(5) as BandId) : null;

export const pillCls = (on: boolean) =>
  `inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition cursor-pointer ${
    on
      ? "border-[#38d49c]/75 bg-[#12261e] text-[#6be5b8]"
      : "border-[#413529] bg-[#120f0c] text-[#d8cdbc] hover:border-[#d9a453] hover:text-[#f0c16e]"
  }`;
