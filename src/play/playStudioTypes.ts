/**
 * Pure Domain Types for the Studio 404 `?play` 3D Film-Design Studio (`S-24`).
 * Zero React, DOM, Web Audio, or Three.js imports (`clean-architecture`).
 */
import type { RendererBackendSummary } from "../stage/webgpu/gpuTelemetry.ts";
import type { StageAcousticProfile, StageWorldId } from "../stage/stageWorlds.ts";

export type PlayGamePhase =
  | "Explore"
  | "FollowLeader"
  | "PlacePerformanceArea"
  | "Performing"
  | "MapOverview";

export type PlayerRigMode = "papercraft" | "procedural-3d" | "blender-glb";

export type PlayActorFollowMode = "follow" | "hold" | "marks";

export type PlayActorStateKind =
  | "IdleOnSet"
  | "FollowDirector"
  | "WalkToMark"
  | "HoldMark"
  | "PerformScene"
  | "ReactCue";

export type PlayActorMood = "focused" | "humming" | "checking-mark" | "performing";

export type PlayActorTraitBias =
  | "tempo-grid"
  | "power-rig"
  | "beat-lag"
  | "mark-snap"
  | "av-tether";

export type StageFormationKind = "solo" | "quartet" | "chorus";

export type StageShotPreset = "wide" | "medium" | "closeup";

export type ShowWorldId = "studio-404" | "macdonald-farm";

export type MovableModuleKind = "cardboard-cutout" | "3d-model" | "stage-deck" | "practical-prop";

export interface MovableModuleTransform {
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
}

export interface MovableModuleSummary {
  readonly id: string;
  readonly worldId: StageWorldId;
  readonly showId: ShowWorldId;
  readonly label: string;
  readonly kind: MovableModuleKind;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly defaultX: number;
  readonly defaultZ: number;
  readonly defaultRotY: number;
  readonly footprintRadius: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  readonly selected: boolean;
  readonly settling: boolean;
}

export interface MovableSetSnapConfig {
  readonly enabled: boolean;
  readonly gridMeters: number;
  readonly angleDeg: number;
}

export type CinemaLightingPresetId =
  | "daylight"
  | "golden-hour"
  | "blue-hour"
  | "night-stage"
  | "blackout-hold";

export type CinemaDebugMode = "normal" | "clay-shadows" | "practical-only" | "shadow-frustum";

export type MaterialDebugMode = "normal" | "pom-height" | "roughness";

export type CinemaCameraRigMode =
  | "director-follow"
  | "free-cam"
  | "tabletop-overview"
  | "cinema-dolly"
  | "moppet-eye";

export type FilmMaskDebugMode = "composite" | "chroma-key" | "pink-sockets" | "blackout-sockets";

export interface FilmMaskTelemetry {
  readonly worldId: StageWorldId;
  readonly debugMode: FilmMaskDebugMode;
  readonly chromaMode: "green" | "blue";
  readonly socketGlowIntensity: number;
  readonly chromaDespill: number;
  readonly audioRms: number;
  readonly socketCount: number;
}

export type Studio404FloorLevel = "1F" | "2F" | "B1";

export interface Studio404MapSpaceSummary {
  readonly id: string;
  readonly name: string;
  readonly level: Studio404FloorLevel;
  readonly kind: "zone" | "action";
  readonly centerM: readonly [number, number, number];
  readonly sizeM: readonly [number, number, number];
  readonly spawnM: readonly [number, number, number];
}

export interface Studio404FullMapTelemetry {
  readonly worldId: StageWorldId;
  readonly spaceCount: number;
  readonly activeSpaceId: string;
  readonly activeSpaceName: string;
  readonly activeLevel: Studio404FloorLevel;
  readonly tourEnabled: boolean;
  readonly tourProgress: number;
}

export interface Studio404DuMaquetteTelemetry {
  readonly visible: boolean;
  readonly duFitDebugVisible: boolean;
  readonly worldId: StageWorldId;
  readonly zoneCount: number;
  readonly actionSpaceCount: number;
  readonly movableWagonCount: number;
  readonly metersPer100Du: number;
}

export interface CinemaPostSettings {
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly postEnabled: boolean;
  readonly bloomIntensity: number;
  readonly dofEnabled: boolean;
  readonly dofFocus: number;
  readonly dofStrength: number;
  readonly exposure: number;
}

export interface CinemaPostTelemetry extends CinemaPostSettings {
  readonly worldId: StageWorldId;
  readonly toneMapper: "AgX";
  readonly rendererAttached: boolean;
}

export interface StudioMaterialsAtmosphereTelemetry {
  readonly worldId: StageWorldId;
  readonly pomEnabled: boolean;
  readonly pomDepth: number;
  readonly roughOverlayEnabled: boolean;
  readonly hazeIntensity: number;
  readonly godRayIntensity: number;
  readonly smokeIntensity: number;
  readonly materialDebugMode: MaterialDebugMode;
}

export interface CinemaLightingTelemetry {
  readonly preset: CinemaLightingPresetId;
  readonly debugMode: CinemaDebugMode;
  readonly worldId: StageWorldId;
  readonly shadowFrustumSize: number;
  readonly shadowMapSize: number;
  readonly shadowTexelWorldSize: number;
  readonly shadowBias: number;
  readonly shadowNormalBias: number;
  readonly shadowNear: number;
  readonly shadowFar: number;
  readonly keyDirection: { readonly x: number; readonly y: number; readonly z: number };
  readonly keyIntensity: number;
  readonly hemiIntensity: number;
  readonly envIntensity: number;
  readonly activePracticalCount: number;
  readonly contactGroundingCount: number;
}

export interface CinemaStageAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw?: number;
  readonly radius?: number;
}

export interface CinemaLightingRigController {
  getPreset(): CinemaLightingPresetId;
  setPreset(preset: CinemaLightingPresetId): void;
  getDebugMode(): CinemaDebugMode;
  setDebugMode(mode: CinemaDebugMode): void;
  getTelemetry(): CinemaLightingTelemetry;
  setStageAnchor(anchor: CinemaStageAnchor | null): void;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
}

export interface ActorBlockingMark {
  readonly castId: string;
  readonly x: number;
  readonly z: number;
  readonly facingYaw: number;
}

export interface PlayActorRuntimeState {
  readonly castId: string;
  readonly voiceId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facingYaw: number;
  headLookYaw: number;
  stridePhase: number;
  speed: number;
  actorState: PlayActorStateKind;
  mood: PlayActorMood;
  readonly traitBias: PlayActorTraitBias;
  assignedMark: ActorBlockingMark | null;
  cueUntilSec: number;
}

export interface PlayLeaderState {
  castId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facingYaw: number;
  bankRad: number;
  stridePhase: number;
  speed: number;
  cueUntilSec: number;
  waypoint: { readonly x: number; readonly z: number } | null;
}

export interface StagePlacementDraft {
  centerX: number;
  centerZ: number;
  facingYaw: number;
  radius: number;
  formationKind: StageFormationKind;
  shotPreset: StageShotPreset;
  valid: boolean;
  invalidReason?: string;
}

export interface StageCameraShotSpec {
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeZ: number;
  readonly lookX: number;
  readonly lookY: number;
  readonly lookZ: number;
  readonly fovDeg: number;
}

export interface StageCameraShotMap {
  readonly wide: StageCameraShotSpec;
  readonly medium: StageCameraShotSpec;
  readonly closeup: StageCameraShotSpec;
}

export interface PlacedPerformanceStage {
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
  readonly cameraShots: StageCameraShotMap;
  readonly lightingMood: "arena-lit" | "warm-spotlight";
  readonly acoustics: StageAcousticProfile;
  readonly assignedSongId: string;
  readonly actorMarks: readonly ActorBlockingMark[];
  readonly createdAtSec: number;
}

export interface PlayStudioState {
  phase: PlayGamePhase;
  locationId: StageWorldId;
  rigMode: PlayerRigMode;
  followMode: PlayActorFollowMode;
  leader: PlayLeaderState;
  actors: PlayActorRuntimeState[];
  moveInput: {
    forward: number;
    right: number;
    sprint: boolean;
  };
  cameraOrbitYaw: number;
  cameraOrbitPitch: number;
  cameraZoom: number;
  placementDraft: StagePlacementDraft | null;
  activeStageId: string | null;
  rehearsingSong: boolean;
  savedStages: PlacedPerformanceStage[];
  activeSongId: string;
  simTimeSec: number;
  portalCooldownSec: number;
  gpuStatus: RendererBackendSummary | null;
  cinemaLightingPreset: CinemaLightingPresetId;
  cinemaDebugMode: CinemaDebugMode;
  cinemaTelemetry: CinemaLightingTelemetry | null;
  moveSetMode: boolean;
  movableSnapEnabled: boolean;
  colliderDebugVisible: boolean;
  selectedModuleId: string | null;
  movableModules: readonly MovableModuleSummary[];
  roughOverlayEnabled: boolean;
  pomEnabled: boolean;
  pomDepth: number;
  hazeIntensity: number;
  godRayIntensity: number;
  smokeIntensity: number;
  materialDebugMode: MaterialDebugMode;
  materialsTelemetry: StudioMaterialsAtmosphereTelemetry | null;
  cameraRigMode: CinemaCameraRigMode;
  castScaleMode: "auto" | "1x" | "2.5x";
  postEnabled: boolean;
  bloomIntensity: number;
  dofEnabled: boolean;
  dofStrength: number;
  cinemaPostTelemetry: CinemaPostTelemetry | null;
  duMaquetteVisible: boolean;
  duFitDebugVisible: boolean;
  duMaquetteTelemetry: Studio404DuMaquetteTelemetry | null;
  filmMaskDebugMode: FilmMaskDebugMode;
  filmMaskChromaMode: "green" | "blue";
  filmMaskSocketGlow: number;
  filmMaskChromaDespill: number;
  filmMaskTelemetry: FilmMaskTelemetry | null;
  fullMapSpaces: readonly Studio404MapSpaceSummary[];
  activeSpaceId: string | null;
  activeSpaceName: string | null;
  fullMapTourEnabled: boolean;
  fullMapTelemetry: Studio404FullMapTelemetry | null;
  soloSubject: boolean;
  abcComparisonEnabled: boolean;
}

export interface PlayHudActorMarker {
  readonly castId: string;
  readonly x: number;
  readonly z: number;
  readonly state: PlayActorStateKind;
}

export interface PlayHudSnapshot {
  readonly phase: PlayGamePhase;
  readonly showId: ShowWorldId;
  readonly locationId: StageWorldId;
  readonly rigMode: PlayerRigMode;
  readonly scene3dReady: boolean;
  readonly followMode: PlayActorFollowMode;
  readonly leaderCastId: string;
  readonly leaderX: number;
  readonly leaderZ: number;
  readonly leaderYaw: number;
  readonly actorCount: number;
  readonly actorsOnMarksCount: number;
  readonly actorPositions: readonly PlayHudActorMarker[];
  readonly placementDraft: StagePlacementDraft | null;
  readonly activeStage: PlacedPerformanceStage | null;
  readonly rehearsingSong: boolean;
  readonly savedStagesForLocation: readonly PlacedPerformanceStage[];
  readonly activeSongId: string;
  readonly gpuStatus: RendererBackendSummary | null;
  readonly cinemaLightingPreset: CinemaLightingPresetId;
  readonly cinemaDebugMode: CinemaDebugMode;
  readonly cinemaTelemetry: CinemaLightingTelemetry | null;
  readonly moveSetMode: boolean;
  readonly movableSnapEnabled: boolean;
  readonly colliderDebugVisible: boolean;
  readonly selectedModuleId: string | null;
  readonly movableModules: readonly MovableModuleSummary[];
  readonly roughOverlayEnabled: boolean;
  readonly pomEnabled: boolean;
  readonly pomDepth: number;
  readonly hazeIntensity: number;
  readonly godRayIntensity: number;
  readonly smokeIntensity: number;
  readonly materialDebugMode: MaterialDebugMode;
  readonly materialsTelemetry: StudioMaterialsAtmosphereTelemetry | null;
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly castScaleMode: "auto" | "1x" | "2.5x";
  readonly postEnabled: boolean;
  readonly bloomIntensity: number;
  readonly dofEnabled: boolean;
  readonly dofStrength: number;
  readonly cinemaPostTelemetry: CinemaPostTelemetry | null;
  readonly duMaquetteVisible: boolean;
  readonly duFitDebugVisible: boolean;
  readonly duMaquetteTelemetry: Studio404DuMaquetteTelemetry | null;
  readonly filmMaskDebugMode: FilmMaskDebugMode;
  readonly filmMaskChromaMode: "green" | "blue";
  readonly filmMaskSocketGlow: number;
  readonly filmMaskChromaDespill: number;
  readonly filmMaskTelemetry: FilmMaskTelemetry | null;
  readonly fullMapSpaces: readonly Studio404MapSpaceSummary[];
  readonly activeSpaceId: string | null;
  readonly activeSpaceName: string | null;
  readonly fullMapTourEnabled: boolean;
  readonly fullMapTelemetry: Studio404FullMapTelemetry | null;
  readonly soloSubject: boolean;
  readonly abcComparisonEnabled: boolean;
}

export type PlayStudioCommand =
  | { readonly type: "setMoveInput"; readonly forward: number; readonly right: number; readonly sprint?: boolean }
  | { readonly type: "orbitCamera"; readonly deltaYaw: number; readonly deltaPitch: number }
  | { readonly type: "zoomCamera"; readonly deltaZoom: number }
  | { readonly type: "setWaypoint"; readonly x: number; readonly z: number }
  | { readonly type: "clearWaypoint" }
  | { readonly type: "selectLeader"; readonly castId: string }
  | { readonly type: "toggleRigMode" }
  | { readonly type: "setRigMode"; readonly mode: PlayerRigMode }
  | { readonly type: "toggleFollowMode" }
  | { readonly type: "rallyActors" }
  | { readonly type: "holdActors" }
  | { readonly type: "beginPlaceStage" }
  | {
      readonly type: "adjustStageDraft";
      readonly deltaX?: number;
      readonly deltaZ?: number;
      readonly setCenter?: { readonly x: number; readonly z: number };
      readonly deltaYaw?: number;
      readonly radius?: number;
      readonly formationKind?: StageFormationKind;
      readonly shotPreset?: StageShotPreset;
    }
  | { readonly type: "cancelPlaceStage" }
  | { readonly type: "confirmPlaceStage"; readonly openEditor?: boolean }
  | { readonly type: "hydrateSavedStages"; readonly stages: readonly PlacedPerformanceStage[] }
  | { readonly type: "activateSavedStage"; readonly stageId: string }
  | { readonly type: "setActiveStageShot"; readonly shotPreset: StageShotPreset }
  | { readonly type: "deleteSavedStage"; readonly stageId: string }
  | { readonly type: "strikeActiveStage"; readonly deleteBookmark?: boolean }
  | { readonly type: "startStagePerformance" }
  | { readonly type: "stopStagePerformance" }
  | { readonly type: "setActiveSong"; readonly songId: string }
  | { readonly type: "switchShow"; readonly showId: ShowWorldId }
  | { readonly type: "travelToLocation"; readonly locationId: StageWorldId; readonly spawn?: { readonly x: number; readonly z: number; readonly facingYaw: number } }
  | { readonly type: "toggleMapOverview" }
  | { readonly type: "triggerActorCue" }
  | { readonly type: "setCinemaLightingPreset"; readonly preset: CinemaLightingPresetId }
  | { readonly type: "setCinemaDebugMode"; readonly mode: CinemaDebugMode }
  | { readonly type: "toggleMoveSetMode"; readonly enabled?: boolean }
  | { readonly type: "selectMovableModule"; readonly moduleId: string | null }
  | { readonly type: "rotateMovableModule"; readonly moduleId: string; readonly deltaRad: number }
  | { readonly type: "toggleMovableSnap" }
  | { readonly type: "toggleColliderDebug" }
  | { readonly type: "saveMovableLayout" }
  | { readonly type: "resetMovableLayout" }
  | { readonly type: "setRoughOverlayEnabled"; readonly enabled: boolean }
  | { readonly type: "setPomEnabled"; readonly enabled: boolean }
  | { readonly type: "setPomDepth"; readonly depth: number }
  | { readonly type: "setHazeIntensity"; readonly intensity: number }
  | { readonly type: "setGodRayIntensity"; readonly intensity: number }
  | { readonly type: "setSmokeIntensity"; readonly intensity: number }
  | { readonly type: "setMaterialDebugMode"; readonly mode: MaterialDebugMode }
  | { readonly type: "setCameraRigMode"; readonly mode: CinemaCameraRigMode }
  | { readonly type: "setCastScaleMode"; readonly mode: "auto" | "1x" | "2.5x" }
  | { readonly type: "cycleCameraRigMode" }
  | { readonly type: "setPostEnabled"; readonly enabled: boolean }
  | { readonly type: "setBloomIntensity"; readonly intensity: number }
  | { readonly type: "setDofEnabled"; readonly enabled: boolean }
  | { readonly type: "setDofStrength"; readonly strength: number }
  | { readonly type: "setDuMaquetteVisible"; readonly visible: boolean }
  | { readonly type: "setDuFitDebugVisible"; readonly visible: boolean }
  | { readonly type: "setFilmMaskDebugMode"; readonly mode: FilmMaskDebugMode }
  | { readonly type: "setFilmMaskChromaMode"; readonly mode: "green" | "blue" }
  | { readonly type: "setFilmMaskSocketGlow"; readonly glow: number }
  | { readonly type: "setFilmMaskChromaDespill"; readonly despill: number }
  | { readonly type: "toggleFullMapTour"; readonly enabled?: boolean }
  | { readonly type: "jumpToMapSpace"; readonly x: number; readonly z: number; readonly y?: number }
  | { readonly type: "triggerPopUpFold" }
  | { readonly type: "toggleSoloSubject"; readonly enabled?: boolean }
  | { readonly type: "toggleAbcComparison"; readonly enabled?: boolean };
