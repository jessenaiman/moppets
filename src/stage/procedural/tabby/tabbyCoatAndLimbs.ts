/**
 * Articulated 100 DU (`1.00 m`) hierarchy for Tabby (`img2threejs`), grounded at `y = 0`.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { TabbyMaterials } from "./tabbyMaterialsAndScreen.ts";

const box = (w: number, h: number, d: number, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);

function addMesh(
  parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material,
  pos: readonly [number, number, number] = [0, 0, 0], rot: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

function buildPaw(parent: THREE.Object3D, mats: TabbyMaterials, name: string, scale = 1): void {
  const g = new THREE.Group();
  g.name = name;
  g.scale.setScalar(scale);
  addMesh(g, `${name}Palm`, new THREE.SphereGeometry(0.048, 12, 10), mats.muzzle, [0, 0, 0.015]);
  for (let i = -1; i <= 1; i += 1) {
    addMesh(g, `${name}Toe${i + 1}`, new THREE.SphereGeometry(0.022, 10, 8), mats.muzzle, [i * 0.024, -0.008, 0.052]);
  }
  parent.add(g);
}

function buildEar(parent: THREE.Object3D, mats: TabbyMaterials, isLeft: boolean, curled: boolean): THREE.Group {
  const ear = new THREE.Group();
  ear.name = isLeft ? "EarLBone" : "EarRBone";
  if (curled) {
    addMesh(ear, "EarCurledBase", new THREE.ConeGeometry(0.056, 0.11, 12), mats.earOuter, [0, 0.05, 0], [0.1, 0, 0.12]);
    addMesh(ear, "EarCurledInner", new THREE.ConeGeometry(0.038, 0.085, 10), mats.pinkFelt, [0, 0.045, 0.018], [0.1, 0, 0.12]);
    const tip = new THREE.Group();
    tip.position.set(-0.006, 0.092, 0.008);
    tip.rotation.z = 1.15;
    addMesh(tip, "EarCurledTip", new THREE.ConeGeometry(0.032, 0.072, 10), mats.earOuter, [0, 0.024, 0]);
    ear.add(tip);
    addMesh(ear, "SafetyPinBarL", cyl(0.003, 0.003, 0.036, 8), mats.brass, [0.006, 0.072, 0.026], [0, 0, 0.25]);
  } else {
    addMesh(ear, "EarTallOuter", new THREE.ConeGeometry(0.062, 0.17, 12), mats.earOuter, [0, 0.08, 0], [0, 0, -0.14]);
    addMesh(ear, "EarTallInner", new THREE.ConeGeometry(0.042, 0.13, 10), mats.pinkFelt, [0.004, 0.075, 0.02], [0, 0, -0.14]);
    addMesh(ear, "SafetyPinBarR", cyl(0.003, 0.003, 0.036, 8), mats.brass, [-0.012, 0.115, 0.025], [0, 0, 0.25]);
  }
  parent.add(ear);
  return ear;
}

function buildMuzzle(parent: THREE.Object3D, mats: TabbyMaterials): void {
  const muzzle = new THREE.Group();
  muzzle.name = "MuzzleGroup";
  muzzle.position.set(0, 0.095, 0.042);
  addMesh(muzzle, "CheekL", new THREE.SphereGeometry(0.042, 12, 10), mats.muzzle, [0.034, -0.008, 0]);
  addMesh(muzzle, "CheekR", new THREE.SphereGeometry(0.042, 12, 10), mats.muzzle, [-0.034, -0.008, 0]);
  addMesh(muzzle, "Chin", new THREE.SphereGeometry(0.032, 10, 8), mats.muzzle, [0, -0.024, -0.005]);
  addMesh(muzzle, "Nose", new THREE.ConeGeometry(0.018, 0.022, 3), mats.pinkFelt, [0, 0.014, 0.034], [Math.PI * 0.5, 0, Math.PI]);
  for (const side of [-1, 1] as const) {
    for (let w = -1; w <= 1; w += 1) {
      addMesh(muzzle, `Whisker${side > 0 ? "L" : "R"}${w + 1}`, cyl(0.002, 0.0014, 0.115, 6), mats.whisker,
        [side * 0.095, -0.004 + w * 0.014, 0.012], [0, 0, Math.PI * 0.5 + side * w * 0.14]);
    }
  }
  parent.add(muzzle);
}

function buildHead(torso: THREE.Object3D, mats: TabbyMaterials): void {
  const head = new THREE.Group();
  head.name = "HeadBone";
  head.position.set(0, 0.34, 0);
  torso.add(head);

  for (let i = 0; i < 4; i += 1) {
    addMesh(head, `ScarfCoil${i}`, new THREE.TorusGeometry(0.088, 0.014, 8, 20), mats.cableGrey, [0, -0.01 + i * 0.018, 0], [Math.PI * 0.5, 0, 0]);
  }
  addMesh(head, "TabletBezel", new RoundedBoxGeometry(0.41, 0.3, 0.068, 4, 0.024), mats.bezel, [0, 0.155, 0]);
  addMesh(head, "TabletScreen", new THREE.PlaneGeometry(0.355, 0.245), mats.screen, [0, 0.155, 0.035]);
  addMesh(head, "RearBackplate", box(0.21, 0.175, 0.016, 0.008), mats.backplate, [0, 0.155, -0.036]);
  let screwIdx = 0;
  for (const sx of [-0.088, 0.088]) {
    for (const sy of [0.082, 0.228]) {
      addMesh(head, `BackplateScrew${screwIdx++}`, cyl(0.007, 0.007, 0.008, 8), mats.brass, [sx, sy, -0.044], [Math.PI * 0.5, 0, 0]);
    }
  }
  addMesh(head, "RearWireL", new THREE.TorusGeometry(0.038, 0.005, 6, 12, Math.PI), mats.wireRed, [0.115, 0.245, -0.036], [0, 0, 0.6]);
  addMesh(head, "RearWireR", new THREE.TorusGeometry(0.038, 0.005, 6, 12, Math.PI), mats.wireBlue, [-0.115, 0.245, -0.036], [0, 0, -0.6]);

  buildMuzzle(head, mats);
  buildEar(head, mats, true, false).position.set(0.135, 0.295, 0);
  buildEar(head, mats, false, true).position.set(-0.135, 0.295, 0);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.31, 0);
  head.add(headTop);
}

function buildCoat(torso: THREE.Object3D, mats: TabbyMaterials): void {
  addMesh(torso, "CoatBody", cyl(0.13, 0.185, 0.36, 16), mats.coatBase, [0, 0.145, 0]);
  addMesh(torso, "CoatPatchMustard", box(0.105, 0.11, 0.025), mats.coatMustard, [0.068, 0.22, 0.125]);
  addMesh(torso, "CoatPatchRose", box(0.11, 0.13, 0.025), mats.patchRose, [-0.068, 0.12, 0.135]);
  addMesh(torso, "CoatPatchSlate", box(0.105, 0.105, 0.025), mats.patchSlate, [0.068, 0.095, 0.14]);
  addMesh(torso, "CoatBackOlive", box(0.13, 0.13, 0.025), mats.patchOlive, [0, 0.15, -0.14]);
  addMesh(torso, "CoatBackRose", box(0.12, 0.11, 0.025), mats.patchRose, [0.055, 0.24, -0.125]);
  addMesh(torso, "CoatLapelL", box(0.055, 0.09, 0.024, 0.005), mats.patchSlate, [0.065, 0.29, 0.115], [0, 0, -0.32]);
  addMesh(torso, "CoatLapelR", box(0.055, 0.09, 0.024, 0.005), mats.patchSlate, [-0.065, 0.29, 0.115], [0, 0, 0.32]);
  addMesh(torso, "CoatBtn1", cyl(0.012, 0.012, 0.01, 10), mats.brass, [-0.015, 0.19, 0.155], [Math.PI * 0.5, 0, 0]);
  addMesh(torso, "CoatBtn2", cyl(0.012, 0.012, 0.01, 10), mats.brass, [-0.015, 0.11, 0.165], [Math.PI * 0.5, 0, 0]);

  const tail = new THREE.Group();
  tail.name = "TailCableBone";
  tail.position.set(0, 0.03, -0.15);
  addMesh(tail, "TailCableCoil", new THREE.TorusGeometry(0.065, 0.014, 8, 18, Math.PI * 1.35), mats.cableGrey, [0, -0.03, -0.03], [0, Math.PI * 0.5, -0.4]);
  torso.add(tail);
}

function buildArm(torso: THREE.Object3D, mats: TabbyMaterials, isLeft: boolean): void {
  const s = isLeft ? 1 : -1;
  const side = isLeft ? "L" : "R";
  const shoulder = new THREE.Group();
  shoulder.name = `Shoulder${side}Bone`;
  shoulder.position.set(s * 0.132, 0.265, 0);
  torso.add(shoulder);

  addMesh(shoulder, `UpperSleeve${side}`, cyl(0.044, 0.05, 0.125), mats.coatBase, [s * 0.02, -0.055, 0], [0, 0, s * 0.28]);
  const forearm = new THREE.Group();
  forearm.name = `Forearm${side}Bone`;
  forearm.position.set(s * 0.042, -0.115, 0);
  shoulder.add(forearm);

  addMesh(forearm, `CuffOuter${side}`, cyl(0.054, 0.064, 0.095), isLeft ? mats.coatBase : mats.patchRose, [0, -0.045, 0]);
  addMesh(forearm, `CuffLining${side}`, cyl(0.046, 0.052, 0.02), mats.silkCrimson, [0, -0.088, 0]);
  const hand = new THREE.Group();
  hand.name = `Hand${side}Bone`;
  hand.position.set(0, -0.115, 0);
  forearm.add(hand);
  buildPaw(hand, mats, `HandPaw${side}`, 0.85);

  const prop = new THREE.Group();
  prop.name = isLeft ? "ToastPropBone" : "SilkScarfBone";
  prop.position.set(isLeft ? 0.01 : -0.01, -0.078, 0.02);
  prop.scale.setScalar(0.01);
  if (isLeft) {
    addMesh(prop, "ToastSlice", box(0.072, 0.082, 0.016, 0.005), mats.toastCrust, [0, 0.03, 0]);
    addMesh(prop, "ToastCrumb", box(0.058, 0.068, 0.018, 0.004), mats.toastCrumb, [0, 0.03, 0]);
  } else {
    addMesh(prop, "SilkScarfTail", box(0.042, 0.22, 0.008, 0.003), mats.silkCrimson, [0, -0.1, 0]);
  }
  forearm.add(prop);
}

function buildLeg(pelvis: THREE.Object3D, mats: TabbyMaterials, isLeft: boolean): void {
  const s = isLeft ? 1 : -1;
  const side = isLeft ? "L" : "R";
  const hip = new THREE.Group();
  hip.name = `Hip${side}Bone`;
  hip.position.set(s * 0.088, 0.015, 0);
  pelvis.add(hip);

  addMesh(hip, `Thigh${side}`, cyl(0.058, 0.054, 0.195), isLeft ? mats.patchRose : mats.legPlum, [0, -0.095, 0]);
  if (isLeft) {
    addMesh(hip, "ThighStrapL", new THREE.TorusGeometry(0.056, 0.008, 6, 14), mats.coatMustard, [0, -0.11, 0], [Math.PI * 0.5, 0, 0]);
    addMesh(hip, "ThighDRingL", new THREE.TorusGeometry(0.014, 0.003, 6, 10), mats.brass, [0, -0.125, 0.055]);
  }
  const shin = new THREE.Group();
  shin.name = `Shin${side}Bone`;
  shin.position.set(0, -0.16, 0);
  hip.add(shin);

  addMesh(shin, `CuffLeg${side}`, cyl(0.056, 0.064, 0.12), isLeft ? mats.legDenim : mats.legPlum, [0, -0.055, 0]);
  if (!isLeft) addMesh(shin, "CoralBandR", cyl(0.062, 0.064, 0.032), mats.legCoral, [0, -0.08, 0]);
  const foot = new THREE.Group();
  foot.name = `Foot${side}Bone`;
  foot.position.set(0, -0.132, 0.012);
  shin.add(foot);
  buildPaw(foot, mats, `FootPaw${side}`, 1.18);
}

export function buildTabbyCoatAndLimbs(mats: TabbyMaterials): THREE.Group {
  const root = new THREE.Group();
  root.name = "RootBone";
  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.34, 0);
  root.add(pelvis);

  const torso = new THREE.Group();
  torso.name = "TorsoBone";
  torso.position.set(0, 0.03, 0);
  pelvis.add(torso);

  buildCoat(torso, mats);
  buildHead(torso, mats);
  buildArm(torso, mats, true);
  buildArm(torso, mats, false);
  buildLeg(pelvis, mats, true);
  buildLeg(pelvis, mats, false);
  return root;
}
