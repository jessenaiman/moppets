/**
 * Unified Pure-TypeScript Navigable 3D Map Location Registry (`S-25` / `D-14` / `D-15`).
 *
 * Zero Three.js or React imports so domain simulation (`?play`), collision/surface physics
 * (`stageSurface.ts`), WebGPU `StudioMapKit3D`, and HUD map overlays share one source of truth:
 *  - Connects Studio 404 Zones 01–05 (`theater`, `s404-control-booth`, `s404-crt-riser`,
 *    `s404-workbench`, `s404-auditorium`) continuously on foot via walkable corridors (`D-14`).
 *  - Turns `S404_MAP_BEACONS` (`s404-habitat-map`) and `FARM_MAP_BEACONS` (`farm-world-map`)
 *    into walkable 3D travel portals into all 27 `StageWorldId` locations (`D-14`).
 *  - Supplies walkable bounds, circle/AABB obstacle colliders, open-ground stage placement pads,
 *    exterior sky flags, and `scene3dReady` flags (`D-11`, `D-15`).
 */
import { STAGE_WORLDS, type StageWorldId, type StageWorldSpec } from "./stageWorlds.ts";
import { STUDIO_404_V8_ROOMS } from "./worlds/v8RoomRegistry.ts";
import { STUDIO_404_WALK_BOUNDS } from "./worlds/studio404WalkField.ts";
import {
  FARM_DEFAULT_SPAWN,
  FARM_OBSTACLES,
  FARM_WALK_BOUNDS,
} from "./worlds/winterFarmWalkField.ts";

export type ShowWorldId = "studio-404" | "macdonald-farm";

export const SHOW_WORLD_IDS: readonly ShowWorldId[] = ["studio-404", "macdonald-farm"] as const;

export interface ShowWorldMeta {
  readonly id: ShowWorldId;
  readonly label: string;
  readonly shortLabel: string;
  readonly defaultStageWorldId: StageWorldId;
  readonly hubWorldId: StageWorldId;
}

export const SHOW_WORLD_META: Readonly<Record<ShowWorldId, ShowWorldMeta>> = {
  "studio-404": {
    id: "studio-404",
    label: "Studio 404 · Moppets & Misfits",
    shortLabel: "Studio 404",
    defaultStageWorldId: "theater",
    hubWorldId: "theater",
  },
  "macdonald-farm": {
    id: "macdonald-farm",
    label: "Old MacDonald's Farm",
    shortLabel: "MacDonald's Farm",
    defaultStageWorldId: "winter-farm",
    hubWorldId: "farm-world-map",
  },
};

export type MapLocationFamily = "studio404-lot" | "studio404-wing" | "map-hub" | "farm" | "showcase";

export interface MapWalkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type MapObstacleCollider =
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

export interface MapPortalBeacon {
  readonly id: string;
  readonly label: string;
  readonly kind: "corridor" | "beacon";
  readonly x: number;
  readonly z: number;
  readonly triggerRadius: number;
  readonly colorHex: string;
  readonly targetWorldId: StageWorldId;
  readonly targetSpawn: {
    readonly x: number;
    readonly z: number;
    readonly facingYaw: number;
  };
}

export interface MapOpenStageZone {
  readonly id: string;
  readonly label: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly maxRadius: number;
  readonly defaultFacingYaw: number;
}

export interface MapLocationSpec {
  readonly id: StageWorldId;
  readonly world: StageWorldSpec;
  readonly zoneCode: string;
  readonly family: MapLocationFamily;
  /** True once full 3D scene models are ready to switch from simplified default to standard 3D player (`D-11`, `D-15`). */
  readonly scene3dReady: boolean;
  /** True for outdoor backlots/pastures that mount `SkyMesh` atmospheric scattering (`threejs-atmosphere-aerial-perspective`). */
  readonly exteriorSky: boolean;
  /** Optional `.spz` / `.splat` backdrop asset URL (`r186+` native `GaussianSplat`). */
  readonly splatBackdropUrl?: string;
  readonly walkBounds: MapWalkBounds;
  readonly spawnPoint: {
    readonly x: number;
    readonly z: number;
    readonly facingYaw: number;
  };
  readonly defaultStageAnchor: {
    readonly x: number;
    readonly z: number;
    readonly facingYaw: number;
    readonly radius: number;
  };
  readonly obstacles: readonly MapObstacleCollider[];
  readonly stageZones: readonly MapOpenStageZone[];
  readonly portals: readonly MapPortalBeacon[];
}

const DEFAULT_STUDIO_BOUNDS: MapWalkBounds = {
  minX: -6.2,
  maxX: 6.2,
  minZ: -4.4,
  maxZ: 4.1,
};

const DEFAULT_SET_BOUNDS: MapWalkBounds = {
  minX: -5.2,
  maxX: 5.2,
  minZ: -3.6,
  maxZ: 3.4,
};

const OVERWORLD_MAP_BOUNDS: MapWalkBounds = {
  minX: -6.6,
  maxX: 6.6,
  minZ: -4.8,
  maxZ: 4.8,
};

const S404_HUB_PORTAL = (x: number, z: number): MapPortalBeacon => ({
  id: "return-s404-map",
  label: "Studio 404 Map Hub",
  kind: "beacon",
  x,
  z,
  triggerRadius: 0.72,
  colorHex: "#62f7ff",
  targetWorldId: "s404-habitat-map",
  targetSpawn: { x: 0, z: 2.8, facingYaw: 0 },
});

const FARM_HUB_PORTAL = (x: number, z: number): MapPortalBeacon => ({
  id: "return-farm-map",
  label: "Valley Map Hub",
  kind: "beacon",
  x,
  z,
  triggerRadius: 0.72,
  colorHex: "#ffe680",
  targetWorldId: "farm-world-map",
  targetSpawn: { x: 0, z: 3.1, facingYaw: 0 },
});

function buildS404HabitatBeacons(): readonly MapPortalBeacon[] {
  const entries: readonly {
    id: string;
    label: string;
    u: number;
    v: number;
    color: string;
    target: StageWorldId;
  }[] = [
    { id: "loc-01", label: "LOC-01 Main Stage", u: 0.0, v: 0.04, color: "#ffcf7d", target: "theater" },
    { id: "loc-02", label: "LOC-02 Control Booth", u: -0.33, v: -0.08, color: "#ff7e66", target: "s404-control-booth" },
    { id: "loc-03", label: "LOC-03 CRT Riser", u: 0.0, v: 0.24, color: "#68f0e4", target: "s404-crt-riser" },
    { id: "loc-04", label: "LOC-04 Workbench", u: 0.34, v: -0.24, color: "#ffbe6b", target: "s404-workbench" },
    { id: "loc-05", label: "LOC-05 Auditorium Doors", u: 0.0, v: -0.43, color: "#ffd87a", target: "s404-auditorium" },
    { id: "loc-07", label: "LOC-07 Club 404", u: 0.34, v: 0.15, color: "#ffab62", target: "s404-club" },
    { id: "loc-08", label: "LOC-08 Spark Pit", u: 0.36, v: -0.14, color: "#72f592", target: "s404-spark-pit" },
    { id: "loc-09", label: "LOC-09 Quiet Box", u: -0.33, v: 0.26, color: "#8cb4ff", target: "s404-quiet-box" },
    { id: "loc-10", label: "LOC-10 Makers Bridge", u: 0.33, v: 0.31, color: "#e5c27c", target: "makers-bridge" },
    { id: "loc-11", label: "LOC-11 Deep Stacks", u: -0.01, v: 0.34, color: "#b6d4e8", target: "s404-deep-stacks" },
  ];

  const mapped: MapPortalBeacon[] = entries.map((b) => ({
    id: `s404-beacon-${b.id}`,
    label: b.label,
    kind: "beacon",
    x: Number((b.u * 12.0).toFixed(2)),
    z: Number((-b.v * 8.4).toFixed(2)),
    triggerRadius: 0.68,
    colorHex: b.color,
    targetWorldId: b.target,
    targetSpawn: { x: 0, z: 1.65, facingYaw: 0 },
  }));

  // Showcase backlot & Farm Valley travel beacons along the south diorama promenade
  mapped.push(
    {
      id: "s404-to-playroom",
      label: "Playroom Soundstage",
      kind: "beacon",
      x: -5.2,
      z: 3.8,
      triggerRadius: 0.68,
      colorHex: "#7ae6d4",
      targetWorldId: "playroom",
      targetSpawn: { x: 0, z: 1.6, facingYaw: 0 },
    },
    {
      id: "s404-to-storybook",
      label: "Pop-Up Storybook Desk",
      kind: "beacon",
      x: -2.8,
      z: 4.0,
      triggerRadius: 0.68,
      colorHex: "#f5c26b",
      targetWorldId: "storybook",
      targetSpawn: { x: 0, z: 1.4, facingYaw: 0 },
    },
    {
      id: "s404-to-cosmic",
      label: "Cosmic Observatory",
      kind: "beacon",
      x: 2.8,
      z: 4.0,
      triggerRadius: 0.68,
      colorHex: "#74e8ff",
      targetWorldId: "cosmic",
      targetSpawn: { x: 0, z: 1.8, facingYaw: 0 },
    },
    {
      id: "s404-to-canopy",
      label: "Moonlit Canopy",
      kind: "beacon",
      x: 4.4,
      z: 3.9,
      triggerRadius: 0.68,
      colorHex: "#9ccfd1",
      targetWorldId: "canopy",
      targetSpawn: { x: 0, z: 1.2, facingYaw: 0 },
    },
  );

  return mapped;
}

function buildFarmHabitatBeacons(): readonly MapPortalBeacon[] {
  const entries: readonly {
    id: string;
    label: string;
    u: number;
    v: number;
    color: string;
    target: StageWorldId;
  }[] = [
    { id: "01", label: "01 Farmhouse Porch", u: -0.37, v: 0.25, color: "#ffcf78", target: "farmhouse-porch" },
    { id: "02", label: "02 Winter Barn Stage", u: -0.04, v: 0.16, color: "#ff9b70", target: "winter-farm" },
    { id: "03", label: "03 Frosty Furrows", u: 0.34, v: 0.11, color: "#ffd98c", target: "frosty-fields" },
    { id: "05", label: "05 Oak Cow Pasture", u: 0.13, v: 0.12, color: "#bfe89c", target: "oak-cow-pasture" },
    { id: "06", label: "06 Hilltop Bell", u: 0.25, v: 0.34, color: "#ffe880", target: "hilltop-bell-pavilion" },
    { id: "08", label: "08 Baking Cottage", u: 0.42, v: 0.14, color: "#ffba78", target: "baking-cottage" },
    { id: "10", label: "10 School Playground", u: -0.17, v: -0.04, color: "#9ee6ff", target: "school-playground" },
    { id: "14", label: "14 Duck Pond Bridge", u: -0.26, v: -0.34, color: "#80d4ff", target: "duck-pond-bridge" },
    { id: "15", label: "15 Pig Pen Yard", u: 0.01, v: -0.27, color: "#f5a7b8", target: "pig-pen-yard" },
    { id: "16", label: "16 Horse Stable", u: 0.33, v: -0.29, color: "#ffb86c", target: "horse-stable-corral" },
  ];

  const mapped: MapPortalBeacon[] = entries.map((b) => ({
    id: `farm-beacon-${b.id}`,
    label: b.label,
    kind: "beacon",
    x: Number((b.u * 12.2).toFixed(2)),
    z: Number((-b.v * 8.4).toFixed(2)),
    triggerRadius: 0.68,
    colorHex: b.color,
    targetWorldId: b.target,
    targetSpawn: { x: 0, z: 1.35, facingYaw: 0 },
  }));

  mapped.push(
    {
      id: "farm-to-caravan",
      label: "Meadow Caravan Parade",
      kind: "beacon",
      x: -4.8,
      z: 3.8,
      triggerRadius: 0.68,
      colorHex: "#ffb86c",
      targetWorldId: "caravan",
      targetSpawn: { x: -0.6, z: 0.1, facingYaw: 0 },
    },
  );

  return mapped;
}

function makeWingSpec(params: {
  id: StageWorldId;
  zoneCode: string;
  family: MapLocationFamily;
  scene3dReady: boolean;
  exteriorSky: boolean;
  walkBounds?: MapWalkBounds;
  spawnPoint?: { x: number; z: number; facingYaw: number };
  defaultStageAnchor?: { x: number; z: number; facingYaw: number; radius: number };
  obstacles?: readonly MapObstacleCollider[];
  stageZones?: readonly MapOpenStageZone[];
  portals: readonly MapPortalBeacon[];
}): MapLocationSpec {
  const world = STAGE_WORLDS[params.id];
  const bounds = params.walkBounds ?? DEFAULT_SET_BOUNDS;
  const anchor = params.defaultStageAnchor ?? { x: 0, z: 0.45, facingYaw: 0, radius: 2.1 };
  return {
    id: params.id,
    world,
    zoneCode: params.zoneCode,
    family: params.family,
    scene3dReady: params.scene3dReady,
    exteriorSky: params.exteriorSky,
    walkBounds: bounds,
    spawnPoint: params.spawnPoint ?? { x: 0, z: 1.65, facingYaw: 0 },
    defaultStageAnchor: anchor,
    obstacles: params.obstacles ?? [],
    stageZones: params.stageZones ?? [
      {
        id: `${params.id}-center-pad`,
        label: `${world.shortLabel} Center Stage Pad`,
        centerX: anchor.x,
        centerZ: anchor.z,
        maxRadius: anchor.radius,
        defaultFacingYaw: anchor.facingYaw,
      },
    ],
    portals: params.portals,
  };
}

const BASE_LOCATIONS: Readonly<Record<StageWorldId, MapLocationSpec>> = {
  // === Canonical Full Walkable 15-Space Studio 404 Master Map (`LOC-01..11` + `ACT-01..04`) ===
  theater: makeWingSpec({
    id: "theater",
    zoneCode: "LOC-01",
    family: "studio404-lot",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS.theater!.walkBounds,
    spawnPoint: { x: 0, z: 1.45, facingYaw: 0 },
    defaultStageAnchor: { x: 0, z: 0.25, facingYaw: 0, radius: 2.35 },
    obstacles: [],
    stageZones: [
      { id: "loc01-downstage", label: "LOC-01 Main Soundstage Floor", centerX: 0, centerZ: 0.55, maxRadius: 2.5, defaultFacingYaw: 0 },
      { id: "loc01-west-apron", label: "West Soundstage Wing", centerX: -3.2, centerZ: 1.15, maxRadius: 1.75, defaultFacingYaw: 0.32 },
      { id: "loc01-east-apron", label: "East Soundstage Wing", centerX: 3.2, centerZ: 1.15, maxRadius: 1.75, defaultFacingYaw: -0.32 },
    ],
    portals: [S404_HUB_PORTAL(-5.6, 10.4)],
  }),
  "s404-control-booth": makeWingSpec({
    id: "s404-control-booth",
    zoneCode: "LOC-02",
    family: "studio404-lot",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-control-booth"]!.walkBounds,
    spawnPoint: {
      x: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerX,
      z: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerZ,
      facingYaw: 0,
    },
    defaultStageAnchor: {
      x: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerX,
      z: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerZ,
      facingYaw: 0,
      radius: 1.8,
    },
    obstacles: [],
    stageZones: [
      {
        id: "loc02-patch-bay",
        label: "Control Booth Patch Apron",
        centerX: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerX,
        centerZ: STUDIO_404_V8_ROOMS["s404-control-booth"]!.centerZ,
        maxRadius: 1.8,
        defaultFacingYaw: 0,
      },
    ],
    portals: [],
  }),
  "s404-crt-riser": makeWingSpec({
    id: "s404-crt-riser",
    zoneCode: "LOC-03",
    family: "studio404-lot",
    scene3dReady: false,
    exteriorSky: false,
    walkBounds: DEFAULT_SET_BOUNDS,
    obstacles: [
      { id: "crt-wall", kind: "box", minX: -3.8, maxX: 3.8, minZ: -3.6, maxZ: -2.35, label: "Rear CRT Monitor Wall" },
    ],
    stageZones: [
      { id: "loc03-riser-deck", label: "Click's CRT Riser Deck", centerX: 0, centerZ: -1.35, maxRadius: 1.8, defaultFacingYaw: 0 },
      { id: "loc03-forestage", label: "CRT Forecourt Floor", centerX: 0, centerZ: 0.85, maxRadius: 2.2, defaultFacingYaw: 0 },
    ],
    portals: [
      {
        id: "loc03-to-loc01-south",
        label: "South Arch -> LOC-01 Main Stage",
        kind: "corridor",
        x: 0,
        z: 3.05,
        triggerRadius: 0.76,
        colorHex: "#ffcf7d",
        targetWorldId: "theater",
        targetSpawn: { x: 0, z: -3.05, facingYaw: 0 },
      },
      S404_HUB_PORTAL(4.3, 2.85),
    ],
  }),
  "s404-workbench": makeWingSpec({
    id: "s404-workbench",
    zoneCode: "LOC-04",
    family: "studio404-lot",
    scene3dReady: false,
    exteriorSky: false,
    walkBounds: DEFAULT_SET_BOUNDS,
    obstacles: [
      { id: "caretaker-bench", kind: "box", minX: -2.8, maxX: 2.8, minZ: -3.4, maxZ: -2.1, label: "Caretaker Workbench" },
      { id: "av-cart", kind: "circle", x: 3.1, z: -1.2, radius: 0.65, label: "Rolling AV Cart" },
    ],
    stageZones: [
      { id: "loc04-bench-floor", label: "Workbench Clear Bay", centerX: -0.35, centerZ: 0.65, maxRadius: 2.05, defaultFacingYaw: 0 },
    ],
    portals: [
      {
        id: "loc04-to-loc01-west",
        label: "West Doorway -> LOC-01 Main Stage",
        kind: "corridor",
        x: -4.75,
        z: -0.25,
        triggerRadius: 0.76,
        colorHex: "#ffcf7d",
        targetWorldId: "theater",
        targetSpawn: { x: 4.7, z: -0.25, facingYaw: -Math.PI * 0.5 },
      },
      S404_HUB_PORTAL(4.3, 2.85),
    ],
  }),
  "s404-auditorium": makeWingSpec({
    id: "s404-auditorium",
    zoneCode: "LOC-05",
    family: "studio404-lot",
    scene3dReady: false,
    exteriorSky: false,
    spawnPoint: { x: 0, z: 10.2, facingYaw: 0 },
    walkBounds: DEFAULT_SET_BOUNDS,
    obstacles: [
      { id: "auditorium-pillar-l", kind: "circle", x: -3.4, z: -2.2, radius: 0.55, label: "Left Lobby Brass Stanchion" },
      { id: "auditorium-pillar-r", kind: "circle", x: 3.4, z: -2.2, radius: 0.55, label: "Right Lobby Brass Stanchion" },
    ],
    stageZones: [
      { id: "loc05-threshold", label: "Golden Nightlight Lobby Pad", centerX: 0, centerZ: 0.5, maxRadius: 2.35, defaultFacingYaw: 0 },
    ],
    portals: [
      {
        id: "loc05-to-loc01-north",
        label: "North Doors -> LOC-01 Main Stage",
        kind: "corridor",
        x: 0,
        z: -3.15,
        triggerRadius: 0.78,
        colorHex: "#ffcf7d",
        targetWorldId: "theater",
        targetSpawn: { x: 0, z: 2.85, facingYaw: Math.PI },
      },
      S404_HUB_PORTAL(4.3, 2.85),
    ],
  }),

  // === Studio 404 Secondary Wings (`LOC-07..11`) ===
  "s404-club": makeWingSpec({
    id: "s404-club",
    zoneCode: "LOC-07",
    family: "studio404-wing",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-club"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["s404-club"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-club"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["s404-club"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-club"]!.centerZ, facingYaw: 0, radius: 1.8 },
    portals: [],
  }),
  "s404-spark-pit": makeWingSpec({
    id: "s404-spark-pit",
    zoneCode: "LOC-08",
    family: "studio404-wing",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-spark-pit"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["s404-spark-pit"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-spark-pit"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["s404-spark-pit"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-spark-pit"]!.centerZ, facingYaw: 0, radius: 1.8 },
    portals: [],
  }),
  "s404-quiet-box": makeWingSpec({
    id: "s404-quiet-box",
    zoneCode: "LOC-09",
    family: "studio404-wing",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-quiet-box"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["s404-quiet-box"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-quiet-box"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["s404-quiet-box"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-quiet-box"]!.centerZ, facingYaw: 0, radius: 1.6 },
    portals: [],
  }),
  "makers-bridge": makeWingSpec({
    id: "makers-bridge",
    zoneCode: "LOC-10",
    family: "studio404-wing",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["makers-bridge"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerX, z: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerX, z: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerZ, facingYaw: 0, radius: 1.8 },
    stageZones: [
      { id: "loc10-catwalk", label: "Makers' Bridge Catwalk Deck", centerX: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerX, centerZ: STUDIO_404_V8_ROOMS["makers-bridge"]!.centerZ, maxRadius: 1.9, defaultFacingYaw: 0 },
    ],
    portals: [],
  }),
  "s404-deep-stacks": makeWingSpec({
    id: "s404-deep-stacks",
    zoneCode: "LOC-11",
    family: "studio404-wing",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-deep-stacks"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["s404-deep-stacks"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-deep-stacks"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["s404-deep-stacks"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-deep-stacks"]!.centerZ, facingYaw: 0, radius: 1.8 },
    portals: [],
  }),

  // === Interactive Overworld Map Hubs (`D-14`) ===
  "s404-habitat-map": makeWingSpec({
    id: "s404-habitat-map",
    zoneCode: "LOC-06",
    family: "studio404-lot",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: STUDIO_404_V8_ROOMS["s404-habitat-map"]!.walkBounds,
    spawnPoint: { x: STUDIO_404_V8_ROOMS["s404-habitat-map"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-habitat-map"]!.centerZ, facingYaw: 0 },
    defaultStageAnchor: { x: STUDIO_404_V8_ROOMS["s404-habitat-map"]!.centerX, z: STUDIO_404_V8_ROOMS["s404-habitat-map"]!.centerZ, facingYaw: 0, radius: 1.8 },
    portals: [],
  }),
  "farm-world-map": makeWingSpec({
    id: "farm-world-map",
    zoneCode: "MAP-FARM",
    family: "map-hub",
    scene3dReady: true,
    exteriorSky: true,
    walkBounds: OVERWORLD_MAP_BOUNDS,
    spawnPoint: { x: 0, z: 2.85, facingYaw: 0 },
    defaultStageAnchor: { x: 0, z: 0.75, facingYaw: 0, radius: 1.55 },
    portals: buildFarmHabitatBeacons(),
  }),

  // === Showcase 3D Sets ===
  playroom: makeWingSpec({
    id: "playroom",
    zoneCode: "SET-PLAY",
    family: "showcase",
    scene3dReady: true,
    exteriorSky: false,
    obstacles: [{ id: "pegboard-corner", kind: "box", minX: -4.8, maxX: 4.8, minZ: -3.6, maxZ: -2.6, label: "Toybox Pegboard Wall" }],
    portals: [S404_HUB_PORTAL(4.2, 2.8)],
  }),
  storybook: makeWingSpec({
    id: "storybook",
    zoneCode: "SET-BOOK",
    family: "showcase",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: { minX: -3.9, maxX: 3.9, minZ: -1.9, maxZ: 2.3 },
    obstacles: [{ id: "lantern-gatehouse", kind: "circle", x: 0, z: -1.65, radius: 1.32, label: "Pop-Up Lantern Gatehouse" }],
    stageZones: [{ id: "book-spread", label: "Open Pop-Up Page Spread", centerX: 0, centerZ: 0.65, maxRadius: 1.85, defaultFacingYaw: 0 }],
    portals: [S404_HUB_PORTAL(3.3, 1.85)],
  }),
  cosmic: makeWingSpec({
    id: "cosmic",
    zoneCode: "SET-COSMIC",
    family: "showcase",
    scene3dReady: true,
    exteriorSky: false,
    walkBounds: { minX: -4.6, maxX: 4.6, minZ: -4.2, maxZ: 4.2 },
    obstacles: [
      { id: "orrery-left", kind: "circle", x: -3.45, z: -3.1, radius: 0.74, label: "Brass Telescope Pillar" },
      { id: "orrery-right", kind: "circle", x: 3.45, z: -3.1, radius: 0.74, label: "Celestial Orrery Pillar" },
    ],
    portals: [S404_HUB_PORTAL(3.6, 2.8)],
  }),
  canopy: makeWingSpec({
    id: "canopy",
    zoneCode: "SET-CANOPY",
    family: "showcase",
    scene3dReady: true,
    exteriorSky: true,
    walkBounds: { minX: -4.4, maxX: 4.4, minZ: -2.8, maxZ: 2.8 },
    portals: [S404_HUB_PORTAL(3.6, 2.2)],
  }),
  caravan: makeWingSpec({
    id: "caravan",
    zoneCode: "SET-CARAVAN",
    family: "showcase",
    scene3dReady: true,
    exteriorSky: true,
    walkBounds: { minX: -3.2, maxX: 2.9, minZ: -1.4, maxZ: 1.4 },
    spawnPoint: { x: -0.65, z: 0.1, facingYaw: 0 },
    defaultStageAnchor: { x: -0.65, z: -0.1, facingYaw: 0, radius: 1.45 },
    portals: [FARM_HUB_PORTAL(-2.75, 0.95)],
  }),

  // === Farm Valley Locations ===
  "winter-farm": makeWingSpec({
    id: "winter-farm",
    zoneCode: "FARM-09",
    family: "farm",
    scene3dReady: true,
    exteriorSky: true,
    walkBounds: FARM_WALK_BOUNDS,
    spawnPoint: { x: FARM_DEFAULT_SPAWN[0], z: FARM_DEFAULT_SPAWN[2], facingYaw: 0 },
    defaultStageAnchor: { x: -13.25, z: 7.0, facingYaw: 0, radius: 3.4 },
    obstacles: FARM_OBSTACLES,
    stageZones: [
      { id: "farm09-school-yard", label: "Zone 09 Farm School Yard", centerX: -13.25, centerZ: 7.0, maxRadius: 3.4, defaultFacingYaw: 0 },
      { id: "farm04-red-barn-hub", label: "Zone 04 Red Barn Paddock", centerX: 0.3, centerZ: -8.6, maxRadius: 3.0, defaultFacingYaw: 0 },
      { id: "farm06-bell-overlook", label: "Zone 06 Hilltop Bell Pavilion", centerX: 27.5, centerZ: -16.9, maxRadius: 2.2, defaultFacingYaw: -0.35 },
      { id: "farm14-pond-bank", label: "Zone 14 Safe Pond Bank", centerX: -15.5, centerZ: 10.4, maxRadius: 2.4, defaultFacingYaw: 0 },
    ],
    portals: [FARM_HUB_PORTAL(-7.5, 16.5)],
  }),
  "farmhouse-porch": makeWingSpec({
    id: "farmhouse-porch",
    zoneCode: "FARM-01",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.1, 2.65)],
  }),
  "frosty-fields": makeWingSpec({
    id: "frosty-fields",
    zoneCode: "FARM-03",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.3, 2.85)],
  }),
  "oak-cow-pasture": makeWingSpec({
    id: "oak-cow-pasture",
    zoneCode: "FARM-05",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.3, 2.85)],
  }),
  "hilltop-bell-pavilion": makeWingSpec({
    id: "hilltop-bell-pavilion",
    zoneCode: "FARM-06",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.0, 2.6)],
  }),
  "baking-cottage": makeWingSpec({
    id: "baking-cottage",
    zoneCode: "FARM-08",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.1, 2.65)],
  }),
  "school-playground": makeWingSpec({
    id: "school-playground",
    zoneCode: "FARM-10",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.3, 2.85)],
  }),
  "duck-pond-bridge": makeWingSpec({
    id: "duck-pond-bridge",
    zoneCode: "FARM-14",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.2, 2.65)],
  }),
  "pig-pen-yard": makeWingSpec({
    id: "pig-pen-yard",
    zoneCode: "FARM-15",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.3, 2.85)],
  }),
  "horse-stable-corral": makeWingSpec({
    id: "horse-stable-corral",
    zoneCode: "FARM-16",
    family: "farm",
    scene3dReady: false,
    exteriorSky: true,
    portals: [FARM_HUB_PORTAL(4.3, 2.85)],
  }),
};

const runtimeReadyOverrides = new Map<StageWorldId, boolean>();
const dynamicObstacleOverrides = new Map<StageWorldId, readonly MapObstacleCollider[]>();

export function setDynamicLocationObstacles(
  worldId: StageWorldId,
  obstacles: readonly MapObstacleCollider[] | null,
): void {
  if (!obstacles || obstacles.length === 0) {
    dynamicObstacleOverrides.delete(worldId);
  } else {
    dynamicObstacleOverrides.set(worldId, obstacles);
  }
}

export function getDynamicLocationObstacles(worldId: StageWorldId): readonly MapObstacleCollider[] {
  return dynamicObstacleOverrides.get(worldId) ?? [];
}

export function clearDynamicLocationObstacles(worldId?: StageWorldId): void {
  if (worldId) {
    dynamicObstacleOverrides.delete(worldId);
  } else {
    dynamicObstacleOverrides.clear();
  }
}

export function isShowWorldId(id?: string | null): id is ShowWorldId {
  return id === "studio-404" || id === "macdonald-farm";
}

export function getShowWorldForStage(worldId: StageWorldId): ShowWorldId {
  const loc = BASE_LOCATIONS[worldId];
  if (loc.family === "farm" || worldId === "farm-world-map" || worldId === "caravan") {
    return "macdonald-farm";
  }
  return "studio-404";
}

export function isStageWorldInShow(worldId: StageWorldId, showId: ShowWorldId): boolean {
  return getShowWorldForStage(worldId) === showId;
}

export function getDefaultStageWorldForShow(showId: ShowWorldId): StageWorldId {
  return SHOW_WORLD_META[showId].defaultStageWorldId;
}

export function setMapLocation3dReady(worldId: StageWorldId, ready: boolean): void {
  runtimeReadyOverrides.set(worldId, ready);
}

export function isMapLocation3dReady(worldId: StageWorldId): boolean {
  return runtimeReadyOverrides.get(worldId) ?? BASE_LOCATIONS[worldId].scene3dReady;
}

export function getMapLocation(worldId: StageWorldId): MapLocationSpec {
  const base = BASE_LOCATIONS[worldId];
  const ov = runtimeReadyOverrides.get(worldId);
  const dynObs = dynamicObstacleOverrides.get(worldId);
  if ((ov === undefined || ov === base.scene3dReady) && !dynObs) {
    return base;
  }
  const mergedObstacles = dynObs
    ? [
        ...base.obstacles.filter((b) => !dynObs.some((d) => d.id === b.id)),
        ...dynObs,
      ]
    : base.obstacles;
  return {
    ...base,
    scene3dReady: ov ?? base.scene3dReady,
    obstacles: mergedObstacles,
  };
}

export function listMapLocations(): readonly MapLocationSpec[] {
  return (Object.keys(BASE_LOCATIONS) as StageWorldId[]).map(getMapLocation);
}

export function listMapLocationsForShow(showId: ShowWorldId): readonly MapLocationSpec[] {
  return listMapLocations().filter((loc) => isStageWorldInShow(loc.id, showId));
}

export function listStageWorldsForShow(showId: ShowWorldId): readonly StageWorldSpec[] {
  return listMapLocationsForShow(showId).map((loc) => loc.world);
}

export function findTriggeredMapPortal(
  worldId: StageWorldId,
  x: number,
  z: number,
): MapPortalBeacon | null {
  const loc = BASE_LOCATIONS[worldId];
  for (const portal of loc.portals) {
    if (Math.hypot(x - portal.x, z - portal.z) <= portal.triggerRadius) {
      return portal;
    }
  }
  return null;
}

export interface StagePlacementValidation {
  readonly valid: boolean;
  readonly reason?: string;
}

/**
 * Real-time clearance check (`S-25` Req 4 / `S-28`) verifying whether a portable stage
 * of `radius` centered at `(centerX, centerZ)` fits inside walkable bounds without
 * intersecting obstacle colliders or doorway/beacon portals.
 */
export function validateStagePlacementOnMap(
  worldId: StageWorldId,
  centerX: number,
  centerZ: number,
  radius: number,
): StagePlacementValidation {
  const loc = BASE_LOCATIONS[worldId];
  const r = Math.max(0.6, radius);
  const margin = 0.25;

  if (
    centerX - r < loc.walkBounds.minX + margin ||
    centerX + r > loc.walkBounds.maxX - margin ||
    centerZ - r < loc.walkBounds.minZ + margin ||
    centerZ + r > loc.walkBounds.maxZ - margin
  ) {
    return { valid: false, reason: "Too close to location boundary edge." };
  }

  for (const obs of loc.obstacles) {
    if (obs.kind === "circle") {
      if (Math.hypot(centerX - obs.x, centerZ - obs.z) < r + obs.radius + 0.15) {
        return { valid: false, reason: `Blocked by ${obs.label}.` };
      }
    } else {
      const clampedX = Math.max(obs.minX, Math.min(obs.maxX, centerX));
      const clampedZ = Math.max(obs.minZ, Math.min(obs.maxZ, centerZ));
      if (Math.hypot(centerX - clampedX, centerZ - clampedZ) < r + 0.15) {
        return { valid: false, reason: `Blocked by ${obs.label}.` };
      }
    }
  }

  for (const portal of loc.portals) {
    const clearDist =
      portal.kind === "beacon"
        ? portal.triggerRadius * 0.95
        : r + portal.triggerRadius * 0.65;
    if (Math.hypot(centerX - portal.x, centerZ - portal.z) < clearDist) {
      return { valid: false, reason: `Keep doorway/beacon "${portal.label}" clear.` };
    }
  }

  return { valid: true };
}
