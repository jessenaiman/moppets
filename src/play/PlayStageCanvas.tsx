/**
 * Imperative 60 Hz WebGPU Stage Host for `?play` (`S-24` / `S-26` / `S-27` / `S-28`).
 *
 * Clocked by core `THREE.Timer` (`timer.connect(document)`) inside `renderer.setAnimationLoop()`
 * after `await renderer.init()`, completely decoupled from `MoppetPanel.tsx`'s 12 Hz React updates.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { getCastCharacter } from "../choir/castManifest.ts";
import { ensembleStore, pose as sampleEnsemblePose } from "../choir/ensemble.ts";
import { livePose } from "../choir/live.ts";
import { resolvePerformerCel } from "../choir/performer.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { StageActorsManager, type PerformerUpdateInput } from "../stage/actors3D.ts";
import { findTriggeredMapPortal, getShowWorldForStage } from "../stage/mapLocations.ts";
import { STAGE_WORLDS } from "../stage/stageWorlds.ts";
import { TiltShiftPost } from "../stage/papercraft/tiltShiftPost.ts";
import { poseToVocalArtic } from "../stage/stageGrooveAndFormation.ts";
import { StudioWorldRig, type StudioWorldUpdateParams } from "../stage/studioWorlds3D.ts";
import type { Studio404CadShell3D, Studio404CadShellTelemetry } from "../stage/worlds/studio404CadShell3D.ts";
import { stageCanvasRegistry, stageRenderFrameRegistry } from "../stage/recordClip.ts";
import { storyboardRuntimeBridge } from "../stage/storyboardPackExporter.ts";
import {
  captureGpuDiagnosticsSnapshot,
  disposeObject3DHierarchy,
  summarizeRgbaPixels,
  type RendererBackendSummary,
  type ThreeGameRendererStats,
} from "../stage/webgpu/gpuTelemetry.ts";
import {
  isStudio404V8Location,
  resolveDualScaleBaseHeight,
} from "../stage/worlds/v8RoomRegistry.ts";
import { PlayCameraRig, resolveDisplayYawForRigMode } from "./playCameraRig.ts";
import { computeStageFormationMarks, resolveLeaderVoiceId } from "./playFormationPlanner.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import { resolveActorProceduralKinematics } from "./playProceduralMotion.ts";
import { PlayStagePlacementRig3D } from "./PlayStagePlacementRig3D.ts";
import { playStudioController } from "./playStudioController.ts";
import type {
  CinemaCameraRigMode,
  CinemaDebugMode,
  CinemaLightingPresetId,
  CinemaLightingRigController,
  CinemaLightingTelemetry,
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

interface Studio404FullMapControllerLike {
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

interface Studio404DuMaquetteControllerLike {
  isVisible(): boolean;
  setVisible(visible: boolean): void;
  isDuFitDebugVisible(): boolean;
  setDuFitDebugVisible(visible: boolean): void;
  getTelemetry(): Studio404DuMaquetteTelemetry;
}

interface FilmMaskCompositorControllerLike {
  setDebugMode(mode: FilmMaskDebugMode): void;
  setChromaMode?(mode: "green" | "blue"): void;
  setSocketGlowIntensity(intensity: number): void;
  setChromaDespill(despill: number): void;
  setAudioRms(rms: number): void;
  getTelemetry(): FilmMaskTelemetry;
}

const dedupeMovableModules = (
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

interface CinemaPostPipelineControllerLike {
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

interface StudioMaterialsAtmosphereControllerLike {
  getTelemetry(): StudioMaterialsAtmosphereTelemetry;
  setRoughOverlayEnabled(enabled: boolean): void;
  setPomEnabled(enabled: boolean): void;
  setPomDepth(depth: number): void;
  setHazeIntensity(intensity: number): void;
  setGodRayIntensity(intensity: number): void;
  setSmokeIntensity(intensity: number): void;
  setMaterialDebugMode(mode: MaterialDebugMode): void;
}

interface MovableStudioSetControllerLike {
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

type StudioWorldRigWithCinema = StudioWorldRig & {
  readonly cinemaLighting?: CinemaLightingRigController;
  readonly movableSet?: MovableStudioSetControllerLike;
  readonly materialsAtmosphere?: StudioMaterialsAtmosphereControllerLike;
  readonly cinemaPost?: CinemaPostPipelineControllerLike;
  readonly duMaquette?: Studio404DuMaquetteControllerLike;
  readonly filmMask?: FilmMaskCompositorControllerLike;
  readonly fullMap?: Studio404FullMapControllerLike;
  readonly cadShell?: Studio404CadShell3D;
};

type CadCameraPreset = "proscenium" | "auditorium" | "closeup" | "free";

type StudioWorldUpdateParamsWithCinema = StudioWorldUpdateParams & {
  readonly cinemaPreset?: CinemaLightingPresetId;
  readonly cinemaDebugMode?: CinemaDebugMode;
  readonly cinemaStageAnchor?: CinemaStageAnchor | null;
};

export function PlayStageCanvas() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      const renderer = new WebGPURenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        reversedDepthBuffer: true,
        forceWebGL: true,
      });
      renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.34;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";

      try {
        await renderer.init();
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Renderer init() failed";
          playStudioController.setGpuStatus({
            ok: false,
            backend: "WebGL2",
            label: "Renderer Error",
            reason: msg,
          });
        }
        renderer.dispose();
        return;
      }

      if (cancelled) {
        renderer.dispose();
        return;
      }

      const isWebGl = Boolean((renderer.backend as { isWebGLBackend?: boolean } | undefined)?.isWebGLBackend);
      const backendSummary: RendererBackendSummary = {
        ok: true,
        backend: isWebGl ? "WebGL2" : "WebGPU",
        label: isWebGl ? "WebGL2" : "WebGPU",
      };
      playStudioController.setGpuStatus(backendSummary);

      container.appendChild(renderer.domElement);
      stageCanvasRegistry.current = renderer.domElement;

      const scene = new THREE.Scene();
      scene.name = "PlayStudioScene";
      // Dead-matte papercraft (`look.md` Law 2): zero environment IBL specular sheen!
      scene.environment = null;
      scene.environmentIntensity = 0;

      let width = Math.max(320, container.clientWidth || 1280);
      let height = Math.max(200, container.clientHeight || 720);
      renderer.setSize(width, height, false);

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.12, 160);
      const worldRig = new StudioWorldRig(scene) as StudioWorldRigWithCinema;
      const actorsMgr = new StageActorsManager(scene);
      const cameraRig = new PlayCameraRig();
      const stagePlacementRig = new PlayStagePlacementRig3D();
      scene.add(stagePlacementRig.group);

      if (worldRig.movableSet) {
        const ms = worldRig.movableSet;
        playStudioController.configurePorts({
          movableSetPort: {
            selectModule: (moduleId) => {
              ms.selectModule(moduleId);
            },
            rotateModule: (moduleId, deltaRad, snap) => {
              ms.rotateModule(moduleId, deltaRad, { snap });
            },
            setSnapEnabled: (enabled) => {
              ms.setSnapConfig({ enabled });
            },
            setColliderDebugVisible: (visible) => {
              ms.setColliderDebugVisible(visible);
            },
            saveLayout: (worldId) => {
              ms.saveLayout(worldId);
            },
            resetLayout: (worldId) => {
              ms.resetLayout(worldId);
            },
            syncModules: (worldId) => dedupeMovableModules(ms.listModules(worldId)),
            triggerPopUpFold: () => {
              const curLoc = playStudioController.getState().locationId;
              if (curLoc === "s404-habitat-map" || curLoc === "farm-world-map") {
                worldRig.mapKit.triggerPopUpFold();
              } else {
                worldRig.fullMap?.triggerPopUpFold?.();
              }
            },
          },
        });
        const initState = playStudioController.getState();
        ms.setSnapConfig({ enabled: initState.movableSnapEnabled });
        ms.setColliderDebugVisible(initState.colliderDebugVisible);
        playStudioController.setMovableModules(
          dedupeMovableModules(ms.listModules(initState.locationId)),
          null,
        );
      }
      if (worldRig.fullMap) {
        playStudioController.setFullMapSpaces(worldRig.fullMap.listSpaces());
      }
      let tiltShift: TiltShiftPost | null = null;
      const ensureTiltShift = (): TiltShiftPost => {
        if (!tiltShift) {
          tiltShift = new TiltShiftPost(renderer, scene, camera);
          tiltShift.uniforms.uBlurMax.value = 2.0;
          tiltShift.uniforms.uFocusBand.value = 0.34;
          tiltShift.resize(width, height, renderer.getPixelRatio());
        }
        return tiltShift;
      };

      const ro = new ResizeObserver(() => {
        width = Math.max(320, container.clientWidth || 1280);
        height = Math.max(200, container.clientHeight || 720);
        renderer.setSize(width, height, false);
        tiltShift?.resize(width, height, renderer.getPixelRatio());
      });
      ro.observe(container);

      // Keyboard & pointer input bindings (`WASD`/Arrows, drag orbit, click-to-move/beacon, hotkeys)
      const normalizeMoveToken = (e: KeyboardEvent): string | null => {
        if (e.code === "KeyW" || e.code === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === "ArrowUp") return "FWD";
        if (e.code === "KeyS" || e.code === "ArrowDown" || e.key === "s" || e.key === "S" || e.key === "ArrowDown") return "BACK";
        if (e.code === "KeyA" || e.code === "ArrowLeft" || e.key === "a" || e.key === "A" || e.key === "ArrowLeft") return "LEFT";
        if (e.code === "KeyD" || e.code === "ArrowRight" || e.key === "d" || e.key === "D" || e.key === "ArrowRight") return "RIGHT";
        if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.key === "Shift") return "SPRINT";
        return null;
      };

      const pressed = new Set<string>();
      const syncMoveKeys = () => {
        const fwd = (pressed.has("FWD") ? 1 : 0) - (pressed.has("BACK") ? 1 : 0);
        const right = (pressed.has("RIGHT") ? 1 : 0) - (pressed.has("LEFT") ? 1 : 0);
        const sprint = pressed.has("SPRINT");
        playStudioController.dispatch({ type: "setMoveInput", forward: fwd, right, sprint });
      };

      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const moveTok = normalizeMoveToken(e);
        if (moveTok) {
          pressed.add(moveTok);
          syncMoveKeys();
          return;
        }
        if (e.repeat) return;
        if (e.code === "KeyM") playStudioController.dispatch({ type: "toggleMapOverview" });
        else if (e.code === "KeyG") playStudioController.dispatch({ type: "toggleMoveSetMode" });
        else if (e.code === "KeyC") playStudioController.dispatch({ type: "cycleCameraRigMode" });
        else if (e.code === "KeyF") playStudioController.dispatch({ type: "rallyActors" });
        else if (e.code === "KeyH") playStudioController.dispatch({ type: "holdActors" });
        else if (e.code === "KeyP") {
          const cur = playStudioController.getState();
          playStudioController.dispatch({
            type: cur.phase === "PlacePerformanceArea" ? "confirmPlaceStage" : "beginPlaceStage",
          });
        } else if (e.code === "KeyT") playStudioController.dispatch({ type: "toggleRigMode" });
        else if (e.code === "KeyQ") {
          const cur = playStudioController.getState();
          if (cur.moveSetMode && cur.selectedModuleId) {
            playStudioController.dispatch({
              type: "rotateMovableModule",
              moduleId: cur.selectedModuleId,
              deltaRad: -(Math.PI / 12),
            });
          }
        } else if (e.code === "KeyE") {
          const cur = playStudioController.getState();
          if (cur.moveSetMode && cur.selectedModuleId) {
            playStudioController.dispatch({
              type: "rotateMovableModule",
              moduleId: cur.selectedModuleId,
              deltaRad: Math.PI / 12,
            });
          } else {
            playStudioController.dispatch({ type: "triggerActorCue" });
          }
        } else if (e.code === "BracketLeft") playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: -0.22 });
        else if (e.code === "BracketRight") playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: 0.22 });
        else if (e.code === "Escape") {
          const cur = playStudioController.getState();
          if (cur.moveSetMode) {
            playStudioController.dispatch({ type: "toggleMoveSetMode", enabled: false });
          } else {
            playStudioController.dispatch({ type: "cancelPlaceStage" });
          }
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        const moveTok = normalizeMoveToken(e);
        if (moveTok && pressed.delete(moveTok)) syncMoveKeys();
      };

      const dom = renderer.domElement;
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPt = new THREE.Vector3();
      let draggingOrbit = false;
      let dragMoved = false;
      let draggingModuleId: string | null = null;
      let dragOffsetX = 0;
      let dragOffsetZ = 0;
      let lastModuleSyncMs = 0;
      let lastPtr = { x: 0, y: 0 };

      const updateRayFromPointer = (e: PointerEvent): void => {
        const rect = dom.getBoundingClientRect();
        ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
      };

      const onPointerDown = (e: PointerEvent) => {
        const st = playStudioController.getState();
        if (st.moveSetMode && worldRig.movableSet) {
          updateRayFromPointer(e);
          const hitMod = worldRig.movableSet.pickModuleAtRay(raycaster);
          if (hitMod) {
            draggingOrbit = false;
            dragMoved = false;
            worldRig.movableSet.selectModule(hitMod.id);
            draggingModuleId = hitMod.id;
            if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
              dragOffsetX = hitMod.x - hitPt.x;
              dragOffsetZ = hitMod.z - hitPt.z;
            } else {
              dragOffsetX = 0;
              dragOffsetZ = 0;
            }
            dom.setPointerCapture(e.pointerId);
            playStudioController.setMovableModules(
              dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)),
              hitMod.id,
            );
            return;
          }
        }
        draggingOrbit = true;
        dragMoved = false;
        lastPtr = { x: e.clientX, y: e.clientY };
        dom.setPointerCapture(e.pointerId);
      };
      const onPointerMove = (e: PointerEvent) => {
        if (draggingModuleId && worldRig.movableSet) {
          updateRayFromPointer(e);
          if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
            const st = playStudioController.getState();
            worldRig.movableSet.moveModule(
              draggingModuleId,
              hitPt.x + dragOffsetX,
              hitPt.z + dragOffsetZ,
              { snap: st.movableSnapEnabled },
            );
            const nowMs = performance.now();
            if (nowMs - lastModuleSyncMs > 90) {
              lastModuleSyncMs = nowMs;
              playStudioController.setMovableModules(
                dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)),
                draggingModuleId,
              );
            }
          }
          return;
        }
        if (!draggingOrbit || draggingModuleId) return;
        const dx = e.clientX - lastPtr.x;
        const dy = e.clientY - lastPtr.y;
        if (Math.hypot(dx, dy) > 3) dragMoved = true;
        lastPtr = { x: e.clientX, y: e.clientY };
        if (dragMoved) {
          playStudioController.dispatch({
            type: "orbitCamera",
            deltaYaw: -dx * 0.0065,
            deltaPitch: dy * 0.0045,
          });
        }
      };
      const onPointerUp = (e: PointerEvent) => {
        if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
        if (draggingModuleId && worldRig.movableSet) {
          const st = playStudioController.getState();
          worldRig.movableSet.dropModule(draggingModuleId);
          const finishedId = draggingModuleId;
          draggingModuleId = null;
          playStudioController.setMovableModules(
            dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)),
            finishedId,
          );
          return;
        }
        const wasClick = draggingOrbit && !dragMoved;
        draggingOrbit = false;
        if (!wasClick) return;
        updateRayFromPointer(e);
        if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
          const st = playStudioController.getState();
          if (st.moveSetMode && worldRig.movableSet) {
            worldRig.movableSet.selectModule(null);
            playStudioController.setMovableModules(
              dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)),
              null,
            );
            return;
          }
          if (st.phase === "PlacePerformanceArea") {
            playStudioController.dispatch({
              type: "adjustStageDraft",
              setCenter: { x: hitPt.x, z: hitPt.z },
            });
            return;
          }
          const devPortals = window.location.search.includes("devrooms=1");
          const portal =
            st.locationId === "s404-habitat-map" && !devPortals
              ? null
              : findTriggeredMapPortal(st.locationId, hitPt.x, hitPt.z);
          if (portal) {
            playStudioController.dispatch({
              type: "travelToLocation",
              locationId: portal.targetWorldId,
              spawn: portal.targetSpawn,
            });
            cameraRig.snapNextFrame();
          } else {
            playStudioController.dispatch({ type: "setWaypoint", x: hitPt.x, z: hitPt.z });
          }
        }
      };
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const st = playStudioController.getState();
        if (st.phase === "PlacePerformanceArea") {
          playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: e.deltaY * 0.0025 });
        } else {
          playStudioController.dispatch({ type: "zoomCamera", deltaZoom: e.deltaY * 0.0008 });
        }
      };

      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      dom.addEventListener("pointerdown", onPointerDown);
      dom.addEventListener("pointermove", onPointerMove);
      dom.addEventListener("pointerup", onPointerUp);
      dom.addEventListener("wheel", onWheel, { passive: false });

      let qaCaptureRT: THREE.RenderTarget | null = null;
      let cadCameraPreset: CadCameraPreset = "proscenium";
      const debugFixedClock =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).has("debug");
      let pausedForScreenshot = false;
      let pausedForCapture = false;
      let overrideCaptureSize: { width: number; height: number } | null = null;
      let stepAndRenderFrame: (stepSec: number, renderNow: boolean) => void = () => {};

      const readRendererStats = (): ThreeGameRendererStats => {
        const info = renderer.info as unknown as {
          render?: { drawCalls?: number; calls?: number; triangles?: number };
          memory?: { geometries?: number; textures?: number };
        };
        return {
          calls: info.render?.drawCalls ?? info.render?.calls ?? 0,
          triangles: info.render?.triangles ?? 0,
          geometries: info.memory?.geometries ?? 0,
          textures: info.memory?.textures ?? 0,
        };
      };

      const publishDiagnosticsObject = () => {
        if (typeof window === "undefined") return;
        const st = playStudioController.getState();
        const base = captureGpuDiagnosticsSnapshot(
          renderer,
          backendSummary,
          tiltShift?.getDebugTap() ?? "final",
        );
        const rendererStats = readRendererStats();
        window.__THREE_GAME_DIAGNOSTICS__ = {
          ...base,
          renderer: rendererStats,
          state: {
            phase: st.phase,
            locationId: st.locationId,
            songId: st.activeSongId,
            cameraRigMode: st.cameraRigMode,
            lightingPreset: st.cinemaLightingPreset,
            simTimeSec: Number(st.simTimeSec.toFixed(3)),
            rehearsingSong: st.rehearsingSong,
            foldFlat: Boolean(worldRig.mapKit.isFolded() || worldRig.fullMap?.isFolded?.()),
            actorCount: st.actors.length + 1,
            leader: {
              castId: st.leader.castId,
              position: {
                x: Number(st.leader.x.toFixed(3)),
                y: Number(st.leader.y.toFixed(3)),
                z: Number(st.leader.z.toFixed(3)),
              },
            },
          },
        };
      };

      if (typeof window !== "undefined") {
        (
          window as unknown as {
            __studio404Cad?: {
              getTelemetry: () => Studio404CadShellTelemetry | null;
              triggerBow: (durationSec?: number) => void;
              setBowProgress: (p: number | null) => void;
              setCameraView: (preset: CadCameraPreset) => void;
            };
          }
        ).__studio404Cad = {
          getTelemetry: () => worldRig.cadShell?.getTelemetry() ?? null,
          triggerBow: (durationSec?: number) => worldRig.cadShell?.triggerBow(durationSec),
          setBowProgress: (p: number | null) => worldRig.cadShell?.setBowProgress(p),
          setCameraView: (preset: CadCameraPreset) => {
            cadCameraPreset = preset;
          },
        };

        publishDiagnosticsObject();
        stageRenderFrameRegistry.current = () => {
          stepAndRenderFrame(0, true);
        };

        window.__step = (seconds = 1) => {
          const clampedSec = Math.max(0, Math.min(30, Number(seconds) || 0));
          const steps = Math.max(1, Math.round(clampedSec * 60));
          for (let i = 0; i < steps; i++) {
            stepAndRenderFrame(1 / 60, i === steps - 1);
          }
          return Number(playStudioController.getState().simTimeSec.toFixed(4));
        };

        const syncMapFoldState = (folded: boolean, immediate = false) => {
          const locId = playStudioController.getState().locationId;
          if (locId === "s404-habitat-map" || locId === "farm-world-map") {
            worldRig.mapKit.setFolded(folded, immediate);
          } else {
            worldRig.fullMap?.setFolded?.(folded);
          }
        };

        const applyNamedTestState = async (name: string): Promise<{ state: string }> => {
          const allowed = new Set([
            "active-play",
            "tabletop-overview",
            "moppet-eye",
            "night-stage",
            "popup-folded",
            "capture-hud-free",
          ]);
          if (!allowed.has(name)) {
            throw new Error(`Unknown test state "${name}"`);
          }

          playStudioController.reset("s404-habitat-map", "intro");
          storyboardRuntimeBridge.setHideHud?.(name === "capture-hud-free");
          cameraRig.snapNextFrame();

          if (name === "active-play" || name === "capture-hud-free") {
            syncMapFoldState(false, true);
            playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "golden-hour" });
            playStudioController.dispatch({ type: "setCameraRigMode", mode: "director-follow" });
            playStudioController.dispatch({ type: "startStagePerformance" });
            cameraRig.snapNextFrame();
            window.__step?.(0.65);
          } else if (name === "tabletop-overview") {
            syncMapFoldState(false, true);
            playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
            playStudioController.dispatch({ type: "setCameraRigMode", mode: "tabletop-overview" });
            cameraRig.snapNextFrame();
            window.__step?.(0.25);
          } else if (name === "moppet-eye") {
            syncMapFoldState(false, true);
            playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
            playStudioController.dispatch({ type: "setCameraRigMode", mode: "moppet-eye" });
            cameraRig.snapNextFrame();
            window.__step?.(0.25);
          } else if (name === "night-stage") {
            syncMapFoldState(false, true);
            playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "night-stage" });
            playStudioController.dispatch({ type: "setCameraRigMode", mode: "cinema-dolly" });
            playStudioController.dispatch({ type: "startStagePerformance" });
            cameraRig.snapNextFrame();
            window.__step?.(0.8);
          } else if (name === "popup-folded") {
            playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
            playStudioController.dispatch({ type: "setCameraRigMode", mode: "tabletop-overview" });
            cameraRig.snapNextFrame();
            stepAndRenderFrame(0.05, false);
            syncMapFoldState(true, false);
            stepAndRenderFrame(0.05, true);
          }

          // Allow asynchronous cutout textures (180ms) or full GSAP Pop-Up Fold spring (680ms) to settle cleanly.
          await new Promise((resolve) => setTimeout(resolve, name === "popup-folded" ? 680 : 180));
          cameraRig.snapNextFrame();
          stepAndRenderFrame(0, true);
          return { state: name };
        };

        window.__THREE_GAME_TEST_HOOKS__ = {
          seed: () => {
            pausedForScreenshot = false;
            playStudioController.reset("s404-habitat-map", "intro");
            syncMapFoldState(false, true);
            cameraRig.snapNextFrame();
            window.__step?.(0.15);
            return { seed: 42 };
          },
          setState: applyNamedTestState,
          setPausedForScreenshot: (paused: boolean) => {
            pausedForScreenshot = Boolean(paused);
            if (pausedForScreenshot) {
              simAccumSec = 0;
              stepAndRenderFrame(0, true);
            }
            return { paused: pausedForScreenshot };
          },
          setReducedMotion: (_enabled: boolean) => ({ ok: true }),
          hideDebugUi: (hidden: boolean) => {
            storyboardRuntimeBridge.setHideHud?.(Boolean(hidden));
          },
        };

        storyboardRuntimeBridge.setPausedForCapture = (paused: boolean) => {
          pausedForCapture = Boolean(paused);
          if (pausedForCapture) {
            simAccumSec = 0;
            stepAndRenderFrame(0, true);
          }
        };
        storyboardRuntimeBridge.stepFixed = (seconds: number) => {
          cameraRig.snapNextFrame();
          return window.__step ? window.__step(seconds) : 0;
        };
        storyboardRuntimeBridge.captureFrame = async (targetW: number, targetH: number) => {
          const prevDpr = renderer.getPixelRatio();
          overrideCaptureSize = { width: targetW, height: targetH };
          renderer.setPixelRatio(1);
          renderer.setSize(targetW, targetH, false);
          tiltShift?.resize(targetW, targetH, 1);
          cameraRig.snapNextFrame();
          stepAndRenderFrame(0, true);
          const dataUrl = renderer.domElement.toDataURL("image/png");
          const commaIdx = dataUrl.indexOf(",");
          const b64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
          const byteLength = Math.floor((b64Len * 3) / 4);
          const pose = {
            dataUrl,
            byteLength,
            cameraPosition: {
              x: camera.position.x,
              y: camera.position.y,
              z: camera.position.z,
            },
            lookAt: cameraRig.getLookTarget(),
            fovDeg: camera.fov,
            foldFlat: Boolean(worldRig.mapKit.isFolded() || worldRig.fullMap?.isFolded?.()),
          };
          overrideCaptureSize = null;
          renderer.setPixelRatio(prevDpr);
          renderer.setSize(width, height, false);
          tiltShift?.resize(width, height, prevDpr);
          cameraRig.snapNextFrame();
          stepAndRenderFrame(0, true);
          return pose;
        };

        (window as unknown as { __SET_PIPELINE_TAP__?: (tap: "albedo" | "pre-tonemap" | "final") => void }).__SET_PIPELINE_TAP__ =
          (tap) => ensureTiltShift().setDebugTap(tap);

        window.__CAPTURE_PLAY_FRAME_STATS__ = async (sampleW = 160, sampleH = 90) => {
          if (!qaCaptureRT || qaCaptureRT.width !== sampleW || qaCaptureRT.height !== sampleH) {
            qaCaptureRT?.dispose();
            qaCaptureRT = new THREE.RenderTarget(sampleW, sampleH, {
              type: THREE.UnsignedByteType,
              format: THREE.RGBAFormat,
              depthBuffer: true,
            });
          }
          const prevRT = renderer.getRenderTarget();
          renderer.setRenderTarget(qaCaptureRT);
          renderer.render(scene, camera);
          renderer.setRenderTarget(prevRT);
          const raw = await renderer.readRenderTargetPixelsAsync(qaCaptureRT, 0, 0, sampleW, sampleH);
          const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
          return summarizeRgbaPixels(bytes, sampleW, sampleH);
        };

        window.__PLAY_MOTION_TELEMETRY__ = () => {
          const cur = playStudioController.getState();
          let minPeerDist = Infinity;
          for (let i = 0; i < cur.actors.length; i++) {
            for (let j = i + 1; j < cur.actors.length; j++) {
              const d = Math.hypot(cur.actors[i]!.x - cur.actors[j]!.x, cur.actors[i]!.z - cur.actors[j]!.z);
              if (d < minPeerDist) minPeerDist = d;
            }
          }
          return {
            simTimeSec: Number(cur.simTimeSec.toFixed(3)),
            phase: cur.phase,
            locationId: cur.locationId,
            rigMode: cur.rigMode,
            minActorSeparationM: Number.isFinite(minPeerDist) ? Number(minPeerDist.toFixed(3)) : 0,
            leader: {
              castId: cur.leader.castId,
              x: Number(cur.leader.x.toFixed(3)),
              y: Number(cur.leader.y.toFixed(3)),
              z: Number(cur.leader.z.toFixed(3)),
              speed: Number(cur.leader.speed.toFixed(3)),
              stridePhase: Number(cur.leader.stridePhase.toFixed(3)),
              facingYaw: Number(cur.leader.facingYaw.toFixed(3)),
              cueActive: cur.simTimeSec < cur.leader.cueUntilSec,
            },
            actors: cur.actors.map((a) => ({
              castId: a.castId,
              x: Number(a.x.toFixed(3)),
              y: Number(a.y.toFixed(3)),
              z: Number(a.z.toFixed(3)),
              speed: Number(a.speed.toFixed(3)),
              stridePhase: Number(a.stridePhase.toFixed(3)),
              state: a.actorState,
              mood: a.mood,
              cueActive: cur.simTimeSec < a.cueUntilSec,
            })),
          };
        };
        (window as unknown as {
          __CINEMA_LIGHTING_TELEMETRY__?: () => CinemaLightingTelemetry | null;
          __STUDIO_MATERIALS_TELEMETRY__?: () => StudioMaterialsAtmosphereTelemetry | null;
        }).__CINEMA_LIGHTING_TELEMETRY__ = () =>
          worldRig.cinemaLighting?.getTelemetry() ?? playStudioController.getState().cinemaTelemetry;
        (window as unknown as {
          __STUDIO_MATERIALS_TELEMETRY__?: () => StudioMaterialsAtmosphereTelemetry | null;
        }).__STUDIO_MATERIALS_TELEMETRY__ = () =>
          worldRig.materialsAtmosphere?.getTelemetry() ?? playStudioController.getState().materialsTelemetry;
        (window as unknown as {
          __CINEMA_POST_TELEMETRY__?: () => CinemaPostTelemetry | null;
        }).__CINEMA_POST_TELEMETRY__ = () =>
          worldRig.cinemaPost?.getTelemetry() ?? playStudioController.getState().cinemaPostTelemetry;
        (window as unknown as {
          __STUDIO404_DU_MAQUETTE_TELEMETRY__?: () => Studio404DuMaquetteTelemetry | null;
        }).__STUDIO404_DU_MAQUETTE_TELEMETRY__ = () =>
          worldRig.duMaquette?.getTelemetry() ?? playStudioController.getState().duMaquetteTelemetry;
        (window as unknown as {
          __FILM_MASK_TELEMETRY__?: () => FilmMaskTelemetry | null;
        }).__FILM_MASK_TELEMETRY__ = () =>
          worldRig.filmMask?.getTelemetry() ?? playStudioController.getState().filmMaskTelemetry;
        (window as unknown as {
          __STUDIO404_FULL_MAP_TELEMETRY__?: () => Studio404FullMapTelemetry | null;
        }).__STUDIO404_FULL_MAP_TELEMETRY__ = () =>
          worldRig.fullMap?.getTelemetry() ?? playStudioController.getState().fullMapTelemetry;
      }

      const timer = new THREE.Timer();
      if (typeof document !== "undefined") timer.connect(document);
      let prevLocation = playStudioController.getState().locationId;
      let prevTelemetryLocation = prevLocation;
      let prevCinemaPreset = playStudioController.getState().cinemaLightingPreset;
      let prevCinemaDebug = playStudioController.getState().cinemaDebugMode;
      let prevRoughOverlay: boolean | null = null;
      let prevPomEnabled: boolean | null = null;
      let prevPomDepth = -1;
      let prevHazeIntensity = -1;
      let prevGodRayIntensity = -1;
      let prevSmokeIntensity = -1;
      let prevMaterialDebug: MaterialDebugMode | null = null;
      let materialsTelemetryAccumSec = 0;
      let prevCameraRigMode: CinemaCameraRigMode | null = null;
      let prevPostEnabled: boolean | null = null;
      let prevBloomIntensity = -1;
      let prevDofEnabled: boolean | null = null;
      let prevDofStrength = -1;
      let cinemaPostTelemetryAccumSec = 0;
      let prevDuMaquetteVisible: boolean | null = null;
      let prevDuFitDebugVisible: boolean | null = null;
      let duMaquetteTelemetryAccumSec = 0;
      let prevFilmMaskMode: FilmMaskDebugMode | null = null;
      let prevFilmMaskChromaMode: "green" | "blue" | null = null;
      let prevFilmMaskGlow = -1;
      let prevFilmMaskDespill = -1;
      let filmMaskTelemetryAccumSec = 0;
      let prevFullMapTourEnabled: boolean | null = null;
      let fullMapTelemetryAccumSec = 0;
      let cinemaTelemetryAccumSec = 0;
      let prevLeaderStrideHalf = 0;
      const camForward = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      let markedReady = false;
      const TACTILE_FRAME_BUDGET_SEC = 1 / 30;
      let renderAccumSec = TACTILE_FRAME_BUDGET_SEC;
      let simAccumSec = 0;
      let perfWindowSec = 0;
      let perfRenderedFrames = 0;
      let currentFps = 30;

      const stepAndRenderImpl = (stepTotalSec: number, renderNow: boolean, frameElapsedSec = 1 / 30) => {
        let remStep = Math.max(0, stepTotalSec);
        while (remStep > 0) {
          const chunk = Math.min(0.05, remStep);
          playStudioController.step(chunk);
          remStep -= chunk;
        }
        const dt = Math.min(0.05, Math.max(0, stepTotalSec));
        const activeW = overrideCaptureSize?.width ?? width;
        const activeH = overrideCaptureSize?.height ?? height;
        const st = playStudioController.getState();

        if (st.locationId !== prevLocation) {
          prevLocation = st.locationId;
          cameraRig.snapNextFrame();
          if (worldRig.movableSet) {
            playStudioController.setMovableModules(
              dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)),
              null,
            );
          }
        }

        const simplifiedTier = st.rigMode === "default-simplified";
        const rigPreference = simplifiedTier ? "papercraft" : "auto-3d";
        const ens = ensembleStore.getState();
        const ensActive =
          ens.status === "playing" || ens.status === "buffering" || ens.status === "paused";
        const activePiece = moppetStore.getState().piece;
        const beat =
          ensActive && ens.time > 0.005
            ? Math.max(0, (ens.time - LEAD_IN) / beatSeconds(activePiece))
            : st.simTimeSec * ((activePiece.bpm || 108) / 60);

        const actorTotal = st.actors.length + 1;
        const v8Active = isStudio404V8Location(st.locationId);
        const dualScale = resolveDualScaleBaseHeight(st.castScaleMode, st.cameraRigMode);
        const baseHeight = v8Active
          ? dualScale.baseHeightM
          : actorTotal <= 1 ? 1.88 : actorTotal === 2 ? 1.8 : actorTotal === 3 ? 1.78 : 1.72;
        const leaderManifest = getCastCharacter(st.leader.castId);
        // Farm cast keep their true World Bible heights (Pip 0.14H .. Woolly 0.56H); Studio 404 keeps the 0.65 floor
        const minCastScale = getShowWorldForStage(st.locationId) === "macdonald-farm" ? 0.14 : 0.65;
        const leaderWorldHeight =
          baseHeight * Math.max(minCastScale, Math.min(2.2, leaderManifest?.scaleFactor ?? 1));
        const cadShellActive = false;

        if (cadShellActive && cadCameraPreset !== "free") {
          const nextAspect = activeW / activeH;
          if (Math.abs(camera.aspect - nextAspect) > 1e-4) {
            camera.aspect = nextAspect;
            camera.updateProjectionMatrix();
          }
          if (cadCameraPreset === "proscenium") {
            camera.position.set(0.05, 0.92, 1.85);
            camera.lookAt(3.75, 0.2, 0.18);
          } else if (cadCameraPreset === "auditorium") {
            camera.position.set(-6.2, 2.45, 2.55);
            camera.lookAt(3.6, 0.75, 0.0);
          } else if (cadCameraPreset === "closeup") {
            camera.position.set(2.15, 0.36, 0.35);
            camera.lookAt(3.45, 0.22, -0.15);
          }
        } else {
          cameraRig.update(
            camera,
            st,
            dt,
            activeW / activeH,
            leaderWorldHeight,
            st.cameraRigMode,
            st.simTimeSec,
            st.fullMapTourEnabled,
          );
        }

        camera.getWorldDirection(camForward);
        camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
        playStudioController.updateAudioListener({
          posX: camera.position.x,
          posY: camera.position.y,
          posZ: camera.position.z,
          forwardX: camForward.x,
          forwardY: camForward.y,
          forwardZ: camForward.z,
          upX: camUp.x,
          upY: camUp.y,
          upZ: camUp.z,
        });

        const curStrideHalf = Math.floor(st.leader.stridePhase / Math.PI);
        if (st.leader.speed > 0.35 && curStrideHalf !== prevLeaderStrideHalf) {
          playStudioController.notifyFootstep(st.leader.x, st.leader.y, st.leader.z);
        }
        prevLeaderStrideHalf = curStrideHalf;

        const activePlacedStage = st.activeStageId
          ? st.savedStages.find((s) => s.id === st.activeStageId) ?? null
          : null;
        const cinemaStageAnchor: CinemaStageAnchor | null = st.placementDraft
          ? {
              x: st.placementDraft.centerX,
              y: st.leader.y,
              z: st.placementDraft.centerZ,
              yaw: st.placementDraft.facingYaw,
              radius: st.placementDraft.radius,
            }
          : activePlacedStage
            ? {
                x: activePlacedStage.centerX,
                y: activePlacedStage.centerY,
                z: activePlacedStage.centerZ,
                yaw: activePlacedStage.facingYaw,
                radius: activePlacedStage.radius,
              }
            : null;

        const worldUpdateParams: StudioWorldUpdateParamsWithCinema = {
          worldId: st.locationId,
          lightingMood: st.phase === "Performing" ? "arena-lit" : "warm-spotlight",
          timeSec: st.simTimeSec,
          beat,
          dt,
          actorX: st.leader.x,
          actorY: st.leader.y,
          actorZ: st.leader.z,
          voiceEnergy: st.phase === "Performing" ? 0.55 : 0.1,
          cinema: {
            shotType: "wide",
            focusActorIds: [],
            zoom: 1,
            focusXNorm: 0.5,
            focusYNorm: 0,
            spotXNorm: 0,
            depthHaze: 0,
            vignette: 0.12,
          },
          cameraMode: "wide",
          lightingEnabled: true,
          showRiser: st.locationId === "theater" || st.locationId === "s404-crt-riser",
          riserWidth: 4.8,
          riserTopY: 0.28,
          aspectRatio: activeW / activeH,
          props: [],
          orbit: { azimuth: 0, polar: 0, zoom: 1 },
          mapScouting: true,
          hideMapFloorGuides:
            st.phase === "PlacePerformanceArea" || st.phase === "Performing" || st.activeStageId !== null,
          cinemaPreset: st.cinemaLightingPreset,
          cinemaDebugMode: st.cinemaDebugMode,
          cinemaStageAnchor,
          songTitle: st.activeSongId,
          dollhouseCutaway: st.cameraRigMode === "tabletop-overview",
          v8CastScaleMode: dualScale.use1x ? "1x" : "2.5x",
          activeSongCastIds: [st.leader.castId, ...st.actors.map((a) => a.castId)],
        } as StudioWorldUpdateParamsWithCinema;
        worldRig.update(camera, worldUpdateParams);

        cinemaTelemetryAccumSec += dt;
        const cinemaModeChanged =
          st.cinemaLightingPreset !== prevCinemaPreset ||
          st.cinemaDebugMode !== prevCinemaDebug ||
          st.locationId !== prevTelemetryLocation;
        if (worldRig.cinemaLighting && (cinemaModeChanged || cinemaTelemetryAccumSec >= 0.16)) {
          cinemaTelemetryAccumSec = 0;
          prevTelemetryLocation = st.locationId;
          prevCinemaPreset = st.cinemaLightingPreset;
          prevCinemaDebug = st.cinemaDebugMode;
          playStudioController.setCinemaLightingTelemetry(worldRig.cinemaLighting.getTelemetry());
        }

        if (worldRig.materialsAtmosphere) {
          const ma = worldRig.materialsAtmosphere;
          let maChanged = false;
          if (st.roughOverlayEnabled !== prevRoughOverlay) {
            ma.setRoughOverlayEnabled(st.roughOverlayEnabled);
            prevRoughOverlay = st.roughOverlayEnabled;
            maChanged = true;
          }
          if (st.pomEnabled !== prevPomEnabled) {
            ma.setPomEnabled(st.pomEnabled);
            prevPomEnabled = st.pomEnabled;
            maChanged = true;
          }
          if (Math.abs(st.pomDepth - prevPomDepth) > 1e-4) {
            ma.setPomDepth(st.pomDepth);
            prevPomDepth = st.pomDepth;
            maChanged = true;
          }
          if (Math.abs(st.hazeIntensity - prevHazeIntensity) > 1e-3) {
            ma.setHazeIntensity(st.hazeIntensity);
            prevHazeIntensity = st.hazeIntensity;
            maChanged = true;
          }
          if (Math.abs(st.godRayIntensity - prevGodRayIntensity) > 1e-3) {
            ma.setGodRayIntensity(st.godRayIntensity);
            prevGodRayIntensity = st.godRayIntensity;
            maChanged = true;
          }
          if (Math.abs(st.smokeIntensity - prevSmokeIntensity) > 1e-3) {
            ma.setSmokeIntensity(st.smokeIntensity);
            prevSmokeIntensity = st.smokeIntensity;
            maChanged = true;
          }
          if (st.materialDebugMode !== prevMaterialDebug) {
            ma.setMaterialDebugMode(st.materialDebugMode);
            prevMaterialDebug = st.materialDebugMode;
            maChanged = true;
          }
          materialsTelemetryAccumSec += dt;
          if (maChanged || materialsTelemetryAccumSec >= 0.16) {
            materialsTelemetryAccumSec = 0;
            playStudioController.setMaterialsTelemetry(ma.getTelemetry());
          }
        }

        if (worldRig.cinemaPost) {
          const cp = worldRig.cinemaPost;
          let cpChanged = false;
          if (st.cameraRigMode !== prevCameraRigMode) {
            cp.setCameraRigMode(st.cameraRigMode);
            prevCameraRigMode = st.cameraRigMode;
            cpChanged = true;
          }
          if (st.postEnabled !== prevPostEnabled) {
            cp.setPostEnabled(st.postEnabled);
            prevPostEnabled = st.postEnabled;
            cpChanged = true;
          }
          if (Math.abs(st.bloomIntensity - prevBloomIntensity) > 1e-3) {
            cp.setBloomIntensity(st.bloomIntensity);
            prevBloomIntensity = st.bloomIntensity;
            cpChanged = true;
          }
          if (st.dofEnabled !== prevDofEnabled) {
            cp.setDofEnabled(st.dofEnabled);
            prevDofEnabled = st.dofEnabled;
            cpChanged = true;
          }
          if (Math.abs(st.dofStrength - prevDofStrength) > 1e-3) {
            cp.setDofStrength(st.dofStrength);
            prevDofStrength = st.dofStrength;
            cpChanged = true;
          }
          if (cpChanged) {
            cp.applyToRenderer(renderer, st.postEnabled ? ensureTiltShift() : tiltShift);
          }
          cinemaPostTelemetryAccumSec += dt;
          if (cpChanged || cinemaPostTelemetryAccumSec >= 0.16) {
            cinemaPostTelemetryAccumSec = 0;
            playStudioController.setCinemaPostTelemetry(cp.getTelemetry());
          }
        }

        if (worldRig.duMaquette) {
          const dm = worldRig.duMaquette;
          let dmChanged = false;
          const showDuMaquette = st.duMaquetteVisible && !isStudio404V8Location(st.locationId);
          if (showDuMaquette !== prevDuMaquetteVisible) {
            dm.setVisible(showDuMaquette);
            prevDuMaquetteVisible = showDuMaquette;
            dmChanged = true;
          }
          if (st.duFitDebugVisible !== prevDuFitDebugVisible) {
            dm.setDuFitDebugVisible(st.duFitDebugVisible);
            prevDuFitDebugVisible = st.duFitDebugVisible;
            dmChanged = true;
          }
          duMaquetteTelemetryAccumSec += dt;
          if (dmChanged || duMaquetteTelemetryAccumSec >= 0.16) {
            duMaquetteTelemetryAccumSec = 0;
            playStudioController.setDuMaquetteTelemetry(dm.getTelemetry());
          }
        }

        stagePlacementRig.update(st, st.leader.y, st.simTimeSec);

        if (worldRig.fullMap) {
          const fmMap = worldRig.fullMap;
          let mapChanged = false;
          if (st.fullMapTourEnabled !== prevFullMapTourEnabled) {
            fmMap.setTourEnabled(st.fullMapTourEnabled);
            prevFullMapTourEnabled = st.fullMapTourEnabled;
            mapChanged = true;
          }
          fmMap.getActiveSpace(st.leader.x, st.leader.y, st.leader.z);
          fullMapTelemetryAccumSec += dt;
          if (mapChanged || fullMapTelemetryAccumSec >= 0.14) {
            fullMapTelemetryAccumSec = 0;
            const fmTelemetry = fmMap.getTelemetry();
            if (isStudio404V8Location(st.locationId)) {
              const worldMeta = STAGE_WORLDS[st.locationId];
              playStudioController.setFullMapTelemetry({
                ...fmTelemetry,
                activeSpaceId: worldMeta.shortLabel,
                activeSpaceName: worldMeta.label,
              });
            } else {
              playStudioController.setFullMapTelemetry(fmTelemetry);
            }
          }
        }

        const activeLivePose = livePose();

        if (worldRig.filmMask) {
          const fm = worldRig.filmMask;
          let fmChanged = false;
          if (st.filmMaskDebugMode !== prevFilmMaskMode) {
            fm.setDebugMode(st.filmMaskDebugMode);
            prevFilmMaskMode = st.filmMaskDebugMode;
            fmChanged = true;
          }
          if (st.filmMaskChromaMode !== prevFilmMaskChromaMode) {
            fm.setChromaMode?.(st.filmMaskChromaMode);
            prevFilmMaskChromaMode = st.filmMaskChromaMode;
            fmChanged = true;
          }
          if (Math.abs(st.filmMaskSocketGlow - prevFilmMaskGlow) > 1e-3) {
            fm.setSocketGlowIntensity(st.filmMaskSocketGlow);
            prevFilmMaskGlow = st.filmMaskSocketGlow;
            fmChanged = true;
          }
          if (Math.abs(st.filmMaskChromaDespill - prevFilmMaskDespill) > 1e-3) {
            fm.setChromaDespill(st.filmMaskChromaDespill);
            prevFilmMaskDespill = st.filmMaskChromaDespill;
            fmChanged = true;
          }
          const cueActiveNow = st.simTimeSec < st.leader.cueUntilSec;
          const liveAudioRms = ensActive
            ? Math.min(1, Math.max(0.15, activeLivePose?.level ?? 0.55))
            : cueActiveNow
              ? 0.72 + 0.18 * Math.sin(st.simTimeSec * 11)
              : 0.2 + 0.08 * Math.sin(st.simTimeSec * 2.4);
          fm.setAudioRms(liveAudioRms);
          filmMaskTelemetryAccumSec += dt;
          if (fmChanged || filmMaskTelemetryAccumSec >= 0.16) {
            filmMaskTelemetryAccumSec = 0;
            playStudioController.setFilmMaskTelemetry(fm.getTelemetry());
          }
        }

        const buildInput = (params: {
          key: string;
          castId: string;
          voiceId?: string;
          x: number;
          y: number;
          z: number;
          facingYaw: number;
          bankRad: number;
          stridePhase: number;
          speed: number;
          singing: boolean;
          cueRemainingSec: number;
          headYaw: number;
          phaseIndex: number;
          beatOffset?: number;
          humming?: boolean;
          staticCutout?: boolean;
        }): PerformerUpdateInput => {
          const manifest = getCastCharacter(params.castId);
          const isStaticCutout = Boolean(params.staticCutout);
          const ensPose = !isStaticCutout && ensActive && params.voiceId ? sampleEnsemblePose(params.voiceId) : null;
          const cueActive = !isStaticCutout && !ensActive && params.cueRemainingSec > 0;
          const cuePose = cueActive ? activeLivePose : null;
          const sampledPose = ensPose?.singing ? ensPose : cuePose?.singing ? cuePose : null;
          const artic = poseToVocalArtic(sampledPose ?? undefined);
          const vocalActive = Boolean(sampledPose?.singing) || (cueActive && params.cueRemainingSec > 0.05);
          const humActive = !isStaticCutout && !ensActive && !vocalActive && Boolean(params.humming);
          const proc = isStaticCutout
            ? { hopY: 0, squashX: 1, stretchY: 1, leanRad: 0, actionClip: null }
            : resolveActorProceduralKinematics({
                speed: params.speed,
                stridePhase: params.stridePhase,
                bankRad: params.bankRad,
                singing: vocalActive || humActive,
                cueRemainingSec: params.cueRemainingSec,
              });
          const displayYaw = resolveDisplayYawForRigMode(
            params.facingYaw,
            camera.position,
            params.x,
            params.z,
            isStaticCutout ? true : simplifiedTier,
          );
          const actorBeat = isStaticCutout ? 0 : beat + (params.beatOffset ?? 0);
          const mouthOpen = isStaticCutout ? false : sampledPose ? sampledPose.open > 0.06 : vocalActive;
          const level = isStaticCutout
            ? 0
            : sampledPose
              ? Math.min(1, Math.max(0, sampledPose.level))
              : cueActive
                ? 0.45
                : humActive
                  ? 0.22
                  : 0;
          const actorWorldHeight =
            baseHeight * Math.max(minCastScale, Math.min(2.2, manifest?.scaleFactor ?? 1));
          const cel = resolvePerformerCel(
            params.castId,
            sampledPose
              ? {
                  singing: vocalActive,
                  level: sampledPose.level,
                  open: sampledPose.open,
                  viseme: sampledPose.viseme,
                }
              : {
                  singing: vocalActive || humActive,
                  level,
                  open: mouthOpen ? 0.52 : humActive ? 0.16 : 0,
                  viseme: mouthOpen ? 2 : humActive ? 1 : 0,
                },
            actorBeat,
            isStaticCutout ? 0 : st.simTimeSec,
            params.phaseIndex,
            mouthOpen,
          );
          return {
            key: params.key,
            castId: params.castId,
            manifest,
            cel,
            accentColor: manifest?.color ?? resolveStageVoiceColor("soprano"),
            worldId: st.locationId,
            x: params.x,
            y: params.y + proc.hopY,
            z: params.z,
            floorY: params.y,
            worldHeight: actorWorldHeight,
            facing: 1,
            rotY: displayYaw,
            squashX: proc.squashX,
            stretchY: proc.stretchY,
            leanRad: proc.leanRad,
            timeSec: isStaticCutout ? 0 : st.simTimeSec,
            beat: actorBeat,
            performing: !isStaticCutout && st.phase === "Performing",
            singing: !isStaticCutout && (vocalActive || humActive),
            level,
            mouthOpen,
            gagActive: false,
            phaseIndex: params.phaseIndex,
            actionClip: proc.actionClip,
            clipProgress01: isStaticCutout ? 0 : (params.stridePhase / (Math.PI * 2)) % 1,
            headYaw: isStaticCutout ? 0 : params.headYaw,
            artic,
            rigPreference: isStaticCutout ? "papercraft" : rigPreference,
            popupActive: true,
            foldFlat: Boolean(worldRig.mapKit.isFolded() || worldRig.fullMap?.isFolded?.()),
            allowFullYaw: true,
            staticCutout: isStaticCutout,
          };
        };

        const leaderCueRem = Math.max(0, st.leader.cueUntilSec - st.simTimeSec);
        const stageChosen = st.activeStageId !== null || st.phase === "Performing";
        const isPlacingStage = st.phase === "PlacePerformanceArea" && Boolean(st.placementDraft);

        let castInputs: PerformerUpdateInput[] = [];
        if (isPlacingStage && st.placementDraft) {
          // Preview stage cast as static, non-animated cardboard standee cutouts on the draft marks
          // until the user confirms the Set Stage position!
          const draft = st.placementDraft;
          const draftMarks = computeStageFormationMarks({
            locationId: st.locationId,
            actorIds: st.actors.map((a) => a.castId),
            centerX: draft.centerX,
            centerZ: draft.centerZ,
            facingYaw: draft.facingYaw,
            radius: draft.radius,
            formationKind: draft.formationKind,
          });
          castInputs = st.actors.map((a, idx) => {
            const mk = draftMarks[idx];
            const mx = mk?.x ?? a.x;
            const mz = mk?.z ?? a.z;
            const my = mk ? resolveMapWalkPosition(st.locationId, mx, mz).y : a.y;
            return buildInput({
              key: `play-actor-${a.castId}`,
              castId: a.castId,
              voiceId: a.voiceId,
              x: mx,
              y: my,
              z: mz,
              facingYaw: mk?.facingYaw ?? draft.facingYaw,
              bankRad: 0,
              stridePhase: 0,
              speed: 0,
              singing: false,
              cueRemainingSec: 0,
              headYaw: 0,
              phaseIndex: idx + 1,
              staticCutout: true,
            });
          });
        } else if (stageChosen || !st.soloSubject) {
          // Once Set Stage position is chosen (or during an active Cue rehearsal pulse), animate the cast!
          castInputs = st.actors.map((a, idx) => {
            const isCued = st.simTimeSec < a.cueUntilSec;
            const freezeCast = !stageChosen && !isCued;
            return buildInput({
              key: `play-actor-${a.castId}`,
              castId: a.castId,
              voiceId: a.voiceId,
              x: a.x,
              y: a.y,
              z: a.z,
              facingYaw: a.facingYaw,
              bankRad: 0,
              stridePhase: freezeCast ? 0 : a.stridePhase,
              speed: freezeCast ? 0 : a.speed,
              singing: !freezeCast && isCued,
              cueRemainingSec: freezeCast ? 0 : Math.max(0, a.cueUntilSec - st.simTimeSec),
              headYaw: freezeCast ? 0 : a.headLookYaw,
              phaseIndex: idx + 1,
              beatOffset: a.traitBias === "beat-lag" ? -0.18 : 0,
              humming: !freezeCast && a.mood === "humming",
              staticCutout: freezeCast,
            });
          });
        }

        const inputs: PerformerUpdateInput[] = [
          buildInput({
            key: `play-leader-${st.leader.castId}`,
            castId: st.leader.castId,
            voiceId: resolveLeaderVoiceId(st.leader.castId, st.activeSongId),
            x: st.leader.x,
            y: st.leader.y,
            z: st.leader.z,
            facingYaw: st.leader.facingYaw,
            bankRad: st.leader.bankRad,
            stridePhase: st.leader.stridePhase,
            speed: st.leader.speed,
            singing: leaderCueRem > 0,
            cueRemainingSec: leaderCueRem,
            headYaw: 0,
            phaseIndex: 0,
            staticCutout: isPlacingStage,
          }),
          ...castInputs,
        ];

        actorsMgr.syncAll(cadShellActive ? [] : inputs);
        if (renderNow) {
          renderer.info.reset();
          if (st.postEnabled) {
            ensureTiltShift().render(st.simTimeSec);
          } else {
            renderer.render(scene, camera);
          }
          publishDiagnosticsObject();
          perfRenderedFrames++;
          perfWindowSec += frameElapsedSec;
          if (perfWindowSec >= 0.5) {
            currentFps = Number((perfRenderedFrames / perfWindowSec).toFixed(1));
            perfRenderedFrames = 0;
            perfWindowSec = 0;
          }
          if (typeof window !== "undefined") {
            const stats = readRendererStats();
            (
              window as unknown as {
                __moppetPlayPerf?: { fps: number; drawCalls: number; triangles: number; textures: number };
              }
            ).__moppetPlayPerf = {
              fps: currentFps,
              drawCalls: stats.calls,
              triangles: stats.triangles,
              textures: stats.textures,
            };
          }
        }

        if (!markedReady && typeof window !== "undefined") {
          markedReady = true;
          (window as unknown as { __PLAY_STUDIO_READY__?: boolean }).__PLAY_STUDIO_READY__ = true;
        }
      };

      stepAndRenderFrame = (stepSec: number, renderNow: boolean) => stepAndRenderImpl(stepSec, renderNow, 1 / 30);

      renderer.setAnimationLoop((now: number) => {
        timer.update(now);
        const rawDt = Math.min(0.1, Math.max(0, timer.getDelta()));
        renderAccumSec += rawDt;
        simAccumSec += rawDt;
        if (renderAccumSec < TACTILE_FRAME_BUDGET_SEC - 0.0055) {
          return;
        }
        const frameElapsedSec = renderAccumSec;
        renderAccumSec = 0;
        const frozen = debugFixedClock || pausedForScreenshot || pausedForCapture;
        if (frozen) {
          simAccumSec = 0;
          stepAndRenderImpl(0, true, frameElapsedSec);
          return;
        }
        const stepTotalSec = Math.min(0.1, Math.max(0.001, simAccumSec));
        simAccumSec = 0;
        stepAndRenderImpl(stepTotalSec, true, frameElapsedSec);
      });

      cleanup = () => {
        renderer.setAnimationLoop(null);
        timer.dispose();
        ro.disconnect();
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        dom.removeEventListener("pointerdown", onPointerDown);
        dom.removeEventListener("pointermove", onPointerMove);
        dom.removeEventListener("pointerup", onPointerUp);
        dom.removeEventListener("wheel", onWheel);
        if (stageRenderFrameRegistry.current) {
          stageRenderFrameRegistry.current = null;
        }
        if (stageCanvasRegistry.current === renderer.domElement) {
          stageCanvasRegistry.current = null;
        }
        storyboardRuntimeBridge.captureFrame = undefined;
        storyboardRuntimeBridge.stepFixed = undefined;
        storyboardRuntimeBridge.setPausedForCapture = undefined;
        if (typeof window !== "undefined") {
          window.__THREE_GAME_DIAGNOSTICS__ = undefined;
          window.__THREE_GAME_TEST_HOOKS__ = undefined;
          window.__step = undefined;
          window.__CAPTURE_PLAY_FRAME_STATS__ = undefined;
          window.__PLAY_MOTION_TELEMETRY__ = undefined;
          (window as unknown as { __CINEMA_LIGHTING_TELEMETRY__?: unknown }).__CINEMA_LIGHTING_TELEMETRY__ = undefined;
          (window as unknown as { __STUDIO_MATERIALS_TELEMETRY__?: unknown }).__STUDIO_MATERIALS_TELEMETRY__ = undefined;
          (window as unknown as { __CINEMA_POST_TELEMETRY__?: unknown }).__CINEMA_POST_TELEMETRY__ = undefined;
          (window as unknown as { __STUDIO404_DU_MAQUETTE_TELEMETRY__?: unknown }).__STUDIO404_DU_MAQUETTE_TELEMETRY__ = undefined;
          (window as unknown as { __FILM_MASK_TELEMETRY__?: unknown }).__FILM_MASK_TELEMETRY__ = undefined;
          (window as unknown as { __STUDIO404_FULL_MAP_TELEMETRY__?: unknown }).__STUDIO404_FULL_MAP_TELEMETRY__ = undefined;
          (window as unknown as { __studio404Cad?: unknown }).__studio404Cad = undefined;
          (window as unknown as { __moppetPlayPerf?: unknown }).__moppetPlayPerf = undefined;
          (window as unknown as { __PLAY_STUDIO_READY__?: boolean }).__PLAY_STUDIO_READY__ = false;
        }
        playStudioController.configurePorts({ movableSetPort: null });
        qaCaptureRT?.dispose();
        tiltShift?.dispose();
        stagePlacementRig.dispose();
        actorsMgr.dispose();
        worldRig.dispose();
        disposeObject3DHierarchy(scene);
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return <div ref={hostRef} data-testid="play-stage-canvas-host" className="h-full w-full" />;
}
