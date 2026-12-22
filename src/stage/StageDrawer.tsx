import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { livePlaybackClock } from "../choir/ensemble.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { getLiveVocalTiming, vocalLevelAt, vocalPhraseActiveAt } from "../choir/vocalTiming.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import { CAST } from "../choir/voices.ts";
import { useMoppet } from "../ui/choirStores.ts";
import type { RideContext } from "./cardboardHorseBg.ts";
import { resolveSongBackdrop } from "./songBackdropMap.ts";
import { readActiveDirective, resolveStageMarks, streamCastPerformers, type CastLoadSnapshot, type StagePerformerEntry } from "./stageActorMount.ts";
import { getBackgroundSpec, saveStageBackground, type StageBackgroundId } from "./stageBackgrounds.ts";
import { StageClipBar, StageTopBar } from "./StageOverlays.tsx";
import { createStageRegistry, makeContactShadowTex, makeFloorSpotlightTex, makeLightBeamTex } from "./stageTextures.ts";
import { buildTheatreStage, type TheatreStageHandle } from "./theatreSet.ts";

const FarmWorldMapModal = lazy(() => import("./FarmWorldMapModal.tsx"));

function frameTheatreCamera(camera: THREE.PerspectiveCamera, castCount: number): void {
  const edgeAtBack = castCount >= 7 ? 5.25 : castCount >= 4 ? 4.85 : 3.25;
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const fitDist = edgeAtBack / Math.max(0.28, vHalfTan * camera.aspect) - 1.75;
  const dist = Math.min(12.2, Math.max(6.2, fitDist));
  const camY = 1.48 + Math.max(0, dist - 6.2) * 0.05;
  camera.position.set(0, camY, dist);
  camera.lookAt(0, 1.38, -0.15);
}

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

function readRideContext(timeSec: number, active: boolean, dt: number, rms: number): RideContext {
  const piece = useMoppet.getState().piece;
  const beat = Math.max(0, (timeSec - LEAD_IN) / Math.max(0.1, beatSeconds(piece)));
  const sections = piece.sections ?? [];
  let secIdx = 0;
  for (let i = 0; i < sections.length; i++) if (sections[i]!.beat <= beat + 0.01) secIdx = i;
  const cur = sections[secIdx];
  const next = sections[secIdx + 1];
  return {
    beat,
    sectionName: cur?.name ?? "",
    sectionStartBeat: cur?.beat ?? 0,
    sectionSpanBeats: Math.max(4, (next?.beat ?? piece.beats) - (cur?.beat ?? 0)),
    active, dt, rms,
  };
}

interface StageHandlesRef {
  scene: THREE.Scene | null;
  stage: TheatreStageHandle | null;
  performers: (StagePerformerEntry | undefined)[];
  shadowTint: string;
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

function stepStageActors(
  refs: StageHandlesRef,
  castCount: number,
  elapsed: number,
  dt: number,
  ctx: RideContext,
  overrides: Readonly<Record<string, string>>,
): { peakRms: number; focusX?: number } {
  const clk = livePlaybackClock(), timing = getLiveVocalTiming();
  const piece = useMoppet.getState().piece, bg = refs.stage?.getActiveBg();
  let peakRms = 0, singerXSum = 0, singerCount = 0;
  const rows = refs.performers.map((h, idx) => {
    if (!h) return null;
    const voiceId = h.id === "penny" ? "tally" : h.id;
    const rms = ctx.active ? (vocalLevelAt(timing, voiceId, clk.timeSec) ?? 0) : 0;
    const singing = ctx.active && Boolean(vocalPhraseActiveAt(timing, voiceId, clk.timeSec, 0.2));
    const ride = bg?.getRiderPose?.(idx, castCount, ctx);
    if (singing) { singerXSum += ride ? ride.x : h.baseX; singerCount += 1; }
    peakRms = Math.max(peakRms, rms);
    return { h, voiceId, rms, singing, ride };
  });
  const focusX = singerCount > 0 ? singerXSum / singerCount : undefined;
  for (const row of rows) {
    if (!row) continue;
    const directive = ctx.active ? readActiveDirective(piece, row.voiceId, ctx.beat, row.singing) : undefined;
    row.h.step(elapsed, dt, row.rms, row.singing, ctx, directive, overrides[row.h.id], row.ride, row.singing ? undefined : focusX);
  }
  return { peakRms, focusX };
}

function mountStage(
  host: HTMLDivElement,
  castKey: string,
  initialBg: StageBackgroundId,
  refs: { current: StageHandlesRef },
  clipOverridesRef: { current: Readonly<Record<string, string>> },
  onProgress: (snap: CastLoadSnapshot) => void,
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
  const resize = () => {
    const w = Math.max(160, host.clientWidth), h = Math.max(140, host.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(host);
  let raf = 0, last = performance.now(), elapsed = 0, smoothRms = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; elapsed += dt;
    const clk = livePlaybackClock(), active = clk.status === "playing" || clk.status === "buffering";
    const ctx = readRideContext(clk.timeSec, active, dt, smoothRms);
    const { peakRms, focusX } = stepStageActors(refs.current, ids.length, elapsed, dt, ctx, clipOverridesRef.current);
    smoothRms += (peakRms - smoothRms) * Math.min(1, dt * 10);
    stage.tick(elapsed, smoothRms, { ...ctx, rms: smoothRms, focusX });
    const cue = stage.getActiveBg()?.getCameraCue?.(camera.aspect, camera.fov, ids.length, ctx);
    if (cue) { camera.position.set(cue.posX, cue.posY, cue.posZ); camera.lookAt(cue.lookX, cue.lookY, 0); }
    else frameTheatreCamera(camera, ids.length);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelled = true; cancelAnimationFrame(raf); ro.disconnect();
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
    return mountStage(hostRef.current, castKey, bgInitRef.current, refs, clipOverridesRef, setLoadSnap);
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
