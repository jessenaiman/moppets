/**
 * Stage Canvas QA Diagnostics, Storyboard Capture & Three.js Visual-Validation Bridge (`SRP`).
 */
import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { stageRenderFrameRegistry } from "../stage/recordClip.ts";
import { storyboardRuntimeBridge } from "../stage/storyboardPackExporter.ts";
import {
  captureGpuDiagnosticsSnapshot,
  summarizeRgbaPixels,
  type RendererBackendSummary,
  type ThreeGameRendererStats,
} from "../stage/webgpu/gpuTelemetry.ts";
import { playStudioController } from "./playStudioController.ts";
import type { StageCanvasOrbitDriver, ValidationCameraOverride } from "./stageCanvasOrbitDriver.ts";
import type { CadCameraPreset, StudioWorldRigWithCinema } from "./stageCanvasTypes.ts";
import type { StageWorldVisualSync } from "./stageCanvasWorldSync.ts";

export interface StageDiagnosticsBridgeHandle {
  publishDiagnostics(): void;
  readRendererStats(): ThreeGameRendererStats;
  setCadPreset(preset: CadCameraPreset): void;
  detach(): void;
}

export function attachStageDiagnosticsBridge(params: {
  readonly renderer: WebGPURenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly worldRig: StudioWorldRigWithCinema;
  readonly orbitDriver: StageCanvasOrbitDriver;
  readonly worldSync: StageWorldVisualSync;
  readonly backendSummary: RendererBackendSummary;
  readonly getViewport: () => { width: number; height: number };
  readonly setOverrideSize: (size: { width: number; height: number } | null) => void;
  readonly stepAndRenderFrame: (stepSec: number, renderNow: boolean) => void;
  readonly syncMapFoldState: (folded: boolean, immediate?: boolean) => void;
  readonly getFoldFlat: () => boolean;
  readonly setPausedScreenshot: (paused: boolean) => void;
  readonly setPausedCapture: (paused: boolean) => void;
  readonly resetSimAccum: () => void;
}): StageDiagnosticsBridgeHandle {
  const {
    renderer, scene, camera, worldRig, orbitDriver, worldSync, backendSummary,
    getViewport, setOverrideSize, stepAndRenderFrame, syncMapFoldState, getFoldFlat,
    setPausedScreenshot, setPausedCapture, resetSimAccum,
  } = params;
  let qaCaptureRT: THREE.RenderTarget | null = null;
  let cadCameraPreset: CadCameraPreset = "proscenium";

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

  const publishDiagnostics = (): void => {
    if (typeof window === "undefined") return;
    const st = playStudioController.getState();
    const base = captureGpuDiagnosticsSnapshot(renderer, backendSummary, worldSync.getTiltShift()?.getDebugTap() ?? "final");
    window.__THREE_GAME_DIAGNOSTICS__ = {
      ...base,
      renderer: readRendererStats(),
      state: {
        phase: st.phase,
        locationId: st.locationId,
        songId: st.activeSongId,
        cameraRigMode: st.cameraRigMode,
        lightingPreset: st.cinemaLightingPreset,
        simTimeSec: Number(st.simTimeSec.toFixed(3)),
        rehearsingSong: st.rehearsingSong,
        foldFlat: getFoldFlat(),
        actorCount: st.actors.length + 1,
        leader: {
          castId: st.leader.castId,
          position: { x: Number(st.leader.x.toFixed(3)), y: Number(st.leader.y.toFixed(3)), z: Number(st.leader.z.toFixed(3)) },
        },
      },
    };
  };

  const applyNamedTestState = async (name: string): Promise<{ state: string }> => {
    const allowed = new Set(["active-play", "tabletop-overview", "moppet-eye", "night-stage", "popup-folded", "capture-hud-free"]);
    if (!allowed.has(name)) throw new Error(`Unknown test state "${name}"`);
    playStudioController.reset("s404-habitat-map", "intro");
    storyboardRuntimeBridge.setHideHud?.(name === "capture-hud-free");
    orbitDriver.snapNextFrame();
    if (name === "active-play" || name === "capture-hud-free") {
      syncMapFoldState(false, true);
      playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "golden-hour" });
      playStudioController.dispatch({ type: "setCameraRigMode", mode: "director-follow" });
      playStudioController.dispatch({ type: "startStagePerformance" });
      orbitDriver.snapNextFrame(); window.__step?.(0.65);
    } else if (name === "tabletop-overview") {
      syncMapFoldState(false, true);
      playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
      playStudioController.dispatch({ type: "setCameraRigMode", mode: "tabletop-overview" });
      orbitDriver.snapNextFrame(); window.__step?.(0.25);
    } else if (name === "moppet-eye") {
      syncMapFoldState(false, true);
      playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
      playStudioController.dispatch({ type: "setCameraRigMode", mode: "moppet-eye" });
      orbitDriver.snapNextFrame(); window.__step?.(0.25);
    } else if (name === "night-stage") {
      syncMapFoldState(false, true);
      playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "night-stage" });
      playStudioController.dispatch({ type: "setCameraRigMode", mode: "cinema-dolly" });
      playStudioController.dispatch({ type: "startStagePerformance" });
      orbitDriver.snapNextFrame(); window.__step?.(0.8);
    } else if (name === "popup-folded") {
      playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: "daylight" });
      playStudioController.dispatch({ type: "setCameraRigMode", mode: "tabletop-overview" });
      orbitDriver.snapNextFrame(); stepAndRenderFrame(0.05, false); syncMapFoldState(true, false); stepAndRenderFrame(0.05, true);
    }
    await new Promise((resolve) => setTimeout(resolve, name === "popup-folded" ? 680 : 180));
    orbitDriver.snapNextFrame();
    stepAndRenderFrame(0, true);
    return { state: name };
  };

  if (typeof window !== "undefined") {
    stageRenderFrameRegistry.current = () => stepAndRenderFrame(0, true);
    window.__step = (seconds = 1) => {
      const clampedSec = Math.max(0, Math.min(30, Number(seconds) || 0));
      const steps = Math.max(1, Math.round(clampedSec * 60));
      for (let i = 0; i < steps; i++) stepAndRenderFrame(1 / 60, i === steps - 1);
      return Number(playStudioController.getState().simTimeSec.toFixed(4));
    };
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: () => { setPausedScreenshot(false); playStudioController.reset("s404-habitat-map", "intro"); syncMapFoldState(false, true); orbitDriver.snapNextFrame(); window.__step?.(0.15); return { seed: 42 }; },
      setState: applyNamedTestState,
      setPausedForScreenshot: (p) => { setPausedScreenshot(Boolean(p)); if (p) { resetSimAccum(); stepAndRenderFrame(0, true); } return { paused: Boolean(p) }; },
      setReducedMotion: () => ({ ok: true }),
      hideDebugUi: (hidden) => storyboardRuntimeBridge.setHideHud?.(Boolean(hidden)),
    };
    storyboardRuntimeBridge.setPausedForCapture = (p) => { setPausedCapture(Boolean(p)); if (p) { resetSimAccum(); stepAndRenderFrame(0, true); } };
    storyboardRuntimeBridge.stepFixed = (seconds) => { orbitDriver.snapNextFrame(); return window.__step ? window.__step(seconds) : 0; };
    storyboardRuntimeBridge.captureFrame = async (targetW, targetH) => {
      const prevDpr = renderer.getPixelRatio();
      const { width, height } = getViewport();
      setOverrideSize({ width: targetW, height: targetH });
      renderer.setPixelRatio(1); renderer.setSize(targetW, targetH, false);
      worldSync.getTiltShift()?.resize(targetW, targetH, 1);
      orbitDriver.snapNextFrame(); stepAndRenderFrame(0, true);
      const dataUrl = renderer.domElement.toDataURL("image/png");
      const commaIdx = dataUrl.indexOf(",");
      const b64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
      const pose = {
        dataUrl, byteLength: Math.floor((b64Len * 3) / 4),
        cameraPosition: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        lookAt: orbitDriver.getLookTarget(), fovDeg: camera.fov, foldFlat: getFoldFlat(),
      };
      setOverrideSize(null); renderer.setPixelRatio(prevDpr); renderer.setSize(width, height, false);
      worldSync.getTiltShift()?.resize(width, height, prevDpr);
      orbitDriver.snapNextFrame(); stepAndRenderFrame(0, true);
      return pose;
    };
    (window as unknown as Record<string, unknown>).__SET_PIPELINE_TAP__ = (tap: "albedo" | "pre-tonemap" | "final") => {
      const { width, height } = getViewport();
      worldSync.ensureTiltShift(width, height).setDebugTap(tap);
    };
    (window as unknown as Record<string, unknown>).__VISUAL_VALIDATION__ = {
      setSingleSidedClay: (enabled: boolean) => {
        worldRig.cinemaLighting?.setForceSingleSidedClay?.(enabled);
        playStudioController.dispatch({ type: "setCinemaDebugMode", mode: enabled ? "clay-shadows" : "normal" });
        stepAndRenderFrame(0, true);
      },
      setPostEnabled: (enabled: boolean) => { worldSync.setValidationPostOverride(!enabled); stepAndRenderFrame(0, true); },
      setPipelineTap: (tap: "albedo" | "pre-tonemap" | "final") => {
        const { width, height } = getViewport();
        worldSync.setValidationPostOverride(false);
        worldSync.ensureTiltShift(width, height).setDebugTap(tap);
        stepAndRenderFrame(0, true);
      },
      setCameraPose: (pose: ValidationCameraOverride | null) => { orbitDriver.setValidationOverride(pose); stepAndRenderFrame(0, true); },
      nudgeCameraPx: (dxPx: number, dyPx: number) => { const d = orbitDriver.nudgeCameraSubPixel(dxPx, dyPx); stepAndRenderFrame(0, true); return d; },
      resetOverrides: () => {
        worldRig.cinemaLighting?.setForceSingleSidedClay?.(false);
        playStudioController.dispatch({ type: "setCinemaDebugMode", mode: "normal" });
        worldSync.setValidationPostOverride(null);
        worldSync.getTiltShift()?.setDebugTap("final");
        orbitDriver.setValidationOverride(null);
        stepAndRenderFrame(0, true);
      },
      getCameraState: () => ({ pos: camera.position.toArray(), target: orbitDriver.controls.target.toArray(), fov: camera.fov }),
    };
    window.__CAPTURE_PLAY_FRAME_STATS__ = async (sampleW = 160, sampleH = 90) => {
      if (!qaCaptureRT || qaCaptureRT.width !== sampleW || qaCaptureRT.height !== sampleH) {
        qaCaptureRT?.dispose();
        qaCaptureRT = new THREE.RenderTarget(sampleW, sampleH, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: true });
      }
      const prevRT = renderer.getRenderTarget();
      renderer.setRenderTarget(qaCaptureRT); renderer.render(scene, camera); renderer.setRenderTarget(prevRT);
      const raw = await renderer.readRenderTargetPixelsAsync(qaCaptureRT, 0, 0, sampleW, sampleH);
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      return summarizeRgbaPixels(bytes, sampleW, sampleH);
    };
    window.__PLAY_MOTION_TELEMETRY__ = () => {
      const cur = playStudioController.getState();
      return { simTimeSec: Number(cur.simTimeSec.toFixed(3)), phase: cur.phase, locationId: cur.locationId, rigMode: cur.rigMode, leader: cur.leader, actors: cur.actors };
    };
    const w = window as unknown as Record<string, unknown>;
    w.__CINEMA_LIGHTING_TELEMETRY__ = () => worldRig.cinemaLighting?.getTelemetry() ?? playStudioController.getState().cinemaTelemetry;
    w.__STUDIO_MATERIALS_TELEMETRY__ = () => worldRig.materialsAtmosphere?.getTelemetry() ?? playStudioController.getState().materialsTelemetry;
    w.__CINEMA_POST_TELEMETRY__ = () => worldRig.cinemaPost?.getTelemetry() ?? playStudioController.getState().cinemaPostTelemetry;
    w.__STUDIO404_DU_MAQUETTE_TELEMETRY__ = () => worldRig.duMaquette?.getTelemetry() ?? playStudioController.getState().duMaquetteTelemetry;
    w.__FILM_MASK_TELEMETRY__ = () => worldRig.filmMask?.getTelemetry() ?? playStudioController.getState().filmMaskTelemetry;
    w.__STUDIO404_FULL_MAP_TELEMETRY__ = () => worldRig.fullMap?.getTelemetry() ?? playStudioController.getState().fullMapTelemetry;
    w.__studio404Cad = {
      getTelemetry: () => worldRig.cadShell?.getTelemetry() ?? null,
      triggerBow: (d?: number) => worldRig.cadShell?.triggerBow(d),
      setBowProgress: (p: number | null) => worldRig.cadShell?.setBowProgress(p),
      setCameraView: (preset: CadCameraPreset) => { cadCameraPreset = preset; },
    };
    publishDiagnostics();
  }

  return {
    publishDiagnostics,
    readRendererStats,
    setCadPreset: (preset) => { cadCameraPreset = preset; },
    detach: () => {
      if (stageRenderFrameRegistry.current) stageRenderFrameRegistry.current = null;
      storyboardRuntimeBridge.captureFrame = undefined;
      storyboardRuntimeBridge.stepFixed = undefined;
      storyboardRuntimeBridge.setPausedForCapture = undefined;
      if (typeof window !== "undefined") {
        const w = window as unknown as Record<string, unknown>;
        for (const k of [
          "__THREE_GAME_DIAGNOSTICS__", "__THREE_GAME_TEST_HOOKS__", "__step", "__CAPTURE_PLAY_FRAME_STATS__",
          "__PLAY_MOTION_TELEMETRY__", "__CINEMA_LIGHTING_TELEMETRY__", "__STUDIO_MATERIALS_TELEMETRY__",
          "__CINEMA_POST_TELEMETRY__", "__STUDIO404_DU_MAQUETTE_TELEMETRY__", "__FILM_MASK_TELEMETRY__",
          "__STUDIO404_FULL_MAP_TELEMETRY__", "__studio404Cad", "__moppetPlayPerf", "__SET_PIPELINE_TAP__", "__VISUAL_VALIDATION__",
        ]) w[k] = undefined;
        w.__PLAY_STUDIO_READY__ = false;
      }
      qaCaptureRT?.dispose();
    },
  };
}
