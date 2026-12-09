import * as THREE from "three";
import type { PerformerUpdateInput } from "../../actors/actorShared.ts";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { NeonHandles } from "./neonHeadAndScarf.ts";

const UPPER_LEN = 0.135;
const FORE_LEN = 0.12;
const SHOULDER_L: readonly [number, number, number] = [0.155, 0.23, 0];
const SHOULDER_R: readonly [number, number, number] = [-0.155, 0.23, 0];

function smoothWindow(u: number, a: number, b: number, c: number, d: number): number {
  if (u <= a || u >= d) return 0;
  if (u < b) return THREE.MathUtils.smoothstep(u, a, b);
  if (u <= c) return 1;
  return 1 - THREE.MathUtils.smoothstep(u, c, d);
}

export function createNeonAnimationClips(): THREE.AnimationClip[] {
  const idle = sampleProceduralClip("idle", 3.0, 30, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.29 + 0.005 * Math.sin(p), 0);
    rot("HeadBone", 0.02 * Math.sin(p), 0.05 * Math.sin(p * 0.5), 0.02 * Math.cos(p));
    rot("ScarfTailBone", 0.06 * Math.sin(p), 0, 0.04 * Math.cos(p));
    rot("ShoulderLBone", 0.04 * Math.sin(p), 0, -0.08);
    rot("ShoulderRBone", -0.04 * Math.sin(p), 0, 0.08);
    rot("ForearmLBone", -0.15, 0, 0);
    rot("ForearmRBone", -0.15, 0, 0);
  });

  const sing = sampleProceduralClip("sing", 2.0, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.29 + 0.008 * (1 - Math.cos(p * 2)), 0);
    rot("HeadBone", -0.04 + 0.05 * Math.sin(p * 2), 0.09 * Math.sin(p), 0.05 * Math.sin(p));
    rot("ScarfTailBone", 0.12 + 0.08 * Math.sin(p * 2), 0, 0.06 * Math.sin(p));
    const ikL = solveTwoBoneArmIk3D(SHOULDER_L, [0.21, 0.18 + 0.05 * Math.sin(p), 0.18], UPPER_LEN, FORE_LEN, 1);
    const ikR = solveTwoBoneArmIk3D(SHOULDER_R, [-0.21, 0.16 - 0.04 * Math.sin(p), 0.16], UPPER_LEN, FORE_LEN, -1);
    rot("ShoulderLBone", ...ikL.shoulderEuler);
    rot("ForearmLBone", ...ikL.forearmEuler);
    rot("ShoulderRBone", ...ikR.shoulderEuler);
    rot("ForearmRBone", ...ikR.forearmEuler);
  });

  const walk = sampleProceduralClip("walk", 1.0, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const s = Math.sin(p);
    pos("PelvisBone", 0, 0.29 + 0.012 * Math.abs(s), 0);
    rot("CabinetBone", 0.05, -0.06 * s, 0.03 * Math.cos(p));
    rot("HipLBone", 0.38 * s, 0, 0);
    rot("HipRBone", -0.34 * s, 0, 0);
    rot("ShinLBone", Math.max(0, -0.42 * Math.cos(p)), 0, 0);
    rot("ShinRBone", Math.max(0, 0.32 * Math.cos(p)), 0, 0);
    rot("CasterWheelBone", u * Math.PI * 2, 0, 0);
    rot("ShoulderLBone", -0.36 * s, 0, -0.08);
    rot("ShoulderRBone", 0.36 * s, 0, 0.08);
    rot("ScarfTailBone", 0.14 + 0.1 * Math.cos(p * 2), 0, 0.08 * s);
  });

  const groove = sampleProceduralClip("groove", 1.8, 30, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.29 + 0.01 * Math.sin(p * 2), 0);
    rot("CabinetBone", 0.04 * Math.sin(p * 2), 0.1 * Math.sin(p), 0.06 * Math.sin(p));
    rot("HeadBone", 0.05 * Math.sin(p * 2), -0.06 * Math.sin(p), -0.04 * Math.sin(p));
    rot("ShoulderLBone", -0.35 + 0.15 * Math.sin(p), 0, -0.2);
    rot("ShoulderRBone", -0.35 - 0.15 * Math.sin(p), 0, 0.2);
    rot("ForearmLBone", -0.45, 0, 0);
    rot("ForearmRBone", -0.45, 0, 0);
  });

  const surprise = sampleProceduralClip("surprise", 2.2, 34, (u, rot, pos) => {
    const pop = smoothWindow(u, 0.1, 0.26, 0.68, 0.9);
    const flip = smoothWindow(u, 0.25, 0.45, 0.65, 0.88);
    pos("PelvisBone", 0, 0.29 + 0.024 * pop, 0);
    rot("HeadBone", -0.18 * pop, 0.14 * pop, -0.08 * pop);
    rot("ScarfTailBone", -0.95 * flip, 0.25 * flip, 0.45 * flip);
    rot("ShoulderLBone", -0.85 * pop, 0, -0.45 * pop);
    rot("ShoulderRBone", -0.85 * pop, 0, 0.45 * pop);
  });

  return [idle, sing, walk, groove, surprise];
}

export function attachNeonLiveDriver(root: THREE.Group, handles: NeonHandles): void {
  root.userData.onProceduralFrame = (inp: PerformerUpdateInput) => {
    const energy = inp.singing ? Math.max(0.28, inp.level) : inp.level * 0.55;
    const pulse = 0.8 + energy * 1.4 + 0.15 * Math.sin(inp.timeSec * 6.0 + inp.phaseIndex);
    handles.cyanMat.emissiveIntensity = pulse;
    handles.magentaMat.emissiveIntensity = pulse;
    handles.mouthMat.emissiveIntensity = inp.singing || inp.mouthOpen ? 0.9 + energy * 1.6 : 0.45;
  };
}
