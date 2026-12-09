import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

function buildCableHand(parent: THREE.Group, wireframe: boolean): void {
  const plum = new THREE.MeshStandardMaterial({ color: 0x4d2a3d, roughness: 0.82, wireframe });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e1d20, roughness: 0.74, wireframe });
  for (let i = 0; i < 3; i += 1) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.02 + i * 0.018, 0, -0.01),
      new THREE.Vector3(-0.035 + i * 0.026, -0.045, 0.025),
      new THREE.Vector3(0.01 - i * 0.012, -0.075, 0.01),
      new THREE.Vector3(0.025 - i * 0.015, -0.03, -0.015),
    ], true);
    const loop = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.013, 8, true), i % 2 === 0 ? plum : dark);
    loop.castShadow = true;
    parent.add(loop);
  }
}

function buildGruffArm(cabinet: THREE.Group, side: -1 | 1, wireframe: boolean): void {
  const s = side > 0 ? "L" : "R";
  const denim = createProjectedClothMaterial({
    textureUrl: "/cast/gruff/delit-albedo.png",
    baseHex: 0x354059,
    roughness: 0.92,
    sheen: 0.72,
    sheenHex: 0x8ea0c4,
    sheenRoughness: 0.86,
    wireframe,
  });
  const mint = new THREE.MeshStandardMaterial({ color: 0x74a694, roughness: 0.62, wireframe });

  const shoulder = new THREE.Group();
  shoulder.name = `Shoulder${s}Bone`;
  shoulder.position.set(side * 0.255, 0.41, 0.02);
  cabinet.add(shoulder);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.17, 14), denim);
  upper.name = "GruffSleeve";
  upper.position.set(side * 0.04, -0.075, 0);
  upper.rotation.z = side * 0.38;
  upper.castShadow = true;
  shoulder.add(upper);

  const forearm = new THREE.Group();
  forearm.name = `Forearm${s}Bone`;
  forearm.position.set(side * 0.075, -0.15, 0.01);
  shoulder.add(forearm);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.14, 14), denim);
  lower.name = "GruffSleeve";
  lower.position.set(side * 0.022, -0.065, 0.015);
  lower.rotation.z = side * 0.22;
  lower.castShadow = true;
  forearm.add(lower);

  const mintPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const r = 0.058 + 0.014 * Math.sin(a * 14);
    mintPts.push(new THREE.Vector3(
      side * 0.036 + Math.cos(a) * r,
      -0.13 + Math.sin(a * 14) * 0.01,
      0.022 + Math.sin(a) * r,
    ));
  }
  const cuffMesh = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mintPts, true), 64, 0.011, 8, true),
    mint,
  );
  cuffMesh.castShadow = true;
  forearm.add(cuffMesh);

  const hand = new THREE.Group();
  hand.name = `Hand${s}Bone`;
  hand.position.set(side * 0.042, -0.145, 0.026);
  forearm.add(hand);
  buildCableHand(hand, wireframe);
}

function buildGruffLeg(pelvis: THREE.Group, side: -1 | 1, wireframe: boolean): void {
  const s = side > 0 ? "L" : "R";
  const plum = new THREE.MeshStandardMaterial({ color: 0x4d2a3d, roughness: 0.82, wireframe });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e1d20, roughness: 0.74, wireframe });

  const hip = new THREE.Group();
  hip.name = `Hip${s}Bone`;
  hip.position.set(side * 0.135, -0.02, 0);
  pelvis.add(hip);

  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.076, 0.22, 12), plum);
  thigh.position.set(0, -0.005, 0);
  thigh.castShadow = true;
  hip.add(thigh);

  const shin = new THREE.Group();
  shin.name = `Shin${s}Bone`;
  shin.position.set(0, -0.11, 0);
  hip.add(shin);

  for (let i = 0; i < 3; i += 1) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08 + i * 0.01, -0.085 + i * 0.025, -0.04),
      new THREE.Vector3(0.085 - i * 0.01, -0.085 + i * 0.025, 0.01),
      new THREE.Vector3(0.04, -0.085 + i * 0.025, 0.12 - i * 0.015),
      new THREE.Vector3(-0.06, -0.085 + i * 0.025, 0.08),
    ], true);
    const bootLoop = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.026, 9, true), i % 2 === 0 ? plum : dark);
    bootLoop.castShadow = true;
    bootLoop.receiveShadow = true;
    shin.add(bootLoop);
  }
}

export function buildGruffCoatAndLimbs(
  pelvis: THREE.Group,
  cabinet: THREE.Group,
  wireframe = false,
): void {
  const denim = createProjectedClothMaterial({
    textureUrl: "/cast/gruff/delit-albedo.png",
    baseHex: 0x354059,
    roughness: 0.92,
    sheen: 0.72,
    sheenHex: 0x8ea0c4,
    sheenRoughness: 0.86,
    wireframe,
  });
  denim.side = THREE.DoubleSide;
  const patch = new THREE.MeshStandardMaterial({ color: 0xb6862c, roughness: 0.9, wireframe });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e1d20, roughness: 0.75, wireframe });
  const xlr = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.8, wireframe });

  // Continuous open-front denim coat shell
  const coatShell = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.45, 24, 4, true, 0.45, Math.PI * 2 - 0.9), denim);
  coatShell.name = "GruffCoatShell";
  coatShell.position.set(0, 0.235, 0);
  coatShell.scale.set(1.08, 1, 0.92);
  coatShell.castShadow = true;
  coatShell.receiveShadow = true;
  cabinet.add(coatShell);

  for (const side of [-1, 1] as const) {
    const lapel = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.13, 0.036, 2, 0.012), denim);
    lapel.position.set(side * 0.155, 0.43, 0.145);
    lapel.rotation.set(-0.2, side * 0.3, side * 0.28);
    cabinet.add(lapel);
  }

  const chestPatch = new THREE.Mesh(new RoundedBoxGeometry(0.064, 0.068, 0.012, 1, 0.004), patch);
  chestPatch.position.set(0.185, 0.34, 0.22);
  chestPatch.rotation.y = 0.52;
  cabinet.add(chestPatch);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0.02, -0.1),
    new THREE.Vector3(-0.28, -0.12, -0.05),
    new THREE.Vector3(-0.34, -0.22, 0.08),
    new THREE.Vector3(-0.38, -0.22, 0.22),
  ]);
  pelvis.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.012, 8, false), dark));
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.065, 12), xlr);
  plug.rotation.x = Math.PI / 2;
  plug.position.set(-0.38, -0.22, 0.25);
  pelvis.add(plug);

  buildGruffArm(cabinet, 1, wireframe);
  buildGruffArm(cabinet, -1, wireframe);
  buildGruffLeg(pelvis, 1, wireframe);
  buildGruffLeg(pelvis, -1, wireframe);
}
