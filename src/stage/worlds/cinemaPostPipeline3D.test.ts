import { describe, expect, it } from "bun:test";
import * as THREE from "three";
import { PlayCameraRig } from "../../play/playCameraRig.ts";
import { createInitialPlayStudioState } from "../../play/playStudioSimulation.ts";
import type { TiltShiftPost } from "../papercraft/tiltShiftPost.ts";
import {
  CINEMA_CAMERA_RIG_MODES,
  CinemaPostPipeline3D,
} from "./cinemaPostPipeline3D.ts";

describe("S-47 CinemaPostPipeline3D", () => {
  it("cycles camera rig modes and clamps post/bloom/DoF/exposure values", () => {
    const ctrl = new CinemaPostPipeline3D();
    expect(ctrl.getCameraRigMode()).toBe("director-follow");
    expect(ctrl.cycleCameraRigMode()).toBe("tabletop-overview");
    expect(ctrl.cycleCameraRigMode()).toBe("cinema-dolly");
    expect(ctrl.cycleCameraRigMode()).toBe("moppet-eye");
    expect(ctrl.cycleCameraRigMode()).toBe("director-follow");

    ctrl.setBloomIntensity(2.5);
    expect(ctrl.getBloomIntensity()).toBe(1);
    ctrl.setBloomIntensity(-0.4);
    expect(ctrl.getBloomIntensity()).toBe(0);

    ctrl.setDofStrength(3.0);
    expect(ctrl.getDofStrength()).toBe(1);
    ctrl.setDofFocus(-1);
    expect(ctrl.getDofFocus()).toBe(0);
    ctrl.setExposure(5.0);
    expect(ctrl.getExposure()).toBe(2.0);

    const tel = ctrl.getTelemetry();
    expect(tel.toneMapper).toBe("AgX");
    expect(tel.worldId).toBe("theater");
  });

  it("applies AgX tone mapping and TiltShiftPost uniforms including No-Post Baseline", () => {
    const ctrl = new CinemaPostPipeline3D();
    const fakeRenderer: { toneMapping: THREE.ToneMapping; toneMappingExposure: number } = {
      toneMapping: THREE.NoToneMapping,
      toneMappingExposure: 1.0,
    };
    const fakeTiltShift = {
      enabled: true,
      uniforms: {
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uFocusY: { value: 0.47 },
        uFocusBand: { value: 0.24 },
        uBlurMax: { value: 4.6 },
        uBloom: { value: 0.24 },
        uTime: { value: 0 },
        uVignette: { value: 0.14 },
        uGrain: { value: 0.012 },
        uDebugTap: { value: 0 },
      },
    } as unknown as TiltShiftPost;

    ctrl.setBloomIntensity(0.8);
    ctrl.setDofStrength(0.6);
    ctrl.applyToRenderer(fakeRenderer, fakeTiltShift);
    expect(fakeRenderer.toneMapping).toBe(THREE.AgXToneMapping);
    expect(fakeRenderer.toneMappingExposure).toBeCloseTo(1.04, 5);
    expect(fakeTiltShift.enabled).toBe(true);
    expect(fakeTiltShift.uniforms.uBloom.value).toBeCloseTo(0.8 * 0.48, 5);
    expect(fakeTiltShift.uniforms.uBlurMax.value).toBeCloseTo(0.6 * 7.5, 5);

    // No-Post Baseline
    ctrl.setPostEnabled(false);
    ctrl.applyToRenderer(fakeRenderer, fakeTiltShift);
    expect(fakeTiltShift.enabled).toBe(false);
    expect(fakeTiltShift.uniforms.uBloom.value).toBe(0);
    expect(fakeTiltShift.uniforms.uBlurMax.value).toBe(0);
    expect(ctrl.getTelemetry().rendererAttached).toBe(true);
  });
});

describe("S-47 PlayCameraRig 3-mode handoffs", () => {
  it("produces distinct valid camera poses across director-follow, tabletop-overview, and cinema-dolly", () => {
    const rig = new PlayCameraRig();
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    const state = createInitialPlayStudioState("theater");

    const positions: Record<string, THREE.Vector3> = {};
    for (const mode of CINEMA_CAMERA_RIG_MODES) {
      rig.snapNextFrame();
      rig.update(cam, state, 0.016, 16 / 9, 1.0, mode, 1.5);
      expect(Number.isFinite(cam.position.x)).toBe(true);
      expect(Number.isFinite(cam.position.y)).toBe(true);
      expect(Number.isFinite(cam.position.z)).toBe(true);
      positions[mode] = cam.position.clone();
    }

    expect(positions["tabletop-overview"]!.y).toBeGreaterThan(positions["director-follow"]!.y);
    expect(positions["cinema-dolly"]!.y).toBeLessThan(positions["tabletop-overview"]!.y);
  });
});
