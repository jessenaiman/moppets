import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

function buildNeonArm(cabinet: THREE.Group, side: -1 | 1, wireframe: boolean): void {
  const s = side > 0 ? "L" : "R";
  const cloth = createProjectedClothMaterial({ baseHex: 0x5c4333, roughness: 0.9, sheen: 0.62, wireframe });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xe6497a, roughness: 0.88, wireframe });
  const bandMat = new THREE.MeshStandardMaterial({
    color: side > 0 ? 0x38f2ff : 0xff6bb5, emissive: side > 0 ? 0x16808a : 0x8a2458, emissiveIntensity: 0.5, roughness: 0.4, wireframe,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x6b4e3b, roughness: 0.78, wireframe });

  const shoulder = new THREE.Group();
  shoulder.name = `Shoulder${s}Bone`;
  shoulder.position.set(side * 0.155, 0.23, 0);
  cabinet.add(shoulder);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.14, 12), cloth);
  upper.name = "NeonJacketShell";
  upper.position.set(side * 0.024, -0.062, 0);
  upper.rotation.z = side * 0.34;
  upper.castShadow = true;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 16), bandMat);
  band.rotation.set(Math.PI / 2, side * 0.34, 0);
  band.position.set(side * 0.032, -0.088, 0);
  shoulder.add(upper, band);

  const forearm = new THREE.Group();
  forearm.name = `Forearm${s}Bone`;
  forearm.position.set(side * 0.048, -0.125, 0.01);
  shoulder.add(forearm);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.11, 12), cloth);
  lower.name = "NeonJacketShell";
  lower.position.set(side * 0.018, -0.048, 0.008);
  lower.rotation.z = side * 0.25;
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.028, 12), cuffMat);
  cuff.position.set(side * 0.028, -0.095, 0.014);
  cuff.rotation.z = side * 0.25;
  forearm.add(lower, cuff);

  const hand = new THREE.Group();
  hand.name = `Hand${s}Bone`;
  hand.position.set(side * 0.034, -0.115, 0.018);
  forearm.add(hand);

  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.062, 0.034, 2, 0.012), gloveMat);
  palm.position.set(0, -0.028, 0);
  palm.castShadow = true;
  hand.add(palm);
}

function buildNeonBootLeg(pelvis: THREE.Group, wireframe: boolean): void {
  const trouser = createProjectedClothMaterial({ baseHex: 0x5c4333, roughness: 0.9, sheen: 0.6, wireframe });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x523b2c, roughness: 0.78, wireframe });
  const laceMat = new THREE.MeshStandardMaterial({ color: 0x5ae6f2, roughness: 0.5, wireframe });

  const hip = new THREE.Group();
  hip.name = "HipLBone";
  hip.position.set(0.088, -0.01, 0);
  pelvis.add(hip);

  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.2, 12), trouser);
  thigh.name = "NeonJacketShell";
  thigh.position.set(0, -0.025, 0);
  hip.add(thigh);

  const shin = new THREE.Group();
  shin.name = "ShinLBone";
  shin.position.set(0, -0.12, 0);
  hip.add(shin);

  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.08, 12), bootMat);
  ankle.position.set(0, -0.025, 0.01);
  shin.add(ankle);

  const boot = new THREE.Mesh(new RoundedBoxGeometry(0.088, 0.115, 0.13, 3, 0.024), bootMat);
  boot.position.set(0, -0.105, 0.022);
  boot.castShadow = true;
  boot.receiveShadow = true;
  shin.add(boot);

  for (let i = 0; i < 3; i += 1) {
    const lace = new THREE.Mesh(new RoundedBoxGeometry(0.038, 0.007, 0.008, 1, 0.002), laceMat);
    lace.position.set(0, -0.072 - i * 0.016, 0.088);
    shin.add(lace);
  }
}

function buildNeonCasterLeg(pelvis: THREE.Group, wireframe: boolean): void {
  const trouser = createProjectedClothMaterial({ baseHex: 0x5c4333, roughness: 0.9, sheen: 0.6, wireframe });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb88846, roughness: 0.34, metalness: 0.82, wireframe });
  const tire = new THREE.MeshStandardMaterial({ color: 0x3b2c23, roughness: 0.82, wireframe });

  const hip = new THREE.Group();
  hip.name = "HipRBone";
  hip.position.set(-0.088, -0.01, 0);
  pelvis.add(hip);

  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.19, 12), trouser);
  thigh.name = "NeonJacketShell";
  thigh.position.set(0, -0.02, 0);
  hip.add(thigh);

  const shin = new THREE.Group();
  shin.name = "ShinRBone";
  shin.position.set(0, -0.12, 0);
  hip.add(shin);

  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.095, 12), brass);
  strut.position.set(0, -0.045, 0);
  const fork = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.055, 0.042, 2, 0.008), brass);
  fork.position.set(0, -0.098, 0);
  shin.add(strut, fork);

  const wheel = new THREE.Group();
  wheel.name = "CasterWheelBone";
  wheel.position.set(0, -0.118, 0);
  shin.add(wheel);

  const tireMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.032, 18), tire);
  tireMesh.rotation.z = Math.PI / 2;
  tireMesh.castShadow = true;
  wheel.add(tireMesh);
}

export function buildNeonJacketAndLimbs(pelvis: THREE.Group, cabinet: THREE.Group, wireframe = false): void {
  const jacket = createProjectedClothMaterial({
    textureUrl: "/cast/neon/delit-albedo.png",
    baseHex: 0x5c4333,
    roughness: 0.9,
    sheen: 0.65,
    sheenHex: 0xa6836a,
    sheenRoughness: 0.85,
    wireframe,
  });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb88846, roughness: 0.34, metalness: 0.82, wireframe });

  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.28, 0.15, 3, 0.03), jacket);
  torso.name = "NeonJacketShell";
  torso.position.set(0, 0.14, 0);
  torso.castShadow = true;
  cabinet.add(torso);

  for (let i = 0; i < 3; i += 1) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 10), brass);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(-0.025, 0.20 - i * 0.055, 0.078);
    cabinet.add(btn);
  }

  buildNeonArm(cabinet, 1, wireframe);
  buildNeonArm(cabinet, -1, wireframe);
  buildNeonBootLeg(pelvis, wireframe);
  buildNeonCasterLeg(pelvis, wireframe);
}
