import * as THREE from "three";
type ProceduralModelOptions = { wireframe?:boolean; castShadow?:boolean; receiveShadow?:boolean };
import { buildZapChassisAndLcd } from "./zapChassisAndLcd.ts";
import { buildZapVestAndLimbs } from "./zapVestAndLimbs.ts";
import { directZap } from "./performance";

/**
 * Procedural 3D model factory for Zap (0.88 m tall upright 1990s universal remote).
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
  headTop.position.set(0, 0.62, 0);
  cabinet.add(headTop);

  const wireframe = Boolean(options.wireframe);
  const handles = buildZapChassisAndLcd(cabinet, wireframe);
  const drape=buildZapVestAndLimbs(pelvis, cabinet, wireframe);

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });

  directZap(root,handles,drape);
  return root;
}
