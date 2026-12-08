/**
 * Imperative 60 Hz `?play` Coordinator & Throttled HUD Port (`S-24` / `D-19`).
 *
 * Separates the 60 Hz mutable Three.js/WebGPU simulation state from React's render tree:
 *  - `step(dt)` advances `PlayStudioState` at 60 Hz with ZERO React notifications on continuous ticks
 *    unless the 100 ms HUD throttle window has elapsed and HUD-visible fields changed.
 *  - `dispatch(cmd)` applies discrete user commands and notifies HUD subscribers immediately.
 *  - `StageEditorHandoffPort` lets confirming a placed stage (`D-19`) transition cleanly into the
 *    standard **Stage Editor** view with the captured static stage & blocking marks applied.
 */
import type { RendererBackendSummary } from "../stage/webgpu/gpuTelemetry.ts";
import type { StageAcousticProfile, StageWorldId } from "../stage/stageWorlds.ts";
import type { SpatialListenerTransform } from "./playZoneAcoustics.ts";
import {
  applyPlayStudioCommand,
  buildPlayHudSnapshot,
  createInitialPlayStudioState,
  stepPlayStudioSimulation,
} from "./playStudioSimulation.ts";
import type {
  CinemaLightingTelemetry,
  CinemaPostTelemetry,
  FilmMaskTelemetry,
  MovableModuleSummary,
  PlacedPerformanceStage,
  PlayHudSnapshot,
  PlayStudioCommand,
  PlayStudioState,
  Studio404DuMaquetteTelemetry,
  Studio404FullMapTelemetry,
  Studio404MapSpaceSummary,
  StudioMaterialsAtmosphereTelemetry,
} from "./playStudioTypes.ts";

const CINEMA_POST_STORAGE_KEY = "moppet-choir.cinema-post.v1";

export interface MovableSetActionPort {
  selectModule(moduleId: string | null): void;
  rotateModule(moduleId: string, deltaRad: number, snap: boolean): void;
  setSnapEnabled(enabled: boolean): void;
  setColliderDebugVisible(visible: boolean): void;
  saveLayout(worldId: StageWorldId): void;
  resetLayout(worldId: StageWorldId): void;
  syncModules(worldId: StageWorldId): readonly MovableModuleSummary[];
  triggerPopUpFold?(): void;
}

export interface StageEditorHandoffPort {
  openStageInEditor(stage: PlacedPerformanceStage): void;
}

export interface StageBookmarkStoragePort {
  loadStages(): readonly PlacedPerformanceStage[];
  saveStages(stages: readonly PlacedPerformanceStage[]): void;
}

export interface PlayActorVocalCuePort {
  triggerScoutCue(params: {
    readonly castId: string;
    readonly voiceId: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }): void;
  syncZoneAcoustics?(worldId: StageWorldId, overrideProfile?: StageAcousticProfile): void;
  updateListener?(pose: SpatialListenerTransform): void;
  triggerFootstep?(x: number, y: number, z: number): void;
  triggerStageSnap?(x: number, y: number, z: number): void;
  triggerSlateClick?(x: number, y: number, z: number): void;
  onSongSelected?(songId: string): void;
  startStageSong?(songId: string): void;
  stopAllScoutingAudio?(): void;
}

export type PlaySpatialAudioPort = PlayActorVocalCuePort;

const HUD_THROTTLE_SEC = 0.1;

export class PlayStudioController {
  private state: PlayStudioState = createInitialPlayStudioState("theater", "tabby-solo");
  private latestSnapshot: PlayHudSnapshot = buildPlayHudSnapshot(this.state);
  private hudAccumSec = 0;
  private readonly hudListeners = new Set<(snapshot: PlayHudSnapshot) => void>();
  private editorHandoff: StageEditorHandoffPort | null = null;
  private bookmarkStorage: StageBookmarkStoragePort | null = null;
  private vocalCuePort: PlayActorVocalCuePort | null = null;
  private movableSetPort: MovableSetActionPort | null = null;

  configurePorts(ports: {
    readonly editorHandoff?: StageEditorHandoffPort;
    readonly bookmarkStorage?: StageBookmarkStoragePort;
    readonly vocalCuePort?: PlayActorVocalCuePort;
    readonly movableSetPort?: MovableSetActionPort | null;
  }): void {
    if (ports.editorHandoff !== undefined) this.editorHandoff = ports.editorHandoff;
    if (ports.bookmarkStorage !== undefined) this.bookmarkStorage = ports.bookmarkStorage;
    if (ports.vocalCuePort !== undefined) this.vocalCuePort = ports.vocalCuePort;
    if (ports.movableSetPort !== undefined) this.movableSetPort = ports.movableSetPort;
  }

  setMovableModules(modules: readonly MovableModuleSummary[], selectedId?: string | null): void {
    this.state.movableModules = modules;
    if (selectedId !== undefined) {
      this.state.selectedModuleId = selectedId;
    }
    this.emitHudSnapshot();
  }

  saveMovableSetBeforeEditorHandoff(): void {
    this.movableSetPort?.saveLayout(this.state.locationId);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          CINEMA_POST_STORAGE_KEY,
          JSON.stringify({
            cameraRigMode: this.state.cameraRigMode,
            postEnabled: this.state.postEnabled,
            bloomIntensity: this.state.bloomIntensity,
            dofEnabled: this.state.dofEnabled,
            dofStrength: this.state.dofStrength,
          }),
        );
      } catch {
        // ignore storage errors
      }
    }
  }

  hydrateSavedStagesFromPort(): readonly PlacedPerformanceStage[] {
    if (!this.bookmarkStorage) return this.state.savedStages;
    const stages = this.bookmarkStorage.loadStages();
    applyPlayStudioCommand(this.state, { type: "hydrateSavedStages", stages });
    this.emitHudSnapshot();
    return stages;
  }

  getState(): PlayStudioState {
    return this.state;
  }

  getHudSnapshot(): PlayHudSnapshot {
    return this.latestSnapshot;
  }

  setGpuStatus(status: RendererBackendSummary): void {
    this.state.gpuStatus = status;
    this.emitHudSnapshot();
  }

  setCinemaLightingTelemetry(telemetry: CinemaLightingTelemetry | null): void {
    const prev = this.state.cinemaTelemetry;
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.preset !== telemetry.preset ||
          prev.debugMode !== telemetry.debugMode ||
          prev.worldId !== telemetry.worldId ||
          prev.shadowFrustumSize !== telemetry.shadowFrustumSize ||
          prev.shadowMapSize !== telemetry.shadowMapSize ||
          prev.shadowBias !== telemetry.shadowBias ||
          prev.shadowNormalBias !== telemetry.shadowNormalBias ||
          prev.activePracticalCount !== telemetry.activePracticalCount ||
          prev.contactGroundingCount !== telemetry.contactGroundingCount ||
          Math.abs(prev.keyIntensity - telemetry.keyIntensity) > 0.01 ||
          Math.abs(prev.hemiIntensity - telemetry.hemiIntensity) > 0.01;
    this.state.cinemaTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  setMaterialsTelemetry(telemetry: StudioMaterialsAtmosphereTelemetry | null): void {
    const prev = this.state.materialsTelemetry;
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.worldId !== telemetry.worldId ||
          prev.pomEnabled !== telemetry.pomEnabled ||
          prev.roughOverlayEnabled !== telemetry.roughOverlayEnabled ||
          prev.materialDebugMode !== telemetry.materialDebugMode ||
          Math.abs(prev.pomDepth - telemetry.pomDepth) > 0.0005 ||
          Math.abs(prev.hazeIntensity - telemetry.hazeIntensity) > 0.005 ||
          Math.abs(prev.godRayIntensity - telemetry.godRayIntensity) > 0.005 ||
          Math.abs(prev.smokeIntensity - telemetry.smokeIntensity) > 0.005;
    this.state.materialsTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  setCinemaPostTelemetry(telemetry: CinemaPostTelemetry | null): void {
    const prev = this.state.cinemaPostTelemetry;
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.worldId !== telemetry.worldId ||
          prev.cameraRigMode !== telemetry.cameraRigMode ||
          prev.postEnabled !== telemetry.postEnabled ||
          prev.dofEnabled !== telemetry.dofEnabled ||
          prev.toneMapper !== telemetry.toneMapper ||
          prev.rendererAttached !== telemetry.rendererAttached ||
          Math.abs(prev.bloomIntensity - telemetry.bloomIntensity) > 0.005 ||
          Math.abs(prev.dofStrength - telemetry.dofStrength) > 0.005 ||
          Math.abs(prev.exposure - telemetry.exposure) > 0.005;
    this.state.cinemaPostTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  setDuMaquetteTelemetry(telemetry: Studio404DuMaquetteTelemetry | null): void {
    const prev = this.state.duMaquetteTelemetry;
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.worldId !== telemetry.worldId ||
          prev.visible !== telemetry.visible ||
          prev.duFitDebugVisible !== telemetry.duFitDebugVisible ||
          prev.zoneCount !== telemetry.zoneCount ||
          prev.actionSpaceCount !== telemetry.actionSpaceCount ||
          prev.movableWagonCount !== telemetry.movableWagonCount;
    this.state.duMaquetteTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  setFilmMaskTelemetry(telemetry: FilmMaskTelemetry | null): void {
    const prev = this.state.filmMaskTelemetry;
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.worldId !== telemetry.worldId ||
          prev.debugMode !== telemetry.debugMode ||
          prev.chromaMode !== telemetry.chromaMode ||
          prev.socketCount !== telemetry.socketCount ||
          Math.abs(prev.socketGlowIntensity - telemetry.socketGlowIntensity) > 0.01 ||
          Math.abs(prev.chromaDespill - telemetry.chromaDespill) > 0.01 ||
          Math.abs(prev.audioRms - telemetry.audioRms) > 0.03;
    this.state.filmMaskTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  setFullMapSpaces(spaces: readonly Studio404MapSpaceSummary[]): void {
    this.state.fullMapSpaces = spaces;
    this.emitHudSnapshot();
  }

  setFullMapTelemetry(telemetry: Studio404FullMapTelemetry | null): void {
    const prev = this.state.fullMapTelemetry;
    if (telemetry) {
      this.state.activeSpaceId = telemetry.activeSpaceId;
      this.state.activeSpaceName = telemetry.activeSpaceName;
    }
    const changed =
      prev === null || telemetry === null
        ? prev !== telemetry
        : prev.worldId !== telemetry.worldId ||
          prev.activeSpaceId !== telemetry.activeSpaceId ||
          prev.activeLevel !== telemetry.activeLevel ||
          prev.tourEnabled !== telemetry.tourEnabled ||
          prev.spaceCount !== telemetry.spaceCount ||
          Math.abs(prev.tourProgress - telemetry.tourProgress) > 0.02;
    this.state.fullMapTelemetry = telemetry;
    if (changed) {
      this.emitHudSnapshot();
    }
  }

  reset(locationId = this.state.locationId, songId = this.state.activeSongId): void {
    this.vocalCuePort?.stopAllScoutingAudio?.();
    const prevGpu = this.state.gpuStatus;
    const prevSaved = this.state.savedStages;
    const prevPreset = this.state.cinemaLightingPreset;
    const prevDebug = this.state.cinemaDebugMode;
    const prevRough = this.state.roughOverlayEnabled;
    const prevPom = this.state.pomEnabled;
    const prevPomDepth = this.state.pomDepth;
    const prevHaze = this.state.hazeIntensity;
    const prevGodRay = this.state.godRayIntensity;
    const prevSmoke = this.state.smokeIntensity;
    const prevMatDebug = this.state.materialDebugMode;
    const prevCamRig = this.state.cameraRigMode;
    const prevPost = this.state.postEnabled;
    const prevBloom = this.state.bloomIntensity;
    const prevDof = this.state.dofEnabled;
    const prevDofStr = this.state.dofStrength;
    const prevDuMaq = this.state.duMaquetteVisible;
    const prevDuFit = this.state.duFitDebugVisible;
    const prevFmMode = this.state.filmMaskDebugMode;
    const prevFmChroma = this.state.filmMaskChromaMode;
    const prevFmGlow = this.state.filmMaskSocketGlow;
    const prevFmDespill = this.state.filmMaskChromaDespill;
    const prevSpaces = this.state.fullMapSpaces;
    this.state = createInitialPlayStudioState(locationId, songId);
    this.state.gpuStatus = prevGpu;
    this.state.savedStages = prevSaved;
    this.state.cinemaLightingPreset = prevPreset;
    this.state.cinemaDebugMode = prevDebug;
    this.state.roughOverlayEnabled = prevRough;
    this.state.pomEnabled = prevPom;
    this.state.pomDepth = prevPomDepth;
    this.state.hazeIntensity = prevHaze;
    this.state.godRayIntensity = prevGodRay;
    this.state.smokeIntensity = prevSmoke;
    this.state.materialDebugMode = prevMatDebug;
    this.state.cameraRigMode = prevCamRig;
    this.state.postEnabled = prevPost;
    this.state.bloomIntensity = prevBloom;
    this.state.dofEnabled = prevDof;
    this.state.dofStrength = prevDofStr;
    this.state.duMaquetteVisible = prevDuMaq;
    this.state.duFitDebugVisible = prevDuFit;
    this.state.filmMaskDebugMode = prevFmMode;
    this.state.filmMaskChromaMode = prevFmChroma;
    this.state.filmMaskSocketGlow = prevFmGlow;
    this.state.filmMaskChromaDespill = prevFmDespill;
    this.state.fullMapSpaces = prevSpaces;
    this.hudAccumSec = 0;
    this.vocalCuePort?.syncZoneAcoustics?.(locationId);
    this.emitHudSnapshot();
  }

  updateAudioListener(pose: SpatialListenerTransform): void {
    this.vocalCuePort?.updateListener?.(pose);
  }

  notifyFootstep(x: number, y: number, z: number): void {
    this.vocalCuePort?.triggerFootstep?.(x, y, z);
  }

  dispatch(cmd: PlayStudioCommand): void {
    applyPlayStudioCommand(this.state, cmd);

    if (
      this.bookmarkStorage &&
      (cmd.type === "confirmPlaceStage" ||
        cmd.type === "setActiveStageShot" ||
        cmd.type === "deleteSavedStage" ||
        (cmd.type === "strikeActiveStage" && cmd.deleteBookmark))
    ) {
      this.bookmarkStorage.saveStages(this.state.savedStages);
    }

    if (cmd.type === "travelToLocation" || cmd.type === "switchShow") {
      this.vocalCuePort?.stopAllScoutingAudio?.();
      this.vocalCuePort?.syncZoneAcoustics?.(this.state.locationId);
      if (this.movableSetPort) {
        this.movableSetPort.selectModule(null);
        this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
      }
    } else if (cmd.type === "strikeActiveStage" || cmd.type === "stopStagePerformance") {
      this.vocalCuePort?.stopAllScoutingAudio?.();
    } else if (cmd.type === "setActiveSong") {
      this.vocalCuePort?.onSongSelected?.(this.state.activeSongId);
      if (this.state.rehearsingSong) {
        this.vocalCuePort?.startStageSong?.(this.state.activeSongId);
      }
    } else if (cmd.type === "startStagePerformance") {
      this.vocalCuePort?.startStageSong?.(this.state.activeSongId);
    } else if (cmd.type === "confirmPlaceStage" && this.state.activeStageId) {
      const placed = this.state.savedStages.find((s) => s.id === this.state.activeStageId);
      if (placed) {
        this.vocalCuePort?.syncZoneAcoustics?.(placed.locationId, placed.acoustics);
        this.vocalCuePort?.triggerStageSnap?.(placed.centerX, placed.centerY, placed.centerZ);
      }
    } else if (cmd.type === "activateSavedStage" && this.state.activeStageId) {
      const placed = this.state.savedStages.find((s) => s.id === this.state.activeStageId);
      if (placed) {
        this.vocalCuePort?.syncZoneAcoustics?.(placed.locationId, placed.acoustics);
      }
    } else if (cmd.type === "toggleMoveSetMode" && this.movableSetPort) {
      if (!this.state.moveSetMode) {
        this.movableSetPort.selectModule(null);
      }
      this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
    } else if (cmd.type === "selectMovableModule" && this.movableSetPort) {
      this.movableSetPort.selectModule(cmd.moduleId);
      this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
    } else if (cmd.type === "rotateMovableModule" && this.movableSetPort) {
      this.movableSetPort.rotateModule(cmd.moduleId, cmd.deltaRad, this.state.movableSnapEnabled);
      this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
    } else if (cmd.type === "toggleMovableSnap" && this.movableSetPort) {
      this.movableSetPort.setSnapEnabled(this.state.movableSnapEnabled);
    } else if (cmd.type === "toggleColliderDebug" && this.movableSetPort) {
      this.movableSetPort.setColliderDebugVisible(this.state.colliderDebugVisible);
    } else if (cmd.type === "saveMovableLayout" && this.movableSetPort) {
      this.movableSetPort.saveLayout(this.state.locationId);
      this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
    } else if (cmd.type === "resetMovableLayout" && this.movableSetPort) {
      this.movableSetPort.resetLayout(this.state.locationId);
      this.state.selectedModuleId = null;
      this.state.movableModules = this.movableSetPort.syncModules(this.state.locationId);
    } else if (cmd.type === "triggerPopUpFold" && this.movableSetPort) {
      this.movableSetPort.triggerPopUpFold?.();
    }

    if (cmd.type === "triggerActorCue" && this.vocalCuePort) {
      this.vocalCuePort.triggerSlateClick?.(this.state.leader.x, this.state.leader.y + 1.0, this.state.leader.z);
      const leadActor = this.state.actors[Math.floor(this.state.simTimeSec * 2) % Math.max(1, this.state.actors.length)];
      if (leadActor) {
        this.vocalCuePort.triggerScoutCue({
          castId: leadActor.castId,
          voiceId: leadActor.voiceId,
          x: leadActor.x,
          y: leadActor.y,
          z: leadActor.z,
        });
      }
      // Also cue a second harmony actor if available for a rich ensemble chord
      const secondActor = this.state.actors.find((a) => a.castId !== leadActor?.castId);
      if (secondActor) {
        this.vocalCuePort.triggerScoutCue({
          castId: secondActor.castId,
          voiceId: secondActor.voiceId,
          x: secondActor.x,
          y: secondActor.y,
          z: secondActor.z,
        });
      }
    }

    if (cmd.type === "confirmPlaceStage" && cmd.openEditor && this.state.activeStageId && this.editorHandoff) {
      const placed = this.state.savedStages.find((s) => s.id === this.state.activeStageId);
      if (placed) {
        this.saveMovableSetBeforeEditorHandoff();
        this.vocalCuePort?.stopAllScoutingAudio?.();
        this.editorHandoff.openStageInEditor(placed);
      }
    }

    this.emitHudSnapshot();
  }

  openActiveStageInEditor(): void {
    if (!this.state.activeStageId || !this.editorHandoff) return;
    const placed = this.state.savedStages.find((s) => s.id === this.state.activeStageId);
    if (placed) {
      this.saveMovableSetBeforeEditorHandoff();
      this.vocalCuePort?.stopAllScoutingAudio?.();
      this.editorHandoff.openStageInEditor(placed);
    }
  }

  step(dt: number): void {
    stepPlayStudioSimulation(this.state, dt);
    this.hudAccumSec += Math.max(0, dt);
    if (this.hudAccumSec >= HUD_THROTTLE_SEC) {
      this.hudAccumSec = 0;
      const next = buildPlayHudSnapshot(this.state);
      if (
        next.phase !== this.latestSnapshot.phase ||
        next.locationId !== this.latestSnapshot.locationId ||
        next.leaderX !== this.latestSnapshot.leaderX ||
        next.leaderZ !== this.latestSnapshot.leaderZ ||
        next.actorsOnMarksCount !== this.latestSnapshot.actorsOnMarksCount ||
        Boolean(next.placementDraft) !== Boolean(this.latestSnapshot.placementDraft)
      ) {
        this.latestSnapshot = next;
        for (const l of this.hudListeners) l(next);
      }
    }
  }

  subscribeHud(listener: (snapshot: PlayHudSnapshot) => void): () => void {
    this.hudListeners.add(listener);
    return () => {
      this.hudListeners.delete(listener);
    };
  }

  private emitHudSnapshot(): void {
    this.latestSnapshot = buildPlayHudSnapshot(this.state);
    for (const l of this.hudListeners) {
      l(this.latestSnapshot);
    }
  }
}

export const playStudioController = new PlayStudioController();
