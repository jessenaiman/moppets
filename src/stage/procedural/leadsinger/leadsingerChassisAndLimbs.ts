/**
 * Articulated 102 DU (`1.00 m`) bare-chassis boombox hierarchy for LeadSinger (`img2threejs`).
 * Grounded at `y = 0`, strictly no glitter cape.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { LeadSingerMaterials } from "./leadsingerMaterialsAndVisor.ts";

const box = (w: number, h: number, d: number, r = 0.008) => new RoundedBoxGeometry(w, h, d, 2, r);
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

function buildHead(torso: THREE.Object3D, mats: LeadSingerMaterials): void {
  const head = new THREE.Group();
  head.name = "HeadBone";
  head.position.set(0, 0.34, 0);
  torso.add(head);

  addMesh(head, "NeckStrut", cyl(0.032, 0.036, 0.06), mats.darkMetal, [0, 0.015, 0]);
  addMesh(head, "HeadBox", box(0.255, 0.175, 0.15, 0.012), mats.creamChassis, [0, 0.115, 0]);
  addMesh(head, "VisorFrame", box(0.215, 0.09, 0.014, 0.005), mats.darkMetal, [0, 0.135, 0.073]);
  addMesh(head, "VisorScreen", new THREE.PlaneGeometry(0.195, 0.072), mats.visor, [0, 0.135, 0.081]);
  for (let i = 0; i < 3; i += 1) {
    addMesh(head, `MouthGrille${i}`, box(0.11, 0.007, 0.01, 0.002), mats.darkMetal, [0, 0.062 + i * 0.012, 0.074]);
  }
  addMesh(head, "HeadBand", new THREE.TorusGeometry(0.155, 0.01, 8, 24, Math.PI), mats.chrome, [0, 0.13, 0]);
  for (const s of [-1, 1] as const) {
    addMesh(head, `EarPad${s}`, cyl(0.048, 0.048, 0.022, 16), mats.leatherPad, [s * 0.136, 0.12, 0], [0, 0, Math.PI * 0.5]);
    addMesh(head, `EarCup${s}`, cyl(0.044, 0.036, 0.034, 16), mats.chrome, [s * 0.156, 0.12, 0], [0, 0, Math.PI * 0.5]);
  }
  addMesh(head, "TopKnob", cyl(0.014, 0.014, 0.02, 10), mats.chrome, [-0.045, 0.21, 0.01]);
  addMesh(head, "TopAntenna", cyl(0.004, 0.005, 0.05, 8), mats.chrome, [0.065, 0.225, -0.02]);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.28, 0);
  head.add(headTop);
}

function buildTorso(torso: THREE.Object3D, mats: LeadSingerMaterials): void {
  addMesh(torso, "TorsoChassis", box(0.245, 0.305, 0.16, 0.014), mats.creamChassis, [0, 0.16, 0]);
  addMesh(torso, "CassetteBay", box(0.165, 0.105, 0.02, 0.004), mats.darkMetal, [0, 0.205, 0.073]);
  addMesh(torso, "CassetteTape", box(0.13, 0.075, 0.012, 0.003), mats.cassetteRed, [0, 0.205, 0.078]);
  addMesh(torso, "CassetteReelL", cyl(0.016, 0.016, 0.014, 12), mats.chrome, [-0.032, 0.21, 0.08], [Math.PI * 0.5, 0, 0]);
  addMesh(torso, "CassetteReelR", cyl(0.016, 0.016, 0.014, 12), mats.chrome, [0.032, 0.21, 0.08], [Math.PI * 0.5, 0, 0]);

  const door = new THREE.Group();
  door.name = "CassetteDoorBone";
  door.position.set(0, 0.152, 0.084);
  addMesh(door, "CassetteGlass", box(0.162, 0.102, 0.008, 0.003), mats.clearDoor, [0, 0.052, 0]);
  torso.add(door);

  for (let i = 0; i < 6; i += 1) {
    addMesh(torso, `TransportKey${i}`, box(0.022, 0.022, 0.018, 0.002), mats.creamChassis, [-0.068 + i * 0.027, 0.122, 0.084]);
  }
  addMesh(torso, "KnobVol", cyl(0.018, 0.018, 0.018, 12), mats.chrome, [0.018, 0.068, 0.086], [Math.PI * 0.5, 0, 0]);
  addMesh(torso, "KnobTone", cyl(0.018, 0.018, 0.018, 12), mats.chrome, [0.068, 0.068, 0.086], [Math.PI * 0.5, 0, 0]);
  addMesh(torso, "Jack14", cyl(0.01, 0.01, 0.01, 10), mats.darkMetal, [-0.058, 0.068, 0.082], [Math.PI * 0.5, 0, 0]);
  addMesh(torso, "RearBackplate404", box(0.16, 0.16, 0.014, 0.006), mats.backplate, [0, 0.165, -0.082]);
}

function buildGripperHand(parent: THREE.Object3D, mats: LeadSingerMaterials, side: "L" | "R", s: number): void {
  const hand = new THREE.Group();
  hand.name = `Hand${side}Bone`;
  hand.position.set(0, -0.135, 0);
  parent.add(hand);

  addMesh(hand, `Palm${side}`, box(0.044, 0.048, 0.022, 0.004), mats.chrome, [0, -0.02, 0]);
  addMesh(hand, `Thumb${side}`, box(0.012, 0.036, 0.012, 0.003), mats.darkMetal, [-s * 0.026, -0.018, 0.012], [0, 0, -s * 0.55]);
  for (let f = 0; f < 4; f += 1) {
    addMesh(hand, `Finger${side}${f}`, box(0.009, 0.044, 0.01, 0.002), mats.chrome, [-0.016 + f * 0.011, -0.056, 0.006], [0.28, 0, 0]);
  }
}

function buildArm(torso: THREE.Object3D, mats: LeadSingerMaterials, isLeft: boolean): void {
  const s = isLeft ? 1 : -1;
  const side = isLeft ? "L" : "R";
  const shoulder = new THREE.Group();
  shoulder.name = `Shoulder${side}Bone`;
  shoulder.position.set(s * 0.17, 0.255, 0);
  torso.add(shoulder);

  addMesh(shoulder, `ShoulderSpeaker${side}`, cyl(0.052, 0.052, 0.052, 16), mats.creamChassis, [0, 0, 0], [Math.PI * 0.5, 0, 0]);
  addMesh(shoulder, `ShoulderCone${side}`, cyl(0.038, 0.02, 0.012, 14), mats.speakerCone, [0, 0, 0.024], [Math.PI * 0.5, 0, 0]);
  addMesh(shoulder, `UpperArm${side}`, box(0.042, 0.135, 0.042, 0.005), mats.creamChassis, [0, -0.07, 0]);
  addMesh(shoulder, `ArmWire${side}`, new THREE.TorusGeometry(0.034, 0.004, 6, 12, Math.PI), mats.wireRed, [-s * 0.012, -0.105, -0.01]);

  const forearm = new THREE.Group();
  forearm.name = `Forearm${side}Bone`;
  forearm.position.set(0, -0.14, 0);
  shoulder.add(forearm);

  addMesh(forearm, `ElbowPin${side}`, cyl(0.018, 0.018, 0.052, 10), mats.darkMetal, [0, 0, 0], [0, 0, Math.PI * 0.5]);
  addMesh(forearm, `ForearmStrut${side}`, box(0.038, 0.13, 0.038, 0.005), mats.creamChassis, [0, -0.068, 0]);
  buildGripperHand(forearm, mats, side, s);
}

function buildLeg(pelvis: THREE.Object3D, mats: LeadSingerMaterials, isLeft: boolean): void {
  const s = isLeft ? 1 : -1;
  const side = isLeft ? "L" : "R";
  const hip = new THREE.Group();
  hip.name = `Hip${side}Bone`;
  hip.position.set(s * 0.088, -0.02, 0);
  pelvis.add(hip);

  addMesh(hip, `ThighStrut${side}`, box(0.046, 0.15, 0.046, 0.005), mats.darkMetal, [0, -0.075, 0]);
  addMesh(hip, `LegWire${side}`, new THREE.TorusGeometry(0.036, 0.004, 6, 12, Math.PI), mats.wireYellow, [s * 0.022, -0.08, 0], [0, Math.PI * 0.5, 0]);

  const shin = new THREE.Group();
  shin.name = `Shin${side}Bone`;
  shin.position.set(0, -0.16, 0);
  hip.add(shin);

  addMesh(shin, `ShinSpeakerCab${side}`, box(0.105, 0.175, 0.115, 0.008), mats.creamChassis, [0, -0.085, 0]);
  addMesh(shin, `ShinCone${side}`, cyl(0.034, 0.018, 0.012, 14), mats.speakerCone, [0, -0.05, 0.056], [Math.PI * 0.5, 0, 0]);
  addMesh(shin, `ShinGrille${side}`, box(0.075, 0.055, 0.008, 0.002), mats.darkMetal, [0, -0.125, 0.056]);
  addMesh(shin, `AnkleShock${side}`, cyl(0.02, 0.02, 0.045, 10), mats.chrome, [0, -0.185, 0]);

  const foot = new THREE.Group();
  foot.name = `Foot${side}Bone`;
  foot.position.set(0, -0.205, 0.015);
  shin.add(foot);
  addMesh(foot, `BootBase${side}`, box(0.11, 0.07, 0.175, 0.01), mats.creamChassis, [0, 0, 0.02]);
  addMesh(foot, `BootSole${side}`, box(0.114, 0.018, 0.18, 0.004), mats.darkMetal, [0, -0.026, 0.02]);
  for (let p = -1; p <= 1; p += 1) {
    addMesh(foot, `PlugProng${side}${p + 1}`, box(0.012, 0.012, 0.024, 0.002), mats.brass, [p * 0.026, -0.01, 0.115]);
  }
}

export function buildLeadSingerChassisAndLimbs(mats: LeadSingerMaterials): THREE.Group {
  const root = new THREE.Group();
  root.name = "RootBone";
  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.42, 0);
  root.add(pelvis);

  addMesh(pelvis, "PelvisBlock", box(0.16, 0.065, 0.11, 0.008), mats.creamChassis, [0, 0, 0]);
  const torso = new THREE.Group();
  torso.name = "TorsoBone";
  torso.position.set(0, 0.04, 0);
  pelvis.add(torso);

  buildTorso(torso, mats);
  buildHead(torso, mats);
  buildArm(torso, mats, true);
  buildArm(torso, mats, false);
  buildLeg(pelvis, mats, true);
  buildLeg(pelvis, mats, false);
  return root;
}
