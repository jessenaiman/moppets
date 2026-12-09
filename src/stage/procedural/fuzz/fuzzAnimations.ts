/**
 * 5 AnimationClips (`idle`, distance-locked `walk`, `play-instrument`, `sing`,
 * `crate-shred`) and 60 fps live vacuum-tube / 404 LED driver for Fuzz.
 */
import type * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { FuzzAmpHandle } from "./fuzzAmpHeadAndTubes.ts";

export interface FuzzLiveFrameInput {
  readonly timeSec: number;
  readonly beat: number;
  readonly singing: boolean;
  readonly level: number;
  readonly mouthOpen: boolean;
}

const TAU = Math.PI * 2;
const SH_L: readonly [number, number, number] = [-0.142, 0.235, 0];
const SH_R: readonly [number, number, number] = [0.142, 0.235, 0];

function applyGuitarIk(
  rot: (node: string, x: number, y: number, z: number) => void,
  fretX: number,
  fretY: number,
  strumY: number,
): void {
  const ikL = solveTwoBoneArmIk3D(SH_L, [fretX, fretY, 0.16], 0.145, 0.125, -1);
  const ikR = solveTwoBoneArmIk3D(SH_R, [-0.01, strumY, 0.18], 0.145, 0.125, -1);
  rot("ShoulderLBone", ...ikL.shoulderEuler);
  rot("ForearmLBone", ...ikL.forearmEuler);
  rot("ShoulderRBone", ...ikR.shoulderEuler);
  rot("ForearmRBone", ...ikR.forearmEuler);
}

export function createFuzzAnimations(): THREE.AnimationClip[] {
  const idle = sampleProceduralClip("idle", 2.4, 24, (u, rot, pos, scl) => {
    const ph = u * TAU;
    pos("PelvisBone", 0, 0.34 + Math.sin(ph) * 0.004, 0);
    rot("TorsoBone", Math.sin(ph) * 0.025, 0, Math.sin(ph * 0.5) * 0.02);
    rot("HeadBone", Math.sin(ph - 0.4) * 0.035, Math.sin(ph * 0.5) * 0.05, 0);
    rot("ShoulderLBone", 0.05, 0, -0.08);
    rot("ForearmLBone", -0.18, 0, 0);
    rot("ShoulderRBone", 0.05, 0, 0.08);
    rot("ForearmRBone", -0.18, 0, 0);
    scl("YardstickGuitarBone", 0.001);
  });

  const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos, scl) => {
    const ph = u * TAU;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    pos("PelvisBone", 0, 0.34 + Math.abs(c) * 0.016, 0);
    rot("TorsoBone", 0.06, -s * 0.08, c * 0.035);
    rot("HeadBone", -0.04, s * 0.06, -c * 0.025);
    rot("HipLBone", s * 0.46, 0, 0);
    rot("ShinLBone", Math.max(0, -c) * 0.5, 0, 0);
    rot("HipRBone", -s * 0.46, 0, 0);
    rot("ShinRBone", Math.max(0, c) * 0.5, 0, 0);
    rot("ShoulderLBone", -s * 0.4, 0, -0.09);
    rot("ForearmLBone", -0.22 - Math.max(0, -s) * 0.2, 0, 0);
    rot("ShoulderRBone", s * 0.4, 0, 0.09);
    rot("ForearmRBone", -0.22 - Math.max(0, s) * 0.2, 0, 0);
    scl("YardstickGuitarBone", 0.001);
  });

  const playInstrument = sampleProceduralClip("play-instrument", 1.6, 24, (u, rot, pos, scl) => {
    const ph = u * TAU;
    pos("PelvisBone", 0, 0.335 + Math.abs(Math.sin(ph)) * 0.01, 0);
    rot("TorsoBone", 0.08 + Math.sin(ph) * 0.04, -0.06, Math.sin(ph) * 0.04);
    rot("HeadBone", -0.04 + Math.sin(ph * 2) * 0.08, 0.06, Math.cos(ph) * 0.05);
    rot("HipLBone", -0.1, 0, -0.08);
    rot("ShinLBone", 0.14, 0, 0);
    rot("HipRBone", -0.1, 0, 0.08);
    rot("ShinRBone", 0.14, 0, 0);
    scl("YardstickGuitarBone", 1.0);
    applyGuitarIk(rot, -0.22 + Math.sin(ph) * 0.035, 0.13, 0.06 + Math.sin(ph * 4) * 0.045);
  });

  const sing = sampleProceduralClip("sing", 1.4, 20, (u, rot, pos, scl) => {
    const ph = u * TAU;
    pos("PelvisBone", 0, 0.34 + Math.sin(ph * 2) * 0.008, 0);
    rot("TorsoBone", 0.04 + Math.sin(ph * 2) * 0.07, Math.sin(ph) * 0.06, 0);
    rot("HeadBone", 0.12 + Math.sin(ph * 2) * 0.18, Math.cos(ph) * 0.08, Math.sin(ph) * 0.05);
    rot("ShoulderLBone", -0.42 + Math.sin(ph) * 0.16, 0, -0.24);
    rot("ForearmLBone", -0.68, 0, 0);
    rot("ShoulderRBone", -0.42 - Math.sin(ph) * 0.16, 0, 0.24);
    rot("ForearmRBone", -0.68, 0, 0);
    scl("YardstickGuitarBone", 0.001);
  });

  const crateShred = sampleProceduralClip("crate-shred", 1.4, 24, (u, rot, pos, scl) => {
    const ph = u * TAU;
    pos("PelvisBone", 0, 0.31 + Math.abs(Math.sin(ph * 2)) * 0.015, 0);
    rot("TorsoBone", -0.08 + Math.sin(ph) * 0.06, Math.cos(ph) * 0.1, Math.sin(ph) * 0.08);
    rot("HeadBone", -0.12 + Math.sin(ph * 2) * 0.16, 0, Math.sin(ph) * 0.08);
    rot("HipLBone", -0.28, 0, -0.22);
    rot("ShinLBone", 0.38, 0, 0);
    rot("HipRBone", -0.24, 0, 0.22);
    rot("ShinRBone", 0.34, 0, 0);
    scl("YardstickGuitarBone", 1.0);
    applyGuitarIk(rot, -0.24 + Math.cos(ph * 2) * 0.04, 0.15, 0.07 + Math.sin(ph * 6) * 0.055);
  });

  return [idle, walk, playInstrument, sing, crateShred];
}

export function attachFuzzLiveDriver(root: THREE.Group, ampHandle: FuzzAmpHandle): void {
  root.userData.onProceduralFrame = (inp: FuzzLiveFrameInput) => {
    ampHandle.updateLive(inp.level, inp.singing, inp.beat, inp.timeSec);
  };
}
