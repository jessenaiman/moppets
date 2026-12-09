/**
 * Shared interface definitions & module helpers for the imperative Three.js Play Stage host.
 */
import type * as THREE from "three";
import type { TiltShiftPost } from "../stage/papercraft/tiltShiftPost.ts";
import type { StudioWorldRig, StudioWorldUpdateParams } from "../stage/studioWorlds3D.ts";
import type { Studio404CadShell3D } from "../stage/worlds/studio404CadShell3D.ts";
import type {
  CinemaCameraRigMode,
  CinemaDebugMode,
  CinemaLightingPresetId,
  CinemaLightingRigController,
  CinemaPostTelemetry,
  CinemaStageAnchor,
  FilmMaskDebugMode,
  FilmMaskTelemetry,
  MaterialDebugMode,
  MovableModuleSummary,
  MovableModuleTransform,
  MovableSetSnapConfig,
  Studio404DuMaquetteTelemetry,
  Studio404FullMapTelemetry,
  Studio404MapSpaceSummary,
  StudioMaterialsAtmosphereTelemetry,
} from "./playStudioTypes.ts";

export type CadCameraPreset = "proscenium" | "auditorium" | "closeup" | "free";

export interface Studio404FullMapControllerLike {
  listSpaces(): readonly Studio404MapSpaceSummary[];
  getActiveSpace(x: number, y: number, z: number): Studio404MapSpaceSummary;
  isTourEnabled(): boolean;
  setTourEnabled(enabled: boolean): void;
  getTourProgress(): number;
  getTelemetry(): Studio404FullMapTelemetry;
  isFolded?(): boolean;
  setFolded?(folded: boolean): void;
  triggerPopUpFold?(): boolean;
}

export interface Studio404DuMaquetteControllerLike {
  isVisible(): boolean;
  setVisible(visible: boolean): void;
  isDuFitDebugVisible(): boolean;
  setDuFitDebugVisible(visible: boolean): void;
  getTelemetry(): Studio404DuMaquetteTelemetry;
}

export interface FilmMaskCompositorControllerLike {
  setDebugMode(mode: FilmMaskDebugMode): void;
  setChromaMode?(mode: "green" | "blue"): void;
  setSocketGlowIntensity(intensity: number): void;
  setChromaDespill(despill: number): void;
  setAudioRms(rms: number): void;
  getTelemetry(): FilmMaskTelemetry;
}

export interface CinemaPostPipelineControllerLike {
  getTelemetry(): CinemaPostTelemetry;
  setCameraRigMode(mode: CinemaCameraRigMode): void;
  setPostEnabled(enabled: boolean): void;
  setBloomIntensity(intensity: number): void;
  setDofEnabled(enabled: boolean): void;
  setDofStrength(strength: number): void;
  applyToRenderer(
    renderer: { toneMapping: THREE.ToneMapping; toneMappingExposure: number },
    tiltShift?: TiltShiftPost | null,
  ): void;
}

export interface StudioMaterialsAtmosphereControllerLike {
  getTelemetry(): StudioMaterialsAtmosphereTelemetry;
  setRoughOverlayEnabled(enabled: boolean): void;
  setPomEnabled(enabled: boolean): void;
  setPomDepth(depth: number): void;
  setHazeIntensity(intensity: number): void;
  setGodRayIntensity(intensity: number): void;
  setSmokeIntensity(intensity: number): void;
  setMaterialDebugMode(mode: MaterialDebugMode): void;
}

export interface MovableStudioSetControllerLike {
  listModules(worldId?: string): readonly MovableModuleSummary[];
  getSelectedModuleId(): string | null;
  selectModule(moduleId: string | null): MovableModuleSummary | null;
  pickModuleAtRay(raycaster: THREE.Raycaster): MovableModuleSummary | null;
  moveModule(
    moduleId: string,
    x: number,
    z: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  rotateModule(
    moduleId: string,
    deltaRad: number,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  setModuleTransform?(
    moduleId: string,
    transform: Partial<MovableModuleTransform>,
    options?: { readonly snap?: boolean; readonly immediate?: boolean },
  ): MovableModuleSummary | null;
  dropModule(moduleId: string): void;
  getSnapConfig(): MovableSetSnapConfig;
  setSnapConfig(config: Partial<MovableSetSnapConfig>): MovableSetSnapConfig;
  isColliderDebugVisible(): boolean;
  setColliderDebugVisible(visible: boolean): void;
  saveLayout(worldId?: string): void;
  loadLayout(worldId?: string): boolean;
  resetLayout(worldId?: string): void;
}

export type StudioWorldRigWithCinema = StudioWorldRig & {
  readonly cinemaLighting?: CinemaLightingRigController & {
    setForceSingleSidedClay?(enabled: boolean): void;
  };
  readonly movableSet?: MovableStudioSetControllerLike;
  readonly materialsAtmosphere?: StudioMaterialsAtmosphereControllerLike;
  readonly cinemaPost?: CinemaPostPipelineControllerLike;
  readonly duMaquette?: Studio404DuMaquetteControllerLike;
  readonly filmMask?: FilmMaskCompositorControllerLike;
  readonly fullMap?: Studio404FullMapControllerLike;
  readonly cadShell?: Studio404CadShell3D;
};

export type StudioWorldUpdateParamsWithCinema = StudioWorldUpdateParams & {
  readonly cinemaPreset?: CinemaLightingPresetId;
  readonly cinemaDebugMode?: CinemaDebugMode;
  readonly cinemaStageAnchor?: CinemaStageAnchor | null;
};

export const dedupeMovableModules = (
  modules: readonly MovableModuleSummary[],
): MovableModuleSummary[] => {
  const byLabel = new Map<string, MovableModuleSummary>();
  for (const mod of modules) {
    const existing = byLabel.get(mod.label);
    if (!existing || (mod.id.startsWith("fullmap-") && !existing.id.startsWith("fullmap-"))) {
      byLabel.set(mod.label, mod);
    }
  }
  return [...byLabel.values()];
};
