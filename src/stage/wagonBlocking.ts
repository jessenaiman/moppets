import type { RideContext } from "./cardboardHorseBg.ts";
import type { BlockingSample, StageMark } from "./stageBlocking.ts";

const WAGON_MIN_X = -3.52;
const WAGON_MAX_X = 1.38;
export const WAGON_MIN_Z = -0.45;
export const WAGON_MAX_Z = 0.58;
const CABOOSE_MIN_X = -5.62;
const CABOOSE_MAX_X = -4.22;
const CABOOSE_MIN_Z = -0.42;
const CABOOSE_MAX_Z = 0.44;
export const WAGON_MAX_YAW = 0.32;
const MAX_LOCAL_DX = 0.42;
const MIN_RIDER_GAP = 0.98;
const MIN_GRUFF_GAP = 1.15;

const HORN_SWAP_IN_START = 68;
const HORN_SWAP_IN_END = 69.8;
const HORN_SWAP_OUT_START = 73.0;
const HORN_SWAP_OUT_END = 75.5;
const CUE_HORN_X = 1.14;
const CUE_HORN_Z = 0.44;
const CUE_HORN_YAW = 0.32;
const GRUFF_SWAP_X = -0.18;
const GRUFF_SWAP_Z = -0.22;

const FOUR_RIDER_MARKS: readonly (readonly [number, number])[] = [
  [-3.08, 0.32],
  [-1.82, 0.14],
  [-0.52, 0.36],
  [0.88, -0.14],
];

const CABOOSE_MARKS: readonly (readonly [number, number])[] = [
  [-4.52, 0.22],
  [-5.32, -0.14],
];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export interface WagonRideTarget {
  x: number;
  z: number;
  readonly reachHorn: boolean;
  readonly hornYaw: number;
  readonly laneIndex?: number;
  readonly isGruff?: boolean;
  readonly onCaboose?: boolean;
  readonly swapCrossing?: boolean;
  readonly swapActive?: boolean;
}

export function isCardboardHorseTitle(title: string): boolean {
  return /cardboard horse/i.test(title);
}

/** Staggered safe wagon-deck (idx 0..3) and trailing caboose (idx >= 4) base marks. */
export function computeWagonBaseMark(idx: number, count: number): { readonly x: number; readonly z: number } {
  if (idx >= 4) {
    const cab = CABOOSE_MARKS[idx - 4];
    if (cab) return { x: cab[0], z: cab[1] };
    return { x: lerp(CABOOSE_MAX_X - 0.15, CABOOSE_MIN_X + 0.15, 0.5), z: idx % 2 === 0 ? 0.22 : -0.14 };
  }
  if (count <= 1) return { x: -0.95, z: 0.42 };
  if (count === 2) return { x: lerp(-2.2, 0.4, idx), z: 0.42 };
  if (count === 4 || count >= 6) {
    const pair = FOUR_RIDER_MARKS[Math.min(3, Math.max(0, idx))]!;
    return { x: pair[0], z: pair[1] };
  }
  const u = idx / (Math.min(count, 4) - 1);
  return { x: lerp(-3.08, 0.88, u), z: idx % 2 === 0 ? 0.32 : -0.14 };
}

function hornSwapWeight(ctx?: RideContext): number {
  if (!ctx?.active || !/horn/i.test(ctx.sectionName)) return 0;
  if (ctx.beat < HORN_SWAP_IN_START || ctx.beat > HORN_SWAP_OUT_END) return 0;
  if (ctx.beat <= HORN_SWAP_OUT_START) {
    return smoothstep((ctx.beat - HORN_SWAP_IN_START) / (HORN_SWAP_IN_END - HORN_SWAP_IN_START));
  }
  return 1 - smoothstep((ctx.beat - HORN_SWAP_OUT_START) / (HORN_SWAP_OUT_END - HORN_SWAP_OUT_START));
}

/** Map proscenium blocking offset onto bounded wagon lanes, with the [horn break] Cue/Gruff swap. */
export function computeWagonRiderTarget(
  ride: { readonly x: number; readonly z: number },
  blocking: BlockingSample | undefined,
  mark: StageMark,
  singing: boolean,
  laneIndex?: number,
  actorId?: string,
  ctx?: RideContext,
): WagonRideTarget {
  if (laneIndex !== undefined && laneIndex >= 4) {
    const cx = clamp(ride.x, CABOOSE_MIN_X, CABOOSE_MAX_X);
    const cz = clamp(ride.z + (singing ? 0.05 : 0), CABOOSE_MIN_Z, CABOOSE_MAX_Z);
    return { x: cx, z: cz, reachHorn: false, hornYaw: 0, laneIndex, onCaboose: true };
  }
  const isGruff = actorId === "gruff" || laneIndex === 3;
  const isCue = actorId === "cue" || laneIndex === 2;
  const rawDx = blocking ? (blocking.x - mark.baseX) * 0.35 : 0;
  const rawDz = blocking ? (blocking.z - mark.baseZ) * 0.35 : 0;
  let x = clamp(ride.x + clamp(rawDx, -MAX_LOCAL_DX, MAX_LOCAL_DX), WAGON_MIN_X, WAGON_MAX_X);
  let z = clamp(ride.z + clamp(rawDz, -0.18, 0.18), WAGON_MIN_Z, WAGON_MAX_Z);
  if (singing) z = clamp(z + 0.08, WAGON_MIN_Z, WAGON_MAX_Z);

  const swapW = hornSwapWeight(ctx);
  let reachHorn = false;
  let hornYaw = 0;
  let swapCrossing = false;
  if (swapW > 0 && isCue) {
    x = clamp(lerp(x, CUE_HORN_X, swapW), WAGON_MIN_X, WAGON_MAX_X);
    z = clamp(lerp(z, CUE_HORN_Z, swapW), WAGON_MIN_Z, WAGON_MAX_Z);
    reachHorn = swapW > 0.15;
    hornYaw = CUE_HORN_YAW * swapW;
    swapCrossing = swapW > 0.05 && swapW < 0.95;
  } else if (swapW > 0 && isGruff) {
    x = clamp(lerp(x, GRUFF_SWAP_X, swapW), WAGON_MIN_X, WAGON_MAX_X);
    z = clamp(lerp(z, GRUFF_SWAP_Z, swapW), WAGON_MIN_Z, WAGON_MAX_Z);
    swapCrossing = swapW > 0.05 && swapW < 0.95;
  }
  return { x, z, reachHorn, hornYaw, laneIndex, isGruff, swapCrossing, swapActive: swapW > 0 };
}

/** Enforce strict order-preserving X separation across all wagon riders regardless of Z. */
export function separateWagonRiders(
  rows: readonly { readonly singing: boolean; readonly wagon?: WagonRideTarget }[],
): void {
  const active = rows.map((r) => r.wagon).filter((w): w is WagonRideTarget => Boolean(w) && !w!.onCaboose);
  if (active.length < 2) return;
  const anySwap = active.some((w) => w.swapActive);
  active.sort((a, b) => (anySwap ? a.x - b.x : (a.laneIndex ?? 0) - (b.laneIndex ?? 0)));

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < active.length - 1; i++) {
      const a = active[i]!;
      const b = active[i + 1]!;
      if (a.swapCrossing && b.swapCrossing) continue;
      const minGap = a.isGruff || b.isGruff ? MIN_GRUFF_GAP : MIN_RIDER_GAP;
      const gap = b.x - a.x;
      if (gap >= minGap) continue;
      const push = (minGap - gap) * 0.5;
      a.x = clamp(a.x - push, WAGON_MIN_X, WAGON_MAX_X);
      b.x = clamp(b.x + push, WAGON_MIN_X, WAGON_MAX_X);
    }
    for (let i = active.length - 2; i >= 0; i--) {
      const a = active[i]!;
      const b = active[i + 1]!;
      if (a.swapCrossing && b.swapCrossing) continue;
      const minGap = a.isGruff || b.isGruff ? MIN_GRUFF_GAP : MIN_RIDER_GAP;
      if (b.x - a.x < minGap) a.x = clamp(b.x - minGap, WAGON_MIN_X, WAGON_MAX_X);
    }
    for (let i = 0; i < active.length - 1; i++) {
      const a = active[i]!;
      const b = active[i + 1]!;
      if (a.swapCrossing && b.swapCrossing) continue;
      const minGap = a.isGruff || b.isGruff ? MIN_GRUFF_GAP : MIN_RIDER_GAP;
      if (b.x - a.x < minGap) b.x = clamp(a.x + minGap, WAGON_MIN_X, WAGON_MAX_X);
    }
  }
}
