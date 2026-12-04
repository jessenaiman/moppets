import { describe, expect, it } from "bun:test";
import * as THREE from "three";
import { PlayCameraRig } from "../../play/playCameraRig.ts";
import { createInitialPlayStudioState } from "../../play/playStudioSimulation.ts";
import {
  getStudio404TourPose,
  listStudio404Spaces,
  resolveStudio404SpaceAt,
  Studio404FullMap3D,
} from "./studio404FullMap3D.ts";

describe("S-52 Studio 404 Full 15-Space Master Map & Travelling Tour", () => {
  it("lists all 15 spaces (LOC-01..11 + ACT-01..04) across 1F, 2F, and B1", () => {
    const spaces = listStudio404Spaces();
    expect(spaces.length).toBe(15);
    expect(spaces.some((s) => s.id === "LOC-01" && s.level === "1F")).toBe(true);
    expect(spaces.some((s) => s.id === "LOC-10" && s.level === "2F")).toBe(true);
    expect(spaces.some((s) => s.id === "LOC-08" && s.level === "B1")).toBe(true);
    expect(spaces.some((s) => s.id === "ACT-02" && s.kind === "action")).toBe(true);
  });

  it("resolves active space at (x, y, z) across 1F, 2F, and B1", () => {
    expect(resolveStudio404SpaceAt(0, 0, 0).id).toBe("LOC-01");
    expect(resolveStudio404SpaceAt(0, 0, 1.1).id).toBe("ACT-02");
    expect(resolveStudio404SpaceAt(0, 0, 2.9).id).toBe("LOC-05");
    expect(resolveStudio404SpaceAt(0, 1.62, -0.45).level).toBe("2F");
    expect(resolveStudio404SpaceAt(1.32, -0.86, -0.2).id).toBe("LOC-08");
  });

  it("interpolates Full-Map Travelling Tour spline smoothly and drives PlayCameraRig", () => {
    const root = new THREE.Group();
    const ctrl = new Studio404FullMap3D(root);
    ctrl.setTourEnabled(true);
    ctrl.update({ worldId: "theater", dt: 0.5, actorX: 0, actorY: 0, actorZ: 1.1 });

    const tel = ctrl.getTelemetry();
    expect(tel.spaceCount).toBe(15);
    expect(tel.activeSpaceId).toBe("ACT-02");
    expect(tel.tourEnabled).toBe(true);
    expect(tel.tourProgress).toBeGreaterThan(0);

    // Farm isolation
    ctrl.update({ worldId: "winter-farm", dt: 0.1, actorX: 0, actorY: 0, actorZ: 0 });
    expect(ctrl.group.visible).toBe(false);

    const p0 = getStudio404TourPose(0);
    const p1 = getStudio404TourPose(0.5);
    expect(Number.isFinite(p0.pos[0])).toBe(true);
    expect(p0.pos[2]).not.toBeCloseTo(p1.pos[2], 2);

    const rig = new PlayCameraRig();
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    const state = createInitialPlayStudioState("theater");
    rig.snapNextFrame();
    rig.update(cam, state, 0.016, 16 / 9, 1.0, "cinema-dolly", 0, true);
    expect(cam.position.z).toBeCloseTo(p0.pos[2], 2);

    ctrl.dispose();
  });
});
