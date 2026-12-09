/**
 * Shared 60 fps distance-locked walk & CHIMERA vocal/emissive driver for
 * `ProceduralPerformer3D` (new modular rigs + legacy `Watt`/`Click`/`Clank` models).
 */
import * as THREE from "three";
import type { PerformerUpdateInput } from "./actorShared.ts";

interface EmissiveSlot {
  readonly mat: THREE.MeshStandardMaterial;
  readonly baseIntensity: number;
}

interface LegacyLimbSlots {
  readonly hipL: THREE.Object3D | null;
  readonly hipR: THREE.Object3D | null;
  readonly armL: THREE.Object3D | null;
  readonly armR: THREE.Object3D | null;
}

export interface ProceduralVocalWalkState {
  prevX: number;
  prevZ: number;
  prevTimeSec: number;
  distanceAccum: number;
  initialized: boolean;
  legacyEmissives: EmissiveSlot[] | null;
  legacyLimbs: LegacyLimbSlots | null;
}

export interface WalkStepResult {
  readonly walking: boolean;
  readonly walkTimeSec: number;
  readonly useLegacyStride: boolean;
}

export function createProceduralVocalWalkState(): ProceduralVocalWalkState {
  return {
    prevX: 0,
    prevZ: 0,
    prevTimeSec: 0,
    distanceAccum: 0,
    initialized: false,
    legacyEmissives: null,
    legacyLimbs: null,
  };
}

function findFirstBone(root: THREE.Object3D, names: readonly string[]): THREE.Object3D | null {
  for (const name of names) {
    const found = root.getObjectByName(name);
    if (found) return found;
  }
  return null;
}

function collectLegacyEmissives(root: THREE.Object3D): EmissiveSlot[] {
  const slots: EmissiveSlot[] = [];
  const seen = new Set<THREE.Material>();
  const namePattern = /led|screen|eye|tube|meter|crt|mouth|lamp|bulb|visor/i;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (!std.emissive) continue;
      const hasEmissive = std.emissiveIntensity > 0.05 && std.emissive.getHex() !== 0;
      if (hasEmissive || namePattern.test(mesh.name)) {
        seen.add(m);
        slots.push({ mat: std, baseIntensity: Math.max(0.4, std.emissiveIntensity || 1) });
      }
    }
  });
  return slots;
}

export function stepProceduralWalkState(
  state: ProceduralVocalWalkState,
  root: THREE.Object3D,
  inp: PerformerUpdateInput,
  hasWalkClip: boolean,
  isInteractive: boolean,
): WalkStepResult {
  if (!state.initialized) {
    state.prevX = inp.x;
    state.prevZ = inp.z;
    state.prevTimeSec = inp.timeSec;
    state.initialized = true;
    return { walking: false, walkTimeSec: 0, useLegacyStride: false };
  }

  const dt = inp.timeSec - state.prevTimeSec;
  const dist = Math.hypot(inp.x - state.prevX, inp.z - state.prevZ);
  state.prevX = inp.x;
  state.prevZ = inp.z;
  state.prevTimeSec = inp.timeSec;

  const validDt = dt > 0.0005 && dt < 0.35;
  const speed = validDt ? dist / dt : 0;
  if (validDt && dist < 1.2) {
    state.distanceAccum += dist;
  }

  const walking = !isInteractive && speed > 0.08;
  const strideM = typeof root.userData.strideLengthM === "number" ? root.userData.strideLengthM : 0.56;
  const walkTimeSec = state.distanceAccum / Math.max(0.2, strideM);
  return { walking, walkTimeSec, useLegacyStride: walking && !hasWalkClip };
}

export function applyLegacyWalkStride(
  state: ProceduralVocalWalkState,
  root: THREE.Object3D,
  walkTimeSec: number,
  active: boolean,
): void {
  if (!active) return;
  if (!state.legacyLimbs) {
    state.legacyLimbs = {
      hipL: findFirstBone(root, ["HipLBone", "ThighLeft", "HipLeft", "LegLeft"]),
      hipR: findFirstBone(root, ["HipRBone", "ThighRight", "HipRight", "LegRight"]),
      armL: findFirstBone(root, ["ShoulderLBone", "ArmLeft", "ShoulderLeft", "UpperArmLeft"]),
      armR: findFirstBone(root, ["ShoulderRBone", "ArmRight", "ShoulderRight", "UpperArmRight"]),
    };
  }
  const s = Math.sin(walkTimeSec * Math.PI * 2);
  const { hipL, hipR, armL, armR } = state.legacyLimbs;
  if (hipL) hipL.rotation.x += s * 0.34;
  if (hipR) hipR.rotation.x -= s * 0.34;
  if (armL) armL.rotation.x -= s * 0.26;
  if (armR) armR.rotation.x += s * 0.26;
}

export function driveProceduralVocalAndEmissives(
  state: ProceduralVocalWalkState,
  root: THREE.Object3D,
  inp: PerformerUpdateInput,
): void {
  const hook = root.userData.onProceduralFrame as ((i: PerformerUpdateInput) => void) | undefined;
  if (typeof hook === "function") {
    hook(inp);
    return;
  }

  if (!state.legacyEmissives) {
    state.legacyEmissives = collectLegacyEmissives(root);
  }
  const vocalBoost = inp.singing ? 0.35 + inp.level * 0.85 : inp.mouthOpen ? 0.28 : inp.level * 0.3;
  const beatPulse = (0.5 + 0.5 * Math.sin(inp.beat * Math.PI * 2)) * (inp.performing ? 0.18 : 0.04);
  for (const slot of state.legacyEmissives) {
    slot.mat.emissiveIntensity = slot.baseIntensity * (0.72 + vocalBoost + beatPulse);
  }
}
