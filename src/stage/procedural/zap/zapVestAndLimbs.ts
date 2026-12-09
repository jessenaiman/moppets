import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

function addStitchTicks(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y0: number,
  y1: number,
  z: number,
  count: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const t = i / Math.max(1, count - 1);
    const tick = new THREE.Mesh(new RoundedBoxGeometry(0.004, 0.011, 0.004, 1, 0.001), mat);
    tick.position.set(x, y0 + (y1 - y0) * t, z);
    parent.add(tick);
  }
}

export function buildZapVestAndPatches(cabinet: THREE.Group, wireframe = false): void {
  const suede = createProjectedClothMaterial({
    textureUrl: "/cast/zap/delit-albedo.png",
    baseHex: 0xb6461b,
    roughness: 0.94,
    sheen: 0.78,
    sheenHex: 0xf29f6d,
    sheenRoughness: 0.85,
    wireframe,
  });
  const stitch = new THREE.MeshStandardMaterial({ color: 0xe3d6bd, roughness: 0.88, wireframe });
  const patchDark = new THREE.MeshStandardMaterial({ color: 0x5c3e2b, roughness: 0.94, wireframe });
  const patchTan = new THREE.MeshStandardMaterial({ color: 0xc2ab87, roughness: 0.92, wireframe });

  const backPanel = new THREE.Mesh(new RoundedBoxGeometry(0.298, 0.225, 0.056, 3, 0.022), suede);
  backPanel.name = "ZapVestShell";
  backPanel.position.set(0, 0.255, -0.036);
  backPanel.castShadow = true;
  cabinet.add(backPanel);

  for (const side of [-1, 1] as const) {
    const sideX = side * 0.122;
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.225, 0.126, 3, 0.022), suede);
    panel.name = "ZapVestShell";
    panel.position.set(sideX, 0.255, 0.002);
    panel.castShadow = true;
    cabinet.add(panel);

    const lapel = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.088, 0.036, 2, 0.012), suede);
    lapel.name = "ZapVestShell";
    lapel.position.set(side * 0.114, 0.355, 0.054);
    lapel.rotation.z = side * 0.22;
    lapel.rotation.y = side * 0.25;
    cabinet.add(lapel);

    addStitchTicks(cabinet, stitch, side * 0.092, 0.155, 0.34, 0.066, 8);
  }

  const patchL = new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.048, 0.008, 1, 0.003), patchTan);
  patchL.position.set(0.116, 0.215, 0.065);
  patchL.rotation.z = 0.06;
  const patchR = new THREE.Mesh(new RoundedBoxGeometry(0.038, 0.044, 0.008, 1, 0.003), patchDark);
  patchR.position.set(-0.118, 0.282, 0.065);
  patchR.rotation.z = -0.14;
  cabinet.add(patchL, patchR);
}

function buildZapArm(cabinet: THREE.Group, side: -1 | 1, wireframe: boolean): void {
  const s = side > 0 ? "L" : "R";
  const mustard = createProjectedClothMaterial({
    baseHex: 0xc98b1a,
    roughness: 0.94,
    sheen: 0.68,
    sheenHex: 0xf0c975,
    sheenRoughness: 0.88,
    wireframe,
  });
  const brown = new THREE.MeshStandardMaterial({ color: 0x6f5540, roughness: 0.9, wireframe });
  const cream = new THREE.MeshStandardMaterial({ color: 0xddd2bd, roughness: 0.9, wireframe });

  const shoulder = new THREE.Group();
  shoulder.name = `Shoulder${s}Bone`;
  shoulder.position.set(side * 0.148, 0.338, 0.0);
  cabinet.add(shoulder);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.115, 14), mustard);
  upper.position.set(side * 0.042, -0.046, 0);
  upper.rotation.z = side * 0.64;
  upper.castShadow = true;
  shoulder.add(upper);

  for (let i = 0; i < 4; i += 1) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 6, 16), mustard);
    rib.position.set(side * (0.02 + i * 0.016), -0.02 - i * 0.02, 0);
    rib.rotation.x = Math.PI / 2;
    rib.rotation.y = side * 0.64;
    shoulder.add(rib);
  }

  const forearm = new THREE.Group();
  forearm.name = `Forearm${s}Bone`;
  forearm.position.set(side * 0.084, -0.095, 0);
  shoulder.add(forearm);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.092, 14), mustard);
  lower.position.set(side * 0.028, -0.035, 0.008);
  lower.rotation.z = side * 0.56;
  lower.castShadow = true;
  forearm.add(lower);

  const wristBrown = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.032, 12), brown);
  wristBrown.position.set(side * 0.052, -0.07, 0.012);
  wristBrown.rotation.z = side * 0.56;
  forearm.add(wristBrown);

  const hand = new THREE.Group();
  hand.name = `Hand${s}Bone`;
  hand.position.set(side * 0.068, -0.09, 0.015);
  forearm.add(hand);

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.009, 8, 16), cream);
  cuff.rotation.x = Math.PI / 2;
  cuff.rotation.y = side * 0.56;
  hand.add(cuff);

  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.056, 0.028, 2, 0.012), cream);
  palm.position.set(side * 0.018, -0.028, 0.004);
  palm.rotation.z = side * 0.42;
  palm.castShadow = true;
  hand.add(palm);

  const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.034, 0.018, 2, 0.008), cream);
  thumb.position.set(side * 0.004, -0.012, 0.016);
  thumb.rotation.z = -side * 0.32;
  hand.add(thumb);
}

function buildZapLeg(pelvis: THREE.Group, side: -1 | 1, wireframe: boolean): void {
  const s = side > 0 ? "L" : "R";
  const brown = new THREE.MeshStandardMaterial({ color: 0x6d523d, roughness: 0.9, wireframe });
  const cream = new THREE.MeshStandardMaterial({ color: 0xdcd1bc, roughness: 0.88, wireframe });
  const bootGrey = new THREE.MeshStandardMaterial({ color: 0x4b4e52, roughness: 0.84, wireframe });

  const hip = new THREE.Group();
  hip.name = `Hip${s}Bone`;
  hip.position.set(side * 0.068, -0.01, 0);
  pelvis.add(hip);

  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.16, 12), brown);
  thigh.position.set(0, -0.025, 0);
  thigh.castShadow = true;
  hip.add(thigh);

  const shin = new THREE.Group();
  shin.name = `Shin${s}Bone`;
  shin.position.set(0, -0.1, 0);
  hip.add(shin);

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.011, 8, 18), cream);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, -0.014, 0.004);
  shin.add(cuff);

  const upperBoot = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.088, 0.096, 3, 0.022), bootGrey);
  upperBoot.position.set(0, -0.062, 0.014);
  upperBoot.castShadow = true;
  shin.add(upperBoot);

  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), bootGrey);
  toe.scale.set(0.95, 0.65, 1.35);
  toe.position.set(0, -0.086, 0.056);
  shin.add(toe);

  const sole = new THREE.Mesh(new RoundedBoxGeometry(0.086, 0.024, 0.145, 2, 0.01), cream);
  sole.position.set(0, -0.118, 0.032);
  sole.castShadow = true;
  sole.receiveShadow = true;
  shin.add(sole);

  for (let i = 0; i < 3; i += 1) {
    const lace = new THREE.Mesh(new RoundedBoxGeometry(0.034, 0.006, 0.006, 1, 0.002), cream);
    lace.position.set(0, -0.036 - i * 0.014, 0.062);
    shin.add(lace);
  }
}

export function buildZapVestAndLimbs(
  pelvis: THREE.Group,
  cabinet: THREE.Group,
  wireframe = false,
): void {
  buildZapVestAndPatches(cabinet, wireframe);
  buildZapArm(cabinet, 1, wireframe);
  buildZapArm(cabinet, -1, wireframe);
  buildZapLeg(pelvis, 1, wireframe);
  buildZapLeg(pelvis, -1, wireframe);
}
