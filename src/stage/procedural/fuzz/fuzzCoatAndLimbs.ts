/**
 * Tattered plum wool stage coat, copper 2-jaw alligator-clamp hands,
 * 3-prong AC-plug boots, and detachable strictly 0-string painted yellow
 * steel yardstick guitar for Fuzz (94 DU / 1.00 m normalized).
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

export const FUZZ_PROJECTED_MESHES: ReadonlySet<string> = new Set([
  "FuzzCoatPanelL", "FuzzCoatPanelR", "FuzzCoatLapelL", "FuzzCoatLapelR",
  "FuzzCoatBack", "FuzzCoatPatch1", "FuzzCoatPatch2",
  "FuzzSleeveUpperL", "FuzzSleeveLowerL", "FuzzSleeveUpperR", "FuzzSleeveLowerR",
]);

function makeRulerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#d4a024";
  ctx.fillRect(0, 0, 128, 512);
  ctx.strokeStyle = "#3a2910";
  ctx.fillStyle = "#3a2910";
  ctx.font = "bold 20px monospace";
  for (let i = 0; i <= 40; i += 1) {
    const y = 24 + i * 11.5;
    const major = i % 4 === 0;
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(major ? 28 : 16, y);
    ctx.stroke();
    if (major && i > 0) ctx.fillText(String(i / 4), 32, y + 7);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAlligatorClampHand(copperMat: THREE.Material, rubberMat: THREE.Material): THREE.Group {
  const hand = new THREE.Group();
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 0.036, 12), rubberMat);
  cuff.position.y = -0.018;
  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.028), copperMat);
  hinge.position.y = -0.044;
  const jawF = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.056, 0.008), copperMat);
  jawF.position.set(0, -0.078, 0.011);
  jawF.rotation.x = 0.16;
  const jawB = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.056, 0.008), copperMat);
  jawB.position.set(0, -0.078, -0.011);
  jawB.rotation.x = -0.16;
  hand.add(cuff, hinge, jawF, jawB);
  return hand;
}

function buildAcPlugBoot(bakeliteMat: THREE.Material, brassMat: THREE.Material): THREE.Group {
  const boot = new THREE.Group();
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.034, 0.038, 14), bakeliteMat);
  collar.position.y = -0.016;
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.074, 0.044, 0.106, 3, 0.012), bakeliteMat);
  body.position.set(0, -0.046, 0.018);
  const sole = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.014, 0.114, 2, 0.004), bakeliteMat);
  sole.position.set(0, -0.063, 0.018);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.034, 10), brassMat);
  pin.rotation.x = Math.PI * 0.5;
  pin.position.set(0, -0.053, 0.084);
  boot.add(collar, body, sole, pin);
  for (const sx of [-0.017, 0.017]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.016, 0.028), brassMat);
    blade.position.set(sx, -0.038, 0.082);
    boot.add(blade);
  }
  return boot;
}

function buildStringlessYardstickGuitar(wireframe: boolean): THREE.Group {
  const guitar = new THREE.Group();
  guitar.name = "YardstickGuitarBone";
  const yellowMat = new THREE.MeshStandardMaterial({ map: makeRulerTexture(), roughness: 0.55, metalness: 0.35, wireframe });
  const neckMat = new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: 0.7, wireframe });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85, wireframe });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.25, 0.024), yellowMat);
  body.position.y = 0.02;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.022, 0.014), steelMat);
  bridge.position.set(0.01, -0.068, 0.016);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.27, 0.018), neckMat);
  neck.position.set(-0.024, 0.275, 0.002);
  const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.088, 0.018), yellowMat);
  headstock.position.set(-0.028, 0.445, 0.002);
  headstock.rotation.z = 0.08;
  guitar.add(body, bridge, neck, headstock);

  for (const py of [-0.02, 0.055]) {
    const pickup = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.026, 0.012), steelMat);
    pickup.position.set(0.01, py, 0.016);
    guitar.add(pickup);
  }
  for (let t = 0; t < 4; t += 1) {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.018, 8), steelMat);
    peg.rotation.z = Math.PI * 0.5;
    peg.position.set(-0.058, 0.415 + t * 0.018, 0.002);
    guitar.add(peg);
  }
  return guitar;
}

export function buildFuzzCoatAndLimbs(pelvisBone: THREE.Group, torsoBone: THREE.Group, wireframe: boolean): void {
  const plumMat = createProjectedClothMaterial({
    textureUrl: "/cast/fuzz/delit-albedo.png", baseHex: 0x4b2b44,
    roughness: 0.92, sheen: 0.75, sheenHex: 0x9e6e8b, sheenRoughness: 0.85, wireframe,
  });
  const patchMat = createProjectedClothMaterial({
    textureUrl: "/cast/fuzz/delit-albedo.png", baseHex: 0x615058,
    roughness: 0.95, sheen: 0.65, sheenHex: 0x8a7880, sheenRoughness: 0.88, wireframe,
  });
  const rustSteelMat = new THREE.MeshStandardMaterial({ color: 0x6a5042, roughness: 0.68, metalness: 0.68, wireframe });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xb97648, roughness: 0.36, metalness: 0.86, wireframe });
  const bakeliteMat = new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.72, metalness: 0.18, wireframe });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29346, roughness: 0.32, metalness: 0.88, wireframe });

  for (const [side, sx] of [["L", -1], ["R", 1]] as const) {
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.31, 0.145, 3, 0.014), plumMat);
    panel.name = `FuzzCoatPanel${side}`;
    panel.position.set(sx * 0.072, 0.125, -0.004);
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.025), plumMat);
    lapel.name = `FuzzCoatLapel${side}`;
    lapel.position.set(sx * 0.068, 0.235, 0.072);
    lapel.rotation.z = sx * -0.22;
    torsoBone.add(panel, lapel);
  }
  const coatBack = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.32, 0.065, 3, 0.014), plumMat);
  coatBack.name = "FuzzCoatBack";
  coatBack.position.set(0, 0.125, -0.046);
  const patch1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.008), patchMat);
  patch1.name = "FuzzCoatPatch1";
  patch1.position.set(-0.088, 0.12, 0.068);
  patch1.rotation.z = 0.12;
  const patch2 = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.052, 0.008), patchMat);
  patch2.name = "FuzzCoatPatch2";
  patch2.position.set(0.092, 0.06, 0.068);
  patch2.rotation.z = -0.15;
  torsoBone.add(coatBack, patch1, patch2);

  for (const [side, sx] of [["L", -1], ["R", 1]] as const) {
    const shoulder = new THREE.Group();
    shoulder.name = `Shoulder${side}Bone`;
    shoulder.position.set(sx * 0.142, 0.235, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.145, 12), plumMat);
    upper.name = `FuzzSleeveUpper${side}`;
    upper.position.y = -0.072;
    const forearm = new THREE.Group();
    forearm.name = `Forearm${side}Bone`;
    forearm.position.y = -0.145;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.027, 0.125, 12), plumMat);
    lower.name = `FuzzSleeveLower${side}`;
    lower.position.y = -0.062;
    const hand = buildAlligatorClampHand(copperMat, bakeliteMat);
    hand.name = `Hand${side}Bone`;
    hand.position.y = -0.125;
    forearm.add(lower, hand);
    shoulder.add(upper, forearm);
    torsoBone.add(shoulder);

    const hip = new THREE.Group();
    hip.name = `Hip${side}Bone`;
    hip.position.set(sx * 0.068, -0.02, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.025, 0.125, 12), rustSteelMat);
    thigh.position.y = -0.062;
    const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.034, 12), brassMat);
    knee.rotation.z = Math.PI * 0.5;
    knee.position.y = -0.125;
    const shin = new THREE.Group();
    shin.name = `Shin${side}Bone`;
    shin.position.y = -0.125;
    const shinPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.021, 0.125, 12), rustSteelMat);
    shinPipe.position.y = -0.062;
    const tapeWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.042, 12), bakeliteMat);
    tapeWrap.position.y = -0.075;
    const boot = buildAcPlugBoot(bakeliteMat, brassMat);
    boot.name = `Boot${side}Bone`;
    boot.position.y = -0.125;
    shin.add(shinPipe, tapeWrap, boot);
    hip.add(thigh, knee, shin);
    pelvisBone.add(hip);
  }

  const guitar = buildStringlessYardstickGuitar(wireframe);
  guitar.position.set(-0.04, 0.06, 0.145);
  guitar.rotation.set(0.1, 0.08, -1.18);
  torsoBone.add(guitar);
}
