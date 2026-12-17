import * as THREE from 'three';
import { createWattMaterials } from './wattMaterials';
import { buildWattHeadMouthAndHat, type WattHeadRig } from './parts/headMouthAndHat';
import { buildWattLimbsHandsAndShoes, type WattLimbsRig } from './parts/limbsHandsAndShoes';
import { buildWattTorsoJacketAndTail, type WattTorsoRig } from './parts/torsoJacketAndTail';
import { createWattAnimationController } from './wattAnimations';

export interface WattModelOptions {
  part?: 'head' | 'limbs' | 'torso' | 'full';
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export function createWattModel(options: WattModelOptions = {}): THREE.Group {
  const part = options.part ?? 'full';
  const root = new THREE.Group();
  root.name = 'WattRoot';

  const mats = createWattMaterials();
  let headRig: WattHeadRig | undefined;
  let limbsRig: WattLimbsRig | undefined;
  let torsoRig: WattTorsoRig | undefined;

  if (part === 'head' || part === 'full') {
    headRig = buildWattHeadMouthAndHat(mats);
    headRig.headGroup.position.set(0, part === 'head' ? 0.35 : 0.96, 0);
    root.add(headRig.headGroup);
  }

  if (part === 'limbs' || part === 'full') {
    limbsRig = buildWattLimbsHandsAndShoes(mats);
    root.add(limbsRig.limbsGroup);
  }

  if (part === 'torso' || part === 'full') {
    torsoRig = buildWattTorsoJacketAndTail(mats);
    root.add(torsoRig.torsoGroup);
  }

  if (part === 'full') {
    // Preserve the original rig's authoring units. The measured shell and cap
    // set the 95 cm standing height. The soles set the contact plane.
    const bounds = new THREE.Box3().setFromObject(root,true)
    const scale = .95 / (bounds.max.y - bounds.min.y)
    root.scale.setScalar(scale)
    root.position.y = -bounds.min.y * scale
  }
  const controller = createWattAnimationController(headRig, limbsRig, torsoRig);
  root.userData.sculptRuntime = { animationController: controller };
  if (headRig && new URLSearchParams(location.hash.split('?')[1] || location.search).get('face') === 'louver') {
    headRig.setFaceVariant('louver')
  }
  root.userData.tick = (dt: number) => {
    controller.update(dt);
  };

  return root;
}
