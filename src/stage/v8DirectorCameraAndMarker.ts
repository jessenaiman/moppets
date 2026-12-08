/**
 * Studio 404 v8-rooms Director Camera Rig & Set-Stage Recording Anchor (`moppet-choir-b8n.12`).
 * Calibrates Caretaker POV (690 DU = 1.7526 m) vs Moppet 1x (100 DU = 0.254 m) &
 * Stage Double 2.5x (0.635 m) normal-lens presets (35–50 mm eq) + [G] recording marker.
 */
import { playStudioController } from "../play/playStudioController.ts";
import type { CinemaCameraRigMode, PlayStudioState } from "../play/playStudioTypes.ts";
import type { StageWorldId } from "./stageWorlds.ts";
import { duToMeters } from "./worlds/studio404DuMap.ts";
import { getStudio404V8RoomSpec, getV8ZoneIdForWorld } from "./worlds/v8RoomRegistry.ts";

export type V8DirectorPresetId = "caretaker-pov" | "moppet-1x" | "stage-double-25x";

export interface V8DirectorCameraPreset {
  readonly id: V8DirectorPresetId; readonly label: string; readonly shortLabel: string;
  readonly referenceDu: number; readonly referenceHeightM: number; readonly eyeHeightM: number;
  readonly focalMm: number; readonly fovDeg: number; readonly nearM: number; readonly farM: number;
  readonly standoffDistM: number; readonly cameraRigMode: CinemaCameraRigMode;
  readonly castScaleMode: "auto" | "1x" | "2.5x";
}

export interface V8SetStageMarker {
  readonly id: string; readonly zoneId: string; readonly worldId: StageWorldId;
  readonly presetId: V8DirectorPresetId; readonly position: readonly [number, number, number];
  readonly facingYawRad: number; readonly eyeHeightM: number; readonly fovDeg: number;
  readonly focalMm: number; readonly createdAtIso: string;
}

export interface V8DirectorRigSnapshot {
  readonly presetId: V8DirectorPresetId;
  readonly preset: V8DirectorCameraPreset;
  readonly marker: V8SetStageMarker | null;
  readonly markerCount: number;
}

export interface V8DirectorCameraPose {
  readonly presetId: V8DirectorPresetId;
  readonly zoneId: string;
  readonly eyePosition: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly fovDeg: number;
  readonly nearM: number;
  readonly farM: number;
}

export const round3 = (n: number): number => Number((Number.isFinite(n) ? n : 0).toFixed(3));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const focalMmToFovDeg = (mm: number): number => Number(((2 * Math.atan(24 / (2 * mm)) * 180) / Math.PI).toFixed(2));

const makePreset = (
  id: V8DirectorPresetId, label: string, shortLabel: string, referenceDu: number,
  eyeHeightM: number, focalMm: number, nearM: number, farM: number, standoffDistM: number,
  cameraRigMode: CinemaCameraRigMode, castScaleMode: "auto" | "1x" | "2.5x",
): V8DirectorCameraPreset => ({
  id, label, shortLabel, referenceDu, referenceHeightM: Number(duToMeters(referenceDu).toFixed(4)),
  eyeHeightM, focalMm, fovDeg: focalMmToFovDeg(focalMm), nearM, farM, standoffDistM, cameraRigMode, castScaleMode,
});

export const V8_DIRECTOR_PRESETS: Readonly<Record<V8DirectorPresetId, V8DirectorCameraPreset>> = {
  "caretaker-pov": makePreset("caretaker-pov", "Caretaker POV (690 DU · 1.75m)", "Caretaker 690", 690, 1.62, 35, 0.1, 180, 2.6, "director-follow", "2.5x"),
  "moppet-1x": makePreset("moppet-1x", "Moppet 1x (100 DU · 0.254m)", "Moppet 1x", 100, 0.22, 50, 0.03, 120, 1.25, "moppet-eye", "1x"),
  "stage-double-25x": makePreset("stage-double-25x", "Stage Double 2.5x (250 DU · 0.635m)", "Double 2.5x", 250, 0.54, 42, 0.05, 150, 1.9, "cinema-dolly", "2.5x"),
};

export const V8_DIRECTOR_PRESET_ORDER: readonly V8DirectorPresetId[] = ["caretaker-pov", "moppet-1x", "stage-double-25x"];

let activePresetId: V8DirectorPresetId = "caretaker-pov";
let activeMarker: V8SetStageMarker | null = null;
let markerSeq = 0;
const listeners = new Set<(snap: V8DirectorRigSnapshot) => void>();

export function isTextInputTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || Boolean(el.isContentEditable);
}

export function getV8DirectorPreset(presetId: V8DirectorPresetId = activePresetId): V8DirectorCameraPreset {
  return V8_DIRECTOR_PRESETS[presetId];
}

export function getV8DirectorSnapshot(): V8DirectorRigSnapshot {
  return { presetId: activePresetId, preset: V8_DIRECTOR_PRESETS[activePresetId], marker: activeMarker, markerCount: markerSeq };
}

function publishRigState(): void {
  const snap = getV8DirectorSnapshot();
  if (typeof window !== "undefined") {
    (window as unknown as { __V8_DIRECTOR_RIG__?: V8DirectorRigSnapshot }).__V8_DIRECTOR_RIG__ = snap;
  }
  for (const listener of listeners) listener(snap);
}

export function subscribeV8DirectorRig(listener: (snap: V8DirectorRigSnapshot) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function selectV8DirectorPreset(presetId: V8DirectorPresetId): V8DirectorCameraPreset {
  activePresetId = presetId;
  const preset = V8_DIRECTOR_PRESETS[presetId];
  playStudioController.dispatch({ type: "setCameraRigMode", mode: preset.cameraRigMode });
  playStudioController.dispatch({ type: "setCastScaleMode", mode: preset.castScaleMode });
  publishRigState();
  return preset;
}

export function dropV8SetStageMarker(state: PlayStudioState = playStudioController.getState()): V8SetStageMarker {
  const preset = V8_DIRECTOR_PRESETS[activePresetId];
  const zoneId = getV8ZoneIdForWorld(state.locationId) ?? state.activeSpaceId ?? state.locationId;
  markerSeq += 1;
  activeMarker = {
    id: `v8-stage-${zoneId.toLowerCase()}-${markerSeq}`,
    zoneId, worldId: state.locationId, presetId: activePresetId,
    position: [round3(state.leader.x), round3(state.leader.y), round3(state.leader.z)],
    facingYawRad: round3(state.leader.facingYaw),
    eyeHeightM: preset.eyeHeightM, fovDeg: preset.fovDeg, focalMm: preset.focalMm,
    createdAtIso: new Date().toISOString(),
  };
  publishRigState();
  return activeMarker;
}

export function clearV8SetStageMarker(): void {
  activeMarker = null;
  publishRigState();
}

export function computeV8DirectorCameraPose(
  worldId: StageWorldId, targetX: number, targetY: number, targetZ: number,
  facingYawRad: number, presetId: V8DirectorPresetId = activePresetId,
): V8DirectorCameraPose {
  const preset = V8_DIRECTOR_PRESETS[presetId];
  const spec = getStudio404V8RoomSpec(worldId);
  const rawX = targetX - Math.sin(facingYawRad) * preset.standoffDistM;
  const rawZ = targetZ + Math.cos(facingYawRad) * preset.standoffDistM;
  const eyeX = spec ? clamp(rawX, spec.walkBounds.minX - 0.5, spec.walkBounds.maxX + 0.5) : rawX;
  const eyeZ = spec ? clamp(rawZ, spec.walkBounds.minZ - 0.5, spec.walkBounds.maxZ + 0.5) : rawZ;
  const eyeY = targetY + preset.eyeHeightM;
  return {
    presetId, zoneId: getV8ZoneIdForWorld(worldId) ?? worldId,
    eyePosition: [round3(eyeX), round3(eyeY), round3(eyeZ)],
    lookAt: [round3(targetX), round3(targetY + preset.eyeHeightM * 0.65), round3(targetZ)],
    fovDeg: preset.fovDeg, nearM: preset.nearM, farM: preset.farM,
  };
}

export function mountWindowCaptureKey(
  code: string, onTrigger: () => void, clearGlobalKey?: string,
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target) || e.code !== code) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    onTrigger();
  };
  window.addEventListener("keydown", onKeyDown, { capture: true });
  return () => {
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    if (clearGlobalKey && typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>)[clearGlobalKey] = undefined;
    }
  };
}

export function mountV8DirectorMarkerHook(onDrop?: (marker: V8SetStageMarker) => void): () => void {
  publishRigState();
  return mountWindowCaptureKey("KeyG", () => onDrop?.(dropV8SetStageMarker()), "__V8_DIRECTOR_RIG__");
}
