/**
 * Pure simulation state factory and read-only HUD snapshot projection (`playStateSnapshot`).
 */
import { isEnsembleSong, MAX_NON_ENSEMBLE_CAST } from "../choir/songCasting.ts";
import { getMapLocation, isMapLocation3dReady } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import { createDefaultPlayActors, DEFAULT_DIRECTOR_CAST_ID } from "./playFormationPlanner.ts";
import { getShowForLocation } from "./playShowPartition.ts";
import type { PlayActorRuntimeState, PlayHudSnapshot, PlayStudioState } from "./playStudioTypes.ts";

export const capActorsForSong = (
  actors: PlayActorRuntimeState[],
  songId: string,
): PlayActorRuntimeState[] => {
  if (isEnsembleSong(songId)) return actors.slice(0, 5);
  const maxBackingActors = Math.max(0, MAX_NON_ENSEMBLE_CAST - 1);
  return actors.slice(0, maxBackingActors);
};

export const createInitialPlayStudioState = (
  locationId: StageWorldId = "theater",
  activeSongId = "tabby-solo",
): PlayStudioState => {
  const loc = getMapLocation(locationId);
  const spawn = resolveMapWalkPosition(locationId, loc.spawnPoint.x, loc.spawnPoint.z);
  return {
    phase: "Explore",
    locationId,
    rigMode: "papercraft",
    followMode: "hold",
    leader: {
      castId: DEFAULT_DIRECTOR_CAST_ID,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vz: 0,
      facingYaw: loc.spawnPoint.facingYaw,
      bankRad: 0,
      stridePhase: 0,
      speed: 0,
      cueUntilSec: 0,
      waypoint: null,
    },
    actors: capActorsForSong(
      createDefaultPlayActors(locationId, loc.spawnPoint, activeSongId, DEFAULT_DIRECTOR_CAST_ID),
      activeSongId,
    ),
    moveInput: { forward: 0, right: 0, sprint: false },
    cameraOrbitYaw: 0,
    cameraOrbitPitch: 0.34,
    cameraZoom: 1.0,
    placementDraft: null,
    activeStageId: null,
    rehearsingSong: false,
    savedStages: [],
    activeSongId,
    simTimeSec: 0,
    portalCooldownSec: 0.6,
    gpuStatus: null,
    cinemaLightingPreset: "daylight",
    cinemaDebugMode: "normal",
    cinemaTelemetry: null,
    moveSetMode: false,
    movableSnapEnabled: true,
    colliderDebugVisible: false,
    selectedModuleId: null,
    movableModules: [],
    roughOverlayEnabled: false,
    pomEnabled: false,
    pomDepth: 0.055,
    hazeIntensity: 0,
    godRayIntensity: 0,
    smokeIntensity: 0,
    materialDebugMode: "normal",
    materialsTelemetry: null,
    cameraRigMode: "director-follow",
    castScaleMode: "auto",
    postEnabled: false,
    bloomIntensity: 0.35,
    dofEnabled: false,
    dofStrength: 0.45,
    cinemaPostTelemetry: null,
    duMaquetteVisible: false,
    duFitDebugVisible: false,
    duMaquetteTelemetry: null,
    filmMaskDebugMode: "composite",
    filmMaskChromaMode: "green",
    filmMaskSocketGlow: 1.25,
    filmMaskChromaDespill: 0.85,
    filmMaskTelemetry: null,
    fullMapSpaces: [],
    activeSpaceId: null,
    activeSpaceName: null,
    fullMapTourEnabled: false,
    fullMapTelemetry: null,
    soloSubject: false,
    abcComparisonEnabled: false,
  };
};

export const buildPlayHudSnapshot = (state: PlayStudioState): PlayHudSnapshot => {
  const activeStage = state.activeStageId
    ? state.savedStages.find((s) => s.id === state.activeStageId) ?? null
    : null;
  const savedStagesForLocation = state.savedStages.filter((s) => s.locationId === state.locationId);
  const actorsOnMarksCount = state.actors.filter(
    (a) => a.actorState === "HoldMark" || a.actorState === "PerformScene",
  ).length;
  return {
    phase: state.phase,
    showId: getShowForLocation(state.locationId),
    locationId: state.locationId,
    rigMode: state.rigMode,
    scene3dReady: isMapLocation3dReady(state.locationId),
    followMode: state.followMode,
    leaderCastId: state.leader.castId,
    leaderX: Number(state.leader.x.toFixed(2)),
    leaderZ: Number(state.leader.z.toFixed(2)),
    leaderYaw: Number(state.leader.facingYaw.toFixed(2)),
    actorCount: state.actors.length,
    actorsOnMarksCount,
    actorPositions: state.actors.map((a) => ({
      castId: a.castId,
      x: Number(a.x.toFixed(2)),
      z: Number(a.z.toFixed(2)),
      state: a.actorState,
    })),
    placementDraft: state.placementDraft ? { ...state.placementDraft } : null,
    activeStage,
    rehearsingSong: state.rehearsingSong,
    savedStagesForLocation,
    activeSongId: state.activeSongId,
    gpuStatus: state.gpuStatus,
    cinemaLightingPreset: state.cinemaLightingPreset,
    cinemaDebugMode: state.cinemaDebugMode,
    cinemaTelemetry: state.cinemaTelemetry,
    moveSetMode: state.moveSetMode,
    movableSnapEnabled: state.movableSnapEnabled,
    colliderDebugVisible: state.colliderDebugVisible,
    selectedModuleId: state.selectedModuleId,
    movableModules: state.movableModules,
    roughOverlayEnabled: state.roughOverlayEnabled,
    pomEnabled: state.pomEnabled,
    pomDepth: state.pomDepth,
    hazeIntensity: state.hazeIntensity,
    godRayIntensity: state.godRayIntensity,
    smokeIntensity: state.smokeIntensity,
    materialDebugMode: state.materialDebugMode,
    materialsTelemetry: state.materialsTelemetry,
    cameraRigMode: state.cameraRigMode,
    castScaleMode: state.castScaleMode,
    postEnabled: state.postEnabled,
    bloomIntensity: state.bloomIntensity,
    dofEnabled: state.dofEnabled,
    dofStrength: state.dofStrength,
    cinemaPostTelemetry: state.cinemaPostTelemetry,
    duMaquetteVisible: state.duMaquetteVisible,
    duFitDebugVisible: state.duFitDebugVisible,
    duMaquetteTelemetry: state.duMaquetteTelemetry,
    filmMaskDebugMode: state.filmMaskDebugMode,
    filmMaskChromaMode: state.filmMaskChromaMode,
    filmMaskSocketGlow: state.filmMaskSocketGlow,
    filmMaskChromaDespill: state.filmMaskChromaDespill,
    filmMaskTelemetry: state.filmMaskTelemetry,
    fullMapSpaces: state.fullMapSpaces,
    activeSpaceId: state.activeSpaceId,
    activeSpaceName: state.activeSpaceName,
    fullMapTourEnabled: state.fullMapTourEnabled,
    fullMapTelemetry: state.fullMapTelemetry,
    soloSubject: state.soloSubject,
    abcComparisonEnabled: state.abcComparisonEnabled,
  };
};
