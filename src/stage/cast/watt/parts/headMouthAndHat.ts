import * as THREE from "three";
import type { WattMaterials } from "../wattMaterials.ts";

export type WattViseme = "REST" | "M_BP" | "AH" | "EE" | "OO" | "FV_TH";

export interface WattHeadRig {
  headGroup: THREE.Group;
  hatGroup: THREE.Group;
  mouthGroup: THREE.Group;
  louverSlats: THREE.Mesh[];
  tubeGlowMat: THREE.MeshStandardMaterial;
  tubePointLight: THREE.PointLight;
  setViseme: (viseme: WattViseme, intensity?: number) => void;
}

/**
 * Watt head assembly: phenolic Bakelite cranium, rotary lens nose, brass-bezel glass dome eyes,
 * 4-louver brass cassette mouth with 2200K tube glow, and 6-panel olive canvas cap with lightning badge.
 */
export function buildWattHeadMouthAndHat(mats: WattMaterials): WattHeadRig {
  const headGroup = new THREE.Group();
  headGroup.name = "HeadGroup";

  const craniumGeo = new THREE.SphereGeometry(0.185, 56, 44);
  const pos = craniumGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    y *= 1.26;
    const yNorm = (y + 0.233) / 0.466;
    const widthTaper = 1.0 - 0.14 * Math.max(0, yNorm - 0.42);
    x *= widthTaper * 0.9;

    if (z > 0) {
      const snoutEnv = Math.pow(Math.max(0, 1 - Math.abs(y + 0.025) / 0.175), 1.35);
      z += 0.105 * snoutEnv * (z / 0.185);
    }
    if (y < -0.15) {
      y = -0.15 + (y + 0.15) * 0.45;
    }
    pos.setXYZ(i, x, y, z);
  }
  craniumGeo.computeVertexNormals();

  const cranium = new THREE.Mesh(craniumGeo, mats.bakelite);
  cranium.name = "BakeliteCranium";
  cranium.position.set(0, 0.19, 0.01);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  const upperSeam = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.125, 0.278),
    new THREE.Vector3(0, 0.195, 0.292),
    new THREE.Vector3(0, 0.295, 0.215),
    new THREE.Vector3(0, 0.375, 0.085),
  ]);
  const seamMesh = new THREE.Mesh(
    new THREE.TubeGeometry(upperSeam, 24, 0.0018, 6, false),
    mats.bakeliteDark,
  );
  seamMesh.name = "CraniumMoldSeam";
  headGroup.add(seamMesh);

  const noseGroup = new THREE.Group();
  noseGroup.name = "RotaryLensNose";
  noseGroup.position.set(0, 0.205, 0.294);
  noseGroup.rotation.x = Math.PI / 2;

  const noseBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.024, 28), mats.lensBarrel);
  const noseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.024, 28), mats.lensBarrel);
  noseRing.position.y = 0.018;
  const noseOptic = new THREE.Mesh(new THREE.SphereGeometry(0.015, 20, 14), mats.glassEye);
  noseOptic.scale.set(1, 0.45, 1);
  noseOptic.position.y = 0.025;
  noseGroup.add(noseBase, noseRing, noseOptic);
  headGroup.add(noseGroup);

  for (const side of [-1, 1] as const) {
    const eyeGroup = new THREE.Group();
    eyeGroup.name = side < 0 ? "EyeRight" : "EyeLeft";
    eyeGroup.position.set(side * 0.155, 0.265, 0.105);
    eyeGroup.rotation.set(0, side * 1.08, 0);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.007, 14, 32), mats.agedBrass);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.034, 28, 20), mats.glassEye);
    dome.scale.set(1, 1, 0.65);
    dome.position.z = 0.004;
    eyeGroup.add(bezel, dome);
    headGroup.add(eyeGroup);
  }

  for (const side of [-1, 1] as const) {
    const earGroup = new THREE.Group();
    earGroup.name = side < 0 ? "EarRight" : "EarLeft";
    earGroup.position.set(side * 0.108, 0.395, -0.015);
    earGroup.rotation.set(-0.1, side * 0.22, side * -0.18);

    const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.056, 10, 18), mats.bakeliteDark);
    earOuter.scale.set(0.82, 1.0, 0.52);
    earOuter.castShadow = true;
    earGroup.add(earOuter);
    headGroup.add(earGroup);
  }

  const mouthGroup = new THREE.Group();
  mouthGroup.name = "ToothlessLouverMouth";
  mouthGroup.position.set(0, 0.088, 0.222);
  mouthGroup.rotation.x = 0.05;

  const bw = 0.068;
  const bh = 0.038;
  const bt = 0.01;
  const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(bw * 2 + bt, bt, 0.028), mats.agedBrass);
  bezelTop.position.set(0, bh, 0.006);
  const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(bw * 2 + bt, bt, 0.028), mats.agedBrass);
  bezelBot.position.set(0, -bh, 0.006);
  const bezelL = new THREE.Mesh(new THREE.BoxGeometry(bt, bh * 2, 0.028), mats.agedBrass);
  bezelL.position.set(-bw, 0, 0.006);
  const bezelR = new THREE.Mesh(new THREE.BoxGeometry(bt, bh * 2, 0.028), mats.agedBrass);
  bezelR.position.set(bw, 0, 0.006);

  const cavity = new THREE.Mesh(
    new THREE.BoxGeometry(bw * 1.9, bh * 1.85, 0.03),
    mats.cavityDark,
  );
  cavity.position.z = -0.012;
  const micMesh = new THREE.Mesh(new THREE.PlaneGeometry(bw * 1.82, bh * 1.75), mats.bronzeMesh);
  micMesh.position.z = -0.002;

  const tubeGlowMat = mats.tubeGlow.clone();
  const tubeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, bw * 1.35, 16), tubeGlowMat);
  tubeCore.rotation.z = Math.PI / 2;
  tubeCore.position.set(0, 0, 0.001);

  const tubePointLight = new THREE.PointLight(0xff9b30, 0.35, 0.45);
  tubePointLight.position.set(0, 0, 0.022);

  const louverSlats: THREE.Mesh[] = [];
  const slatOffsets = [0.022, 0.0075, -0.0075, -0.022];
  for (let i = 0; i < slatOffsets.length; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(bw * 1.74, 0.009, 0.014), mats.blackenedBrass);
    slat.name = `LouverSlat_${i}`;
    slat.position.set(0, slatOffsets[i]!, 0.009);
    slat.castShadow = true;
    louverSlats.push(slat);
    mouthGroup.add(slat);

    for (const s of [-1, 1] as const) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.008, 10), mats.agedBrass);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(s * (bw - 0.005), slatOffsets[i]!, 0.01);
      mouthGroup.add(pin);
    }
  }

  mouthGroup.add(bezelTop, bezelBot, bezelL, bezelR, cavity, micMesh, tubeCore, tubePointLight);
  headGroup.add(mouthGroup);

  const hatGroup = new THREE.Group();
  hatGroup.name = "HatV1MechanicCap";
  hatGroup.position.set(0, 0.325, 0.008);
  hatGroup.rotation.x = -0.04;

  const crownGeo = new THREE.SphereGeometry(0.166, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const crown = new THREE.Mesh(crownGeo, mats.oliveCanvas);
  crown.scale.set(0.92, 0.66, 1.04);
  crown.castShadow = true;
  crown.receiveShadow = true;
  hatGroup.add(crown);

  const capButton = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.007, 16), mats.agedBrass);
  capButton.position.set(0, 0.111, -0.005);
  hatGroup.add(capButton);

  for (const side of [-1, 1] as const) {
    const earTrim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0055, 10, 24), mats.oliveCanvas);
    earTrim.position.set(side * 0.106, 0.045, -0.022);
    earTrim.rotation.set(Math.PI / 2 - 0.1, side * 0.22, 0);
    hatGroup.add(earTrim);
  }

  const brimGeo = new THREE.CylinderGeometry(
    0.158,
    0.163,
    0.058,
    36,
    1,
    false,
    -Math.PI * 0.34,
    Math.PI * 0.68,
  );
  const brim = new THREE.Mesh(brimGeo, mats.tanCorduroy);
  brim.scale.set(0.95, 1.0, 1.06);
  brim.position.set(0, 0.022, 0.016);
  brim.rotation.x = -0.14;
  brim.castShadow = true;
  hatGroup.add(brim);

  const boltShape = new THREE.Shape();
  boltShape.moveTo(0.005, 0.024);
  boltShape.lineTo(-0.012, 0.001);
  boltShape.lineTo(-0.001, 0.001);
  boltShape.lineTo(-0.006, -0.024);
  boltShape.lineTo(0.013, -0.001);
  boltShape.lineTo(0.002, -0.001);
  boltShape.closePath();
  const boltGeo = new THREE.ExtrudeGeometry(boltShape, {
    depth: 0.007,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  const boltBadge = new THREE.Mesh(boltGeo, mats.agedBrass);
  boltBadge.name = "CapLightningBadge";
  boltBadge.position.set(0, 0.024, 0.184);
  boltBadge.rotation.x = -0.14;
  hatGroup.add(boltBadge);

  headGroup.add(hatGroup);

  const setViseme = (viseme: WattViseme, intensity = 1): void => {
    const presets: Record<WattViseme, { tilt: number[]; yShift: number[]; glow: number }> = {
      REST: { tilt: [0.08, 0.08, 0.08, 0.08], yShift: [0, 0, 0, 0], glow: 0.45 },
      M_BP: { tilt: [0.02, 0.02, 0.02, 0.02], yShift: [-0.002, -0.001, 0.001, 0.002], glow: 0.08 },
      AH: { tilt: [0.78, 0.72, -0.72, -0.78], yShift: [0.006, 0.003, -0.003, -0.006], glow: 2.8 },
      EE: { tilt: [0.42, 0.58, -0.58, -0.42], yShift: [0.004, 0.005, -0.005, -0.004], glow: 1.85 },
      OO: { tilt: [0.1, 0.65, -0.65, -0.1], yShift: [-0.002, 0.003, -0.003, 0.002], glow: 1.35 },
      FV_TH: { tilt: [0.55, 0.12, -0.25, -0.6], yShift: [0.005, -0.001, 0.002, -0.004], glow: 1.15 },
    };
    const p = presets[viseme];
    for (let i = 0; i < 4; i++) {
      louverSlats[i]!.rotation.x = p.tilt[i]! * intensity;
      louverSlats[i]!.position.y = slatOffsets[i]! + p.yShift[i]! * intensity;
    }
    tubeGlowMat.emissiveIntensity = p.glow * intensity;
    tubePointLight.intensity = 0.12 + p.glow * 0.18 * intensity;
  };

  setViseme("REST", 1);

  return {
    headGroup,
    hatGroup,
    mouthGroup,
    louverSlats,
    tubeGlowMat,
    tubePointLight,
    setViseme,
  };
}
