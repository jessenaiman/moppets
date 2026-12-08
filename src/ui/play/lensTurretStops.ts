/**
 * Unified 4-stop Rotary Lens Turret & 5-stop Tungsten Light Dimmer constants (`moppet-choir-6rf`).
 * Merges Caretaker 690 DU / Moppet 1x / Tabletop / Double 2.5x Dolly into one physical turret.
 */
import { playStudioController } from "../../play/playStudioController.ts";
import type { CinemaCameraRigMode, CinemaLightingPresetId } from "../../play/playStudioTypes.ts";
import { selectV8DirectorPreset, type V8DirectorPresetId } from "../../stage/v8DirectorCameraAndMarker.ts";

export type LensTurretStopId = "wide" | "moppet" | "tabletop" | "dolly";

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
    shortLabel: "35mm",
    label: "Wide · Caretaker POV (690 DU · 1.75m)",
    angleDeg: -54,
    cameraRigMode: "director-follow",
    directorPresetId: "caretaker-pov",
    castScaleMode: "2.5x",
  },
  {
    id: "moppet",
    shortLabel: "50mm 1x",
    label: "Moppet Eye (100 DU · 0.254m · 1x)",
    angleDeg: -18,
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

export function resolveActiveLensStop(
  cameraRigMode: CinemaCameraRigMode,
  directorPresetId?: V8DirectorPresetId,
  castScaleMode?: "auto" | "1x" | "2.5x",
): LensTurretStopId {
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
