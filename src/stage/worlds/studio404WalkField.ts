/**
 * Pure Three.js-free Law 9 Multi-Floor WalkField for Studio 404 (`B1` / `1F` / Riser / `2F`).
 *
 * Single source of truth shared between `studio404FullMap3D.ts` (geometry) and gameplay walking/camera:
 *  - `1F` (`Y = 0.00m`): Open Soundstage Deck (`LOC-01`), Walk-In Control Booth (`LOC-02`),
 *    Caretaker Bench (`LOC-04`), Walk-In Quiet Box (`LOC-09`), Launchpad (`ACT-01`),
 *    Front Apron (`ACT-02`), Scene Dock (`ACT-03`), Auditorium Aisles (`LOC-05`), Grand Lobby (`LOC-06`).
 *  - `LOC-03` Oak Drum Riser (`Y = 0.28m`): Open climbable front + left/right/rear step ramps (ZERO invisible wall at `z = -2.44`).
 *  - Open 2F Stepped-Stringer Oak Staircase (`X: 4.55..5.65`, `Z: +2.6 -> -2.8`, `Y: 0.00m -> 3.48m`)
 *    connecting `1F` seamlessly to `LOC-10` 2F Catwalk Ring & `LOC-07` Club 404 (`Y = 3.48m`).
 *  - Open B1 Spark Pit Hatch Steps (`X: 2.85..4.15`, `Z: +1.55 -> -0.15`, `Y: 0.00m -> -0.86m`)
 *    connecting `1F` seamlessly to `LOC-08` Spark Pit & `LOC-11` Deep Stacks (`Y = -0.86m`).
 *
 * Uses `curY` vertical hysteresis so walking under the 2F catwalk or over the B1 vault stays cleanly on `1F`
 * while entering the stairs/hatch transitions continuously across levels.
 */

export type Studio404WalkLevel = "B1" | "1F" | "2F";

export type Studio404WalkSurfaceId =
  | "floor-1f"
  | "riser"
  | "stairs-2f"
  | "catwalk-2f"
  | "club-2f"
  | "stairs-b1"
  | "vault-b1"
  | "booth-1f"
  | "quiet-box-1f"
  | "auditorium-1f"
  | "orchestra-1f"
  | "stairs-stage"
  | "lobby-1f";

export interface Studio404WalkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface Studio404WalkObstacle {
  readonly id: string;
  readonly kind: "box" | "circle";
  readonly level: Studio404WalkLevel;
  readonly minY: number;
  readonly maxY: number;
  readonly label: string;
  readonly minX?: number;
  readonly maxX?: number;
  readonly minZ?: number;
  readonly maxZ?: number;
  readonly x?: number;
  readonly z?: number;
  readonly radius?: number;
}

export interface Studio404WalkSample {
  readonly y: number;
  readonly normalX: number;
  readonly normalY: number;
  readonly normalZ: number;
  readonly level: Studio404WalkLevel;
  readonly surfaceId: Studio404WalkSurfaceId;
}

export interface Studio404WalkOptions {
  readonly showRiser?: boolean;
  readonly riserWidth?: number;
  readonly riserTopY?: number;
  readonly actorRadius?: number;
  readonly ignoreObstacles?: boolean;
}

export interface Studio404SpaceSpawn {
  readonly id: string;
  readonly level: Studio404WalkLevel;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facingYaw: number;
}

export const STUDIO_404_FLOOR_1F_Y = 0.0;
export const STUDIO_404_RISER_TOP_Y = 0.28;
export const STUDIO_404_FLOOR_2F_Y = 3.48;
export const STUDIO_404_FLOOR_B1_Y = -0.86;

/** Raised proscenium stage plinth: stage deck is `Y = 0.00m` for `z <= STUDIO_404_STAGE_FRONT_Z`; house floor is 0.86m lower. */
export const STUDIO_404_STAGE_FRONT_Z = 2.45;
export const STUDIO_404_HOUSE_FRONT_Y = -0.86;
export const STUDIO_404_HOUSE_BACK_Y = -0.36;
export const STUDIO_404_RAKE_Z0 = 3.4;
export const STUDIO_404_RAKE_Z1 = 7.6;

/** Lower house floor height (orchestra aisle -> raked 404-seat fan -> Grand Lobby). */
export function studio404HouseHeightAt(z: number): number {
  const t = Math.min(1, Math.max(0, (z - STUDIO_404_RAKE_Z0) / (STUDIO_404_RAKE_Z1 - STUDIO_404_RAKE_Z0)));
  return STUDIO_404_HOUSE_FRONT_Y + (STUDIO_404_HOUSE_BACK_Y - STUDIO_404_HOUSE_FRONT_Y) * t;
}

export const STUDIO_404_WALK_BOUNDS: Studio404WalkBounds = {
  minX: -6.4,
  maxX: 6.4,
  minZ: -4.6,
  maxZ: 11.2,
};

/** Exact shared geometric footprints so 3D architecture & Law 9 WalkField match 1:1. */
export const STUDIO_404_GEOM = {
  riser: {
    centerZ: -1.38,
    halfD: 0.72, // Z: -2.10..-0.66
    defaultHalfW: 2.4, // X: -2.4..+2.4
    frontRampDepth: 0.42, // Z: -0.66..-0.24
    sideRampWidth: 0.35, // |X|: 2.4..2.75
    rearRampDepth: 0.28, // Z: -2.38..-2.10
  },
  stairs2F: {
    minX: 4.55,
    maxX: 5.65,
    zBottom: 1.6,
    zTop: -2.8,
    yBottom: STUDIO_404_FLOOR_1F_Y,
    yTop: STUDIO_404_FLOOR_2F_Y,
  },
  catwalk2F: {
    rear: { minX: -5.6, maxX: 5.6, minZ: -4.2, maxZ: -3.0 },
    west: { minX: -5.6, maxX: -4.6, minZ: -3.6, maxZ: -0.8 },
    east: { minX: 4.55, maxX: 5.85, minZ: -4.2, maxZ: -1.2 },
    club404: { minX: 3.6, maxX: 6.2, minZ: -4.4, maxZ: -2.2 },
  },
  /** Flanking open timber stairs walking OFF the raised stage onto the orchestra floor. */
  stageStairs: {
    left: { minX: -5.3, maxX: -4.2 },
    right: { minX: 4.3, maxX: 5.3 },
    zTop: 2.45,
    zBottom: 3.35,
  },
  stairsB1: {
    minX: 2.85,
    maxX: 4.15,
    zTop: 1.55, // 1F entry lip
    zBottom: -0.15, // B1 floor arrival
    yTop: STUDIO_404_FLOOR_1F_Y,
    yBottom: STUDIO_404_FLOOR_B1_Y,
  },
  vaultB1: {
    sparkPit: { minX: 2.2, maxX: 4.6, minZ: -1.8, maxZ: 1.4 },
    corridor: { minX: 1.2, maxX: 3.3, minZ: -3.6, maxZ: -1.2 },
    deepStacks: { minX: -3.2, maxX: 2.8, minZ: -4.4, maxZ: -2.4 },
  },
  booth1F: {
    minX: -6.1,
    maxX: -3.7,
    minZ: -2.6,
    maxZ: -0.5,
  },
  quietBox1F: {
    minX: -6.1,
    maxX: -4.2,
    minZ: -4.3,
    maxZ: -2.6,
  },
} as const;

/** Floor-aware solid colliders (thin wall segments & seat banks; zero invisible wall behind riser!). */
export const STUDIO_404_OBSTACLES: readonly Studio404WalkObstacle[] = [
  // LOC-03 Rear CRT Monitor Wall (behind open walk lane at z = -2.44..-3.05!)
  {
    id: "loc03-crt-wall-back",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 3.3,
    minX: -2.35,
    maxX: 2.35,
    minZ: -3.75,
    maxZ: -3.22,
    label: "LOC-03 4-Bay CRT Wall",
  },
  // LOC-02 Control Booth boxFold closed walls (leaving open doorway facing stage at X = -3.7, Z = -1.65..-0.50!)
  {
    id: "loc02-booth-back-wall",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 3.3,
    minX: -6.18,
    maxX: -3.72,
    minZ: -2.72,
    maxZ: -2.55,
    label: "LOC-02 Control Booth Rear Wall",
  },
  {
    id: "loc02-booth-west-wall",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 3.3,
    minX: -6.22,
    maxX: -6.05,
    minZ: -2.65,
    maxZ: -0.48,
    label: "LOC-02 Control Booth Outer Wall",
  },
  {
    id: "loc02-booth-window-pier",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 3.3,
    minX: -3.78,
    maxX: -3.62,
    minZ: -2.62,
    maxZ: -1.78,
    label: "LOC-02 Control Booth Window Wall",
  },
  // LOC-09 Quiet Box 3-sided acoustic gobo booth (open doorway at X = -4.2, Z = -3.75..-2.65!)
  {
    id: "loc09-gobo-north",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 2.4,
    minX: -6.18,
    maxX: -4.22,
    minZ: -4.42,
    maxZ: -4.26,
    label: "LOC-09 Quiet Box Rear Gobo",
  },
  {
    id: "loc09-gobo-west",
    kind: "box",
    level: "1F",
    minY: -0.2,
    maxY: 2.4,
    minX: -6.22,
    maxX: -6.06,
    minZ: -4.35,
    maxZ: -2.62,
    label: "LOC-09 Quiet Box West Gobo",
  },
  // LOC-05 Auditorium left & right terraced seat banks (center aisle X: -1.6..+1.6 & side aisles |X| > 5.15 stay wide open!)
  {
    id: "loc05-seats-left",
    kind: "box",
    level: "1F",
    minY: -1.2,
    maxY: -0.05,
    minX: -4.95,
    maxX: -1.72,
    minZ: 3.78,
    maxZ: 7.2,
    label: "LOC-05 Auditorium West Seat Bank",
  },
  {
    id: "loc05-seats-right",
    kind: "box",
    level: "1F",
    minY: -1.2,
    maxY: -0.05,
    minX: 1.72,
    maxX: 4.95,
    minZ: 3.78,
    maxZ: 7.2,
    label: "LOC-05 Auditorium East Seat Bank",
  },
  // LOC-06 Art-Deco Box Office counter (left lobby wing)
  {
    id: "loc06-box-office-counter",
    kind: "box",
    level: "1F",
    minY: -1.2,
    maxY: -0.05,
    minX: -4.25,
    maxX: -2.95,
    minZ: 8.95,
    maxZ: 10.25,
    label: "LOC-06 Box Office 404 Counter",
  },
  // LOC-07 2F Club 404 rear road-case stack (keeps 2F sanctuary deck open in front of cases)
  {
    id: "loc07-road-case-wall",
    kind: "box",
    level: "2F",
    minY: 3.2,
    maxY: 5.4,
    minX: 3.9,
    maxX: 6.15,
    minZ: -4.45,
    maxZ: -3.95,
    label: "LOC-07 Road-Case Sanctuary Backwall",
  },
  // LOC-11 B1 Archive Rack (back of Deep Stacks vault)
  {
    id: "loc11-archive-rack-back",
    kind: "box",
    level: "B1",
    minY: -1.1,
    maxY: 0.4,
    minX: -2.85,
    maxX: -0.45,
    minZ: -4.42,
    maxZ: -3.92,
    label: "LOC-11 Rolling Archive Stack",
  },
];

/** Exact walkable spawns for all 15 Studio 404 spaces on their true B1 / 1F / 2F elevations. */
export const STUDIO_404_SPACE_SPAWNS: Readonly<Record<string, Studio404SpaceSpawn>> = {
  "LOC-01": { id: "LOC-01", level: "1F", x: 0, y: 0, z: 0.85, facingYaw: 0 },
  "LOC-02": { id: "LOC-02", level: "1F", x: -3.55, y: 0, z: -1.05, facingYaw: -Math.PI * 0.42 },
  "LOC-03": { id: "LOC-03", level: "1F", x: 0, y: STUDIO_404_RISER_TOP_Y, z: -1.38, facingYaw: 0 },
  "LOC-04": { id: "LOC-04", level: "1F", x: 4.1, y: 0, z: -1.15, facingYaw: -Math.PI * 0.35 },
  "LOC-05": { id: "LOC-05", level: "1F", x: 0, y: studio404HouseHeightAt(5.2), z: 5.2, facingYaw: Math.PI },
  "LOC-06": { id: "LOC-06", level: "1F", x: 0, y: STUDIO_404_HOUSE_BACK_Y, z: 9.4, facingYaw: Math.PI },
  "LOC-07": { id: "LOC-07", level: "2F", x: 4.85, y: STUDIO_404_FLOOR_2F_Y, z: -3.1, facingYaw: -0.35 },
  "LOC-08": { id: "LOC-08", level: "B1", x: 3.45, y: STUDIO_404_FLOOR_B1_Y, z: -0.85, facingYaw: -0.45 },
  "LOC-09": { id: "LOC-09", level: "1F", x: -5.1, y: 0, z: -3.35, facingYaw: 0.55 },
  "LOC-10": { id: "LOC-10", level: "2F", x: 0, y: STUDIO_404_FLOOR_2F_Y, z: -3.55, facingYaw: 0 },
  "LOC-11": { id: "LOC-11", level: "B1", x: -0.65, y: STUDIO_404_FLOOR_B1_Y, z: -3.25, facingYaw: 0.25 },
  "ACT-01": { id: "ACT-01", level: "1F", x: -3.85, y: 0, z: 1.5, facingYaw: 0.35 },
  "ACT-02": { id: "ACT-02", level: "1F", x: 0, y: 0, z: 2.38, facingYaw: 0 },
  "ACT-03": { id: "ACT-03", level: "1F", x: 6.0, y: 0, z: 0.7, facingYaw: -0.35 },
  "ACT-04": { id: "ACT-04", level: "1F", x: 0, y: 0, z: 0.98, facingYaw: 0 },
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

interface Rect2D {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const inRect = (x: number, z: number, r: Rect2D, margin = 0): boolean =>
  x >= r.minX - margin && x <= r.maxX + margin && z >= r.minZ - margin && z <= r.maxZ + margin;

function in2FDeck(x: number, z: number, margin = 0): boolean {
  const c = STUDIO_404_GEOM.catwalk2F;
  return (
    inRect(x, z, c.rear, margin) ||
    inRect(x, z, c.west, margin) ||
    inRect(x, z, c.east, margin) ||
    inRect(x, z, c.club404, margin)
  );
}

function in2FStairs(x: number, z: number, margin = 0): boolean {
  const s = STUDIO_404_GEOM.stairs2F;
  return x >= s.minX - margin && x <= s.maxX + margin && z >= s.zTop - margin && z <= s.zBottom + margin;
}

function stair2FHeightAtZ(z: number): number {
  const s = STUDIO_404_GEOM.stairs2F;
  const t = clamp((s.zBottom - z) / (s.zBottom - s.zTop), 0, 1);
  return s.yBottom + (s.yTop - s.yBottom) * t;
}

function inB1Vault(x: number, z: number, margin = 0): boolean {
  const v = STUDIO_404_GEOM.vaultB1;
  return (
    inRect(x, z, v.sparkPit, margin) ||
    inRect(x, z, v.corridor, margin) ||
    inRect(x, z, v.deepStacks, margin)
  );
}

function inB1Stairs(x: number, z: number, margin = 0): boolean {
  const s = STUDIO_404_GEOM.stairsB1;
  return x >= s.minX - margin && x <= s.maxX + margin && z >= s.zBottom - margin && z <= s.zTop + margin;
}

function stairB1HeightAtZ(z: number): number {
  const s = STUDIO_404_GEOM.stairsB1;
  const t = clamp((s.zTop - z) / (s.zTop - s.zBottom), 0, 1);
  return s.yTop + (s.yBottom - s.yTop) * t;
}

function inStageStairs(x: number, z: number, margin = 0): boolean {
  const s = STUDIO_404_GEOM.stageStairs;
  const inX =
    (x >= s.left.minX - margin && x <= s.left.maxX + margin) ||
    (x >= s.right.minX - margin && x <= s.right.maxX + margin);
  return inX && z >= s.zTop - margin && z <= s.zBottom + margin;
}

function stageStairHeightAtZ(z: number): number {
  const s = STUDIO_404_GEOM.stageStairs;
  const t = clamp((z - s.zTop) / (s.zBottom - s.zTop), 0, 1);
  return STUDIO_404_HOUSE_FRONT_Y * t;
}

function nearestPointInRects(x: number, z: number, rects: readonly Rect2D[]): { x: number; z: number } {
  let bestX = x;
  let bestZ = z;
  let bestDistSq = Infinity;
  for (const r of rects) {
    const cx = clamp(x, r.minX, r.maxX);
    const cz = clamp(z, r.minZ, r.maxZ);
    const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = cx;
      bestZ = cz;
    }
  }
  return { x: bestX, z: bestZ };
}

function sampleRiser1F(x: number, z: number, opts?: Studio404WalkOptions): Studio404WalkSample | null {
  if (opts?.showRiser === false) return null;
  const topY = opts?.riserTopY ?? STUDIO_404_RISER_TOP_Y;
  const halfW = opts?.riserWidth !== undefined ? opts.riserWidth * 0.5 : STUDIO_404_GEOM.riser.defaultHalfW;
  const minZ = STUDIO_404_GEOM.riser.centerZ - STUDIO_404_GEOM.riser.halfD; // -2.10
  const maxZ = STUDIO_404_GEOM.riser.centerZ + STUDIO_404_GEOM.riser.halfD; // -0.66
  const frontDepth = STUDIO_404_GEOM.riser.frontRampDepth; // 0.42 -> Z: -0.66..-0.24
  const sideW = STUDIO_404_GEOM.riser.sideRampWidth; // 0.35 -> |X|: 2.4..2.75
  const rearDepth = STUDIO_404_GEOM.riser.rearRampDepth; // 0.28 -> Z: -2.38..-2.10

  // Flat oak riser deck
  if (Math.abs(x) <= halfW && z >= minZ && z <= maxZ) {
    return { y: topY, normalX: 0, normalY: 1, normalZ: 0, level: "1F", surfaceId: "riser" };
  }

  // Front open step-up ramp (Z: -0.66..-0.24)
  if (Math.abs(x) <= halfW && z > maxZ && z <= maxZ + frontDepth) {
    const t = 1 - (z - maxZ) / frontDepth;
    const slope = topY / frontDepth;
    const inv = 1 / Math.hypot(1, slope);
    return {
      y: topY * t,
      normalX: 0,
      normalY: inv,
      normalZ: slope * inv,
      level: "1F",
      surfaceId: "riser",
    };
  }

  // Left & right open side step-up ramps (|X|: 2.4..2.75)
  if (Math.abs(x) > halfW && Math.abs(x) <= halfW + sideW && z >= minZ && z <= maxZ) {
    const t = 1 - (Math.abs(x) - halfW) / sideW;
    const slope = topY / sideW;
    const inv = 1 / Math.hypot(1, slope);
    return {
      y: topY * t,
      normalX: Math.sign(x) * slope * inv,
      normalY: inv,
      normalZ: 0,
      level: "1F",
      surfaceId: "riser",
    };
  }

  // Rear open step-down ramp (Z: -2.38..-2.10) — zero invisible collider at z = -2.44!
  if (Math.abs(x) <= halfW && z < minZ && z >= minZ - rearDepth) {
    const t = 1 - (minZ - z) / rearDepth;
    const slope = topY / rearDepth;
    const inv = 1 / Math.hypot(1, slope);
    return {
      y: topY * t,
      normalX: 0,
      normalY: inv,
      normalZ: -slope * inv,
      level: "1F",
      surfaceId: "riser",
    };
  }

  // Smooth corner blends between front/rear and left/right ramps so diagonal climbing never hitches
  if (Math.abs(x) > halfW && Math.abs(x) <= halfW + sideW) {
    const tx = 1 - (Math.abs(x) - halfW) / sideW;
    if (z > maxZ && z <= maxZ + frontDepth) {
      const tz = 1 - (z - maxZ) / frontDepth;
      return { y: topY * Math.min(tx, tz), normalX: 0, normalY: 1, normalZ: 0, level: "1F", surfaceId: "riser" };
    }
    if (z < minZ && z >= minZ - rearDepth) {
      const tz = 1 - (minZ - z) / rearDepth;
      return { y: topY * Math.min(tx, tz), normalX: 0, normalY: 1, normalZ: 0, level: "1F", surfaceId: "riser" };
    }
  }

  return null;
}

function classify1FSurfaceId(x: number, z: number): Studio404WalkSurfaceId {
  if (z >= 7.55) return "lobby-1f";
  if (z >= STUDIO_404_RAKE_Z0) return "auditorium-1f";
  if (z > STUDIO_404_STAGE_FRONT_Z) return "orchestra-1f";
  if (inRect(x, z, STUDIO_404_GEOM.booth1F)) return "booth-1f";
  if (inRect(x, z, STUDIO_404_GEOM.quietBox1F)) return "quiet-box-1f";
  return "floor-1f";
}

/**
 * Samples the continuous Law 9 multi-floor surface height, normal, floor level, and surface ID at `(x, z)`
 * using vertical `curY` hysteresis so 1F, 2F catwalks/Club 404, and B1 Spark Pit/Deep Stacks never conflict.
 */
export function studio404SurfaceAt(
  x: number,
  z: number,
  curY = 0,
  opts?: Studio404WalkOptions,
): Studio404WalkSample {
  const safeCurY = Number.isFinite(curY) ? curY : 0;

  // 1. Open 2F Oak Staircase (`1F 0.0m` <-> `2F 3.48m`) with vertical hysteresis
  if (in2FStairs(x, z, 0.08)) {
    const stairY = stair2FHeightAtZ(z);
    // Engage stairs if actor's curY is within step-catch tolerance of stairY (prevents snapping up when walking underneath!)
    const catchBand = 0.88;
    if (Math.abs(stairY - safeCurY) <= catchBand || (safeCurY >= 2.55 && z <= STUDIO_404_GEOM.stairs2F.zTop + 0.9)) {
      const slope =
        (STUDIO_404_GEOM.stairs2F.yTop - STUDIO_404_GEOM.stairs2F.yBottom) /
        (STUDIO_404_GEOM.stairs2F.zBottom - STUDIO_404_GEOM.stairs2F.zTop);
      const inv = 1 / Math.hypot(1, slope);
      return {
        y: stairY,
        normalX: 0,
        normalY: inv,
        normalZ: slope * inv,
        level: stairY >= 1.9 ? "2F" : "1F",
        surfaceId: "stairs-2f",
      };
    }
  }

  // 2. 2F Catwalk Ring & Club 404 (`Y = 3.48m`) — active when actor is elevated (`curY >= 1.9m`)
  if (safeCurY >= 1.9 && in2FDeck(x, z, 0.14)) {
    const isClub = inRect(x, z, STUDIO_404_GEOM.catwalk2F.club404, 0.08);
    return {
      y: STUDIO_404_FLOOR_2F_Y,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      level: "2F",
      surfaceId: isClub ? "club-2f" : "catwalk-2f",
    };
  }

  // 3. Open B1 Spark Pit Hatch Steps (`1F 0.0m` <-> `B1 -0.86m`) with vertical hysteresis
  if (inB1Stairs(x, z, 0.08)) {
    const rampY = stairB1HeightAtZ(z);
    // From 1F, only catch at the downstage hatch entry lip (z >= zTop - 0.25) so walking stage-right
    // across LOC-01 toward LOC-04 never drops into LOC-08; once descending/on B1, stay on the ramp.
    const from1FLip = safeCurY > -0.04 && z >= STUDIO_404_GEOM.stairsB1.zTop - 0.25 && Math.abs(rampY - safeCurY) <= 0.18;
    const fromB1OrRamp = safeCurY <= -0.04 && z <= STUDIO_404_GEOM.stairsB1.zTop + 0.15;
    if (from1FLip || fromB1OrRamp) {
      const slope =
        (STUDIO_404_GEOM.stairsB1.yTop - STUDIO_404_GEOM.stairsB1.yBottom) /
        (STUDIO_404_GEOM.stairsB1.zTop - STUDIO_404_GEOM.stairsB1.zBottom);
      const inv = 1 / Math.hypot(1, slope);
      return {
        y: rampY,
        normalX: 0,
        normalY: inv,
        normalZ: -slope * inv,
        level: rampY <= -0.35 ? "B1" : "1F",
        surfaceId: "stairs-b1",
      };
    }
  }

  // 4. B1 Sub-Stage Spark Pit & Deep Stacks Vault (`Y = -0.86m`) — active when actor is subterranean (`curY <= -0.40m`)
  if (safeCurY <= -0.4 && inB1Vault(x, z, 0.14)) {
    return {
      y: STUDIO_404_FLOOR_B1_Y,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      level: "B1",
      surfaceId: "vault-b1",
    };
  }

  // 4b. Flanking open timber stage stairs (stage `0.0m` <-> orchestra `-0.86m`)
  if (inStageStairs(x, z, 0.04)) {
    const y = stageStairHeightAtZ(z);
    if (Math.abs(y - safeCurY) <= 0.6) {
      const slope = -STUDIO_404_HOUSE_FRONT_Y / (STUDIO_404_GEOM.stageStairs.zBottom - STUDIO_404_GEOM.stageStairs.zTop);
      const inv = 1 / Math.hypot(1, slope);
      return {
        y,
        normalX: 0,
        normalY: inv,
        normalZ: -slope * inv,
        level: "1F",
        surfaceId: "stairs-stage",
      };
    }
  }

  // 5. 1F Climbable Oak Drum Riser (`Y = 0.28m`) + open 4-side step ramps
  const riser = sampleRiser1F(x, z, opts);
  if (riser) return riser;

  // 6. Raised stage deck (`Y = 0.00m`) vs lower house floor (orchestra -> raked fan -> Grand Lobby)
  return {
    y: z > STUDIO_404_STAGE_FRONT_Z ? studio404HouseHeightAt(z) : STUDIO_404_FLOOR_1F_Y,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    level: "1F",
    surfaceId: classify1FSurfaceId(x, z),
  };
}

/** Convenience scalar height accessor matching Law 9 `WalkField` contract (`heightAt(x, z, curY)`). */
export function studio404HeightAt(
  x: number,
  z: number,
  curY = 0,
  opts?: Studio404WalkOptions,
): number {
  return studio404SurfaceAt(x, z, curY, opts).y;
}

function pushOutOfObstacle(
  pt: { x: number; z: number },
  obs: Studio404WalkObstacle,
  pad: number,
): void {
  if (obs.kind === "circle") {
    const cx = obs.x ?? 0;
    const cz = obs.z ?? 0;
    const minR = (obs.radius ?? 0.5) + pad;
    const dx = pt.x - cx;
    const dz = pt.z - cz;
    const d = Math.hypot(dx, dz);
    if (d >= minR) return;
    if (d < 1e-4) {
      pt.x = cx + minR;
      return;
    }
    const s = minR / d;
    pt.x = cx + dx * s;
    pt.z = cz + dz * s;
    return;
  }

  const bx0 = (obs.minX ?? 0) - pad;
  const bx1 = (obs.maxX ?? 0) + pad;
  const bz0 = (obs.minZ ?? 0) - pad;
  const bz1 = (obs.maxZ ?? 0) + pad;
  if (pt.x <= bx0 || pt.x >= bx1 || pt.z <= bz0 || pt.z >= bz1) return;
  const dl = pt.x - bx0;
  const dr = bx1 - pt.x;
  const dt = pt.z - bz0;
  const db = bz1 - pt.z;
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) pt.x = bx0;
  else if (m === dr) pt.x = bx1;
  else if (m === dt) pt.z = bz0;
  else pt.z = bz1;
}

/**
 * Resolves a continuous multi-floor walk step across Studio 404 (`B1` / `1F` / Riser / `2F`),
 * enforcing outer bounds, 2F balcony railings, B1 vault walls, and floor-level obstacles
 * without any `y = 0` clamping!
 */
export function resolveStudio404WalkPosition(
  x: number,
  z: number,
  curY = 0,
  opts?: Studio404WalkOptions,
): {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly surface: Studio404WalkSample;
} {
  const safeCurY = Number.isFinite(curY) ? curY : 0;
  const radius = opts?.actorRadius ?? 0.28;
  const pt = {
    x: clamp(Number.isFinite(x) ? x : 0, STUDIO_404_WALK_BOUNDS.minX, STUDIO_404_WALK_BOUNDS.maxX),
    z: clamp(Number.isFinite(z) ? z : 1.0, STUDIO_404_WALK_BOUNDS.minZ, STUDIO_404_WALK_BOUNDS.maxZ),
  };

  // Level-specific containment so actors on 2F stay inside catwalk railings (exit via stairs)
  // and actors in B1 stay inside vault walls (exit via Spark Pit steps)
  if (safeCurY >= 2.2) {
    const onStairUpper = in2FStairs(pt.x, pt.z, 0.08) && stair2FHeightAtZ(pt.z) >= safeCurY - 0.9;
    if (!in2FDeck(pt.x, pt.z, 0.04) && !onStairUpper) {
      const c = STUDIO_404_GEOM.catwalk2F;
      const clamped = nearestPointInRects(pt.x, pt.z, [
        c.rear,
        c.west,
        c.east,
        c.club404,
        {
          minX: STUDIO_404_GEOM.stairs2F.minX,
          maxX: STUDIO_404_GEOM.stairs2F.maxX,
          minZ: STUDIO_404_GEOM.stairs2F.zTop,
          maxZ: STUDIO_404_GEOM.stairs2F.zBottom,
        },
      ]);
      pt.x = clamped.x;
      pt.z = clamped.z;
    }
  } else if (safeCurY <= -0.45 && (pt.z >= 1.65 || inStageStairs(pt.x, pt.z, 0.06))) {
    // Lower house floor: the 0.86m plinth face blocks the orchestra from the sub-stage except via the stage stairs
    if (!inStageStairs(pt.x, pt.z, 0.06)) pt.z = Math.max(pt.z, STUDIO_404_STAGE_FRONT_Z + 0.03);
  } else if (safeCurY > -0.2 && pt.z > STUDIO_404_STAGE_FRONT_Z && !inStageStairs(pt.x, pt.z, 0.06)) {
    // Raised stage lip: crisp 0.86m drop, only the flanking stairs lead down
    pt.z = STUDIO_404_STAGE_FRONT_Z - 0.03;
  } else if (safeCurY <= -0.45) {
    const onB1Stair = inB1Stairs(pt.x, pt.z, 0.08);
    if (!inB1Vault(pt.x, pt.z, 0.04) && !onB1Stair) {
      const v = STUDIO_404_GEOM.vaultB1;
      const clamped = nearestPointInRects(pt.x, pt.z, [
        v.sparkPit,
        v.corridor,
        v.deepStacks,
        {
          minX: STUDIO_404_GEOM.stairsB1.minX,
          maxX: STUDIO_404_GEOM.stairsB1.maxX,
          minZ: STUDIO_404_GEOM.stairsB1.zBottom,
          maxZ: STUDIO_404_GEOM.stairsB1.zTop,
        },
      ]);
      pt.x = clamped.x;
      pt.z = clamped.z;
    }
  }

  // Apply floor-aware solid obstacles (only those overlapping the actor's active Y elevation)
  if (!opts?.ignoreObstacles) {
    for (let pass = 0; pass < 2; pass++) {
      for (const obs of STUDIO_404_OBSTACLES) {
        if (safeCurY < obs.minY || safeCurY > obs.maxY) continue;
        pushOutOfObstacle(pt, obs, radius);
      }
      pt.x = clamp(pt.x, STUDIO_404_WALK_BOUNDS.minX, STUDIO_404_WALK_BOUNDS.maxX);
      pt.z = clamp(pt.z, STUDIO_404_WALK_BOUNDS.minZ, STUDIO_404_WALK_BOUNDS.maxZ);
    }
  }

  const surface = studio404SurfaceAt(pt.x, pt.z, safeCurY, opts);
  return {
    x: pt.x,
    y: Number.isFinite(surface.y) ? surface.y : 0,
    z: pt.z,
    surface,
  };
}
