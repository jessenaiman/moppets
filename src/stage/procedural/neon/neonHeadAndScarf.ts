import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

export interface NeonHandles {
  cyanMat: THREE.MeshStandardMaterial;
  magentaMat: THREE.MeshStandardMaterial;
  mouthMat: THREE.MeshStandardMaterial;
}

export function buildNeonHeadAndScarf(cabinet: THREE.Group, wireframe = false): NeonHandles {
  const head = new THREE.Group();
  head.name = "HeadBone";
  head.position.set(0, 0.44, 0);
  cabinet.add(head);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.14, 0);
  head.add(headTop);

  const boxMat = new THREE.MeshStandardMaterial({ color: 0x261e1b, roughness: 0.72, metalness: 0.24, wireframe });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x7a5738, roughness: 0.55, metalness: 0.4, wireframe });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb88846, roughness: 0.34, metalness: 0.82, wireframe });
  const darkRecess = new THREE.MeshStandardMaterial({ color: 0x110c0b, roughness: 0.85, wireframe });

  const outer = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.25, 0.2, 3, 0.025), trimMat);
  outer.castShadow = true;
  const facePlate = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.21, 0.19, 2, 0.018), boxMat);
  facePlate.position.z = 0.014;
  head.add(outer, facePlate);

  for (const sx of [-1, 1] as const) {
    for (const sy of [-1, 1] as const) {
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.014, 10), brassMat);
      rivet.rotation.x = Math.PI / 2;
      rivet.position.set(sx * 0.172, sy * 0.088, 0.108);
      head.add(rivet);
    }
  }

  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, 0.12, -0.02),
    new THREE.Vector3(-0.02, 0.23, 0.01),
    new THREE.Vector3(0.04, 0.23, 0.02),
    new THREE.Vector3(0.07, 0.12, 0.01),
  ]);
  head.add(new THREE.Mesh(new THREE.TubeGeometry(browCurve, 16, 0.016, 8, false), brassMat));

  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0x38f2ff, emissive: 0x38f2ff, emissiveIntensity: 1.3, roughness: 0.15, wireframe,
  });
  const magentaMat = new THREE.MeshStandardMaterial({
    color: 0xff4fa3, emissive: 0xff4fa3, emissiveIntensity: 1.3, roughness: 0.15, wireframe,
  });
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0xff6bb5, emissive: 0xff4fa3, emissiveIntensity: 1.15, roughness: 0.18, wireframe,
  });

  for (const [x, mat] of [[-0.095, cyanMat], [0.095, magentaMat]] as const) {
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.02, 20), darkRecess);
    well.rotation.x = Math.PI / 2;
    well.position.set(x, 0.012, 0.104);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.014, 12, 28), mat);
    ring.position.set(x, 0.012, 0.114);
    head.add(well, ring);
  }

  const mouth = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.016, 0.014, 2, 0.006), mouthMat);
  mouth.position.set(0, -0.065, 0.114);
  head.add(mouth);

  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 14), magentaMat);
  dial.rotation.z = Math.PI / 2;
  dial.position.set(-0.215, -0.02, 0);
  head.add(dial);

  const scarfMat = createProjectedClothMaterial({
    baseHex: 0xd93468, roughness: 0.92, sheen: 0.78, sheenHex: 0xff80aa, sheenRoughness: 0.85, wireframe,
  });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.044, 10, 24), scarfMat);
  collar.name = "NeonScarf";
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.285, 0.01);
  cabinet.add(collar);

  const scarfTail = new THREE.Group();
  scarfTail.name = "ScarfTailBone";
  scarfTail.position.set(0.045, 0.27, 0.125);
  cabinet.add(scarfTail);

  const tail = new THREE.Mesh(new RoundedBoxGeometry(0.092, 0.185, 0.026, 2, 0.01), scarfMat);
  tail.name = "NeonScarf";
  tail.position.set(0, -0.085, 0.01);
  tail.castShadow = true;
  scarfTail.add(tail);

  return { cyanMat, magentaMat, mouthMat };
}
