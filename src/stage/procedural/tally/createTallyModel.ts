/**
 * Entrypoint factory for Tally (`112 DU`, `img2threejs` Wave 3A).
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachTallyLiveDriver, createTallyAnimations } from "./tallyAnimations.ts";
import { buildTallyHeadAndCloak } from "./tallyHeadAndCloak.ts";

export function createTallyModel(options: ProceduralModelOptions = {}): THREE.Group {
  const model = buildTallyHeadAndCloak(Boolean(options.wireframe));
  model.name = "TallyProceduralModel";

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
    }
  });

  bakeRestPoseProjectedUvs(
    model,
    new Set([
      "CloakCore", "CloakCollar", "CloakWingUpperL", "CloakWingUpperR", "CloakWingTipL", "CloakWingTipR",
      "CloakNotch0", "CloakNotch1", "CloakNotch2", "CloakNotch3", "CloakNotch4", "CloakNotch5", "CloakNotch6",
    ]),
    { minX: -0.34, maxX: 0.34, minY: 0.02, maxY: 1.3 },
  );
  model.animations = createTallyAnimations();
  attachTallyLiveDriver(model);
  model.userData.strideLengthM = 0.56;
  return model;
}
