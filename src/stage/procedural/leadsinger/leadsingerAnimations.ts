/**
 * 5 AnimationClips (`idle`, distance-locked `walk`, `sing` 2-bone IK vocal framing,
 * `count-in` headphone cup tap, `cassette-pop` gag) + 60 fps CHIMERA EQ visor driver.
 */
import * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { LeadSingerVisorHandle } from "./leadsingerMaterialsAndVisor.ts";

export interface LeadSingerFrameInput {
  readonly timeSec: number;
  readonly beat: number;
  readonly singing: boolean;
  readonly level: number;
  readonly mouthOpen: boolean;
  readonly tabbyFacial?: { readonly blinkAmount: number };
}

const UPPER_LEN = 0.14;
const FORE_LEN = 0.135;

export function createLeadSingerAnimations(): THREE.AnimationClip[] {
  const tau = Math.PI * 2;
  const idle = sampleProceduralClip("idle", 2.4, 24, (u, rot, pos) => {
    const ph = u * tau;
    pos("PelvisBone", 0, 0.42 + Math.sin(ph) * 0.005, 0);
    rot("TorsoBone", Math.sin(ph) * 0.025, 0, Math.sin(ph * 0.5) * 0.02);
    rot("HeadBone", Math.sin(ph - 0.4) * 0.035, Math.sin(ph * 0.5) * 0.05, 0);
    rot("ShoulderLBone", 0.05, 0, -0.08);
    rot("ForearmLBone", -0.14, 0, 0);
    rot("ShoulderRBone", 0.05, 0, 0.08);
    rot("ForearmRBone", -0.14, 0, 0);
    rot("CassetteDoorBone", 0, 0, 0);
  });

  const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos) => {
    const ph = u * tau;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    pos("PelvisBone", 0, 0.42 + Math.abs(c) * 0.018, 0);
    rot("TorsoBone", 0.05, -s * 0.08, c * 0.04);
    rot("HeadBone", -0.04, s * 0.06, -c * 0.03);
    rot("HipLBone", s * 0.46, 0, 0);
    rot("ShinLBone", Math.max(0, -c) * 0.5, 0, 0);
    rot("HipRBone", -s * 0.46, 0, 0);
    rot("ShinRBone", Math.max(0, c) * 0.5, 0, 0);
    rot("ShoulderLBone", -s * 0.4, 0, -0.08);
    rot("ForearmLBone", -0.22 - Math.max(0, -s) * 0.25, 0, 0);
    rot("ShoulderRBone", s * 0.4, 0, 0.08);
    rot("ForearmRBone", -0.22 - Math.max(0, s) * 0.25, 0, 0);
  });

  const sing = sampleProceduralClip("sing", 1.6, 20, (u, rot, pos) => {
    const ph = u * tau;
    const bob = Math.sin(ph * 2);
    pos("PelvisBone", 0, 0.42 + bob * 0.01, 0);
    rot("TorsoBone", -0.05 + Math.sin(ph) * 0.05, Math.sin(ph * 0.5) * 0.08, 0);
    rot("HeadBone", 0.06 + bob * 0.07, Math.cos(ph) * 0.09, Math.sin(ph) * 0.05);
    const ikL = solveTwoBoneArmIk3D([0.17, 0.255, 0], [0.22, 0.14 + bob * 0.025, 0.18], UPPER_LEN, FORE_LEN, -1);
    const ikR = solveTwoBoneArmIk3D([-0.17, 0.255, 0], [-0.21, 0.16 - bob * 0.02, 0.19], UPPER_LEN, FORE_LEN, -1);
    rot("ShoulderLBone", ...ikL.shoulderEuler);
    rot("ForearmLBone", ...ikL.forearmEuler);
    rot("ShoulderRBone", ...ikR.shoulderEuler);
    rot("ForearmRBone", ...ikR.forearmEuler);
    rot("CassetteDoorBone", Math.max(0, Math.sin(ph)) * 0.22, 0, 0);
  });

  const countIn = sampleProceduralClip("count-in", 1.8, 24, (u, rot, pos) => {
    const env = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    pos("PelvisBone", 0, 0.42 + env * 0.015, 0);
    rot("HeadBone", -0.06 * env, -0.14 * env, 0.06 * env);
    const tap = solveTwoBoneArmIk3D([0.17, 0.255, 0], [0.16, 0.44, 0.03], UPPER_LEN, FORE_LEN, -1);
    rot("ShoulderLBone", tap.shoulderEuler[0] * env, tap.shoulderEuler[1] * env, tap.shoulderEuler[2] * env - 0.08 * (1 - env));
    rot("ForearmLBone", tap.forearmEuler[0] * env, tap.forearmEuler[1] * env, tap.forearmEuler[2] * env);
    const countTap = Math.sin(u * tau * 4) * 0.28 * env;
    rot("ShoulderRBone", -0.95 * env + countTap, 0, 0.28 * env);
    rot("ForearmRBone", -0.55 * env, 0, 0);
  });

  const cassettePop = sampleProceduralClip("cassette-pop", 1.5, 22, (u, rot, pos) => {
    const pop = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    pos("PelvisBone", 0, 0.42 + pop * 0.022, 0);
    rot("TorsoBone", -0.09 * pop, 0, 0);
    rot("HeadBone", -0.18 * pop, 0.1 * Math.sin(u * tau * 2) * pop, 0);
    rot("CassetteDoorBone", 0.85 * pop, 0, 0);
    rot("ShoulderLBone", -0.55 * pop, 0, -0.45 * pop);
    rot("ForearmLBone", -0.35 * pop, 0, 0);
    rot("ShoulderRBone", -0.55 * pop, 0, 0.45 * pop);
    rot("ForearmRBone", -0.35 * pop, 0, 0);
  });

  return [idle, walk, sing, countIn, cassettePop];
}

export function attachLeadSingerLiveDriver(root: THREE.Group, visorHandle: LeadSingerVisorHandle): void {
  const door = root.getObjectByName("CassetteDoorBone");
  root.userData.onProceduralFrame = (inp: LeadSingerFrameInput) => {
    const blinkAmt = inp.tabbyFacial?.blinkAmount ?? (Math.sin(inp.timeSec * 0.9) > 0.97 ? 1 : 0);
    visorHandle.update(inp.level, inp.singing, inp.beat, blinkAmt);
    if (door && inp.singing) {
      door.rotation.x = Math.max(door.rotation.x, (inp.mouthOpen ? 0.18 : 0.04) + inp.level * 0.24);
    }
  };
}
