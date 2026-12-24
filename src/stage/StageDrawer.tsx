import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { livePlaybackClock } from "../choir/ensemble.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import { CAST } from "../choir/voices.ts";
import { useMoppet } from "../ui/choirStores.ts";
import { registerCaravanSetGlbExporter } from "./exportCaravanSetGlb.ts";
import { resolveSongBackdrop } from "./songBackdropMap.ts";
import { resolveStageMarks, streamCastPerformers, type CastLoadSnapshot, type StagePerformerEntry } from "./stageActorMount.ts";
import { getBackgroundSpec, saveStageBackground, type StageBackgroundId } from "./stageBackgrounds.ts";
import { createStageCameraRig } from "./stageCameraRig.ts";
import { projectStageBalloons, type PlacedStageBalloon } from "./stageBubbleCanvas.ts";
import { buildStageCaptureTarget, readRideContext, refreshActorWorldPositions, stepStageActors, type StageHandlesRef } from "./stageMountStep.ts";
import { StageClipBar, StageTopBar } from "./StageOverlays.tsx";
import { StageSpeechOverlay } from "./StageSpeechOverlay.tsx";
import { createStageRegistry, makeContactShadowTex, makeFloorSpotlightTex, makeLightBeamTex } from "./stageTextures.ts";
import { registerStageCaptureTarget } from "./stageVideoCapture.ts";
import { buildTheatreStage } from "./theatreSet.ts";

const FarmWorldMapModal = lazy(() => import("./FarmWorldMapModal.tsx"));

function createStageRenderer(host: HTMLDivElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.98;
  host.appendChild(renderer.domElement);
  return renderer;
}

function attachPerformerToBg(refs: StageHandlesRef, p: StagePerformerEntry): void {
  if (!refs.scene || !refs.stage) return;
  const mount = refs.stage.getActiveBg()?.riderMount;
  const parent = mount ?? refs.scene;
  if (p.group.parent !== parent) parent.add(p.group);
  p.setRiding(Boolean(mount));
}

function attachPerformersToBg(refs: StageHandlesRef): void {
  for (const p of refs.performers) if (p) attachPerformerToBg(refs, p);
}

interface LiveBubbleSnapshot {
  readonly balloons: readonly PlacedStageBalloon[];
  readonly beat: number;
}

function bindStageResize(host: HTMLDivElement, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer) {
  const resize = () => {
    const w = Math.max(160, host.clientWidth), h = Math.max(140, host.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(host);
  return { resize, disconnect: () => ro.disconnect() };
}

function mountStage(
  host: HTMLDivElement, castKey: string, initialBg: StageBackgroundId,
  refs: { current: StageHandlesRef }, clipOverridesRef: { current: Readonly<Record<string, string>> },
  onProgress: (snap: CastLoadSnapshot) => void,
  onBubbles: (snap: LiveBubbleSnapshot) => void,
): () => void {
  const renderer = createStageRenderer(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.2, 0.2, 420);
  const reg = createStageRegistry(new THREE.TextureLoader(), renderer.capabilities.getMaxAnisotropy());
  const shared = { contactShadow: reg.track(makeContactShadowTex()), floorSpotlight: reg.track(makeFloorSpotlightTex()), lightBeam: reg.track(makeLightBeamTex()) };
  const ids = castKey ? castKey.split(",") : ["neon"];
  const stage = buildTheatreStage(scene, new THREE.TextureLoader(), reg, shared.contactShadow, shared.lightBeam, ids.length, initialBg);
  const performers = Array.from<StagePerformerEntry | undefined>({ length: ids.length });
  refs.current = { scene, stage, performers, shadowTint: getBackgroundSpec(initialBg).shadowTint };
  let cancelled = false;
  streamCastPerformers({
    ids, marks: resolveStageMarks(ids), reg, shared,
    getShadowTint: () => refs.current.shadowTint, isCancelled: () => cancelled,
    onActorReady(idx, entry) { performers[idx] = entry; attachPerformerToBg(refs.current, entry); },
    onProgress,
  });
  const resizer = bindStageResize(host, camera, renderer);
  let raf = 0, last = performance.now(), elapsed = 0, smoothRms = 0, pausedForCapture = false, lastBubblePush = 0;
  const camRig = createStageCameraRig(), actorPos = new Map<string, THREE.Vector3>(), actorHeights = new Map<string, number>();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (pausedForCapture) return;
    elapsed += dt;
    const clk = livePlaybackClock(), isPlaying = clk.status === "playing" || clk.status === "buffering";
    const piece = useMoppet.getState().piece;
    const ctx = readRideContext(piece, clk.timeSec, clk.performing, dt, smoothRms);
    const { peakRms, focusX } = stepStageActors({ piece, refs: refs.current, castCount: ids.length, elapsed, dt, timeSec: clk.timeSec, isPlaying, ctx, overrides: clipOverridesRef.current, actorPos, actorHeights });
    smoothRms += (peakRms - smoothRms) * Math.min(1, dt * 10);
    stage.tick(elapsed, smoothRms, { ...ctx, rms: smoothRms, focusX });
    refreshActorWorldPositions(refs.current.performers, actorPos);
    const bg = stage.getActiveBg(), bgCue = bg?.getCameraCue?.(camera.aspect, camera.fov, ids.length, ctx);
    camRig.update(camera, piece, actorPos, actorHeights, ids.length, ctx, bgCue, isPlaying, Boolean(bg?.riderMount));
    renderer.render(scene, camera);
    if (now - lastBubblePush >= 66) {
      lastBubblePush = now;
      onBubbles({ beat: ctx.beat, balloons: projectStageBalloons({ camera, piece, beat: ctx.beat, active: ctx.active, actorPos, actorHeights, width: host.clientWidth, height: host.clientHeight }) });
    }
  };
  const setPaused = (paused: boolean) => { pausedForCapture = paused; last = performance.now(); };
  const unregisterCapture = registerStageCaptureTarget(buildStageCaptureTarget({ renderer, scene, camera, stage, camRig, refs, actorPos, actorHeights, castCount: ids.length, clipOverridesRef, resize: resizer.resize, setPaused, getPiece: () => useMoppet.getState().piece }));
  const unregisterGlb = registerCaravanSetGlbExporter({ refs, setPaused });
  raf = requestAnimationFrame(loop);
  return () => {
    cancelled = true; unregisterGlb(); unregisterCapture(); cancelAnimationFrame(raf); resizer.disconnect(); camRig.reset();
    for (const h of performers) h?.dispose();
    refs.current = { scene: null, stage: null, performers: [], shadowTint: "#28150b" };
    stage.dispose(); reg.disposeAll(); renderer.dispose(); renderer.domElement.remove();
  };
}

const CAST_NAME_BY_ID = new Map(CAST.map((v) => [v.id, v.name]));
const formatCastName = (rawId: string) => {
  const c = canonicalCastId(rawId);
  return CAST_NAME_BY_ID.get(c) ?? (c ? `${c[0]!.toUpperCase()}${c.slice(1)}` : rawId);
};

function useStageBackdropState(refs: { current: StageHandlesRef }) {
  const title = useMoppet((s) => s.piece.title);
  const pieceKind = useMoppet((s) => s.piece.kind);
  const pieceDesc = useMoppet((s) => s.piece.description);
  const pieceWorld = useMoppet((s) => s.piece.world);
  const manualBgByTitleRef = useRef<Record<string, StageBackgroundId>>({});
  const [bgId, setBgId] = useState<StageBackgroundId>(() => resolveSongBackdrop({ title, kind: pieceKind, description: pieceDesc, world: pieceWorld }));
  const bgInitRef = useRef<StageBackgroundId>(bgId);

  useEffect(() => {
    setBgId(manualBgByTitleRef.current[title] ?? resolveSongBackdrop({ title, kind: pieceKind, description: pieceDesc, world: pieceWorld }));
  }, [title, pieceKind, pieceDesc, pieceWorld]);
  useEffect(() => {
    bgInitRef.current = bgId;
    const tint = refs.current.stage?.setBackground(bgId);
    if (tint) refs.current.shadowTint = tint;
    attachPerformersToBg(refs.current);
    if (tint) for (const p of refs.current.performers) p?.setShadowTint(tint);
  }, [bgId, refs]);

  const handleSelectBg = (id: StageBackgroundId) => {
    manualBgByTitleRef.current[title] = id;
    saveStageBackground(id);
    setBgId(id);
  };
  const applyZoneStage = (backdropId: StageBackgroundId, songId?: string) => {
    if (songId) useMoppet.getState().setLesson(songId);
    manualBgByTitleRef.current[useMoppet.getState().piece.title] = backdropId;
    saveStageBackground(backdropId);
    setBgId(backdropId);
  };
  return { title, bgId, bgInitRef, handleSelectBg, applyZoneStage };
}

export default function StageDrawer({ castIds }: { castIds: readonly string[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const refs = useRef<StageHandlesRef>({ scene: null, stage: null, performers: [], shadowTint: "#28150b" });
  const { title, bgId, bgInitRef, handleSelectBg, applyZoneStage } = useStageBackdropState(refs);
  const [loadSnap, setLoadSnap] = useState<CastLoadSnapshot>({ loaded: 0, total: 0, clipsById: {} });
  const [bubblesSnap, setBubblesSnap] = useState<LiveBubbleSnapshot>({ balloons: [], beat: 0 });
  const [clipOverrides, setClipOverrides] = useState<Record<string, string>>({});
  const [mapOpen, setMapOpen] = useState(false);
  const clipOverridesRef = useRef<Record<string, string>>({});
  const lesson = useMoppet((s) => s.lesson);
  const canonIds = useMemo(() => {
    const unique = [...new Set(castIds.map(canonicalCastId).filter(Boolean))];
    if (lesson === "jenny-penny-recess-bell" && !unique.includes("penny")) unique.splice(Math.ceil(unique.length / 2), 0, "penny");
    return unique.length > 0 ? unique : ["neon"];
  }, [castIds, lesson]);
  const castKey = canonIds.join(",");

  useEffect(() => {
    if (!hostRef.current) return;
    clipOverridesRef.current = {};
    setClipOverrides({});
    return mountStage(hostRef.current, castKey, bgInitRef.current, refs, clipOverridesRef, setLoadSnap, setBubblesSnap);
  }, [castKey, bgInitRef]);

  const handleClipChange = (id: string, clip: string) => {
    const next = { ...clipOverridesRef.current, [id]: clip };
    clipOverridesRef.current = next;
    setClipOverrides(next);
  };
  return (
    <div data-testid="stage-drawer" className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#1a120d]">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={hostRef} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_75%_at_50%_52%,transparent_58%,rgba(14,9,7,0.34)_100%)]" />
        <StageSpeechOverlay balloons={bubblesSnap.balloons} beat={bubblesSnap.beat} />
        <StageTopBar title={title} castLabel={canonIds.map(formatCastName).join(" · ")} bgId={bgId} onSelectBg={handleSelectBg} onOpenMap={() => setMapOpen(true)} loading={loadSnap} />
      </div>
      <StageClipBar castIds={canonIds} formatCastName={formatCastName} clipsById={loadSnap.clipsById} clipOverrides={clipOverrides} onClipChange={handleClipChange} />
      {mapOpen && (
        <Suspense fallback={null}>
          <FarmWorldMapModal onClose={() => setMapOpen(false)} onEnterStage={(bg, songId) => { applyZoneStage(bg, songId); setMapOpen(false); }} />
        </Suspense>
      )}
    </div>
  );
}
