import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import {
  CINEMA_DEBUG_MODES,
  CINEMA_LIGHTING_PRESET_IDS,
  CINEMA_LIGHTING_PRESETS,
  CinemaLightingRig3D,
  computeKeyDirectionVector,
  computeTexelSnappedShadowState,
  createContactGroundingDecal,
  planLocationContactGroundings,
  planLocationPracticalFixtures,
} from "./cinemaLightingRig3D.ts";

function makeRigHarness() {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);

  const keyLight = new THREE.DirectionalLight("#fff", 2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  root.add(keyLight, keyLight.target);

  const hemiLight = new THREE.HemisphereLight("#fff", "#222", 0.5);
  const rimLeftLight = new THREE.DirectionalLight("#fff", 1);
  const rimRightLight = new THREE.DirectionalLight("#fff", 1);
  const actorSpot = new THREE.PointLight("#fff", 2, 9, 1.4);
  root.add(hemiLight, rimLeftLight, rimRightLight, actorSpot);

  const bgColor = new THREE.Color("#140a0e");
  const fog = new THREE.FogExp2("#140a0e", 0.01);
  const rig = new CinemaLightingRig3D(scene, root);

  return {
    scene,
    root,
    keyLight,
    hemiLight,
    rimLeftLight,
    rimRightLight,
    actorSpot,
    bgColor,
    fog,
    rig,
  };
}

describe("CinemaLightingRig3D (S-45 Pillar 3)", () => {
  test("texel-snapped shadow frustum eliminates sub-texel swimming and keeps tight depth range", () => {
    const dir = computeKeyDirectionVector(42, -32);
    const a = computeTexelSnappedShadowState({
      keyDirection: dir,
      focusX: 0,
      focusY: 0,
      focusZ: 0,
      halfExtent: 6.4,
      mapSize: 2048,
    });
    // Sub-texel nudge (~0.001m < half texelWorldSize ~0.003125m) must snap to exact same light-space target
    const b = computeTexelSnappedShadowState({
      keyDirection: dir,
      focusX: 0.001,
      focusY: 0,
      focusZ: -0.0005,
      halfExtent: 6.4,
      mapSize: 2048,
    });

    expect(a.texelWorldSize).toBeCloseTo(12.8 / 2048, 6);
    expect(b.targetX).toBeCloseTo(a.targetX, 5);
    expect(b.targetY).toBeCloseTo(a.targetY, 5);
    expect(b.targetZ).toBeCloseTo(a.targetZ, 5);
    expect(a.far - a.near).toBeLessThan(30);
    expect(a.normalBias).toBeGreaterThanOrEqual(0.01);
    expect(Math.abs(a.bias)).toBeLessThan(0.001);
  });

  test("all 4 cinematic presets follow monotonic time-of-day progression", () => {
    const h = makeRigHarness();
    const keyInts: number[] = [];
    const envInts: number[] = [];
    for (const preset of CINEMA_LIGHTING_PRESET_IDS) {
      h.rig.setPreset(preset);
      h.rig.apply({
        worldId: "theater",
        timeSec: 1.5,
        lightingEnabled: true,
        focusX: 0,
        focusY: 0,
        focusZ: 0,
        mapScouting: true,
        keyLight: h.keyLight,
        hemiLight: h.hemiLight,
        rimLeftLight: h.rimLeftLight,
        rimRightLight: h.rimRightLight,
        actorSpot: h.actorSpot,
        bgColor: h.bgColor,
        fog: h.fog,
      });
      const t = h.rig.getTelemetry();
      const cfg = CINEMA_LIGHTING_PRESETS[preset];
      expect(t.preset).toBe(preset);
      expect(t.keyIntensity).toBeCloseTo(cfg.keyIntensity, 2);
      expect(t.hemiIntensity).toBeCloseTo(cfg.hemiIntensity, 2);
      expect(t.envIntensity).toBeCloseTo(cfg.envIntensity, 2);
      expect(t.activePracticalCount).toBeGreaterThanOrEqual(3);
      keyInts.push(t.keyIntensity);
      envInts.push(t.envIntensity);
    }
    // Daylight > Golden Hour > Blue Hour > Night Stage
    expect(keyInts[0]!).toBeGreaterThan(keyInts[1]!);
    expect(keyInts[1]!).toBeGreaterThan(keyInts[2]!);
    expect(keyInts[2]!).toBeGreaterThan(keyInts[3]!);
    expect(envInts[0]!).toBeGreaterThan(envInts[3]!);
    h.rig.dispose();
  });

  test("smart per-mesh clay mode hides sky/beams/overlays, preserves 2D cutouts, and restores originals", () => {
    const h = makeRigHarness();
    const opaqueMat = new THREE.MeshStandardMaterial({ color: "#aa3322" });
    const opaqueMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), opaqueMat);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 8, 6),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide }),
    );
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(1, 3, 8),
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const fgFrame = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    const cutoutMat = new THREE.MeshStandardMaterial({ color: "#ffffff", alphaTest: 0.45, side: THREE.DoubleSide });
    const cutoutMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), cutoutMat);
    h.root.add(opaqueMesh, skyDome, beamCone, fgFrame, cutoutMesh);

    const runApply = () =>
      h.rig.apply({
        worldId: "winter-farm",
        timeSec: 2.0,
        lightingEnabled: true,
        focusX: 0.4,
        focusY: 0,
        focusZ: -0.3,
        mapScouting: true,
        keyLight: h.keyLight,
        hemiLight: h.hemiLight,
        rimLeftLight: h.rimLeftLight,
        rimRightLight: h.rimRightLight,
        actorSpot: h.actorSpot,
        bgColor: h.bgColor,
        fog: h.fog,
      });

    h.rig.syncLocationContactGroundings(planLocationContactGroundings("winter-farm"));

    for (const mode of CINEMA_DEBUG_MODES) {
      h.rig.setDebugMode(mode);
      runApply();
      expect(h.rig.getTelemetry().debugMode).toBe(mode);
      // Never uses global scene.overrideMaterial (which blocks camera on sky/beams/overlays)
      expect(h.scene.overrideMaterial).toBeNull();

      if (mode === "clay-shadows") {
        expect(skyDome.visible).toBe(false);
        expect(beamCone.visible).toBe(false);
        expect(fgFrame.visible).toBe(false);
        expect(opaqueMesh.visible).toBe(true);
        expect(opaqueMesh.material).not.toBe(opaqueMat);
        expect(cutoutMesh.visible).toBe(true);
        expect((cutoutMesh.material as THREE.MeshStandardMaterial).alphaTest).toBeGreaterThanOrEqual(0.28);
        expect(h.rig.getTelemetry().contactGroundingCount).toBeGreaterThanOrEqual(6);
      } else if (mode === "practical-only") {
        expect(h.rig.getTelemetry().keyIntensity).toBeLessThan(0.1);
        expect(h.rig.getTelemetry().activePracticalCount).toBeGreaterThanOrEqual(3);
      } else if (mode === "shadow-frustum") {
        const footprint = h.scene.getObjectByName("CinemaShadowFootprintOverlay");
        expect(footprint).toBeTruthy();
        expect(footprint?.visible).toBe(true);
      }
    }

    // Returning to normal restores all original materials & visibility
    h.rig.setDebugMode("normal");
    runApply();
    expect(skyDome.visible).toBe(true);
    expect(beamCone.visible).toBe(true);
    expect(fgFrame.visible).toBe(true);
    expect(opaqueMesh.material).toBe(opaqueMat);
    expect(cutoutMesh.material).toBe(cutoutMat);
    h.rig.dispose();
  });

  test("moving stage anchor updates shadow frustum & activates moving stage practicals", () => {
    const h = makeRigHarness();
    h.rig.setStageAnchor({ x: 3.2, y: 0, z: -1.8, yaw: 0.5, radius: 2.4 });
    h.rig.apply({
      worldId: "s404-habitat-map",
      timeSec: 0.8,
      lightingEnabled: true,
      focusX: 0,
      focusY: 0,
      focusZ: 0,
      mapScouting: true,
      keyLight: h.keyLight,
      hemiLight: h.hemiLight,
      rimLeftLight: h.rimLeftLight,
      rimRightLight: h.rimRightLight,
      actorSpot: h.actorSpot,
      bgColor: h.bgColor,
      fog: h.fog,
    });

    const t = h.rig.getTelemetry();
    // 4 location practicals + 2 moving stage footlights
    expect(t.activePracticalCount).toBeGreaterThanOrEqual(5);
    expect(Math.hypot(h.keyLight.target.position.x - 3.2, h.keyLight.target.position.z + 1.8)).toBeLessThan(0.25);

    const movingProp = new THREE.Group();
    const attached = h.rig.attachPracticalsToGroup(movingProp, planLocationPracticalFixtures("farm-world-map").slice(0, 1));
    expect(movingProp.children.length).toBe(1);
    attached.dispose();
    expect(movingProp.children.length).toBe(0);
    h.rig.dispose();
  });

  test("contact grounding decals mark sharedGeometry and plan from location obstacles", () => {
    const decal = createContactGroundingDecal({
      id: "cutout-1",
      x: 1,
      z: -2,
      width: 1.2,
      depth: 0.4,
    });
    expect(decal.geometry.userData.sharedGeometry).toBe(true);
    expect(decal.userData.isContactGroundingDecal).toBe(true);

    const theaterSpecs = planLocationContactGroundings("theater");
    const farmSpecs = planLocationContactGroundings("winter-farm");
    expect(theaterSpecs.length).toBeGreaterThanOrEqual(6);
    expect(farmSpecs.length).toBeGreaterThanOrEqual(7);
    (decal.material as THREE.Material).dispose();
  });
});
