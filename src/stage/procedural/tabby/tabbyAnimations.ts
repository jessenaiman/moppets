/**
 * 5 AnimationClips (`idle`, distance-locked `walk`, `sing`, `count-in` scarf flourish,
 * `battery-hatch` toast-pop cuff gag) and 60 fps CHIMERA live facial driver for Tabby.
 */
import * as THREE from "three";
import type { TabbyScreenHandle } from "./tabbyMaterialsAndScreen.ts";

export interface TabbyLiveFrameInput {
  readonly timeSec: number;
  readonly beat: number;
  readonly singing: boolean;
  readonly level: number;
  readonly mouthOpen: boolean;
  readonly tabbyFacial?: {
    readonly blinkAmount: number;
    readonly mouthOpen: number;
    readonly mouthWidth: number;
    readonly speaking: boolean;
  };
}

function quatFromEuler(x: number, y: number, z: number): [number, number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
  return [q.x, q.y, q.z, q.w];
}

function sampleClip(
  name: string,
  duration: number,
  steps: number,
  fn: (
    u: number,
    rot: (node: string, x: number, y: number, z: number) => void,
    pos: (node: string, x: number, y: number, z: number) => void,
    scl: (node: string, s: number) => void,
  ) => void,
): THREE.AnimationClip {
  const times = Array.from({ length: steps + 1 }, (_, i) => (duration * i) / steps);
  const quats = new Map<string, number[]>();
  const poss = new Map<string, number[]>();
  const scales = new Map<string, number[]>();

  for (let i = 0; i <= steps; i += 1) {
    const u = i === steps ? 0 : i / steps;
    fn(
      u,
      (node, x, y, z) => {
        const arr = quats.get(node) ?? [];
        arr.push(...quatFromEuler(x, y, z));
        quats.set(node, arr);
      },
      (node, x, y, z) => {
        const arr = poss.get(node) ?? [];
        arr.push(x, y, z);
        poss.set(node, arr);
      },
      (node, s) => {
        const arr = scales.get(node) ?? [];
        arr.push(s, s, s);
        scales.set(node, arr);
      },
    );
  }

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [node, v] of quats) tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, v));
  for (const [node, v] of poss) tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, times, v));
  for (const [node, v] of scales) tracks.push(new THREE.VectorKeyframeTrack(`${node}.scale`, times, v));
  return new THREE.AnimationClip(name, duration, tracks);
}

export function createTabbyAnimations(): THREE.AnimationClip[] {
  const tau = Math.PI * 2;
  const idle = sampleClip("idle", 2.4, 24, (u, rot, pos, scl) => {
    const ph = u * tau;
    pos("PelvisBone", 0, 0.34 + Math.sin(ph) * 0.005, 0);
    rot("TorsoBone", Math.sin(ph) * 0.03, 0, Math.sin(ph * 0.5) * 0.02);
    rot("HeadBone", Math.sin(ph - 0.5) * 0.04, Math.sin(ph * 0.5) * 0.05, 0);
    rot("EarLBone", 0, 0, Math.sin(ph * 2) * 0.06);
    rot("EarRBone", 0, 0, -Math.sin(ph * 2 + 0.8) * 0.05);
    rot("TailCableBone", Math.sin(ph) * 0.12, Math.cos(ph) * 0.14, 0);
    rot("ShoulderLBone", 0.04, 0, -0.06);
    rot("ShoulderRBone", 0.04, 0, 0.06);
    scl("SilkScarfBone", 0.01);
    scl("ToastPropBone", 0.01);
  });

  const walk = sampleClip("walk", 1.0, 20, (u, rot, pos) => {
    const ph = u * tau;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    pos("PelvisBone", 0, 0.34 + Math.abs(c) * 0.018, 0);
    rot("TorsoBone", 0.06, -s * 0.08, c * 0.04);
    rot("HeadBone", -0.04, s * 0.06, -c * 0.03);
    rot("HipLBone", s * 0.48, 0, 0);
    rot("ShinLBone", Math.max(0, -c) * 0.52, 0, 0);
    rot("HipRBone", -s * 0.48, 0, 0);
    rot("ShinRBone", Math.max(0, c) * 0.52, 0, 0);
    rot("ShoulderLBone", -s * 0.42, 0, -0.08);
    rot("ForearmLBone", -0.25 - Math.max(0, -s) * 0.25, 0, 0);
    rot("ShoulderRBone", s * 0.42, 0, 0.08);
    rot("ForearmRBone", -0.25 - Math.max(0, s) * 0.25, 0, 0);
    rot("EarLBone", c * 0.09, 0, 0);
    rot("EarRBone", -c * 0.09, 0, 0);
    rot("TailCableBone", 0.1, s * 0.25, 0);
  });

  const sing = sampleClip("sing", 1.6, 20, (u, rot, pos) => {
    const ph = u * tau;
    pos("PelvisBone", 0, 0.34 + Math.sin(ph * 2) * 0.01, 0);
    rot("TorsoBone", -0.05 + Math.sin(ph) * 0.06, Math.sin(ph * 0.5) * 0.08, 0);
    rot("HeadBone", 0.06 + Math.sin(ph * 2) * 0.08, Math.cos(ph) * 0.1, Math.sin(ph) * 0.06);
    rot("ShoulderLBone", -0.35 + Math.sin(ph) * 0.18, 0, -0.22);
    rot("ForearmLBone", -0.55, 0, 0);
    rot("ShoulderRBone", -0.45 - Math.sin(ph) * 0.18, 0, 0.22);
    rot("ForearmRBone", -0.65, 0, 0);
    rot("EarLBone", 0, 0, 0.1 + Math.sin(ph * 2) * 0.08);
    rot("EarRBone", 0, 0, -0.08 - Math.sin(ph * 2) * 0.08);
  });

  const countIn = sampleClip("count-in", 1.8, 24, (u, rot, pos, scl) => {
    const env = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    pos("PelvisBone", 0, 0.34 + env * 0.025, 0);
    rot("TorsoBone", -0.08 * env, -0.18 * env, 0.06 * env);
    rot("HeadBone", -0.1 * env, 0.14 * env, -0.08 * env);
    rot("ShoulderRBone", -1.45 * env, 0, 0.48 * env);
    rot("ForearmRBone", -0.35 * env, 0, 0);
    scl("SilkScarfBone", 0.01 + env * 1.15);
    rot("SilkScarfBone", 0.2 * Math.sin(u * tau * 3), 0, 0.35 * Math.sin(u * tau * 2));
    rot("ShoulderLBone", 0.15 * env, 0, -0.35 * env);
  });

  const toastPop = sampleClip("battery-hatch", 1.6, 24, (u, rot, pos, scl) => {
    const pop = Math.sin(Math.min(1, u * 1.2) * Math.PI);
    pos("PelvisBone", 0, 0.34 + pop * 0.02, 0);
    rot("TorsoBone", -0.06 * pop, 0.15 * pop, -0.06 * pop);
    rot("HeadBone", -0.12 * pop, -0.15 * pop, 0.14 * pop);
    rot("ShoulderLBone", -1.05 * pop, 0, -0.35 * pop);
    rot("ForearmLBone", -0.65 * pop, 0, 0);
    scl("ToastPropBone", 0.01 + pop * 1.1);
    pos("ToastPropBone", 0.01, -0.075 - pop * 0.075, 0.025 + pop * 0.02);
    rot("EarLBone", 0, 0, 0.22 * pop);
    rot("EarRBone", 0, 0, -0.22 * pop);
  });

  return [idle, walk, sing, countIn, toastPop];
}

export function attachTabbyLiveDriver(root: THREE.Group, screenHandle: TabbyScreenHandle): void {
  const muzzle = root.getObjectByName("MuzzleGroup");
  const baseMuzzleY = muzzle ? muzzle.position.y : 0.095;

  root.userData.onProceduralFrame = (inp: TabbyLiveFrameInput) => {
    const blinkAmt = inp.tabbyFacial?.blinkAmount ?? (Math.sin(inp.timeSec * 0.9) > 0.97 ? 1 : 0);
    const eyeOpen = Math.max(0.08, 1 - blinkAmt);
    const mouthOpen01 = inp.tabbyFacial?.mouthOpen ?? (inp.mouthOpen ? Math.max(0.35, inp.level) : inp.level * 0.5);
    const happy01 = inp.tabbyFacial && !inp.tabbyFacial.speaking && inp.tabbyFacial.mouthWidth > 0.65 ? 1 : 0;

    screenHandle.update(eyeOpen, mouthOpen01, inp.singing, inp.level, happy01);

    if (muzzle) {
      const talkAmt = inp.singing || inp.mouthOpen ? Math.min(1, mouthOpen01 + inp.level * 0.4) : 0;
      const beatBounce = Math.sin(inp.beat * Math.PI * 2) * 0.002 * (inp.singing ? 1 : 0);
      muzzle.position.y = baseMuzzleY - talkAmt * 0.008 + beatBounce;
      muzzle.scale.set(1 + talkAmt * 0.04, 1 + talkAmt * 0.14, 1);
    }
  };
}
