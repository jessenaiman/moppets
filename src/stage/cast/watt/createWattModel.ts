import * as THREE from "three";
import { createWattMaterials } from "./wattMaterials.ts";
import { buildWattHeadMouthAndHat, type WattHeadRig } from "./parts/headMouthAndHat.ts";
import { buildWattLimbsHandsAndShoes, type WattLimbsRig } from "./parts/limbsHandsAndShoes.ts";
import { buildWattTorsoJacketAndTail, type WattTorsoRig } from "./parts/torsoJacketAndTail.ts";
import { createWattAnimationController } from "./wattAnimations.ts";

export interface WattModelOptions {
  part?: "head" | "limbs" | "torso" | "full";
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Ported `:5185` Showcase `watt` rig (26 articulated parts + 4-louver visemes + 12Hz puppet anims).
 */
export function createWattModel(options: WattModelOptions = {}): THREE.Group {
  const part = options.part ?? "full";
  const root = new THREE.Group();
  root.name = "WattRoot";

  const mats = createWattMaterials();
  let headRig: WattHeadRig | undefined;
  let limbsRig: WattLimbsRig | undefined;
  let torsoRig: WattTorsoRig | undefined;

  if (part === "head" || part === "full") {
    headRig = buildWattHeadMouthAndHat(mats);
    headRig.headGroup.position.set(0, part === "head" ? 0.35 : 0.96, 0);
    root.add(headRig.headGroup);
  }

  if (part === "limbs" || part === "full") {
    limbsRig = buildWattLimbsHandsAndShoes(mats);
    root.add(limbsRig.limbsGroup);
  }

  if (part === "torso" || part === "full") {
    torsoRig = buildWattTorsoJacketAndTail(mats);
    root.add(torsoRig.torsoGroup);
  }

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
    }
  });

  const controller = createWattAnimationController(headRig, limbsRig, torsoRig);
  root.userData.sculptRuntime = { animationController: controller };
  root.userData.tick = (dt: number) => {
    controller.update(dt);
  };

  return root;
}
