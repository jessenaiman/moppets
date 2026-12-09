import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { buildNeonHeadAndScarf } from "./neonHeadAndScarf.ts";
import { buildNeonJacketAndLimbs } from "./neonJacketAndLimbs.ts";
import { attachNeonLiveDriver, createNeonAnimationClips } from "./neonAnimations.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";

/**
 * Procedural 3D model factory for Neon (`112 DU`, normalized `1.00 m` height grounded at `y = 0`).
 * Populates `model.animations` with 5 clips (`idle`, `sing`, `walk`, `groove`, `surprise`)
 * and attaches `userData.onProceduralFrame` for 60 fps cyan/magenta neon ring & mouth pulse.
 */
export function createNeonModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Neon";
  root.userData.strideLengthM = 0.56;

  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.29, 0);
  root.add(pelvis);

  const cabinet = new THREE.Group();
  cabinet.name = "CabinetBone";
  cabinet.position.set(0, 0.04, 0);
  pelvis.add(cabinet);

  const wireframe = Boolean(options.wireframe);
  const handles = buildNeonHeadAndScarf(cabinet, wireframe);
  buildNeonJacketAndLimbs(pelvis, cabinet, wireframe);
  bakeRestPoseProjectedUvs(root, new Set(["NeonJacketShell"]), { minX: -0.32, maxX: 0.32, minY: 0, maxY: 1 });

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  root.animations = createNeonAnimationClips();
  attachNeonLiveDriver(root, handles);
  return root;
}
