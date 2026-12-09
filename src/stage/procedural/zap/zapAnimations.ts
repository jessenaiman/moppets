import * as THREE from "three";
import type { PerformerUpdateInput } from "../../actors/actorShared.ts";
import type { ZapChassisHandles } from "./zapChassisAndLcd.ts";

type SampleCb = (
  u: number,
  rot: (node: string, x: number, y: number, z: number) => void,
  pos: (node: string, x: number, y: number, z: number) => void,
) => void;

function qArr(x: number, y: number, z: number): [number, number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ"));
  return [q.x, q.y, q.z, q.w];
}

function buildClip(name: string, duration: number, steps: number, fn: SampleCb): THREE.AnimationClip {
  const times = Array.from({ length: steps + 1 }, (_, i) => (duration * i) / steps);
  const quats = new Map<string, number[]>();
  const poss = new Map<string, number[]>();

  for (let i = 0; i <= steps; i += 1) {
    const u = i === steps ? 0 : i / steps;
    fn(
      u,
      (node, x, y, z) => {
        const arr = quats.get(node) ?? [];
        arr.push(...qArr(x, y, z));
        quats.set(node, arr);
      },
      (node, x, y, z) => {
        const arr = poss.get(node) ?? [];
        arr.push(x, y, z);
        poss.set(node, arr);
      },
    );
  }

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [node, vals] of quats) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, vals));
  }
  for (const [node, vals] of poss) {
    tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, times, vals));
  }
  return new THREE.AnimationClip(name, duration, tracks);
}

function smoothWindow(u: number, a: number, b: number, c: number, d: number): number {
  if (u <= a || u >= d) return 0;
  if (u < b) return THREE.MathUtils.smoothstep(u, a, b);
  if (u <= c) return 1;
  return 1 - THREE.MathUtils.smoothstep(u, c, d);
}

export function createZapAnimationClips(): THREE.AnimationClip[] {
  const idle = buildClip("idle", 3.2, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    pos("PelvisBone", 0, 0.24 + 0.004 * Math.sin(p), 0);
    rot("CabinetBone", 0.02 * Math.sin(p), 0.04 * Math.sin(p * 0.5), 0.015 * Math.cos(p));
    rot("ShoulderLBone", 0.05 * Math.sin(p), 0, -0.12 + 0.04 * Math.sin(p));
    rot("ShoulderRBone", -0.05 * Math.sin(p), 0, 0.12 - 0.04 * Math.sin(p));
    rot("ForearmLBone", -0.18, 0, 0.08);
    rot("ForearmRBone", -0.18, 0, -0.08);
    rot("BatteryDoorBone", 0, 0, 0);
    pos("OrangeAaBone", -0.124, 0.225, -0.018);
  });

  const walk = buildClip("walk", 1.0, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const stride = Math.sin(p);
    pos("PelvisBone", 0, 0.24 + 0.014 * Math.abs(stride), 0);
    rot("CabinetBone", 0.06, -0.07 * stride, 0.03 * Math.cos(p));
    rot("HipLBone", 0.44 * stride, 0, 0);
    rot("HipRBone", -0.44 * stride, 0, 0);
    rot("ShinLBone", Math.max(0, -0.52 * Math.cos(p)), 0, 0);
    rot("ShinRBone", Math.max(0, 0.52 * Math.cos(p)), 0, 0);
    rot("ShoulderLBone", -0.42 * stride, 0, -0.1);
    rot("ShoulderRBone", 0.42 * stride, 0, 0.1);
    rot("ForearmLBone", -0.28 - 0.12 * stride, 0, 0);
    rot("ForearmRBone", -0.28 + 0.12 * stride, 0, 0);
    rot("BatteryDoorBone", 0, 0, 0);
  });

  const sing = buildClip("sing", 2.0, 32, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const sway = Math.sin(p);
    pos("PelvisBone", 0, 0.24 + 0.01 * (1 - Math.cos(p * 2)), 0);
    rot("CabinetBone", -0.05 + 0.06 * Math.sin(p * 2), 0.1 * sway, 0.05 * sway);
    rot("ShoulderLBone", -0.45 - 0.25 * Math.sin(p), 0.15 * sway, -0.22);
    rot("ForearmLBone", -0.52 + 0.18 * Math.cos(p), 0, 0.14);
    rot("ShoulderRBone", -0.35 + 0.22 * Math.sin(p), -0.12 * sway, 0.22);
    rot("ForearmRBone", -0.44 - 0.15 * Math.cos(p), 0, -0.14);
    rot("BatteryDoorBone", 0, 0, 0);
  });

  const countIn = buildClip("count-in", 2.4, 36, (u, rot, pos) => {
    const cue = smoothWindow(u, 0.1, 0.3, 0.72, 0.92);
    pos("PelvisBone", 0, 0.24 - 0.012 * cue, 0);
    rot("CabinetBone", 0.08 * cue, -0.16 * cue, -0.04 * cue);
    rot("ShoulderLBone", -1.28 * cue, 0.28 * cue, -0.18 * cue);
    rot("ForearmLBone", -0.24 * cue, 0, 0.08 * cue);
    rot("HandLBone", 0.18 * cue, 0, 0);
    rot("ShoulderRBone", 0.15 * cue, 0, 0.42 * cue);
    rot("ForearmRBone", -0.65 * cue, 0, -0.22 * cue);
    rot("BatteryDoorBone", 0, 0, 0);
  });

  const batteryHatch = buildClip("battery-hatch", 2.4, 36, (u, rot, pos) => {
    const pop = smoothWindow(u, 0.12, 0.26, 0.74, 0.92);
    pos("PelvisBone", 0, 0.24 + 0.028 * pop, 0);
    rot("CabinetBone", -0.18 * pop, 0.12 * pop, -0.12 * pop);
    rot("ShoulderLBone", -0.95 * pop, 0.2 * pop, -0.58 * pop);
    rot("ShoulderRBone", -0.95 * pop, -0.2 * pop, 0.58 * pop);
    rot("ForearmLBone", -0.45 * pop, 0, 0);
    rot("ForearmRBone", -0.45 * pop, 0, 0);
    rot("BatteryDoorBone", 0, -1.35 * pop, -0.22 * pop);
    pos("OrangeAaBone", -0.124 - 0.032 * pop, 0.225 + 0.012 * pop, -0.018);
    rot("OrangeAaBone", 0, 0, 0.28 * pop);
  });

  return [idle, walk, sing, countIn, batteryHatch];
}

export function attachZapLiveDriver(root: THREE.Group, handles: ZapChassisHandles): void {
  root.userData.onProceduralFrame = (inp: PerformerUpdateInput) => {
    const clip = (inp.actionClip ?? "").trim().toLowerCase();
    const blinkCycle = (inp.timeSec + inp.phaseIndex * 0.73) % 3.8;
    const blink = blinkCycle > 3.66;
    const wideEyes = clip === "battery-hatch" || clip === "gasp" || clip === "shock" || clip === "surprise";
    const squintEyes = clip === "count-in" || clip === "count" || inp.gagActive;
    const mouthLevel = inp.singing ? Math.max(0.18, inp.level) : inp.mouthOpen ? Math.max(0.25, inp.level) : 0;

    handles.lcd.draw({
      blink,
      wideEyes,
      squintEyes,
      mouthLevel,
      mouthOpen: inp.mouthOpen,
      gagActive: inp.gagActive,
      phase: inp.timeSec,
    });

    const pulse = 0.55 + 0.45 * Math.sin(inp.timeSec * 5.2 + inp.phaseIndex);
    const boost = inp.singing ? 0.65 + inp.level * 1.15 : clip === "count-in" ? 1.35 : 0.3 + pulse * 0.35;
    handles.irDomeMat.emissiveIntensity = boost;
    handles.irCoreMat.color.setRGB(1, 0.16 + 0.22 * Math.min(1, boost * 0.6), 0.1);
  };
}
