/**
 * Studio 404 Single Authoritative Lighting Rig (`threejs-lighting-and-gi` + `threejs-shadow-systems`).
 * Dynamically tracks the active Studio 404 room (`Z-01`..`Z-11`), providing 5 Tungsten Dimmer
 * presets (`arena-lit`, `golden-hour`, `blue-hour`, `dark-standby`, `blackout`) + debug `clay`.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { LightingPreset } from "../../core/stageState.ts";
import { getStudio404Room, type Studio404RoomId } from "../../core/roomRegistry.ts";
import type { Studio404RoomLoader } from "../rooms/studio404RoomLoader.ts";

export interface Studio404LightingHandle {
  focusRoom(roomId: Studio404RoomId): void;
  applyPreset(preset: LightingPreset, renderer: THREE.WebGLRenderer): void;
  dispose(): void;
}

export function buildStudio404Lighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  rooms: Studio404RoomLoader,
): Studio404LightingHandle {
  const rig = new THREE.Group();
  rig.name = "Studio404_Lighting_Rig";
  scene.add(rig);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.24;
  scene.background = new THREE.Color("#0d0f12");
  scene.fog = new THREE.FogExp2("#0f1216", 0.015);

  const hemi = new THREE.HemisphereLight("#5a6c7e", "#1c1510", 0.48);
  rig.add(hemi);

  const makeSpot = () => {
    const s = new THREE.SpotLight("#ffc078", 56, 22, Math.PI * 0.28, 0.55, 1.4);
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.camera.near = 0.8;
    s.shadow.camera.far = 18.0;
    s.shadow.bias = -0.0003;
    s.shadow.normalBias = 0.02;
    rig.add(s, s.target);
    return s;
  };
  const spotKeyL = makeSpot();
  const spotKeyR = makeSpot();

  // Motivated booth amber & cool overhang practicals
  const boothWarm = new THREE.PointLight("#ff9838", 7.0, 9.0, 1.5);
  boothWarm.position.set(-6.2, 1.85, 1.2);
  rig.add(boothWarm);

  const overhangCool = new THREE.PointLight("#57c4d6", 4.5, 7.5, 1.6);
  overhangCool.position.set(-4.65, 2.75, -2.2);
  rig.add(overhangCool);

  // Soft stage-front key fill for character readability
  const frontFill = new THREE.DirectionalLight("#d6dfeb", 0.45);
  frontFill.position.set(1.2, 4.2, 6.5);
  rig.add(frontFill);

  const focusRoom = (roomId: Studio404RoomId) => {
    const [cx, cy, cz] = getStudio404Room(roomId).centerThree;
    spotKeyL.position.set(cx - 1.8, cy + 4.45, cz - 1.2);
    spotKeyL.target.position.set(cx - 0.35, cy, cz + 0.35);
    spotKeyR.position.set(cx + 1.8, cy + 4.45, cz - 1.2);
    spotKeyR.target.position.set(cx + 0.45, cy, cz + 0.35);
    frontFill.position.set(cx + 1.2, cy + 4.2, cz + 6.5);
  };
  focusRoom("theater");

  return {
    focusRoom,
    applyPreset(preset: LightingPreset, r: THREE.WebGLRenderer) {
      if (preset === "clay") {
        rooms.setClayMode(true);
        scene.environmentIntensity = 0.14;
        hemi.intensity = 0.65;
        spotKeyL.color.set("#ffffff");
        spotKeyR.color.set("#ffffff");
        spotKeyL.intensity = 40;
        spotKeyR.intensity = 40;
        boothWarm.intensity = 1.5;
        overhangCool.intensity = 1.5;
        frontFill.intensity = 0.55;
        r.toneMappingExposure = 1.05;
        return;
      }

      rooms.setClayMode(false);
      if (preset === "golden-hour") {
        scene.environmentIntensity = 0.28;
        hemi.color.set("#8b6e52");
        hemi.intensity = 0.45;
        spotKeyL.color.set("#ffad5c");
        spotKeyR.color.set("#ff9d42");
        spotKeyL.intensity = 64;
        spotKeyR.intensity = 58;
        boothWarm.intensity = 8.5;
        overhangCool.intensity = 2.6;
        frontFill.intensity = 0.46;
        r.toneMappingExposure = 1.12;
      } else if (preset === "blue-hour") {
        scene.environmentIntensity = 0.22;
        hemi.color.set("#4d7599");
        hemi.intensity = 0.48;
        spotKeyL.color.set("#8bc6f0");
        spotKeyR.color.set("#a2d2f4");
        spotKeyL.intensity = 44;
        spotKeyR.intensity = 44;
        boothWarm.intensity = 7.5;
        overhangCool.intensity = 6.2;
        frontFill.intensity = 0.42;
        r.toneMappingExposure = 1.04;
      } else if (preset === "dark-standby") {
        scene.environmentIntensity = 0.14;
        hemi.color.set("#3c4b5c");
        hemi.intensity = 0.25;
        spotKeyL.color.set("#ffb96e");
        spotKeyR.color.set("#ffb96e");
        spotKeyL.intensity = 18;
        spotKeyR.intensity = 18;
        boothWarm.intensity = 9.5;
        overhangCool.intensity = 5.5;
        frontFill.intensity = 0.24;
        r.toneMappingExposure = 0.96;
      } else if (preset === "blackout") {
        scene.environmentIntensity = 0.06;
        hemi.intensity = 0.12;
        spotKeyL.intensity = 4;
        spotKeyR.intensity = 4;
        boothWarm.intensity = 4.5;
        overhangCool.intensity = 3.0;
        frontFill.intensity = 0.08;
        r.toneMappingExposure = 0.85;
      } else {
        // arena-lit
        scene.environmentIntensity = 0.26;
        hemi.color.set("#5a6c7e");
        hemi.intensity = 0.48;
        spotKeyL.color.set("#ffc078");
        spotKeyR.color.set("#ffc078");
        spotKeyL.intensity = 58;
        spotKeyR.intensity = 58;
        boothWarm.intensity = 7.0;
        overhangCool.intensity = 4.5;
        frontFill.intensity = 0.52;
        r.toneMappingExposure = 1.1;
      }
    },
    dispose() {
      scene.environment = null;
      envTex.dispose();
      pmrem.dispose();
      spotKeyL.shadow.map?.dispose();
      spotKeyR.shadow.map?.dispose();
      rig.removeFromParent();
    },
  };
}
