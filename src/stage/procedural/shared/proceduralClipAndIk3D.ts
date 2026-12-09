/**
 * Shared 3D Procedural Clip Sampler & Analytical Two-Bone Arm IK Solver (`moppet-choir-e9b.5`).
 * Zero-NaN cosine-law IK grounded on Three.js `-Y` hanging-limb conventions.
 */
import * as THREE from "three";

export type Vec3Tuple = readonly [number, number, number];
export type ProceduralClipSampler = (
  u: number,
  rot: (node: string, x: number, y: number, z: number) => void,
  pos: (node: string, x: number, y: number, z: number) => void,
  scl: (node: string, s: number) => void,
) => void;

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "XYZ");
const _m = new THREE.Matrix4();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _right = new THREE.Vector3();
const _out = new THREE.Vector3();
const _upper = new THREE.Vector3();
const _fore = new THREE.Vector3();
const _localY = new THREE.Vector3();
const _localZ = new THREE.Vector3();
const _sq = new THREE.Quaternion();
const _fq = new THREE.Quaternion();
const _down = new THREE.Vector3(0, -1, 0);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function quatFromEuler(x: number, y: number, z: number): [number, number, number, number] {
  _q.setFromEuler(_e.set(x, y, z, "XYZ"));
  return [_q.x, _q.y, _q.z, _q.w];
}

export function sampleProceduralClip(
  name: string,
  duration: number,
  steps: number,
  fn: ProceduralClipSampler,
): THREE.AnimationClip {
  const safeSteps = Math.max(1, Math.round(steps));
  const safeDur = Math.max(0.05, duration);
  const times = Array.from({ length: safeSteps + 1 }, (_, i) => (safeDur * i) / safeSteps);
  const quats = new Map<string, number[]>();
  const poss = new Map<string, number[]>();
  const scls = new Map<string, number[]>();

  const pushVals = (map: Map<string, number[]>, node: string, vals: readonly number[]) => {
    const arr = map.get(node) ?? [];
    arr.push(...vals);
    map.set(node, arr);
  };

  for (let i = 0; i <= safeSteps; i += 1) {
    const u = i === safeSteps ? 0 : i / safeSteps;
    fn(
      u,
      (node, x, y, z) => pushVals(quats, node, quatFromEuler(x, y, z)),
      (node, x, y, z) => pushVals(poss, node, [x, y, z]),
      (node, s) => pushVals(scls, node, [s, s, s]),
    );
  }

  const tracks: THREE.KeyframeTrack[] = [];
  for (const [node, vals] of quats) tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, vals));
  for (const [node, vals] of poss) tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, times, vals));
  for (const [node, vals] of scls) tracks.push(new THREE.VectorKeyframeTrack(`${node}.scale`, times, vals));
  return new THREE.AnimationClip(name, safeDur, tracks);
}

export function solveTwoBoneArmIk3D(
  shoulderOrigin: Vec3Tuple,
  targetPos: Vec3Tuple,
  upperLen: number,
  foreLen: number,
  elbowBendSign: 1 | -1 = 1,
): { readonly shoulderEuler: [number, number, number]; readonly forearmEuler: [number, number, number] } {
  const uLen = Math.max(1e-4, upperLen);
  const fLen = Math.max(1e-4, foreLen);
  const total = uLen + fLen;

  _dir.set(targetPos[0] - shoulderOrigin[0], targetPos[1] - shoulderOrigin[1], targetPos[2] - shoulderOrigin[2]);
  const rawDist = _dir.length();
  if (rawDist > 1e-6) _dir.multiplyScalar(1 / rawDist);
  else _dir.copy(_down);

  const d = clamp(rawDist, 0.08 * total, 0.995 * total);
  const cosAlpha = clamp((uLen * uLen + d * d - fLen * fLen) / (2 * uLen * d), -1, 1);
  const alpha = Math.acos(cosAlpha);

  _pole.set(0, -0.35, -elbowBendSign);
  _right.crossVectors(_dir, _pole);
  if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0);
  _right.normalize();

  _out.crossVectors(_right, _dir).normalize();
  _upper.copy(_dir).multiplyScalar(Math.cos(alpha)).addScaledVector(_out, Math.sin(alpha)).normalize();
  _fore.copy(_dir).multiplyScalar(d).addScaledVector(_upper, -uLen).normalize();

  _localY.copy(_upper).negate();
  _localZ.crossVectors(_right, _localY).normalize();
  _m.makeBasis(_right, _localY, _localZ);
  _sq.setFromRotationMatrix(_m);

  _fore.applyQuaternion(_sq.clone().invert()).normalize();
  _fq.setFromUnitVectors(_down, _fore);

  _e.setFromQuaternion(_sq, "XYZ");
  const shoulderEuler: [number, number, number] = [_e.x, _e.y, _e.z];
  _e.setFromQuaternion(_fq, "XYZ");
  return { shoulderEuler, forearmEuler: [_e.x, _e.y, _e.z] };
}
