/**
 * Runtime 4-level (B1, L1, L2, L3) Studio 404 v8-rooms navmesh, stair ramps, portal links & AABB colliders.
 * Consumes `/worlds/studio-404/v8-rooms/studio-404-navmesh-collision.json`.
 */
import type { StageWorldId } from "../stageWorlds.ts";
import { getV8ZoneIdForWorld } from "./v8RoomRegistry.ts";

export type V8NavLevel = "B1" | "L1" | "L2" | "L3";
export type V8BoundsXZ = { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
export interface V8WalkableRegion {
  readonly regionId: string;
  readonly zoneId: string;
  readonly level: V8NavLevel;
  readonly worldId: string;
  readonly surfaceType: string;
  readonly floorY: number;
  readonly walkBounds: V8BoundsXZ;
}
export interface V8StairRamp {
  readonly id: string;
  readonly fromZone: string;
  readonly toZone: string;
  readonly widthMeters: number;
  readonly start: readonly [number, number, number];
  readonly end: readonly [number, number, number];
}
export interface V8PortalLink {
  readonly portalId: string;
  readonly level: V8NavLevel;
  readonly fromZone: string;
  readonly toZone: string;
  readonly position: readonly [number, number, number];
}
export interface V8ColliderBox {
  readonly id: string;
  readonly level: V8NavLevel;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}
export interface V8NavmeshData {
  readonly walkableRegions: readonly V8WalkableRegion[];
  readonly stairRamps: readonly V8StairRamp[];
  readonly portalLinks: readonly V8PortalLink[];
  readonly colliders: readonly V8ColliderBox[];
}
export interface V8WalkResult {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly level: V8NavLevel;
  readonly surfaceId: "floor" | "riser" | "stairs";
  readonly normalX: number;
  readonly normalY: number;
  readonly normalZ: number;
  readonly worldId?: StageWorldId;
}

const NAVMESH_URL = "/worlds/studio-404/v8-rooms/studio-404-navmesh-collision.json";
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const finiteOr = (v: number, fb: number): number => (Number.isFinite(v) ? v : fb);
let cachedNavmesh: V8NavmeshData | null = null;
let pendingFetch: Promise<V8NavmeshData | null> | null = null;

export function setV8NavmeshData(data: V8NavmeshData | null): void {
  cachedNavmesh = data;
}

export function getV8NavmeshData(): V8NavmeshData | null {
  return cachedNavmesh;
}

export function ensureV8NavmeshLoaded(): Promise<V8NavmeshData | null> {
  if (cachedNavmesh) return Promise.resolve(cachedNavmesh);
  if (pendingFetch || typeof fetch !== "function") return pendingFetch ?? Promise.resolve(null);
  pendingFetch = fetch(NAVMESH_URL)
    .then((r) => (r.ok ? (r.json() as Promise<V8NavmeshData>) : null))
    .then((d) => {
      if (d) cachedNavmesh = d;
      return cachedNavmesh;
    })
    .catch(() => null)
    .finally(() => {
      pendingFetch = null;
    });
  return pendingFetch;
}

function sampleStairRamp(x: number, z: number, curY: number, _zoneId: string, ramps: readonly V8StairRamp[]): V8WalkResult | null {
  for (const r of ramps) {
    const dx = r.end[0] - r.start[0];
    const dz = r.end[2] - r.start[2];
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-4 ? clamp(((x - r.start[0]) * dx + (z - r.start[2]) * dz) / lenSq, 0, 1) : 0.5;
    if (Math.hypot(x - (r.start[0] + dx * t), z - (r.start[2] + dz * t)) > r.widthMeters * 0.55) continue;
    const ry = r.start[1] + (r.end[1] - r.start[1]) * t;
    if (Math.min(Math.abs(curY - ry), Math.abs(curY - r.start[1]), Math.abs(curY - r.end[1])) > 1.35) continue;
    const len = Math.sqrt(lenSq) || 1;
    const dy = r.end[1] - r.start[1];
    const inv = lenSq > 1e-4 ? 1 / Math.hypot(len, dy) : 1;
    return {
      x, y: ry, z, level: ry >= 6 ? "L3" : ry >= 2.2 ? "L2" : ry <= -1.6 ? "B1" : "L1", surfaceId: "stairs",
      normalX: lenSq > 1e-4 ? (-dy * (dx / len)) * inv : 0, normalY: lenSq > 1e-4 ? len * inv : 1, normalZ: lenSq > 1e-4 ? (-dy * (dz / len)) * inv : 0,
    };
  }
  return null;
}

function applyColliders(pt: { x: number; z: number }, curY: number, region: V8WalkableRegion, cols: readonly V8ColliderBox[]): void {
  const pad = 0.28;
  for (const c of cols) {
    if (c.level !== region.level || curY < c.min[1] - 0.5 || curY > c.max[1] + 0.5) continue;
    const x0 = c.min[0] - pad;
    const x1 = c.max[0] + pad;
    const z0 = c.min[2] - pad;
    const z1 = c.max[2] + pad;
    if (pt.x <= x0 || pt.x >= x1 || pt.z <= z0 || pt.z >= z1) continue;
    const m = Math.min(pt.x - x0, x1 - pt.x, pt.z - z0, z1 - pt.z);
    if (m === pt.x - x0) pt.x = x0;
    else if (m === x1 - pt.x) pt.x = x1;
    else if (m === pt.z - z0) pt.z = z0;
    else pt.z = z1;
  }
}

function selectRegion(
  x: number,
  z: number,
  curY: number,
  worldId: StageWorldId,
  regions: readonly V8WalkableRegion[],
): { readonly region: V8WalkableRegion; readonly bridgeDoorway: boolean } | null {
  const byWorld = regions.filter((r) => r.worldId === worldId);
  if (byWorld.length === 0) return null;

  const insideCurrent = byWorld.filter(
    (r) =>
      x >= r.walkBounds.minX &&
      x <= r.walkBounds.maxX &&
      z >= r.walkBounds.minZ &&
      z <= r.walkBounds.maxZ &&
      Math.abs(r.floorY - curY) <= 1.35,
  );
  if (insideCurrent.length > 0) {
    const best = insideCurrent.reduce(
      (acc, r) => (Math.abs(r.floorY - curY) < Math.abs(acc.floorY - curY) ? r : acc),
      insideCurrent[0],
    );
    return { region: best, bridgeDoorway: false };
  }

  // Seamless multi-room foot travel across adjacent Studio 404 rooms & 8-36cm doorway thresholds
  const doorPad = 0.38;
  const insideNeighbor = regions.filter(
    (r) =>
      x >= r.walkBounds.minX - doorPad &&
      x <= r.walkBounds.maxX + doorPad &&
      z >= r.walkBounds.minZ - doorPad &&
      z <= r.walkBounds.maxZ + doorPad &&
      Math.abs(r.floorY - curY) <= 0.95,
  );
  if (insideNeighbor.length > 0) {
    const distToBounds = (r: V8WalkableRegion): number => {
      const dx = x < r.walkBounds.minX ? r.walkBounds.minX - x : x > r.walkBounds.maxX ? x - r.walkBounds.maxX : 0;
      const dz = z < r.walkBounds.minZ ? r.walkBounds.minZ - z : z > r.walkBounds.maxZ ? z - r.walkBounds.maxZ : 0;
      return Math.hypot(dx, dz) + Math.abs(r.floorY - curY) * 0.5;
    };
    const best = insideNeighbor.reduce((acc, r) => (distToBounds(r) < distToBounds(acc) ? r : acc), insideNeighbor[0]);
    const inThreshold =
      x < best.walkBounds.minX || x > best.walkBounds.maxX || z < best.walkBounds.minZ || z > best.walkBounds.maxZ;
    return { region: best, bridgeDoorway: inThreshold };
  }

  const fallback = byWorld.reduce(
    (best, r) => (Math.abs(r.floorY - curY) < Math.abs(best.floorY - curY) ? r : best),
    byWorld[0],
  );
  return { region: fallback, bridgeDoorway: false };
}

function resolveWalkPoint(
  sx: number,
  sz: number,
  curY: number,
  region: V8WalkableRegion,
  colliders: readonly V8ColliderBox[],
  bridgeDoorway = false,
): V8WalkResult {
  const b = region.walkBounds;
  const pad = bridgeDoorway ? 0.38 : 0;
  const pt = { x: clamp(sx, b.minX - pad, b.maxX + pad), z: clamp(sz, b.minZ - pad, b.maxZ + pad) };
  applyColliders(pt, curY, region, colliders);
  pt.x = clamp(pt.x, b.minX - pad, b.maxX + pad);
  pt.z = clamp(pt.z, b.minZ - pad, b.maxZ + pad);
  const y = region.surfaceType === "RAKED_SLAB"
    ? -0.758 + 0.35 * clamp((pt.z - b.minZ) / Math.max(0.1, b.maxZ - b.minZ), 0, 1)
    : region.floorY;
  return {
    x: pt.x,
    y,
    z: pt.z,
    level: region.level,
    surfaceId: region.surfaceType === "ELEVATED_RISER" ? "riser" : "floor",
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    worldId: region.worldId as StageWorldId,
  };
}

export function resolveV8NavmeshWalkPosition(
  worldId: StageWorldId,
  x: number,
  z: number,
  currentY = 0,
  data: V8NavmeshData | null = cachedNavmesh,
): V8WalkResult | null {
  const zoneId = data ? getV8ZoneIdForWorld(worldId) : null;
  if (!data || !zoneId) return null;
  const curY = finiteOr(currentY, 0);
  const sx = finiteOr(x, 0);
  const sz = finiteOr(z, 0);
  const rampHit = sampleStairRamp(sx, sz, curY, zoneId, data.stairRamps);
  if (rampHit) return rampHit;
  const hit = selectRegion(sx, sz, curY, worldId, data.walkableRegions);
  return hit ? resolveWalkPoint(sx, sz, curY, hit.region, data.colliders, hit.bridgeDoorway) : null;
}

export function findNearbyV8Portal(x: number, y: number, z: number, maxDist = 1.6, data: V8NavmeshData | null = cachedNavmesh): V8PortalLink | null {
  if (!data) return null;
  return data.portalLinks.find((p) => Math.hypot(x - p.position[0], z - p.position[2]) <= maxDist && Math.abs(y - p.position[1]) <= 2.4) ?? null;
}
