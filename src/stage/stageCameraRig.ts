import * as THREE from "three";
import type { CinemaCameraCue, Piece } from "../choir/musicTypes.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import type { RideContext } from "./cardboardHorseBg.ts";

interface CameraTargetPose {
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly lookX: number;
  readonly lookY: number;
  readonly lookZ?: number;
}

export interface StageCameraRig {
  readonly update: (
    camera: THREE.PerspectiveCamera,
    piece: Piece,
    actorPos: ReadonlyMap<string, THREE.Vector3>,
    actorHeights: ReadonlyMap<string, number>,
    castCount: number,
    ctx: RideContext,
    bgCue: CameraTargetPose | undefined,
    isPlaying: boolean,
    isElevated?: boolean,
  ) => void;
  readonly reset: () => void;
  readonly getActivePreset: () => string;
}

const HANDOFF_SEC = 0.42;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function findActiveCameraCue(piece: Piece, beat: number): CinemaCameraCue | null {
  const cues = piece.cameraCues;
  if (!cues?.length) return null;
  let active: CinemaCameraCue | null = null;
  for (const c of cues) {
    if (c.beat <= beat + 0.01 && beat < c.beat + Math.max(0.5, c.beats)) {
      active = c;
    }
  }
  return active;
}

function defaultWidePose(aspect: number, fovDeg: number, castCount: number, bgCue?: CameraTargetPose): CameraTargetPose {
  if (bgCue) return { ...bgCue, lookZ: bgCue.lookZ ?? 0 };
  const edgeAtBack = castCount >= 7 ? 5.25 : castCount >= 4 ? 4.85 : 3.25;
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = edgeAtBack / Math.max(0.28, vHalfTan * aspect) - 1.75;
  const dist = Math.min(12.2, Math.max(6.2, fitDist));
  const camY = 1.48 + Math.max(0, dist - 6.2) * 0.05;
  return { posX: 0, posY: camY, posZ: dist, lookX: 0, lookY: 1.38, lookZ: -0.15 };
}

function computeShotPose(
  cue: CinemaCameraCue,
  aspect: number,
  fovDeg: number,
  actorPos: ReadonlyMap<string, THREE.Vector3>,
  actorHeights: ReadonlyMap<string, number>,
  wide: CameraTargetPose,
  isElevated: boolean,
  sectionName: string,
): CameraTargetPose {
  if (cue.preset === "wide") return wide;
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const hHalfTan = Math.max(0.24, vHalfTan * aspect);
  const primaryId = canonicalCastId(cue.focus?.[0] ?? cue.who ?? "");
  const primary = actorPos.get(primaryId);
  if (!primary) return wide;
  const h = actorHeights.get(primaryId) ?? 1.08;
  const groundRef = isElevated ? primary.y : 0;
  const jumpDelta = isElevated ? 0 : primary.y;
  const isHornBreak = isElevated && /horn/i.test(sectionName);
  const shareHorn = isHornBreak && primary.x >= -0.35;

  if (cue.preset === "two-shot") {
    const secondId = canonicalCastId(cue.focus?.[1] ?? "");
    const second = actorPos.get(secondId) ?? primary;
    const midX = (primary.x + second.x) * 0.5;
    const baseTwoY = isElevated ? (primary.y + second.y) * 0.5 : 0;
    const midZ = (primary.z + second.z) * 0.5;
    const spanX = Math.max(1.1, Math.abs(second.x - primary.x) + (isElevated ? 1.85 : 1.55));
    const dist = clamp((spanX * 0.5) / hHalfTan, isElevated ? 4.35 : 3.85, 8.8);
    return {
      posX: midX,
      posY: baseTwoY + (isElevated ? 1.24 : 1.18) + Math.min(0.28, dist * 0.025),
      posZ: midZ + dist,
      lookX: midX,
      lookY: baseTwoY + (isElevated ? 0.98 : 0.96),
      lookZ: midZ,
    };
  }
  if (cue.preset === "low-angle") {
    const dist = clamp(h * 3.1, 3.35, 5.2);
    const sideX = primary.x < 0 ? 0.34 : -0.34;
    return { posX: primary.x + sideX, posY: groundRef + 0.44, posZ: primary.z + dist, lookX: primary.x, lookY: groundRef + 0.92 + jumpDelta * 0.45, lookZ: primary.z };
  }
  if (cue.preset === "reaction") {
    const dist = shareHorn ? clamp(h * 3.25, 3.8, 4.6) : clamp(h * 2.95, 3.5, 5.4);
    const sideX = primary.x < 0 ? 0.65 : -0.65;
    const lookBiasX = shareHorn ? 0.38 : 0;
    return { posX: primary.x + sideX + lookBiasX * 0.35, posY: groundRef + h * 0.86 + 0.16, posZ: primary.z + dist, lookX: primary.x + lookBiasX, lookY: groundRef + h * 0.62, lookZ: primary.z };
  }
  // closeup
  const dist = shareHorn ? clamp((h * 1.12) / vHalfTan, 3.8, 4.6) : clamp((h * 0.98) / vHalfTan, 3.05, 5.1);
  const sideX = primary.x < -0.5 ? 0.24 : primary.x > 0.5 ? -0.24 : 0.14;
  const lookBiasX = shareHorn ? 0.38 : 0;
  return { posX: primary.x + sideX + lookBiasX * 0.35, posY: groundRef + h * 0.78 + 0.18, posZ: primary.z + dist, lookX: primary.x + lookBiasX, lookY: groundRef + h * 0.6 + jumpDelta * 0.25, lookZ: primary.z };
}

/**
 * Authored cinema camera rig driven by `.song` `cameraCues` (`wide`, `two-shot`, `closeup`, `reaction`, `low-angle`).
 * Uses a single lerp/slerp handoff on shot transitions and cuts cleanly when seeking across timeline boundaries.
 */
export function createStageCameraRig(): StageCameraRig {
  let activeCueKey = "", activePreset = "wide", lastBeat = -1, lastPieceTitle = "", transT = 1;
  const startPos = new THREE.Vector3(), startQuat = new THREE.Quaternion();
  const targetPos = new THREE.Vector3(), targetLook = new THREE.Vector3(), targetQuat = new THREE.Quaternion();
  const probeCam = new THREE.PerspectiveCamera();

  const writePose = (pose: CameraTargetPose, camera: THREE.PerspectiveCamera) => {
    targetPos.set(pose.posX, pose.posY, pose.posZ);
    targetLook.set(pose.lookX, pose.lookY, pose.lookZ ?? 0);
    probeCam.position.copy(targetPos); probeCam.up.copy(camera.up); probeCam.lookAt(targetLook);
    targetQuat.copy(probeCam.quaternion);
  };

  return {
    reset() { activeCueKey = ""; activePreset = "wide"; lastBeat = -1; lastPieceTitle = ""; transT = 1; },
    getActivePreset: () => activePreset,
    update(camera, piece, actorPos, actorHeights, castCount, ctx, bgCue, isPlaying, isElevated = false) {
      const wide = defaultWidePose(camera.aspect, camera.fov, castCount, bgCue);
      const cue = ctx.active ? findActiveCameraCue(piece, ctx.beat) : null;
      activePreset = cue?.preset ?? "wide";
      const key = cue ? `${cue.beat}:${cue.preset}:${cue.who ?? ""}:${(cue.focus ?? []).join(",")}` : "wide";
      const target = cue ? computeShotPose(cue, camera.aspect, camera.fov, actorPos, actorHeights, wide, isElevated, ctx.sectionName) : wide;
      writePose(target, camera);

      const jumped = piece.title !== lastPieceTitle || Math.abs(ctx.beat - lastBeat) > 1.5 || lastBeat < 0;
      lastPieceTitle = piece.title;
      lastBeat = ctx.beat;

      if (jumped || !isPlaying || !activeCueKey) {
        camera.position.copy(targetPos);
        camera.quaternion.copy(targetQuat);
        activeCueKey = key;
        transT = 1;
        return;
      }
      if (key !== activeCueKey) {
        startPos.copy(camera.position);
        startQuat.copy(camera.quaternion);
        activeCueKey = key;
        transT = 0;
      }
      if (transT < 1) {
        transT = Math.min(1, transT + Math.min(0.05, Math.max(0, ctx.dt)) / HANDOFF_SEC);
        const eased = 1 - Math.pow(1 - transT, 1.8);
        camera.position.lerpVectors(startPos, targetPos, eased);
        camera.quaternion.slerpQuaternions(startQuat, targetQuat, eased);
        return;
      }
      camera.position.copy(targetPos);
      camera.quaternion.copy(targetQuat);
    },
  };
}
