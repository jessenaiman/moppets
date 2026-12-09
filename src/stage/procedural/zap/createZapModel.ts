import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { buildZapChassisAndLcd } from "./zapChassisAndLcd.ts";
import { buildZapVestAndLimbs } from "./zapVestAndLimbs.ts";
import { attachZapLiveDriver, createZapAnimationClips } from "./zapAnimations.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";

/**
 * Procedural 3D model factory for Zap (92 DU / 0.92 m tall upright 1990s universal remote).
 * Populates `model.animations` with 5 clips (`idle`, `walk`, `sing`, `count-in`, `battery-hatch`)
 * and attaches `userData.onProceduralFrame` for 60 fps CHIMERA LCD & crimson IR dome pulse.
 */
export function createZapModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Zap";

  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.24, 0);
  root.add(pelvis);

  const cabinet = new THREE.Group();
  cabinet.name = "CabinetBone";
  cabinet.position.set(0, 0.02, 0);
  pelvis.add(cabinet);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.66, 0);
  cabinet.add(headTop);

  const wireframe = Boolean(options.wireframe);
  const handles = buildZapChassisAndLcd(cabinet, wireframe);
  buildZapVestAndLimbs(pelvis, cabinet, wireframe);
  bakeRestPoseProjectedUvs(root, new Set(["ZapVestShell"]), { minX: -0.34, maxX: 0.34, minY: 0.0, maxY: 0.92 });

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  root.animations = createZapAnimationClips();
  attachZapLiveDriver(root, handles);
  return root;
}
