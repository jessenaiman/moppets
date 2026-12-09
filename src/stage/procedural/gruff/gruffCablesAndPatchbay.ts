import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface GruffPatchHandles {
  ledMats: THREE.MeshStandardMaterial[];
}

function addDrapedCableBundle(
  parent: THREE.Object3D,
  yBase: number,
  rx: number,
  rz: number,
  tube: number,
  turns: number,
  droop: number,
  mat: THREE.Material,
): void {
  const pts: THREE.Vector3[] = [];
  const steps = Math.round(turns * 18);
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const a = u * turns * Math.PI * 2;
    const wobble = 1 + 0.055 * Math.sin(a * 3.1 + yBase * 9);
    const y = yBase + u * 0.14 + droop * Math.sin(a * 2.0) * Math.cos(a);
    pts.push(new THREE.Vector3(Math.cos(a) * rx * wobble, y, Math.sin(a) * rz * wobble));
  }
  const curve = new THREE.CatmullRomCurve3(pts, false);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, steps * 2, tube, 10, false), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function addConnector(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotZ: number,
  bodyColor: number,
  tipColor: number,
  radius: number,
  len: number,
  wireframe: boolean,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rotX, 0, rotZ);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.88, len, 12),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45, metalness: 0.35, wireframe }),
  );
  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.35, radius * 0.4, len * 0.42, 10),
    new THREE.MeshStandardMaterial({ color: tipColor, roughness: 0.25, metalness: 0.85, wireframe }),
  );
  tip.position.y = len * 0.68;
  g.add(body, tip);
  parent.add(g);
}

export function buildGruffCablesAndPatchbay(cabinet: THREE.Group, wireframe = false): GruffPatchHandles {
  const plum = new THREE.MeshStandardMaterial({ color: 0x4d2a3d, roughness: 0.82, metalness: 0.05, wireframe });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e1d20, roughness: 0.7, metalness: 0.08, wireframe });
  const creamCoil = new THREE.MeshStandardMaterial({ color: 0xbdb4a2, roughness: 0.66, wireframe });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.1, metalness: 0.2, wireframe });

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), dark);
  core.scale.set(1.06, 1.48, 0.85);
  core.position.set(0, 0.32, -0.01);
  cabinet.add(core);

  addDrapedCableBundle(cabinet, 0.0, 0.235, 0.19, 0.026, 2.2, 0.015, plum);
  addDrapedCableBundle(cabinet, 0.11, 0.24, 0.195, 0.024, 2.4, -0.012, dark);
  addDrapedCableBundle(cabinet, 0.23, 0.225, 0.185, 0.025, 2.5, 0.014, plum);
  addDrapedCableBundle(cabinet, 0.36, 0.21, 0.18, 0.024, 2.4, -0.012, dark);
  addDrapedCableBundle(cabinet, 0.48, 0.19, 0.165, 0.024, 2.3, 0.014, plum);
  addDrapedCableBundle(cabinet, 0.56, 0.145, 0.13, 0.022, 2.0, -0.01, dark);

  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.065, 0.665, 0.02),
    new THREE.Vector3(-0.02, 0.705, 0.045),
    new THREE.Vector3(0.03, 0.70, 0.045),
    new THREE.Vector3(0.07, 0.66, 0.02),
  ]);
  cabinet.add(new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 20, 0.019, 10, false), creamCoil));

  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), eyeMat);
    eye.position.set(side * 0.046, 0.535, 0.168);
    cabinet.add(eye);
  }

  const bayMat = new THREE.MeshStandardMaterial({ color: 0x252427, roughness: 0.65, metalness: 0.25, wireframe });
  const bay = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.24, 0.035, 2, 0.01), bayMat);
  bay.position.set(0, 0.27, 0.185);
  cabinet.add(bay);

  const rainbowColors = [0xd6392c, 0xe89b25, 0x3ba655, 0x2f74c8, 0x8b46b5];
  for (let i = 0; i < rainbowColors.length; i += 1) {
    const ribbon = new THREE.Mesh(
      new RoundedBoxGeometry(0.011, 0.14, 0.008, 1, 0.002),
      new THREE.MeshStandardMaterial({ color: rainbowColors[i], roughness: 0.6, wireframe }),
    );
    ribbon.position.set(-0.055 + i * 0.012, 0.38, 0.202);
    ribbon.rotation.z = -0.58;
    cabinet.add(ribbon);
  }

  addConnector(cabinet, -0.05, 0.33, 0.21, 0.9, 0.4, 0xd9a81e, 0xd4d8dc, 0.014, 0.052, wireframe);
  addConnector(cabinet, 0.01, 0.25, 0.212, 1.0, -0.3, 0xc93026, 0xd4d8dc, 0.014, 0.052, wireframe);
  addConnector(cabinet, 0.055, 0.21, 0.208, 1.15, 0.25, 0x9aa0a6, 0x232325, 0.018, 0.064, wireframe);
  addConnector(cabinet, 0.02, 0.40, 0.205, 0.85, -0.45, 0x5c4234, 0xcab98b, 0.02, 0.044, wireframe);

  const ledMats: THREE.MeshStandardMaterial[] = [];
  const ledColors = [0x3ef066, 0xffb829, 0x3ef066, 0xff4632];
  for (let i = 0; i < ledColors.length; i += 1) {
    const m = new THREE.MeshStandardMaterial({
      color: ledColors[i],
      emissive: ledColors[i],
      emissiveIntensity: 0.7,
      roughness: 0.2,
      wireframe,
    });
    ledMats.push(m);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 8), m);
    led.position.set(-0.045 + i * 0.03, 0.175, 0.206);
    cabinet.add(led);
  }

  return { ledMats };
}
