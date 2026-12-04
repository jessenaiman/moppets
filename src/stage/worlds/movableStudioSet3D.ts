/**
 * S-44: Movable 2-Map Soundstage Engine (`Studio 404` & `Old MacDonald's Farm`).
 *
 * Wraps key 2D cardboard cutouts, 3D hero models, and practical props into selectable
 * `MovableLocationModule` groups with:
 *  - `[x, z]` floor-plane translation & `rotY` rotation with optional `0.25m` grid / `15°` angle snapping
 *  - Frame-rate-independent spring-damped vertical settling (`threejs-procedural-animation`)
 *  - Contact-AO floor decals that move/rotate with each module (`S-45` `CinemaLightingRig3D`)
 *  - Dynamic obstacle collider re-bake into `mapLocations.ts` / `stageSurface.ts`
 *  - Per-world `localStorage` layout persistence & clean wireframe bounds/collider debug overlay
 */
import * as THREE from "three";
import {
  getDefaultStageWorldForShow,
  getMapLocation,
  getShowWorldForStage,
  isShowWorldId,
  isStageWorldInShow,
  listMapLocationsForShow,
  listStageWorldsForShow,
  setDynamicLocationObstacles,
  SHOW_WORLD_IDS,
  SHOW_WORLD_META,
  type MapObstacleCollider,
  type ShowWorldId,
  type ShowWorldMeta,
} from "../mapLocations.ts";
import { STUDIO_RISER_CENTER_Z } from "../stageSurface.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { createContactGroundingDecal } from "./cinemaLightingRig3D.ts";
import type { MovableWagonMount } from "./studio404CardboardMaquette3D.ts";
import type { TheaterWorld3D } from "./theaterWorld3D.ts";
import type { WinterFarmWorld3D } from "./winterFarmWorld3D.ts";

export {
  getDefaultStageWorldForShow,
  getShowWorldForStage,
  isShowWorldId,
  isStageWorldInShow,
  listMapLocationsForShow,
  listStageWorldsForShow,
  SHOW_WORLD_IDS,
  SHOW_WORLD_META,
};
export type { ShowWorldId, ShowWorldMeta };

export type MovableModuleKind = "cardboard-cutout" | "3d-model" | "stage-deck" | "practical-prop";

export interface MovableModuleTransform {
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
}

export interface MovableModuleSummary {
  readonly id: string;
  readonly worldId: StageWorldId;
  readonly showId: ShowWorldId;
  readonly label: string;
  readonly kind: MovableModuleKind;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly defaultX: number;
  readonly defaultZ: number;
  readonly defaultRotY: number;
  readonly footprintRadius: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  readonly selected: boolean;
  readonly settling: boolean;
}

export interface MovableSetSnapConfig {
  readonly enabled: boolean;
  readonly gridMeters: number;
  readonly angleDeg: number;
}

export interface MovableStudioSetController {
  getActiveWorldId(): StageWorldId;
  getActiveShowId(): ShowWorldId;
  listModules(worldId?: StageWorldId): readonly MovableModuleSummary[];
  getSelectedModuleId(): string | null;
  getSelectedModule(): MovableModuleSummary | null;
  selectModule(moduleId: string | null): MovableModuleSummary | null;
  pickModuleAtRay(raycaster: THREE.Raycaster): MovableModuleSummary | null;
  moveModule(
    moduleId: string,
    x: number,
    z: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  rotateModule(
    moduleId: string,
    deltaRad: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  setModuleTransform(
    moduleId: string,
    transform: Partial<MovableModuleTransform>,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  dropModule(moduleId: string): void;
  getSnapConfig(): MovableSetSnapConfig;
  setSnapConfig(config: Partial<MovableSetSnapConfig>): MovableSetSnapConfig;
  isColliderDebugVisible(): boolean;
  setColliderDebugVisible(visible: boolean): void;
  saveLayout(worldId?: StageWorldId): void;
  loadLayout(worldId?: StageWorldId): boolean;
  resetLayout(worldId?: StageWorldId): void;
  getDynamicObstacles(worldId: StageWorldId): readonly MapObstacleCollider[];
}

export interface SpringSettleState {
  liftY: number;
  liftVel: number;
  targetLift: number;
  settling: boolean;
}

const STORAGE_PREFIX = "moppet-choir.movable-set.v1.";
const SPRING_STIFFNESS = 240;
const SPRING_DAMPING = 24;

export function snapMeters(value: number, step: number): number {
  if (!(step > 0)) return value;
  return Math.round(value / step) * step;
}

export function snapAngleRadians(rad: number, degStep: number): number {
  if (!(degStep > 0)) return rad;
  const stepRad = (degStep * Math.PI) / 180;
  return Math.round(rad / stepRad) * stepRad;
}

/** Frame-rate-independent damped spring settle (`threejs-procedural-animation`). */
export function stepSpringSettling(state: SpringSettleState, dtSeconds: number): boolean {
  const dt = Math.min(0.05, Math.max(0, dtSeconds));
  if (dt <= 0) return state.settling;
  const disp = state.liftY - state.targetLift;
  const accel = -SPRING_STIFFNESS * disp - SPRING_DAMPING * state.liftVel;
  state.liftVel += accel * dt;
  state.liftY += state.liftVel * dt;

  if (Math.abs(state.liftY - state.targetLift) < 0.0006 && Math.abs(state.liftVel) < 0.003) {
    state.liftY = state.targetLift;
    state.liftVel = 0;
    state.settling = state.targetLift > 0;
    return false;
  }
  state.settling = true;
  return true;
}

export function computeModuleObstacleCollider(params: {
  readonly id: string;
  readonly label: string;
  readonly colliderKind: "box" | "circle";
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  readonly footprintRadius: number;
}): MapObstacleCollider {
  if (params.colliderKind === "circle") {
    return {
      id: params.id,
      kind: "circle",
      x: Number(params.x.toFixed(3)),
      z: Number(params.z.toFixed(3)),
      radius: params.footprintRadius,
      label: params.label,
    };
  }
  const c = Math.abs(Math.cos(params.rotY));
  const s = Math.abs(Math.sin(params.rotY));
  const halfW = (c * params.footprintWidth + s * params.footprintDepth) * 0.5;
  const halfD = (s * params.footprintWidth + c * params.footprintDepth) * 0.5;
  return {
    id: params.id,
    kind: "box",
    minX: Number((params.x - halfW).toFixed(3)),
    maxX: Number((params.x + halfW).toFixed(3)),
    minZ: Number((params.z - halfD).toFixed(3)),
    maxZ: Number((params.z + halfD).toFixed(3)),
    label: params.label,
  };
}

interface InternalModuleRecord {
  readonly id: string;
  readonly worldId: StageWorldId;
  readonly showId: ShowWorldId;
  readonly label: string;
  readonly kind: MovableModuleKind;
  readonly colliderKind: "box" | "circle";
  readonly defaultX: number;
  readonly defaultY: number;
  readonly defaultZ: number;
  readonly defaultRotY: number;
  readonly footprintRadius: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  x: number;
  z: number;
  rotY: number;
  readonly wrapper: THREE.Group;
  readonly selectionBrackets: THREE.Group;
  readonly spring: SpringSettleState;
}

function buildSelectionBracketGroup(width: number, depth: number): THREE.Group {
  const grp = new THREE.Group();
  grp.name = "MovableSelectionBrackets";
  grp.visible = false;
  const hw = width * 0.5 + 0.12;
  const hd = depth * 0.5 + 0.12;
  const armLen = Math.min(0.32, Math.min(hw, hd) * 0.65);
  const armThick = 0.042;
  const mat = new THREE.MeshBasicMaterial({
    color: "#f2c15a",
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const geoX = new THREE.PlaneGeometry(armLen, armThick);
  geoX.rotateX(-Math.PI * 0.5);
  const geoZ = new THREE.PlaneGeometry(armThick, armLen);
  geoZ.rotateX(-Math.PI * 0.5);

  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const ax = new THREE.Mesh(geoX, mat);
    ax.position.set(sx * (hw - armLen * 0.5), 0.018, sz * hd);
    const az = new THREE.Mesh(geoZ, mat);
    az.position.set(sx * hw, 0.018, sz * (hd - armLen * 0.5));
    grp.add(ax, az);
  }
  return grp;
}

function tagSubtreeWithModuleId(root: THREE.Object3D, moduleId: string): void {
  root.userData.movableModuleId = moduleId;
  root.traverse((obj) => {
    obj.userData.movableModuleId = moduleId;
  });
}

function findChildNear(
  parent: THREE.Object3D,
  x: number,
  z: number,
  tolerance = 0.25,
  predicate?: (obj: THREE.Object3D) => boolean,
): THREE.Object3D | null {
  for (const child of parent.children) {
    if (predicate && !predicate(child)) continue;
    if (Math.hypot(child.position.x - x, child.position.z - z) <= tolerance) {
      return child;
    }
  }
  return null;
}

export class MovableStudioSet3D implements MovableStudioSetController {
  private activeWorldId: StageWorldId = "theater";
  private selectedModuleId: string | null = null;
  private snapConfig: MovableSetSnapConfig = {
    enabled: true,
    gridMeters: 0.25,
    angleDeg: 15,
  };
  private colliderDebugVisible = false;
  private colliderDebugDirty = true;
  private readonly debugGroup = new THREE.Group();
  private readonly modulesByWorld = new Map<StageWorldId, InternalModuleRecord[]>();
  private readonly modulesById = new Map<string, InternalModuleRecord>();
  private theaterBound = false;
  private winterFarmBound = false;

  constructor(private readonly root: THREE.Group) {
    this.debugGroup.name = "MovableColliderDebug";
    this.debugGroup.visible = false;
    this.root.add(this.debugGroup);
  }

  getActiveWorldId(): StageWorldId {
    return this.activeWorldId;
  }

  getActiveShowId(): ShowWorldId {
    return getShowWorldForStage(this.activeWorldId);
  }

  setActiveWorld(worldId: StageWorldId): void {
    if (this.activeWorldId !== worldId) {
      this.activeWorldId = worldId;
      this.selectModule(null);
      this.colliderDebugDirty = true;
    }
  }

  bindTheaterWorld(theaterWorld: TheaterWorld3D): void {
    if (this.theaterBound) return;
    this.theaterBound = true;
    const setRoot = theaterWorld.papercraftSet.group;

    const specs: readonly {
      id: string;
      label: string;
      kind: MovableModuleKind;
      colliderKind: "box" | "circle";
      x: number;
      z: number;
      rotY: number;
      w: number;
      d: number;
      r: number;
      isRiser?: boolean;
    }[] = [
      {
        id: "s404-control-booth",
        label: "Control Booth (ON AIR)",
        kind: "cardboard-cutout",
        colliderKind: "box",
        x: -4.35,
        z: -1.95,
        rotY: 0,
        w: 1.85,
        d: 1.15,
        r: 1.05,
      },
      {
        id: "s404-repair-workbench",
        label: "Caretaker Workbench & AV Cart",
        kind: "cardboard-cutout",
        colliderKind: "box",
        x: 4.35,
        z: -1.95,
        rotY: 0,
        w: 1.85,
        d: 1.15,
        r: 1.05,
      },
      {
        id: "s404-crt-rack",
        label: "1990s CRT Monitor Rack",
        kind: "cardboard-cutout",
        colliderKind: "box",
        x: 0,
        z: -3.35,
        rotY: 0,
        w: 3.6,
        d: 1.05,
        r: 1.8,
      },
      {
        id: "s404-oak-riser",
        label: "Beveled Oak Drum Riser",
        kind: "stage-deck",
        colliderKind: "box",
        x: 0,
        z: STUDIO_RISER_CENTER_Z,
        rotY: 0,
        w: 4.6,
        d: 1.44,
        r: 2.35,
        isRiser: true,
      },
      {
        id: "s404-curtain-left",
        label: "Left Velvet Curtain Wing",
        kind: "cardboard-cutout",
        colliderKind: "circle",
        x: -5.65,
        z: -0.85,
        rotY: 0.18,
        w: 0.9,
        d: 0.9,
        r: 0.55,
      },
      {
        id: "s404-curtain-right",
        label: "Right Velvet Curtain Wing",
        kind: "cardboard-cutout",
        colliderKind: "circle",
        x: 5.65,
        z: -0.85,
        rotY: -0.18,
        w: 0.9,
        d: 0.9,
        r: 0.55,
      },
    ];

    for (const s of specs) {
      const target = s.isRiser
        ? findChildNear(
            setRoot,
            0,
            0,
            0.08,
            (obj) =>
              obj instanceof THREE.Group &&
              obj.children.length === 2 &&
              obj.children.every((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.BoxGeometry),
          )
        : findChildNear(setRoot, s.x, s.z, 0.25);

      if (!target) continue;
      this.wrapTargetAsModule({
        worldId: "theater",
        parent: setRoot,
        target,
        id: s.id,
        label: s.label,
        kind: s.kind,
        colliderKind: s.colliderKind,
        defaultX: s.x,
        defaultY: 0,
        defaultZ: s.z,
        defaultRotY: s.rotY,
        footprintWidth: s.w,
        footprintDepth: s.d,
        footprintRadius: s.r,
        localOffsetZ: s.isRiser ? -STUDIO_RISER_CENTER_Z : 0,
      });
    }

    this.loadLayout("theater");
    this.rebakeWorldColliders("theater");
  }

  bindDuWagonModules(mounts: readonly MovableWagonMount[]): void {
    for (const m of mounts) {
      if (this.modulesById.has(m.id) || !m.group.parent) continue;
      this.wrapTargetAsModule({
        worldId: "theater",
        parent: m.group.parent as THREE.Group,
        target: m.group,
        id: m.id,
        label: m.label,
        kind: "cardboard-cutout",
        colliderKind: "box",
        defaultX: m.defaultX,
        defaultY: 0,
        defaultZ: m.defaultZ,
        defaultRotY: m.defaultRotY,
        footprintWidth: m.width,
        footprintDepth: m.depth,
        footprintRadius: Math.max(m.width, m.depth) * 0.55,
      });
    }
    this.loadLayout("theater");
    this.rebakeWorldColliders("theater");
  }

  bindWinterFarmWorld(winterFarm: WinterFarmWorld3D): void {
    if (this.winterFarmBound) return;
    this.winterFarmBound = true;
    const farmRoot = winterFarm.group;

    const candidates: readonly {
      id: string;
      label: string;
      kind: MovableModuleKind;
      colliderKind: "box" | "circle";
      x: number;
      z: number;
      rotY: number;
      w: number;
      d: number;
      r: number;
      nameMatch?: string;
      keepLocalY?: boolean;
    }[] = [
      {
        id: "farm-school-barn",
        label: "Red Gambrel Farm School Barn",
        kind: "3d-model",
        colliderKind: "box",
        x: 0,
        z: -2.55,
        rotY: 0,
        w: 4.2,
        d: 2.2,
        r: 2.1,
        nameMatch: "FarmSchoolHeroBarn",
      },
      {
        id: "farm-skating-pond",
        label: "Etched-Ice Skating Pond",
        kind: "3d-model",
        colliderKind: "circle",
        x: -5.35,
        z: -0.35,
        rotY: 0,
        w: 3.4,
        d: 2.8,
        r: 1.75,
      },
      {
        id: "farm-chubby-snowman",
        label: "Chubby Little Snowman",
        kind: "3d-model",
        colliderKind: "circle",
        x: -4.25,
        z: -0.55,
        rotY: 0.46,
        w: 1.1,
        d: 1.1,
        r: 0.65,
        nameMatch: "landmark:chubby-snowman",
      },
      {
        id: "farm-post-lantern",
        label: "Warm Brass Post Lantern",
        kind: "practical-prop",
        colliderKind: "circle",
        x: -3.48,
        z: 1.12,
        rotY: 0,
        w: 0.7,
        d: 0.7,
        r: 0.38,
      },
      {
        id: "farm-music-stand",
        label: "Porch Sheet-Music Stand",
        kind: "cardboard-cutout",
        colliderKind: "circle",
        x: -2.58,
        z: 0.62,
        rotY: 0.24,
        w: 0.75,
        d: 0.65,
        r: 0.42,
        keepLocalY: true,
      },
      {
        id: "farm-chalkboard-easel",
        label: "Classroom Chalkboard Easel",
        kind: "cardboard-cutout",
        colliderKind: "circle",
        x: 2.52,
        z: 0.42,
        rotY: -0.26,
        w: 0.85,
        d: 0.65,
        r: 0.48,
        keepLocalY: true,
      },
    ];

    for (const c of candidates) {
      const target = c.nameMatch
        ? farmRoot.getObjectByName(c.nameMatch) ?? null
        : findChildNear(farmRoot, c.x, c.z, 0.22);
      if (!target) continue;

      this.wrapTargetAsModule({
        worldId: "winter-farm",
        parent: farmRoot,
        target,
        id: c.id,
        label: c.label,
        kind: c.kind,
        colliderKind: c.colliderKind,
        defaultX: c.x,
        defaultY: c.keepLocalY ? 0 : target.position.y,
        defaultZ: c.z,
        defaultRotY: c.rotY,
        footprintWidth: c.w,
        footprintDepth: c.d,
        footprintRadius: c.r,
        keepLocalY: c.keepLocalY,
      });
    }

    this.loadLayout("winter-farm");
    this.rebakeWorldColliders("winter-farm");
  }

  private wrapTargetAsModule(params: {
    readonly worldId: StageWorldId;
    readonly parent: THREE.Group;
    readonly target: THREE.Object3D;
    readonly id: string;
    readonly label: string;
    readonly kind: MovableModuleKind;
    readonly colliderKind: "box" | "circle";
    readonly defaultX: number;
    readonly defaultY: number;
    readonly defaultZ: number;
    readonly defaultRotY: number;
    readonly footprintWidth: number;
    readonly footprintDepth: number;
    readonly footprintRadius: number;
    readonly localOffsetZ?: number;
    readonly keepLocalY?: boolean;
  }): void {
    const wrapper = new THREE.Group();
    wrapper.name = `MovableModule:${params.id}`;
    wrapper.position.set(params.defaultX, params.defaultY, params.defaultZ);
    wrapper.rotation.y = params.defaultRotY;

    const origY = params.target.position.y;
    params.parent.remove(params.target);
    params.target.position.set(0, params.keepLocalY ? origY : 0, params.localOffsetZ ?? 0);
    if (!params.keepLocalY) {
      params.target.rotation.y = 0;
    } else {
      params.target.rotation.y = 0;
    }
    wrapper.add(params.target);

    // Contact-grounding AO decal attached to the module so shadows/AO move with the set (`S-45`)
    const aoDecal = createContactGroundingDecal({
      id: `movable-ao-${params.id}`,
      x: 0,
      z: 0,
      width: params.footprintWidth * 1.05,
      depth: params.footprintDepth * 1.05,
      strength: 0.42,
    });
    aoDecal.position.y = params.keepLocalY ? 0.008 : 0.008 - params.defaultY;
    wrapper.add(aoDecal);

    const selectionBrackets = buildSelectionBracketGroup(params.footprintWidth, params.footprintDepth);
    selectionBrackets.position.y = params.keepLocalY ? 0 : -params.defaultY;
    wrapper.add(selectionBrackets);

    tagSubtreeWithModuleId(wrapper, params.id);
    params.parent.add(wrapper);

    const rec: InternalModuleRecord = {
      id: params.id,
      worldId: params.worldId,
      showId: getShowWorldForStage(params.worldId),
      label: params.label,
      kind: params.kind,
      colliderKind: params.colliderKind,
      defaultX: params.defaultX,
      defaultY: params.defaultY,
      defaultZ: params.defaultZ,
      defaultRotY: params.defaultRotY,
      footprintRadius: params.footprintRadius,
      footprintWidth: params.footprintWidth,
      footprintDepth: params.footprintDepth,
      x: params.defaultX,
      z: params.defaultZ,
      rotY: params.defaultRotY,
      wrapper,
      selectionBrackets,
      spring: {
        liftY: 0,
        liftVel: 0,
        targetLift: 0,
        settling: false,
      },
    };

    const list = this.modulesByWorld.get(params.worldId) ?? [];
    list.push(rec);
    this.modulesByWorld.set(params.worldId, list);
    this.modulesById.set(rec.id, rec);
  }

  private toSummary(rec: InternalModuleRecord): MovableModuleSummary {
    return {
      id: rec.id,
      worldId: rec.worldId,
      showId: rec.showId,
      label: rec.label,
      kind: rec.kind,
      x: rec.x,
      z: rec.z,
      rotY: rec.rotY,
      defaultX: rec.defaultX,
      defaultZ: rec.defaultZ,
      defaultRotY: rec.defaultRotY,
      footprintRadius: rec.footprintRadius,
      footprintWidth: rec.footprintWidth,
      footprintDepth: rec.footprintDepth,
      selected: this.selectedModuleId === rec.id,
      settling: rec.spring.settling,
    };
  }

  listModules(worldId: StageWorldId = this.activeWorldId): readonly MovableModuleSummary[] {
    const list = this.modulesByWorld.get(worldId) ?? [];
    return list.map((r) => this.toSummary(r));
  }

  getSelectedModuleId(): string | null {
    return this.selectedModuleId;
  }

  getSelectedModule(): MovableModuleSummary | null {
    if (!this.selectedModuleId) return null;
    const rec = this.modulesById.get(this.selectedModuleId);
    return rec && rec.worldId === this.activeWorldId ? this.toSummary(rec) : null;
  }

  selectModule(moduleId: string | null): MovableModuleSummary | null {
    for (const rec of this.modulesById.values()) {
      rec.selectionBrackets.visible = false;
    }
    if (!moduleId) {
      this.selectedModuleId = null;
      return null;
    }
    const rec = this.modulesById.get(moduleId);
    if (!rec || rec.worldId !== this.activeWorldId) {
      this.selectedModuleId = null;
      return null;
    }
    this.selectedModuleId = rec.id;
    rec.selectionBrackets.visible = true;
    return this.toSummary(rec);
  }

  pickModuleAtRay(raycaster: THREE.Raycaster): MovableModuleSummary | null {
    const list = this.modulesByWorld.get(this.activeWorldId);
    if (!list || list.length === 0) return null;
    const roots = list.map((m) => m.wrapper);
    const hits = raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const modId = cur.userData.movableModuleId as string | undefined;
        if (modId && this.modulesById.has(modId)) {
          return this.selectModule(modId);
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  moveModule(
    moduleId: string,
    x: number,
    z: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null {
    return this.setModuleTransform(moduleId, { x, z }, options);
  }

  rotateModule(
    moduleId: string,
    deltaRad: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null {
    const rec = this.modulesById.get(moduleId);
    if (!rec) return null;
    return this.setModuleTransform(moduleId, { rotY: rec.rotY + deltaRad }, options);
  }

  setModuleTransform(
    moduleId: string,
    transform: Partial<MovableModuleTransform>,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null {
    const rec = this.modulesById.get(moduleId);
    if (!rec) return null;

    const useSnap = options?.snap ?? this.snapConfig.enabled;
    const loc = getMapLocation(rec.worldId);
    const minX = loc.walkBounds.minX - 0.85;
    const maxX = loc.walkBounds.maxX + 0.85;
    const minZ = loc.walkBounds.minZ - 1.25;
    const maxZ = loc.walkBounds.maxZ;

    let nextX = transform.x ?? rec.x;
    let nextZ = transform.z ?? rec.z;
    let nextRotY = transform.rotY ?? rec.rotY;

    if (useSnap) {
      if (transform.x !== undefined) nextX = snapMeters(nextX, this.snapConfig.gridMeters);
      if (transform.z !== undefined) nextZ = snapMeters(nextZ, this.snapConfig.gridMeters);
      if (transform.rotY !== undefined) nextRotY = snapAngleRadians(nextRotY, this.snapConfig.angleDeg);
    }

    rec.x = Math.max(minX, Math.min(maxX, nextX));
    rec.z = Math.max(minZ, Math.min(maxZ, nextZ));
    rec.rotY = nextRotY;

    rec.wrapper.position.x = rec.x;
    rec.wrapper.position.z = rec.z;
    rec.wrapper.rotation.y = rec.rotY;

    if (options?.immediate) {
      rec.spring.targetLift = 0;
      rec.spring.liftY = 0;
      rec.spring.liftVel = 0;
      rec.spring.settling = false;
      rec.wrapper.position.y = rec.defaultY;
    } else {
      rec.spring.targetLift = 0.045;
      rec.spring.settling = true;
    }

    this.rebakeWorldColliders(rec.worldId);
    return this.toSummary(rec);
  }

  dropModule(moduleId: string): void {
    const rec = this.modulesById.get(moduleId);
    if (!rec) return;
    rec.spring.targetLift = 0;
    rec.spring.liftVel = -0.35;
    rec.spring.settling = true;
    this.rebakeWorldColliders(rec.worldId);
    this.saveLayout(rec.worldId);
  }

  getSnapConfig(): MovableSetSnapConfig {
    return { ...this.snapConfig };
  }

  setSnapConfig(config: Partial<MovableSetSnapConfig>): MovableSetSnapConfig {
    this.snapConfig = {
      enabled: config.enabled ?? this.snapConfig.enabled,
      gridMeters: config.gridMeters ?? this.snapConfig.gridMeters,
      angleDeg: config.angleDeg ?? this.snapConfig.angleDeg,
    };
    return this.getSnapConfig();
  }

  isColliderDebugVisible(): boolean {
    return this.colliderDebugVisible;
  }

  setColliderDebugVisible(visible: boolean): void {
    this.colliderDebugVisible = visible;
    this.debugGroup.visible = visible;
    if (visible) {
      this.colliderDebugDirty = true;
      this.rebuildColliderDebugLines();
    }
  }

  getDynamicObstacles(worldId: StageWorldId): readonly MapObstacleCollider[] {
    const list = this.modulesByWorld.get(worldId) ?? [];
    return list.map((rec) =>
      computeModuleObstacleCollider({
        id: rec.id,
        label: rec.label,
        colliderKind: rec.colliderKind,
        x: rec.x,
        z: rec.z,
        rotY: rec.rotY,
        footprintWidth: rec.footprintWidth,
        footprintDepth: rec.footprintDepth,
        footprintRadius: rec.footprintRadius,
      }),
    );
  }

  private rebakeWorldColliders(worldId: StageWorldId): void {
    const obstacles = this.getDynamicObstacles(worldId);
    setDynamicLocationObstacles(worldId, obstacles);
    this.colliderDebugDirty = true;
  }

  saveLayout(worldId: StageWorldId = this.activeWorldId): void {
    if (typeof window === "undefined" || !window.localStorage) return;
    const list = this.modulesByWorld.get(worldId);
    if (!list) return;
    const modules: Record<string, MovableModuleTransform> = {};
    for (const rec of list) {
      modules[rec.id] = {
        x: Number(rec.x.toFixed(4)),
        z: Number(rec.z.toFixed(4)),
        rotY: Number(rec.rotY.toFixed(4)),
      };
    }
    try {
      window.localStorage.setItem(STORAGE_PREFIX + worldId, JSON.stringify({ version: 1, modules }));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }

  loadLayout(worldId: StageWorldId = this.activeWorldId): boolean {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const list = this.modulesByWorld.get(worldId);
    if (!list) return false;
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + worldId);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as {
        version?: number;
        modules?: Record<string, Partial<MovableModuleTransform>>;
      };
      if (!parsed || parsed.version !== 1 || !parsed.modules) return false;
      for (const rec of list) {
        const saved = parsed.modules[rec.id];
        if (!saved) continue;
        this.setModuleTransform(rec.id, saved, { snap: false, immediate: true });
      }
      return true;
    } catch {
      return false;
    }
  }

  resetLayout(worldId: StageWorldId = this.activeWorldId): void {
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem(STORAGE_PREFIX + worldId);
      } catch {
        // Ignore storage errors
      }
    }
    const list = this.modulesByWorld.get(worldId);
    if (!list) return;
    for (const rec of list) {
      rec.x = rec.defaultX;
      rec.z = rec.defaultZ;
      rec.rotY = rec.defaultRotY;
      rec.wrapper.position.x = rec.defaultX;
      rec.wrapper.position.z = rec.defaultZ;
      rec.wrapper.rotation.y = rec.defaultRotY;
      rec.spring.liftY = 0.08;
      rec.spring.liftVel = 0;
      rec.spring.targetLift = 0;
      rec.spring.settling = true;
    }
    this.rebakeWorldColliders(worldId);
  }

  update(dtSeconds: number): void {
    const list = this.modulesByWorld.get(this.activeWorldId);
    if (list) {
      for (const rec of list) {
        if (!rec.spring.settling) continue;
        stepSpringSettling(rec.spring, dtSeconds);
        rec.wrapper.position.y = rec.defaultY + rec.spring.liftY;
      }
    }
    if (this.colliderDebugVisible && this.colliderDebugDirty) {
      this.rebuildColliderDebugLines();
    }
  }

  private clearDebugGroup(): void {
    while (this.debugGroup.children.length > 0) {
      const ch = this.debugGroup.children[0]!;
      this.debugGroup.remove(ch);
      if (ch instanceof THREE.LineSegments || ch instanceof THREE.Mesh) {
        ch.geometry.dispose();
        if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
        else ch.material.dispose();
      }
    }
  }

  private rebuildColliderDebugLines(): void {
    this.colliderDebugDirty = false;
    this.clearDebugGroup();
    if (!this.colliderDebugVisible) return;

    const loc = getMapLocation(this.activeWorldId);
    const { minX, maxX, minZ, maxZ } = loc.walkBounds;

    // 1. Walkable bounds perimeter wireframe (cyan)
    const boundsGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(maxX - minX, 0.16, maxZ - minZ));
    const boundsLine = new THREE.LineSegments(
      boundsGeo,
      new THREE.LineBasicMaterial({ color: "#58e6ff", transparent: true, opacity: 0.72 }),
    );
    boundsLine.position.set((minX + maxX) * 0.5, 0.08, (minZ + maxZ) * 0.5);
    this.debugGroup.add(boundsLine);

    // 2. Dynamic + static obstacle colliders (amber/coral)
    const obsMat = new THREE.LineBasicMaterial({ color: "#ff8c4a", transparent: true, opacity: 0.85 });
    for (const obs of loc.obstacles) {
      if (obs.kind === "box") {
        const w = Math.max(0.1, obs.maxX - obs.minX);
        const d = Math.max(0.1, obs.maxZ - obs.minZ);
        const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.75, d));
        const line = new THREE.LineSegments(geo, obsMat.clone());
        line.position.set((obs.minX + obs.maxX) * 0.5, 0.375, (obs.minZ + obs.maxZ) * 0.5);
        this.debugGroup.add(line);
      } else {
        const geo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(obs.radius, obs.radius, 0.75, 20));
        const line = new THREE.LineSegments(geo, obsMat.clone());
        line.position.set(obs.x, 0.375, obs.z);
        this.debugGroup.add(line);
      }
    }
    obsMat.dispose();
  }

  dispose(): void {
    this.clearDebugGroup();
    this.modulesByWorld.clear();
    this.modulesById.clear();
  }
}
