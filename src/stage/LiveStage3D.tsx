import { moppetStore } from "../choir/store";
import { guestAtPress } from "./worlds/makersBridgeWorld3D";
import { canopyPerformance, tallyPerformanceCel, tallyPerformanceSheets } from "./canopyPerformance";
import { createPackingBoxDrums } from "./worlds/packingBoxDrums";
import { createPostBenchInstruments } from "./postBenchInstruments";
import { bandEnabled, bandFor } from "../choir/band";
import { voiceLevel } from "../choir/voiceLevels";
/**
 * Live Three.js 2.5D / 3D Stage (`MoppetPanel` / `LiveConsole` / `ScreeningRoom`):
 *  - Persistent native `WebGPURenderer` (`three/webgpu` + TSL `RenderPipeline`, zero WebGL2 fallback)
 *    with cube-target `RoomEnvironment` PMREM PBR IBL (`r187`), `PCFShadowMap`, `reversedDepthBuffer`,
 *    and `ACESFilmicToneMapping` (zero React-Three-Fiber reconciliation overhead, never remounts on playback).
 *  - Unified 60fps Canvas 2D overlay (`stageOverlayPainter.ts`) for 3D-anchored rising colored notes,
 *    connected multi-singer rainbow speech bubbles, and 100% WYSIWYG 1080p YouTube video export.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { PMREMGenerator, WebGPURenderer } from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  captureGpuDiagnosticsSnapshot,
  disposeObject3DHierarchy,
  type RendererBackendSummary,
} from "./webgpu/gpuTelemetry.ts";
import { Expression } from "@chimera/ui/render/expression.ts";
import { useStageWorld } from "./stageWorldStore.ts";
import { canonicalCastId, getCastCharacter } from "../choir/castManifest.ts";
import type { Actor } from "../choir/choreo.ts";
import { ensembleStore, pose as sampleEnsemblePose } from "../choir/ensemble.ts";
import type { Piece } from "../choir/music.ts";
import {
  performerAtlasUrls,
  resolvePerformerCel,
  resolvePerformerIdentity,
} from "../choir/performer.ts";
import type { Pose } from "../choir/pose.ts";
import {
  getSongCastSpec,
  resolveActiveDirectedTake,
  resolveMultiplaneGagActive,
  resolveRiserCastIds,
} from "../choir/songCasting.ts";
import {
  getActiveBusGag,
  getActiveBusGesture,
  getActiveBusTake,
  stageActionBusStore,
} from "../choir/stageActionBus.ts";
import { beatSeconds, LEAD_IN, pieceSeconds } from "../choir/timeline.ts";
import { buildVideoProject, type VideoBubbleClip } from "../choir/videoProject.ts";
import type { MoppetVoice } from "../choir/voices.ts";
import {
  StageActorsManager,
  preloadMoppetGlb,
  type PerformerUpdateInput,
  type RigPreference,
} from "./actors3D.ts";
import { CaravanSetpiece3D } from "./caravanSetpiece3D.ts";
import {
  evaluatePlannedCamera,
  planCompleteSongCamera,
  type CompleteSongCameraPlan,
} from "./cinemaDirector.ts";
import { resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { recordingStageClip, stageCanvasRegistry, stageRenderFrameRegistry } from "./recordClip.ts";
import { simulateStageAutopilot } from "./stageAutopilot.ts";
import { evaluateActorBlocking, evaluateWalkOnIntro } from "./stageBlocking.ts";
import {
  paintStageOverlay,
  stageOverlayRegistry,
  type ProjectedBubbleMember,
  type ProjectedStageBubble,
  type StageFloatingNote,
  type StageOverlaySnapshot,
} from "./stageOverlayPainter.ts";
import {
  defaultMoodForSection,
  resolveActiveSceneForPiece,
  useStageDirector,
  type StageLightingMood,
} from "./stageDirectorStore.ts";
import {
  clamp,
  defaultWorldForSong,
  evaluateRiserBandGroove,
  interpolateAutopilotFrame,
  poseToVocalArtic,
  resolveDownstageCastEntries,
  resolveDownstageFormationSlot,
  resolveEffectiveCameraMode,
  resolveRiserBandX,
} from "./stageGrooveAndFormation.ts";
import {
  getSurfaceSampleAt,
  PLAYROOM_RISER_TOP_Y,
  resolveStageCollisions,
  resolveStudioMicPosition,
  type StageSurfaceContext,
} from "./stageSurface.ts";
import { loadStageTexture } from "./stageTextures.ts";
import { useStageView, type StageCaptionMode } from "./stageViewStore.ts";
import { useLocalStageBlocking } from "./localStageBlockingStore.ts";
import { computeStageFormationMarks } from "../play/playFormationPlanner.ts";
import type { PlacedPerformanceStage } from "../play/playStudioTypes.ts";
import { TiltShiftPost } from "./papercraft/tiltShiftPost.ts";
import { isStageWorldId, type StageWorldId } from "./stageWorlds.ts";

const DevPopupStageSetEditorBar = import.meta.env.DEV
  ? React.lazy(() => import("./papercraft/PopupStageSetEditorBar.tsx"))
  : null;
import { isFarmWorldId } from "./worlds/bibleAtlasWorld3D.ts";
import {
  STUDIO_RISER_TALL_TOP_Y,
  STUDIO_RISER_TOP_Y,
  StudioWorldRig,
  type CameraMode,
  type OrbitOffset,
} from "./studioWorlds3D.ts";
import {
  naturalBlinkAmountAt,
  resolveTabbyFacialState,
  type TabbyFacialState,
} from "./visemeMapper.ts";

export interface LiveStage3DProps {
  readonly piece: Piece;
  readonly voices: readonly MoppetVoice[];
  readonly studio404: boolean;
  readonly beat: number;
  readonly timeSec: number;
  readonly performing: boolean;
  readonly actors?: readonly Actor[];
  readonly poses?: readonly Pose[];
  readonly cameraFollow: boolean;
  /** Optional canonical lesson/song ID for matching per-scene Variable Stage Storyboard cues. */
  readonly songId?: string;
}

interface StageLiveState {
  piece: Piece;
  band: ReturnType<typeof bandFor>;
  voices: readonly MoppetVoice[];
  studio404: boolean;
  beat: number;
  timeSec: number;
  performing: boolean;
  actors?: readonly Actor[];
  poses?: readonly Pose[];
  cameraFollow: boolean;
  worldId: StageWorldId;
  cameraMode: CameraMode;
  rigPreference: RigPreference;
  variableStageEnabled: boolean;
  captionMode: StageCaptionMode;
  foldFlat: boolean;
  tiltShiftEnabled: boolean;
  stageEditorOpen: boolean;
  capturedStage: PlacedPerformanceStage | null;
  songId: string;
  project: ReturnType<typeof buildVideoProject>;
  autopilot: ReturnType<typeof simulateStageAutopilot>;
  cameraPlan: CompleteSongCameraPlan;
  instrumentBeats: { click: number[]; clacker: number[]; gruff: number[] };
}

function lastOnsetIndex(beats: readonly number[], beat: number): number {
  let lo = 0, hi = beats.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (beats[mid] <= beat) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export const LiveStage3D: React.FC<LiveStage3DProps> = ({
  piece,
  voices,
  studio404,
  beat,
  timeSec,
  performing,
  actors,
  poses,
  cameraFollow,
  songId,
}) => {
  const band = useMemo(() => bandFor(piece), [piece]);
  const worldId = useStageWorld((s) => s.world);
  const cameraMode = useStageView((s) => s.cameraMode);
  const rigPreference = useStageView((s) => s.rigPreference);
  const variableStageEnabled = useStageView((s) => s.variableStageEnabled);
  const captionMode = useStageView((s) => s.captionMode);
  const foldFlat = useStageView((s) => s.foldFlat);
  const tiltShiftEnabled = useStageView((s) => s.tiltShiftEnabled);
  const stageEditorOpen = useStageView((s) => s.stageEditorOpen);
  const capturedStage = useStageView((s) => s.capturedStage);
  const selectedStageItem = useStageView((s) => s.selectedStageItem);
  const resetOrbitTick = useStageView((s) => s.resetOrbitTick);
  const localBlockingBySong = useLocalStageBlocking((s) => s.bySong);
  const blockingSaveStatus = useLocalStageBlocking((s) => s.saveStatus);
  const [hudHidden, setHudHidden] = useState(false);
  const [rendererBackendLabel, setRendererBackendLabel] = useState<string>("Initializing…");
  const [rendererError, setRendererError] = useState<string | null>(null);

  const resolvedSongId = useMemo(
    () =>
      songId ||
      piece.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    [songId, piece.title],
  );

  const [manualWorldSong, setManualWorldSong] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const qWorld = new URLSearchParams(window.location.search).get("world");
    return isStageWorldId(qWorld) ? resolvedSongId : null;
  });
  const [sceneWorldOverride, setSceneWorldOverride] = useState<StageWorldId | null>(null);

  const autoSongWorld = defaultWorldForSong(resolvedSongId);
  const effectiveReactWorldId: StageWorldId =
    manualWorldSong === resolvedSongId
      ? worldId
      : variableStageEnabled && sceneWorldOverride
        ? sceneWorldOverride
        : variableStageEnabled && autoSongWorld
          ? autoSongWorld
          : worldId;

  const manualWorldSongRef = useRef<string | null>(manualWorldSong);
  const prevSongIdRef = useRef<string>(resolvedSongId);
  const prevAudioWorldRef = useRef<StageWorldId>(worldId);

  if (prevSongIdRef.current !== resolvedSongId) {
    prevSongIdRef.current = resolvedSongId;
    manualWorldSongRef.current = null;
    prevAudioWorldRef.current = worldId;
  } else if (prevAudioWorldRef.current !== worldId) {
    prevAudioWorldRef.current = worldId;
    manualWorldSongRef.current = resolvedSongId;
  }

  useEffect(() => {
    setManualWorldSong(manualWorldSongRef.current);
    setSceneWorldOverride(null);
  }, [resolvedSongId, worldId]);

  const containerRef = useRef<HTMLDivElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const orbitRef = useRef<OrbitOffset>({ azimuth: 0, polar: 0, zoom: 1 });
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const expressionsRef = useRef<Map<string, Expression>>(new Map());

  useEffect(() => {
    if (resetOrbitTick > 0) {
      orbitRef.current = { azimuth: 0, polar: 0, zoom: 1 };
    }
  }, [resetOrbitTick]);

  const project = useMemo(
    () => buildVideoProject(piece, voices, studio404),
    [piece, voices, studio404],
  );

  const cameraCast = useMemo(() => {
    const entries = resolveDownstageCastEntries(piece, voices);
    const stageIds = entries.map(
      ({ voice }) => resolvePerformerIdentity(voice, studio404, piece.title).artKey,
    );
    const voiceIds = entries.map(({ voice }) => voice.id);
    const guests = resolveRiserCastIds(piece, stageIds, studio404);
    stageIds.push(...guests);
    voiceIds.push(...guests);
    return {
      stageIds,
      voiceIds,
      stageIdsKey: stageIds.join("|"),
      voiceIdsKey: voiceIds.join("|"),
    };
  }, [piece, voices, studio404, effectiveReactWorldId]);

  const instrumentBeats = useMemo(() => {
    const drums = band.find(part => part.id === "drums")?.notes ?? [];
    const accents = drums.filter(n => [35, 36, 37, 38, 39, 40].includes(n.midi));
    const keys = band.find(part => part.id === "keys")?.notes ?? [];
    const bassNotes = band.find(part => part.id === "bass")?.notes ?? [];
    const onsets = (notes: readonly { beat: number }[]) => [...new Set(notes.map(n => n.beat))].sort((a, b) => a - b);
    return { click: onsets(accents.length ? accents : drums), clacker: onsets(keys), gruff: onsets(bassNotes) };
  }, [band]);
  const cameraPlan = useMemo(
    () =>
      planCompleteSongCamera(
        piece,
        cameraCast.stageIds,
        cameraCast.voiceIds,
      ),
    [piece, cameraCast.stageIdsKey, cameraCast.voiceIdsKey],
  );

  const totalFrames = useMemo(
    () => Math.max(90, Math.round(pieceSeconds(piece) * 30)),
    [piece],
  );

  const autopilot = useMemo(
    () => simulateStageAutopilot(piece, effectiveReactWorldId, totalFrames, 30),
    [piece, effectiveReactWorldId, totalFrames],
  );

  // Keyboard shortcuts: `F` = Fold-Flat Blueprint Map, `H` = Hide Stage HUD, `B` (dev) = Stage Blocking Editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = (e.target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "f") {
        e.preventDefault();
        useStageView.getState().toggleFoldFlat();
      } else if (k === "h") {
        e.preventDefault();
        setHudHidden((v) => !v);
      } else if (import.meta.env.DEV && k === "b") {
        e.preventDefault();
        useStageView.getState().toggleStageEditor();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Preload heavy 3D/atlas assets ONLY when non-papercraft tiers are selected
  useEffect(() => {
    if (rigPreference === "papercraft") return;
    let cancelled = false;
    const downstageEntries = resolveDownstageCastEntries(piece, voices);
    const downstageArtKeys = downstageEntries.map(
      ({ voice }) => resolvePerformerIdentity(voice, studio404, piece.title).artKey,
    );
    const riserIds = resolveRiserCastIds(piece, downstageArtKeys, studio404);
    const activeIds = new Set<string>([...downstageArtKeys, ...riserIds]);
    if (effectiveReactWorldId === "canopy") tallyPerformanceSheets.forEach(url => loadStageTexture(url));
    const secondaryUrls: string[] = [];

    for (const castId of activeIds) {
      const m = getCastCharacter(castId);
      if (m?.model3d?.url) preloadMoppetGlb(m.model3d.url);
      if (m?.model3d?.faceSheet?.url) loadStageTexture(m.model3d.faceSheet.url);
      if (m?.anicraftFaceOverlay?.url) loadStageTexture(m.anicraftFaceOverlay.url);
      if (m?.multiplane) {
        for (const n of m.multiplane.nodes) {
          if (n.publicSrc) loadStageTexture(n.publicSrc);
        }
        for (const extra of Object.values(m.multiplane.extraParts)) {
          loadStageTexture(extra.url);
        }
      }
      const primaryUrl = m?.clips?.idle?.url;
      if (primaryUrl) loadStageTexture(primaryUrl);
      if (m?.portraitUrl) loadStageTexture(m.portraitUrl);
      for (const u of performerAtlasUrls(castId)) {
        if (u !== primaryUrl && u !== m?.portraitUrl && u !== m?.anicraftFaceOverlay?.url) {
          secondaryUrls.push(u);
        }
      }
    }

    const warmSecondary = () => {
      if (cancelled) return;
      for (const u of secondaryUrls) loadStageTexture(u);
    };
    const idleTimer = window.setTimeout(warmSecondary, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(idleTimer);
    };
  }, [piece, voices, studio404, effectiveReactWorldId, rigPreference]);

  const liveRef = useRef<StageLiveState>({
    piece, band,
    voices,
    studio404,
    beat,
    timeSec,
    performing,
    actors,
    poses,
    cameraFollow,
    worldId,
    cameraMode,
    rigPreference,
    variableStageEnabled,
    captionMode,
    foldFlat,
    tiltShiftEnabled,
    stageEditorOpen,
    capturedStage,
    songId: resolvedSongId,
    project,
    autopilot,
    cameraPlan, instrumentBeats,
  });
  liveRef.current = {
    piece, band,
    voices,
    studio404,
    beat,
    timeSec,
    performing,
    actors,
    poses,
    cameraFollow,
    worldId,
    cameraMode,
    rigPreference,
    variableStageEnabled,
    captionMode,
    foldFlat,
    tiltShiftEnabled,
    stageEditorOpen,
    capturedStage,
    songId: resolvedSongId,
    project,
    autopilot,
    cameraPlan, instrumentBeats,
  };

  // Mount ONE persistent Three.js WebGPURenderer (native WebGPU when available, automatic WebGL2 fallback) + RoomEnvironment IBL + StudioWorldRig + StageActorsManager
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let teardownStage: (() => void) | null = null;

    void (async () => {
      setRendererError(null);

      const renderer = new WebGPURenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        reversedDepthBuffer: true,
        forceWebGL: true,
      });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      renderer.domElement.style.cursor = "grab";

      try {
        await renderer.init();
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Renderer init() failed";
        setRendererError(msg);
        setRendererBackendLabel("Renderer Error");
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
      setRendererBackendLabel(backendSummary.label);

      container.appendChild(renderer.domElement);
      stageCanvasRegistry.current = renderer.domElement;

      const scene = new THREE.Scene();
      scene.name = "Studio404StageScene";
      const pmrem = new PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.72;

      const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 120);
      camera.name = "Studio404MainCamera";
      camera.position.set(0, 1.65, 9.2);

      const worldRig = new StudioWorldRig(scene);
      const actorsMgr = new StageActorsManager(scene);
      const tiltShift = new TiltShiftPost(renderer, scene, camera);
      let boxDrums: ReturnType<typeof createPackingBoxDrums> | undefined;
      let postBench: ReturnType<typeof createPostBenchInstruments> | undefined;

      let width = Math.max(320, container.clientWidth || 1280);
      let height = Math.max(180, container.clientHeight || 720);
      const initialDpr = Math.min(2, window.devicePixelRatio || 1);
      renderer.setSize(width, height, false);
      tiltShift.resize(width, height, initialDpr);

      if (typeof window !== "undefined") {
        window.__THREE_GAME_DIAGNOSTICS__ = () =>
          captureGpuDiagnosticsSnapshot(renderer, backendSummary, tiltShift.getDebugTap());
        (window as unknown as { __SET_PIPELINE_TAP__?: (tap: "albedo" | "pre-tonemap" | "final") => void }).__SET_PIPELINE_TAP__ =
          (tap) => tiltShift.setDebugTap(tap);
      }

    const ro = new ResizeObserver(() => {
      width = Math.max(320, container.clientWidth || 1280);
      height = Math.max(180, container.clientHeight || 720);
      renderer.setSize(width, height, false);
      tiltShift.resize(width, height, renderer.getPixelRatio());
    });
    ro.observe(container);

    const dom = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    const lastBaseSlots = new Map<string, { baseX: number; baseZ: number; onRiser: boolean }>();
    let pointerDownPos = { x: 0, y: 0 };
    let draggingStageItem: { kind: "actor" | "mic"; id: string; grabOffsetX: number; grabOffsetZ: number } | null = null;

    const updateNdc = (e: { clientX: number; clientY: number }) => {
      const rect = dom.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const pickStageItem = (e: { clientX: number; clientY: number }): { kind: "actor" | "mic"; id: string; obj: THREE.Object3D } | null => {
      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects([actorsMgr.root, worldRig.root], true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur) {
          if (typeof cur.userData?.pickActorCastId === "string") {
            return { kind: "actor", id: cur.userData.pickActorCastId, obj: cur };
          }
          if (cur.userData?.pickPropId === "broadcastMic") {
            return { kind: "mic", id: "broadcastMic", obj: cur };
          }
          cur = cur.parent;
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };

      if (import.meta.env.DEV && useStageView.getState().stageEditorOpen) {
        const picked = pickStageItem(e);
        if (picked) {
          useStageView.getState().setSelectedStageItem(picked.id);
          raycaster.ray.intersectPlane(floorPlane, hitPoint);
          const worldPos = new THREE.Vector3();
          picked.obj.getWorldPosition(worldPos);
          draggingStageItem = {
            kind: picked.kind,
            id: picked.id,
            grabOffsetX: worldPos.x - hitPoint.x,
            grabOffsetZ: worldPos.z - hitPoint.z,
          };
          dom.style.cursor = "move";
          dom.setPointerCapture(e.pointerId);
          return;
        }
      }

      dragRef.current = { active: true, x: e.clientX, y: e.clientY };
      dom.style.cursor = "grabbing";
      dom.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (import.meta.env.DEV && draggingStageItem) {
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
          const nx = clamp(hitPoint.x + draggingStageItem.grabOffsetX, -4.6, 4.6);
          const nz = clamp(hitPoint.z + draggingStageItem.grabOffsetZ, -2.5, 2.1);
          const songTitle = liveRef.current.piece.title;
          if (draggingStageItem.kind === "mic") {
            const prevMic =
              useLocalStageBlocking.getState().bySong[songTitle]?.broadcastMic ??
              getSongCastSpec(songTitle)?.broadcastMic ?? { x: -1.95, z: 0.48, scale: 1 };
            useLocalStageBlocking.getState().setBroadcastMic(songTitle, { x: nx, z: nz, scale: prevMic.scale });
          } else {
            const fb = lastBaseSlots.get(draggingStageItem.id) ?? { baseX: nx, baseZ: nz, onRiser: nz < -0.75 };
            useLocalStageBlocking.getState().setPerformerMark(
              songTitle,
              draggingStageItem.id,
              { baseX: nx, baseZ: nz, onRiser: nz < -0.75 },
              fb,
            );
          }
        }
        return;
      }
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
      orbitRef.current.azimuth = clamp(orbitRef.current.azimuth - dx * 0.0055, -1.15, 1.15);
      orbitRef.current.polar = clamp(orbitRef.current.polar + dy * 0.004, -0.22, 0.58);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (draggingStageItem) {
        draggingStageItem = null;
        dom.style.cursor = "grab";
        try {
          dom.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        return;
      }
      const clickDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (clickDist < 6) {
        const picked = pickStageItem(e);
        if (picked?.kind === "actor") {
          actorsMgr.triggerActorImpulse(picked.id);
        }
      }
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      dom.style.cursor = "grab";
      try {
        dom.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (import.meta.env.DEV && useStageView.getState().stageEditorOpen) {
        const sel = useStageView.getState().selectedStageItem;
        if (sel && sel !== "broadcastMic") {
          const songTitle = liveRef.current.piece.title;
          const curRot =
            useLocalStageBlocking.getState().bySong[songTitle]?.performerMarks[sel]?.rotY ?? 0;
          const fb = lastBaseSlots.get(sel) ?? { baseX: 0, baseZ: 0.3, onRiser: false };
          useLocalStageBlocking.getState().setPerformerMark(
            songTitle,
            sel,
            { rotY: clamp(curRot + Math.sign(e.deltaY) * 0.08, -0.48, 0.48) },
            fb,
          );
          return;
        }
      }
      orbitRef.current.zoom = clamp(orbitRef.current.zoom * (1 + Math.sign(e.deltaY) * 0.07), 0.58, 1.55);
    };
    const onDblClick = () => {
      orbitRef.current = { azimuth: 0, polar: 0, zoom: 1 };
    };

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("dblclick", onDblClick);

    const timer = new THREE.Timer();
    if (typeof document !== "undefined") {
      timer.connect(document);
    }
    let loopRunning = false;
    let markedStageReady = false;
    let lastSceneWorldOv: StageWorldId | null = null;
    let lastPieceRef: Piece | null = null;
    let lastScoreTimeSec = -1;
    let lastValidEnsTimeSec = 0;
    let lastRecordingActive = false;
    let lastGsapPreviewSeq = 0;
    let noteTick = 0;
    const floatingNotes: StageFloatingNote[] = [];
    const bubbleMotion = new Map<string, { cx: number; topY: number }>();
    const projHeadVec = new THREE.Vector3();
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hashNote = (seed: number) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    const renderOneFrame = (now: number) => {
      timer.update(now);
      const dt = Math.min(0.05, Math.max(0.001, timer.getDelta()));
      const busNow = typeof performance !== "undefined" ? performance.now() : now;

      // Boost WebGL backing store to native 1920px width during 1080p YouTube recording without shifting layout
      const recOn = recordingStageClip.on;
      if (recOn !== lastRecordingActive) {
        lastRecordingActive = recOn;
        const baseDpr = Math.min(2, window.devicePixelRatio || 1);
        const recDpr = recOn ? Math.min(3, Math.max(baseDpr, 1920 / Math.max(320, width))) : baseDpr;
        renderer.setPixelRatio(recDpr);
        renderer.setSize(width, height, false);
        tiltShift.resize(width, height, recDpr);
      }

      const s = liveRef.current;
      const pieceChanged = s.piece !== lastPieceRef;
      if (pieceChanged) {
        lastPieceRef = s.piece;
        lastScoreTimeSec = -1;
        lastValidEnsTimeSec = 0;
        floatingNotes.length = 0;
        bubbleMotion.clear();
      }

      const wallSec = now / 1000;
      const ens = ensembleStore.getState();
      const ensActive =
        ens.status === "playing" || ens.status === "buffering" || ens.status === "paused";

      let liveTimeSec: number;
      let livePerforming: boolean;
      if (ensActive) {
        if (ens.time > 0.005) {
          lastValidEnsTimeSec = ens.time;
          liveTimeSec = ens.time;
        } else if (ens.status === "buffering" && lastValidEnsTimeSec > 0.005) {
          liveTimeSec = lastValidEnsTimeSec;
        } else {
          liveTimeSec = s.timeSec;
        }
        livePerforming = liveTimeSec > 0.005 || s.performing;
      } else {
        liveTimeSec = s.timeSec;
        livePerforming = s.performing;
      }

      const scoreTimeSec = Math.max(0, liveTimeSec);
      const scoreBeat =
        livePerforming && scoreTimeSec > 0.005
          ? Math.max(0, (scoreTimeSec - LEAD_IN) / beatSeconds(s.piece))
          : ensActive
            ? 0
            : Math.max(0, s.beat);
      const animTimeSec = livePerforming ? scoreTimeSec : wallSec;
      const animBeat = livePerforming ? scoreBeat : wallSec * ((s.piece.bpm || 108) / 60);
      const snapCamera =
        pieceChanged ||
        (lastScoreTimeSec >= 0 && Math.abs(scoreTimeSec - lastScoreTimeSec) > 1.2);
      lastScoreTimeSec = scoreTimeSec;

      const apFrame = interpolateAutopilotFrame(s.autopilot, scoreTimeSec);
      const bus = stageActionBusStore.getState();

      const director = useStageDirector.getState();
      const activeScene = resolveActiveSceneForPiece(s.piece, scoreBeat);
      const slugKey = s.piece.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const sceneOv =
        director.overrides[`${s.songId}:${activeScene.sceneIndex}`] ??
        director.overrides[`${slugKey}:${activeScene.sceneIndex}`];
      const varStageOn = s.variableStageEnabled;
      const sceneWorldOv = varStageOn ? sceneOv?.worldId ?? null : null;
      if (sceneWorldOv !== lastSceneWorldOv) {
        lastSceneWorldOv = sceneWorldOv;
        setSceneWorldOverride(sceneWorldOv);
      }
      const autoSongWorld = defaultWorldForSong(s.songId);
      const effectiveWorldId: StageWorldId =
        manualWorldSongRef.current === s.songId
          ? s.worldId
          : sceneWorldOv
            ? sceneWorldOv
            : varStageOn && autoSongWorld
              ? autoSongWorld
              : s.worldId;
      const pressGuest = effectiveWorldId === "makers-bridge" && s.piece.title === "Autocomplete"
        ? guestAtPress(s.piece, scoreBeat) : undefined;
      const allEntries = resolveDownstageCastEntries(s.piece, s.voices);
      const castEntries = pressGuest ? allEntries.filter(e => e.voice.id === "cue" || e.voice.id === pressGuest) : allEntries;
      const total = castEntries.length;
      const downstageIdents = castEntries.map(({ voice }) =>
        resolvePerformerIdentity(voice, s.studio404, s.piece.title),
      );
      const downstageArtKeys = downstageIdents.map((id) => id.artKey);
      const riserIds = resolveRiserCastIds(s.piece, downstageArtKeys, s.studio404);
      const riserCount = riserIds.length;

      const effectiveMood: Exclude<StageLightingMood, "auto"> = varStageOn
        ? sceneOv?.mood && sceneOv.mood !== "auto"
          ? sceneOv.mood
          : defaultMoodForSection(activeScene.sectionName, total)
        : "warm-spotlight";
      const overrideCam = resolveEffectiveCameraMode(s.cameraMode, varStageOn, sceneOv?.cameraPreset);

      const canopy = effectiveWorldId === "canopy"
        ? canopyPerformance(activeScene.sectionName, scoreBeat - activeScene.startBeat, s.piece.tracks.find(t => t.id === "tally"), scoreBeat)
        : undefined;
      const stageIds: string[] = [];
      const voiceIds: string[] = [];
      const actorXNorms: number[] = [];
      const actorWorldXs: number[] = [];
      const actorWorldYs: number[] = [];
      const actorWorldZs: number[] = [];
      const actorWorldHeights: number[] = [];
      const actorHopYs: number[] = [];
      const actorOnRiser: boolean[] = [];
      let maxEnergy = 0;

      const riserXs =
        riserCount > 0
          ? Array.from({ length: riserCount }, (_, ri) => resolveRiserBandX(ri, riserCount, total))
          : [];
      const riserSpan = riserXs.length > 1 ? Math.max(...riserXs) - Math.min(...riserXs) : 0;
      const activeRiserTopY =
        effectiveWorldId === "playroom"
          ? PLAYROOM_RISER_TOP_Y
          : riserCount >= 4 && total >= 4
            ? STUDIO_RISER_TALL_TOP_Y
            : STUDIO_RISER_TOP_Y;
      const showRiser = total > 3 || riserCount > 0;
      const computedRiserWidth =
        riserCount > 0
          ? clamp(
              riserCount >= 4 && total >= 4 ? Math.max(7.0, riserSpan + 1.55) : Math.max(3.2, riserSpan + 1.55),
              3.2,
              7.6,
            )
          : clamp(2.8 + total * 0.72, 3.4, 6.8);

      const caravanSlots =
        effectiveWorldId === "caravan"
          ? CaravanSetpiece3D.getRiderSlots(total, riserCount)
          : null;

      const performerInputs: PerformerUpdateInput[] = [];
      const songCastSpec = getSongCastSpec(s.piece.title);
      const localBlockState = import.meta.env.DEV ? useLocalStageBlocking.getState() : null;
      const localStaging = localBlockState ? localBlockState.bySong[s.piece.title] : undefined;
      const cutoutRevs = localBlockState?.cutoutReloadRevByCast;
      const activeCapturedStage =
        s.capturedStage && s.capturedStage.locationId === effectiveWorldId ? s.capturedStage : null;
      const capturedFallbackMarks = activeCapturedStage
        ? computeStageFormationMarks({
            locationId: effectiveWorldId,
            actorIds: downstageArtKeys,
            centerX: activeCapturedStage.centerX,
            centerZ: activeCapturedStage.centerZ,
            facingYaw: activeCapturedStage.facingYaw,
            radius: activeCapturedStage.radius,
            formationKind: activeCapturedStage.formationKind,
          })
        : null;
      const capturedMarksRecord: Record<string, { baseX: number; baseZ: number; onRiser: boolean; rotY?: number }> = {};
      if (activeCapturedStage) {
        for (const m of capturedFallbackMarks ?? []) {
          capturedMarksRecord[m.castId] = { baseX: m.x, baseZ: m.z, onRiser: false, rotY: m.facingYaw };
        }
        for (const m of activeCapturedStage.actorMarks) {
          capturedMarksRecord[m.castId] = { baseX: m.x, baseZ: m.z, onRiser: false, rotY: m.facingYaw };
        }
      }
      const marks: Readonly<Record<string, {
        baseX: number;
        baseZ: number;
        onRiser: boolean;
        rotY?: number;
        foldLayer?: number;
        topY?: number;
        sideTickerRig?: boolean;
        instrument?: "kit" | "piano" | "boxes";
        heightScale?: number;
      }>> | undefined = activeCapturedStage
        ? { ...capturedMarksRecord, ...(localStaging?.performerMarks ?? {}) }
        : localStaging
          ? { ...(songCastSpec?.performerMarks ?? {}), ...localStaging.performerMarks }
          : songCastSpec?.performerMarks;
      const selectedVoiceId = moppetStore.getState().voices[moppetStore.getState().selected]?.id;
      const walkOnIntro = Boolean(songCastSpec?.walkOnIntro);
      const slotXsByCastId: Record<string, number> = {};
      if (walkOnIntro) {
        for (let i = 0; i < total; i++) {
          const artKey = downstageIdents[i].artKey;
          const slot = marks?.[artKey] ?? resolveDownstageFormationSlot(i, total, riserCount);
          slotXsByCastId[canonicalCastId(artKey)] = slot.baseX;
        }
      }
      if (
        downstageArtKeys.some(
          (id, di) =>
            marks?.[id]?.instrument === "boxes" &&
            !s.piece.tracks.some((t) => t.id === castEntries[di]?.voice.id && t.events.length > 0),
        )
      ) {
        boxDrums ??= createPackingBoxDrums(scene);
      } else if (boxDrums) { boxDrums.dispose(); boxDrums = undefined; }
      const bandPlaying = livePerforming && scoreTimeSec >= LEAD_IN && bandEnabled() && !ens.soloMix;
      if (marks && downstageArtKeys.some(id => marks[id]?.instrument)) {
        postBench ??= createPostBenchInstruments(scene);
        postBench.piano.visible = downstageArtKeys.some(id => marks[id]?.instrument === "piano");
        postBench.kit.visible = downstageArtKeys.some(id => marks[id]?.instrument === "kit");
        postBench.play(bandPlaying ? scoreBeat : -1, s.band, marks.thrum?.instrument === "piano");
      } else if (postBench) { postBench.dispose(); postBench = undefined; }

      for (let i = 0; i < total; i++) {
        const { voice, idx } = castEntries[i];
        const ident = downstageIdents[i];
        const manifest = getCastCharacter(ident.artKey);
        const pose = ensActive ? sampleEnsemblePose(voice.id) : s.poses?.[idx];
        const artic = poseToVocalArtic(pose);

        const singing = Boolean(pose?.singing);
        const level = pose ? clamp(pose.level, 0, 1) : 0;
        const mouthOpen = Boolean(pose && pose.singing && pose.open > 0.06);
        if (level > maxEnergy) maxEnergy = level;

        const largeEnsembleSlot =
          total > 6
            ? (() => {
                const cols = Math.min(7, Math.ceil(total / 3));
                const row = Math.floor(i / cols);
                const col = i % cols;
                const rowCount = Math.min(cols, total - row * cols);
                const span = Math.min(6.4, Math.max(1, rowCount - 1) * 1.12);
                const bx = rowCount <= 1 ? 0 : -span * 0.5 + (col / (rowCount - 1)) * span + (row % 2 === 1 ? 0.18 : -0.18);
                const bz = row === 0 ? 0.88 : row === 1 ? -0.12 : -1.24;
                return { baseX: clamp(bx, -3.6, 3.6), baseZ: bz, onRiser: row >= 2 };
              })()
            : resolveDownstageFormationSlot(i, total, riserCount);
        const slot = pressGuest
          ? { baseX: voice.id === "cue" ? 1.12 : -1.18, baseZ: 0.26, onRiser: false }
          : caravanSlots?.downstage[i] ??
          (effectiveWorldId === "storybook" && total === 1
            ? { baseX: -0.55, baseZ: 0.48, onRiser: false }
            : largeEnsembleSlot);
        const mark = marks?.[ident.artKey];
        const { baseX, baseZ, onRiser } = mark ?? slot;
        lastBaseSlots.set(ident.artKey, { baseX, baseZ, onRiser });

        const editingStage = import.meta.env.DEV && s.stageEditorOpen;
        const isPapercraftMode = s.rigPreference === "papercraft";

        const blocking = evaluateActorBlocking(
          s.piece,
          ident.artKey,
          scoreBeat,
          scoreTimeSec,
          i,
          total,
          singing,
          voice.id,
        );

        const moveGain = editingStage || isPapercraftMode
          ? 0
          : effectiveWorldId === "caravan"
            ? total === 1
              ? 0.48
              : total <= 3
                ? 0.34
                : 0.16
            : total === 1 || total <= 3
              ? 1.15
              : 0.36;
        let wx = editingStage
          ? baseX
          : activeCapturedStage
            ? clamp(baseX + blocking.dxNorm * moveGain * 0.45, baseX - 1.2, baseX + 1.2)
            : effectiveWorldId === "caravan"
              ? clamp(baseX + blocking.dxNorm * moveGain, -2.55, 1.32)
              : total === 1 && !isPapercraftMode
                ? clamp(baseX + blocking.dxNorm * moveGain, -1.15, 1.35)
                : clamp(baseX + blocking.dxNorm * moveGain, -3.8, 3.8);
        let localHopY = editingStage ? 0 : blocking.hopNorm * (isPapercraftMode ? 0.35 : 1.4);
        let wz = editingStage ? baseZ : baseZ - (isPapercraftMode ? 0 : blocking.depthOffset * (total === 1 ? 1.1 : 0.45));
        let facing = blocking.facing;
        let squashX = blocking.squashX;
        let stretchY = blocking.stretchY;
        let leanRad = -(blocking.leanDeg * Math.PI) / 180;

        let keyStrokeSec: number | undefined;
        let strokePhase: number | undefined;
        let keyPhase = 0;
        const hasVocalTrack = s.piece.tracks.some((t) => t.id === voice.id && t.events.length > 0);
        const boxes = mark?.instrument === "boxes" && !hasVocalTrack;
        const keyboard = mark?.instrument === "piano";
        const isBassPlayer = ident.artKey === "gruff" && !singing;
        if ((keyboard || ident.artKey === "click" || ident.artKey === "clacker" || isBassPlayer) && bandPlaying) {
          // Drive each player from the corresponding backing MIDI, including authored rests.
          const beats =
            keyboard || ident.artKey === "clacker"
              ? s.instrumentBeats.clacker
              : isBassPlayer
                ? s.instrumentBeats.gruff
                : s.instrumentBeats.click;
          const hitIndex = lastOnsetIndex(beats, scoreBeat);
          const hit = beats[hitIndex];
          if (keyboard && hit !== undefined) {
            const release = Math.min(0.75, (beats[hitIndex + 1] ?? Infinity) - hit);
            const t = Math.min(1, (scoreBeat - hit) / release);
            keyPhase = (hitIndex % 2 + t * (2 - t)) / 2;
          }
          if (hit !== undefined && scoreBeat - hit < 0.5) {
            const stroke = (1 - 2 * (scoreBeat - hit)) ** 2;
            if (ident.artKey === "clacker") keyStrokeSec = (scoreBeat - hit) * beatSeconds(s.piece);
            if (mark?.instrument) {
              // Alternate hands on successive MIDI accents.
              strokePhase = (hitIndex % 2 + (scoreBeat - hit) * 2) / 2;
            }
            leanRad += (Math.floor(hit) % 2 ? -1 : 1) * stroke * (ident.artKey === "click" ? 0.13 : 0.065);
            squashX *= 1 + stroke * 0.05;
            stretchY *= 1 - stroke * 0.05;
          }
        }

        if (total === 1 && livePerforming && apFrame && !isPapercraftMode && !editingStage && !activeCapturedStage) {
          wx =
            effectiveWorldId === "caravan"
              ? clamp(-0.65 + apFrame.actor.x * 0.45, -2.35, 1.15)
              : clamp(apFrame.actor.x, -1.15, 1.35);
          localHopY = Math.max(localHopY, apFrame.actor.y);
          wz =
            effectiveWorldId === "caravan"
              ? clamp(-0.08 + (apFrame.actor.z - 0.22) * 0.45, -0.68, 0.42)
              : effectiveWorldId === "storybook"
                ? clamp(apFrame.actor.z + 0.18, -0.65, 1.45)
                : apFrame.actor.z;
          facing = apFrame.actor.facing;
          squashX *= apFrame.actor.squashX;
          stretchY *= apFrame.actor.stretchY;
          leanRad += apFrame.actor.leanRad;
        }

        if (boxes) boxDrums?.strike(strokePhase);
        let expr = expressionsRef.current.get(voice.id);
        if (!expr) {
          expr = new Expression();
          expressionsRef.current.set(voice.id, expr);
        }
        expr.update(null, dt);
        const walkOn = walkOnIntro
          ? evaluateWalkOnIntro(s.piece, ident.artKey, voice.id, baseX, slotXsByCastId, scoreBeat, singing)
          : null;
        if (walkOn) {
          if (walkOn.hidden || walkOn.entering) {
            wx = walkOn.worldX;
          }
          localHopY = Math.max(localHopY, walkOn.hopY);
          if (walkOn.facingOverride !== null) {
            facing = walkOn.facingOverride;
          }
        }
        const rotY = (mark?.rotY ?? 0) + (editingStage ? 0 : expr.tilt * 0.45 + blocking.turnRad + (walkOn?.rotY ?? 0));
        leanRad += expr.tilt * 0.25;

        const bs = beatSeconds(s.piece);
        const busTake = getActiveBusTake(ident.artKey, busNow, bus.takes);
        const scoreTake = resolveActiveDirectedTake(s.piece, voice.id, ident.artKey, scoreBeat, scoreTimeSec, bs, LEAD_IN);
        const keyTake = !singing && keyStrokeSec !== undefined && manifest?.clips.performance
          ? { clipKey: "performance", elapsedSec: keyStrokeSec, durationSec: manifest.clips.performance.frames / manifest.clips.performance.fps }
          : undefined;
        const activeTake = busTake ?? scoreTake ?? keyTake;
        const busGag = getActiveBusGag(ident.artKey, busNow, bus.gags);
        const gagActive =
          busGag || resolveMultiplaneGagActive(s.piece, voice.id, ident.artKey, scoreBeat, scoreTimeSec, bs, LEAD_IN);
        const busGesture = getActiveBusGesture(ident.artKey, busNow, bus.gestures);
        const activeCue = (s.piece.cues ?? []).find(
          (c) => (c.who === voice.id || c.who === ident.artKey) && scoreBeat >= c.beat && scoreBeat < c.beat + 3,
        );
        const activeActionClip =
          walkOn?.actionClip ??
          activeTake?.clipKey ??
          busGesture?.gesture ??
          activeCue?.gesture ??
          blocking.preferredClip ??
          (total === 1 && livePerforming && apFrame && apFrame.actor.mode !== "rigged" ? apFrame.actor.mode : null);
        const activeElapsedSec = activeTake?.elapsedSec ?? busGesture?.elapsedSec;

        if (busTake?.clipKey === "walk" && !blocking.isWalking) {
          const wu = clamp(busTake.elapsedSec / Math.max(0.4, busTake.durationSec), 0, 1);
          const strideArc = Math.sin(wu * Math.PI);
          const stepSpan = total === 1 ? 0.68 : 0.42;
          const dir = baseX > 0.25 ? -1 : 1;
          wx = clamp(wx + dir * stepSpan * strideArc, -3.5, 3.5);
          facing = wu < 0.5 ? dir : -dir;
          localHopY += Math.abs(Math.sin(busTake.elapsedSec * 7.8)) * 0.055 * strideArc;
        }

        const holdBeat = livePerforming ? blocking.holdBeat : undefined;
        const actorBeat = holdBeat ?? animBeat;
        const actorTime = holdBeat === undefined ? animTimeSec : LEAD_IN + holdBeat * bs;
        const cel = resolvePerformerCel(
          ident.artKey,
          { singing, level, open: pose?.open ?? 0, viseme: pose?.viseme ?? 0 },
          actorBeat,
          actorTime,
          i,
          mouthOpen,
          holdBeat !== undefined,
          activeTake,
        );

        if (effectiveWorldId === "canopy" && mark && (mark.topY !== undefined || mark.instrument)) {
          wx = baseX;
          wz = baseZ;
          localHopY = 0;
        }
        const useTallyAtlas = Boolean(canopy && ident.artKey === "tally");
        const owlCel = useTallyAtlas ? tallyPerformanceCel(activeScene.sectionName,
          scoreBeat - activeScene.startBeat, beatSeconds(s.piece)) : undefined;
        const birdLook = canopy?.duetLook ?? 0;
        const headYaw = (ident.artKey === "chip" ? 0.40 * birdLook
          : ident.artKey === "thrum" && canopy ? -0.16 * (1 - birdLook) : 0) + (walkOn?.headYaw ?? 0);
        const playingKeys = keyboard && ident.artKey === "thrum" && bandPlaying && !busTake;
        const farmWorld = isFarmWorldId(effectiveWorldId);
        const baseHeight =
          farmWorld
            ? 1.56
            : total === 1
              ? 2.15
              : total <= 3
                ? 1.95
                : 1.72;
        const scaleFactor = manifest?.scaleFactor ?? 1;
        const minScale = farmWorld ? 0.14 : 0.65;
        const worldHeight =
          baseHeight * clamp(scaleFactor, minScale, 2.2) * (mark?.heightScale ?? 1);
        if (!editingStage && !activeCapturedStage && !isPapercraftMode && total >= 4 && scaleFactor >= 1.45 && effectiveWorldId !== "caravan" && !walkOn?.hidden && !walkOn?.entering) {
          wx = baseX >= 0 ? clamp(wx, 1.95, 3.55) : clamp(wx, -3.55, -1.95);
        }

        const voiceTrack = s.piece.tracks.find((t) => t.id === voice.id);
        const nearCue = Boolean(
          voiceTrack?.events.some((ev) => scoreBeat >= ev.beat - 10 && scoreBeat <= ev.beat + ev.beats + 6),
        );
        const popupActive =
          editingStage ||
          total <= 6 ||
          singing ||
          (livePerforming ? nearCue : i < 4 || voice.id === selectedVoiceId);

        let tabbyFacial: TabbyFacialState | undefined;
        if (ident.artKey === "tabby") {
          const baseFacial = resolveTabbyFacialState(animTimeSec, voice.id, s.project.bubbles, undefined, singing);
          if (artic && singing) {
            const blink = naturalBlinkAmountAt(animTimeSec, true);
            const brow = artic.f0 > 60 ? clamp(Math.log2(artic.f0 / 260) * 0.7, -0.5, 0.9) : 0;
            tabbyFacial = {
              ...baseFacial,
              speaking: true,
              mouthOpen: clamp(artic.open, 0, 1),
              mouthJaw: clamp(artic.jaw, 0, 1),
              mouthRound: clamp(artic.round, 0, 1),
              mouthWidth: clamp(artic.lipWidth, 0, 1),
              labiodental: clamp(artic.labiodental, 0, 1),
              mouthPressure: clamp(artic.mouthPressure, 0, 1),
              f0: artic.f0,
              voicing: artic.voicing,
              blinkAmount: blink,
              browLift: brow,
            };
          } else {
            tabbyFacial = baseFacial;
          }
        }

        stageIds.push(ident.artKey);
        voiceIds.push(voice.id);
        actorXNorms.push(clamp(wx / 6.4 + 0.5, 0.1, 0.9));
        actorWorldXs.push(wx);
        actorWorldYs.push(localHopY);
        actorWorldZs.push(wz);
        actorWorldHeights.push(worldHeight);
        actorHopYs.push(localHopY);
        actorOnRiser.push(onRiser);

        performerInputs.push({
          key: `${voice.id}:${ident.artKey}`,
          castId: ident.artKey,
          manifest: boxes ? undefined : manifest,
          cel: boxes ? { atlasUrl: "/cast/sets/canopy/click-boxes.webp", cols: 4, rows: 4,
            frame: strokePhase === undefined ? 3 : Math.min(15, Math.floor(strokePhase * 16)), action: "boxes", source: "fmv-manifest", anchorY: 0.98 } : owlCel ?? cel,
          accentColor: ident.color,
          worldId: effectiveWorldId,
          x: wx,
          y: localHopY,
          z: wz,
          floorY: 0,
          worldHeight,
          facing,
          rotY,
          squashX,
          stretchY,
          leanRad,
          timeSec: actorTime,
          beat: actorBeat,
          performing: livePerforming,
          singing,
          level,
          mouthOpen,
          gagActive,
          phaseIndex: i,
          actionClip: playingKeys ? "piano" : activeActionClip,
          clipProgress01: playingKeys ? keyPhase : undefined,
          perched: Boolean(canopy && mark?.topY !== undefined),
          headYaw,
          headRoll: ident.artKey === "tally" ? 0.115 * birdLook : 0,
          actionElapsedSec: activeElapsedSec,
          artic,
          tabbyFacial,
          rigPreference: useTallyAtlas ? "performance-atlas" : mark?.sideTickerRig && s.rigPreference !== "papercraft" ? "multiplane-first" : s.rigPreference,
          hidden: Boolean(!isPapercraftMode && walkOn?.hidden),
          entering: Boolean(!isPapercraftMode && walkOn?.entering),
          popupActive,
          foldFlat: s.foldFlat,
          foldLayer: mark?.foldLayer,
          cutoutRev: cutoutRevs?.[canonicalCastId(ident.artKey)],
        });
      }

      if (riserCount > 0) {
        const inScoreWindow =
          s.performing && (s.timeSec >= LEAD_IN || scoreBeat > 0.001) && scoreBeat < s.piece.beats;
        const hasMusicNow =
          s.piece.chords.length > 0
            ? s.piece.chords.some((c) => scoreBeat >= c.beat - 1e-6 && scoreBeat < c.beat + c.beats - 1e-6)
            : s.piece.tracks.some((t) =>
                t.events.some((e) => scoreBeat >= e.beat - 0.1 && scoreBeat < e.beat + e.beats + 0.1),
              );
        const bandPlayingNow = inScoreWindow && hasMusicNow;

        const farmWorld = isFarmWorldId(effectiveWorldId);
        const riserZ =
          effectiveWorldId === "caravan"
            ? -0.74
            : effectiveWorldId === "storybook"
              ? -0.72
              : farmWorld
                ? -1.95
                : total >= 4
                  ? -1.38
                  : -1.32;

        for (let ri = 0; ri < riserCount; ri++) {
          const castId = riserIds[ri];
          const manifest = getCastCharacter(castId);
          const mark = marks?.[castId];
          const cSlot = effectiveWorldId === "canopy" ? mark : caravanSlots?.riser[ri];
          const rx = cSlot ? cSlot.baseX : (riserXs[ri] ?? 0);
          const rz = cSlot ? cSlot.baseZ : riserZ;
          const scaleFactor = manifest?.scaleFactor ?? 1;
          const worldHeight = 1.65 * clamp(scaleFactor, farmWorld ? 0.14 : 0.65, 1.65);
          const watching = castId === "clank" ? canopy : undefined;
          const reaction = livePerforming ? watching?.reaction : null;
          const groove = evaluateRiserBandGroove(animBeat, ri, s.piece.meter, bandPlayingNow);

          const perfClip = manifest?.clips?.performance;
          const riserTake =
            bandPlayingNow && perfClip
              ? {
                  clipKey: "performance",
                  elapsedSec: animTimeSec + ri * 0.25,
                  durationSec: perfClip.frames / Math.max(1, perfClip.fps),
                }
              : null;
          const riserCel = resolvePerformerCel(
            castId,
            {
              singing: false,
              level: groove.level,
              open: 0,
              viseme: 0,
            },
            animBeat,
            animTimeSec,
            ri,
            false,
            !bandPlayingNow,
            riserTake,
          );

          stageIds.push(castId);
          voiceIds.push(castId);
          actorWorldHeights.push(worldHeight);
          actorHopYs.push(groove.hopY);
          actorOnRiser.push(!farmWorld);
          performerInputs.push({
            key: `riser:${castId}`,
            castId,
            manifest,
            cel: riserCel,
            accentColor: manifest?.color ?? "#e3bd7f",
            worldId: effectiveWorldId,
            x: rx,
            y: groove.hopY,
            z: rz,
            floorY: 0,
            worldHeight,
            facing: 1,
            rotY: groove.rotY,
            headYaw: watching ? (reaction === "tilt" ? -0.44 : -0.24) : 0,
            squashX: groove.squashX,
            stretchY: groove.stretchY,
            leanRad: groove.leanRad,
            timeSec: animTimeSec,
            beat: animBeat,
            performing: bandPlayingNow,
            singing: false,
            level: groove.level,
            mouthOpen: false,
            gagActive: false,
            phaseIndex: total + ri,
            actionClip: reaction ?? (bandPlayingNow && perfClip ? "performance" : null),
            actionElapsedSec: reaction && watching ? watching.reactionBeat * beatSeconds(s.piece) : undefined,
            artic: undefined,
            poseDrivenGroove: true,
            rigPreference: s.rigPreference,
            popupActive: true,
            foldFlat: s.foldFlat,
            foldLayer: mark?.foldLayer,
            cutoutRev: cutoutRevs?.[canonicalCastId(castId)],
          });
        }
      }

      worldRig.syncSetpieces({
        worldId: effectiveWorldId,
        timeSec: animTimeSec,
        dt,
        beat: animBeat,
        voiceEnergy: maxEnergy,
        songTitle: s.piece.title,
        sceneIndex: activeScene.sceneIndex,
        sectionName: activeScene.sectionName,
        lightingEnabled: true,
        lightingMood: effectiveMood,
      });

      const tentativeLeftmostX = performerInputs.reduce(
        (lo, p) => (p.hidden || p.entering ? lo : Math.min(lo, p.x)),
        0,
      );
      const micPos =
        effectiveWorldId === "theater"
          ? localStaging?.broadcastMic ??
            getSongCastSpec(s.piece.title)?.broadcastMic ??
            resolveStudioMicPosition({
              showRiser,
              riserWidth: computedRiserWidth,
              downstageCount: total,
              leftmostActorX: tentativeLeftmostX,
            })
          : null;
      const bypassCollision = import.meta.env.DEV && s.stageEditorOpen;
      const settledIndices = bypassCollision
        ? []
        : performerInputs.flatMap((p, idx) => (p.hidden || p.entering ? [] : [idx]));
      const settledResolved = resolveStageCollisions(
        settledIndices.map((idx) => ({ x: performerInputs[idx].x, z: performerInputs[idx].z, onRiser: actorOnRiser[idx] })),
        {
          worldId: effectiveWorldId,
          showRiser,
          riserWidth: computedRiserWidth,
          micPos,
          totalCount: settledIndices.length,
          mapMode: Boolean(activeCapturedStage),
        },
      );
      const resolvedXZ = performerInputs.map((p) => ({ x: p.x, z: p.z }));
      settledIndices.forEach((origIdx, k) => {
        resolvedXZ[origIdx] = settledResolved[k];
      });
      const surfaceCtx: StageSurfaceContext = {
        worldId: effectiveWorldId,
        showRiser,
        riserWidth: computedRiserWidth,
        riserTopY: activeRiserTopY,
        props: apFrame?.props ?? [],
        customSurface: worldRig.getCustomSurfaceSampler(effectiveWorldId),
      };
      for (let idx = 0; idx < performerInputs.length; idx++) {
        const rx = resolvedXZ[idx].x;
        const rz = resolvedXZ[idx].z;
        const surf = getSurfaceSampleAt(rx, rz, surfaceCtx);
        const floorY = surf.y;
        if (postBench && idx < total) {
          const who = performerInputs[idx].castId;
          const instrument = marks?.[who]?.instrument;
          if (instrument === "boxes" && boxDrums) {
            boxDrums.group.position.set(rx, floorY, rz);
            boxDrums.group.scale.setScalar(performerInputs[idx].worldHeight);
          }
          if (instrument === "kit" || instrument === "piano") {
            const prop = postBench[instrument];
            prop.scale.setScalar(who === "thrum" ? 0.82 : 1);
            const atCanopyKeys = who === "thrum" && instrument === "piano" && canopy;
            if (atCanopyKeys) prop.scale.y = 0.84;
            const depth = instrument === "kit" ? 0.39 : atCanopyKeys ? 0.40 : 0.47;
            prop.position.set(rx, floorY, rz + depth);
          }
        }
        const wy = floorY + actorHopYs[idx];
        performerInputs[idx] = { ...performerInputs[idx], x: rx, y: wy, z: rz, floorY };
        actorXNorms[idx] = performerInputs[idx].hidden ? 0.5 : clamp(rx / 6.4 + 0.5, 0.1, 0.9);
        actorWorldXs[idx] = rx;
        actorWorldYs[idx] = wy;
        actorWorldZs[idx] = rz;
      }

      const plannedCamera = evaluatePlannedCamera(
        s.cameraPlan,
        actorXNorms,
        scoreBeat,
        s.cameraFollow,
        false,
      );

      // Stay on the same pair during the pause. Cutting away before the
      // correction would lose the guest's silent reaction to the wrong word.
      let cinema = pressGuest && s.cameraFollow
        ? { ...plannedCamera, shotType: "two-shot" as const, focusActorIds: stageIds, focusXNorm: 0.5 }
        : plannedCamera;

      if (canopy && s.cameraFollow && overrideCam === "authored" && cinema.shotType !== "wide") {
        // Keep a reaction or a harmony partner in the shot without cutting the
        // performer delivering the line out of the frame. This is camera-only.
        const performers = new Set(cinema.focusActorIds.filter(id => stageIds.includes(id)));
        for (const line of s.project.bubbles) {
          if (line.startSec > scoreTimeSec) break;
          if (scoreTimeSec < line.startSec + line.durationSec) {
            for (const id of line.speakerIds) if (stageIds.includes(id)) performers.add(id);
          }
        }
        if (performers.size && (performers.size !== cinema.focusActorIds.length || cinema.focusActorIds.some(id => !performers.has(id)))) {
          cinema = { ...cinema, focusActorIds: [...performers], shotType: performers.size === 1 ? "closeup" : "two-shot" };
        }
      }

      let focusMinX = Infinity;
      let focusMaxX = -Infinity;
      let focusSumX = 0;
      let focusSumY = 0;
      let focusSumEyeY = 0;
      let focusSumZ = 0;
      let focusMaxHeight = 0;
      let focusCount = 0;
      for (const focusId of cinema.focusActorIds) {
        const canonFocus = canonicalCastId(focusId);
        let matchedIdx = stageIds.indexOf(focusId);
        if (matchedIdx < 0) matchedIdx = voiceIds.indexOf(focusId);
        if (matchedIdx < 0) matchedIdx = stageIds.indexOf(canonFocus);
        if (matchedIdx < 0) {
          matchedIdx = voiceIds.findIndex((vid) => canonicalCastId(vid) === canonFocus);
        }
        if (matchedIdx >= 0 && actorWorldXs[matchedIdx] !== undefined) {
          const fx = actorWorldXs[matchedIdx];
          const fy = actorWorldYs[matchedIdx] ?? 0;
          const fh = actorWorldHeights[matchedIdx] ?? 1.72;
          focusMinX = Math.min(focusMinX, fx);
          focusMaxX = Math.max(focusMaxX, fx);
          focusSumX += fx;
          focusSumY += fy;
          focusSumEyeY += fy + fh * 0.62;
          focusSumZ += actorWorldZs[matchedIdx] ?? 0.2;
          focusMaxHeight = Math.max(focusMaxHeight, fh);
          focusCount++;
        }
      }

      const targetX =
        cinema.shotType === "wide" || focusCount === 0
          ? 0
          : focusCount >= 2
            ? (focusMinX + focusMaxX) * 0.5
            : focusSumX;
      const targetSpanX = focusCount >= 2 ? Math.max(0, focusMaxX - focusMinX) : 0;
      const spotX = focusCount > 0 ? focusSumX / focusCount : 0;
      const spotY = focusCount > 0 ? focusSumY / focusCount : 0;
      const spotZ = focusCount > 0 ? focusSumZ / focusCount : 0.2;
      const targetEyeY = focusCount > 0 ? focusSumEyeY / focusCount : undefined;
      const targetZ = focusCount > 0 ? focusSumZ / focusCount : undefined;
      const targetHeight = focusCount > 0 ? focusMaxHeight : undefined;
      const leftmostActorX = performerInputs.reduce((lo, p) => Math.min(lo, p.x), 0);

      let pressElapsedSec: number | undefined;
      if (pressGuest) {
        pressElapsedSec = -1;
        for (const line of s.project.bubbles) {
          if (line.startSec > scoreTimeSec) break;
          if (line.speakerId === "cue") pressElapsedSec = scoreTimeSec - line.startSec;
        }
      }

      let liveCaptionText = "";
      for (const b of s.project.bubbles) {
        if (scoreTimeSec >= b.startSec - 0.08 && scoreTimeSec <= b.startSec + Math.max(0.8, b.durationSec) + 0.12) {
          liveCaptionText = b.speaker ? `${b.speaker.toUpperCase()}: ${b.text}` : b.text;
          break;
        }
      }

      worldRig.update(camera, {
        worldId: effectiveWorldId,
        lightingMood: effectiveMood,
        timeSec: animTimeSec,
        beat: animBeat,
        dt,
        actorX: spotX,
        actorY: spotY,
        actorZ: spotZ,
        targetX,
        targetY: targetEyeY,
        targetZ,
        targetHeight,
        targetSpanX,
        snapCamera,
        canopyTake: canopy,
        pressElapsedSec,
        voiceEnergy: maxEnergy,
        cinema,
        cameraMode: overrideCam,
        lightingEnabled: true,
        showRiser,
        riserWidth: computedRiserWidth,
        riserTopY: activeRiserTopY,
        downstageCount: total,
        leftmostActorX,
        aspectRatio: width / Math.max(1, height),
        props: apFrame?.props ?? [],
        orbit: orbitRef.current,
        songTitle: s.piece.title,
        sceneIndex: activeScene.sceneIndex,
        sectionName: activeScene.sectionName,
        captionText: liveCaptionText,
        setpiecesPreSynced: true,
        foldFlat: s.foldFlat,
        broadcastMicOverride: localStaging?.broadcastMic,
        pullTabStopOverride: localBlockState?.previewPullTabX ?? localStaging?.pullTabStopX,
        capturedStage: activeCapturedStage,
      });

      actorsMgr.syncAll(performerInputs);
      if (import.meta.env.DEV && localBlockState?.gsapPreviewReq && localBlockState.gsapPreviewReq.seq !== lastGsapPreviewSeq) {
        lastGsapPreviewSeq = localBlockState.gsapPreviewReq.seq;
        if (localBlockState.gsapPreviewReq.kind === "popup-take") {
          actorsMgr.triggerActorPopupTake(localBlockState.gsapPreviewReq.targetId);
        } else {
          actorsMgr.triggerActorImpulse(localBlockState.gsapPreviewReq.targetId);
        }
      }
      tiltShift.enabled = s.tiltShiftEnabled && !s.foldFlat && effectiveWorldId === "theater";
      tiltShift.render(animTimeSec);
      camera.updateMatrixWorld();

      // Project any 3D world point onto normalized 0..1 screen space using the rendered camera
      const projectHeadToScreen = (id: string, fallbackX: number): { sx: number; sy: number } => {
        if (actorsMgr.getHeadWorldPos(id, projHeadVec)) {
          projHeadVec.project(camera);
          if (Number.isFinite(projHeadVec.x) && Number.isFinite(projHeadVec.y) && projHeadVec.z < 1.05) {
            return {
              sx: clamp((projHeadVec.x + 1) * 0.5, 0.06, 0.94),
              sy: clamp((1 - projHeadVec.y) * 0.5, 0.14, 0.88),
            };
          }
        }
        return { sx: clamp(fallbackX, 0.1, 0.9), sy: 0.42 };
      };

      // 1. Update 3D-anchored rising musical notes directly from each active singer's projected head
      if (!reducedMotion && !pressGuest && s.piece.kind !== "skit") {
        for (let i = 0; i < total; i++) {
          const pin = performerInputs[i];
          if (!pin || !pin.singing || pin.level < 0.05) continue;
          noteTick += 1;
          if (hashNote(noteTick + animTimeSec * 13) > dt * (1.2 + 4.4 * pin.level)) continue;
          const head = projectHeadToScreen(pin.key, actorXNorms[i] ?? 0.5);
          floatingNotes.push({
            x: clamp(head.sx + (hashNote(noteTick + 5) - 0.5) * 0.045, 0.05, 0.95),
            y: clamp(head.sy + 0.03, 0.14, 0.82),
            age: 0,
            life: 1.45 + hashNote(noteTick + 11) * 0.65,
            seed: hashNote(noteTick + 19) * 6 + i,
            color: pin.accentColor,
            double: hashNote(noteTick + 29) < 0.36,
          });
        }
      }
      for (let i = floatingNotes.length - 1; i >= 0; i--) {
        const n = floatingNotes[i]!;
        n.age += dt;
        n.y -= dt * 0.135;
        if (n.age > n.life || n.y < 0.04) floatingNotes.splice(i, 1);
      }

      // 2. Resolve 3D-projected floating & connected group speech bubbles
      const activeBubbles: VideoBubbleClip[] = [];
      for (const b of s.project.bubbles) {
        const endSec = b.startSec + Math.max(0.8, b.durationSec);
        const onScreen = !pressGuest || stageIds.includes(b.speakerId);
        const visible = pressGuest
          ? scoreTimeSec >= b.startSec && scoreTimeSec < b.startSec + b.durationSec
          : scoreTimeSec >= b.startSec - 0.08 && scoreTimeSec <= endSec + 0.12;
        if (onScreen && visible) {
          activeBubbles.push(b);
        }
      }

      if (s.captionMode === "bubbles" && livePerforming && !pressGuest) {
        for (const hum of s.project.hums ?? []) {
          if (scoreTimeSec < hum.startSec || scoreTimeSec >= hum.startSec + hum.durationSec) continue;
          const source = hum.speakerId;
          if (voiceLevel(source) <= 0 || (ens.soloMix && moppetStore.getState().voices[moppetStore.getState().selected]?.id !== source)) continue;
          if (!activeBubbles.some(b => b.speakerIds.includes(hum.speakerId))) activeBubbles.push(hum);
        }
      }

      interface WorkingBubble {
        readonly bubble: VideoBubbleClip;
        readonly isGroup: boolean;
        readonly members: ProjectedBubbleMember[];
        readonly anchorSx: number;
        readonly minSy: number;
        readonly estW: number;
        readonly estH: number;
        cx: number;
        topY: number;
      }

      const allCastHeads = voiceIds.map((vid, vi) =>
        projectHeadToScreen(vid, actorXNorms[vi] ?? 0.5),
      );
      const working: WorkingBubble[] = activeBubbles.map((b) => {
        const ids = b.speakerIds && b.speakerIds.length > 0 ? b.speakerIds : [b.speakerId];
        const members: ProjectedBubbleMember[] = ids.map((sid, mi) => {
          const fallbackIdx = voiceIds.indexOf(sid);
          const fallbackX = fallbackIdx >= 0 ? (actorXNorms[fallbackIdx] ?? b.x) : b.x;
          const pos = projectHeadToScreen(sid, fallbackX);
          const color =
            b.speakerColors?.[mi] ??
            (fallbackIdx >= 0 ? performerInputs[fallbackIdx]?.accentColor : undefined) ??
            resolveStageVoiceColor(sid, mi, b.color);
          return { id: sid, color, sx: pos.sx, sy: pos.sy };
        });

        let sumSx = 0;
        let minSy = Infinity;
        for (const m of members) {
          sumSx += m.sx;
          if (m.sy < minSy) minSy = m.sy;
        }
        const anchorSx = members.length > 0 ? sumSx / members.length : b.x;
        const isGroup = Boolean(b.isGroup || members.length >= 2);
        const narrowPane = width < 860;
        const charsPerLine = width < 480 ? 18 : narrowPane ? 24 : 34;
        const estLines = Math.max(1, Math.ceil(b.text.length / charsPerLine));
        const longestLineChars = Math.min(charsPerLine, Math.max(b.speaker.length + 4, b.text.length));
        const pxW = 34 + longestLineChars * (width < 480 ? 7.2 : 8.2);
        const pxH = 26 + estLines * (width < 480 ? 17 : 20);
        const estW = clamp(pxW / Math.max(320, width), 0.2, isGroup ? 0.64 : 0.56);
        const estH = clamp(pxH / Math.max(180, height), 0.11, 0.34);
        const halfW = estW * 0.5;
        const minCx = Math.max(0.08, halfW + 0.02);
        const maxCx = Math.min(0.92, 1 - halfW - 0.02);
        const cx = minCx <= maxCx ? clamp(anchorSx, minCx, maxCx) : 0.5;
        // Lift bubble above any standing neighbor's head/hat within its horizontal span (`[O-1]`)
        let effectiveMinSy = minSy;
        for (const ch of allCastHeads) {
          if (Math.abs(ch.sx - cx) <= halfW + 0.035 && ch.sy < effectiveMinSy) {
            effectiveMinSy = ch.sy;
          }
        }
        const stemGap = isGroup ? 0.086 : 0.068;
        const maxTop = Math.min(0.46, Math.max(0.035, effectiveMinSy - stemGap - estH));
        const topY = clamp(effectiveMinSy - stemGap - estH, 0.03, maxTop);

        return { bubble: b, isGroup, members, anchorSx, minSy, estW, estH, cx, topY };
      });

      // Lightweight 2D non-overlap relaxation for simultaneous duets/rounds/call-and-response
      if (working.length >= 2) {
        working.sort((a, b) => a.anchorSx - b.anchorSx || a.bubble.startSec - b.bubble.startSec);
        const padX = 0.02;
        const padY = 0.02;
        for (let iter = 0; iter < 6; iter++) {
          for (let i = 0; i < working.length; i++) {
            for (let j = i + 1; j < working.length; j++) {
              const a = working[i]!;
              const b = working[j]!;
              const reqX = (a.estW + b.estW) * 0.5 + padX;
              const ovX = reqX - Math.abs(b.cx - a.cx);
              const reqY = (a.estH + b.estH) * 0.5 + padY;
              const ovY = reqY - Math.abs(b.topY + b.estH * 0.5 - (a.topY + a.estH * 0.5));
              if (ovX <= 0 || ovY <= 0) continue;

              if (Math.abs(a.anchorSx - b.anchorSx) > 0.04) {
                const dir = a.cx <= b.cx ? -1 : 1;
                const nudge = ovX * 0.52;
                a.cx = clamp(a.cx + dir * nudge, a.estW * 0.5 + 0.02, 1 - a.estW * 0.5 - 0.02);
                b.cx = clamp(b.cx - dir * nudge, b.estW * 0.5 + 0.02, 1 - b.estW * 0.5 - 0.02);
              }
              const remOvX = reqX - Math.abs(b.cx - a.cx);
              const remOvY = reqY - Math.abs(b.topY + b.estH * 0.5 - (a.topY + a.estH * 0.5));
              if (remOvX > 0 && remOvY > 0) {
                const lift = a.minSy <= b.minSy ? a : b;
                const stay = lift === a ? b : a;
                const lifted = lift.topY - remOvY - 0.005;
                if (lifted >= 0.03) {
                  lift.topY = lifted;
                } else {
                  lift.topY = 0.03;
                  stay.topY = clamp(lift.topY + lift.estH + padY, 0.03, Math.max(0.03, 0.52 - stay.estH));
                }
              }
            }
          }
        }
      }

      const dampAlpha = 1 - Math.exp(-14 * dt);
      const activeIdsSet = new Set<string>();
      const projectedBubbles: ProjectedStageBubble[] = working.map((w) => {
        activeIdsSet.add(w.bubble.id);
        let m = bubbleMotion.get(w.bubble.id);
        if (!m || snapCamera) {
          m = { cx: w.cx, topY: w.topY };
          bubbleMotion.set(w.bubble.id, m);
        } else {
          m.cx += (w.cx - m.cx) * dampAlpha;
          m.topY += (w.topY - m.topY) * dampAlpha;
        }
        const b = w.bubble;
        const memberColors = w.members.map((mem) => mem.color);
        return {
          id: b.id,
          speaker: b.speaker,
          speakerColors: memberColors.length ? memberColors : b.speakerColors ?? [b.color],
          isGroup: w.isGroup,
          accent: memberColors[0] ?? b.color,
          text: b.text,
          startSec: b.startSec,
          endSec: b.startSec + Math.max(0.8, b.durationSec),
          words: (b.words ?? []).map((wd) => ({ text: wd.text, startSec: wd.startSec, endSec: wd.endSec })),
          cx: m.cx,
          topY: m.topY,
          estWidth: w.estW,
          members: w.members,
        };
      });
      for (const key of bubbleMotion.keys()) {
        if (!activeIdsSet.has(key)) bubbleMotion.delete(key);
      }

      const snapshot: StageOverlaySnapshot = {
        captionMode: s.captionMode,
        pressCaptions: effectiveWorldId === "makers-bridge" && s.songId === "autocomplete",
        timeSec: scoreTimeSec,
        animTimeSec: wallSec,
        bubbles: projectedBubbles,
        notes: floatingNotes,
      };
      stageOverlayRegistry.current = snapshot;

      const ovCanvas = overlayCanvasRef.current;
      if (ovCanvas && width > 2 && height > 2) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const pw = Math.round(width * dpr);
        const ph = Math.round(height * dpr);
        if (ovCanvas.width !== pw || ovCanvas.height !== ph) {
          ovCanvas.width = pw;
          ovCanvas.height = ph;
        }
        const ovCtx = ovCanvas.getContext("2d");
        if (ovCtx) {
          ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ovCtx.clearRect(0, 0, width, height);
          paintStageOverlay(ovCtx, width, height, snapshot);
        }
      }
    };

    const startLoop = () => {
      if (loopRunning || useStageDirector.getState().stagePaused) return;
      loopRunning = true;
      timer.reset();
      renderer.setAnimationLoop((now: number) => {
        if (useStageDirector.getState().stagePaused) {
          loopRunning = false;
          renderer.setAnimationLoop(null);
          return;
        }
        renderOneFrame(now);
        if (!markedStageReady && typeof window !== "undefined") {
          markedStageReady = true;
          (window as unknown as { __STAGE_WEBGPU_READY__?: boolean }).__STAGE_WEBGPU_READY__ = true;
        }
      });
    };

    const stopLoop = () => {
      if (!loopRunning) return;
      loopRunning = false;
      renderer.setAnimationLoop(null);
    };

    const unsubStagePause = useStageDirector.subscribe((st, prev) => {
      if (st.stagePaused === prev.stagePaused) return;
      if (st.stagePaused) {
        stopLoop();
      } else {
        startLoop();
      }
    });
    const renderSync = () => renderOneFrame(performance.now());
    stageRenderFrameRegistry.current = renderSync;
    if (!useStageDirector.getState().stagePaused) {
      startLoop();
    }

    teardownStage = () => {
      unsubStagePause();
      stopLoop();
      timer.dispose();
      if (typeof window !== "undefined") {
        window.__THREE_GAME_DIAGNOSTICS__ = undefined;
      }
      if (stageRenderFrameRegistry.current === renderSync) {
        stageRenderFrameRegistry.current = null;
      }
      ro.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("dblclick", onDblClick);
      if (stageCanvasRegistry.current === renderer.domElement) {
        stageCanvasRegistry.current = null;
      }
      stageOverlayRegistry.current = null;
      postBench?.dispose();
      boxDrums?.dispose();
      actorsMgr.dispose();
      worldRig.dispose();
      disposeObject3DHierarchy(scene);
      tiltShift.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    })();

    return () => {
      cancelled = true;
      teardownStage?.();
    };
  }, []);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: "#120a0d",
      }}
    >
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      {rendererError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#120a0d]/95 p-6 text-[#F4EFE6]">
          <div className="max-w-lg rounded-lg border border-[#D9A75C]/60 bg-[#1A1512] p-5 shadow-2xl">
            <div className="font-mono text-xs font-semibold tracking-wider text-[#F6D38E] uppercase">
              Studio 404 · Stage Renderer Error
            </div>
            <p className="mt-2 text-sm text-[#D8CFC2]">{rendererError}</p>
          </div>
        </div>
      )}
      <canvas
        ref={overlayCanvasRef}
        data-layout="overlay"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          zIndex: 25,
          opacity: foldFlat ? 0.18 : 1,
        }}
      />
      {!hudHidden && !recordingStageClip.on && (
        <div
          data-testid="papercraft-stage-hud"
          className="pointer-events-auto absolute top-2.5 left-2.5 z-30 flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => useStageView.getState().toggleFoldFlat()}
            title="Toggle Studio 404 Fold-Flat Blueprint Map (F)"
            className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
              foldFlat
                ? "border-[#62F7FF] bg-[#102632]/95 text-[#62F7FF]"
                : "border-[#3B362E] bg-[#141210]/85 text-[#F4EFE6] hover:border-[#D9A75C]"
            }`}
          >
            {foldFlat ? "3D Pop-Up (F)" : "Map Blueprint (F)"}
          </button>
          <button
            type="button"
            onClick={() => useStageView.getState().toggleTiltShift()}
            title="Toggle Optical Tilt-Shift Macro Lens"
            className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
              tiltShiftEnabled && !foldFlat
                ? "border-[#D9A75C] bg-[#241D14]/90 text-[#F6D38E]"
                : "border-[#3B362E] bg-[#141210]/85 text-[#B8AFA0] hover:border-[#D9A75C]"
            }`}
          >
            Macro Lens
          </button>
          <button
            type="button"
            onClick={() => useStageView.getState().toggleRigPreference()}
            title="Switch stage performer style (2.5D Comic Cardstock / 3D / Multiplane)"
            className="rounded-md border border-[#3B362E] bg-[#141210]/85 px-2 py-1 font-mono text-[11px] font-semibold text-[#F4EFE6] hover:border-[#D9A75C]"
          >
            {rigPreference === "papercraft"
              ? "Style: Cardboard"
              : rigPreference === "auto-3d"
                ? "Style: 3D GLB"
                : "Style: Multiplane"}
          </button>

          {import.meta.env.DEV && (
            <>
              <button
                type="button"
                onClick={() => useStageView.getState().toggleStageEditor()}
                title="Local-Only Stage & Set Blocking Editor (B) — drag Moppets & mic on floor, wheel to rotate"
                className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                  stageEditorOpen
                    ? "border-[#6BFF9C] bg-[#10281B]/95 text-[#6BFF9C]"
                    : "border-[#3B362E] bg-[#141210]/85 text-[#F4EFE6] hover:border-[#6BFF9C]"
                }`}
              >
                {stageEditorOpen ? "Blocking: ON (B)" : "Block Set (B)"}
              </button>
              {stageEditorOpen && (
                <>
                  <button
                    type="button"
                    onClick={() => void useLocalStageBlocking.getState().saveSongToDisk(piece.title)}
                    className="rounded-md border border-[#D9A75C] bg-[#2A2115]/95 px-2 py-1 font-mono text-[11px] font-semibold text-[#FFE099] hover:bg-[#3A2D1C]"
                  >
                    Save Marks
                  </button>
                  <button
                    type="button"
                    onClick={() => void useLocalStageBlocking.getState().resetSongMarks(piece.title)}
                    className="rounded-md border border-[#3B362E] bg-[#141210]/90 px-2 py-1 font-mono text-[11px] text-[#C8BFB2] hover:border-[#E06D53]"
                  >
                    Reset
                  </button>
                  <span className="rounded bg-[#141210]/90 px-2 py-1 font-mono text-[10px] text-[#D8CFC2]">
                    {selectedStageItem ? `Selected: ${selectedStageItem} (drag floor · wheel yaw)` : "Click & drag Moppet or Mic"}
                    {localBlockingBySong[piece.title] && blockingSaveStatus ? ` · ${blockingSaveStatus}` : ""}
                  </span>
                </>
              )}
            </>
          )}
          <span
            data-testid="webgpu-adapter-badge"
            className="rounded-md border border-[#2C3F36] bg-[#101C16]/85 px-2 py-1 font-mono text-[10px] text-[#7EF0B1]"
          >
            {rendererBackendLabel}
          </span>
        </div>
      )}
      {import.meta.env.DEV && stageEditorOpen && !hudHidden && !recordingStageClip.on && DevPopupStageSetEditorBar && (
        <React.Suspense fallback={null}>
          <DevPopupStageSetEditorBar songTitle={piece.title} castIds={cameraCast.stageIds} />
        </React.Suspense>
      )}
    </div>
  );
};
