import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { livePlaybackClock } from "../choir/ensemble.ts";
import { fixedProsceniumMarks } from "../choir/songCasting.ts";
import { getLiveVocalTiming, vocalLevelAt, vocalPhraseActiveAt } from "../choir/vocalTiming.ts";
import { canonicalCastId, resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { CAST } from "../choir/voices.ts";
import { useMoppet } from "../ui/choirStores.ts";
import { loadCastManifest, type CastManifestEntry } from "./castAssetManifest.ts";
import { createPerformerStandee, type PerformerHandle } from "./performerStandee.ts";
import {
  getBackgroundSpec,
  readSavedStageBackground,
  saveStageBackground,
  STAGE_BACKGROUNDS,
  type StageBackgroundId,
} from "./stageBackgrounds.ts";
import {
  createStageRegistry,
  makeContactShadowTex,
  makeFloorSpotlightTex,
  makeLightBeamTex,
} from "./stageTextures.ts";
import { buildTheatreStage, type TheatreStageHandle } from "./theatreSet.ts";

function frameCameraToCast(camera: THREE.PerspectiveCamera, castCount: number): void {
  const halfSpan = castCount <= 1 ? 1.55 : castCount === 2 ? 2.1 : Math.min(4.8, castCount * 0.55 + 0.95);
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const distForWidth = halfSpan / Math.max(0.25, vHalfTan * camera.aspect);
  const baseDist = castCount <= 1 ? 6.75 : castCount === 2 ? 6.95 : 7.45;
  const dist = Math.min(9.4, Math.max(baseDist, distForWidth));
  const camY = castCount <= 1 ? 1.66 : castCount === 2 ? 1.68 : 1.72;
  const lookY = castCount <= 1 ? 1.15 : castCount === 2 ? 1.16 : 1.18;
  camera.position.set(0, camY, dist);
  camera.lookAt(0, lookY, -0.15);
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

interface StageHandlesRef {
  stage: TheatreStageHandle | null;
  performers: PerformerHandle[];
}

function mountStage(
  host: HTMLDivElement,
  castKey: string,
  initialBg: StageBackgroundId,
  manifestMap: ReadonlyMap<string, CastManifestEntry>,
  refs: { current: StageHandlesRef },
): () => void {
  const renderer = createStageRenderer(host);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, 0.2, 420);
  const loader = new THREE.TextureLoader();
  const reg = createStageRegistry(loader, renderer.capabilities.getMaxAnisotropy());
  const shared = {
    contactShadow: reg.track(makeContactShadowTex()),
    floorSpotlight: reg.track(makeFloorSpotlightTex()),
    lightBeam: reg.track(makeLightBeamTex()),
  };
  const ids = castKey ? castKey.split(",") : ["neon"];
  const stage = buildTheatreStage(scene, loader, reg, shared.contactShadow, ids.length, initialBg);
  const marks = fixedProsceniumMarks(ids);
  const initTint = getBackgroundSpec(initialBg).shadowTint;
  const handles = ids.map((id) => {
    const h = createPerformerStandee(id, resolveStageVoiceColor(id), marks[id] ?? { baseX: 0, baseZ: 0 }, reg, shared, manifestMap);
    h.setShadowTint(initTint); scene.add(h.group); return h;
  });
  refs.current = { stage, performers: handles };
  const resize = () => {
    const w = Math.max(160, host.clientWidth), h = Math.max(140, host.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix(); frameCameraToCast(camera, ids.length);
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
    const timing = getLiveVocalTiming();
    let peakRms = 0;
    for (const h of handles) {
      const rms = active ? (vocalLevelAt(timing, h.id, clk.timeSec) ?? 0) : 0;
      const singing = active && Boolean(vocalPhraseActiveAt(timing, h.id, clk.timeSec, 0.2));
      h.step(elapsed, dt, rms, singing); peakRms = Math.max(peakRms, rms);
    }
    smoothRms += (peakRms - smoothRms) * Math.min(1, dt * 10);
    stage.tick(elapsed, smoothRms, active, dt); renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); refs.current = { stage: null, performers: [] };
    for (const h of handles) h.dispose();
    stage.dispose(); reg.disposeAll(); renderer.dispose(); renderer.domElement.remove();
  };
}

const CAST_NAME_BY_ID = new Map(CAST.map((v) => [v.id, v.name]));

function formatCastName(rawId: string): string {
  const canon = canonicalCastId(rawId);
  return CAST_NAME_BY_ID.get(canon) ?? (canon ? `${canon[0]!.toUpperCase()}${canon.slice(1)}` : rawId);
}

export default function StageDrawer({ castIds }: { castIds: readonly string[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const refs = useRef<StageHandlesRef>({ stage: null, performers: [] });
  const [bgId, setBgId] = useState<StageBackgroundId>(() => readSavedStageBackground());
  const bgInitRef = useRef<StageBackgroundId>(bgId);
  const manualBgRef = useRef(false);
  const castKey = useMemo(() => castIds.join(","), [castIds]);
  const title = useMoppet((s) => s.piece.title);

  useEffect(() => {
    if (!manualBgRef.current && /cardboard horse/i.test(title)) setBgId("cardboard-horse");
  }, [title]);

  useEffect(() => {
    bgInitRef.current = bgId;
    if (manualBgRef.current) saveStageBackground(bgId);
    const tint = refs.current.stage?.setBackground(bgId);
    if (tint) for (const p of refs.current.performers) p.setShadowTint(tint);
  }, [bgId]);

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void loadCastManifest().then((map) => {
      if (cancelled || !hostRef.current) return;
      dispose = mountStage(hostRef.current, castKey, bgInitRef.current, map, refs);
    });
    return () => { cancelled = true; dispose?.(); };
  }, [castKey]);

  const castLabel = (castKey ? castKey.split(",") : ["neon"]).map(formatCastName).join(" · ");
  return (
    <div data-testid="stage-drawer" className="relative h-60 shrink-0 overflow-hidden border-t border-[#433326] bg-[#1a120d]">
      <div ref={hostRef} className="h-full w-full" />
      <div className="pointer-events-none absolute top-2 left-3 flex items-center gap-2 rounded border border-[#5f4730]/80 bg-[#1a120d]/82 px-2.5 py-0.5 font-mono text-[10px] tracking-wide text-[#f2d39c] backdrop-blur-sm">
        <span className="inline-block size-1.5 rounded-full bg-[#e59a28]" />
        <span className="uppercase">Stage</span><span className="text-[#a89075]">·</span>
        <span className="text-[#f4ead8]">{title}</span><span className="text-[#a89075]">·</span>
        <span className="text-[#cbb69a]">{castLabel}</span>
      </div>
      <div role="group" aria-label="Stage background" className="absolute top-2 right-3 flex items-center gap-0.5 rounded-md border border-[#5f4730]/85 bg-[#1a120d]/85 p-0.5 backdrop-blur-sm">
        {STAGE_BACKGROUNDS.map((bg) => {
          const active = bg.id === bgId;
          return (
            <button key={bg.id} type="button" data-testid={`stage-bg-${bg.id}`} aria-pressed={active} onClick={() => { manualBgRef.current = true; setBgId(bg.id); }}
              className={`cursor-pointer rounded px-2 py-0.5 font-mono text-[10px] tracking-wide transition-colors focus-visible:outline-1 focus-visible:outline-[#e59a28] ${active ? "bg-[#3d2914] text-[#f6d99c] shadow-[inset_0_0_0_1px_#b98134]" : "text-[#bba68c] hover:bg-[#2a1d13] hover:text-[#f0dfc2]"}`}>
              {bg.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
