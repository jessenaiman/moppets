/**
 * Entrypoint factory for Tabby (`img2threejs` Wave 1C):
 * cracked-tablet cat with cyan dot-matrix LED screen, stitched knit muzzle,
 * oversized mustard patchwork coat, crimson silk cuff flourish, toast-pop cuff gag,
 * and 5 AnimationClips + live 60 fps CHIMERA facial sync.
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachTabbyLiveDriver, createTabbyAnimations } from "./tabbyAnimations.ts";
import { buildTabbyCoatAndLimbs } from "./tabbyCoatAndLimbs.ts";
import { createTabbyMaterials } from "./tabbyMaterialsAndScreen.ts";

export function createTabbyModel(options: ProceduralModelOptions = {}): THREE.Group {
  const mats = createTabbyMaterials(Boolean(options.wireframe));
  const model = buildTabbyCoatAndLimbs(mats);
  model.name = "TabbyProceduralModel";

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
    new Set(["CoatBody", "CoatPatchMustard", "CoatPatchRose", "CoatPatchSlate", "CoatBackOlive", "CoatBackRose"]),
    { minX: -0.22, maxX: 0.22, minY: 0.0, maxY: 1.08 },
  );
  model.animations = createTabbyAnimations();
  attachTabbyLiveDriver(model, mats.screenHandle);
  model.userData.strideLengthM = 0.56;
  return model;
}
