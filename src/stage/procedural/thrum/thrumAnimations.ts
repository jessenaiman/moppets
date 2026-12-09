import * as THREE from "three";
import type { PerformerUpdateInput } from "../../actors/actorShared.ts";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { createThrumModel } from "./createThrumModel.ts";
import { thrumPatchReturn } from "./thrumPatchReturn.ts";

function qArr(x: number, y: number, z: number): [number, number, number, number] {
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
  ) => void,
): THREE.AnimationClip {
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

function buildWalkClip(): THREE.AnimationClip {
  return sampleClip("walk", 1.0, 24, (u, rot, pos) => {
    const p = u * Math.PI * 2;
    const s = Math.sin(p);
    pos("PatchBay", 0, 0.012 * Math.abs(s), 0);
    rot("MeterHead", 0.04 * Math.sin(p * 2), -0.06 * s, 0.03 * Math.cos(p));
    rot("ArmLeft", -0.35 * s, 0, -0.14);
    rot("ArmRight", 0.35 * s, 0, 0.14);
    rot("ElbowLeft", -0.32, 0, 0);
    rot("ElbowRight", -0.32, 0, 0);
    rot("ShinLeft", 0.14 * s, 0, 0);
    rot("ShinRight", -0.14 * s, 0, 0);
    rot("TapeReel", 0, 0, u * Math.PI * 2);
  });
}

function buildCountInClip(): THREE.AnimationClip {
  return sampleClip("count-in", 2.0, 24, (u, rot) => {
    const cue = u < 0.15 || u > 0.85 ? 0 : Math.sin(((u - 0.15) / 0.7) * Math.PI);
    rot("MeterHead", -0.08 * cue, -0.1 * cue, 0.04 * cue);
    rot("ArmRight", -0.95 * cue, 0.2 * cue, 0.28 * cue);
    rot("ElbowRight", -0.55 * cue, 0, 0);
    rot("ArmLeft", -0.25 * cue, 0, -0.22);
    rot("NeedleLeft", 0, 0, -0.38 + 0.75 * cue);
    rot("NeedleRight", 0, 0, -0.38 + 0.65 * cue);
    rot("TapeReel", 0, 0, u * Math.PI * 2);
  });
}

function attachThrumLiveDriver(root: THREE.Group): void {
  const needleL = root.getObjectByName("NeedleLeft");
  const needleR = root.getObjectByName("NeedleRight");
  const cableMats: THREE.MeshStandardMaterial[] = [];
  const lampMats: THREE.MeshStandardMaterial[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mat = (obj as THREE.Mesh).material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    const hex = mat.color.getHex();
    if (hex === 0xad4b13 && !cableMats.includes(mat)) {
      cableMats.push(mat);
    } else if (hex === 0xffbc4d && !lampMats.includes(mat)) {
      lampMats.push(mat);
    }
  });

  root.userData.onProceduralFrame = (inp: PerformerUpdateInput) => {
    const energy = inp.singing ? Math.max(0.22, inp.level) : inp.level * 0.6;
    const jitter = 0.08 * Math.sin(inp.timeSec * 19 + inp.phaseIndex);
    const angleL = -0.38 + Math.min(0.88, energy * 0.92 + jitter * energy);
    const angleR = -0.38 + Math.min(0.88, energy * 0.84 - jitter * energy);
    if (needleL) needleL.rotation.z = angleL;
    if (needleR) needleR.rotation.z = angleR;

    const pulse = 0.35 + energy * 1.15 + 0.15 * Math.sin(inp.timeSec * 7.5 + inp.phaseIndex);
    for (const mat of cableMats) {
      mat.emissive.setHex(0xdc5a12);
      mat.emissiveIntensity = inp.singing ? 0.35 + energy * 0.95 : 0.12;
    }
    for (const mat of lampMats) {
      mat.emissiveIntensity = pulse;
    }
  };
}

/**
 * Wraps `createThrumModel` with the 5-clip animation suite (`idle`, `walk`, `sing`,
 * `count-in`, `tape-echo-loop`) and attaches `userData.onProceduralFrame` to deflect
 * Thrum's dual VU needles and pulse the orange head-to-chest tape return loop.
 */
export function createAnimatedThrumModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = createThrumModel(options);
  const baseByName = new Map(root.animations.map((c) => [c.name, c]));

  const idle = baseByName.get("idle") ?? thrumPatchReturn();
  const sing = baseByName.get("sing") ?? idle;
  const baseEcho = baseByName.get("patch-return") ?? thrumPatchReturn();
  const tapeEchoLoop = new THREE.AnimationClip("tape-echo-loop", baseEcho.duration, baseEcho.tracks);

  root.animations = [idle, buildWalkClip(), sing, buildCountInClip(), tapeEchoLoop];
  attachThrumLiveDriver(root);
  return root;
}
