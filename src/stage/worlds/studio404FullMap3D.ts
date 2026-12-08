/**
 * S-52 / S-53 / S-54: Full Walkable 15-Space Studio 404 Master Map (`LOC-01..11` + `ACT-01..04`)
 * built from real sliced `Paper_02`–`Paper_12` die-cut cardstock cutouts, Law 9 open 3D stairs &
 * recessed B1 chambers, and `THREE.InstancedMesh` for ultra-low draw calls.
 *
 * 100% hardware WebGL2 + NodeBuilder (`three@0.187.0`) safe — zero `THREE.ShaderMaterial`,
 * matte cardstock `MeshStandardMaterial` (`roughness: 1.0, metalness: 0.0`).
 */
import * as THREE from "three";
import { getShowWorldForStage } from "../mapLocations.ts";
import {
  loadStudio404CutoutTexture,
  PaperFoldRig,
  type Studio404RoomFoldMap,
  type Studio404RoomId,
  type Studio404Occupancy,
} from "../papercraft/studio404PapercraftSet3D.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { makeScallopedSeatBackShape, type Studio404PrintKind } from "./papercraftCraftPrimitives.ts";
import { makeMatteCraftMaterial } from "./craftSurfaceTextures.ts";
import { getCachedSvgCardboardTexture } from "./papercraftSvgKit.ts";
import type { MovableWagonMount } from "./studio404CardboardMaquette3D.ts";
import {
  STUDIO_404_FLOOR_2F_Y,
  STUDIO_404_FLOOR_B1_Y,
  STUDIO_404_GEOM,
  STUDIO_404_HOUSE_BACK_Y,
  STUDIO_404_HOUSE_FRONT_Y,
  STUDIO_404_RAKE_Z0,
  STUDIO_404_RAKE_Z1,
  STUDIO_404_RISER_TOP_Y,
  STUDIO_404_SPACE_SPAWNS,
  STUDIO_404_STAGE_FRONT_Z,
} from "./studio404WalkField.ts";

/** Slope of the raked 404-seat fan (`-0.86m -> -0.36m` over `z = 3.4..7.6`). */
const RAKE_ANGLE = Math.atan2(STUDIO_404_HOUSE_BACK_Y - STUDIO_404_HOUSE_FRONT_Y, STUDIO_404_RAKE_Z1 - STUDIO_404_RAKE_Z0);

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
  readonly folded: boolean;
}

export interface Studio404FoldableTarget {
  setFolded(folded: boolean): void;
  isFolded?(): boolean;
  /** Hybrid indoor rooms: `true` = folded flat (global fold is delivered through `setFolded`). */
  setRoomsFolded?(rooms: Studio404RoomFoldMap, immediate?: boolean): void;
  /** Leader `(x, y, z)` every frame (overhead-truss / B1 cutaway sightline fixes). */
  setOccupancy?(occupancy: Studio404Occupancy): void;
}

export type Studio404RoomUp = Record<Exclude<Studio404RoomId, "home">, boolean>;

const inStageStairsXZ = (x: number, z: number): boolean =>
  z >= 2.4 && z <= 3.4 && ((x >= -5.4 && x <= -4.1) || (x >= 4.2 && x <= 5.4));

/**
 * Which hybrid indoor rooms should be standing for a player at `(x, y, z)` (inside the room or approaching its
 * threshold). `prev` adds hysteresis so rooms don't chatter at their boundary. `home` (LOC-01/03/04) always stands.
 */
export function resolveStudio404RoomsUp(
  x: number,
  y: number,
  z: number,
  prev?: Partial<Studio404RoomUp>,
): Studio404RoomUp {
  const m = (r: keyof Studio404RoomUp): number => (prev?.[r] ? 0.45 : 0);
  const onStage = y > -0.3;
  return {
    booth:
      (onStage && y < 1.4 && z <= STUDIO_404_STAGE_FRONT_Z + 0.6 + m("booth")) ||
      (y > 0.55 && x < -3.9 + m("booth") && z >= -3.6 && z <= -0.8),
    quiet: onStage && y < 1.4 && x < -2.6 + m("quiet") && z < -2.0 + m("quiet"),
    club: y > 0.55 || (onStage && x > 3.6 - m("club") && z >= 1.0 - m("club") && z <= STUDIO_404_STAGE_FRONT_Z + m("club")),
    b1:
      (y < -0.12 && z < STUDIO_404_STAGE_FRONT_Z && !inStageStairsXZ(x, z)) ||
      (onStage && x >= 2.65 - m("b1") && x <= 4.35 + m("b1") && z >= 1.15 - m("b1") && z <= 2.15 + m("b1")),
    audience: z > 2.2 - m("audience"),
  };
}

export interface Studio404FullMapController {
  listSpaces(): readonly Studio404MapSpaceSummary[];
  getActiveSpace(x: number, y: number, z: number): Studio404MapSpaceSummary;
  isTourEnabled(): boolean;
  setTourEnabled(enabled: boolean): void;
  getTourProgress(): number;
  isFolded(): boolean;
  setFolded(folded: boolean): void;
  setFoldSyncTarget?(target: Studio404FoldableTarget | null): void;
  addFoldSyncTarget?(target: Studio404FoldableTarget): void;
  triggerPopUpFold(): boolean;
  getTelemetry(): Studio404FullMapTelemetry;
}

const sp = (id: string): readonly [number, number, number] => {
  const s = STUDIO_404_SPACE_SPAWNS[id]!;
  return [s.x, s.y, s.z];
};

export const STUDIO_404_SPACES: readonly Studio404MapSpaceSummary[] = [
  { id: "LOC-01", name: "Open Soundstage Deck", level: "1F", kind: "zone", centerM: [0, 0, 0.2], sizeM: [7.6, 3.6, 4.4], spawnM: sp("LOC-01") },
  { id: "LOC-02", name: "Stage-Left Control Booth & D-140 Patch Corner", level: "1F", kind: "zone", centerM: [-4.9, 0, -1.55], sizeM: [2.4, 3.4, 2.2], spawnM: sp("LOC-02") },
  { id: "LOC-03", name: "Centered Wooden Drum Riser & 4-Bay 1990s CRT Wall", level: "1F", kind: "zone", centerM: [0, STUDIO_404_RISER_TOP_Y, -2.0], sizeM: [5.4, 3.2, 2.8], spawnM: sp("LOC-03") },
  { id: "LOC-04", name: "Stage-Right Caretaker Workbench & AV Cart Wing", level: "1F", kind: "zone", centerM: [4.7, 0, -1.2], sizeM: [2.2, 2.8, 2.6], spawnM: sp("LOC-04") },
  { id: "LOC-05", name: "Auditorium Seating (404-Seat Fan) & Twin Stairwell Doors", level: "1F", kind: "zone", centerM: [0, -0.6, 5.4], sizeM: [10.4, 4.2, 4.4], spawnM: sp("LOC-05") },
  { id: "LOC-06", name: "Outer 1920s Art-Deco Grand Theatre Lobby (Porch Tab)", level: "1F", kind: "zone", centerM: [0, -0.36, 9.5], sizeM: [9.8, 4.4, 3.4], spawnM: sp("LOC-06") },
  { id: "LOC-07", name: "Club 404 Road-Case Sanctuary", level: "2F", kind: "zone", centerM: [4.9, STUDIO_404_FLOOR_2F_Y, -3.3], sizeM: [2.6, 2.2, 2.2], spawnM: sp("LOC-07") },
  { id: "LOC-08", name: "The Spark Pit (Sub-Stage Trap-Room Lab)", level: "B1", kind: "zone", centerM: [3.4, STUDIO_404_FLOOR_B1_Y, -0.2], sizeM: [2.6, 1.4, 3.2], spawnM: sp("LOC-08") },
  { id: "LOC-09", name: "The Quiet Box (4-Gobo Moving-Blanket Woodshed)", level: "1F", kind: "zone", centerM: [-5.15, 0, -3.45], sizeM: [2.0, 2.4, 1.8], spawnM: sp("LOC-09") },
  { id: "LOC-10", name: "2F Riveted Steel Catwalk Ring, Spool Desks & Milk-Crate Lift", level: "2F", kind: "zone", centerM: [0, STUDIO_404_FLOOR_2F_Y, -2.8], sizeM: [11.4, 2.2, 4.2], spawnM: sp("LOC-10") },
  { id: "LOC-11", name: "The Deep Stacks & Twin Brass Pneumatic Tubes", level: "B1", kind: "zone", centerM: [-0.4, STUDIO_404_FLOOR_B1_Y, -3.4], sizeM: [6.0, 1.6, 2.0], spawnM: sp("LOC-11") },
  { id: "ACT-01", name: "Curtain Wings & Launchpad Alley", level: "1F", kind: "action", centerM: [-3.95, 0, 1.5], sizeM: [1.6, 3.2, 2.0], spawnM: sp("ACT-01") },
  { id: "ACT-02", name: "Front Apron, Footlight Trench & Camera-1 Dolly Track", level: "1F", kind: "action", centerM: [0, 0, 2.55], sizeM: [7.6, 0.8, 1.0], spawnM: sp("ACT-02") },
  { id: "ACT-03", name: "Scene Dock & Rolling Flat-Wagon Bay", level: "1F", kind: "action", centerM: [4.4, 0, 1.35], sizeM: [1.8, 3.0, 2.0], spawnM: sp("ACT-03") },
  { id: "ACT-04", name: "Floor-Pocket Cable Subway (Under-Deck XLR/TRS Trench)", level: "B1", kind: "action", centerM: [0, -0.4, 1.0], sizeM: [4.8, 0.6, 0.9], spawnM: sp("ACT-04") },
];

export function listStudio404Spaces(): readonly Studio404MapSpaceSummary[] {
  return STUDIO_404_SPACES;
}

export function resolveStudio404SpaceAt(x: number, y: number, z: number): Studio404MapSpaceSummary {
  // House level (orchestra / raked fan / lobby, `Y -0.86..-0.36`) is reported as `1F`; `B1` is only UNDER the stage plinth
  const targetLevel: Studio404FloorLevel =
    y > 1.8 ? "2F" : y < -0.35 && z < STUDIO_404_STAGE_FRONT_Z ? "B1" : "1F";
  const levelSpaces = STUDIO_404_SPACES.filter((s) => s.level === targetLevel);
  const candidates = levelSpaces.length > 0 ? levelSpaces : STUDIO_404_SPACES;

  let bestMatch: Studio404MapSpaceSummary | null = null;
  let bestScore = Infinity;
  for (const spItem of candidates) {
    const hw = spItem.sizeM[0] * 0.5;
    const hd = spItem.sizeM[2] * 0.5;
    const inside = Math.abs(x - spItem.centerM[0]) <= hw && Math.abs(z - spItem.centerM[2]) <= hd;
    const dist = Math.hypot(x - spItem.centerM[0], z - spItem.centerM[2]);
    // Give LOC-07 priority inside Club 404 over the broad LOC-10 bounding box on 2F
    const specificityBias = spItem.id === "LOC-07" && inside ? -1.5 : 0;
    const score = inside
      ? dist * 0.25 + (spItem.kind === "action" ? -0.15 : 0) + specificityBias
      : dist + 100;
    if (score < bestScore) {
      bestScore = score;
      bestMatch = spItem;
    }
  }
  return bestMatch ?? STUDIO_404_SPACES[0]!;
}

/**
 * Smooth continuous 15-space camera tour spline (zero pillar clipping):
 * LOC-06 Grand Lobby -> LOC-05 Auditorium -> ACT-02 Front Apron -> LOC-01/03 Soundstage & Riser ->
 * LOC-02 Control Booth & LOC-09 Quiet Box -> LOC-08/11 B1 Spark Pit & Deep Stacks ->
 * ACT-03 & Open 2F Oak Stairs -> LOC-07 Club 404 & LOC-10 2F Catwalk Ring.
 */
const TOUR_WAYPOINTS: readonly {
  readonly pos: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
}[] = [
  // 0. LOC-06 Art-Deco Grand Lobby (looking through open porthole doors toward stage)
  { pos: [0.0, 1.5, 10.6], lookAt: [0.0, 0.8, 5.6] },
  // 1. LOC-05 Auditorium center aisle (cleanly between seat banks & pilasters)
  { pos: [0.0, 1.0, 5.6], lookAt: [0.0, 0.95, 0.2] },
  // 2. ACT-02 Front Apron & Footlight Trench
  { pos: [-1.15, 1.22, 3.05], lookAt: [0.0, 0.98, -1.2] },
  // 3. LOC-01 Soundstage Deck & LOC-03 Drum Riser / CRT Wall
  { pos: [1.35, 1.52, 1.25], lookAt: [-0.35, 1.22, -2.55] },
  // 4. LOC-02 Walk-In Control Booth & ACT-01 Launchpad
  { pos: [-1.85, 1.42, 0.55], lookAt: [-4.75, 1.25, -1.35] },
  // 5. LOC-09 Quiet Box Acoustic Gobo Woodshed
  { pos: [-2.65, 1.38, -1.95], lookAt: [-5.15, 1.12, -3.45] },
  // 6. LOC-08 B1 Spark Pit Hatch descent & subterranean lab
  { pos: [3.35, 0.62, 1.35], lookAt: [3.25, -0.35, -1.35] },
  // 7. LOC-11 B1 Deep Stacks Archive & Brass Pneumatic Tubes
  { pos: [1.45, 0.25, -2.05], lookAt: [-1.25, -0.35, -3.85] },
  // 8. ACT-03 Scene Dock & ascending the Open 2F Oak Staircase
  { pos: [3.45, 1.75, 2.05], lookAt: [5.05, 2.35, -1.35] },
  // 9. LOC-07 Club 404 Road-Case Sanctuary (2F balcony)
  { pos: [3.25, 4.35, -0.85], lookAt: [4.95, 3.92, -3.45] },
  // 10. LOC-10 2F Catwalk Ring sweeping panorama
  { pos: [0.0, 4.42, 2.65], lookAt: [0.0, 1.25, -1.65] },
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
  /** Paper-hinge spring bank for every standing piece owned by the full map (rooms fold flat / spring upright). */
  readonly foldRig = new PaperFoldRig();
  private activeWorldId: StageWorldId = "theater";
  private tourEnabled = false;
  private tourProgress = 0;
  private folded = false;
  private swayElapsed = 0;
  private activeSpace: Studio404MapSpaceSummary = STUDIO_404_SPACES[0]!;
  private foldSyncTargets: Studio404FoldableTarget[] = [];
  private roomsUp: Studio404RoomUp = { booth: false, quiet: false, club: false, b1: false, audience: false };
  private roomsSnapPending = true;

  private readonly wagonMounts: MovableWagonMount[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private chandelierPivot: THREE.Group | null = null;
  private upperCratePivot: THREE.Object3D | null = null;
  private lowerCratePivot: THREE.Object3D | null = null;

  private readonly kraftMat: THREE.MeshStandardMaterial;
  private readonly timberMat: THREE.MeshStandardMaterial;
  private readonly oakTreadMat: THREE.MeshStandardMaterial;
  private readonly slateMat: THREE.MeshStandardMaterial;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly velvetMat: THREE.MeshStandardMaterial;
  private readonly seatBackMat: THREE.MeshStandardMaterial;
  private readonly pilasterMat: THREE.MeshStandardMaterial;
  private readonly milkCrateMat: THREE.MeshStandardMaterial;
  private readonly mirrorMat: THREE.MeshStandardMaterial;
  private readonly quietFloorMat: THREE.MeshStandardMaterial;
  private readonly vaultFloorMat: THREE.MeshStandardMaterial;
  private readonly vaultWallMat: THREE.MeshStandardMaterial;
  private readonly lobbyFloorMat: THREE.MeshStandardMaterial;
  private readonly auditoriumFloorMat: THREE.MeshStandardMaterial;
  private readonly inkEdgeMat: THREE.LineBasicMaterial;

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404FullMap3D";
    parentRoot.add(this.group);

    // Dead-matte cardstock StandardMaterials (`roughness: 1.0, metalness: 0.0` — zero GGX sheen, zero ShaderMaterial!)
    const makeSvgPaperMat = (
      kind: Studio404PrintKind | null,
      fallbackColor: string,
      opts?: { readonly repeat?: readonly [number, number] },
    ): THREE.MeshStandardMaterial => {
      const tex = kind ? getCachedSvgCardboardTexture(kind, opts?.repeat) : null;
      return this.trackMat(
        new THREE.MeshStandardMaterial({
          color: tex ? "#ffffff" : fallbackColor,
          ...(tex ? { map: tex } : {}),
          roughness: 1.0,
          metalness: 0.0,
        }),
      );
    };
    const craft = (id: Parameters<typeof makeMatteCraftMaterial>[0], opts?: Parameters<typeof makeMatteCraftMaterial>[1]) =>
      this.trackMat(makeMatteCraftMaterial(id, opts));

    this.kraftMat = craft("corrugated-kraft", { repeatX: 2, repeatY: 1 });
    this.timberMat = craft("scarred-stage-timber", { repeatX: 2, repeatY: 1 });
    this.oakTreadMat = craft("honey-cedar-wood", { repeatX: 1, repeatY: 1 });
    this.slateMat = makeSvgPaperMat(null, "#4A4540");
    this.steelMat = makeSvgPaperMat(null, "#353B43");
    this.brassMat = makeSvgPaperMat(null, "#C99A56");
    this.velvetMat = makeSvgPaperMat(null, "#7B1E26");
    this.seatBackMat = makeSvgPaperMat("theatre-seat-back", "#7B1E26");
    this.pilasterMat = makeSvgPaperMat("artdeco-pilaster", "#E9DAC0");
    this.milkCrateMat = makeSvgPaperMat("milk-crate", "#2563EB");
    this.mirrorMat = makeSvgPaperMat("prop-mirror", "#B9C9D4");
    this.quietFloorMat = craft("navy-quilted-gobo", { repeatX: 3, repeatY: 3 });
    this.vaultFloorMat = makeSvgPaperMat(null, "#273A3B");
    this.vaultWallMat = makeSvgPaperMat(null, "#1E2E30");
    this.lobbyFloorMat = makeSvgPaperMat("lobby-checkerboard", "#DFD1B8", { repeat: [4, 2] });
    this.auditoriumFloorMat = makeSvgPaperMat("auditorium-concrete", "#3E3934", { repeat: [1, 2] });
    this.inkEdgeMat = this.trackMat(new THREE.LineBasicMaterial({ color: "#221712", transparent: true, opacity: 0.78 }));

    this.buildPlayhouseArchitecture();
    this.syncVisibility();
  }

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private addCardBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    yBase: number,
    z: number,
    mat: THREE.Material,
    name: string,
    castShadow = true,
    inkEdges = false,
  ): THREE.Mesh {
    const geo = this.trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x, yBase + h * 0.5, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (inkEdges) {
      const edges = this.trackGeo(new THREE.EdgesGeometry(geo, 30));
      mesh.add(new THREE.LineSegments(edges, this.inkEdgeMat));
    }
    parent.add(mesh);
    return mesh;
  }

  /** Volume group that collapses flat onto its floor layer when `room` folds (`PaperFoldRig` flat part). */
  private addFlatGroup(room: Studio404RoomId, parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    this.foldRig.addFlat(room, g);
    return g;
  }

  /** Standing-card block hinged on its base crease (pivot yawed so the fold falls "back" relative to its facing). */
  private addHingeBlock(
    room: Studio404RoomId,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    yaw: number,
    name: string,
  ): THREE.Group {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, z);
    pivot.rotation.y = yaw;
    parent.add(pivot);
    this.foldRig.addHinge(room, pivot);
    return pivot;
  }

  private addSpriteCard(
    parent: THREE.Object3D,
    url: string,
    w: number,
    h: number,
    x: number,
    yBase: number,
    z: number,
    name: string,
    opts?: {
      readonly rotY?: number;
      readonly rotX?: number;
      readonly emissive?: string;
      readonly emissiveIntensity?: number;
      readonly uvRangeU?: readonly [number, number];
      readonly pivotX?: "center" | "left" | "right";
      readonly castShadow?: boolean;
      /** When set, the card gets its own base-crease hinge in this room (pivot at the card's foot). */
      readonly room?: Studio404RoomId;
    },
  ): THREE.Mesh {
    const tex = loadStudio404CutoutTexture(url);
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: tex,
        alphaTest: 0.34,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
        ...(opts?.emissive
          ? { emissive: new THREE.Color(opts.emissive), emissiveMap: tex, emissiveIntensity: opts.emissiveIntensity ?? 0.3 }
          : {}),
      }),
    );
    const geo = this.trackGeo(new THREE.PlaneGeometry(w, h));
    const tx = opts?.pivotX === "left" ? w * 0.5 : opts?.pivotX === "right" ? -w * 0.5 : 0;
    geo.translate(tx, h * 0.5, 0);
    if (opts?.uvRangeU) {
      const [u0, u1] = opts.uvRangeU;
      const uv = geo.getAttribute("uv");
      if (uv) {
        for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
        uv.needsUpdate = true;
      }
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = opts?.castShadow ?? false;
    mesh.receiveShadow = true;
    if (opts?.room) {
      const pivot = new THREE.Group();
      pivot.name = `${name}-hinge`;
      pivot.position.set(x, yBase, z);
      pivot.rotation.y = opts.rotY ?? 0;
      pivot.add(mesh);
      parent.add(pivot);
      this.foldRig.addHinge(opts.room, pivot);
    } else {
      mesh.position.set(x, yBase, z);
      if (opts?.rotY) mesh.rotation.y = opts.rotY;
      if (opts?.rotX) mesh.rotation.x = opts.rotX;
      parent.add(mesh);
    }
    return mesh;
  }

  private addFloorDecalSprite(
    parent: THREE.Object3D,
    url: string,
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    name: string,
  ): THREE.Mesh {
    const tex = loadStudio404CutoutTexture(url);
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: "#ffffff", map: tex, alphaTest: 0.34, roughness: 1.0, metalness: 0.0 }),
    );
    const geo = this.trackGeo(new THREE.PlaneGeometry(w, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /**
   * LOC-05 404-seat fan: instanced seats built in the frame of the raked floor (`parent` is the rake-tilted
   * flat group, origin at the orchestra/rake junction `z = 3.4`), so folded seats lie flat ON the rake.
   */
  private buildInstancedAuditoriumSeats(parent: THREE.Group): void {
    const dummy = new THREE.Object3D();
    const totalSeats = 40;
    const width = 0.58;
    const height = 0.68;
    const depth = 0.52;
    const cosRake = Math.cos(RAKE_ANGLE);

    const backShape = makeScallopedSeatBackShape(width * 0.9, height);
    const backGeo = this.trackGeo(new THREE.ExtrudeGeometry(backShape, { depth: 0.04, bevelEnabled: false, curveSegments: 8 }));
    backGeo.translate(0, 0, -0.02);
    backGeo.computeBoundingBox();
    if (backGeo.boundingBox) {
      const bb = backGeo.boundingBox;
      const sx = Math.max(0.001, bb.max.x - bb.min.x);
      const sy = Math.max(0.001, bb.max.y - bb.min.y);
      const uv = backGeo.getAttribute("uv");
      const pos = backGeo.getAttribute("position");
      if (uv && pos) {
        for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
        uv.needsUpdate = true;
      }
    }

    const backInst = new THREE.InstancedMesh(backGeo, [this.seatBackMat, this.kraftMat], totalSeats);
    backInst.name = "LOC-05-seats-back-instanced";
    backInst.castShadow = true;
    backInst.receiveShadow = true;

    const cushionGeo = this.trackGeo(new THREE.BoxGeometry(width * 0.86, 0.09, depth * 0.62));
    const cushionInst = new THREE.InstancedMesh(cushionGeo, this.velvetMat, totalSeats);
    cushionInst.name = "LOC-05-seats-cushion-instanced";
    cushionInst.receiveShadow = true;

    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.42, depth * 0.68));
    const armInst = new THREE.InstancedMesh(armGeo, this.timberMat, totalSeats * 2);
    armInst.name = "LOC-05-seats-arm-instanced";
    armInst.receiveShadow = true;

    const medGeo = this.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 8));
    const medInst = new THREE.InstancedMesh(medGeo, this.brassMat, 8);
    medInst.name = "LOC-05-seats-medallion-instanced";

    let seatIdx = 0;
    let armIdx = 0;
    let medIdx = 0;

    for (let row = 0; row < 4; row++) {
      // world z = 3.85 + row * 1.02 -> rake-local z along the slope
      const rz = (0.45 + row * 1.02) / cosRake;
      for (const side of [-1, 1] as const) {
        const yaw = side === -1 ? 0.08 : -0.08;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        for (let col = 0; col < 5; col++) {
          const sx = side * (1.98 + col * 0.64);

          dummy.position.set(sx + sinY * (depth * 0.34), 0.14, rz + cosY * (depth * 0.34));
          dummy.rotation.set(-0.14, yaw, 0);
          dummy.updateMatrix();
          backInst.setMatrixAt(seatIdx, dummy.matrix);

          dummy.position.set(sx, 0.24, rz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          cushionInst.setMatrixAt(seatIdx, dummy.matrix);

          for (const armSide of [-1, 1] as const) {
            const ax = armSide * (width * 0.47);
            dummy.position.set(sx + cosY * ax, 0.21, rz - sinY * ax);
            dummy.rotation.set(0, yaw, 0);
            dummy.updateMatrix();
            armInst.setMatrixAt(armIdx++, dummy.matrix);
          }

          if (col === 0) {
            const mx = -side * (width * 0.51);
            dummy.position.set(sx + cosY * mx, 0.32, rz - sinY * mx);
            dummy.rotation.set(0, yaw, Math.PI * 0.5);
            dummy.updateMatrix();
            medInst.setMatrixAt(medIdx++, dummy.matrix);
          }
          seatIdx++;
        }
      }
    }

    backInst.instanceMatrix.needsUpdate = true;
    cushionInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    medInst.instanceMatrix.needsUpdate = true;
    parent.add(backInst, cushionInst, armInst, medInst);
  }

  /**
   * Law 9 open 2F Oak Staircase (`X: 4.55..5.65`, `Z: +1.6 -> -2.8`, `Y: 0 -> 3.48m`) matching
   * `STUDIO_404_GEOM.stairs2F` 1:1: 16 thin oak plank treads on two stepped stringers + grounded posts +
   * `Paper_12` Art-Deco brass balustrade. Volumes collapse flat with the `club` room; the balustrade hinges.
   */
  private buildOpen2FOakStaircase(): void {
    const s = STUDIO_404_GEOM.stairs2F;
    const stairCx = (s.minX + s.maxX) * 0.5;
    const stairW = s.maxX - s.minX;
    const stairRun = s.zBottom - s.zTop;
    const stairRise = s.yTop - s.yBottom;
    const stairMidZ = (s.zBottom + s.zTop) * 0.5;

    const stairsGroup = this.addFlatGroup("club", this.group, "LOC-05-Open2FOakStaircase", stairCx, 0, s.zBottom);
    const stepCount = 16;
    const treadGeo = this.trackGeo(new THREE.BoxGeometry(stairW - 0.06, 0.044, stairRun / stepCount + 0.05));
    const treadInst = new THREE.InstancedMesh(treadGeo, this.oakTreadMat, stepCount);
    treadInst.name = "LOC-05-oak-treads-instanced";
    treadInst.castShadow = true;
    treadInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < stepCount; i++) {
      const f = (i + 0.5) / stepCount;
      dummy.position.set(0, ((i + 1) / stepCount) * stairRise - 0.022, -f * stairRun);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      treadInst.setMatrixAt(i, dummy.matrix);
    }
    treadInst.instanceMatrix.needsUpdate = true;
    stairsGroup.add(treadInst);

    // Stringers/handrail rise toward -Z: `rotation.x = +slopePitch` maps the box's -Z end UP (verified numerically in tests)
    const slopeLen = Math.hypot(stairRun, stairRise);
    const slopePitch = Math.atan2(stairRise, stairRun);
    const stringerGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.24, slopeLen));
    for (const side of [-1, 1] as const) {
      const str = new THREE.Mesh(stringerGeo, this.oakTreadMat);
      str.name = `LOC-05-stair-stringer-${side}`;
      str.position.set(side * (stairW * 0.48), stairRise * 0.5 - 0.08, -stairRun * 0.5);
      str.rotation.x = slopePitch;
      str.castShadow = true;
      str.receiveShadow = true;
      stairsGroup.add(str);
    }

    for (const frac of [0.38, 0.72, 0.98] as const) {
      const postH = frac * stairRise - 0.06;
      const localZ = -frac * stairRun;
      this.addCardBox(stairsGroup, 0.09, postH, 0.09, -stairW * 0.46, 0, localZ, this.steelMat, `LOC-05-stair-post-l-${frac}`, true);
      this.addCardBox(stairsGroup, 0.09, postH, 0.09, stairW * 0.46, 0, localZ, this.steelMat, `LOC-05-stair-post-r-${frac}`, true);
    }

    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.045, slopeLen));
    const outerRail = new THREE.Mesh(railGeo, this.brassMat);
    outerRail.name = "LOC-05-stair-outer-handrail";
    outerRail.position.set(stairW * 0.48, stairRise * 0.5 + 0.76, -stairRun * 0.5);
    outerRail.rotation.x = slopePitch;
    stairsGroup.add(outerRail);

    // `Paper_12` brass balustrade along the west stair side (card hinge; yaw -PI/2 maps image-right -> +Z = stair foot)
    this.addSpriteCard(
      this.group,
      "/worlds/studio-404/loc05-oak-stairs.webp",
      stairRun + 0.35,
      stairRise + 0.92,
      stairCx - stairW * 0.51,
      0,
      stairMidZ,
      "LOC-05-oak-stairs-balustrade",
      { rotY: -Math.PI * 0.5, castShadow: true, room: "club" },
    );
  }

  /**
   * Real recessed B1 chamber (`Y = -0.86m`, flush with the orchestra floor) inside the raised stage plinth:
   * Spark Pit + corridor + Deep Stacks floors/walls, 7 open walkable steps down from the stage hatch, and all
   * `Paper_11` cutouts. The whole chamber collapses flat under the hatch cover when nobody is below.
   */
  private buildB1SparkPitAndDeepStacks(): void {
    const b1Y = STUDIO_404_FLOOR_B1_Y;
    const st = STUDIO_404_GEOM.stairsB1;
    const v = STUDIO_404_GEOM.vaultB1;

    const b1Root = this.addFlatGroup("b1", this.group, "B1-SparkPit-And-DeepStacks");
    const floorRect = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, name: string): void => {
      this.addCardBox(b1Root, r.maxX - r.minX + 0.2, 0.06, r.maxZ - r.minZ + 0.2, (r.minX + r.maxX) * 0.5, b1Y - 0.06, (r.minZ + r.maxZ) * 0.5, this.vaultFloorMat, name, false);
    };
    floorRect(v.sparkPit, "LOC-08-b1-floor");
    floorRect(v.corridor, "B1-corridor-floor");
    floorRect(v.deepStacks, "LOC-11-b1-floor");

    const wallH = Math.abs(b1Y) + 0.04;
    this.addCardBox(b1Root, 6.2, wallH, 0.08, -0.2, b1Y, -4.42, this.vaultWallMat, "LOC-11-b1-rear-wall", false);
    this.addCardBox(b1Root, 0.08, wallH, 2.2, -3.28, b1Y, -3.4, this.vaultWallMat, "LOC-11-b1-west-wall", false);
    this.addCardBox(b1Root, 0.08, wallH, 3.4, 4.65, b1Y, -0.2, this.vaultWallMat, "LOC-08-b1-east-wall", false);
    this.addCardBox(b1Root, 2.5, wallH, 0.08, 3.4, b1Y, 1.52, this.vaultWallMat, "LOC-08-b1-front-wall", false);

    const b1Steps = 7;
    const runB1 = st.zTop - st.zBottom;
    const treadW = st.maxX - st.minX - 0.06;
    const stairCx = (st.minX + st.maxX) * 0.5;
    const b1TreadGeo = this.trackGeo(new THREE.BoxGeometry(treadW, 0.036, runB1 / b1Steps + 0.04));
    const b1TreadInst = new THREE.InstancedMesh(b1TreadGeo, this.oakTreadMat, b1Steps);
    b1TreadInst.name = "LOC-08-b1-steps-instanced";
    b1TreadInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < b1Steps; i++) {
      const f = (i + 0.5) / b1Steps;
      dummy.position.set(stairCx, st.yTop + (st.yBottom - st.yTop) * ((i + 1) / b1Steps) - 0.018, st.zTop - f * runB1);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      b1TreadInst.setMatrixAt(i, dummy.matrix);
    }
    b1TreadInst.instanceMatrix.needsUpdate = true;
    b1Root.add(b1TreadInst);
    this.addCardBox(b1Root, 0.06, 0.07, runB1 + 0.16, st.minX - 0.03, 0.0, (st.zTop + st.zBottom) * 0.5, this.brassMat, "LOC-08-hatch-rim-l", false);
    this.addCardBox(b1Root, 0.06, 0.07, runB1 + 0.16, st.maxX + 0.03, 0.0, (st.zTop + st.zBottom) * 0.5, this.brassMat, "LOC-08-hatch-rim-r", false);

    // LOC-08 Spark Pit lab + open hatch flap (kept clear of the wagon & 2F stair foot)
    this.addSpriteCard(b1Root, "/worlds/studio-404/loc08-spark-pit-lab.webp", 1.95, 1.46, 3.45, b1Y, -1.68, "LOC-08-spark-pit-lab", {
      emissive: "#2dd4bf",
      emissiveIntensity: 0.24,
    });
    this.addSpriteCard(b1Root, "/worlds/studio-404/loc08-spark-pit-hatch.webp", 0.9, 0.87, 2.55, 0.01, 1.42, "LOC-08-spark-pit-hatch", {
      rotY: 0.4,
      emissive: "#2dd4bf",
      emissiveIntensity: 0.18,
    });

    // LOC-11 Deep Stacks: ALL 3 `Paper_11` cutouts (hand-crank archive racks, 1979 MASTER REEL boxes, brass tubes)
    const deep = (url: string, w: number, h: number, x: number, z: number, name: string, rotY: number, extra?: { emissive: string; emissiveIntensity: number }) =>
      this.addSpriteCard(b1Root, url, w, h, x, b1Y, z, name, { rotY, castShadow: true, ...extra });
    deep("/worlds/studio-404/loc11-archive-rack.webp", 1.66, 1.78, -1.75, -4.07, "LOC-11-archive-rack-a", 0.12);
    deep("/worlds/studio-404/loc11-archive-rack.webp", 1.58, 1.68, 0.28, -4.11, "LOC-11-archive-rack-b", -0.1);
    deep("/worlds/studio-404/loc11-reel-boxes.webp", 0.86, 0.61, -2.75, -3.33, "LOC-11-reel-boxes-a", 0.28);
    deep("/worlds/studio-404/loc11-reel-boxes.webp", 0.78, 0.55, 1.22, -3.41, "LOC-11-reel-boxes-b", -0.24);
    deep("/worlds/studio-404/loc11-pneumatic-tubes.webp", 1.26, 2.34, 1.98, -3.93, "LOC-11-pneumatic-tubes", -0.16, {
      emissive: "#d4a459",
      emissiveIntensity: 0.14,
    });
  }

  /**
   * Two flanking open timber stairs (`Paper_01` far-left rail / `Ref_02` apron): 6 thin oak treads on two stepped
   * stringers + Art-Deco brass handrails, walking OFF the raised stage lip (`z = 2.45`) down to the orchestra floor.
   * Matches `STUDIO_404_GEOM.stageStairs` 1:1; collapses flat with the global Pop-Up Fold (`home`).
   */
  private buildStageStairs(): void {
    const ss = STUDIO_404_GEOM.stageStairs;
    const run = ss.zBottom - ss.zTop;
    const rise = -STUDIO_404_HOUSE_FRONT_Y;
    const steps = 6;
    const slopeLen = Math.hypot(run, rise);
    const pitch = Math.atan2(rise, run);
    const group = this.addFlatGroup("home", this.group, "ACT-02-stage-stairs");
    const dummy = new THREE.Object3D();
    const stairs: readonly (readonly [string, number, number])[] = [
      ["left", ss.left.minX, ss.left.maxX],
      ["right", ss.right.minX, ss.right.maxX],
    ];
    for (const [side, x0, x1] of stairs) {
      const cx = (x0 + x1) * 0.5;
      const w = x1 - x0;
      const treadGeo = this.trackGeo(new THREE.BoxGeometry(w - 0.1, 0.04, run / steps + 0.06));
      const inst = new THREE.InstancedMesh(treadGeo, this.oakTreadMat, steps);
      inst.name = `ACT-02-stage-stairs-${side}-treads`;
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < steps; i++) {
        dummy.position.set(cx, -(rise * (i + 1)) / steps - 0.02, ss.zTop + ((i + 0.5) / steps) * run);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);

      // Stepped stringers + brass Art-Deco handrail descend toward +Z (`rotation.x = +pitch` lowers the +Z end)
      const stringerGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.2, slopeLen));
      const railGeo = this.trackGeo(new THREE.BoxGeometry(0.035, 0.04, slopeLen));
      const postGeo = this.trackGeo(new THREE.BoxGeometry(0.045, 0.82, 0.045));
      for (const edge of [-1, 1] as const) {
        const ex = cx + edge * (w * 0.5 - 0.03);
        const str = new THREE.Mesh(stringerGeo, this.oakTreadMat);
        str.name = `ACT-02-stage-stairs-${side}-stringer-${edge}`;
        str.position.set(ex, -rise * 0.5 - 0.06, ss.zTop + run * 0.5);
        str.rotation.x = pitch;
        str.castShadow = true;
        group.add(str);
        const rail = new THREE.Mesh(railGeo, this.brassMat);
        rail.name = `ACT-02-stage-stairs-${side}-rail-${edge}`;
        rail.position.set(ex, -rise * 0.5 + 0.78, ss.zTop + run * 0.5);
        rail.rotation.x = pitch;
        group.add(rail);
        for (const f of [0, 1] as const) {
          const post = new THREE.Mesh(postGeo, this.brassMat);
          post.name = `ACT-02-stage-stairs-${side}-post-${edge}-${f}`;
          post.position.set(ex, -rise * f + 0.37, ss.zTop + run * f);
          group.add(post);
        }
      }
    }
  }

  private buildPlayhouseArchitecture(): void {
    const dummy = new THREE.Object3D();

    // 1. ACT-04: Hinged Brass Floor-Pocket Cable Subway Lids (`Paper_02`)
    this.addFloorDecalSprite(this.group, "/worlds/studio-404/act04-pocket-closed.webp", 0.52, 0.72, -1.92, 0.008, 1.05, "ACT-04-lid-left");
    this.addFloorDecalSprite(this.group, "/worlds/studio-404/act04-pocket-open.webp", 0.68, 0.84, 1.92, 0.009, 1.05, "ACT-04-lid-open");

    // 1b. Front plinth fascia (`Paper_01`): Spark Pit cutaway art fills the right bay + Cable-Subway coils in the left
    // alcove (flat group so they fold with the plinth on the global Pop-Up Fold)
    const plinthDecor = this.addFlatGroup("home", this.group, "studio404-plinth-decor");
    this.addSpriteCard(plinthDecor, "/worlds/studio-404/loc08-spark-pit-lab.webp", 2.2, 0.84, 3.0, -0.86, 2.33, "LOC-08-plinth-bay-art", {
      emissive: "#2dd4bf",
      emissiveIntensity: 0.3,
    });
    const coilMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#171412", roughness: 1.0, metalness: 0.0 }));
    const coilGeo = this.trackGeo(new THREE.TorusGeometry(0.2, 0.035, 6, 18));
    [-1.8, -0.6, 0.6].forEach((cx, i) => {
      const coil = new THREE.Mesh(coilGeo, coilMat);
      coil.name = `ACT-04-plinth-cable-coil-${i}`;
      coil.position.set(cx, -0.5, 2.24);
      plinthDecor.add(coil);
    });
    this.buildStageStairs();

    // 2. ACT-02: Footlight trough (preserves `socket-footlights`), wedge monitors & sleek low-profile dolly track
    //    tucked on the stage apron (`X: -2.4..+2.4`, `Z = 2.14`, zero overhang past the 0.86m plinth lip!)
    const act02Flat = this.addFlatGroup("home", this.group, "ACT-02-flat");
    this.addSpriteCard(act02Flat, "/worlds/studio-404/act02-footlight-strip.webp", 4.9, 0.32, 0, -0.06, 2.38, "ACT-02-footlight-strip", {
      rotX: -0.95,
      emissive: "#ffb84d",
      emissiveIntensity: 0.65,
    });
    this.addSpriteCard(this.group, "/worlds/studio-404/act02-wedge-left.webp", 0.62, 0.49, -1.68, 0.01, 1.8, "ACT-02-wedge-left", { rotY: 0.16, room: "home" });
    this.addSpriteCard(this.group, "/worlds/studio-404/act02-wedge-right.webp", 0.62, 0.48, 1.68, 0.01, 1.8, "ACT-02-wedge-right", { rotY: -0.16, room: "home" });

    const dollyGroup = this.addFlatGroup("home", this.group, "ACT-02-dolly-track-lowprofile");
    this.addCardBox(dollyGroup, 4.8, 0.014, 0.026, 0, 0.002, 2.07, this.steelMat, "ACT-02-dolly-rail-n", false);
    this.addCardBox(dollyGroup, 4.8, 0.014, 0.026, 0, 0.002, 2.21, this.steelMat, "ACT-02-dolly-rail-s", false);
    const tieGeo = this.trackGeo(new THREE.BoxGeometry(0.036, 0.008, 0.19));
    const tieInst = new THREE.InstancedMesh(tieGeo, this.slateMat, 11);
    tieInst.name = "ACT-02-dolly-ties-instanced";
    for (let i = 0; i < 11; i++) {
      dummy.position.set(-2.25 + i * 0.45, 0.004, 2.14);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tieInst.setMatrixAt(i, dummy.matrix);
    }
    tieInst.instanceMatrix.needsUpdate = true;
    dollyGroup.add(tieInst);

    // 3. ACT-01 Launchpad: cards hinge together; the grounded stand pole + weighted base collapse flat.
    // Preserves `socket-standby-go` (`[-3.83, 1.45, 1.19]`, `rotY: 0.28`) to the pixel!
    const act01 = this.addHingeBlock("home", this.group, -3.95, 0, 1.45, 0, "ACT-01-Launchpad");
    this.addSpriteCard(act01, "/worlds/studio-404/act01-standby-go.webp", 0.86, 0.26, 0.12, 1.32, -0.28, "ACT-01-standby-go", {
      rotY: 0.28,
      emissive: "#34d399",
      emissiveIntensity: 0.48,
    });
    this.addSpriteCard(act01, "/worlds/studio-404/act01-rolling-rack.webp", 1.24, 1.15, 0.18, 0, 0.22, "ACT-01-rolling-rack", { rotY: 0.26 });
    const mirrorMesh = this.addCardBox(act01, 0.56, 0.94, 0.04, -0.66, 0.14, 0.08, this.mirrorMat, "ACT-01-mirror", false, true);
    mirrorMesh.rotation.y = 0.58;
    const act01Stand = this.addFlatGroup("home", this.group, "ACT-01-stand-flat", -3.95, 0, 1.45);
    const poleGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 1.35, 8));
    const poleMesh = new THREE.Mesh(poleGeo, this.steelMat);
    poleMesh.name = "ACT-01-standby-go-pole";
    poleMesh.position.set(0.12, 0.675, -0.3);
    poleMesh.castShadow = true;
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.04, 12));
    const baseMesh = new THREE.Mesh(baseGeo, this.steelMat);
    baseMesh.name = "ACT-01-standby-go-base";
    baseMesh.position.set(0.12, 0.02, -0.3);
    baseMesh.receiveShadow = true;
    act01Stand.add(poleMesh, baseMesh);

    // 4. LOC-09 Quiet Box (`1F` rear-left): 4 quilted moving-blanket gobos (`Paper_10`) as an open 3-sided booth
    // (two stacked gobos per hinged wall) + swung-open `QUIET BOX · 404` door + brass music stand
    const q = { x: -5.15, z: -3.45 };
    const quietFlat = this.addFlatGroup("quiet", this.group, "LOC-09-QuietBox", q.x, 0, q.z);
    this.addCardBox(quietFlat, 1.9, 0.024, 1.7, 0, 0.002, 0, this.quietFloorMat, "LOC-09-acoustic-mat", false);
    this.addCardBox(quietFlat, 1.92, 0.08, 0.08, 0, 1.24, -0.82, this.kraftMat, "LOC-09-frame-north", false);
    this.addCardBox(quietFlat, 0.08, 0.08, 1.7, -0.92, 1.24, 0, this.kraftMat, "LOC-09-frame-west", false);
    const goboN = this.addHingeBlock("quiet", this.group, q.x, 0, q.z - 0.82, 0, "LOC-09-gobo-north-hinge");
    this.addSpriteCard(goboN, "/worlds/studio-404/loc09-gobo-panel.webp", 1.88, 0.56, 0, 0.04, 0, "LOC-09-gobo-north-1", { castShadow: true });
    this.addSpriteCard(goboN, "/worlds/studio-404/loc09-gobo-panel.webp", 1.88, 0.56, 0, 0.64, 0, "LOC-09-gobo-north-2", { castShadow: true });
    const goboW = this.addHingeBlock("quiet", this.group, q.x - 0.92, 0, q.z, Math.PI * 0.5, "LOC-09-gobo-west-hinge");
    this.addSpriteCard(goboW, "/worlds/studio-404/loc09-gobo-panel.webp", 1.66, 0.56, 0, 0.04, 0, "LOC-09-gobo-west-1", { castShadow: true });
    this.addSpriteCard(goboW, "/worlds/studio-404/loc09-gobo-panel.webp", 1.66, 0.56, 0, 0.64, 0, "LOC-09-gobo-west-2", { castShadow: true });
    this.addSpriteCard(this.group, "/worlds/studio-404/loc09-quiet-door.webp", 1.08, 2.12, q.x + 0.92, 0, q.z + 0.78, "LOC-09-quiet-door", {
      rotY: 1.08,
      pivotX: "left",
      castShadow: true,
      room: "quiet",
    });
    this.addSpriteCard(this.group, "/worlds/studio-404/loc09-music-stand.webp", 0.52, 1.28, q.x - 0.12, 0, q.z - 0.12, "LOC-09-music-stand", {
      rotY: 0.42,
      castShadow: true,
      room: "quiet",
    });

    // 5. B1 recessed Spark Pit (`LOC-08`) + Deep Stacks (`LOC-11`) + open walkable steps
    this.buildB1SparkPitAndDeepStacks();

    // 6. ACT-03 Scene Dock: ONE movable flat wagon + slotted rack, clear of the 2F stair foot, stage stairs & hatch
    const wagon = new THREE.Group();
    wagon.name = "fullmap-wagon-a";
    const wagonFold = this.addHingeBlock("home", wagon, 0, 0, 0, 0, "fullmap-wagon-a-fold");
    this.addSpriteCard(wagonFold, "/worlds/studio-404/act03-wagon-angled.webp", 1.24, 1.44, 0, 0, 0, "fullmap-wagon-a-sprite", { rotY: -0.26, castShadow: true });
    this.addSpriteCard(wagonFold, "/worlds/studio-404/act03-flat-velvet.webp", 0.56, 1.24, 0.04, 0.16, -0.05, "fullmap-wagon-a-flat", { rotY: -0.26 });
    wagon.position.set(6.0, 0, 0.35);
    this.group.add(wagon);
    this.wagonMounts.push({
      id: "fullmap-wagon-a",
      label: "Scene Dock Flat Wagon",
      group: wagon,
      defaultX: 6.0,
      defaultZ: 0.35,
      defaultRotY: 0,
      width: 0.92,
      depth: 1.0,
    });
    this.addSpriteCard(this.group, "/worlds/studio-404/act03-scene-dock-rack.webp", 1.2, 1.18, 6.1, 0, 1.6, "ACT-03-dock-rack", { rotY: -0.68, room: "home" });

    // 7. Law 9 Open 2F Stepped-Stringer Oak Staircase
    this.buildOpen2FOakStaircase();

    // 8. LOC-10 2F Catwalk Ring (`Y = 3.48m`) + LOC-07 Club 404 Road-Case Sanctuary (2F rear-right, ALL 4 `Paper_09` cutouts).
    // Elevated assembly: collapses flat onto the floor with the `club` room; grounded steel columns support it.
    const clubFlat = this.addFlatGroup("club", this.group, "LOC-10-club-flat");
    const loc10 = new THREE.Group();
    loc10.name = "LOC-10-CatwalkRing";
    loc10.position.set(0, STUDIO_404_FLOOR_2F_Y, -3.6);
    clubFlat.add(loc10);
    this.addCardBox(loc10, 11.2, 0.08, 1.2, 0, -0.04, 0, this.timberMat, "LOC-10-rear-deck", false, true);
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-catwalk-truss.webp", 5.4, 0.78, -2.7, -0.06, 0.58, "LOC-10-truss-l");
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-catwalk-truss.webp", 5.4, 0.78, 2.7, -0.06, 0.58, "LOC-10-truss-r");
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-fresnel-left.webp", 0.58, 1.18, -2.85, 0.04, 0.24, "LOC-10-fresnel-l", { emissive: "#fbbf24", emissiveIntensity: 0.35 });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-fresnel-right.webp", 0.55, 1.18, 2.15, 0.04, 0.24, "LOC-10-fresnel-r", { emissive: "#fbbf24", emissiveIntensity: 0.35 });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-cable-spool.webp", 0.58, 0.58, -0.95, 0.04, 0.08, "LOC-10-spool");

    this.addCardBox(loc10, 1.0, 0.08, 2.8, -5.1, -0.04, 1.4, this.timberMat, "LOC-10-wing-deck-west", false, true);
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-catwalk-truss.webp", 2.75, 0.66, -4.58, -0.05, 1.4, "LOC-10-wing-truss-west", { rotY: -Math.PI * 0.5 });
    this.addCardBox(loc10, 1.3, 0.08, 3.0, 5.2, -0.04, 0.9, this.timberMat, "LOC-10-wing-deck-east", false, true);
    this.addSpriteCard(loc10, "/worlds/studio-404/loc10-catwalk-truss.webp", 2.15, 0.66, 4.54, -0.05, 1.35, "LOC-10-wing-truss-east", { rotY: Math.PI * 0.5 });

    // LOC-07 Club 404 (`X: +3.6..+6.2, Z: -4.4..-2.2`)
    this.addCardBox(loc10, 2.6, 0.08, 2.2, 4.9, -0.04, 0.3, this.oakTreadMat, "LOC-07-club404-deck", false, true);
    this.addCardBox(loc10, 1.15, 0.045, 0.045, 4.15, 0.84, 1.36, this.steelMat, "LOC-07-balcony-rail-top", false);
    this.addCardBox(loc10, 0.05, 0.86, 0.05, 3.62, 0.02, 1.36, this.steelMat, "LOC-07-balcony-post-l", false);
    this.addCardBox(loc10, 0.05, 0.86, 0.05, 4.55, 0.02, 1.36, this.steelMat, "LOC-07-balcony-post-r", false);
    this.addSpriteCard(loc10, "/worlds/studio-404/loc07-road-cases.webp", 2.52, 1.29, 4.92, 0.04, -0.55, "LOC-07-road-cases", { rotY: -0.06, castShadow: true });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc07-crt-peep.webp", 0.88, 0.85, 4.08, 0.04, 1.26, "LOC-07-crt-peep", { rotY: -0.24, castShadow: true });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc07-fairy-garland.webp", 2.56, 0.49, 4.88, 1.08, 1.02, "LOC-07-fairy-garland", {
      rotY: -0.1,
      emissive: "#ffb84d",
      emissiveIntensity: 0.62,
    });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc07-spool-stool.webp", 0.62, 0.62, 5.48, 0.04, 0.56, "LOC-07-spool-stool-a", { rotY: 0.35 });
    this.addSpriteCard(loc10, "/worlds/studio-404/loc07-spool-stool.webp", 0.62, 0.62, 5.48, 0.04, 0.56, "LOC-07-spool-stool-b", { rotY: 0.35 + Math.PI * 0.5 });

    // Grounded steel support columns (fold flat with the 2F assembly) + blue milk-crate lift crates
    const catwalkCols: readonly (readonly [number, number])[] = [
      [-5.55, -4.05],
      [-2.55, -4.05],
      [2.55, -4.05],
      [5.75, -4.05],
      [5.75, -1.35],
      [-5.55, -0.95],
    ];
    const colGeo = this.trackGeo(new THREE.BoxGeometry(0.14, STUDIO_404_FLOOR_2F_Y, 0.14));
    const colInst = new THREE.InstancedMesh(colGeo, this.steelMat, catwalkCols.length);
    colInst.name = "LOC-10-catwalk-columns-instanced";
    colInst.castShadow = true;
    colInst.receiveShadow = true;
    catwalkCols.forEach(([cx, cz], i) => {
      dummy.position.set(cx, STUDIO_404_FLOOR_2F_Y * 0.5, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      colInst.setMatrixAt(i, dummy.matrix);
    });
    colInst.instanceMatrix.needsUpdate = true;
    clubFlat.add(colInst);

    this.addSpriteCard(this.group, "/worlds/studio-404/loc10-lift-tower.webp", 1.18, 4.18, 3.05, 0, -2.92, "LOC-10-lift-tower", { room: "club" });
    this.upperCratePivot = this.addCardBox(clubFlat, 0.44, 0.42, 0.44, 3.05, 3.02, -2.78, this.milkCrateMat, "LOC-10-milk-crate-top", false);
    this.lowerCratePivot = this.addCardBox(clubFlat, 0.44, 0.42, 0.44, 3.05, 1.18, -2.78, this.milkCrateMat, "LOC-10-milk-crate-bot", false);
    this.addSpriteCard(this.group, "/worlds/studio-404/loc10-cage-ladder.webp", 0.96, 3.95, 6.3, 0, -3.0, "LOC-10-cage-ladder", { rotY: -0.45, room: "club" });

    // 9. House level (`Y = -0.86m` orchestra -> raked 404-seat fan -> `-0.36m` Grand Lobby), below the raised stage
    const hf = STUDIO_404_HOUSE_FRONT_Y;
    const hb = STUDIO_404_HOUSE_BACK_Y;
    this.addCardBox(this.group, 10.6, 0.04, STUDIO_404_RAKE_Z0 - STUDIO_404_STAGE_FRONT_Z, 0, hf - 0.04, (STUDIO_404_RAKE_Z0 + STUDIO_404_STAGE_FRONT_Z) * 0.5, this.auditoriumFloorMat, "LOC-05-orchestra-floor", false);
    const rake = new THREE.Group();
    rake.name = "LOC-05-rake";
    rake.position.set(0, hf, STUDIO_404_RAKE_Z0);
    rake.rotation.x = -RAKE_ANGLE;
    this.group.add(rake);
    const rakeLen = (STUDIO_404_RAKE_Z1 - STUDIO_404_RAKE_Z0) / Math.cos(RAKE_ANGLE);
    this.addCardBox(rake, 10.6, 0.04, rakeLen, 0, -0.04, rakeLen * 0.5, this.auditoriumFloorMat, "LOC-05-raked-floor", false);
    const seatsFlat = this.addFlatGroup("audience", rake, "LOC-05-AuditoriumSeats");
    this.buildInstancedAuditoriumSeats(seatsFlat);

    // Art-Deco pilasters + brass threshold (collapse flat onto the lobby floor)
    const doorsFlat = this.addFlatGroup("audience", this.group, "LOC-05-06-doors-flat", 0, hb, 0);
    const pilasterGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const pilasterInst = new THREE.InstancedMesh(pilasterGeo, this.pilasterMat, 6);
    pilasterInst.name = "LOC-05-06-pilasters-instanced";
    pilasterInst.receiveShadow = true;
    const pilasterSpecs: readonly (readonly [number, number, number, number, number, number])[] = [
      [-1.78, 1.225, 7.65, 0.34, 2.45, 0.44],
      [1.78, 1.225, 7.65, 0.34, 2.45, 0.44],
      [-4.45, 1.475, 8.6, 0.44, 2.95, 0.44],
      [4.45, 1.475, 8.6, 0.44, 2.95, 0.44],
      [-4.45, 1.475, 10.75, 0.44, 2.95, 0.44],
      [4.45, 1.475, 10.75, 0.44, 2.95, 0.44],
    ];
    pilasterSpecs.forEach(([px, py, pz, sx, sy, sz], i) => {
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      pilasterInst.setMatrixAt(i, dummy.matrix);
    });
    pilasterInst.instanceMatrix.needsUpdate = true;
    doorsFlat.add(pilasterInst);
    this.addCardBox(doorsFlat, 3.4, 0.018, 0.14, 0, 0.002, 7.65, this.brassMat, "LOC-05-brass-threshold", false);

    // Twin Art-Deco Porthole Doors (`Paper_12`) UV-split into two leaves swung WIDE OPEN at the `Z = 7.65` threshold
    this.addSpriteCard(this.group, "/worlds/studio-404/loc06-artdeco-doors.webp", 1.18, 2.42, -1.62, hb, 7.69, "LOC-06-artdeco-door-left", {
      uvRangeU: [0, 0.5],
      pivotX: "left",
      rotY: -1.16,
      castShadow: true,
      room: "audience",
    });
    this.addSpriteCard(this.group, "/worlds/studio-404/loc06-artdeco-doors.webp", 1.18, 2.42, 1.62, hb, 7.69, "LOC-06-artdeco-door-right", {
      uvRangeU: [0.5, 1.0],
      pivotX: "right",
      rotY: 1.16,
      castShadow: true,
      room: "audience",
    });

    // 10. LOC-06 Grand Lobby (`Y = -0.36m`): Box Office, velvet-rope stanchions, chandelier (dollhouse cutaway lift)
    this.addCardBox(this.group, 10.2, 0.04, 3.7, 0, hb - 0.04, 9.45, this.lobbyFloorMat, "LOC-06-lobby-floor", false);
    this.addSpriteCard(this.group, "/worlds/studio-404/loc06-box-office.webp", 2.02, 2.34, -3.42, hb, 9.62, "LOC-06-box-office", {
      rotY: 0.72,
      castShadow: true,
      room: "audience",
    });
    const lobbyFlat = this.addFlatGroup("audience", this.group, "LOC-06-ArtDecoLobby", 0, hb, 9.5);
    const boxBacking = this.addCardBox(lobbyFlat, 0.72, 1.08, 1.38, -3.78, 0, 0.15, this.timberMat, "LOC-06-box-office-counter", false, true);
    boxBacking.rotation.y = 0.72 - Math.PI * 0.5;
    this.addSpriteCard(this.group, "/worlds/studio-404/loc06-stanchion.webp", 1.44, 0.89, -2.02, hb, 9.28, "LOC-06-stanchion-left", { rotY: 1.18, room: "audience" });
    this.addSpriteCard(this.group, "/worlds/studio-404/loc06-stanchion.webp", 1.44, 0.89, 2.02, hb, 9.28, "LOC-06-stanchion-right", { rotY: -1.18, room: "audience" });

    const chandelier = new THREE.Group();
    chandelier.name = "LOC-06-chandelier";
    this.addSpriteCard(chandelier, "/worlds/studio-404/loc06-chandelier.webp", 1.36, 1.28, 0, -0.64, 0, "LOC-06-chandelier-a", {
      rotY: 0.42,
      emissive: "#ffcf7a",
      emissiveIntensity: 0.52,
    });
    this.addSpriteCard(chandelier, "/worlds/studio-404/loc06-chandelier.webp", 1.36, 1.28, 0, -0.64, 0, "LOC-06-chandelier-b", {
      rotY: 0.42 + Math.PI * 0.5,
      emissive: "#ffcf7a",
      emissiveIntensity: 0.52,
    });
    chandelier.position.set(0, 3.68, 0.75);
    this.chandelierPivot = chandelier;
    lobbyFlat.add(chandelier);

    // Start every non-home room folded (hybrid mode) until the first `update()` drives them
    this.foldRig.snap(() => false);
  }

  getMovableWagonMounts(): readonly MovableWagonMount[] {
    return this.wagonMounts;
  }

  private syncVisibility(): void {
    this.group.visible =
      getShowWorldForStage(this.activeWorldId) === "studio-404" &&
      this.activeWorldId !== "s404-habitat-map" &&
      this.activeWorldId !== "farm-world-map";
  }

  /** Replace all fold-sync targets with one (kept for the existing `studioWorlds3D.ts` call). */
  setFoldSyncTarget(target: Studio404FoldableTarget | null): void {
    this.foldSyncTargets = target ? [target] : [];
  }

  /** Register an additional Pop-Up Fold listener (`FilmMaskCompositor3D` sockets fold with the set). */
  addFoldSyncTarget(target: Studio404FoldableTarget): void {
    if (!this.foldSyncTargets.includes(target)) this.foldSyncTargets.push(target);
    target.setFolded(this.folded);
  }

  getRoomsUp(): Readonly<Studio404RoomUp> {
    return this.roomsUp;
  }

  getRoomFoldProgress(room: Studio404RoomId): number {
    return this.foldRig.getRoomProgress(room);
  }

  private isRoomFolded(room: Studio404RoomId): boolean {
    if (this.folded) return true;
    if (room === "home") return false;
    if (this.tourEnabled) return false;
    return !this.roomsUp[room];
  }

  update(params: {
    readonly worldId: StageWorldId;
    readonly dt: number;
    readonly actorX: number;
    readonly actorY: number;
    readonly actorZ: number;
    readonly cameraX?: number;
    readonly cameraY?: number;
    readonly cameraZ?: number;
  }): void {
    if (this.activeWorldId !== params.worldId) {
      this.activeWorldId = params.worldId;
      this.syncVisibility();
    }
    this.activeSpace = resolveStudio404SpaceAt(params.actorX, params.actorY, params.actorZ);
    if (this.tourEnabled) {
      this.tourProgress = (this.tourProgress + Math.max(0, params.dt) * 0.045) % 1;
    }

    const dt = Math.min(0.05, Math.max(0, params.dt));
    this.swayElapsed += dt;

    // Hybrid indoor rooms: fold flat when the player is outside, spring upright on entry (tour keeps all up)
    this.roomsUp = resolveStudio404RoomsUp(params.actorX, params.actorY, params.actorZ, this.roomsUp);
    const hybrid: Record<Exclude<Studio404RoomId, "home">, boolean> = {
      booth: !this.tourEnabled && !this.roomsUp.booth,
      quiet: !this.tourEnabled && !this.roomsUp.quiet,
      club: !this.tourEnabled && !this.roomsUp.club,
      b1: !this.tourEnabled && !this.roomsUp.b1,
      audience: !this.tourEnabled && !this.roomsUp.audience,
    };
    const immediate = this.roomsSnapPending;
    if (immediate) {
      this.foldRig.snap((r) => this.isRoomFolded(r));
      this.roomsSnapPending = false;
    } else {
      this.foldRig.update(dt, (r) => this.isRoomFolded(r));
    }
    for (const t of this.foldSyncTargets) {
      t.setRoomsFolded?.(hybrid, immediate);
      t.setOccupancy?.({ x: params.actorX, y: params.actorY, z: params.actorZ });
    }

    if (this.chandelierPivot) {
      this.chandelierPivot.rotation.z = Math.sin(this.swayElapsed * 2.2) * 0.018;
      // Dollhouse cutaway (`D-27`): smoothly lift & tuck the Art-Deco chandelier out of sightline
      const camZ = params.cameraZ ?? 6.8;
      const camY = params.cameraY ?? 2.8;
      const blocksSightline = camY > 1.35 && camZ > 6.5 && params.actorZ > 1.8;
      const targetY = blocksSightline ? 6.8 : 3.68;
      const alpha = 1 - Math.exp(-8.5 * dt);
      this.chandelierPivot.position.y += (targetY - this.chandelierPivot.position.y) * alpha;
      this.chandelierPivot.visible = this.chandelierPivot.position.y < 6.0;
    }
    if (this.upperCratePivot && this.lowerCratePivot) {
      const liftOffset = Math.sin(this.swayElapsed * 0.85) * 0.06;
      this.upperCratePivot.position.y = 3.17 + liftOffset;
      this.lowerCratePivot.position.y = 1.4 - liftOffset;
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

  isFolded(): boolean {
    return this.folded;
  }

  setFolded(folded: boolean): void {
    const next = Boolean(folded);
    this.folded = next;
    for (const t of this.foldSyncTargets) t.setFolded(next);
  }

  triggerPopUpFold(): boolean {
    this.setFolded(!this.folded);
    return this.folded;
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
      folded: this.folded,
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
