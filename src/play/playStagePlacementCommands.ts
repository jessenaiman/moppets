/**
 * Pure placement, song-casting synchronization, and location-travel transitions for PlayStudio.
 */
import { getMapLocation, isMapLocation3dReady, validateStagePlacementOnMap } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import { computeStageFormationMarks, createDefaultPlayActors } from "./playFormationPlanner.ts";
import {
  DEFAULT_DIRECTOR_FOR_SHOW,
  DEFAULT_SONG_FOR_SHOW,
  getDirectorChoicesForShow,
  getShowForLocation,
  getSongShowId,
} from "./playShowPartition.ts";
import { buildPlacedPerformanceStage } from "./playStagePresets.ts";
import { capActorsForSong } from "./playStateSnapshot.ts";
import type { PlayStudioCommand, PlayStudioState, StagePlacementDraft } from "./playStudioTypes.ts";

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const wrapAngle = (rad: number): number => {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const sendDirectorToStageWing = (
  state: PlayStudioState,
  centerX: number,
  centerZ: number,
  facingYaw: number,
  radius: number,
): void => {
  const wingLateral = -Math.max(2.95, radius + 0.65);
  const rawX = centerX + Math.cos(facingYaw) * wingLateral;
  const rawZ = centerZ - Math.sin(facingYaw) * wingLateral;
  const wing = resolveMapWalkPosition(state.locationId, rawX, rawZ);
  state.leader.x = wing.x;
  state.leader.y = wing.y;
  state.leader.z = wing.z;
  state.leader.vx = 0;
  state.leader.vz = 0;
  state.leader.speed = 0;
  state.leader.waypoint = null;
  state.leader.facingYaw = Math.atan2(centerX - wing.x, centerZ - wing.z);
};

export const syncActorsToSongCast = (state: PlayStudioState): void => {
  const rebuilt = capActorsForSong(
    createDefaultPlayActors(
      state.locationId,
      { x: state.leader.x, z: state.leader.z, facingYaw: state.leader.facingYaw },
      state.activeSongId,
      state.leader.castId,
    ),
    state.activeSongId,
  );
  for (const fresh of rebuilt) {
    const prev = state.actors.find((a) => a.castId === fresh.castId);
    if (prev) {
      fresh.x = prev.x;
      fresh.y = prev.y;
      fresh.z = prev.z;
      fresh.facingYaw = prev.facingYaw;
      fresh.assignedMark = prev.assignedMark;
      fresh.actorState = prev.actorState;
    }
  }
  state.actors = rebuilt;
  if (state.activeStageId) {
    const active = state.savedStages.find((s) => s.id === state.activeStageId);
    if (active) {
      const updatedMarks = computeStageFormationMarks({
        locationId: state.locationId,
        actorIds: state.actors.map((a) => a.castId),
        centerX: active.centerX,
        centerZ: active.centerZ,
        facingYaw: active.facingYaw,
        radius: active.radius,
        formationKind: active.formationKind,
      });
      state.savedStages = state.savedStages.map((s) =>
        s.id === active.id ? { ...s, assignedSongId: state.activeSongId, actorMarks: updatedMarks } : s,
      );
      for (const actor of state.actors) {
        const mark = updatedMarks.find((m) => m.castId === actor.castId) ?? null;
        actor.assignedMark = mark;
        actor.actorState = mark ? "WalkToMark" : "IdleOnSet";
      }
    }
  }
};

const buildDraftAheadOfLeader = (state: PlayStudioState): StagePlacementDraft => {
  const anchor = getMapLocation(state.locationId).defaultStageAnchor;
  const nearAnchor = Math.hypot(state.leader.x - anchor.x, state.leader.z - anchor.z) < 2.8;
  const dist = 2.15;
  let cx = nearAnchor ? anchor.x : state.leader.x + Math.sin(state.leader.facingYaw) * dist;
  let cz = nearAnchor ? anchor.z : state.leader.z + Math.cos(state.leader.facingYaw) * dist;
  let radius = nearAnchor ? Math.min(2.35, anchor.radius) : 1.9;
  let facingYaw = anchor.facingYaw;
  let check = validateStagePlacementOnMap(state.locationId, cx, cz, radius);
  if (!check.valid) {
    const anchorRadius = Math.min(2.0, anchor.radius);
    const anchorCheck = validateStagePlacementOnMap(state.locationId, anchor.x, anchor.z, anchorRadius);
    if (anchorCheck.valid) {
      cx = anchor.x;
      cz = anchor.z;
      radius = anchorRadius;
      facingYaw = anchor.facingYaw;
      check = anchorCheck;
    }
  }
  return { centerX: cx, centerZ: cz, facingYaw, radius, formationKind: "chorus", shotPreset: "wide", valid: check.valid, invalidReason: check.reason };
};

export const travelToLocationState = (
  state: PlayStudioState,
  locationId: StageWorldId,
  spawn?: { readonly x: number; readonly z: number; readonly facingYaw: number },
): void => {
  const loc = getMapLocation(locationId);
  const nextShow = getShowForLocation(locationId);
  const sp = spawn ?? loc.spawnPoint;
  const grounded = resolveMapWalkPosition(locationId, sp.x, sp.z);
  state.locationId = locationId;
  if (!getDirectorChoicesForShow(nextShow).includes(state.leader.castId)) {
    state.leader.castId = DEFAULT_DIRECTOR_FOR_SHOW[nextShow];
  }
  if (getSongShowId(state.activeSongId) !== nextShow) {
    state.activeSongId = DEFAULT_SONG_FOR_SHOW[nextShow];
  }
  if (!isMapLocation3dReady(locationId)) {
    state.rigMode = "papercraft";
  }
  state.leader.x = grounded.x;
  state.leader.y = grounded.y;
  state.leader.z = grounded.z;
  state.leader.vx = 0;
  state.leader.vz = 0;
  state.leader.speed = 0;
  state.leader.facingYaw = sp.facingYaw;
  state.leader.waypoint = null;
  state.placementDraft = null;
  state.activeStageId = null;
  state.rehearsingSong = false;
  state.selectedModuleId = null;
  state.followMode = "hold";
  state.phase = "Explore";
  state.portalCooldownSec = 1.1;
  state.actors = capActorsForSong(
    createDefaultPlayActors(locationId, sp, state.activeSongId, state.leader.castId),
    state.activeSongId,
  );
};

export const applyStagePlacementCommand = (state: PlayStudioState, cmd: PlayStudioCommand): boolean => {
  switch (cmd.type) {
    case "beginPlaceStage":
      state.placementDraft = buildDraftAheadOfLeader(state);
      state.phase = "PlacePerformanceArea";
      return true;
    case "adjustStageDraft": {
      if (!state.placementDraft) return true;
      const d = state.placementDraft;
      if (cmd.setCenter) {
        d.centerX = cmd.setCenter.x;
        d.centerZ = cmd.setCenter.z;
      }
      if (cmd.deltaX) d.centerX += cmd.deltaX;
      if (cmd.deltaZ) d.centerZ += cmd.deltaZ;
      if (cmd.deltaYaw) d.facingYaw = wrapAngle(d.facingYaw + cmd.deltaYaw);
      if (cmd.radius !== undefined) d.radius = clamp(cmd.radius, 1.1, 3.2);
      if (cmd.formationKind) d.formationKind = cmd.formationKind;
      if (cmd.shotPreset) d.shotPreset = cmd.shotPreset;
      const check = validateStagePlacementOnMap(state.locationId, d.centerX, d.centerZ, d.radius);
      d.valid = check.valid;
      d.invalidReason = check.reason;
      return true;
    }
    case "cancelPlaceStage":
      state.placementDraft = null;
      state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      return true;
    case "confirmPlaceStage": {
      const d = state.placementDraft;
      if (!d || !d.valid) return true;
      const loc = getMapLocation(state.locationId);
      const marks = computeStageFormationMarks({
        locationId: state.locationId,
        actorIds: state.actors.map((a) => a.castId),
        centerX: d.centerX,
        centerZ: d.centerZ,
        facingYaw: d.facingYaw,
        radius: d.radius,
        formationKind: d.formationKind,
      });
      const grounded = resolveMapWalkPosition(state.locationId, d.centerX, d.centerZ);
      const nextIdx = state.savedStages.length + 1;
      const locCount = state.savedStages.filter((s) => s.locationId === state.locationId).length + 1;
      const created = buildPlacedPerformanceStage({
        id: `stage-${state.locationId}-${nextIdx}-${Math.round(state.simTimeSec * 10)}`,
        locationId: state.locationId,
        label: `${loc.zoneCode} Stage #${locCount}`,
        centerX: grounded.x,
        centerY: grounded.y,
        centerZ: grounded.z,
        facingYaw: d.facingYaw,
        radius: d.radius,
        formationKind: d.formationKind,
        shotPreset: d.shotPreset,
        assignedSongId: state.activeSongId,
        actorMarks: marks,
        createdAtSec: state.simTimeSec,
      });
      state.savedStages = [...state.savedStages, created];
      state.activeStageId = created.id;
      state.placementDraft = null;
      state.followMode = "marks";
      state.phase = "Performing";
      sendDirectorToStageWing(state, created.centerX, created.centerZ, created.facingYaw, created.radius);
      for (const actor of state.actors) {
        const mark = marks.find((m) => m.castId === actor.castId) ?? null;
        actor.assignedMark = mark;
        actor.actorState = mark ? "WalkToMark" : "IdleOnSet";
      }
      return true;
    }
    case "hydrateSavedStages":
      state.savedStages = [...cmd.stages];
      if (state.activeStageId && !state.savedStages.some((s) => s.id === state.activeStageId)) {
        state.activeStageId = null;
      }
      return true;
    case "activateSavedStage": {
      const found = state.savedStages.find((s) => s.id === cmd.stageId);
      if (!found) return true;
      if (found.locationId !== state.locationId) {
        travelToLocationState(state, found.locationId, {
          x: found.centerX,
          z: found.centerZ + found.radius * 0.85,
          facingYaw: found.facingYaw + Math.PI,
        });
      }
      state.activeStageId = found.id;
      state.placementDraft = null;
      state.followMode = "marks";
      state.phase = "Performing";
      sendDirectorToStageWing(state, found.centerX, found.centerZ, found.facingYaw, found.radius);
      for (const actor of state.actors) {
        const mark = found.actorMarks.find((m) => m.castId === actor.castId) ?? null;
        actor.assignedMark = mark;
        actor.actorState = mark ? "WalkToMark" : "IdleOnSet";
      }
      return true;
    }
    case "setActiveStageShot":
      if (!state.activeStageId) return true;
      state.savedStages = state.savedStages.map((s) =>
        s.id === state.activeStageId ? { ...s, shotPreset: cmd.shotPreset } : s,
      );
      return true;
    case "deleteSavedStage":
      state.savedStages = state.savedStages.filter((s) => s.id !== cmd.stageId);
      if (state.activeStageId === cmd.stageId) {
        applyStagePlacementCommand(state, { type: "strikeActiveStage" });
      }
      return true;
    case "strikeActiveStage":
      if (cmd.deleteBookmark && state.activeStageId) {
        state.savedStages = state.savedStages.filter((s) => s.id !== state.activeStageId);
      }
      state.activeStageId = null;
      state.rehearsingSong = false;
      state.placementDraft = null;
      state.followMode = "hold";
      state.phase = "Explore";
      for (const actor of state.actors) {
        actor.assignedMark = null;
        actor.actorState = "HoldMark";
      }
      return true;
    default:
      return false;
  }
};
