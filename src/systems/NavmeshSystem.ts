/**
 * Generic JSON Navmesh & Collision Walker (`moppet-choir-e9b.45`, `.51`).
 * Zero hardcoded room/zone names or coordinates: reads `walkableRegions`, `portalLinks`,
 * `stairRamps`, and `colliders` directly from the world's navmesh JSON and performs
 * axis-separated sliding + portal seam bridging + elevation resolution.
 */
import type { Vec3Tuple } from "../core/WorldData.ts";

interface NavWalkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface NavWalkableRegion {
  readonly regionId: string;
  readonly zoneId: string;
  readonly level: string;
  readonly worldId: string;
  readonly surfaceType?: string;
  readonly floorY: number;
  readonly walkBounds: NavWalkBounds;
}

interface NavPortalLink {
  readonly portalId: string;
  readonly level: string;
  readonly fromZone: string;
  readonly toZone: string;
  readonly position: Vec3Tuple;
  readonly clearWidthMeters: number;
  readonly clearHeightMeters?: number;
  readonly normal: Vec3Tuple;
}

interface NavStairRamp {
  readonly id: string;
  readonly fromZone: string;
  readonly toZone: string;
  readonly widthMeters: number;
  readonly start: Vec3Tuple;
  readonly end: Vec3Tuple;
}

interface NavCollider {
  readonly id: string;
  readonly min: Vec3Tuple;
  readonly max: Vec3Tuple;
}

interface RawNavmeshData {
  readonly walkableRegions?: readonly NavWalkableRegion[];
  readonly portalLinks?: readonly NavPortalLink[];
  readonly stairRamps?: readonly NavStairRamp[];
  readonly colliders?: readonly NavCollider[];
}

export interface NavSample {
  readonly walkable: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly worldId: string | null;
  readonly zoneId: string | null;
}

export class NavmeshSystem {
  private regions: readonly NavWalkableRegion[] = [];
  private portals: readonly NavPortalLink[] = [];
  private ramps: readonly NavStairRamp[] = [];
  private colliders: readonly NavCollider[] = [];
  private loaded = false;

  isLoaded(): boolean {
    return this.loaded;
  }

  getRegionsForWorld(worldId: string): readonly NavWalkableRegion[] {
    return this.regions.filter((r) => r.worldId === worldId);
  }

  isAreaWalkable(x: number, refY: number, z: number, radius = 0.24): boolean {
    const c = this.sampleAt(x, refY, z, radius);
    if (!c.walkable) return false;
    const probe = radius * 0.65;
    if (!this.sampleAt(x + probe, c.y, z, radius * 0.5).walkable) return false;
    if (!this.sampleAt(x - probe, c.y, z, radius * 0.5).walkable) return false;
    if (!this.sampleAt(x, c.y, z + probe, radius * 0.5).walkable) return false;
    if (!this.sampleAt(x, c.y, z - probe, radius * 0.5).walkable) return false;
    return true;
  }

  async load(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load navmesh ${url} (${res.status})`);
    }
    const raw = (await res.json()) as RawNavmeshData;
    this.regions = raw.walkableRegions ?? [];
    this.portals = raw.portalLinks ?? [];
    this.ramps = raw.stairRamps ?? [];
    this.colliders = raw.colliders ?? [];
    this.loaded = this.regions.length > 0;
  }

  /** Sample walkability & ground elevation at `(x, z)` reachable from `refY`. */
  sampleAt(x: number, refY: number, z: number, radius = 0.22): NavSample {
    if (!this.loaded) {
      return { walkable: true, x, y: refY, z, worldId: null, zoneId: null };
    }

    // 1. Check stair ramps first so elevation transitions smoothly between levels.
    for (const ramp of this.ramps) {
      const sx = ramp.start[0];
      const sy = ramp.start[1];
      const sz = ramp.start[2];
      const ex = ramp.end[0];
      const ey = ramp.end[1];
      const ez = ramp.end[2];

      const minRampY = Math.min(sy, ey) - 0.55;
      const maxRampY = Math.max(sy, ey) + 0.55;
      if (refY < minRampY || refY > maxRampY) continue;

      const dx = ex - sx;
      const dz = ez - sz;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-5) continue;

      const tRaw = ((x - sx) * dx + (z - sz) * dz) / lenSq;
      if (tRaw < -0.12 || tRaw > 1.12) continue;
      const t = Math.max(0, Math.min(1, tRaw));
      const px = sx + dx * t;
      const pz = sz + dz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (dist <= ramp.widthMeters * 0.52 + 0.1) {
        const y = sy + (ey - sy) * t;
        // Require smooth step continuity from `refY` so L1 walking never drops into a B1 stairwell underneath the floor!
        if (Math.abs(y - refY) > 0.65) continue;
        if (!this.hitsCollider(x, y, z, radius)) {
          const region = this.bestRegionAt(x, y, z, 1.0);
          return {
            walkable: true,
            x,
            y,
            z,
            worldId: region?.worldId ?? this.worldIdForZone(ramp.toZone, y),
            zoneId: region?.zoneId ?? ramp.toZone,
          };
        }
      }
    }

    // 2. Check flat/raked walkable regions within a comfortable step height of `refY`.
    const region = this.bestRegionAt(x, refY, z, 0.95);
    if (region) {
      if (this.hitsCollider(x, region.floorY, z, radius)) {
        return {
          walkable: false,
          x,
          y: region.floorY,
          z,
          worldId: region.worldId,
          zoneId: region.zoneId,
        };
      }
      return {
        walkable: true,
        x,
        y: region.floorY,
        z,
        worldId: region.worldId,
        zoneId: region.zoneId,
      };
    }

    // 3. Bridge doorway seams cleanly via horizontal `portalLinks` so adjacent regions never have invisible gaps.
    const portal = this.bestPortalAt(x, refY, z, 0.95);
    if (portal) {
      const py = portal.position[1];
      if (!this.hitsCollider(x, py, z, radius)) {
        const destZone = this.portalSideZone(portal, x, z);
        return {
          walkable: true,
          x,
          y: py,
          z,
          worldId: this.worldIdForZone(destZone, py),
          zoneId: destZone,
        };
      }
      return {
        walkable: false,
        x,
        y: py,
        z,
        worldId: null,
        zoneId: portal.toZone,
      };
    }

    return { walkable: false, x, y: refY, z, worldId: null, zoneId: null };
  }

  /** Axis-separated wall-sliding step from `(curX, curY, curZ)` toward `(nextX, nextZ)`. */
  resolveMove(
    curX: number,
    curY: number,
    curZ: number,
    nextX: number,
    nextZ: number,
    radius = 0.22,
  ): NavSample {
    const full = this.sampleAt(nextX, curY, nextZ, radius);
    if (full.walkable) return full;

    const slideX = this.sampleAt(nextX, curY, curZ, radius);
    if (slideX.walkable) return slideX;

    const slideZ = this.sampleAt(curX, curY, nextZ, radius);
    if (slideZ.walkable) return slideZ;

    const stay = this.sampleAt(curX, curY, curZ, radius);
    return {
      walkable: false,
      x: curX,
      y: stay.walkable ? stay.y : curY,
      z: curZ,
      worldId: stay.worldId,
      zoneId: stay.zoneId,
    };
  }

  /** Find the nearest valid floor spot for spawning a song performer near `(targetX, targetZ)`. */
  findStandableSpot(
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    targetX: number,
    targetZ: number,
    radius = 0.22,
    occupiedSpots?: readonly { readonly x: number; readonly z: number }[],
    minSpacing = 0.72,
    extraClearCheck?: (x: number, y: number, z: number) => boolean,
  ): NavSample {
    const clearOfOthers = (sx: number, sz: number, spacing: number) => {
      if (!occupiedSpots) return true;
      for (const o of occupiedSpots) {
        if (Math.hypot(sx - o.x, sz - o.z) < spacing) return false;
      }
      return true;
    };

    const accept = (s: NavSample, spacing: number): boolean =>
      s.walkable &&
      clearOfOthers(s.x, s.z, spacing) &&
      (!extraClearCheck || extraClearCheck(s.x, s.y, s.z));

    const direct = this.sampleAt(targetX, anchorY, targetZ, radius);
    if (accept(direct, minSpacing)) return direct;

    // 1. Search tight radial rings around the requested target `(targetX, targetZ)` first so formations keep their slot shape.
    for (const r of [0.32, 0.58, 0.85]) {
      for (let step = 0; step < 12; step++) {
        const a = (step / 12) * Math.PI * 2;
        const s = this.sampleAt(targetX + Math.cos(a) * r, anchorY, targetZ + Math.sin(a) * r, radius);
        if (accept(s, minSpacing)) return s;
      }
    }

    // 2. Pull progressively back toward the anchor's valid spot.
    for (let k = 0.85; k >= 0.15; k -= 0.175) {
      const rx = anchorX + (targetX - anchorX) * k;
      const rz = anchorZ + (targetZ - anchorZ) * k;
      const s = this.sampleAt(rx, anchorY, rz, radius);
      if (accept(s, minSpacing)) return s;
    }

    // 3. Fan around the anchor across widening rings if the preferred arc side is against a wall or crowded.
    const dist = Math.max(0.85, Math.hypot(targetX - anchorX, targetZ - anchorZ));
    const baseAngle = Math.atan2(targetZ - anchorZ, targetX - anchorX);
    for (const spacing of [minSpacing, minSpacing * 0.72]) {
      for (const rMul of [1.0, 1.35, 0.72, 1.7, 2.05]) {
        for (let step = 0; step <= 8; step++) {
          for (const sign of step === 0 ? [1] : [1, -1]) {
            const a = baseAngle + sign * step * (Math.PI / 8);
            const s = this.sampleAt(
              anchorX + Math.cos(a) * dist * rMul,
              anchorY,
              anchorZ + Math.sin(a) * dist * rMul,
              radius,
            );
            if (accept(s, spacing)) return s;
          }
        }
      }
    }

    // 4. Last-resort spiral strictly preserving minSpacing (honoring extraClearCheck first before relaxing it).
    for (const enforceExtra of extraClearCheck ? [true, false] : [false]) {
      for (let r = 0.7; r <= 3.6; r += 0.55) {
        for (let step = 0; step < 12; step++) {
          const a = baseAngle + (step / 12) * Math.PI * 2;
          const s = this.sampleAt(anchorX + Math.cos(a) * r, anchorY, anchorZ + Math.sin(a) * r, radius);
          if (
            s.walkable &&
            clearOfOthers(s.x, s.z, minSpacing * 0.65) &&
            (!enforceExtra || !extraClearCheck || extraClearCheck(s.x, s.y, s.z))
          ) {
            return s;
          }
        }
      }
    }

    if (direct.walkable && clearOfOthers(direct.x, direct.z, minSpacing * 0.5)) {
      return direct;
    }
    return { walkable: true, x: anchorX, y: anchorY, z: anchorZ, worldId: null, zoneId: null };
  }

  private bestRegionAt(x: number, refY: number, z: number, maxStepY: number): NavWalkableRegion | null {
    let best: NavWalkableRegion | null = null;
    let bestDy = Infinity;
    for (const r of this.regions) {
      const b = r.walkBounds;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      const dy = Math.abs(r.floorY - refY);
      if (dy <= maxStepY && dy < bestDy) {
        best = r;
        bestDy = dy;
      }
    }
    return best;
  }

  private bestPortalAt(x: number, refY: number, z: number, maxStepY: number): NavPortalLink | null {
    let best: NavPortalLink | null = null;
    let bestScore = Infinity;
    for (const p of this.portals) {
      // Skip vertical trapdoors (handled by stairRamps) and exterior locked portals.
      if (Math.abs(p.normal[1]) > 0.5) continue;
      if (p.fromZone === "EXTERIOR" || p.toZone === "EXTERIOR") continue;

      const dy = Math.abs(p.position[1] - refY);
      if (dy > maxStepY) continue;

      const nxRaw = p.normal[0];
      const nzRaw = p.normal[2];
      const nLen = Math.hypot(nxRaw, nzRaw);
      if (nLen < 1e-4) continue;
      const nx = nxRaw / nLen;
      const nz = nzRaw / nLen;
      const tx = -nz;
      const tz = nx;

      const dx = x - p.position[0];
      const dz = z - p.position[2];
      const distAlongNormal = Math.abs(dx * nx + dz * nz);
      const distAlongTangent = Math.abs(dx * tx + dz * tz);

      // Bridge up to 1.25 m across portal thresholds & allow 0.25 m corner glide inside doorway jambs.
      const halfWidth = Math.max(0.65, p.clearWidthMeters * 0.5 + 0.25);
      if (distAlongNormal <= 1.25 && distAlongTangent <= halfWidth) {
        const score = dy + distAlongNormal * 0.5;
        if (score < bestScore) {
          best = p;
          bestScore = score;
        }
      }
    }
    return best;
  }

  private portalSideZone(p: NavPortalLink, x: number, z: number): string {
    const dot = (x - p.position[0]) * p.normal[0] + (z - p.position[2]) * p.normal[2];
    return dot >= 0 ? p.toZone : p.fromZone;
  }

  private worldIdForZone(zoneId: string, refY: number): string | null {
    let best: NavWalkableRegion | null = null;
    let bestDy = Infinity;
    for (const r of this.regions) {
      if (r.zoneId !== zoneId) continue;
      const dy = Math.abs(r.floorY - refY);
      if (dy < bestDy) {
        best = r;
        bestDy = dy;
      }
    }
    return best?.worldId ?? null;
  }

  private hitsCollider(x: number, y: number, z: number, radius: number): boolean {
    const headY = y + 1.1;
    for (const c of this.colliders) {
      if (headY < c.min[1] || y > c.max[1] - 0.15) continue;
      if (
        x >= c.min[0] - radius &&
        x <= c.max[0] + radius &&
        z >= c.min[2] - radius &&
        z <= c.max[2] + radius
      ) {
        return true;
      }
    }
    return false;
  }
}
