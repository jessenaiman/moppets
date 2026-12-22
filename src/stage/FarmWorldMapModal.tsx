import { Compass, List, Music, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SONGBOOK } from "../choir/songbook.ts";
import { mountFarmWorldScene, type FarmWorldSceneHandle } from "./farmWorldScene.ts";
import { FARM_WORLD_ZONES, type FarmWorldZone } from "./farmWorldZones.ts";
import { getBackgroundSpec, type StageBackgroundId } from "./stageBackgrounds.ts";

interface FarmWorldMapModalProps {
  readonly onClose: () => void;
  readonly onEnterStage: (backdropId: StageBackgroundId, songId?: string) => void;
}

const SONG_TITLE_BY_ID = new Map<string, string>(
  SONGBOOK.map((s) => [s.id, s.make().title.trim() || s.tab.trim() || s.id]),
);

function ZoneDirectoryList(p: { readonly selectedId: string | null; readonly onSelect: (z: FarmWorldZone) => void }) {
  return (
    <aside data-testid="farm-zone-list" aria-label="Farm zones"
      className="pointer-events-auto absolute top-3 bottom-12 left-3 z-20 flex w-[216px] flex-col overflow-hidden rounded-lg border border-[#5f4730]/90 bg-[#1a120d]/92 shadow-[0_12px_30px_rgba(0,0,0,0.45)] backdrop-blur-sm">
      <div className="border-b border-[#4a3726] px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#e59a28]">
        18 Canon Farm Zones
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {FARM_WORLD_ZONES.map((z) => {
          const active = z.id === p.selectedId;
          return (
            <button key={z.id} type="button" data-testid={`farm-list-${z.id}`} onClick={() => p.onSelect(z)}
              className={`flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1 text-left transition ${
                active ? "bg-[#3a2816] text-[#ffe1a6] ring-1 ring-[#e59a28]/70" : "text-[#dfd2bd] hover:bg-[#2a1d13] hover:text-[#f8e7c4]"
              }`}>
              <span className="w-9 shrink-0 font-mono text-[9.5px] font-semibold text-[#e59a28]">{z.shortCode}</span>
              <span className="min-w-0 flex-1 truncate text-[11px]">{z.label}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function ZoneInspectorCard(p: { readonly zone: FarmWorldZone; readonly onEnterStage: (bg: StageBackgroundId, songId?: string) => void }) {
  const bgLabel = getBackgroundSpec(p.zone.backdropId).label;
  const songs = useMemo(
    () => p.zone.songIds.filter((id) => SONG_TITLE_BY_ID.has(id)).map((id) => ({ id, title: SONG_TITLE_BY_ID.get(id)! })),
    [p.zone.songIds],
  );
  return (
    <div data-testid="farm-zone-card"
      className="pointer-events-auto absolute right-3 bottom-3 z-20 w-[min(320px,calc(100%-24px))] rounded-xl border border-[#735535]/95 bg-[#1a120d]/94 p-3 shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#e59a28]">{p.zone.id}</div>
          <h3 className="truncate text-sm font-semibold text-[#f8ecd6]">{p.zone.label}</h3>
        </div>
        <span className="shrink-0 rounded border border-[#5f4730] bg-[#2a1d13] px-1.5 py-0.5 font-mono text-[9.5px] text-[#e6cfab]">{bgLabel}</span>
      </div>
      <p className="mt-1.5 text-[11.5px] leading-snug text-[#d4c4aa]">{p.zone.shortDesc}</p>
      <button type="button" data-testid="farm-zone-perform" onClick={() => p.onEnterStage(p.zone.backdropId)}
        className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#e59a28] px-3 py-1.5 font-mono text-[11px] font-bold tracking-wide text-[#1a120d] transition hover:bg-[#f2b14a]">
        <Sparkles className="size-3.5" />Perform on Stage
      </button>
      {songs.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-[#423223] pt-2">
          <div className="font-mono text-[9.5px] uppercase tracking-wider text-[#bfa98c]">Matching Songs</div>
          <div className="flex flex-wrap gap-1">
            {songs.map((song) => (
              <button key={song.id} type="button" data-testid={`farm-zone-song-${song.id}`} onClick={() => p.onEnterStage(p.zone.backdropId, song.id)}
                className="flex cursor-pointer items-center gap-1 rounded border border-[#5f4730] bg-[#261a11] px-2 py-0.5 text-[10.5px] text-[#f2dfbc] transition hover:border-[#e59a28] hover:text-[#ffe8b5]">
                <Music className="size-2.5 text-[#e59a28]" /><span>{song.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MapHeaderBar(p: { readonly listOpen: boolean; readonly onToggleList: () => void; readonly onReset: () => void; readonly onClose: () => void }) {
  const btnCls = "flex cursor-pointer items-center gap-1 rounded-md border border-[#5f4730] bg-[#261a11] px-2 py-1 font-mono text-[10.5px] text-[#f2dfc0] transition hover:border-[#e59a28] hover:text-[#ffe4a8]";
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#4b3826] bg-[#160f0b] px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <Compass className="size-4 shrink-0 text-[#e59a28]" />
        <h2 className="truncate font-mono text-xs font-bold uppercase tracking-wider text-[#f6d99c]">Travel the Farm · 18 Zones</h2>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" data-testid="farm-map-list-toggle" aria-pressed={p.listOpen} onClick={p.onToggleList} className={btnCls}>
          <List className="size-3.5 text-[#e59a28]" /><span>{p.listOpen ? "Hide Zones" : "18 Zones"}</span>
        </button>
        <button type="button" data-testid="farm-map-overview" onClick={p.onReset} className={btnCls}>
          <RotateCcw className="size-3.5 text-[#e59a28]" /><span>Overview</span>
        </button>
        <button type="button" aria-label="Close farm map" data-testid="farm-map-close" onClick={p.onClose}
          className="flex cursor-pointer items-center justify-center rounded-md border border-[#5f4730] bg-[#261a11] p-1 text-[#d4c4aa] transition hover:border-[#e59a28] hover:text-[#ffe4a8]">
          <X className="size-4" />
        </button>
      </div>
    </header>
  );
}

function ZonePinChips(p: {
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
  readonly chipRefs: React.RefObject<Record<string, HTMLButtonElement | null>>;
  readonly onHover: (id: string | null) => void;
  readonly onSelect: (z: FarmWorldZone) => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {FARM_WORLD_ZONES.map((z) => {
        const active = z.id === p.selectedId;
        const expanded = active || z.id === p.hoveredId;
        return (
          <button key={z.id} type="button" data-testid={`farm-pin-${z.id}`}
            ref={(el) => { p.chipRefs.current[z.id] = el; }}
            onMouseEnter={() => p.onHover(z.id)} onMouseLeave={() => p.onHover(null)}
            onClick={() => p.onSelect(z)} style={{ opacity: 0, left: 0, top: 0 }}
            className={`absolute cursor-pointer whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold shadow-md transition-colors ${
              active ? "z-30 border-[#ffe1a6] bg-[#e59a28] text-[#1a120d]" : "border-[#5f4730]/90 bg-[#1a120d]/88 text-[#f6d99c] hover:border-[#e59a28] hover:bg-[#2d1e12]"
            }`}>
            {expanded ? `${z.shortCode} · ${z.label}` : z.shortCode}
          </button>
        );
      })}
    </div>
  );
}

function useFarmMapController(onClose: () => void) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<FarmWorldSceneHandle | null>(null);
  const chipRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const handle = mountFarmWorldScene(host, FARM_WORLD_ZONES, {
      onLoadState(state, msg) { setLoadState(state); if (msg) setLoadError(msg); },
      onPickZone(zoneId) {
        const z = FARM_WORLD_ZONES.find((item) => item.id === zoneId);
        if (z) { setSelectedId(z.id); sceneRef.current?.flyToZone(z); }
      },
      onProjectChip(zoneId, x, y, visible) {
        const el = chipRefs.current[zoneId];
        if (!el) return;
        el.style.opacity = visible ? "1" : "0";
        el.style.pointerEvents = visible ? "auto" : "none";
        el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
      },
    });
    sceneRef.current = handle;
    return () => { sceneRef.current = null; handle.dispose(); };
  }, []);
  const selectZone = (zone: FarmWorldZone) => { setSelectedId(zone.id); sceneRef.current?.flyToZone(zone); };
  const resetOverview = () => { setSelectedId(null); sceneRef.current?.resetOverview(); };
  return { hostRef, chipRefs, loadState, loadError, selectedId, selectZone, resetOverview };
}

export default function FarmWorldMapModal({ onClose, onEnterStage }: FarmWorldMapModalProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const map = useFarmMapController(onClose);
  const selectedZone = useMemo(() => FARM_WORLD_ZONES.find((z) => z.id === map.selectedId) ?? null, [map.selectedId]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Travel the Farm 3D Map" data-testid="farm-world-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-xs">
      <div className="flex h-[min(780px,90vh)] w-[min(1260px,95vw)] flex-col overflow-hidden rounded-2xl border border-[#735535] bg-[#1a120d] shadow-[0_24px_64px_rgba(0,0,0,0.68)]">
        <MapHeaderBar listOpen={listOpen} onToggleList={() => setListOpen((v) => !v)} onReset={map.resetOverview} onClose={onClose} />
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#bfd6e8]">
          <div ref={map.hostRef} data-testid="farm-world-canvas" className="h-full w-full" />
          <ZonePinChips selectedId={map.selectedId} hoveredId={hoveredId} chipRefs={map.chipRefs} onHover={setHoveredId} onSelect={map.selectZone} />
          {map.loadState === "loading" && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#1a120d]/45 font-mono text-xs text-[#ffe4a8]">
              Loading Farm World Map (4.35 MB)…
            </div>
          )}
          {map.loadState === "error" && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#1a120d]/85 p-4 text-center font-mono text-xs text-[#ff9f8f]">
              {map.loadError || "Unable to load farm_world_map_v3.glb"}
            </div>
          )}
          {listOpen && <ZoneDirectoryList selectedId={map.selectedId} onSelect={map.selectZone} />}
          {selectedZone && <ZoneInspectorCard zone={selectedZone} onEnterStage={onEnterStage} />}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md border border-[#5f4730]/80 bg-[#1a120d]/82 px-2.5 py-1 font-mono text-[10px] text-[#e6cfab] backdrop-blur-sm">
            Drag to orbit · Scroll to zoom · Click any pin to jump
          </div>
        </div>
      </div>
    </div>
  );
}
