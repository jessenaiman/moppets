/**
 * Pure 60 Hz Simulation Reducer & Locomotion Stepper (`S-24` / `S-26`).
 * Zero React, DOM, or Three.js imports; excludes all vehicle/driving physics.
 */
import { resolveCanonicalRoomForSong } from "../stage/worlds/v8RoomRegistry.ts";
import { SONGBOOK } from "../choir/songbook.ts";
import { getSongCastSpec, isEnsembleSong, MAX_NON_ENSEMBLE_CAST } from "../choir/songCasting.ts";
import { SONG_FILES } from "../choir/songs.ts";
import {
  findTriggeredMapPortal,
  getMapLocation,
  isMapLocation3dReady,
  listMapLocations,
  validateStagePlacementOnMap,
  type MapLocationSpec,
} from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import { stepPlayActorsAI } from "./playActorAI.ts";
import {
  computeBandRehearsalMarks,
  computeStageFormationMarks,
  createDefaultPlayActors,
  DEFAULT_DIRECTOR_CAST_ID,
  DEFAULT_STUDIO_ACTOR_ROSTER,
  resolveLeaderVoiceId,
} from "./playFormationPlanner.ts";
import { buildPlacedPerformanceStage } from "./playStagePresets.ts";
import type {
  CinemaCameraRigMode,
  PlacedPerformanceStage,
  PlayActorRuntimeState,
  PlayHudSnapshot,
  PlayStudioCommand,
  PlayStudioState,
  ShowWorldId,
  StagePlacementDraft,
} from "./playStudioTypes.ts";

const capActorsForSong = (
  actors: PlayActorRuntimeState[],
  songId: string,
): PlayActorRuntimeState[] => {
  if (isEnsembleSong(songId)) return actors.slice(0, 5);
  const maxBackingActors = Math.max(0, MAX_NON_ENSEMBLE_CAST - 1);
  return actors.slice(0, maxBackingActors);
};

const CAMERA_RIG_ORDER: readonly CinemaCameraRigMode[] = [
  "director-follow",
  "tabletop-overview",
  "cinema-dolly",
  "moppet-eye",
];

export const STUDIO_404_DIRECTOR_CHOICES: readonly string[] = [
  DEFAULT_DIRECTOR_CAST_ID,
  ...DEFAULT_STUDIO_ACTOR_ROSTER.map((r) => r.castId),
  "neon",
  "gruff",
  "chip",
  "zap",
  "clacker",
  "fuzz",
];

export const FARM_DIRECTOR_CHOICES: readonly string[] = [
  "old-macdonald",
  "miss-hayley",
  "sam",
  "maisy",
  "puddles",
  "rusty",
  "scout",
  "whiskers",
  "woolly",
];

export const DEFAULT_DIRECTOR_FOR_SHOW: Readonly<Record<ShowWorldId, string>> = {
  "studio-404": DEFAULT_DIRECTOR_CAST_ID,
  "macdonald-farm": "old-macdonald",
};

export const DEFAULT_SONG_FOR_SHOW: Readonly<Record<ShowWorldId, string>> = {
  "studio-404": "intro",
  "macdonald-farm": "hayley-winter-fiddle",
};

export const getShowForLocation = (locationId: StageWorldId): ShowWorldId => {
  const loc = getMapLocation(locationId);
  return loc.family === "farm" || locationId === "farm-world-map" ? "macdonald-farm" : "studio-404";
};

export const getLocationsForShow = (showId: ShowWorldId): readonly MapLocationSpec[] =>
  listMapLocations().filter((loc) => getShowForLocation(loc.id) === showId);

export const getDirectorChoicesForShow = (showId: ShowWorldId): readonly string[] =>
  showId === "macdonald-farm" ? FARM_DIRECTOR_CHOICES : STUDIO_404_DIRECTOR_CHOICES;

export const getSongShowId = (songId: string): ShowWorldId => {
  const entry = SONG_FILES.find((f) => f.id === songId);
  if (!entry) return "studio-404";
  const title = entry.kind === "song" ? entry.song.title : entry.kind === "skit" ? entry.skit.title : undefined;
  const spec = getSongCastSpec(title);
  if (spec?.worldId) {
    const loc = getMapLocation(spec.worldId as StageWorldId);
    if (loc && (loc.family === "farm" || spec.worldId === "farm-world-map")) {
      return "macdonald-farm";
    }
  }
  return "studio-404";
};

export const getSongsForShow = (showId: ShowWorldId): readonly (typeof SONGBOOK)[number][] =>
  SONGBOOK.filter((entry) => getSongShowId(entry.id) === showId);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const wrapAngle = (rad: number): number => {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const lerpAngle = (from: number, to: number, alpha: number): number =>
  wrapAngle(from + wrapAngle(to - from) * clamp(alpha, 0, 1));

export const createInitialPlayStudioState = (
  locationId: StageWorldId = "theater",
  activeSongId = "tabby-solo",
): PlayStudioState => {
  const loc = getMapLocation(locationId);
  const spawn = resolveMapWalkPosition(locationId, loc.spawnPoint.x, loc.spawnPoint.z);
  return {
    phase: "FollowLeader",
    locationId,
    rigMode: "default-simplified",
    followMode: "follow",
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
  };
};

const sendDirectorToStageWing = (
  state: PlayStudioState,
  centerX: number,
  centerZ: number,
  facingYaw: number,
  radius: number,
): void => {
  const wingLateral = -Math.max(2.95, radius + 0.65);
  const wingForward = 0.72;
  const cosF = Math.cos(facingYaw);
  const sinF = Math.sin(facingYaw);
  const rawX = centerX + cosF * wingLateral + sinF * wingForward;
  const rawZ = centerZ - sinF * wingLateral + cosF * wingForward;
  const groundedWing = resolveMapWalkPosition(state.locationId, rawX, rawZ);
  state.leader.waypoint = { x: groundedWing.x, z: groundedWing.z };
};

const syncActorsToSongCast = (state: PlayStudioState): void => {
  const prevByCast = new Map(state.actors.map((a) => [a.castId, a]));
  const seeded = capActorsForSong(
    createDefaultPlayActors(
      state.locationId,
      { x: state.leader.x, z: state.leader.z, facingYaw: state.leader.facingYaw },
      state.activeSongId,
      state.leader.castId,
    ),
    state.activeSongId,
  );
  state.actors = seeded.map((fresh) => {
    const prev = prevByCast.get(fresh.castId);
    if (!prev) return fresh;
    return {
      ...fresh,
      x: prev.x,
      y: prev.y,
      z: prev.z,
      facingYaw: prev.facingYaw,
      stridePhase: prev.stridePhase,
    };
  });
  if (state.phase === "Performing" && state.activeStageId) {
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
  return {
    centerX: cx,
    centerZ: cz,
    facingYaw,
    radius,
    formationKind: "chorus",
    shotPreset: "wide",
    valid: check.valid,
    invalidReason: check.reason,
  };
};

export const applyPlayStudioCommand = (state: PlayStudioState, cmd: PlayStudioCommand): void => {
  switch (cmd.type) {
    case "setMoveInput": {
      state.moveInput.forward = clamp(cmd.forward, -1, 1);
      state.moveInput.right = clamp(cmd.right, -1, 1);
      state.moveInput.sprint = Boolean(cmd.sprint);
      if (Math.abs(cmd.forward) > 0.01 || Math.abs(cmd.right) > 0.01) {
        state.leader.waypoint = null;
      }
      return;
    }
    case "orbitCamera": {
      state.cameraOrbitYaw = wrapAngle(state.cameraOrbitYaw + cmd.deltaYaw);
      state.cameraOrbitPitch = clamp(state.cameraOrbitPitch + cmd.deltaPitch, 0.12, 1.18);
      return;
    }
    case "zoomCamera": {
      state.cameraZoom = clamp(state.cameraZoom + cmd.deltaZoom, 0.55, 1.85);
      return;
    }
    case "setWaypoint": {
      const target = resolveMapWalkPosition(state.locationId, cmd.x, cmd.z, {
        currentY: state.leader.y,
      });
      state.leader.waypoint = { x: target.x, z: target.z };
      return;
    }
    case "clearWaypoint": {
      state.leader.waypoint = null;
      return;
    }
    case "selectLeader": {
      if (state.leader.castId === cmd.castId) return;
      const existingActor = state.actors.find((a) => a.castId === cmd.castId);
      if (existingActor) {
        const prevLeaderCast = state.leader.castId;
        const lx = state.leader.x;
        const ly = state.leader.y;
        const lz = state.leader.z;
        const lyaw = state.leader.facingYaw;
        state.leader.castId = existingActor.castId;
        state.leader.x = existingActor.x;
        state.leader.y = existingActor.y;
        state.leader.z = existingActor.z;
        state.leader.facingYaw = existingActor.facingYaw;
        (existingActor as { castId: string }).castId = prevLeaderCast;
        (existingActor as { voiceId: string }).voiceId = resolveLeaderVoiceId(prevLeaderCast, state.activeSongId);
        existingActor.x = lx;
        existingActor.y = ly;
        existingActor.z = lz;
        existingActor.facingYaw = lyaw;
      } else {
        state.leader.castId = cmd.castId;
      }
      return;
    }
    case "toggleRigMode": {
      if (state.rigMode === "default-simplified") {
        state.rigMode = "standard-3d";
      } else {
        state.rigMode = "default-simplified";
      }
      return;
    }
    case "setRigMode": {
      state.rigMode = cmd.mode;
      return;
    }
    case "toggleFollowMode": {
      state.followMode = state.followMode === "follow" ? "hold" : "follow";
      state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      return;
    }
    case "rallyActors": {
      state.followMode = "follow";
      state.activeStageId = null;
      state.placementDraft = null;
      state.phase = "FollowLeader";
      for (const a of state.actors) {
        a.assignedMark = null;
        a.actorState = "FollowDirector";
      }
      return;
    }
    case "holdActors": {
      state.followMode = "hold";
      if (state.phase === "FollowLeader") state.phase = "Explore";
      for (const a of state.actors) {
        a.vx = 0;
        a.vz = 0;
        a.speed = 0;
        a.actorState = "HoldMark";
      }
      return;
    }
    case "beginPlaceStage": {
      state.placementDraft = buildDraftAheadOfLeader(state);
      state.phase = "PlacePerformanceArea";
      return;
    }
    case "adjustStageDraft": {
      if (!state.placementDraft) return;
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
      return;
    }
    case "cancelPlaceStage": {
      state.placementDraft = null;
      state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      return;
    }
    case "confirmPlaceStage": {
      const d = state.placementDraft;
      if (!d || !d.valid) return;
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
      const groundedCenter = resolveMapWalkPosition(state.locationId, d.centerX, d.centerZ);
      const nextIdx = state.savedStages.length + 1;
      const locCount = state.savedStages.filter((s) => s.locationId === state.locationId).length + 1;
      const created = buildPlacedPerformanceStage({
        id: `stage-${state.locationId}-${nextIdx}-${Math.round(state.simTimeSec * 10)}`,
        locationId: state.locationId,
        label: `${loc.zoneCode} Stage #${locCount}`,
        centerX: groundedCenter.x,
        centerY: groundedCenter.y,
        centerZ: groundedCenter.z,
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
      return;
    }
    case "hydrateSavedStages": {
      state.savedStages = [...cmd.stages];
      if (state.activeStageId && !state.savedStages.some((s) => s.id === state.activeStageId)) {
        state.activeStageId = null;
      }
      return;
    }
    case "activateSavedStage": {
      const found = state.savedStages.find((s) => s.id === cmd.stageId);
      if (!found) return;
      if (found.locationId !== state.locationId) {
        applyPlayStudioCommand(state, {
          type: "travelToLocation",
          locationId: found.locationId,
          spawn: { x: found.centerX, z: found.centerZ + found.radius * 0.85, facingYaw: found.facingYaw + Math.PI },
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
      return;
    }
    case "setActiveStageShot": {
      if (!state.activeStageId) return;
      state.savedStages = state.savedStages.map((s) =>
        s.id === state.activeStageId ? { ...s, shotPreset: cmd.shotPreset } : s,
      );
      return;
    }
    case "deleteSavedStage": {
      const wasActive = state.activeStageId === cmd.stageId;
      state.savedStages = state.savedStages.filter((s) => s.id !== cmd.stageId);
      if (wasActive) {
        applyPlayStudioCommand(state, { type: "strikeActiveStage" });
      }
      return;
    }
    case "strikeActiveStage": {
      if (cmd.deleteBookmark && state.activeStageId) {
        state.savedStages = state.savedStages.filter((s) => s.id !== state.activeStageId);
      }
      state.activeStageId = null;
      state.rehearsingSong = false;
      state.placementDraft = null;
      state.followMode = "follow";
      state.phase = "FollowLeader";
      for (const actor of state.actors) {
        actor.assignedMark = null;
        actor.actorState = "FollowDirector";
      }
      return;
    }
    case "startStagePerformance": {
      state.phase = "Performing";
      state.rehearsingSong = true;
      for (const actor of state.actors) {
        actor.actorState = "PerformScene";
      }
      return;
    }
    case "stopStagePerformance": {
      state.rehearsingSong = false;
      if (state.phase === "Performing" && !state.activeStageId) {
        state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
      }
      return;
    }
    case "setActiveSong": {
      const currentShow = getShowForLocation(state.locationId);
      if (getSongShowId(cmd.songId) !== currentShow) return;
      if (state.activeSongId === cmd.songId) return;
      state.activeSongId = cmd.songId;
      if (currentShow === "studio-404") {
        const homeRoom = resolveCanonicalRoomForSong(cmd.songId);
        if (homeRoom && homeRoom !== state.locationId) {
          applyPlayStudioCommand(state, { type: "travelToLocation", locationId: homeRoom });
        }
      }
      syncActorsToSongCast(state);
      return;
    }
    case "switchShow": {
      const targetWorld: StageWorldId = cmd.showId === "macdonald-farm" ? "winter-farm" : "s404-habitat-map";
      applyPlayStudioCommand(state, { type: "travelToLocation", locationId: targetWorld });
      return;
    }
    case "travelToLocation": {
      const loc = getMapLocation(cmd.locationId);
      const nextShow = getShowForLocation(cmd.locationId);
      const sp = cmd.spawn ?? loc.spawnPoint;
      const grounded = resolveMapWalkPosition(cmd.locationId, sp.x, sp.z);
      state.locationId = cmd.locationId;
      // Enforce strict show partition on Director cast and active song
      if (!getDirectorChoicesForShow(nextShow).includes(state.leader.castId)) {
        state.leader.castId = DEFAULT_DIRECTOR_FOR_SHOW[nextShow];
      }
      if (getSongShowId(state.activeSongId) !== nextShow) {
        state.activeSongId = DEFAULT_SONG_FOR_SHOW[nextShow];
      }
      // Default to simplified tier until scene 3D models are ready (`D-11`, `D-15`)
      if (!isMapLocation3dReady(cmd.locationId)) {
        state.rigMode = "default-simplified";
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
      state.followMode = "follow";
      state.phase = "FollowLeader";
      state.portalCooldownSec = 1.1;
      state.actors = capActorsForSong(
        createDefaultPlayActors(cmd.locationId, sp, state.activeSongId, state.leader.castId),
        state.activeSongId,
      );
      return;
    }
    case "toggleMapOverview": {
      state.phase = state.phase === "MapOverview"
        ? (state.activeStageId ? "Performing" : state.followMode === "follow" ? "FollowLeader" : "Explore")
        : "MapOverview";
      if (state.phase === "MapOverview") {
        state.moveSetMode = false;
      }
      return;
    }
    case "triggerActorCue": {
      state.leader.cueUntilSec = state.simTimeSec + 3.2;
      if (
        !state.soloSubject &&
        !state.activeStageId &&
        state.locationId === "theater" &&
        state.actors.length > 0
      ) {
        const marks = computeBandRehearsalMarks(
          state.leader.castId,
          state.actors.map((a) => a.castId),
        );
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
        for (const a of state.actors) {
          a.cueUntilSec = state.simTimeSec + 3.2;
        }
      }
      return;
    }
    case "setCinemaLightingPreset": {
      state.cinemaLightingPreset = cmd.preset;
      return;
    }
    case "setCinemaDebugMode": {
      state.cinemaDebugMode = cmd.mode;
      return;
    }
    case "toggleMoveSetMode": {
      const next = cmd.enabled !== undefined ? cmd.enabled : !state.moveSetMode;
      state.moveSetMode = next;
      if (next) {
        if (state.phase === "PlacePerformanceArea") {
          state.placementDraft = null;
          state.phase = state.followMode === "follow" ? "FollowLeader" : "Explore";
        } else if (state.phase === "MapOverview") {
          state.phase = state.activeStageId ? "Performing" : state.followMode === "follow" ? "FollowLeader" : "Explore";
        }
      } else {
        state.selectedModuleId = null;
      }
      return;
    }
    case "selectMovableModule": {
      state.selectedModuleId = cmd.moduleId;
      return;
    }
    case "rotateMovableModule":
    case "saveMovableLayout":
    case "resetMovableLayout": {
      return;
    }
    case "toggleMovableSnap": {
      state.movableSnapEnabled = !state.movableSnapEnabled;
      return;
    }
    case "toggleColliderDebug": {
      state.colliderDebugVisible = !state.colliderDebugVisible;
      return;
    }
    case "setRoughOverlayEnabled": {
      state.roughOverlayEnabled = cmd.enabled;
      return;
    }
    case "setPomEnabled": {
      state.pomEnabled = cmd.enabled;
      return;
    }
    case "setPomDepth": {
      state.pomDepth = clamp(cmd.depth, 0, 0.12);
      return;
    }
    case "setHazeIntensity": {
      state.hazeIntensity = clamp(cmd.intensity, 0, 1);
      return;
    }
    case "setGodRayIntensity": {
      state.godRayIntensity = clamp(cmd.intensity, 0, 1);
      return;
    }
    case "setSmokeIntensity": {
      state.smokeIntensity = clamp(cmd.intensity, 0, 1);
      return;
    }
    case "setMaterialDebugMode": {
      state.materialDebugMode = cmd.mode;
      return;
    }
    case "setCameraRigMode": {
      state.cameraRigMode = cmd.mode;
      if (cmd.mode !== "cinema-dolly") {
        state.fullMapTourEnabled = false;
      }
      return;
    }
    case "setCastScaleMode": {
      state.castScaleMode = cmd.mode;
      return;
    }
    case "cycleCameraRigMode": {
      const idx = CAMERA_RIG_ORDER.indexOf(state.cameraRigMode);
      state.cameraRigMode = CAMERA_RIG_ORDER[(idx + 1) % CAMERA_RIG_ORDER.length]!;
      if (state.cameraRigMode !== "cinema-dolly") {
        state.fullMapTourEnabled = false;
      }
      return;
    }
    case "setPostEnabled": {
      state.postEnabled = cmd.enabled;
      return;
    }
    case "setBloomIntensity": {
      state.bloomIntensity = clamp(cmd.intensity, 0, 1);
      return;
    }
    case "setDofEnabled": {
      state.dofEnabled = cmd.enabled;
      return;
    }
    case "setDofStrength": {
      state.dofStrength = clamp(cmd.strength, 0, 1);
      return;
    }
    case "setDuMaquetteVisible": {
      state.duMaquetteVisible = cmd.visible;
      return;
    }
    case "setDuFitDebugVisible": {
      state.duFitDebugVisible = cmd.visible;
      return;
    }
    case "setFilmMaskDebugMode": {
      state.filmMaskDebugMode = cmd.mode;
      return;
    }
    case "setFilmMaskChromaMode": {
      state.filmMaskChromaMode = cmd.mode;
      return;
    }
    case "setFilmMaskSocketGlow": {
      state.filmMaskSocketGlow = clamp(cmd.glow, 0, 2);
      return;
    }
    case "setFilmMaskChromaDespill": {
      state.filmMaskChromaDespill = clamp(cmd.despill, 0, 1);
      return;
    }
    case "toggleFullMapTour": {
      const next = cmd.enabled !== undefined ? cmd.enabled : !state.fullMapTourEnabled;
      state.fullMapTourEnabled = next;
      if (next) {
        state.cameraRigMode = "cinema-dolly";
      }
      return;
    }
    case "jumpToMapSpace": {
      const target = resolveMapWalkPosition(state.locationId, cmd.x, cmd.z, {
        currentY: cmd.y !== undefined ? cmd.y : state.leader.y,
      });
      state.leader.x = target.x;
      state.leader.y = cmd.y !== undefined ? cmd.y : target.y;
      state.leader.z = target.z;
      state.leader.vx = 0;
      state.leader.vz = 0;
      state.leader.speed = 0;
      state.leader.waypoint = null;
      state.fullMapTourEnabled = false;
      if (state.phase === "MapOverview") {
        state.phase = state.activeStageId
          ? "Performing"
          : state.followMode === "follow"
            ? "FollowLeader"
            : "Explore";
      }
      return;
    }
    case "toggleSoloSubject": {
      state.soloSubject = cmd.enabled !== undefined ? Boolean(cmd.enabled) : !state.soloSubject;
      return;
    }
  }
};

export const stepPlayStudioSimulation = (state: PlayStudioState, rawDt: number): void => {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
  if (dt <= 0) return;

  state.simTimeSec += dt;
  state.portalCooldownSec = Math.max(0, state.portalCooldownSec - dt);

  // Camera-relative third-person ground movement (`WASD` / Arrows or click waypoint)
  const f = state.moveInput.forward;
  const r = state.moveInput.right;
  const inputMag = Math.hypot(f, r);
  const maxSpeed = state.moveInput.sprint ? 4.4 : 2.85;

  let wishX = 0;
  let wishZ = 0;

  if (inputMag > 0.02 && state.phase !== "MapOverview") {
    const nf = f / Math.max(1, inputMag);
    const nr = r / Math.max(1, inputMag);
    // Camera sits at +orbitYaw around subject looking inward, so camera-forward in XZ is (-sin(yaw), -cos(yaw))
    const camYaw = state.cameraOrbitYaw;
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);
    wishX = (fwdX * nf + rightX * nr) * maxSpeed;
    wishZ = (fwdZ * nf + rightZ * nr) * maxSpeed;
  } else if (state.leader.waypoint && state.phase !== "MapOverview") {
    const dx = state.leader.waypoint.x - state.leader.x;
    const dz = state.leader.waypoint.z - state.leader.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) {
      state.leader.waypoint = null;
    } else {
      const slow = clamp(dist / 0.85, 0.28, 1);
      wishX = (dx / dist) * maxSpeed * slow;
      wishZ = (dz / dist) * maxSpeed * slow;
    }
  }

  const accel = 11.5;
  const alpha = 1 - Math.exp(-accel * dt);
  state.leader.vx += (wishX - state.leader.vx) * alpha;
  state.leader.vz += (wishZ - state.leader.vz) * alpha;

  const prevX = state.leader.x;
  const prevZ = state.leader.z;
  const nextX = prevX + state.leader.vx * dt;
  const nextZ = prevZ + state.leader.vz * dt;
  const grounded = resolveMapWalkPosition(state.locationId, nextX, nextZ, {
    currentY: state.leader.y,
  });

  const actualDx = grounded.x - prevX;
  const actualDz = grounded.z - prevZ;
  const planarDist = Math.hypot(actualDx, actualDz);

  state.leader.x = grounded.x;
  state.leader.y += (grounded.y - state.leader.y) * Math.min(1, dt * 16);
  state.leader.z = grounded.z;
  state.leader.speed = planarDist / dt;

  // Lock stride cycle strictly to real ground displacement (zero foot-sliding!)
  if (planarDist > 0.0004) {
    state.leader.stridePhase = (state.leader.stridePhase + planarDist * 2.85) % (Math.PI * 2);
    const targetYaw = Math.atan2(actualDx, actualDz);
    const yawDiff = wrapAngle(targetYaw - state.leader.facingYaw);
    state.leader.facingYaw = lerpAngle(state.leader.facingYaw, targetYaw, 1 - Math.exp(-12 * dt));
    state.leader.bankRad += (clamp(-yawDiff * 0.16, -0.14, 0.14) - state.leader.bankRad) * Math.min(1, dt * 10);
  } else {
    state.leader.bankRad *= Math.max(0, 1 - dt * 10);
    if (state.phase === "Performing" && state.activeStageId && !state.leader.waypoint) {
      const activeStage = state.savedStages.find((s) => s.id === state.activeStageId);
      if (activeStage) {
        const inwardOffset = state.leader.x < activeStage.centerX ? 0.34 : -0.34;
        state.leader.facingYaw = lerpAngle(
          state.leader.facingYaw,
          wrapAngle(activeStage.facingYaw + inwardOffset),
          1 - Math.exp(-8 * dt),
        );
      }
    }
  }

  // Update live placement preview ahead of moving leader when in PlacePerformanceArea
  if (state.phase === "PlacePerformanceArea" && state.placementDraft && planarDist > 0.001) {
    const dist = 2.15;
    state.placementDraft.centerX = state.leader.x + Math.sin(state.leader.facingYaw) * dist;
    state.placementDraft.centerZ = state.leader.z + Math.cos(state.leader.facingYaw) * dist;
    const check = validateStagePlacementOnMap(
      state.locationId,
      state.placementDraft.centerX,
      state.placementDraft.centerZ,
      state.placementDraft.radius,
    );
    state.placementDraft.valid = check.valid;
    state.placementDraft.invalidReason = check.reason;
  }

  // Check walkable corridor doorways for legacy standalone wings — NEVER teleport off unified Studio 404 hubs!
  if (
    state.locationId !== "theater" &&
    state.locationId !== "s404-habitat-map" &&
    state.portalCooldownSec <= 0 &&
    planarDist > 0.0005 &&
    state.phase !== "PlacePerformanceArea"
  ) {
    const hitPortal = findTriggeredMapPortal(state.locationId, state.leader.x, state.leader.z);
    if (hitPortal && hitPortal.kind === "corridor") {
      applyPlayStudioCommand(state, {
        type: "travelToLocation",
        locationId: hitPortal.targetWorldId,
        spawn: hitPortal.targetSpawn,
      });
      return;
    }
  }

  // Step autonomous NPC Actors (`S-27` finite-state machine, marks, separation & cast traits)
  stepPlayActorsAI(state, dt);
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
  };
};
