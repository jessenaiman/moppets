/**
 * Articulated 112 DU (`1.00 m`) hierarchy for Tally (`img2threejs`), grounded at `y = 0`:
 * 1998 camera/ticker head, brass telephoto lens + viewfinder, glowing red ON-AIR dome,
 * curling `HOOT. · TAKE 404` ticker strip, bent antenna + snapped stub + C-47 clothespin,
 * notched plum velvet cloak (`D_Charlie` sheen), and splayed 3-toed talon tripod legs.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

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

function makeTickerTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ece9df";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#222524";
  ctx.font = "bold 22px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HOOT. · TAKE 404", 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTallyHeadAndCloak(wireframe = false): THREE.Group {
  const mat = (color: string, roughness: number, metalness: number, map: THREE.Texture | null = null) =>
    new THREE.MeshStandardMaterial({ color, map, roughness, metalness, wireframe });

  const chassis = mat("#cfc8b6", 0.56, 0.16);
  const darkMetal = mat("#282a2e", 0.44, 0.72);
  const chrome = mat("#b4babd", 0.24, 0.86);
  const brass = mat("#b89548", 0.34, 0.82);
  const wood = mat("#a6865c", 0.82, 0.02);
  const paper = mat("#ece9df", 0.88, 0.0, makeTickerTexture());
  const onAirMat = new THREE.MeshStandardMaterial({
    color: "#ff2e3b", emissive: new THREE.Color("#ff2e3b"), emissiveIntensity: 1.5,
    roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.9, wireframe,
  });
  const cloakMat = createProjectedClothMaterial({
    baseHex: 0x42363e, textureUrl: "/cast/tally/delit-albedo.png",
    roughness: 0.9, sheen: 0.78, sheenHex: 0x9b8292, wireframe,
  });

  const root = new THREE.Group();
  root.name = "RootBone";
  const pelvis = new THREE.Group();
  pelvis.name = "PelvisBone";
  pelvis.position.set(0, 0.34, 0);
  root.add(pelvis);

  addMesh(pelvis, "PelvisChassis", box(0.24, 0.08, 0.14, 0.01), chrome, [0, 0, 0]);
  addMesh(pelvis, "PelvisLoopL", new THREE.TorusGeometry(0.032, 0.008, 6, 12, Math.PI), darkMetal, [0.035, -0.04, 0], [0, 0, Math.PI]);
  addMesh(pelvis, "PelvisLoopR", new THREE.TorusGeometry(0.032, 0.008, 6, 12, Math.PI), darkMetal, [-0.035, -0.04, 0], [0, 0, Math.PI]);

  const torso = new THREE.Group();
  torso.name = "TorsoBone";
  torso.position.set(0, 0.04, 0);
  pelvis.add(torso);

  addMesh(torso, "CloakCore", cyl(0.14, 0.22, 0.32, 16), cloakMat, [0, 0.16, 0]);
  addMesh(torso, "CloakCollar", new THREE.TorusGeometry(0.13, 0.036, 10, 20), cloakMat, [0, 0.3, 0.01], [Math.PI * 0.5, 0, 0]);
  for (let i = -3; i <= 3; i += 1) {
    addMesh(torso, `CloakNotch${i + 3}`, new THREE.ConeGeometry(0.034, 0.075, 4), cloakMat, [i * 0.056, 0.01, 0.16 - Math.abs(i) * 0.025], [Math.PI, 0, 0]);
  }

  const head = new THREE.Group();
  head.name = "HeadBone";
  head.position.set(0, 0.35, 0);
  torso.add(head);

  addMesh(head, "NeckColumn", cyl(0.042, 0.048, 0.06, 12), darkMetal, [0, 0.01, 0]);
  addMesh(head, "CameraHeadBox", box(0.32, 0.22, 0.19, 0.024), chassis, [0, 0.14, 0]);
  addMesh(head, "TelephotoBarrel", cyl(0.068, 0.068, 0.042, 18), darkMetal, [0.075, 0.155, 0.095], [Math.PI * 0.5, 0, 0]);
  addMesh(head, "TelephotoBrassRim", new THREE.TorusGeometry(0.066, 0.008, 8, 20), brass, [0.075, 0.155, 0.114]);
  addMesh(head, "TelephotoGlass", cyl(0.05, 0.05, 0.012, 16), mat("#13181e", 0.1, 0.8), [0.075, 0.155, 0.114], [Math.PI * 0.5, 0, 0]);
  addMesh(head, "ViewfinderBox", box(0.105, 0.095, 0.035, 0.01), darkMetal, [-0.082, 0.155, 0.095]);
  addMesh(head, "ViewfinderGlass", cyl(0.036, 0.036, 0.012, 14), mat("#13181e", 0.12, 0.8), [-0.082, 0.155, 0.11], [Math.PI * 0.5, 0, 0]);
  addMesh(head, "SpeakerMouth", cyl(0.038, 0.038, 0.016, 14), darkMetal, [0, 0.068, 0.092], [Math.PI * 0.5, 0, 0]);

  addMesh(head, "OnAirDomeMesh", new THREE.CapsuleGeometry(0.034, 0.028, 8, 14), onAirMat, [0, 0.275, 0]);
  addMesh(head, "AntennaTall", cyl(0.004, 0.009, 0.24, 8), chrome, [-0.21, 0.31, -0.01], [0, 0, 0.68]);
  addMesh(head, "AntennaStub", cyl(0.006, 0.009, 0.08, 8), chrome, [0.085, 0.275, -0.01], [0, 0, -0.35]);
  addMesh(head, "ClothespinA", box(0.018, 0.095, 0.018, 0.003), wood, [0.145, 0.285, 0.01], [0, 0, -0.55]);
  addMesh(head, "ClothespinB", box(0.016, 0.085, 0.016, 0.003), wood, [0.16, 0.275, 0.01], [0, 0, -0.72]);

  const ticker = new THREE.Group();
  ticker.name = "TickerStripBone";
  ticker.position.set(0.16, 0.095, 0.03);
  addMesh(ticker, "TickerPaper", box(0.19, 0.044, 0.004, 0.001), paper, [0.095, 0.015, 0], [0, 0, 0.12]);
  head.add(ticker);

  const headTop = new THREE.Group();
  headTop.name = "HeadTopBone";
  headTop.position.set(0, 0.31, 0);
  head.add(headTop);

  for (const isLeft of [true, false]) {
    const s = isLeft ? 1 : -1;
    const side = isLeft ? "L" : "R";
    const sh = new THREE.Group();
    sh.name = `Shoulder${side}Bone`;
    sh.position.set(s * 0.16, 0.26, 0);
    torso.add(sh);
    addMesh(sh, `CloakWingUpper${side}`, new THREE.ConeGeometry(0.072, 0.18, 8), cloakMat, [s * 0.04, -0.08, 0], [0, 0, s * 0.32]);
    const fa = new THREE.Group();
    fa.name = `Forearm${side}Bone`;
    fa.position.set(s * 0.06, -0.14, 0);
    sh.add(fa);
    addMesh(fa, `CloakWingTip${side}`, new THREE.ConeGeometry(0.056, 0.14, 8), cloakMat, [s * 0.01, -0.06, 0], [Math.PI, 0, 0]);

    const hip = new THREE.Group();
    hip.name = `Hip${side}Bone`;
    hip.position.set(s * 0.075, -0.02, 0);
    pelvis.add(hip);
    addMesh(hip, `ThighStrut${side}`, cyl(0.018, 0.015, 0.16, 10), chrome, [0, -0.08, 0], [0, 0, s * 0.1]);
    const shin = new THREE.Group();
    shin.name = `Shin${side}Bone`;
    shin.position.set(s * 0.015, -0.16, 0);
    hip.add(shin);
    addMesh(shin, `ShinStrut${side}`, cyl(0.014, 0.012, 0.13, 10), chrome, [0, -0.065, 0]);
    const foot = new THREE.Group();
    foot.name = `Foot${side}Bone`;
    foot.position.set(0, -0.135, 0);
    shin.add(foot);
    addMesh(foot, `TalonHub${side}`, new THREE.SphereGeometry(0.024, 10, 8), darkMetal, [0, 0.008, 0]);
    for (let t = -1; t <= 1; t += 1) {
      addMesh(foot, `TalonToe${side}${t + 1}`, cyl(0.01, 0.014, 0.065, 8), darkMetal, [t * 0.028, -0.008, 0.036], [Math.PI * 0.45, t * 0.35, 0]);
    }
  }
  return root;
}
