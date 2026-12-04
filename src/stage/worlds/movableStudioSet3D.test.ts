import { afterEach, describe, expect, it } from "bun:test";
import * as THREE from "three";
import {
  clearDynamicLocationObstacles,
  getDefaultStageWorldForShow,
  getMapLocation,
  getShowWorldForStage,
  isStageWorldInShow,
  listMapLocationsForShow,
  setDynamicLocationObstacles,
} from "../mapLocations.ts";
import { resolveMapWalkPosition, resolveStageCollisions } from "../stageSurface.ts";
import { STAGE_WORLD_LIST } from "../stageWorlds.ts";
import {
  computeModuleObstacleCollider,
  MovableStudioSet3D,
  snapAngleRadians,
  snapMeters,
  stepSpringSettling,
  type SpringSettleState,
} from "./movableStudioSet3D.ts";

afterEach(() => {
  clearDynamicLocationObstacles();
});

describe("S-44 Strict Show/World Partition (Studio 404 vs Old MacDonald's Farm)", () => {
  it("partitions every StageWorldId into exactly one ShowWorldId with zero overlap", () => {
    const s404Locs = listMapLocationsForShow("studio-404");
    const farmLocs = listMapLocationsForShow("macdonald-farm");

    const s404Ids = new Set(s404Locs.map((l) => l.id));
    const farmIds = new Set(farmLocs.map((l) => l.id));

    expect(s404Ids.size + farmIds.size).toBe(STAGE_WORLD_LIST.length);
    for (const id of s404Ids) {
      expect(farmIds.has(id)).toBe(false);
      expect(getShowWorldForStage(id)).toBe("studio-404");
      expect(isStageWorldInShow(id, "studio-404")).toBe(true);
      expect(isStageWorldInShow(id, "macdonald-farm")).toBe(false);
    }
    for (const id of farmIds) {
      expect(s404Ids.has(id)).toBe(false);
      expect(getShowWorldForStage(id)).toBe("macdonald-farm");
      expect(isStageWorldInShow(id, "macdonald-farm")).toBe(true);
      expect(isStageWorldInShow(id, "studio-404")).toBe(false);
    }

    expect(getDefaultStageWorldForShow("studio-404")).toBe("theater");
    expect(getDefaultStageWorldForShow("macdonald-farm")).toBe("winter-farm");
  });

  it("isolates map hub portals so Studio 404 never links to Farm and Farm never links to Studio 404", () => {
    const s404Hub = getMapLocation("s404-habitat-map");
    for (const portal of s404Hub.portals) {
      expect(isStageWorldInShow(portal.targetWorldId, "studio-404")).toBe(true);
    }

    const farmHub = getMapLocation("farm-world-map");
    for (const portal of farmHub.portals) {
      expect(isStageWorldInShow(portal.targetWorldId, "macdonald-farm")).toBe(true);
    }
  });
});

describe("S-44 Snapping, Spring Settling & Dynamic Collider Re-bake", () => {
  it("snaps translation to 0.25m grid and rotation to 15deg increments", () => {
    expect(snapMeters(1.14, 0.25)).toBeCloseTo(1.25, 5);
    expect(snapMeters(-2.39, 0.25)).toBeCloseTo(-2.5, 5);
    const snapped = snapAngleRadians((22 * Math.PI) / 180, 15);
    expect((snapped * 180) / Math.PI).toBeCloseTo(15, 5);
  });

  it("converges spring-damped vertical settling cleanly to terminal zero", () => {
    const state: SpringSettleState = {
      liftY: 0.08,
      liftVel: -0.2,
      targetLift: 0,
      settling: true,
    };
    for (let i = 0; i < 120; i++) {
      stepSpringSettling(state, 1 / 60);
    }
    expect(state.liftY).toBe(0);
    expect(state.liftVel).toBe(0);
    expect(state.settling).toBe(false);
  });

  it("re-bakes dynamic module colliders into mapLocations and stageSurface collision", () => {
    const movedBox = computeModuleObstacleCollider({
      id: "s404-control-booth",
      label: "Control Booth (ON AIR)",
      colliderKind: "box",
      x: 0.5,
      z: 0.5,
      rotY: Math.PI * 0.25,
      footprintWidth: 1.8,
      footprintDepth: 1.2,
      footprintRadius: 1.0,
    });
    expect(movedBox.kind).toBe("box");
    if (movedBox.kind === "box") {
      expect(movedBox.maxX - movedBox.minX).toBeGreaterThan(1.8);
    }

    setDynamicLocationObstacles("theater", [movedBox]);
    const walkResult = resolveMapWalkPosition("theater", 0.5, 0.5);
    expect(Math.hypot(walkResult.x - 0.5, walkResult.z - 0.5)).toBeGreaterThan(0.5);

    const stageActors = resolveStageCollisions([{ x: 0.5, z: 0.5, onRiser: false }], {
      worldId: "theater",
      showRiser: true,
      riserWidth: 4.6,
    });
    expect(Math.hypot(stageActors[0]!.x - 0.5, stageActors[0]!.z - 0.5)).toBeGreaterThan(0.5);
  });

  it("toggles collider wireframe debug cleanly on MovableStudioSet3D", () => {
    const root = new THREE.Group();
    const ctrl = new MovableStudioSet3D(root);
    ctrl.setActiveWorld("theater");
    expect(ctrl.isColliderDebugVisible()).toBe(false);
    ctrl.setColliderDebugVisible(true);
    expect(ctrl.isColliderDebugVisible()).toBe(true);
    const dbg = root.getObjectByName("MovableColliderDebug");
    expect(dbg?.visible).toBe(true);
    expect(dbg?.children.length).toBeGreaterThan(0);
    ctrl.dispose();
  });
});
