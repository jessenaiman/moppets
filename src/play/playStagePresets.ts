/**
 * Pure Static Stage Preset Builder, Camera Shot Framing & Serialization (`S-28` / `D-17` / `D-19`).
 * Zero React, DOM, or Three.js imports (`clean-architecture`).
 */
import { isStageWorldId, STAGE_WORLDS, type StageWorldId } from "../stage/stageWorlds.ts";
import type {
  ActorBlockingMark,
  PlacedPerformanceStage,
  StageCameraShotMap,
  StageCameraShotSpec,
  StageFormationKind,
  StageShotPreset,
} from "./playStudioTypes.ts";

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export const resolveStageShotEnvelope = (
  preset: StageShotPreset,
  radius: number,
): { readonly dist: number; readonly eyeOffsetY: number; readonly lookOffsetY: number; readonly fovDeg: number } => {
  if (preset === "closeup") {
    return {
      dist: Math.max(2.9, radius * 1.48),
      eyeOffsetY: 1.32,
      lookOffsetY: 1.04,
      fovDeg: 29,
    };
  }
  if (preset === "medium") {
    return {
      dist: Math.max(4.7, radius * 2.25),
      eyeOffsetY: 1.54,
      lookOffsetY: 1.18,
      fovDeg: 33,
    };
  }
  return {
    dist: Math.max(8.55, radius * 3.62),
    eyeOffsetY: 1.66,
    lookOffsetY: 1.28,
    fovDeg: 37,
  };
};

const buildSingleShot = (
  preset: StageShotPreset,
  centerX: number,
  centerY: number,
  centerZ: number,
  facingYaw: number,
  radius: number,
): StageCameraShotSpec => {
  const env = resolveStageShotEnvelope(preset, radius);
  const sinF = Math.sin(facingYaw);
  const cosF = Math.cos(facingYaw);
  return {
    eyeX: round3(centerX + sinF * env.dist),
    eyeY: round3(centerY + env.eyeOffsetY),
    eyeZ: round3(centerZ + cosF * env.dist),
    lookX: round3(centerX),
    lookY: round3(centerY + env.lookOffsetY),
    lookZ: round3(centerZ),
    fovDeg: env.fovDeg,
  };
};

/**
 * Computes deterministic Wide / Medium / Close camera framing shots facing a placed stage
 * along `facingYaw` so `?play` shot preview, Stage Editor playback, and 1080p MP4 export match 1:1.
 */
export const computePlacedStageCameraShots = (params: {
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly facingYaw: number;
  readonly radius: number;
}): StageCameraShotMap => ({
  wide: buildSingleShot("wide", params.centerX, params.centerY, params.centerZ, params.facingYaw, params.radius),
  medium: buildSingleShot("medium", params.centerX, params.centerY, params.centerZ, params.facingYaw, params.radius),
  closeup: buildSingleShot("closeup", params.centerX, params.centerY, params.centerZ, params.facingYaw, params.radius),
});

export const buildPlacedPerformanceStage = (params: {
  readonly id: string;
  readonly locationId: StageWorldId;
  readonly label: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly facingYaw: number;
  readonly radius: number;
  readonly formationKind: StageFormationKind;
  readonly shotPreset: StageShotPreset;
  readonly assignedSongId: string;
  readonly actorMarks: readonly ActorBlockingMark[];
  readonly createdAtSec: number;
}): PlacedPerformanceStage => {
  const worldDef = STAGE_WORLDS[params.locationId];
  return {
    id: params.id,
    locationId: params.locationId,
    label: params.label,
    centerX: round3(params.centerX),
    centerY: round3(params.centerY),
    centerZ: round3(params.centerZ),
    facingYaw: round3(params.facingYaw),
    radius: round3(params.radius),
    formationKind: params.formationKind,
    shotPreset: params.shotPreset,
    cameraShots: computePlacedStageCameraShots(params),
    lightingMood: "arena-lit",
    acoustics: { ...worldDef.acoustics },
    assignedSongId: params.assignedSongId,
    actorMarks: params.actorMarks.map((m) => ({
      castId: m.castId,
      x: round3(m.x),
      z: round3(m.z),
      facingYaw: round3(m.facingYaw),
    })),
    createdAtSec: round3(params.createdAtSec),
  };
};

export const serializeSavedStages = (stages: readonly PlacedPerformanceStage[]): string =>
  JSON.stringify({ version: 1, stages });

export const parseSavedStages = (raw: string | null | undefined): PlacedPerformanceStage[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { version?: number; stages?: unknown[] };
    if (!parsed || !Array.isArray(parsed.stages)) return [];
    const out: PlacedPerformanceStage[] = [];
    for (const item of parsed.stages) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Partial<PlacedPerformanceStage>;
      if (
        typeof rec.id !== "string" ||
        !isStageWorldId(rec.locationId) ||
        typeof rec.centerX !== "number" ||
        typeof rec.centerZ !== "number" ||
        typeof rec.facingYaw !== "number" ||
        typeof rec.radius !== "number" ||
        !Array.isArray(rec.actorMarks)
      ) {
        continue;
      }
      out.push(
        buildPlacedPerformanceStage({
          id: rec.id,
          locationId: rec.locationId,
          label: typeof rec.label === "string" ? rec.label : `${rec.locationId} Stage`,
          centerX: rec.centerX,
          centerY: typeof rec.centerY === "number" ? rec.centerY : 0,
          centerZ: rec.centerZ,
          facingYaw: rec.facingYaw,
          radius: rec.radius,
          formationKind:
            rec.formationKind === "solo" || rec.formationKind === "quartet" || rec.formationKind === "chorus"
              ? rec.formationKind
              : "chorus",
          shotPreset:
            rec.shotPreset === "wide" || rec.shotPreset === "medium" || rec.shotPreset === "closeup"
              ? rec.shotPreset
              : "wide",
          assignedSongId: typeof rec.assignedSongId === "string" ? rec.assignedSongId : "intro",
          actorMarks: rec.actorMarks.filter(
            (m): m is ActorBlockingMark =>
              Boolean(m) &&
              typeof m.castId === "string" &&
              typeof m.x === "number" &&
              typeof m.z === "number" &&
              typeof m.facingYaw === "number",
          ),
          createdAtSec: typeof rec.createdAtSec === "number" ? rec.createdAtSec : 0,
        }),
      );
    }
    return out;
  } catch {
    return [];
  }
};
