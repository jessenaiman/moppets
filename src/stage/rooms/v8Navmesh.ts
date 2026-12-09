/**
 * Runtime 4-level (B1, L1, L2, L3) Studio 404 v8-rooms navmesh, stair ramps & AABB colliders.
 * Consumes `/worlds/studio-404/v8-rooms/studio-404-navmesh-collision.json`.
 */
import { getStudio404Room, type Studio404RoomId } from "../../core/roomRegistry.ts";

export interface V8WalkableRegion {
  readonly regionId: string;
  readonly zoneId: string;
  readonly level: string;
  readonly worldId: string;
  readonly surfaceType: string;
  readonly floorY: number;
  readonly walkBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
}

export interface V8StairRamp {
  readonly id: string;
  readonly widthMeters: number;
  readonly start: readonly [number, number, number];
  readonly end: readonly [number, number, number];
}

export interface V8ColliderBox {
  readonly id: string;
  readonly level: string;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

export interface V8NavmeshData {
  readonly walkableRegions: readonly V8WalkableRegion[];
  readonly stairRamps: readonly V8StairRamp[];
  readonly colliders: readonly V8ColliderBox[];
}

const NAVMESH_URL = "/worlds/studio-404/v8-rooms/studio-404-navmesh-collision.json";
let cachedNavmesh: V8NavmeshData | null = null;
let pendingFetch: Promise<V8NavmeshData | null> | null = null;

export function ensureV8NavmeshLoaded(): Promise<V8NavmeshData | null> {
  if (cachedNavmesh) return Promise.resolve(cachedNavmesh);
  if (pendingFetch || typeof fetch !== "function") return pendingFetch ?? Promise.resolve(null);
  pendingFetch = fetch(NAVMESH_URL)
    .then((r) => (r.ok ? (r.json() as Promise<V8NavmeshData>) : null))
    .then((d) => {
      if (d) cachedNavmesh = d;
      return cachedNavmesh;
    })
    .catch(() => null);
  return pendingFetch;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function resolveNavmeshPosition(
  x: number,
  z: number,
  currentY: number,
  roomId: Studio404RoomId,
): { x: number; y: number; z: number } {
  const room = getStudio404Room(roomId);
  const data = cachedNavmesh;
  if (!data) {
    const cx = clamp(x, room.walkBounds.minX, room.walkBounds.maxX);
    const cz = clamp(z, room.walkBounds.minZ, room.walkBounds.maxZ);
    const onRiser = cx >= -1.2 && cx <= 1.2 && cz >= -4.28 && cz <= -2.45;
    return { x: cx, y: onRiser ? 0.297 : room.centerThree[1], z: cz };
  }

  let px = x;
  let pz = z;

  // Check stair ramps first if near one
  for (const ramp of data.stairRamps) {
    const dx = ramp.end[0] - ramp.start[0];
    const dz = ramp.end[2] - ramp.start[2];
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.001) continue;
    const t = clamp(((px - ramp.start[0]) * dx + (pz - ramp.start[2]) * dz) / lenSq, 0, 1);
    const projX = ramp.start[0] + dx * t;
    const projZ = ramp.start[2] + dz * t;
    const dist = Math.hypot(px - projX, pz - projZ);
    const ry = ramp.start[1] + (ramp.end[1] - ramp.start[1]) * t;
    if (dist <= ramp.widthMeters * 0.6 && Math.abs(ry - currentY) < 1.35) {
      return { x: px, y: ry, z: pz };
    }
  }

  // Find closest matching walkable region near current elevation
  let bestRegion: V8WalkableRegion | null = null;
  let bestScore = Infinity;
  for (const reg of data.walkableRegions) {
    const b = reg.walkBounds;
    const cx = clamp(px, b.minX, b.maxX);
    const cz = clamp(pz, b.minZ, b.maxZ);
    const distXZ = Math.hypot(px - cx, pz - cz);
    const distY = Math.abs(reg.floorY - currentY);
    if (distY > 1.25 && reg.worldId !== roomId) continue;
    const score = distXZ + distY * 0.65;
    if (score < bestScore) {
      bestScore = score;
      bestRegion = reg;
    }
  }

  if (bestRegion) {
    const b = bestRegion.walkBounds;
    px = clamp(px, b.minX, b.maxX);
    pz = clamp(pz, b.minZ, b.maxZ);
    let y = bestRegion.floorY;
    if (bestRegion.zoneId === "Z-05" || bestRegion.surfaceType === "RAKED_SLAB") {
      const t = clamp((pz - 5.6) / (21.0 - 5.6), 0, 1);
      y = -0.758 + t * 0.35;
    }
    return { x: px, y, z: pz };
  }

  return {
    x: clamp(px, room.walkBounds.minX, room.walkBounds.maxX),
    y: room.centerThree[1],
    z: clamp(pz, room.walkBounds.minZ, room.walkBounds.maxZ),
  };
}
