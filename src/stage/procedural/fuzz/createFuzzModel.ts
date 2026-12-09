/**
 * Entrypoint factory for Fuzz (`moppet-choir-e9b.5` Wave 2):
 * 94 DU (1.00 m normalized) rusted 1980s valve-amp head with twin glowing amber
 * vacuum tubes, live 404 LED smile, tattered plum wool coat, copper 2-jaw
 * alligator-clamp hands, 3-prong AC-plug boots, and stringless yardstick guitar.
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { buildFuzzAmpHeadAndTubes } from "./fuzzAmpHeadAndTubes.ts";
import { attachFuzzLiveDriver, createFuzzAnimations } from "./fuzzAnimations.ts";
import { buildFuzzCoatAndLimbs, FUZZ_PROJECTED_MESHES } from "./fuzzCoatAndLimbs.ts";

export function createFuzzModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "FuzzProceduralModel";

  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.34, 0);
  root.add(pelvis);

  const torso = new THREE.Group();
  torso.name = "TorsoBone";
  torso.position.set(0, 0.03, 0);
  pelvis.add(torso);

  const head = new THREE.Group();
  head.name = "HeadBone";
  head.position.set(0, 0.29, 0);
  torso.add(head);

  const wireframe = Boolean(options.wireframe);
  const ampHandle = buildFuzzAmpHeadAndTubes(head, torso, wireframe);
  buildFuzzCoatAndLimbs(pelvis, torso, wireframe);
  bakeRestPoseProjectedUvs(root, FUZZ_PROJECTED_MESHES, {
    minX: -0.25,
    maxX: 0.25,
    minY: 0.0,
    maxY: 0.96,
  });

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  root.animations = createFuzzAnimations();
  attachFuzzLiveDriver(root, ampHandle);
  root.userData.strideLengthM = 0.50;
  return root;
}
