import * as THREE from "three";
import type { PerformerUpdateInput } from "../../actors/actorShared.ts";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { GruffPatchHandles } from "./gruffCablesAndPatchbay.ts";

const UPPER_LEN = 0.168;
const FORE_LEN = 0.153;
const SHOULDER_L: readonly [number, number, number] = [0.255, 0.41, 0.02];
const SHOULDER_R: readonly [number, number, number] = [-0.255, 0.41, 0.02];

function smoothWindow(u: number, a: number, b: number, c: number, d: number): number {
  if (u <= a || u >= d) return 0;
  if (u < b) return THREE.MathUtils.smoothstep(u, a, b);
  if (u <= c) return 1;
  return 1 - THREE.MathUtils.smoothstep(u, c, d);
}

export function createGruffAnimationClips(): THREE.AnimationClip[] {
  const idle = sampleProceduralClip("idle", 3.2, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.24 + 0.005 * Math.sin(p), 0);
    rot("CabinetBone", 0.02 * Math.sin(p), 0.03 * Math.sin(p * 0.5), 0.015 * Math.cos(p));
    rot("ShoulderLBone", 0.04 * Math.sin(p), 0, -0.06);
    rot("ShoulderRBone", -0.04 * Math.sin(p), 0, 0.06);
    rot("ForearmLBone", -0.16, 0, 0);
    rot("ForearmRBone", -0.16, 0, 0);
  });

  const walk = sampleProceduralClip("walk", 1.0, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const s = Math.sin(p);
    pos("PelvisBone", 0, 0.24 + 0.014 * Math.abs(s), 0);
    rot("CabinetBone", 0.05, -0.05 * s, 0.04 * Math.cos(p));
    rot("HipLBone", 0.36 * s, 0, 0);
    rot("HipRBone", -0.36 * s, 0, 0);
    rot("ShinLBone", Math.max(0, -0.38 * Math.cos(p)), 0, 0);
    rot("ShinRBone", Math.max(0, 0.38 * Math.cos(p)), 0, 0);
    rot("ShoulderLBone", -0.32 * s, 0, -0.08);
    rot("ShoulderRBone", 0.32 * s, 0, 0.08);
    rot("ForearmLBone", -0.22 - 0.1 * s, 0, 0);
    rot("ForearmRBone", -0.22 + 0.1 * s, 0, 0);
  });

  const playInstrument = sampleProceduralClip("play-instrument", 1.6, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const pluck = Math.sin(p * 2);
    pos("PelvisBone", 0, 0.24 + 0.006 * Math.sin(p * 2), 0);
    rot("CabinetBone", 0.07 + 0.025 * Math.sin(p * 2), 0.06, 0.02 * Math.cos(p));
    const ikL = solveTwoBoneArmIk3D(SHOULDER_L, [0.24, 0.56, 0.25], UPPER_LEN, FORE_LEN, 1);
    const ikR = solveTwoBoneArmIk3D(
      SHOULDER_R,
      [-0.09, 0.24 + 0.045 * pluck, 0.27 + 0.025 * Math.cos(p * 2)],
      UPPER_LEN,
      FORE_LEN,
      -1,
    );
    rot("ShoulderLBone", ...ikL.shoulderEuler);
    rot("ForearmLBone", ...ikL.forearmEuler);
    rot("ShoulderRBone", ...ikR.shoulderEuler);
    rot("ForearmRBone", ...ikR.forearmEuler);
  });

  const sing = sampleProceduralClip("sing", 2.2, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.24 + 0.008 * (1 - Math.cos(p * 2)), 0);
    rot("CabinetBone", 0.04 + 0.06 * Math.sin(p * 2), 0.07 * Math.sin(p), 0.04 * Math.sin(p));
    rot("ShoulderLBone", -0.18 - 0.08 * Math.sin(p), 0, -0.12);
    rot("ShoulderRBone", -0.18 + 0.08 * Math.sin(p), 0, 0.12);
    rot("ForearmLBone", -0.28, 0, 0);
    rot("ForearmRBone", -0.28, 0, 0);
  });

  const patchbayCheck = sampleProceduralClip("patchbay-check", 2.4, 36, (u, rot, pos) => {
    const chk = smoothWindow(u, 0.1, 0.28, 0.72, 0.9);
    pos("PelvisBone", 0, 0.24 - 0.008 * chk, 0);
    rot("CabinetBone", 0.16 * chk, -0.06 * chk, 0);
    const ikR = solveTwoBoneArmIk3D(SHOULDER_R, [-0.04, 0.28 + 0.02 * Math.sin(u * Math.PI * 6), 0.24], UPPER_LEN, FORE_LEN, -1);
    rot("ShoulderLBone", 0.06 * chk, 0, -0.1);
    rot("ForearmLBone", -0.2, 0, 0);
    rot("ShoulderRBone", ikR.shoulderEuler[0] * chk, ikR.shoulderEuler[1] * chk, ikR.shoulderEuler[2] * chk + 0.08 * (1 - chk));
    rot("ForearmRBone", ikR.forearmEuler[0] * chk - 0.16 * (1 - chk), ikR.forearmEuler[1] * chk, ikR.forearmEuler[2] * chk);
  });

  return [idle, walk, playInstrument, sing, patchbayCheck];
}

export function attachGruffLiveDriver(root: THREE.Group, handles: GruffPatchHandles): void {
  root.userData.onProceduralFrame = (inp: PerformerUpdateInput) => {
    const energy = inp.singing ? Math.max(0.25, inp.level) : inp.level * 0.5;
    for (let i = 0; i < handles.ledMats.length; i += 1) {
      const wave = 0.5 + 0.5 * Math.sin(inp.timeSec * 6.5 + i * 1.3 + inp.phaseIndex);
      handles.ledMats[i]!.emissiveIntensity = 0.25 + energy * 1.4 * wave;
    }
  };
}
