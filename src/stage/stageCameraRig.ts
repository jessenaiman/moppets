import * as THREE from "three";
import type { Piece } from "../choir/musicTypes.ts";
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

function defaultWidePose(aspect: number, fovDeg: number, castCount: number, bgCue?: CameraTargetPose): CameraTargetPose {
  if (bgCue) return { ...bgCue, lookZ: bgCue.lookZ ?? 0 };
  const edgeAtBack = castCount >= 7 ? 5.25 : castCount >= 4 ? 4.85 : 3.25;
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = edgeAtBack / Math.max(0.28, vHalfTan * aspect) - 1.75;
  const dist = Math.min(12.2, Math.max(6.2, fitDist));
  const camY = 1.48 + Math.max(0, dist - 6.2) * 0.05;
  return { posX: 0, posY: camY, posZ: dist, lookX: 0, lookY: 1.38, lookZ: -0.15 };
}

/**
 * Locked wide stage camera rig for `moppet-choir`.
 * Camera simulation (cuts, zooms, closeups, two-shots, pans) is intentionally disabled here;
 * `.song` `cameraCues` remain exported via `exportActions.ts` and `exportStageLayoutGltf.ts`
 * for downstream cinematography tools (Godot, Blender, EffectCraft, FilmCraft).
 */
export function createStageCameraRig(): StageCameraRig {
  const targetPos = new THREE.Vector3();
  const targetLook = new THREE.Vector3();

  return {
    reset() {
      // Fixed wide camera holds no transition state.
    },
    getActivePreset: () => "wide",
    update(camera, _piece, _actorPos, _actorHeights, castCount, _ctx, bgCue) {
      const wide = defaultWidePose(camera.aspect, camera.fov, castCount, bgCue);
      targetPos.set(wide.posX, wide.posY, wide.posZ);
      targetLook.set(wide.lookX, wide.lookY, wide.lookZ ?? 0);
      camera.position.copy(targetPos);
      camera.lookAt(targetLook);
    },
  };
}
