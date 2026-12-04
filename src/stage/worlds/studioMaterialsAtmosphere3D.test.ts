import { describe, expect, it } from "bun:test";
import * as THREE from "three";
import {
  MATERIAL_DEBUG_MODES,
  StudioMaterialsAtmosphere3D,
} from "./studioMaterialsAtmosphere3D.ts";

describe("S-46 StudioMaterialsAtmosphere3D", () => {
  it("exposes calibrated default telemetry and clamps slider inputs", () => {
    const root = new THREE.Group();
    const ctrl = new StudioMaterialsAtmosphere3D(root);

    const init = ctrl.getTelemetry();
    expect(init.worldId).toBe("theater");
    expect(init.pomEnabled).toBe(true);
    expect(init.roughOverlayEnabled).toBe(true);
    expect(init.pomDepth).toBeCloseTo(0.055, 5);
    expect(init.materialDebugMode).toBe("normal");

    ctrl.setPomDepth(0.99);
    expect(ctrl.getPomDepth()).toBe(0.12);
    ctrl.setPomDepth(-0.5);
    expect(ctrl.getPomDepth()).toBe(0);

    ctrl.setHazeIntensity(2.5);
    expect(ctrl.getHazeIntensity()).toBe(1);
    ctrl.setGodRayIntensity(-1);
    expect(ctrl.getGodRayIntensity()).toBe(0);
    ctrl.setSmokeIntensity(0.75);
    expect(ctrl.getSmokeIntensity()).toBeCloseTo(0.75, 5);

    ctrl.dispose();
  });

  it("toggles Rough.js flats, POM relief, and material debug channels cleanly", () => {
    const root = new THREE.Group();
    const ctrl = new StudioMaterialsAtmosphere3D(root);

    ctrl.setRoughOverlayEnabled(false);
    expect(ctrl.isRoughOverlayEnabled()).toBe(false);
    expect(root.getObjectByName("RoughCardboardFlats")?.visible).toBe(false);

    ctrl.setRoughOverlayEnabled(true);
    expect(root.getObjectByName("RoughCardboardFlats")?.visible).toBe(true);

    ctrl.setPomEnabled(false);
    expect(ctrl.isPomEnabled()).toBe(false);

    for (const mode of MATERIAL_DEBUG_MODES) {
      ctrl.setMaterialDebugMode(mode);
      expect(ctrl.getMaterialDebugMode()).toBe(mode);
      expect(ctrl.getTelemetry().materialDebugMode).toBe(mode);
    }

    ctrl.dispose();
  });

  it("switches show-specific Rough.js & POM groups and updates smoke/god-rays without NaNs", () => {
    const root = new THREE.Group();
    const ctrl = new StudioMaterialsAtmosphere3D(root);
    const sunDir = new THREE.Vector3(-1, 2, 1.5);

    ctrl.update({ worldId: "theater", timeSec: 1.25, sunDir });
    expect(root.getObjectByName("RoughFlats:studio-404")?.visible).toBe(true);
    expect(root.getObjectByName("RoughFlats:macdonald-farm")?.visible).toBe(false);
    expect(root.getObjectByName("PomPanels:studio-404")?.visible).toBe(true);
    expect(root.getObjectByName("PomPanels:macdonald-farm")?.visible).toBe(false);

    ctrl.update({ worldId: "winter-farm", timeSec: 2.5, sunDir });
    expect(ctrl.getTelemetry().worldId).toBe("winter-farm");
    expect(root.getObjectByName("RoughFlats:studio-404")?.visible).toBe(false);
    expect(root.getObjectByName("RoughFlats:macdonald-farm")?.visible).toBe(true);
    expect(root.getObjectByName("PomPanels:studio-404")?.visible).toBe(false);
    expect(root.getObjectByName("PomPanels:macdonald-farm")?.visible).toBe(true);

    const smokeGroup = root.getObjectByName("StageSmokeWisps")!;
    for (const child of smokeGroup.children) {
      expect(Number.isFinite(child.position.x)).toBe(true);
      expect(Number.isFinite(child.position.y)).toBe(true);
      expect(Number.isFinite(child.position.z)).toBe(true);
    }

    ctrl.dispose();
  });
});
