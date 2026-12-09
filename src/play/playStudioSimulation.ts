/**
 * PlayStudio Simulation Facade & Command Router (`< 200 LOC`).
 * Delegates state snapshots, placement commands, show partitions, and 60 Hz walking to SRP modules.
 */
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import { computeBandRehearsalMarks, resolveLeaderVoiceId } from "./playFormationPlanner.ts";
import { getShowForLocation, getSongShowId } from "./playShowPartition.ts";
import {
  applyStagePlacementCommand,
  clamp,
  syncActorsToSongCast,
  travelToLocationState,
  wrapAngle,
} from "./playStagePlacementCommands.ts";
import type { CinemaCameraRigMode, PlayStudioCommand, PlayStudioState } from "./playStudioTypes.ts";

export {
  DEFAULT_DIRECTOR_FOR_SHOW,
  DEFAULT_SONG_FOR_SHOW,
  FARM_DIRECTOR_CHOICES,
  getDirectorChoicesForShow,
  getLocationsForShow,
  getShowForLocation,
  getSongShowId,
  getSongsForShow,
  STUDIO_404_DIRECTOR_CHOICES,
} from "./playShowPartition.ts";
export { buildPlayHudSnapshot, createInitialPlayStudioState } from "./playStateSnapshot.ts";
export { stepPlayStudioSimulation } from "./playSimulationStep.ts";

const CAMERA_RIG_ORDER: readonly CinemaCameraRigMode[] = [
  "director-follow",
  "free-cam",
  "tabletop-overview",
  "cinema-dolly",
  "moppet-eye",
];

const applyVisualDebugCommand = (state: PlayStudioState, cmd: PlayStudioCommand): boolean => {
  switch (cmd.type) {
    case "setCinemaLightingPreset": state.cinemaLightingPreset = cmd.preset; return true;
    case "setCinemaDebugMode": state.cinemaDebugMode = cmd.mode; return true;
    case "setRoughOverlayEnabled": state.roughOverlayEnabled = cmd.enabled; return true;
    case "setPomEnabled": state.pomEnabled = cmd.enabled; return true;
    case "setPomDepth": state.pomDepth = clamp(cmd.depth, 0, 0.12); return true;
    case "setHazeIntensity": state.hazeIntensity = clamp(cmd.intensity, 0, 1); return true;
    case "setGodRayIntensity": state.godRayIntensity = clamp(cmd.intensity, 0, 1); return true;
    case "setSmokeIntensity": state.smokeIntensity = clamp(cmd.intensity, 0, 1); return true;
    case "setMaterialDebugMode": state.materialDebugMode = cmd.mode; return true;
    case "setPostEnabled": state.postEnabled = cmd.enabled; return true;
    case "setBloomIntensity": state.bloomIntensity = clamp(cmd.intensity, 0, 1); return true;
    case "setDofEnabled": state.dofEnabled = cmd.enabled; return true;
    case "setDofStrength": state.dofStrength = clamp(cmd.strength, 0, 1); return true;
    case "setDuMaquetteVisible": state.duMaquetteVisible = cmd.visible; return true;
    case "setDuFitDebugVisible": state.duFitDebugVisible = cmd.visible; return true;
    case "setFilmMaskDebugMode": state.filmMaskDebugMode = cmd.mode; return true;
    case "setFilmMaskChromaMode": state.filmMaskChromaMode = cmd.mode; return true;
    case "setFilmMaskSocketGlow": state.filmMaskSocketGlow = clamp(cmd.glow, 0, 2); return true;
    case "setFilmMaskChromaDespill": state.filmMaskChromaDespill = clamp(cmd.despill, 0, 1); return true;
    default: return false;
  }
};

export const applyPlayStudioCommand = (state: PlayStudioState, cmd: PlayStudioCommand): void => {
  if (applyStagePlacementCommand(state, cmd) || applyVisualDebugCommand(state, cmd)) return;
  switch (cmd.type) {
    case "setMoveInput":
      state.moveInput.forward = clamp(cmd.forward, -1, 1);
      state.moveInput.right = clamp(cmd.right, -1, 1);
      state.moveInput.sprint = Boolean(cmd.sprint);
      if (Math.abs(cmd.forward) > 0.01 || Math.abs(cmd.right) > 0.01) state.leader.waypoint = null;
      return;
    case "orbitCamera":
      state.cameraOrbitYaw = wrapAngle(state.cameraOrbitYaw + cmd.deltaYaw);
      state.cameraOrbitPitch = clamp(state.cameraOrbitPitch + cmd.deltaPitch, 0.12, 1.18);
      return;
    case "zoomCamera":
      state.cameraZoom = clamp(state.cameraZoom + cmd.deltaZoom, 0.55, 1.85);
      return;
    case "setWaypoint": {
      const target = resolveMapWalkPosition(state.locationId, cmd.x, cmd.z, { currentY: state.leader.y });
      state.leader.waypoint = { x: target.x, z: target.z };
      return;
    }
    case "clearWaypoint": state.leader.waypoint = null; return;
    case "selectLeader": {
      if (state.leader.castId === cmd.castId) return;
      const existing = state.actors.find((a) => a.castId === cmd.castId);
      if (existing) {
        const prevCast = state.leader.castId;
        const { x, y, z, facingYaw } = state.leader;
        state.leader.castId = existing.castId;
        state.leader.x = existing.x; state.leader.y = existing.y; state.leader.z = existing.z;
        state.leader.facingYaw = existing.facingYaw;
        (existing as { castId: string }).castId = prevCast;
        (existing as { voiceId: string }).voiceId = resolveLeaderVoiceId(prevCast, state.activeSongId);
        existing.x = x; existing.y = y; existing.z = z; existing.facingYaw = facingYaw;
      } else {
        state.leader.castId = cmd.castId;
      }
      return;
    }
    case "toggleRigMode":
      state.rigMode = state.rigMode === "papercraft" ? "procedural-3d" : state.rigMode === "procedural-3d" ? "blender-glb" : "papercraft";
      return;
    case "setRigMode": state.rigMode = cmd.mode; return;
    case "toggleAbcComparison":
      state.abcComparisonEnabled = cmd.enabled !== undefined ? cmd.enabled : !state.abcComparisonEnabled;
      return;
    case "toggleFollowMode":
      state.followMode = state.followMode === "follow" ? "hold" : "follow";
      state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      return;
    case "rallyActors":
      state.followMode = "follow"; state.activeStageId = null; state.placementDraft = null; state.phase = "FollowLeader";
      for (const a of state.actors) { a.assignedMark = null; a.actorState = "FollowDirector"; }
      return;
    case "holdActors":
      state.followMode = "hold";
      if (state.phase === "FollowLeader") state.phase = "Explore";
      for (const a of state.actors) { a.vx = 0; a.vz = 0; a.speed = 0; a.actorState = "HoldMark"; }
      return;
    case "startStagePerformance":
      state.phase = "Performing"; state.rehearsingSong = true;
      for (const a of state.actors) a.actorState = "PerformScene";
      return;
    case "stopStagePerformance":
      state.rehearsingSong = false;
      if (state.phase === "Performing" && !state.activeStageId) {
        state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      }
      return;
    case "setActiveSong":
      if (getSongShowId(cmd.songId) !== getShowForLocation(state.locationId) || state.activeSongId === cmd.songId) return;
      state.activeSongId = cmd.songId;
      syncActorsToSongCast(state);
      return;
    case "switchShow":
      travelToLocationState(state, cmd.showId === "macdonald-farm" ? "winter-farm" : "s404-habitat-map");
      return;
    case "travelToLocation":
      travelToLocationState(state, cmd.locationId, cmd.spawn);
      return;
    case "toggleMapOverview":
      state.phase = state.phase === "MapOverview"
        ? (state.activeStageId ? "Performing" : state.followMode === "follow" ? "FollowLeader" : "Explore")
        : "MapOverview";
      if (state.phase === "MapOverview") state.moveSetMode = false;
      return;
    case "triggerActorCue": {
      state.leader.cueUntilSec = state.simTimeSec + 3.2;
      if (!state.soloSubject && !state.activeStageId && state.locationId === "theater" && state.actors.length > 0) {
        const marks = computeBandRehearsalMarks(state.leader.castId, state.actors.map((a) => a.castId));
        state.followMode = "marks";
        state.actors.forEach((a, idx) => {
          const mk = marks[idx];
          if (mk) {
            a.assignedMark = mk;
            a.actorState = Math.hypot(mk.x - a.x, mk.z - a.z) <= 0.16 ? "HoldMark" : "WalkToMark";
          }
          a.cueUntilSec = state.simTimeSec + 3.2;
        });
      } else {
        for (const a of state.actors) a.cueUntilSec = state.simTimeSec + 3.2;
      }
      return;
    }
    case "toggleMoveSetMode":
      state.moveSetMode = cmd.enabled !== undefined ? cmd.enabled : !state.moveSetMode;
      if (state.moveSetMode) {
        if (state.phase === "PlacePerformanceArea" || state.phase === "MapOverview") {
          state.placementDraft = null;
          state.phase = state.activeStageId ? "Performing" : state.followMode === "follow" ? "FollowLeader" : "Explore";
        }
      } else {
        state.selectedModuleId = null;
      }
      return;
    case "selectMovableModule": state.selectedModuleId = cmd.moduleId; return;
    case "toggleMovableSnap": state.movableSnapEnabled = !state.movableSnapEnabled; return;
    case "toggleColliderDebug": state.colliderDebugVisible = !state.colliderDebugVisible; return;
    case "setCameraRigMode":
      state.cameraRigMode = cmd.mode;
      if (cmd.mode !== "cinema-dolly") state.fullMapTourEnabled = false;
      return;
    case "setCastScaleMode": state.castScaleMode = cmd.mode; return;
    case "cycleCameraRigMode": {
      const idx = CAMERA_RIG_ORDER.indexOf(state.cameraRigMode);
      state.cameraRigMode = CAMERA_RIG_ORDER[(idx + 1) % CAMERA_RIG_ORDER.length]!;
      if (state.cameraRigMode !== "cinema-dolly") state.fullMapTourEnabled = false;
      return;
    }
    case "toggleFullMapTour":
      state.fullMapTourEnabled = cmd.enabled !== undefined ? cmd.enabled : !state.fullMapTourEnabled;
      if (state.fullMapTourEnabled) state.cameraRigMode = "cinema-dolly";
      return;
    case "jumpToMapSpace": {
      const target = resolveMapWalkPosition(state.locationId, cmd.x, cmd.z, { currentY: cmd.y ?? state.leader.y });
      state.leader.x = target.x; state.leader.y = cmd.y ?? target.y; state.leader.z = target.z;
      state.leader.vx = 0; state.leader.vz = 0; state.leader.speed = 0; state.leader.waypoint = null;
      state.fullMapTourEnabled = false;
      if (state.phase === "MapOverview") {
        state.phase = state.activeStageId ? "Performing" : state.followMode === "follow" ? "FollowLeader" : "Explore";
      }
      return;
    }
    case "toggleSoloSubject":
      state.soloSubject = cmd.enabled !== undefined ? Boolean(cmd.enabled) : !state.soloSubject;
      return;
  }
};
