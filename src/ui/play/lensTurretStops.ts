/**
 * Unified 4-stop Rotary Lens Turret & 5-stop Tungsten Light Dimmer constants (`moppet-choir-6rf`).
 * Merges Caretaker 690 DU / Moppet 1x / Tabletop / Double 2.5x Dolly into one physical turret.
 */
import { playStudioController } from "../../play/playStudioController.ts";
import type { CinemaCameraRigMode, CinemaLightingPresetId, PlayerRigMode } from "../../play/playStudioTypes.ts";
import { selectV8DirectorPreset, type V8DirectorPresetId } from "../../stage/v8DirectorCameraAndMarker.ts";

export type LensTurretStopId = "wide" | "free" | "moppet" | "tabletop" | "dolly";

export interface LensTurretStopSpec {
  readonly id: LensTurretStopId;
  readonly shortLabel: string;
  readonly label: string;
  readonly angleDeg: number;
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly directorPresetId: V8DirectorPresetId | null;
  readonly castScaleMode: "auto" | "1x" | "2.5x";
}

export const LENS_TURRET_STOPS: readonly LensTurretStopSpec[] = [
  {
    id: "wide",
    shortLabel: "Walk",
    label: "Walk Character · Three.js Orbit (Q/E Turn, Drag Orbit)",
    angleDeg: -54,
    cameraRigMode: "director-follow",
    directorPresetId: "caretaker-pov",
    castScaleMode: "2.5x",
  },
  {
    id: "free",
    shortLabel: "Free Cam",
    label: "Free Camera · Fly & Orbit Anywhere Across Studio 404 (C)",
    angleDeg: -28,
    cameraRigMode: "free-cam",
    directorPresetId: null,
    castScaleMode: "2.5x",
  },
  {
    id: "moppet",
    shortLabel: "1x Eye",
    label: "Moppet Eye (100 DU · 0.254m · 1x)",
    angleDeg: -4,
    cameraRigMode: "moppet-eye",
    directorPresetId: "moppet-1x",
    castScaleMode: "1x",
  },
  {
    id: "tabletop",
    shortLabel: "Top",
    label: "Tabletop Cutaway Overview",
    angleDeg: 18,
    cameraRigMode: "tabletop-overview",
    directorPresetId: null,
    castScaleMode: "2.5x",
  },
  {
    id: "dolly",
    shortLabel: "42mm",
    label: "Stage Double 2.5x · Cinema Dolly (0.635m)",
    angleDeg: 54,
    cameraRigMode: "cinema-dolly",
    directorPresetId: "stage-double-25x",
    castScaleMode: "2.5x",
  },
];

export const LIGHT_DIMMER_KEYS: readonly CinemaLightingPresetId[] = [
  "daylight",
  "golden-hour",
  "blue-hour",
  "night-stage",
  "blackout-hold",
];

export const TIER_STOPS: readonly { readonly id: PlayerRigMode; readonly shortLabel: string; readonly label: string }[] = [
  { id: "papercraft", shortLabel: "Paper", label: "2D Papercraft [T]" },
  { id: "procedural-3d", shortLabel: "Code 3D", label: "3D Code [img2threejs] [T]" },
  { id: "blender-glb", shortLabel: "Blender", label: "3D Blender GLB [T]" },
];

export function resolveActiveLensStop(
  cameraRigMode: CinemaCameraRigMode,
  directorPresetId?: V8DirectorPresetId,
  castScaleMode?: "auto" | "1x" | "2.5x",
): LensTurretStopId {
  if (cameraRigMode === "free-cam") return "free";
  if (cameraRigMode === "tabletop-overview") return "tabletop";
  if (cameraRigMode === "moppet-eye" || castScaleMode === "1x" || directorPresetId === "moppet-1x") return "moppet";
  if (cameraRigMode === "cinema-dolly" || directorPresetId === "stage-double-25x") return "dolly";
  return "wide";
}

export function applyLensTurretStop(stopId: LensTurretStopId): LensTurretStopSpec {
  const stop = LENS_TURRET_STOPS.find((s) => s.id === stopId) ?? LENS_TURRET_STOPS[0];
  if (!stop) throw new Error(`Missing lens stop ${stopId}`);
  if (stop.directorPresetId) {
    selectV8DirectorPreset(stop.directorPresetId);
  } else {
    playStudioController.dispatch({ type: "setCameraRigMode", mode: stop.cameraRigMode });
    playStudioController.dispatch({ type: "setCastScaleMode", mode: stop.castScaleMode });
  }
  return stop;
}

export function cycleLensTurretStop(currentStop: LensTurretStopId): LensTurretStopId {
  const idx = LENS_TURRET_STOPS.findIndex((s) => s.id === currentStop);
  const next = LENS_TURRET_STOPS[(idx + 1) % LENS_TURRET_STOPS.length] ?? LENS_TURRET_STOPS[0];
  if (!next) return currentStop;
  applyLensTurretStop(next.id);
  return next.id;
}
