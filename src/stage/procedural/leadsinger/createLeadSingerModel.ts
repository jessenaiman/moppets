/**
 * Entrypoint factory for LeadSinger (`102 DU`, `img2threejs` Wave 2).
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachLeadSingerLiveDriver, createLeadSingerAnimations } from "./leadsingerAnimations.ts";
import { buildLeadSingerChassisAndLimbs } from "./leadsingerChassisAndLimbs.ts";
import { createLeadSingerMaterials } from "./leadsingerMaterialsAndVisor.ts";

export function createLeadSingerModel(options: ProceduralModelOptions = {}): THREE.Group {
  const mats = createLeadSingerMaterials(Boolean(options.wireframe));
  const model = buildLeadSingerChassisAndLimbs(mats);
  model.name = "LeadSingerProceduralModel";

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
    }
  });

  bakeRestPoseProjectedUvs(model, new Set(["TorsoChassis", "HeadBox"]), {
    minX: -0.26,
    maxX: 0.26,
    minY: 0.0,
    maxY: 1.05,
  });
  model.animations = createLeadSingerAnimations();
  attachLeadSingerLiveDriver(model, mats.visorHandle);
  model.userData.strideLengthM = 0.58;
  return model;
}
