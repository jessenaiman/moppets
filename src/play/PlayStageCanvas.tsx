/**
 * Slim Imperative 60 Hz WebGL2/WebGPU Stage Host for `?play` (`< 180 LOC`, SRP refactored).
 * Orchestrates OrbitControls driver, input, world pass sync, performers, and visual validation hooks.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { playPaperFoldRustle } from "../audio/paperFoldSfx.ts";
import { ensembleStore } from "../choir/ensemble.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { StageActorsManager } from "../stage/actors3D.ts";
import { stageCanvasRegistry } from "../stage/recordClip.ts";
import { StudioWorldRig } from "../stage/studioWorlds3D.ts";
import { V8AbcTierShowcase3D } from "../stage/v8AbcTierShowcase3D.ts";
import { disposeObject3DHierarchy, type RendererBackendSummary } from "../stage/webgpu/gpuTelemetry.ts";
import { isStudio404V8Location, resolveDualScaleBaseHeight } from "../stage/worlds/v8RoomRegistry.ts";
import { PlayStagePlacementRig3D } from "./PlayStagePlacementRig3D.ts";
import { playStudioController } from "./playStudioController.ts";
import { attachStageDiagnosticsBridge } from "./stageCanvasDiagnostics.ts";
import { attachStageCanvasInput } from "./stageCanvasInput.ts";
import { StageCanvasOrbitDriver } from "./stageCanvasOrbitDriver.ts";
import { syncStagePerformers } from "./stageCanvasPerformerSync.ts";
import { dedupeMovableModules, type StudioWorldRigWithCinema } from "./stageCanvasTypes.ts";
import { StageWorldVisualSync } from "./stageCanvasWorldSync.ts";

export function PlayStageCanvas() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      const renderer = new WebGPURenderer({
        antialias: true, alpha: false, powerPreference: "high-performance", reversedDepthBuffer: true, forceWebGL: true,
      });
      renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.34;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";

      try {
        await renderer.init();
      } catch (err) {
        if (!cancelled) {
          playStudioController.setGpuStatus({
            ok: false, backend: "WebGL2", label: "Renderer Error",
            reason: err instanceof Error ? err.message : "Renderer init() failed",
          });
        }
        renderer.dispose();
        return;
      }
      if (cancelled) { renderer.dispose(); return; }

      const isWebGl = Boolean((renderer.backend as { isWebGLBackend?: boolean } | undefined)?.isWebGLBackend);
      const backendSummary: RendererBackendSummary = { ok: true, backend: isWebGl ? "WebGL2" : "WebGPU", label: isWebGl ? "WebGL2" : "WebGPU" };
      playStudioController.setGpuStatus(backendSummary);
      container.appendChild(renderer.domElement);
      stageCanvasRegistry.current = renderer.domElement;

      const scene = new THREE.Scene();
      scene.name = "PlayStudioScene";
      scene.environment = null;
      scene.environmentIntensity = 0;

      let width = Math.max(320, container.clientWidth || 1280);
      let height = Math.max(200, container.clientHeight || 720);
      renderer.setSize(width, height, false);

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.12, 160);
      const worldRig = new StudioWorldRig(scene) as StudioWorldRigWithCinema;
      const actorsMgr = new StageActorsManager(scene);
      const abcShowcase = new V8AbcTierShowcase3D(scene);
      const stagePlacementRig = new PlayStagePlacementRig3D();
      scene.add(stagePlacementRig.group);

      const initBootState = playStudioController.getState();
      const orbitDriver = new StageCanvasOrbitDriver(camera, renderer.domElement, initBootState);
      const worldSync = new StageWorldVisualSync(renderer, scene, camera, worldRig, stagePlacementRig, initBootState);

      const toggleStudioFoldFlat = (): boolean => {
        const curLoc = playStudioController.getState().locationId;
        const folded =
          curLoc === "s404-habitat-map" || curLoc === "farm-world-map"
            ? worldRig.mapKit.triggerPopUpFold()
            : isStudio404V8Location(curLoc)
              ? worldRig.v8RoomsStage.triggerPopUpFold()
              : Boolean(worldRig.fullMap?.triggerPopUpFold?.());
        playPaperFoldRustle();
        return folded;
      };

      const syncMapFoldState = (folded: boolean, immediate = false): void => {
        const locId = playStudioController.getState().locationId;
        if (locId === "s404-habitat-map" || locId === "farm-world-map") worldRig.mapKit.setFolded(folded, immediate);
        else if (isStudio404V8Location(locId)) worldRig.v8RoomsStage.setFolded(folded, immediate);
        else worldRig.fullMap?.setFolded?.(folded);
      };

      const getFoldFlat = (): boolean =>
        Boolean(worldRig.mapKit.isFolded() || worldRig.v8RoomsStage.isFolded() || worldRig.fullMap?.isFolded?.());

      if (worldRig.movableSet) {
        const ms = worldRig.movableSet;
        playStudioController.configurePorts({
          movableSetPort: {
            selectModule: (id) => ms.selectModule(id),
            rotateModule: (id, d, snap) => ms.rotateModule(id, d, { snap }),
            setSnapEnabled: (en) => ms.setSnapConfig({ enabled: en }),
            setColliderDebugVisible: (v) => ms.setColliderDebugVisible(v),
            saveLayout: (w) => ms.saveLayout(w),
            resetLayout: (w) => ms.resetLayout(w),
            syncModules: (w) => dedupeMovableModules(ms.listModules(w)),
            triggerPopUpFold: () => { toggleStudioFoldFlat(); },
          },
        });
        ms.setSnapConfig({ enabled: initBootState.movableSnapEnabled });
        ms.setColliderDebugVisible(initBootState.colliderDebugVisible);
        playStudioController.setMovableModules(dedupeMovableModules(ms.listModules(initBootState.locationId)), null);
      }
      if (worldRig.fullMap) playStudioController.setFullMapSpaces(worldRig.fullMap.listSpaces());

      const inputHandle = attachStageCanvasInput({ dom: renderer.domElement, camera, orbitDriver, worldRig, onToggleFoldFlat: toggleStudioFoldFlat });
      const ro = new ResizeObserver(() => {
        width = Math.max(320, container.clientWidth || 1280);
        height = Math.max(200, container.clientHeight || 720);
        renderer.setSize(width, height, false);
        worldSync.getTiltShift()?.resize(width, height, renderer.getPixelRatio());
      });
      ro.observe(container);

      const timer = new THREE.Timer();
      if (typeof document !== "undefined") timer.connect(document);
      let prevLocation = initBootState.locationId;
      let prevLeaderStrideHalf = 0;
      let markedReady = false;
      let pausedForScreenshot = false;
      let pausedForCapture = false;
      let overrideCaptureSize: { width: number; height: number } | null = null;
      let renderAccumSec = 1 / 30;
      let simAccumSec = 0;
      let perfWindowSec = 0;
      let perfRenderedFrames = 0;
      let currentFps = 30;
      const camForward = new THREE.Vector3();
      const camUp = new THREE.Vector3();
      const debugFixedClock = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug");

      const stepAndRenderImpl = (stepTotalSec: number, renderNow: boolean, frameElapsedSec = 1 / 30) => {
        for (let rem = Math.max(0, stepTotalSec); rem > 0;) {
          const chunk = Math.min(0.05, rem);
          playStudioController.step(chunk);
          rem -= chunk;
        }
        const dt = Math.min(0.05, Math.max(0, stepTotalSec));
        const activeW = overrideCaptureSize?.width ?? width;
        const activeH = overrideCaptureSize?.height ?? height;
        const st = playStudioController.getState();

        if (st.locationId !== prevLocation) {
          const seamlessV8 = isStudio404V8Location(prevLocation) && isStudio404V8Location(st.locationId);
          prevLocation = st.locationId;
          if (!seamlessV8) orbitDriver.snapNextFrame();
          if (worldRig.movableSet) {
            playStudioController.setMovableModules(dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)), null);
          }
        }

        const ens = ensembleStore.getState();
        const ensActive = ens.status === "playing" || ens.status === "buffering" || ens.status === "paused";
        const activePiece = moppetStore.getState().piece;
        const beat = ensActive && ens.time > 0.005 ? Math.max(0, (ens.time - LEAD_IN) / beatSeconds(activePiece)) : st.simTimeSec * ((activePiece.bpm || 108) / 60);
        const v8Active = isStudio404V8Location(st.locationId);
        const dualScale = resolveDualScaleBaseHeight(st.castScaleMode, st.cameraRigMode);
        const actorTotal = st.actors.length + 1;
        const baseHeight = v8Active ? dualScale.baseHeightM : actorTotal <= 1 ? 1.88 : actorTotal === 2 ? 1.8 : actorTotal === 3 ? 1.78 : 1.72;
        const leaderWorldHeight = baseHeight * 0.65;

        orbitDriver.update({
          st, dt, aspect: activeW / activeH, leaderWorldHeight, cadShellActive: false, cadCameraPreset: "proscenium",
          draggingModule: inputHandle.isDraggingModule(), pressed: inputHandle.pressed, worldRig,
        });
        camera.getWorldDirection(camForward);
        camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
        playStudioController.updateAudioListener({
          posX: camera.position.x, posY: camera.position.y, posZ: camera.position.z,
          forwardX: camForward.x, forwardY: camForward.y, forwardZ: camForward.z, upX: camUp.x, upY: camUp.y, upZ: camUp.z,
        });

        const curStrideHalf = Math.floor(st.leader.stridePhase / Math.PI);
        if (st.leader.speed > 0.35 && curStrideHalf !== prevLeaderStrideHalf) playStudioController.notifyFootstep(st.leader.x, st.leader.y, st.leader.z);
        prevLeaderStrideHalf = curStrideHalf;

        const foldFlat = getFoldFlat();
        const effectivePost = worldSync.sync({ st, dt, beat, use1x: dualScale.use1x, ensActive, activeW, activeH, foldFlat });
        syncStagePerformers({ st, camera, beat, ensActive, baseHeight, foldFlat, cadShellActive: false, actorsMgr, abcShowcase });

        if (renderNow) {
          renderer.info.reset();
          if (effectivePost) worldSync.ensureTiltShift(activeW, activeH).render(st.simTimeSec);
          else renderer.render(scene, camera);
          diagnosticsBridge.publishDiagnostics();
          perfRenderedFrames++;
          perfWindowSec += frameElapsedSec;
          if (perfWindowSec >= 0.5) {
            currentFps = Number((perfRenderedFrames / perfWindowSec).toFixed(1));
            perfRenderedFrames = 0;
            perfWindowSec = 0;
          }
          if (typeof window !== "undefined") {
            const stats = diagnosticsBridge.readRendererStats();
            (window as unknown as Record<string, unknown>).__moppetPlayPerf = {
              fps: currentFps, drawCalls: stats.calls, triangles: stats.triangles, textures: stats.textures,
            };
          }
        }
        if (!markedReady && typeof window !== "undefined") {
          markedReady = true;
          (window as unknown as { __PLAY_STUDIO_READY__?: boolean }).__PLAY_STUDIO_READY__ = true;
        }
      };

      const diagnosticsBridge = attachStageDiagnosticsBridge({
        renderer, scene, camera, worldRig, orbitDriver, worldSync, backendSummary,
        getViewport: () => ({ width, height }),
        setOverrideSize: (s) => { overrideCaptureSize = s; },
        stepAndRenderFrame: (sec, r) => stepAndRenderImpl(sec, r, 1 / 30),
        syncMapFoldState,
        getFoldFlat,
        setPausedScreenshot: (p) => { pausedForScreenshot = p; },
        setPausedCapture: (p) => { pausedForCapture = p; },
        resetSimAccum: () => { simAccumSec = 0; },
      });

      renderer.setAnimationLoop((now: number) => {
        timer.update(now);
        const rawDt = Math.min(0.1, Math.max(0, timer.getDelta()));
        renderAccumSec += rawDt;
        simAccumSec += rawDt;
        if (renderAccumSec < 1 / 30 - 0.0055) return;
        const frameElapsedSec = renderAccumSec;
        renderAccumSec = 0;
        if (debugFixedClock || pausedForScreenshot || pausedForCapture) {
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
        inputHandle.detach();
        diagnosticsBridge.detach();
        if (stageCanvasRegistry.current === renderer.domElement) stageCanvasRegistry.current = null;
        playStudioController.configurePorts({ movableSetPort: null });
        orbitDriver.dispose();
        worldSync.dispose();
        stagePlacementRig.dispose();
        abcShowcase.dispose();
        actorsMgr.dispose();
        worldRig.dispose();
        disposeObject3DHierarchy(scene);
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => { cancelled = true; cleanup?.(); };
  }, []);

  return <div ref={hostRef} data-testid="play-stage-canvas-host" className="h-full w-full" />;
}
