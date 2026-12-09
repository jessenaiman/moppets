/**
 * World, Lighting, Material, Post-Processing & Telemetry Synchronizer (`SRP`).
 */
import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { livePose } from "../choir/live.ts";
import { TiltShiftPost } from "../stage/papercraft/tiltShiftPost.ts";
import { STAGE_WORLDS } from "../stage/stageWorlds.ts";
import { isStudio404V8Location } from "../stage/worlds/v8RoomRegistry.ts";
import { PlayStagePlacementRig3D } from "./PlayStagePlacementRig3D.ts";
import { playStudioController } from "./playStudioController.ts";
import type {
  CinemaCameraRigMode,
  CinemaDebugMode,
  CinemaLightingPresetId,
  CinemaStageAnchor,
  FilmMaskDebugMode,
  MaterialDebugMode,
  PlayStudioState,
} from "./playStudioTypes.ts";
import type { StudioWorldRigWithCinema, StudioWorldUpdateParamsWithCinema } from "./stageCanvasTypes.ts";

export class StageWorldVisualSync {
  private tiltShift: TiltShiftPost | null = null;
  private validationNoPost: boolean | null = null;
  private prevTelemetryLocation: string;
  private prevCinemaPreset: CinemaLightingPresetId;
  private prevCinemaDebug: CinemaDebugMode;
  private prevRoughOverlay: boolean | null = null;
  private prevPomEnabled: boolean | null = null;
  private prevPomDepth = -1;
  private prevHazeIntensity = -1;
  private prevGodRayIntensity = -1;
  private prevSmokeIntensity = -1;
  private prevMaterialDebug: MaterialDebugMode | null = null;
  private prevCameraRigMode: CinemaCameraRigMode | null = null;
  private prevPostEnabled: boolean | null = null;
  private prevBloomIntensity = -1;
  private prevDofEnabled: boolean | null = null;
  private prevDofStrength = -1;
  private prevDuMaquetteVisible: boolean | null = null;
  private prevDuFitDebugVisible: boolean | null = null;
  private prevFilmMaskMode: FilmMaskDebugMode | null = null;
  private prevFilmMaskChromaMode: "green" | "blue" | null = null;
  private prevFilmMaskGlow = -1;
  private prevFilmMaskDespill = -1;
  private prevFullMapTourEnabled: boolean | null = null;
  private accumSec = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly worldRig: StudioWorldRigWithCinema,
    private readonly stagePlacementRig: PlayStagePlacementRig3D,
    initState: PlayStudioState,
  ) {
    this.prevTelemetryLocation = initState.locationId;
    this.prevCinemaPreset = initState.cinemaLightingPreset;
    this.prevCinemaDebug = initState.cinemaDebugMode;
  }

  ensureTiltShift(w: number, h: number): TiltShiftPost {
    if (!this.tiltShift) {
      this.tiltShift = new TiltShiftPost(this.renderer, this.scene, this.camera);
      this.tiltShift.uniforms.uBlurMax.value = 2.0;
      this.tiltShift.uniforms.uFocusBand.value = 0.34;
      this.tiltShift.resize(w, h, this.renderer.getPixelRatio());
    }
    return this.tiltShift;
  }

  getTiltShift(): TiltShiftPost | null {
    return this.tiltShift;
  }

  setValidationPostOverride(noPost: boolean | null): void {
    this.validationNoPost = noPost;
  }

  sync(params: {
    readonly st: PlayStudioState;
    readonly dt: number;
    readonly beat: number;
    readonly use1x: boolean;
    readonly ensActive: boolean;
    readonly activeW: number;
    readonly activeH: number;
    readonly foldFlat: boolean;
  }): boolean {
    const { st, dt, beat, use1x, ensActive, activeW, activeH, foldFlat } = params;
    const activePlacedStage = st.activeStageId ? st.savedStages.find((s) => s.id === st.activeStageId) ?? null : null;
    const cinemaStageAnchor: CinemaStageAnchor | null = st.placementDraft
      ? { x: st.placementDraft.centerX, y: st.leader.y, z: st.placementDraft.centerZ, yaw: st.placementDraft.facingYaw, radius: st.placementDraft.radius }
      : activePlacedStage
        ? { x: activePlacedStage.centerX, y: activePlacedStage.centerY, z: activePlacedStage.centerZ, yaw: activePlacedStage.facingYaw, radius: activePlacedStage.radius }
        : null;

    this.worldRig.update(this.camera, {
      worldId: st.locationId,
      lightingMood: st.phase === "Performing" ? "arena-lit" : "warm-spotlight",
      timeSec: st.simTimeSec,
      beat,
      dt,
      actorX: st.leader.x,
      actorY: st.leader.y,
      actorZ: st.leader.z,
      voiceEnergy: st.phase === "Performing" ? 0.55 : 0.1,
      cinema: { shotType: "wide", focusActorIds: [], zoom: 1, focusXNorm: 0.5, focusYNorm: 0, spotXNorm: 0, depthHaze: 0, vignette: 0.12 },
      cameraMode: "wide",
      lightingEnabled: true,
      showRiser: st.locationId === "theater" || st.locationId === "s404-crt-riser",
      riserWidth: 4.8,
      riserTopY: 0.28,
      aspectRatio: activeW / activeH,
      props: [],
      orbit: { azimuth: 0, polar: 0, zoom: 1 },
      mapScouting: true,
      hideMapFloorGuides: st.phase === "PlacePerformanceArea" || st.phase === "Performing" || st.activeStageId !== null,
      cinemaPreset: st.cinemaLightingPreset,
      cinemaDebugMode: st.cinemaDebugMode,
      cinemaStageAnchor,
      songTitle: st.activeSongId,
      dollhouseCutaway: st.cameraRigMode === "tabletop-overview",
      v8CastScaleMode: use1x ? "1x" : "2.5x",
      activeSongCastIds: [st.leader.castId, ...st.actors.map((a) => a.castId)],
      v8RigMode: st.rigMode,
      foldFlat,
      soloSubject: st.soloSubject,
    } as StudioWorldUpdateParamsWithCinema);

    this.accumSec += dt;
    const periodic = this.accumSec >= 0.16;
    if (periodic) this.accumSec = 0;

    if (this.worldRig.cinemaLighting && (periodic || st.cinemaLightingPreset !== this.prevCinemaPreset || st.cinemaDebugMode !== this.prevCinemaDebug || st.locationId !== this.prevTelemetryLocation)) {
      this.prevTelemetryLocation = st.locationId;
      this.prevCinemaPreset = st.cinemaLightingPreset;
      this.prevCinemaDebug = st.cinemaDebugMode;
      playStudioController.setCinemaLightingTelemetry(this.worldRig.cinemaLighting.getTelemetry());
    }

    if (this.worldRig.materialsAtmosphere) {
      const ma = this.worldRig.materialsAtmosphere;
      let changed = false;
      if (st.roughOverlayEnabled !== this.prevRoughOverlay) { ma.setRoughOverlayEnabled(st.roughOverlayEnabled); this.prevRoughOverlay = st.roughOverlayEnabled; changed = true; }
      if (st.pomEnabled !== this.prevPomEnabled) { ma.setPomEnabled(st.pomEnabled); this.prevPomEnabled = st.pomEnabled; changed = true; }
      if (Math.abs(st.pomDepth - this.prevPomDepth) > 1e-4) { ma.setPomDepth(st.pomDepth); this.prevPomDepth = st.pomDepth; changed = true; }
      if (Math.abs(st.hazeIntensity - this.prevHazeIntensity) > 1e-3) { ma.setHazeIntensity(st.hazeIntensity); this.prevHazeIntensity = st.hazeIntensity; changed = true; }
      if (Math.abs(st.godRayIntensity - this.prevGodRayIntensity) > 1e-3) { ma.setGodRayIntensity(st.godRayIntensity); this.prevGodRayIntensity = st.godRayIntensity; changed = true; }
      if (Math.abs(st.smokeIntensity - this.prevSmokeIntensity) > 1e-3) { ma.setSmokeIntensity(st.smokeIntensity); this.prevSmokeIntensity = st.smokeIntensity; changed = true; }
      if (st.materialDebugMode !== this.prevMaterialDebug) { ma.setMaterialDebugMode(st.materialDebugMode); this.prevMaterialDebug = st.materialDebugMode; changed = true; }
      if (changed || periodic) playStudioController.setMaterialsTelemetry(ma.getTelemetry());
    }

    const basePost = st.postEnabled || st.dofEnabled || st.rigMode === "papercraft";
    const effectivePost = this.validationNoPost !== null ? !this.validationNoPost : basePost;
    const effectiveDof = effectivePost && (st.dofEnabled || st.rigMode === "papercraft");
    const effectiveDofStrength = st.rigMode === "papercraft" && !st.dofEnabled ? Math.min(st.dofStrength, 0.24) : st.dofStrength;

    if (this.worldRig.cinemaPost) {
      const cp = this.worldRig.cinemaPost;
      let changed = false;
      if (st.cameraRigMode !== this.prevCameraRigMode) { cp.setCameraRigMode(st.cameraRigMode); this.prevCameraRigMode = st.cameraRigMode; changed = true; }
      if (effectivePost !== this.prevPostEnabled) { cp.setPostEnabled(effectivePost); this.prevPostEnabled = effectivePost; changed = true; }
      if (Math.abs(st.bloomIntensity - this.prevBloomIntensity) > 1e-3) { cp.setBloomIntensity(st.bloomIntensity); this.prevBloomIntensity = st.bloomIntensity; changed = true; }
      if (effectiveDof !== this.prevDofEnabled) { cp.setDofEnabled(effectiveDof); this.prevDofEnabled = effectiveDof; changed = true; }
      if (Math.abs(effectiveDofStrength - this.prevDofStrength) > 1e-3) { cp.setDofStrength(effectiveDofStrength); this.prevDofStrength = effectiveDofStrength; changed = true; }
      if (changed) cp.applyToRenderer(this.renderer, effectivePost ? this.ensureTiltShift(activeW, activeH) : this.tiltShift);
      if (changed || periodic) playStudioController.setCinemaPostTelemetry(cp.getTelemetry());
    }

    if (this.worldRig.duMaquette) {
      const dm = this.worldRig.duMaquette;
      let changed = false;
      const show = st.duMaquetteVisible && !isStudio404V8Location(st.locationId);
      if (show !== this.prevDuMaquetteVisible) { dm.setVisible(show); this.prevDuMaquetteVisible = show; changed = true; }
      if (st.duFitDebugVisible !== this.prevDuFitDebugVisible) { dm.setDuFitDebugVisible(st.duFitDebugVisible); this.prevDuFitDebugVisible = st.duFitDebugVisible; changed = true; }
      if (changed || periodic) playStudioController.setDuMaquetteTelemetry(dm.getTelemetry());
    }

    this.stagePlacementRig.update(st, st.leader.y, st.simTimeSec);

    if (this.worldRig.fullMap) {
      const fmMap = this.worldRig.fullMap;
      let changed = false;
      if (st.fullMapTourEnabled !== this.prevFullMapTourEnabled) { fmMap.setTourEnabled(st.fullMapTourEnabled); this.prevFullMapTourEnabled = st.fullMapTourEnabled; changed = true; }
      fmMap.getActiveSpace(st.leader.x, st.leader.y, st.leader.z);
      if (changed || periodic) {
        const fmTel = fmMap.getTelemetry();
        playStudioController.setFullMapTelemetry(
          isStudio404V8Location(st.locationId)
            ? { ...fmTel, activeSpaceId: STAGE_WORLDS[st.locationId].shortLabel, activeSpaceName: STAGE_WORLDS[st.locationId].label }
            : fmTel,
        );
      }
    }

    if (this.worldRig.filmMask) {
      const fm = this.worldRig.filmMask;
      let changed = false;
      if (st.filmMaskDebugMode !== this.prevFilmMaskMode) { fm.setDebugMode(st.filmMaskDebugMode); this.prevFilmMaskMode = st.filmMaskDebugMode; changed = true; }
      if (st.filmMaskChromaMode !== this.prevFilmMaskChromaMode) { fm.setChromaMode?.(st.filmMaskChromaMode); this.prevFilmMaskChromaMode = st.filmMaskChromaMode; changed = true; }
      if (Math.abs(st.filmMaskSocketGlow - this.prevFilmMaskGlow) > 1e-3) { fm.setSocketGlowIntensity(st.filmMaskSocketGlow); this.prevFilmMaskGlow = st.filmMaskSocketGlow; changed = true; }
      if (Math.abs(st.filmMaskChromaDespill - this.prevFilmMaskDespill) > 1e-3) { fm.setChromaDespill(st.filmMaskChromaDespill); this.prevFilmMaskDespill = st.filmMaskChromaDespill; changed = true; }
      const cueActiveNow = st.simTimeSec < st.leader.cueUntilSec;
      const rms = ensActive ? Math.min(1, Math.max(0.15, livePose()?.level ?? 0.55)) : cueActiveNow ? 0.75 : 0.2;
      fm.setAudioRms(rms);
      if (changed || periodic) playStudioController.setFilmMaskTelemetry(fm.getTelemetry());
    }

    return effectivePost;
  }

  dispose(): void {
    this.tiltShift?.dispose();
  }
}
