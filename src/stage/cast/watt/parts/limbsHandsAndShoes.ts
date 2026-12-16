import * as THREE from "three";
import type { WattMaterials } from "../wattMaterials.ts";

export type WattHandPose = "REST" | "POINT" | "PINCH" | "MIC_GRIP" | "OPEN_PALM" | "FIST";

export interface WattHandRig {
  wristBone: THREE.Group;
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
  index1: THREE.Group;
  index2: THREE.Group;
  mid1: THREE.Group;
  mid2: THREE.Group;
  setPose: (pose: WattHandPose) => void;
}

export interface WattLimbsRig {
  limbsGroup: THREE.Group;
  shoulderRight: THREE.Group;
  shoulderLeft: THREE.Group;
  elbowRight: THREE.Group;
  elbowLeft: THREE.Group;
  handRight: WattHandRig;
  handLeft: WattHandRig;
  hipRight: THREE.Group;
  hipLeft: THREE.Group;
  ankleRight: THREE.Group;
  ankleLeft: THREE.Group;
  toeRollRight: THREE.Group;
  toeRollLeft: THREE.Group;
}

function buildHandV2(side: -1 | 1, mats: WattMaterials): WattHandRig {
  const wristBone = new THREE.Group();
  wristBone.name = side < 0 ? "WristRight" : "WristLeft";

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.036, 24), mats.agedBrass);
  collar.castShadow = true;
  wristBone.add(collar);

  const stem = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), mats.agedBrass);
  stem.position.y = -0.022;
  wristBone.add(stem);

  const palmGroup = new THREE.Group();
  palmGroup.name = side < 0 ? "PalmBlockRight" : "PalmBlockLeft";
  palmGroup.position.y = -0.056;
  wristBone.add(palmGroup);

  const palmBox = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.064, 0.028), mats.agedBrass);
  palmBox.castShadow = true;
  palmBox.receiveShadow = true;
  palmGroup.add(palmBox);

  const reliefSlot = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.034, 0.03), mats.blackenedBrass);
  palmGroup.add(reliefSlot);

  for (const sx of [-0.02, 0.02]) {
    for (const sy of [-0.018, 0.018]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.031, 14), mats.agedBrass);
      screw.rotation.x = Math.PI / 2;
      screw.position.set(sx, sy, 0);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0022, 0.0325), mats.blackenedBrass);
      slot.position.set(sx, sy, 0);
      slot.rotation.z = 0.55;
      palmGroup.add(screw, slot);
    }
  }

  const makeRingLugSegment = (length: number, mat: THREE.Material, hasTip: boolean): THREE.Group => {
    const seg = new THREE.Group();
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 12), mats.bakeliteDark);
    bead.castShadow = true;
    seg.add(bead);

    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.028, 10), mats.agedBrass);
    pin.rotation.z = Math.PI / 2;
    seg.add(pin);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0115, length, 16), mat);
    barrel.position.y = -length * 0.5 - 0.006;
    barrel.castShadow = true;
    seg.add(barrel);

    if (hasTip) {
      const tip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0108, 0.018, 8, 14), mats.heatShrink);
      tip.position.y = -length - 0.015;
      tip.castShadow = true;
      seg.add(tip);
    }
    return seg;
  };

  const thumbBase = makeRingLugSegment(0.026, mats.agedCopper, false);
  thumbBase.name = side < 0 ? "ThumbBaseRight" : "ThumbBaseLeft";
  thumbBase.position.set(-side * 0.032, -0.006, 0.01);
  palmGroup.add(thumbBase);

  const thumbTip = makeRingLugSegment(0.022, mats.agedCopper, true);
  thumbTip.name = side < 0 ? "ThumbTipRight" : "ThumbTipLeft";
  thumbTip.position.set(0, -0.032, 0);
  thumbBase.add(thumbTip);

  const index1 = makeRingLugSegment(0.03, mats.agedBrass, false);
  index1.name = side < 0 ? "Index1Right" : "Index1Left";
  index1.position.set(-side * 0.017, -0.034, 0.002);
  palmGroup.add(index1);

  const index2 = makeRingLugSegment(0.024, mats.agedCopper, true);
  index2.name = side < 0 ? "Index2Right" : "Index2Left";
  index2.position.set(0, -0.036, 0);
  index1.add(index2);

  const mid1 = makeRingLugSegment(0.032, mats.agedBrass, false);
  mid1.name = side < 0 ? "Mid1Right" : "Mid1Left";
  mid1.position.set(side * 0.017, -0.034, 0);
  palmGroup.add(mid1);

  const mid2 = makeRingLugSegment(0.025, mats.agedCopper, true);
  mid2.name = side < 0 ? "Mid2Right" : "Mid2Left";
  mid2.position.set(0, -0.038, 0);
  mid1.add(mid2);

  const deg = THREE.MathUtils.degToRad;
  const setPose = (pose: WattHandPose): void => {
    const P: Record<
      WattHandPose,
      {
        tb: [number, number];
        tt: number;
        i1: [number, number];
        i2: number;
        m1: [number, number];
        m2: number;
      }
    > = {
      REST: { tb: [18, 42], tt: 24, i1: [24, 4], i2: 32, m1: [30, -4], m2: 38 },
      POINT: { tb: [32, 26], tt: 42, i1: [-4, 0], i2: 4, m1: [78, 0], m2: 88 },
      PINCH: { tb: [38, 22], tt: 48, i1: [52, -6], i2: 58, m1: [40, -8], m2: 48 },
      MIC_GRIP: { tb: [36, 32], tt: 55, i1: [62, 2], i2: 72, m1: [65, -2], m2: 75 },
      OPEN_PALM: { tb: [-5, 52], tt: 5, i1: [-8, 12], i2: 6, m1: [-8, -12], m2: 6 },
      FIST: { tb: [42, 18], tt: 68, i1: [82, -2], i2: 92, m1: [85, 0], m2: 95 },
    };
    const c = P[pose];
    thumbBase.rotation.set(deg(c.tb[0]), 0, side * deg(-c.tb[1]));
    thumbTip.rotation.set(deg(c.tt), 0, 0);
    index1.rotation.set(deg(c.i1[0]), 0, side * deg(-c.i1[1]));
    index2.rotation.set(deg(c.i2), 0, 0);
    mid1.rotation.set(deg(c.m1[0]), 0, side * deg(-c.m1[1]));
    mid2.rotation.set(deg(c.m2), 0, 0);
  };

  setPose("REST");

  return { wristBone, thumbBase, thumbTip, index1, index2, mid1, mid2, setPose };
}

function buildBellowsArm(side: -1 | 1, mats: WattMaterials): {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  hand: WattHandRig;
} {
  const shoulder = new THREE.Group();
  shoulder.name = side < 0 ? "ShoulderRight" : "ShoulderLeft";
  shoulder.position.set(side * 0.275, 0.905, 0.0);
  shoulder.rotation.z = side * 0.22;

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.054, 0.095, 22), mats.oliveCanvas);
  sleeve.position.y = -0.045;
  sleeve.castShadow = true;
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 12, 24), mats.oliveCanvas);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.y = -0.09;
  shoulder.add(sleeve, cuff);

  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0085, 10, 20), mats.bellowsRubber);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = -0.108 - i * 0.017;
    rib.castShadow = true;
    shoulder.add(rib);
  }
  const upperCore = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.115, 16), mats.bellowsRubber);
  upperCore.position.y = -0.155;
  shoulder.add(upperCore);

  const elbow = new THREE.Group();
  elbow.name = side < 0 ? "ElbowRight" : "ElbowLeft";
  elbow.position.y = -0.212;
  shoulder.add(elbow);

  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0085, 10, 20), mats.bellowsRubber);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = -0.012 - i * 0.017;
    rib.castShadow = true;
    elbow.add(rib);
  }
  const lowerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.11, 16), mats.bellowsRubber);
  lowerCore.position.y = -0.055;
  elbow.add(lowerCore);

  const hand = buildHandV2(side, mats);
  hand.wristBone.position.y = -0.125;
  elbow.add(hand.wristBone);

  return { shoulder, elbow, hand };
}

function buildLegAndSneaker(side: -1 | 1, mats: WattMaterials): {
  hip: THREE.Group;
  ankle: THREE.Group;
  toeRoll: THREE.Group;
} {
  const isRight = side < 0;
  const upperMat = isRight ? mats.sneakerOrange : mats.sneakerNavy;

  const hip = new THREE.Group();
  hip.name = isRight ? "HipRight" : "HipLeft";
  hip.position.set(side * 0.125, 0.44, 0);
  hip.rotation.z = side * -0.09;

  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.25, 24), mats.indigoDenim);
  leg.position.y = -0.125;
  leg.castShadow = true;
  leg.receiveShadow = true;
  hip.add(leg);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.056, 24), mats.indigoDenim);
  cuff.position.y = -0.255;
  cuff.castShadow = true;
  hip.add(cuff);

  const ankle = new THREE.Group();
  ankle.name = isRight ? "AnkleRight" : "AnkleLeft";
  ankle.position.set(0, -0.315, 0.01);
  ankle.rotation.z = side * 0.09;
  hip.add(ankle);

  const heelGroup = new THREE.Group();
  ankle.add(heelGroup);

  const soleHeel = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.075, 8, 20), mats.sneakerSole);
  soleHeel.rotation.x = Math.PI / 2;
  soleHeel.scale.set(1.0, 1.0, 0.34);
  soleHeel.position.set(0, -0.097, -0.01);
  soleHeel.castShadow = true;
  soleHeel.receiveShadow = true;

  const canvasUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.065, 10, 20), upperMat);
  canvasUpper.rotation.x = Math.PI / 2;
  canvasUpper.position.set(0, -0.048, -0.01);
  canvasUpper.castShadow = true;

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.068, 20), upperMat);
  collar.position.set(0, -0.015, -0.032);
  collar.castShadow = true;

  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.058, 8), mats.sneakerSole);
    lace.rotation.z = Math.PI / 2;
    lace.position.set(0, -0.012 - i * 0.012, 0.018 + i * 0.012);
    heelGroup.add(lace);
  }
  heelGroup.add(soleHeel, canvasUpper, collar);

  const toeRoll = new THREE.Group();
  toeRoll.name = isRight ? "ToeRollRight" : "ToeRollLeft";
  toeRoll.position.set(0, -0.115, 0.055);
  ankle.add(toeRoll);

  const toeSole = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.036, 20), mats.sneakerSole);
  toeSole.position.set(0, 0.018, 0.025);
  toeSole.castShadow = true;

  const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), mats.sneakerSole);
  toeCap.scale.set(1.0, 0.72, 1.15);
  toeCap.position.set(0, 0.046, 0.026);
  toeCap.castShadow = true;

  toeRoll.add(toeSole, toeCap);

  return { hip, ankle, toeRoll };
}

/**
 * Watt limbs, bellows arms, 3-digit ring-lug brass hands, indigo denim legs, and mismatched sneakers.
 */
export function buildWattLimbsHandsAndShoes(mats: WattMaterials): WattLimbsRig {
  const limbsGroup = new THREE.Group();
  limbsGroup.name = "LimbsHandsAndShoesGroup";

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.145, 0.205), mats.indigoDenim);
  pelvis.name = "DenimPelvis";
  pelvis.position.set(0, 0.455, 0);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  limbsGroup.add(pelvis);

  const rightArm = buildBellowsArm(-1, mats);
  const leftArm = buildBellowsArm(1, mats);
  limbsGroup.add(rightArm.shoulder, leftArm.shoulder);

  const rightLeg = buildLegAndSneaker(-1, mats);
  const leftLeg = buildLegAndSneaker(1, mats);
  limbsGroup.add(rightLeg.hip, leftLeg.hip);

  return {
    limbsGroup,
    shoulderRight: rightArm.shoulder,
    shoulderLeft: leftArm.shoulder,
    elbowRight: rightArm.elbow,
    elbowLeft: leftArm.elbow,
    handRight: rightArm.hand,
    handLeft: leftArm.hand,
    hipRight: rightLeg.hip,
    hipLeft: leftLeg.hip,
    ankleRight: rightLeg.ankle,
    ankleLeft: leftLeg.ankle,
    toeRollRight: rightLeg.toeRoll,
    toeRollLeft: leftLeg.toeRoll,
  };
}
