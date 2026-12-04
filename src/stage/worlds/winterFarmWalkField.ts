/**
 * Pure Three.js-free Canonical 16-Zone Old MacDonald Winter Farm WalkField & Heightfield.
 *
 * ONE source of truth: `public/worlds/winter-farm/farm-du-map.json` (DU map, `1.00H = 100 DU`,
 * `stageMetersPer100DU = 1.8`). Zones, buildings, fences & gates, roads, hill, pond, stream, bridge and
 * forest bands are all derived from that JSON here; `winterFarmWorld3D.ts`, `mapLocations.ts` and
 * `tools/render-farm-du-blueprint.mjs` read the same data.
 *
 * Child Safety Lock (D-7 / D-8): the Zone 14 pond is enclosed by a continuous `0.55H` fence AND a solid
 * walk collider; the icy stream is blocked everywhere except the arched wooden footbridge.
 */
import farmMapJson from "../../../public/worlds/winter-farm/farm-du-map.json";

export interface FarmZoneSummary {
  readonly id: string;
  readonly zoneNumber: number;
  readonly name: string;
  readonly centerM: readonly [number, number, number];
  readonly spawnM: readonly [number, number, number];
  readonly radiusM: number;
}

export interface FarmWalkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type FarmObstacleCollider =
  | {
      readonly id: string;
      readonly kind: "circle";
      readonly x: number;
      readonly z: number;
      readonly radius: number;
      readonly label: string;
    }
  | {
      readonly id: string;
      readonly kind: "box";
      readonly minX: number;
      readonly maxX: number;
      readonly minZ: number;
      readonly maxZ: number;
      readonly label: string;
    };

export interface FarmSurfaceSample {
  readonly y: number;
  readonly normalX: number;
  readonly normalY: number;
  readonly normalZ: number;
  readonly surfaceId: "floor";
}

export interface FarmWalkResolution {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly clamped: boolean;
  readonly blockedByPondSafety: boolean;
  readonly onBridge: boolean;
  readonly zone: FarmZoneSummary;
}

export interface FarmFenceWallSegment {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly label: string;
}

export interface FarmFenceRun {
  readonly fenceId: string;
  readonly zone: number;
  readonly pts: readonly (readonly [number, number])[];
}

export interface FarmGate {
  readonly fenceId: string;
  readonly zone: number;
  readonly x: number;
  readonly z: number;
  /** Three.js `rotation.y` that points the leaf's local +X from the hinge across the gap. */
  readonly yaw: number;
  readonly width: number;
  readonly open: number;
}

export interface FarmYard {
  readonly id: string;
  readonly zone: number;
  readonly label: string;
  readonly shape: "rect" | "ellipse";
  readonly center: readonly [number, number];
  readonly w: number;
  readonly d: number;
  readonly areaM2: number;
  readonly minAreaM2: number;
}

export interface FarmPatch {
  readonly id: string;
  readonly zone: number;
  readonly kind: "rect" | "ellipse" | "court" | "diamond";
  readonly center: readonly [number, number];
  readonly w: number;
  readonly d: number;
  readonly rot: number;
  readonly fill: string;
}

export interface FarmRoad {
  readonly id: string;
  readonly widthM: number;
  readonly points: readonly (readonly [number, number])[];
}

export interface FarmForestBand {
  readonly id: string;
  readonly zone: number;
  readonly rect: readonly [number, number, number, number];
  readonly pines: number;
  readonly birches: number;
  readonly minSpacing: number;
}

export const FARM_MAP = farmMapJson;

// ── Canonical scale (1.00H = 100 DU) ──
export const FARM_H_M: number = farmMapJson.scale.metersPerH;
export const FARM_DU_PER_H = farmMapJson.scale.duPerH;
export const duToFarmMeters = (du: number): number => (du / FARM_DU_PER_H) * FARM_H_M;

export const FARM_HEIGHTS_M = {
  signboardMount: duToFarmMeters(farmMapJson.heightsDU.signboardMount),
  doorLintel: duToFarmMeters(farmMapJson.heightsDU.doorLintel),
  cabinDoor: duToFarmMeters(farmMapJson.heightsDU.cabinDoor),
  fence: duToFarmMeters(farmMapJson.heightsDU.fence),
  gate: duToFarmMeters(farmMapJson.heightsDU.gate),
  mailbox: duToFarmMeters(farmMapJson.heightsDU.mailbox),
  picnicTable: duToFarmMeters(farmMapJson.heightsDU.picnicTable),
  bridgeArch: duToFarmMeters(farmMapJson.heightsDU.bridgeArch),
  hillElevation: duToFarmMeters(farmMapJson.heightsDU.hillElevation),
} as const;

export const FARM_WALK_BOUNDS: FarmWalkBounds = farmMapJson.footprint.walkBounds;
export const FARM_GROUND_SIZE_M = farmMapJson.footprint.groundSizeM as unknown as readonly [number, number];
export const FARM_GROUND_CENTER_M = farmMapJson.footprint.groundCenterM as unknown as readonly [number, number];

// ── Hill (Zone 06) ──
const HILL = farmMapJson.hill;
export const BELL_HILL_CENTER_X = HILL.centerM[0];
export const BELL_HILL_CENTER_Z = HILL.centerM[1];
export const BELL_HILL_SUMMIT_Y = duToFarmMeters(HILL.summitDU);
export const FARM_HILL_PATH_POINTS = HILL.pathPointsM as unknown as readonly (readonly [number, number])[];

// ── Pond / stream / bridge (Zone 14) ──
const POND = farmMapJson.pond;
export const POND_CENTER_X = POND.centerM[0];
export const POND_CENTER_Z = POND.centerM[1];
export const POND_ICE_RX = POND.iceRx;
export const POND_ICE_RZ = POND.iceRz;
export const POND_FENCE_RX = POND.fenceRx;
export const POND_FENCE_RZ = POND.fenceRz;
export const POND_SAFETY_RX = POND.safetyRx;
export const POND_SAFETY_RZ = POND.safetyRz;

export const FARM_STREAM_POINTS = farmMapJson.stream.points as unknown as readonly (readonly [number, number])[];
export const FARM_STREAM_HALF_WIDTH = farmMapJson.stream.halfWidthM;

export const BRIDGE_CENTER_X = farmMapJson.bridge.centerM[0];
export const BRIDGE_CENTER_Z = farmMapJson.bridge.centerM[1];
export const BRIDGE_HALF_SPAN_X = farmMapJson.bridge.halfSpanX;
export const BRIDGE_HALF_WIDTH_Z = farmMapJson.bridge.halfWidthZ;
export const BRIDGE_CROWN_Y = duToFarmMeters(farmMapJson.bridge.crownDU);

export const FARM_ROADS: readonly FarmRoad[] = farmMapJson.roads.map((r) => ({
  id: r.id,
  widthM: r.widthM,
  points: r.points as unknown as readonly (readonly [number, number])[],
}));
/** Polylines only (kept for painters that do not need widths). */
export const FARM_DIRT_PATHS: readonly (readonly (readonly [number, number])[])[] = FARM_ROADS.map((r) => r.points);

export const FARM_PATCHES: readonly FarmPatch[] = farmMapJson.patches.map((p) => {
  const q = p as {
    id: string;
    zone: number;
    kind: FarmPatch["kind"];
    center: number[];
    w?: number;
    d?: number;
    rx?: number;
    rz?: number;
    half?: number;
    rot?: number;
    fill: string;
  };
  const w = q.w ?? (q.rx !== undefined ? q.rx * 2 : (q.half ?? 0) * 2);
  const d = q.d ?? (q.rz !== undefined ? q.rz * 2 : (q.half ?? 0) * 2);
  return {
    id: q.id,
    zone: q.zone,
    kind: q.kind,
    center: [q.center[0]!, q.center[1]!] as const,
    w,
    d,
    rot: q.rot ?? 0,
    fill: q.fill,
  };
});

export const FARM_FOREST_BANDS: readonly FarmForestBand[] = farmMapJson.forestBands.map((b) => ({
  id: b.id,
  zone: b.zone,
  rect: b.rect as unknown as readonly [number, number, number, number],
  pines: b.pines,
  birches: b.birches,
  minSpacing: b.minSpacing,
}));

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Distance from `(px, pz)` to line segment plus closest point. */
export function closestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; cx: number; cz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-8 ? clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1) : 0;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz };
}

function distanceToPolyline(
  x: number,
  z: number,
  pts: readonly (readonly [number, number])[],
): { dist: number; cx: number; cz: number } {
  let best = { dist: Infinity, cx: pts[0]![0], cz: pts[0]![1] };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const hit = closestPointOnSegment(x, z, a[0], a[1], b[0], b[1]);
    if (hit.dist < best.dist) best = hit;
  }
  return best;
}

export function distanceToFarmStream(x: number, z: number): { dist: number; cx: number; cz: number } {
  return distanceToPolyline(x, z, FARM_STREAM_POINTS);
}

export function isPointOnArchedBridge(x: number, z: number, marginX = 0.08, marginZ = 0.0): boolean {
  return (
    Math.abs(x - BRIDGE_CENTER_X) <= BRIDGE_HALF_SPAN_X + marginX &&
    Math.abs(z - BRIDGE_CENTER_Z) <= BRIDGE_HALF_WIDTH_Z + marginZ
  );
}

/** Curved plank elevation of the Zone 14 arched footbridge (`0` at banks -> `+0.45H` at crown). */
export function archedBridgeDeckHeight(x: number): number {
  const u = clamp((x - BRIDGE_CENTER_X) / BRIDGE_HALF_SPAN_X, -1, 1);
  if (Math.abs(u) >= 1) return 0;
  return BRIDGE_CROWN_Y * Math.pow(Math.cos(u * Math.PI * 0.5), 1.25);
}

/** Smooth Zone 06 hill profile (`0..1`): mostly linear climb with a soft shoulder and flat summit. */
export function bellHillProfile(x: number, z: number): number {
  const dx = (x - BELL_HILL_CENTER_X) / HILL.skirtX;
  const dz = (z - BELL_HILL_CENTER_Z) / HILL.skirtZ;
  const d = Math.hypot(dx, dz);
  if (d >= 1) return 0;
  const t = clamp((1 - d) / (1 - HILL.plateauNorm), 0, 1);
  const s = t * t * (3 - 2 * t);
  return (1 - HILL.linearBlend) * s + HILL.linearBlend * t;
}

/** Terrain height WITHOUT the raised bridge deck (displaces the ground mesh, even under the bridge). */
export function winterFarmTerrainGroundHeight(x: number, z: number): number {
  let y = BELL_HILL_SUMMIT_Y * bellHillProfile(x, z);

  for (const r of farmMapJson.rises) {
    const d = Math.hypot((x - r.center[0]!) / r.rx, (z - r.center[1]!) / r.rz);
    if (d < 1) y = Math.max(y, r.h * smoothstep(1, 0.2, d));
  }

  // Soft valley perimeter snow banks beyond the walkable footprint
  const wb = FARM_WALK_BOUNDS;
  const north = smoothstep(wb.minZ + 0.5, wb.minZ - 6, z);
  const south = smoothstep(wb.maxZ + 0.5, wb.maxZ + 6, z);
  const side = smoothstep(wb.maxX - 0.2, wb.maxX + 5.5, Math.abs(x));
  y += north * 1.25 + south * 0.7 + side * 0.55;

  // Zone 14 pond basin & icy stream depression
  const pondNorm = Math.hypot((x - POND_CENTER_X) / (POND_ICE_RX + 0.4), (z - POND_CENTER_Z) / (POND_ICE_RZ + 0.35));
  if (pondNorm < 1) {
    y -= 0.2 * smoothstep(1, 0.72, pondNorm);
  } else {
    const stream = distanceToFarmStream(x, z);
    const edge = FARM_STREAM_HALF_WIDTH + 0.45;
    if (stream.dist < edge) {
      y -= 0.2 * smoothstep(edge, FARM_STREAM_HALF_WIDTH * 0.55, stream.dist);
    }
  }
  return y;
}

export function winterFarmValleyHeight(x: number, z: number): number {
  if (isPointOnArchedBridge(x, z, 0.02, 0.0)) {
    return archedBridgeDeckHeight(x);
  }
  return winterFarmTerrainGroundHeight(x, z);
}

export function winterFarmSurface(x: number, z: number): FarmSurfaceSample {
  const y = winterFarmValleyHeight(x, z);
  const eps = 0.12;
  const hL = winterFarmValleyHeight(x - eps, z);
  const hR = winterFarmValleyHeight(x + eps, z);
  const hD = winterFarmValleyHeight(x, z - eps);
  const hU = winterFarmValleyHeight(x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const invLen = 1 / Math.hypot(-dx, 1, -dz);
  return { y, normalX: -dx * invLen, normalY: invLen, normalZ: -dz * invLen, surfaceId: "floor" };
}

/** Hill height above flat ground at a point (helper for tests/blueprint contours). */
export function bellHillHeightAt(x: number, z: number): number {
  return BELL_HILL_SUMMIT_Y * bellHillProfile(x, z);
}

export const FARM_DEFAULT_SPAWN: readonly [number, number, number] = [
  farmMapJson.defaultSpawnM[0]!,
  winterFarmValleyHeight(farmMapJson.defaultSpawnM[0]!, farmMapJson.defaultSpawnM[1]!),
  farmMapJson.defaultSpawnM[1]!,
];

export const FARM_16_ZONES: readonly FarmZoneSummary[] = farmMapJson.zones.map((z) => ({
  id: z.id,
  zoneNumber: z.zoneNumber,
  name: z.name,
  centerM: [z.centerM[0]!, winterFarmValleyHeight(z.centerM[0]!, z.centerM[1]!), z.centerM[1]!] as const,
  spawnM: [z.spawnM[0]!, winterFarmValleyHeight(z.spawnM[0]!, z.spawnM[1]!), z.spawnM[1]!] as const,
  radiusM: z.radiusM,
}));

export function resolveFarmZoneAt(x: number, z: number): FarmZoneSummary {
  let best = FARM_16_ZONES[8]!;
  let bestScore = Infinity;
  for (const zone of FARM_16_ZONES) {
    const dist = Math.hypot(x - zone.centerM[0], z - zone.centerM[2]);
    const score = dist <= zone.radiusM ? dist / zone.radiusM : 1 + (dist - zone.radiusM);
    if (score < bestScore) {
      bestScore = score;
      best = zone;
    }
  }
  return best;
}

// ── Colliders ──
export const FARM_OBSTACLES: readonly FarmObstacleCollider[] = [
  ...farmMapJson.buildings.map(
    (b): FarmObstacleCollider => ({
      id: b.id,
      kind: "box",
      minX: b.minX,
      maxX: b.maxX,
      minZ: b.minZ,
      maxZ: b.maxZ,
      label: b.label,
    }),
  ),
  ...farmMapJson.circles.map(
    (c): FarmObstacleCollider => ({ id: c.id, kind: "circle", x: c.x, z: c.z, radius: c.r, label: c.label }),
  ),
];

const TAU = Math.PI * 2;
const normAngle = (a: number): number => ((a % TAU) + TAU) % TAU;
const inArcs = (a: number, arcs: readonly (readonly number[])[]): boolean => {
  const m = normAngle(a);
  return arcs.some((g) => m >= g[0]! && m <= g[1]!);
};

/** Fence polylines (runs) derived from the JSON fence list. Ellipse fences are split at their gate arcs. */
export const FARM_FENCE_RUNS: readonly FarmFenceRun[] = (() => {
  const out: FarmFenceRun[] = [];
  for (const f of farmMapJson.fences) {
    if (f.kind === "path") {
      const runs = (f as unknown as { runs: number[][][] }).runs;
      runs.forEach((run) => {
        out.push({ fenceId: f.id, zone: f.zone, pts: run.map((p) => [p[0]!, p[1]!] as const) });
      });
      continue;
    }
    const e = f as unknown as {
      center: number[];
      rx: number;
      rz: number;
      segments: number;
      gateArcs: number[][];
    };
    const n = e.segments;
    const pt = (i: number): readonly [number, number] => {
      const a = (i / n) * TAU;
      return [e.center[0]! + Math.cos(a) * e.rx, e.center[1]! + Math.sin(a) * e.rz] as const;
    };
    const open: boolean[] = [];
    for (let i = 0; i < n; i++) {
      open.push(!inArcs(((i + 0.5) / n) * TAU, e.gateArcs));
    }
    // Find a start index that begins a run (previous segment is a gap) or 0 if the ring is closed.
    const allSolid = open.every(Boolean);
    let start = 0;
    if (!allSolid) {
      start = open.findIndex((v, i) => v && !open[(i - 1 + n) % n]);
    }
    let cur: (readonly [number, number])[] = [];
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (open[i]) {
        if (cur.length === 0) cur.push(pt(i));
        cur.push(pt(i + 1));
      } else if (cur.length > 0) {
        out.push({ fenceId: f.id, zone: f.zone, pts: cur });
        cur = [];
      }
    }
    if (cur.length > 0) out.push({ fenceId: f.id, zone: f.zone, pts: cur });
  }
  return out;
})();

export const FARM_FENCE_WALLS: readonly FarmFenceWallSegment[] = FARM_FENCE_RUNS.flatMap((run) => {
  const segs: FarmFenceWallSegment[] = [];
  for (let i = 0; i < run.pts.length - 1; i++) {
    const a = run.pts[i]!;
    const b = run.pts[i + 1]!;
    segs.push({ x0: a[0], z0: a[1], x1: b[0], z1: b[1], label: `${run.fenceId} fence` });
  }
  return segs;
});

/** Hinged X-gates: path fences list them explicitly, ellipse fences place one per gate arc. */
export const FARM_GATES: readonly FarmGate[] = (() => {
  const out: FarmGate[] = [];
  for (const f of farmMapJson.fences) {
    if (f.kind === "path") {
      const gates = ((f as unknown as { gates?: { x: number; z: number; yaw: number; width: number; open: number }[] }).gates ?? []);
      for (const g of gates) out.push({ fenceId: f.id, zone: f.zone, ...g });
      continue;
    }
    const e = f as unknown as {
      center: number[];
      rx: number;
      rz: number;
      gateArcs: number[][];
      gateVisualArcs?: number[][];
    };
    const arcs = e.gateVisualArcs ?? e.gateArcs;
    for (const arc of arcs) {
      const a0 = arc[0]!;
      const a1 = arc[1]!;
      const hx = e.center[0]! + Math.cos(a0) * e.rx;
      const hz = e.center[1]! + Math.sin(a0) * e.rz;
      const ex = e.center[0]! + Math.cos(a1) * e.rx;
      const ez = e.center[1]! + Math.sin(a1) * e.rz;
      out.push({
        fenceId: f.id,
        zone: f.zone,
        x: hx,
        z: hz,
        yaw: Math.atan2(-(ez - hz), ex - hx),
        width: Math.hypot(ex - hx, ez - hz),
        open: 0.95,
      });
    }
  }
  return out;
})();

export const FARM_YARDS: readonly FarmYard[] = farmMapJson.yards.map((y) => {
  const q = y as unknown as {
    id: string;
    zone: number;
    label: string;
    shape: "rect" | "ellipse";
    center: number[];
    w?: number;
    d?: number;
    rx?: number;
    rz?: number;
    minAreaM2: number;
  };
  const w = q.shape === "rect" ? q.w! : q.rx! * 2;
  const d = q.shape === "rect" ? q.d! : q.rz! * 2;
  const areaM2 = q.shape === "rect" ? w * d : Math.PI * q.rx! * q.rz!;
  return {
    id: q.id,
    zone: q.zone,
    label: q.label,
    shape: q.shape,
    center: [q.center[0]!, q.center[1]!] as const,
    w,
    d,
    areaM2,
    minAreaM2: q.minAreaM2,
  };
});

function pushOutOfBox(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  r: number,
): { x: number; z: number; hit: boolean } {
  const eMinX = minX - r;
  const eMaxX = maxX + r;
  const eMinZ = minZ - r;
  const eMaxZ = maxZ + r;
  if (x <= eMinX || x >= eMaxX || z <= eMinZ || z >= eMaxZ) return { x, z, hit: false };
  const dLeft = x - eMinX;
  const dRight = eMaxX - x;
  const dBack = z - eMinZ;
  const dFront = eMaxZ - z;
  const m = Math.min(dLeft, dRight, dBack, dFront);
  if (m === dLeft) return { x: eMinX, z, hit: true };
  if (m === dRight) return { x: eMaxX, z, hit: true };
  if (m === dBack) return { x, z: eMinZ, hit: true };
  return { x, z: eMaxZ, hit: true };
}

/** D-7 / D-8: true on the frozen pond (inside the safety fence line) or on the unbridged icy stream. */
export function isPointOnFrozenPondIce(x: number, z: number): boolean {
  if (isPointOnArchedBridge(x, z, 0.05, -0.02)) return false;
  const pondNorm = Math.hypot((x - POND_CENTER_X) / POND_SAFETY_RX, (z - POND_CENTER_Z) / POND_SAFETY_RZ);
  if (pondNorm <= 1.0) return true;
  return distanceToFarmStream(x, z).dist <= FARM_STREAM_HALF_WIDTH + 0.06;
}

/**
 * Resolve a candidate walk position inside the valley: clamps to bounds, keeps the bridge corridor between
 * its railings, slides around buildings/props/fence rails, and strictly blocks pond ice & unbridged water.
 */
export function resolveWinterFarmWalkPosition(rawX: number, rawZ: number, actorRadius = 0.34): FarmWalkResolution {
  let x = clamp(rawX, FARM_WALK_BOUNDS.minX, FARM_WALK_BOUNDS.maxX);
  let z = clamp(rawZ, FARM_WALK_BOUNDS.minZ, FARM_WALK_BOUNDS.maxZ);
  let clamped = x !== rawX || z !== rawZ;
  let blockedByPondSafety = false;

  const onBridgeCorridor =
    Math.abs(x - BRIDGE_CENTER_X) <= BRIDGE_HALF_SPAN_X - 0.04 &&
    Math.abs(z - BRIDGE_CENTER_Z) <= BRIDGE_HALF_WIDTH_Z + 0.14;
  if (onBridgeCorridor) {
    const railHalf = BRIDGE_HALF_WIDTH_Z - Math.min(0.28, actorRadius * 0.7);
    const cz = clamp(z, BRIDGE_CENTER_Z - railHalf, BRIDGE_CENTER_Z + railHalf);
    if (cz !== z) {
      z = cz;
      clamped = true;
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const obs of FARM_OBSTACLES) {
      if (obs.kind === "circle") {
        const dx = x - obs.x;
        const dz = z - obs.z;
        const minD = obs.radius + actorRadius;
        const dist = Math.hypot(dx, dz);
        if (dist < minD) {
          const nx = dist > 1e-5 ? dx / dist : 0;
          const nz = dist > 1e-5 ? dz / dist : 1;
          x = obs.x + nx * minD;
          z = obs.z + nz * minD;
          clamped = true;
        }
      } else {
        const res = pushOutOfBox(x, z, obs.minX, obs.maxX, obs.minZ, obs.maxZ, actorRadius);
        if (res.hit) {
          x = res.x;
          z = res.z;
          clamped = true;
        }
      }
    }

    const wallPad = 0.14 + actorRadius * 0.6;
    for (const seg of FARM_FENCE_WALLS) {
      const hit = closestPointOnSegment(x, z, seg.x0, seg.z0, seg.x1, seg.z1);
      if (hit.dist < wallPad) {
        const dx = x - hit.cx;
        const dz = z - hit.cz;
        if (hit.dist > 1e-5) {
          x = hit.cx + (dx / hit.dist) * wallPad;
          z = hit.cz + (dz / hit.dist) * wallPad;
        } else {
          z += wallPad;
        }
        clamped = true;
      }
    }

    if (!isPointOnArchedBridge(x, z, 0.04, -0.04)) {
      const safeRx = POND_SAFETY_RX + actorRadius;
      const safeRz = POND_SAFETY_RZ + actorRadius;
      const ex = (x - POND_CENTER_X) / safeRx;
      const ez = (z - POND_CENTER_Z) / safeRz;
      const eDist = Math.hypot(ex, ez);
      if (eDist < 1.0) {
        const ang = eDist > 1e-5 ? Math.atan2(ez, ex) : -Math.PI * 0.5;
        x = POND_CENTER_X + Math.cos(ang) * (safeRx + 0.04);
        z = POND_CENTER_Z + Math.sin(ang) * (safeRz + 0.04);
        clamped = true;
        blockedByPondSafety = true;
      }
      const stream = distanceToFarmStream(x, z);
      const minStreamD = FARM_STREAM_HALF_WIDTH + actorRadius + 0.08;
      if (stream.dist < minStreamD && !isPointOnArchedBridge(x, z, 0.04, -0.04)) {
        const dx = x - stream.cx;
        const dz = z - stream.cz;
        if (stream.dist > 1e-5) {
          x = stream.cx + (dx / stream.dist) * minStreamD;
          z = stream.cz + (dz / stream.dist) * minStreamD;
        } else {
          x = stream.cx + minStreamD;
        }
        clamped = true;
        blockedByPondSafety = true;
      }
    }

    x = clamp(x, FARM_WALK_BOUNDS.minX, FARM_WALK_BOUNDS.maxX);
    z = clamp(z, FARM_WALK_BOUNDS.minZ, FARM_WALK_BOUNDS.maxZ);
  }

  // Final D-7 guarantee: never leave a resolved position on ice/unbridged water.
  if (isPointOnFrozenPondIce(x, z)) {
    x = FARM_16_ZONES[13]!.spawnM[0];
    z = FARM_16_ZONES[13]!.spawnM[2];
    clamped = true;
    blockedByPondSafety = true;
  }

  return {
    x,
    y: winterFarmValleyHeight(x, z),
    z,
    clamped,
    blockedByPondSafety,
    onBridge: isPointOnArchedBridge(x, z, 0.02, 0.0),
    zone: resolveFarmZoneAt(x, z),
  };
}

// ── Layout queries & validation (shared by the 3D builder, blueprint tool and tests) ──

function insideBox(x: number, z: number, b: { minX: number; maxX: number; minZ: number; maxZ: number }, m: number): boolean {
  return x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
}

/**
 * True when `(x, z)` is clear of buildings, props, fence rails, roads, water, painted work patches and
 * the pavilion deck by at least `margin` metres. Used to scatter trees/shrubs without collisions.
 */
export function isFarmBuildClear(x: number, z: number, margin = 1.0): boolean {
  for (const b of farmMapJson.buildings) if (insideBox(x, z, b, margin)) return false;
  for (const c of farmMapJson.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + margin) return false;
  for (const w of FARM_FENCE_WALLS) {
    if (closestPointOnSegment(x, z, w.x0, w.z0, w.x1, w.z1).dist < margin + 0.2) return false;
  }
  for (const r of FARM_ROADS) {
    if (distanceToPolyline(x, z, r.points).dist < r.widthM * 0.5 + margin) return false;
  }
  if (Math.hypot((x - POND_CENTER_X) / (POND_FENCE_RX + margin), (z - POND_CENTER_Z) / (POND_FENCE_RZ + margin)) < 1) return false;
  if (distanceToFarmStream(x, z).dist < FARM_STREAM_HALF_WIDTH + margin) return false;
  if (isPointOnArchedBridge(x, z, margin, margin)) return false;
  for (const p of FARM_PATCHES) {
    if (p.kind === "ellipse") {
      if (Math.hypot((x - p.center[0]) / (p.w / 2 + margin), (z - p.center[1]) / (p.d / 2 + margin)) < 1) return false;
    } else if (Math.abs(x - p.center[0]) < p.w / 2 + margin && Math.abs(z - p.center[1]) < p.d / 2 + margin) {
      return false;
    }
  }
  // Pavilion deck + approach
  if (Math.hypot(x - BELL_HILL_CENTER_X, z - BELL_HILL_CENTER_Z) < 3.4 + margin) return false;
  return true;
}

function boxGap(
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
): number {
  const dx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const dz = Math.max(0, Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ));
  return Math.hypot(dx, dz);
}

/** Returns human-readable layout violations; empty array = clean. */
export function validateFarmLayout(): string[] {
  const issues: string[] = [];
  const wb = FARM_WALK_BOUNDS;
  const inBounds = (x: number, z: number): boolean => x >= wb.minX && x <= wb.maxX && z >= wb.minZ && z <= wb.maxZ;

  if (farmMapJson.zones.length !== 16) issues.push(`expected 16 zones, found ${farmMapJson.zones.length}`);
  for (const z of farmMapJson.zones) {
    if (!inBounds(z.centerM[0]!, z.centerM[1]!)) issues.push(`${z.id} centre outside walk bounds`);
    if (!inBounds(z.spawnM[0]!, z.spawnM[1]!)) issues.push(`${z.id} spawn outside walk bounds`);
    const res = resolveWinterFarmWalkPosition(z.spawnM[0]!, z.spawnM[1]!);
    if (Math.hypot(res.x - z.spawnM[0]!, res.z - z.spawnM[1]!) > 0.1) issues.push(`${z.id} spawn is blocked by a collider`);
    if (isPointOnFrozenPondIce(z.spawnM[0]!, z.spawnM[1]!)) issues.push(`${z.id} spawn on pond ice`);
  }

  const b = farmMapJson.buildings;
  for (let i = 0; i < b.length; i++) {
    for (let j = i + 1; j < b.length; j++) {
      const gap = boxGap(b[i]!, b[j]!);
      const need = b[i]!.zone === b[j]!.zone ? 0.2 : farmMapJson.validation.minBuildingGapM;
      if (gap < need) issues.push(`${b[i]!.id} / ${b[j]!.id} gap ${gap.toFixed(2)}m < ${need}m`);
    }
  }

  const cabin = b.find((x) => x.id === "farm01-cabin");
  const school = b.find((x) => x.id === "farm09-school");
  if (cabin && school) {
    const gap = boxGap(cabin, school);
    if (gap < farmMapJson.validation.minZone01To09GapM) {
      issues.push(`Zone 01 cabin to Zone 09 school gap ${gap.toFixed(2)}m < ${farmMapJson.validation.minZone01To09GapM}m`);
    }
  }

  for (const y of FARM_YARDS) {
    if (y.areaM2 < y.minAreaM2) issues.push(`${y.id} area ${y.areaM2.toFixed(1)}m2 < ${y.minAreaM2}m2`);
  }

  for (const run of FARM_FENCE_RUNS) {
    for (let i = 0; i < run.pts.length - 1; i++) {
      const a = run.pts[i]!;
      const c = run.pts[i + 1]!;
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const px = a[0] + (c[0] - a[0]) * t;
        const pz = a[1] + (c[1] - a[1]) * t;
        for (const bb of b) {
          if (insideBox(px, pz, bb, -0.01)) issues.push(`${run.fenceId} rail passes through ${bb.id}`);
        }
        if (!inBounds(px, pz) && run.fenceId !== "fence-none") issues.push(`${run.fenceId} rail outside walk bounds`);
      }
    }
  }

  // Fences keep >= 0.45 m from every building and >= 1.0 m from each other fence
  const sampled: { id: string; x: number; z: number }[] = [];
  for (const run of FARM_FENCE_RUNS) {
    for (let i = 0; i < run.pts.length - 1; i++) {
      const a = run.pts[i]!;
      const c = run.pts[i + 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.5));
      for (let k = 0; k <= n; k++) {
        sampled.push({ id: run.fenceId, x: a[0] + ((c[0] - a[0]) * k) / n, z: a[1] + ((c[1] - a[1]) * k) / n });
      }
    }
  }
  for (const sp of sampled) {
    for (const bb of b) {
      const dx = Math.max(0, bb.minX - sp.x, sp.x - bb.maxX);
      const dz = Math.max(0, bb.minZ - sp.z, sp.z - bb.maxZ);
      if (Math.hypot(dx, dz) < 0.45 && !insideBox(sp.x, sp.z, bb, -0.01)) {
        issues.push(`${sp.id} rail within 0.45m of ${bb.id}`);
        break;
      }
    }
  }
  const worstPair = new Map<string, number>();
  for (let i = 0; i < sampled.length; i++) {
    for (let j = i + 1; j < sampled.length; j++) {
      const p = sampled[i]!;
      const q = sampled[j]!;
      if (p.id === q.id) continue;
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      const key = p.id < q.id ? `${p.id}/${q.id}` : `${q.id}/${p.id}`;
      if (d < (worstPair.get(key) ?? Infinity)) worstPair.set(key, d);
    }
  }
  for (const [key, d] of worstPair) {
    if (d < 1.0) issues.push(`fences ${key} only ${d.toFixed(2)}m apart (< 1.0m)`);
  }

  // Buildings must not sit in water or inside the pond safety zone.
  for (const bb of b) {
    for (const [px, pz] of [
      [bb.minX, bb.minZ],
      [bb.maxX, bb.minZ],
      [bb.minX, bb.maxZ],
      [bb.maxX, bb.maxZ],
      [(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2],
    ] as const) {
      if (isPointOnFrozenPondIce(px, pz)) issues.push(`${bb.id} overlaps pond/stream`);
    }
  }

  // Pond fence must be one continuous closed ring (no gate arcs).
  const pondFence = farmMapJson.fences.find((f) => f.id === "fence14") as unknown as { gateArcs: number[][] } | undefined;
  if (!pondFence) issues.push("pond fence missing");
  else if (pondFence.gateArcs.length > 0) issues.push("pond fence has a gate gap (D-7 violation)");

  // Hill summit must reach the canonical elevation.
  const summit = winterFarmTerrainGroundHeight(BELL_HILL_CENTER_X, BELL_HILL_CENTER_Z);
  if (Math.abs(summit - FARM_HEIGHTS_M.hillElevation) > 0.05) issues.push(`hill summit ${summit.toFixed(2)}m != ${FARM_HEIGHTS_M.hillElevation.toFixed(2)}m`);

  return issues;
}
