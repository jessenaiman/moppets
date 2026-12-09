import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { buildGruffCablesAndPatchbay } from "./gruffCablesAndPatchbay.ts";
import { buildGruffCoatAndLimbs } from "./gruffCoatAndLimbs.ts";
import { attachGruffLiveDriver, createGruffAnimationClips } from "./gruffAnimations.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";

/**
 * Procedural 3D model factory for Gruff (`200 DU`, normalized `1.00 m` height grounded at `y = 0`).
 * Populates `model.animations` with 5 clips (`idle`, `walk`, `play-instrument`, `sing`, `patchbay-check`)
 * and attaches `userData.onProceduralFrame` to pulse chest patchbay signal LEDs.
 */
export function createGruffModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Gruff";
  root.userData.strideLengthM = 0.88;

  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.24, 0);
  root.add(pelvis);

  const cabinet = new THREE.Group();
  cabinet.name = "CabinetBone";
  cabinet.position.set(0, 0.04, 0);
  pelvis.add(cabinet);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.72, 0);
  cabinet.add(headTop);

  const wireframe = Boolean(options.wireframe);
  const handles = buildGruffCablesAndPatchbay(cabinet, wireframe);
  buildGruffCoatAndLimbs(pelvis, cabinet, wireframe);
  bakeRestPoseProjectedUvs(root, new Set(["GruffCoatShell", "GruffSleeve"]), { minX: -0.38, maxX: 0.38, minY: 0, maxY: 1 });

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  root.animations = createGruffAnimationClips();
  attachGruffLiveDriver(root, handles);
  return root;
}
