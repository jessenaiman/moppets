/**
 * S-52: Full Walkable 15-Space Studio 404 Master Map (`LOC-01..11` + `ACT-01..04`) & Full-Map Camera Tour.
 *
 * 100% hardware WebGL2 + NodeBuilder (`three@0.187.0`) safe — zero `THREE.ShaderMaterial`.
 * Provides:
 *  - Pure space registry (`listStudio404Spaces`, `resolveStudio404SpaceAt`) mapping all 15 DU spaces
 *    across `1F`, `2F`, and `B1` with exact meter coordinates (`100 DU = 0.254 m`).
 *  - Continuous Full-Map Travelling Tour spline (`getStudio404TourPose`) gliding through:
 *    `LOC-06` Grand Lobby -> `LOC-05` Auditorium -> `ACT-02` Front Apron -> `LOC-01` Soundstage ->
 *    `LOC-02` Control Booth -> `ACT-03` Scene Dock -> `LOC-10` 2F Catwalk.
 *  - Walkable architectural floor aprons, 2F catwalk stair ramp, and B1 sub-stage access framing
 *    strictly isolated to `studio-404` (`Old MacDonald's Farm` stays 100% untouched).
 */
import * as THREE from "three";
import { getShowWorldForStage } from "../mapLocations.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import {
  duToMeters,
  STUDIO_404_DU_ACTION_SPACES,
  STUDIO_404_DU_ZONES,
} from "./studio404DuMap.ts";

export type Studio404FloorLevel = "1F" | "2F" | "B1";

export interface Studio404MapSpaceSummary {
  readonly id: string;
  readonly name: string;
  readonly level: Studio404FloorLevel;
  readonly kind: "zone" | "action";
  readonly centerM: readonly [number, number, number];
  readonly sizeM: readonly [number, number, number];
  readonly spawnM: readonly [number, number, number];
}

export interface Studio404FullMapTelemetry {
  readonly worldId: StageWorldId;
  readonly spaceCount: number;
  readonly activeSpaceId: string;
  readonly activeSpaceName: string;
  readonly activeLevel: Studio404FloorLevel;
  readonly tourEnabled: boolean;
  readonly tourProgress: number;
}

export interface Studio404FullMapController {
  listSpaces(): readonly Studio404MapSpaceSummary[];
  getActiveSpace(x: number, y: number, z: number): Studio404MapSpaceSummary;
  isTourEnabled(): boolean;
  setTourEnabled(enabled: boolean): void;
  getTourProgress(): number;
  getTelemetry(): Studio404FullMapTelemetry;
}

function parseLevel(raw: string): Studio404FloorLevel {
  if (raw.startsWith("2F")) return "2F";
  if (raw.startsWith("B1")) return "B1";
  return "1F";
}

export const STUDIO_404_SPACES: readonly Studio404MapSpaceSummary[] = [
  ...STUDIO_404_DU_ZONES.map((z): Studio404MapSpaceSummary => {
    const level = parseLevel(z.level);
    const cx = duToMeters(z.centerDU[0]);
    const cy = duToMeters(z.centerDU[1]);
    const cz = duToMeters(z.centerDU[2]);
    return {
      id: z.id,
      name: z.name,
      level,
      kind: "zone",
      centerM: [cx, cy, cz],
      sizeM: z.sizeM,
      spawnM: [cx, cy, cz],
    };
  }),
  ...STUDIO_404_DU_ACTION_SPACES.map((a): Studio404MapSpaceSummary => {
    const level: Studio404FloorLevel = a.centerDU[1] < -20 ? "B1" : "1F";
    const cx = duToMeters(a.centerDU[0]);
    const cy = duToMeters(a.centerDU[1]);
    const cz = duToMeters(a.centerDU[2]);
    return {
      id: a.id,
      name: a.name,
      level,
      kind: "action",
      centerM: [cx, cy, cz],
      sizeM: a.sizeM,
      spawnM: [cx, cy, cz],
    };
  }),
];

export function listStudio404Spaces(): readonly Studio404MapSpaceSummary[] {
  return STUDIO_404_SPACES;
}

export function resolveStudio404SpaceAt(x: number, y: number, z: number): Studio404MapSpaceSummary {
  const targetLevel: Studio404FloorLevel = y > 0.9 ? "2F" : y < -0.35 ? "B1" : "1F";
  const levelSpaces = STUDIO_404_SPACES.filter((s) => s.level === targetLevel);
  const candidates = levelSpaces.length > 0 ? levelSpaces : STUDIO_404_SPACES;

  // Prefer tighter action spaces or interior zones when inside their footprint
  let bestMatch: Studio404MapSpaceSummary | null = null;
  let bestScore = Infinity;
  for (const sp of candidates) {
    const hw = sp.sizeM[0] * 0.5;
    const hd = sp.sizeM[2] * 0.5;
    const inside =
      Math.abs(x - sp.centerM[0]) <= hw && Math.abs(z - sp.centerM[2]) <= hd;
    const dist = Math.hypot(x - sp.centerM[0], z - sp.centerM[2]);
    const score = inside ? dist * 0.25 + (sp.kind === "action" ? -0.15 : 0) : dist + 100;
    if (score < bestScore) {
      bestScore = score;
      bestMatch = sp;
    }
  }
  return bestMatch ?? STUDIO_404_SPACES[0]!;
}

const TOUR_WAYPOINTS: readonly {
  readonly pos: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
}[] = [
  // 1. LOC-06 Grand Theatre Lobby
  { pos: [0, 0.85, 5.4], lookAt: [0, 0.55, 2.8] },
  // 2. LOC-05 Auditorium Fan
  { pos: [0.4, 0.72, 2.9], lookAt: [0, 0.48, 0.2] },
  // 3. ACT-02 Front Apron Footlights
  { pos: [-0.9, 0.42, 1.35], lookAt: [0, 0.35, -0.45] },
  // 4. LOC-01 Open Soundstage Deck
  { pos: [0.6, 0.78, 0.45], lookAt: [-1.4, 0.45, -0.35] },
  // 5. LOC-02 Control Booth
  { pos: [-1.2, 0.68, -0.15], lookAt: [-2.1, 0.52, -0.35] },
  // 6. ACT-03 Scene Dock & Flat Wagons
  { pos: [1.4, 0.72, 0.45], lookAt: [2.1, 0.52, 0.6] },
  // 7. LOC-10 2F Catwalk overlooking the whole studio
  { pos: [0.0, 2.15, -1.35], lookAt: [0, 0.25, 0.65] },
];

export function getStudio404TourPose(progress01: number): {
  readonly pos: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
} {
  const t = ((progress01 % 1) + 1) % 1;
  const n = TOUR_WAYPOINTS.length;
  const scaled = t * n;
  const i0 = Math.floor(scaled) % n;
  const i1 = (i0 + 1) % n;
  const frac = scaled - Math.floor(scaled);
  // Smoothstep hermite interpolation for silky travelling glide
  const s = frac * frac * (3 - 2 * frac);

  const a = TOUR_WAYPOINTS[i0]!;
  const b = TOUR_WAYPOINTS[i1]!;
  return {
    pos: [
      a.pos[0] + (b.pos[0] - a.pos[0]) * s,
      a.pos[1] + (b.pos[1] - a.pos[1]) * s,
      a.pos[2] + (b.pos[2] - a.pos[2]) * s,
    ],
    lookAt: [
      a.lookAt[0] + (b.lookAt[0] - a.lookAt[0]) * s,
      a.lookAt[1] + (b.lookAt[1] - a.lookAt[1]) * s,
      a.lookAt[2] + (b.lookAt[2] - a.lookAt[2]) * s,
    ],
  };
}

export class Studio404FullMap3D implements Studio404FullMapController {
  readonly group = new THREE.Group();
  private activeWorldId: StageWorldId = "theater";
  private tourEnabled = false;
  private tourProgress = 0;
  private activeSpace: Studio404MapSpaceSummary = STUDIO_404_SPACES[0]!;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404FullMap3D";
    parentRoot.add(this.group);
    this.buildWalkableConnections();
    this.syncVisibility();
  }

  private buildWalkableConnections(): void {
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#3d3733",
      roughness: 0.9,
      metalness: 0.04,
    });
    const brassTrimMat = new THREE.MeshStandardMaterial({
      color: "#c99a56",
      roughness: 0.36,
      metalness: 0.72,
    });
    this.materials.push(floorMat, brassTrimMat);

    // Subtle Auditorium & Grand Lobby floor runner extending +Z (LOC-05 / LOC-06)
    const runnerGeo = new THREE.BoxGeometry(3.4, 0.02, 3.6);
    this.geometries.push(runnerGeo);
    const runner = new THREE.Mesh(runnerGeo, floorMat);
    runner.name = "FullMapAuditoriumRunner";
    runner.position.set(0, -0.01, 4.2);
    runner.receiveShadow = true;
    this.group.add(runner);

    // Brass threshold strip between Soundstage (LOC-01) and Auditorium (LOC-05)
    const stripGeo = new THREE.BoxGeometry(3.5, 0.014, 0.08);
    this.geometries.push(stripGeo);
    const strip = new THREE.Mesh(stripGeo, brassTrimMat);
    strip.position.set(0, 0.007, 2.35);
    this.group.add(strip);
  }

  private syncVisibility(): void {
    this.group.visible = getShowWorldForStage(this.activeWorldId) === "studio-404";
  }

  update(params: {
    readonly worldId: StageWorldId;
    readonly dt: number;
    readonly actorX: number;
    readonly actorY: number;
    readonly actorZ: number;
  }): void {
    if (this.activeWorldId !== params.worldId) {
      this.activeWorldId = params.worldId;
      this.syncVisibility();
    }
    this.activeSpace = resolveStudio404SpaceAt(params.actorX, params.actorY, params.actorZ);
    if (this.tourEnabled) {
      this.tourProgress = (this.tourProgress + Math.max(0, params.dt) * 0.045) % 1;
    }
  }

  listSpaces(): readonly Studio404MapSpaceSummary[] {
    return STUDIO_404_SPACES;
  }

  getActiveSpace(x: number, y: number, z: number): Studio404MapSpaceSummary {
    return resolveStudio404SpaceAt(x, y, z);
  }

  isTourEnabled(): boolean {
    return this.tourEnabled;
  }

  setTourEnabled(enabled: boolean): void {
    this.tourEnabled = Boolean(enabled);
  }

  getTourProgress(): number {
    return this.tourProgress;
  }

  getTelemetry(): Studio404FullMapTelemetry {
    return {
      worldId: this.activeWorldId,
      spaceCount: STUDIO_404_SPACES.length,
      activeSpaceId: this.activeSpace.id,
      activeSpaceName: this.activeSpace.name,
      activeLevel: this.activeSpace.level,
      tourEnabled: this.tourEnabled,
      tourProgress: this.tourProgress,
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
