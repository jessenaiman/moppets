import { describe, expect, it } from "bun:test";
import * as THREE from "three";
import { PlayCameraRig } from "../../play/playCameraRig.ts";
import { createInitialPlayStudioState } from "../../play/playStudioSimulation.ts";
import { CINEMA_LIGHTING_PRESET_IDS, CINEMA_LIGHTING_PRESETS } from "./cinemaLightingRig3D.ts";
import { CINEMA_CAMERA_RIG_MODES } from "./cinemaPostPipeline3D.ts";
import { MovableStudioSet3D } from "./movableStudioSet3D.ts";
import { Studio404CardboardMaquette3D } from "./studio404CardboardMaquette3D.ts";
import {
  duToMeters,
  STUDIO_404_DU_ACTION_SPACES,
  STUDIO_404_DU_ZONES,
} from "./studio404DuMap.ts";

describe("S-48 Studio 404 DU Cardboard Maquette & Scale", () => {
  it("converts 100 DU = 0.254 m and embeds all 11 zones and 4 action spaces", () => {
    expect(duToMeters(100)).toBeCloseTo(0.254, 6);
    expect(duToMeters(60)).toBeCloseTo(0.1524, 6);
    expect(STUDIO_404_DU_ZONES.length).toBe(11);
    expect(STUDIO_404_DU_ACTION_SPACES.length).toBe(4);
  });

  it("builds cardboard maquette, DU fit grid, and 2 movable Scene Dock wagons isolated from Farm", () => {
    const root = new THREE.Group();
    const maquette = new Studio404CardboardMaquette3D(root);
    const movableSet = new MovableStudioSet3D(root);

    movableSet.bindDuWagonModules(maquette.getMovableWagonMounts());
    const theaterMods = movableSet.listModules("theater");
    expect(theaterMods.some((m) => m.id === "du-flat-wagon-a")).toBe(true);
    expect(theaterMods.some((m) => m.id === "du-flat-wagon-b")).toBe(true);

    maquette.setActiveWorld("theater");
    maquette.setVisible(true);
    maquette.setDuFitDebugVisible(true);
    expect(maquette.group.visible).toBe(true);
    expect(maquette.getTelemetry().zoneCount).toBe(11);
    expect(maquette.getTelemetry().actionSpaceCount).toBe(4);
    expect(maquette.getTelemetry().movableWagonCount).toBe(2);

    // Strictly hidden on Old MacDonald's Farm
    maquette.setActiveWorld("winter-farm");
    expect(maquette.group.visible).toBe(false);

    movableSet.dispose();
    maquette.dispose();
  });

  it("supports blackout-hold lighting preset and moppet-eye 60 DU 50mm camera rig", () => {
    expect(CINEMA_LIGHTING_PRESET_IDS).toContain("blackout-hold");
    const blackout = CINEMA_LIGHTING_PRESETS["blackout-hold"];
    expect(blackout.keyIntensity).toBe(0);
    expect(blackout.practicalScale).toBeGreaterThan(2);

    expect(CINEMA_CAMERA_RIG_MODES).toContain("moppet-eye");
    const rig = new PlayCameraRig();
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    const state = createInitialPlayStudioState("theater");
    rig.snapNextFrame();
    rig.update(cam, state, 0.016, 16 / 9, 1.0, "moppet-eye", 0);
    expect(cam.position.y).toBeCloseTo(duToMeters(60), 4);
    expect(cam.fov).toBe(27);
  });
});
