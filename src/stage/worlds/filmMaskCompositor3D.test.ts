import { describe, expect, it } from "bun:test";
import * as THREE from "three";
import {
  FILM_MASK_DEBUG_MODES,
  FilmMaskCompositor3D,
} from "./filmMaskCompositor3D.ts";

describe("S-49 FilmMaskCompositor3D", () => {
  it("exposes 4 Studio 404 pink sockets, debug modes, and clamped telemetry", () => {
    const root = new THREE.Group();
    const ctrl = new FilmMaskCompositor3D(root);

    const sockets = ctrl.listSockets();
    expect(sockets.length).toBe(4);
    expect(sockets.map((s) => s.pattern)).toEqual([
      "crt-scope",
      "vu-404",
      "on-air",
      "standby-go",
    ]);

    ctrl.setSocketGlowIntensity(5.0);
    expect(ctrl.getSocketGlowIntensity()).toBe(2);
    ctrl.setSocketGlowIntensity(-1);
    expect(ctrl.getSocketGlowIntensity()).toBe(0);

    ctrl.setChromaDespill(2.0);
    expect(ctrl.getChromaDespill()).toBe(1);
    ctrl.setAudioRms(0.72);
    expect(ctrl.getAudioRms()).toBeCloseTo(0.72, 5);

    ctrl.setChromaMode("blue");
    expect(ctrl.getChromaMode()).toBe("blue");

    for (const mode of FILM_MASK_DEBUG_MODES) {
      ctrl.setDebugMode(mode);
      expect(ctrl.getDebugMode()).toBe(mode);
      expect(ctrl.getTelemetry().debugMode).toBe(mode);
    }

    ctrl.dispose();
  });

  it("isolates Studio 404 sockets from Old MacDonald's Farm and updates audio RMS cleanly", () => {
    const root = new THREE.Group();
    const ctrl = new FilmMaskCompositor3D(root);

    ctrl.update({ worldId: "theater", timeSec: 1.5, audioRms: 0.64 });
    expect(ctrl.group.visible).toBe(true);
    expect(ctrl.getTelemetry().audioRms).toBeCloseTo(0.64, 5);

    ctrl.update({ worldId: "winter-farm", timeSec: 2.0, audioRms: 0.2 });
    expect(ctrl.group.visible).toBe(false);

    ctrl.dispose();
  });
});
