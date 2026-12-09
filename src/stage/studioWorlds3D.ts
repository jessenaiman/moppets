/**
 * Real Three.js Multi-World 3D Stage Coordinator (`StudioWorldRig`).
 */
import * as THREE from "three";
import { CaravanSetpiece3D } from "./caravanSetpiece3D.ts";
import type { StageLightingMood } from "./stageDirectorStore.ts";
import {
  STUDIO_RISER_CENTER_Z,
  STUDIO_RISER_TALL_TOP_Y,
  STUDIO_RISER_TOP_Y,
  type SurfaceSample,
} from "./stageSurface.ts";
import { createSoftGlowTexture } from "./stageTextures.ts";
import type { StageWorldId } from "./stageWorlds.ts";
import { StorybookSetpiece3D } from "./storybookSetpiece3D.ts";
import { MakersBridgeWorld3D } from "./worlds/makersBridgeWorld3D.ts";
import { CanopyWorld3D, canopySurface } from "./worlds/canopyWorld3D.ts";
import { WinterFarmWorld3D, winterFarmSurface } from "./worlds/winterFarmWorld3D.ts";
import {
  BibleAtlasWorld3D,
  bibleAtlasSurface,
  isBibleWorldId,
  type BibleWorldId,
} from "./worlds/bibleAtlasWorld3D.ts";
import { CosmicWorld3D } from "./worlds/cosmicWorld3D.ts";
import { PlayroomWorld3D } from "./worlds/playroomWorld3D.ts";
import { getSongCastSpec } from "../choir/songCasting.ts";
import { TheaterWorld3D } from "./worlds/theaterWorld3D.ts";
import { StudioMapKit3D } from "./worlds/studioMapKit3D.ts";
import {
  resolveWorldMoodLighting,
  StageParticleField,
  WorldCameraController,
  WorldLightRig,
  type CameraMode,
  type OrbitOffset,
  type StudioWorldUpdateParams,
} from "./worlds/worldLightingAndMaterials.ts";
import {
  CINEMA_DEBUG_MODES,
  CINEMA_LIGHTING_PRESET_IDS,
  planLocationContactGroundings,
  type CinemaDebugMode,
  type CinemaLightingPresetId,
  type CinemaLightingRigController,
  type CinemaLightingTelemetry,
  type CinemaStageAnchor,
} from "./worlds/cinemaLightingRig3D.ts";
import { WorldPropsManager } from "./worlds/worldProps3D.ts";
import {
  getDefaultStageWorldForShow,
  getShowWorldForStage,
  isShowWorldId,
  isStageWorldInShow,
  listMapLocationsForShow,
  listStageWorldsForShow,
  MovableStudioSet3D,
  SHOW_WORLD_IDS,
  SHOW_WORLD_META,
  type MovableModuleKind,
  type MovableModuleSummary,
  type MovableModuleTransform,
  type MovableSetSnapConfig,
  type MovableStudioSetController,
  type ShowWorldId,
  type ShowWorldMeta,
} from "./worlds/movableStudioSet3D.ts";
import {
  MATERIAL_DEBUG_MODES,
  StudioMaterialsAtmosphere3D,
  type MaterialDebugMode,
  type StudioMaterialsAtmosphereController,
  type StudioMaterialsTelemetry,
} from "./worlds/studioMaterialsAtmosphere3D.ts";
import {
  CINEMA_CAMERA_RIG_MODES,
  CinemaPostPipeline3D,
  type CinemaCameraRigMode,
  type CinemaPostPipelineController,
  type CinemaPostSettings,
  type CinemaPostTelemetry,
} from "./worlds/cinemaPostPipeline3D.ts";
import {
  Studio404CardboardMaquette3D,
  type Studio404DuMaquetteController,
  type Studio404DuMaquetteTelemetry,
} from "./worlds/studio404CardboardMaquette3D.ts";
import { duToMeters, STUDIO_404_DU_MAP } from "./worlds/studio404DuMap.ts";
import {
  FILM_MASK_DEBUG_MODES,
  FilmMaskCompositor3D,
  type FilmChromaKeyMode,
  type FilmMaskCompositorController,
  type FilmMaskDebugMode,
  type FilmMaskSocketSpec,
  type FilmMaskTelemetry,
  type FilmSocketPattern,
} from "./worlds/filmMaskCompositor3D.ts";
import {
  getStudio404TourPose,
  listStudio404Spaces,
  resolveStudio404SpaceAt,
  Studio404FullMap3D,
  type Studio404FloorLevel,
  type Studio404FullMapController,
  type Studio404FullMapTelemetry,
  type Studio404MapSpaceSummary,
} from "./worlds/studio404FullMap3D.ts";
import {
  isStudio404V8Location,
} from "./worlds/v8RoomRegistry.ts";
import { Studio404V8RoomsStage3D } from "./worlds/studio404V8RoomsStage3D.ts";
import {
  Studio404CadShell3D,
  type Studio404CadShellTelemetry,
} from "./worlds/studio404CadShell3D.ts";

export {
  STUDIO_RISER_CENTER_Z,
  STUDIO_RISER_TALL_TOP_Y,
  STUDIO_RISER_TOP_Y,
  CINEMA_DEBUG_MODES,
  CINEMA_LIGHTING_PRESET_IDS,
  SHOW_WORLD_IDS,
  SHOW_WORLD_META,
  MATERIAL_DEBUG_MODES,
  CINEMA_CAMERA_RIG_MODES,
  FILM_MASK_DEBUG_MODES,
  STUDIO_404_DU_MAP,
  duToMeters,
  listStudio404Spaces,
  resolveStudio404SpaceAt,
  getStudio404TourPose,
  isShowWorldId,
  getShowWorldForStage,
  isStageWorldInShow,
  getDefaultStageWorldForShow,
  listStageWorldsForShow,
  listMapLocationsForShow,
};
export type {
  CameraMode,
  OrbitOffset,
  StudioWorldUpdateParams,
  CinemaDebugMode,
  CinemaLightingPresetId,
  CinemaLightingRigController,
  CinemaLightingTelemetry,
  CinemaStageAnchor,
  ShowWorldId,
  ShowWorldMeta,
  MovableModuleKind,
  MovableModuleTransform,
  MovableModuleSummary,
  MovableSetSnapConfig,
  MovableStudioSetController,
  MaterialDebugMode,
  StudioMaterialsAtmosphereController,
  StudioMaterialsTelemetry,
  CinemaCameraRigMode,
  CinemaPostPipelineController,
  CinemaPostSettings,
  CinemaPostTelemetry,
  Studio404DuMaquetteController,
  Studio404DuMaquetteTelemetry,
  FilmChromaKeyMode,
  FilmMaskCompositorController,
  FilmMaskDebugMode,
  FilmMaskSocketSpec,
  FilmMaskTelemetry,
  FilmSocketPattern,
  Studio404FloorLevel,
  Studio404FullMapController,
  Studio404FullMapTelemetry,
  Studio404MapSpaceSummary,
  Studio404CadShell3D,
  Studio404CadShellTelemetry,
};

export class StudioWorldRig {
  readonly root = new THREE.Group();
  private readonly lightRig: WorldLightRig;
  readonly cinemaLighting: CinemaLightingRigController;
  private readonly movableSetRig: MovableStudioSet3D;
  readonly movableSet: MovableStudioSetController;
  private readonly materialsAtmosphereRig: StudioMaterialsAtmosphere3D;
  readonly materialsAtmosphere: StudioMaterialsAtmosphereController;
  private readonly cinemaPostRig = new CinemaPostPipeline3D();
  readonly cinemaPost: CinemaPostPipelineController = this.cinemaPostRig;
  private readonly duMaquetteRig: Studio404CardboardMaquette3D;
  readonly duMaquette: Studio404DuMaquetteController;
  private readonly filmMaskRig: FilmMaskCompositor3D;
  readonly filmMask: FilmMaskCompositorController;
  private readonly fullMapRig: Studio404FullMap3D;
  readonly fullMap: Studio404FullMapController;
  readonly cadShell?: Studio404CadShell3D;
  readonly v8RoomsStage: Studio404V8RoomsStage3D;
  private lastContactAoWorldId: StageWorldId | null = null;
  private readonly theaterWorld: TheaterWorld3D;
  private bridge?: MakersBridgeWorld3D;
  private canopy?: CanopyWorld3D;
  private winterFarm?: WinterFarmWorld3D;
  private readonly bibleWorlds = new Map<BibleWorldId, BibleAtlasWorld3D>();
  private cosmicWorld?: CosmicWorld3D;
  private playroomWorld?: PlayroomWorld3D;
  private caravanSetpiece?: CaravanSetpiece3D;
  private storybookSetpiece?: StorybookSetpiece3D;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly particles = new StageParticleField();
  private readonly propsMgr: WorldPropsManager;
  private readonly cameraCtrl = new WorldCameraController();
  readonly mapKit = new StudioMapKit3D();
  private readonly spotPoolTex: THREE.CanvasTexture | null;
  private readonly softGlowTex: THREE.CanvasTexture | null;

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.root);
    this.lightRig = new WorldLightRig(scene, this.root);
    this.cinemaLighting = this.lightRig.cinemaRig;
    this.spotPoolTex = createSoftGlowTexture("rgba(255, 232, 184, 0.44)", "rgba(255, 204, 134, 0.16)");
    this.softGlowTex = createSoftGlowTexture("rgba(255,255,255,0.65)", "rgba(255,255,255,0.22)");
    this.brassMat = new THREE.MeshStandardMaterial({ color: "#c99a56", metalness: 0.82, roughness: 0.26 });

    this.theaterWorld = new TheaterWorld3D(this.brassMat, this.spotPoolTex);
    this.winterFarm = new WinterFarmWorld3D();
    this.winterFarm.setVisible(false);
    this.movableSetRig = new MovableStudioSet3D(this.root);
    this.movableSet = this.movableSetRig;
    this.movableSetRig.bindTheaterWorld(this.theaterWorld);
    this.movableSetRig.bindWinterFarmWorld(this.winterFarm);
    this.materialsAtmosphereRig = new StudioMaterialsAtmosphere3D(this.root);
    this.materialsAtmosphere = this.materialsAtmosphereRig;
    this.duMaquetteRig = new Studio404CardboardMaquette3D(this.root);
    this.duMaquette = this.duMaquetteRig;
    this.movableSetRig.bindDuWagonModules(this.duMaquetteRig.getMovableWagonMounts());
    this.filmMaskRig = new FilmMaskCompositor3D(this.root);
    this.filmMask = this.filmMaskRig;
    this.fullMapRig = new Studio404FullMap3D(this.root);
    this.fullMapRig.setFoldSyncTarget(this.theaterWorld);
    this.fullMapRig.addFoldSyncTarget(this.filmMaskRig);
    this.fullMap = this.fullMapRig;
    this.movableSetRig.bindDuWagonModules(this.fullMapRig.getMovableWagonMounts());
    this.v8RoomsStage = new Studio404V8RoomsStage3D(this.root);
    this.v8RoomsStage.setVisible(false);
    this.propsMgr = new WorldPropsManager(this.softGlowTex);

    this.root.add(
      this.theaterWorld.group,
      this.winterFarm.group,
      this.mapKit.group,
      this.particles.points,
      this.propsMgr.group,
    );
  }

  private ensureCaravan(): CaravanSetpiece3D {
    if (!this.caravanSetpiece) {
      this.caravanSetpiece = new CaravanSetpiece3D();
      this.caravanSetpiece.group.visible = false;
      this.root.add(this.caravanSetpiece.group);
    }
    return this.caravanSetpiece;
  }

  private ensureStorybook(): StorybookSetpiece3D {
    if (!this.storybookSetpiece) {
      this.storybookSetpiece = new StorybookSetpiece3D();
      this.storybookSetpiece.group.visible = false;
      this.root.add(this.storybookSetpiece.group);
    }
    return this.storybookSetpiece;
  }

  /** Expose custom 3D heightfield surface sampler for `caravan`, `storybook`, `canopy`, `winter-farm`, and Bible Atlas stages. */
  getCustomSurfaceSampler(worldId: StageWorldId): ((x: number, z: number) => SurfaceSample | null) | undefined {
    if (worldId === "canopy") return canopySurface;
    if (worldId === "winter-farm") return winterFarmSurface;
    if (!isStudio404V8Location(worldId) && isBibleWorldId(worldId)) return (x, z) => bibleAtlasSurface(worldId, x, z);
    if (worldId === "caravan") return (x, z) => this.ensureCaravan().getSurfaceAt(x, z);
    if (worldId === "storybook") return (x, z) => this.ensureStorybook().getSurfaceAt(x, z);
    return undefined;
  }

  /** Pre-sync Caravan/Storybook setpiece kinematics before sampling `getCustomSurfaceSampler`. */
  syncSetpieces(params: {
    readonly worldId: StageWorldId;
    readonly timeSec: number;
    readonly dt: number;
    readonly beat: number;
    readonly voiceEnergy: number;
    readonly songTitle: string;
    readonly sceneIndex: number;
    readonly sectionName: string;
    readonly lightingEnabled: boolean;
    readonly lightingMood: Exclude<StageLightingMood, "auto">;
  }): void {
    if (params.worldId === "caravan") this.ensureCaravan().update(params);
    else if (params.worldId === "storybook") this.ensureStorybook().update(params);
  }

  update(camera: THREE.PerspectiveCamera, params: StudioWorldUpdateParams): void {
    const {
      worldId, lightingMood = "warm-spotlight", timeSec, beat, dt = 0.016,
      actorX, actorY, actorZ, voiceEnergy, lightingEnabled, showRiser, riserWidth,
      riserTopY, downstageCount, leftmostActorX, props,
      songTitle = "Studio 404", sceneIndex = 1, sectionName = "", setpiecesPreSynced = false,
    } = params;

    const mood = resolveWorldMoodLighting(worldId, lightingMood);
    const mapEnvironmentActive = Boolean(
      params.mapScouting || (params.capturedStage && params.capturedStage.locationId === worldId),
    );
    if (this.lastContactAoWorldId !== worldId) {
      this.lastContactAoWorldId = worldId;
      this.lightRig.cinemaRig.syncLocationContactGroundings(planLocationContactGroundings(worldId));
    }
    const resolvedStageAnchor =
      params.cinemaStageAnchor !== undefined
        ? params.cinemaStageAnchor
        : params.capturedStage && params.capturedStage.locationId === worldId
          ? {
              x: params.capturedStage.centerX,
              y: 0,
              z: params.capturedStage.centerZ,
              yaw: params.capturedStage.facingYaw,
              radius: params.capturedStage.radius,
            }
          : undefined;
    this.lightRig.apply({
      worldId,
      mood,
      lightingEnabled,
      actorX,
      actorY,
      actorZ,
      voiceEnergy,
      mapScouting: mapEnvironmentActive,
      timeSec,
      cinemaPreset: params.cinemaPreset,
      cinemaDebugMode: params.cinemaDebugMode,
      cinemaStageAnchor: resolvedStageAnchor,
    });
    this.mapKit.setSunDirection(
      this.lightRig.keyLight.position.x,
      this.lightRig.keyLight.position.y,
      this.lightRig.keyLight.position.z,
    );
    const v8Active = isStudio404V8Location(worldId);
    const cadShellActive = false;
    const isMapHubWorld = worldId === "farm-world-map";
    this.cadShell?.setVisible(false);
    this.v8RoomsStage.setVisible(v8Active);
    if (v8Active) {
      const v8Extra = params as {
        readonly dollhouseCutaway?: boolean;
        readonly v8CastScaleMode?: "1x" | "2.5x";
        readonly activeSongCastIds?: readonly string[];
        readonly v8RigMode?: "papercraft" | "procedural-3d" | "blender-glb";
        readonly soloSubject?: boolean;
      };
      this.v8RoomsStage.update(worldId, Boolean(v8Extra.dollhouseCutaway), {
        timeSec,
        dt,
        voiceEnergy,
        scaleMode: v8Extra.v8CastScaleMode,
        activeSongCastIds: v8Extra.activeSongCastIds,
        rigMode: v8Extra.v8RigMode,
        foldFlat: Boolean(params.foldFlat) || this.v8RoomsStage.isFolded(),
        soloSubject: v8Extra.soloSubject,
      } as Parameters<Studio404V8RoomsStage3D["update"]>[2]);
    }

    this.mapKit.update(worldId, mapEnvironmentActive && !v8Active, timeSec, Boolean(params.hideMapFloorGuides));
    this.mapKit.group.visible = !v8Active;

    if (!v8Active && worldId === "makers-bridge" && !this.bridge) {
      this.bridge = new MakersBridgeWorld3D();
      this.root.add(this.bridge.group);
    }
    if (this.bridge) {
      this.bridge.group.visible = !v8Active && worldId === "makers-bridge";
      if (this.bridge.group.visible) this.bridge.update(params.pressElapsedSec);
    }
    if (worldId === "canopy" && !this.canopy) {
      this.canopy = new CanopyWorld3D();
      this.root.add(this.canopy.group);
    }
    if (this.canopy) {
      this.canopy.setVisible(worldId === "canopy");
      if (this.canopy.group.visible) this.canopy.update(timeSec, params.canopyTake);
    }
    if (worldId === "winter-farm" && !this.winterFarm) {
      this.winterFarm = new WinterFarmWorld3D();
      this.root.add(this.winterFarm.group);
      this.movableSetRig.bindWinterFarmWorld(this.winterFarm);
    }
    this.movableSetRig.setActiveWorld(worldId);
    this.movableSetRig.update(dt);
    this.cinemaPostRig.setActiveWorld(worldId);
    this.duMaquetteRig.setActiveWorld(worldId);
    this.filmMaskRig.setActiveWorld?.(worldId);
    if (v8Active || cadShellActive || isMapHubWorld) {
      this.duMaquetteRig.group.visible = false;
      this.fullMapRig.group.visible = false;
      this.filmMaskRig.group.visible = false;
    } else {
      this.fullMapRig.group.visible = true;
      this.filmMaskRig.group.visible = true;
      this.filmMaskRig.update({
        worldId,
        timeSec,
        audioRms: voiceEnergy,
      });
      this.fullMapRig.update({
        worldId,
        dt,
        actorX,
        actorY,
        actorZ,
        cameraX: camera.position.x,
        cameraY: camera.position.y,
        cameraZ: camera.position.z,
      });
    }
    this.materialsAtmosphereRig.update({
      worldId,
      timeSec,
      sunDir: this.lightRig.keyLight.position,
      foldFlat: Boolean(params.foldFlat) || this.fullMapRig.isFolded(),
    });
    if (this.winterFarm) {
      this.winterFarm.setVisible(worldId === "winter-farm");
      if (this.winterFarm.group.visible) this.winterFarm.update(timeSec, voiceEnergy, beat);
    }
    if (!v8Active && isBibleWorldId(worldId) && !this.bibleWorlds.has(worldId)) {
      const world = new BibleAtlasWorld3D(worldId);
      this.bibleWorlds.set(worldId, world);
      this.root.add(world.group);
    }
    for (const [id, world] of this.bibleWorlds) {
      const active = !v8Active && id === worldId;
      world.setVisible(active);
      if (active) world.update(timeSec, voiceEnergy, beat);
    }
    if (worldId === "cosmic" && !this.cosmicWorld) {
      this.cosmicWorld = new CosmicWorld3D(this.brassMat, this.spotPoolTex);
      this.root.add(this.cosmicWorld.group);
    }
    if (worldId === "playroom" && !this.playroomWorld) {
      this.playroomWorld = new PlayroomWorld3D(this.brassMat);
      this.root.add(this.playroomWorld.group);
    }
    if (worldId === "caravan") this.ensureCaravan();
    if (worldId === "storybook") this.ensureStorybook();

    this.theaterWorld.group.visible = false;
    if (this.caravanSetpiece) this.caravanSetpiece.group.visible = worldId === "caravan";
    if (this.storybookSetpiece) this.storybookSetpiece.group.visible = worldId === "storybook";
    if (this.cosmicWorld) this.cosmicWorld.group.visible = worldId === "cosmic";
    if (this.playroomWorld) this.playroomWorld.group.visible = worldId === "playroom";

    const beatPulse = 1 + 0.035 * Math.sin(beat * Math.PI * 2) * (0.4 + voiceEnergy * 0.6);

    if (worldId === "theater" && !cadShellActive) {
      const pullTabX = params.pullTabStopOverride ?? getSongCastSpec(songTitle)?.pullTabStopX ?? actorX;
      this.theaterWorld.update({
        broadcastMic: params.broadcastMicOverride ?? getSongCastSpec(songTitle)?.broadcastMic,
        showRiser, riserWidth, riserTopY, downstageCount, leftmostActorX,
        timeSec, voiceEnergy, lightingMood, lightingEnabled, beatPulse, actorX: pullTabX, actorY, actorZ, mood,
        foldFlat: Boolean(params.foldFlat) || this.fullMapRig.isFolded(),
        cinemaPreset: params.cinemaPreset ?? this.lightRig.cinemaRig.getPreset(),
        showHootCinemaBackdrop:
          songTitle.toLowerCase().includes("hoot") || songTitle.includes("tally-audition"),
      });
    } else if (worldId === "caravan" && !setpiecesPreSynced) {
      this.caravanSetpiece?.update({ timeSec, beat, voiceEnergy, sectionName, lightingEnabled, lightingMood });
    } else if (worldId === "storybook" && !setpiecesPreSynced) {
      this.storybookSetpiece?.update({
        timeSec, dt, beat, voiceEnergy, songTitle, sceneIndex, sectionName, lightingEnabled, lightingMood,
      });
    } else if (worldId === "cosmic") {
      this.cosmicWorld?.update({ timeSec, voiceEnergy, lightingEnabled, lightingMood, beatPulse, actorX, actorZ, mood });
    } else if (worldId === "playroom") {
      this.playroomWorld?.update({ showRiser, riserWidth, timeSec, actorY, lightingEnabled, lightingMood, mood });
    }

    this.particles.update(worldId, timeSec, lightingEnabled);
    this.propsMgr.syncAll(props, timeSec, lightingEnabled);
    if (!params.mapScouting) {
      this.cameraCtrl.update(camera, params);
    }
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.bridge?.dispose();
    this.canopy?.dispose();
    this.winterFarm?.dispose();
    for (const world of this.bibleWorlds.values()) {
      world.dispose();
    }
    this.bibleWorlds.clear();
    this.theaterWorld.dispose();
    this.cosmicWorld?.dispose();
    this.playroomWorld?.dispose();
    this.caravanSetpiece?.dispose();
    this.storybookSetpiece?.dispose();
    this.brassMat.dispose();
    this.mapKit.dispose();
    this.movableSetRig.dispose();
    this.materialsAtmosphereRig.dispose();
    this.duMaquetteRig.dispose();
    this.filmMaskRig.dispose();
    this.fullMapRig.dispose();
    this.cadShell?.dispose();
    this.v8RoomsStage.dispose();
    this.lightRig.dispose();
    this.spotPoolTex?.dispose();
    this.softGlowTex?.dispose();
    this.particles.dispose();
  }
}
