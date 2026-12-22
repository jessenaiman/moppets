import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Group, Panel, Separator, type Layout } from "react-resizable-panels";
import { useMoppet } from "../choirStores.ts";
import { MidiPanel } from "../midiPanel/MidiPanel.tsx";
import { ResponsiveSheetMusic } from "../sheetMusic/ResponsiveSheetMusic.tsx";
import { MixerExportRail } from "./MixerExportRail.tsx";
import { TrackTopBar } from "./TrackTopBar.tsx";

const StageDrawer = lazy(() => import("../../stage/StageDrawer.tsx"));
const SPLIT_STORAGE_KEY = "studio404-hero-split";

function readSavedSplit(): Layout | undefined {
  try {
    const raw = localStorage.getItem(SPLIT_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const stage = Number(parsed["stage-panel"]);
    const sheet = Number(parsed["sheet-panel"]);
    if (Number.isFinite(stage) && Number.isFinite(sheet) && stage >= 25 && sheet >= 25) {
      return { "stage-panel": stage, "sheet-panel": sheet };
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function saveSplit(layout: Layout): void {
  try {
    localStorage.setItem(SPLIT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage errors
  }
}

function HeroSplitArea(p: { stageOpen: boolean; castIds: readonly string[]; recordArmed: boolean }) {
  const defaultLayout = useMemo(() => readSavedSplit(), []);
  if (!p.stageOpen) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ResponsiveSheetMusic recordArmed={p.recordArmed} />
      </div>
    );
  }
  return (
    <Group id="studio404-hero-split" orientation="horizontal" defaultLayout={defaultLayout} onLayoutChanged={saveSplit} className="min-h-0 min-w-0 flex-1">
      <Panel id="stage-panel" defaultSize="52%" minSize="30%" className="flex min-h-0 min-w-0 flex-col">
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-xl border border-[#4b3d2d] bg-[#1a120d] shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
          <Suspense fallback={<div className="flex h-full w-full items-center justify-center bg-[#1a120d] font-mono text-xs text-[var(--desk-ink-muted)]">Cueing Studio 404 stage…</div>}>
            <StageDrawer castIds={p.castIds} />
          </Suspense>
        </div>
      </Panel>
      <Separator
        aria-label="Resize stage and sheet music"
        className="group relative mx-1 flex w-[6px] shrink-0 cursor-col-resize items-center justify-center rounded-full transition-colors hover:bg-[#d9a453]/35 data-[separator=active]:bg-[#d9a453]/60 focus-visible:outline-2 focus-visible:outline-[#d9a453]"
      >
        <span aria-hidden="true" className="h-10 w-[2px] rounded-full bg-[#4b3d2d] transition-colors group-hover:bg-[#d9a453]" />
      </Separator>
      <Panel id="sheet-panel" defaultSize="48%" minSize="28%" className="flex min-h-0 min-w-0 flex-col">
        <ResponsiveSheetMusic recordArmed={p.recordArmed} />
      </Panel>
    </Group>
  );
}

export function TrackDeskApp() {
  const [mixerOpen, setMixerOpen] = useState(() => (typeof window === "undefined" ? false : window.innerWidth >= 1560));
  const [stageOpen, setStageOpen] = useState(true);
  const [recordArmed, setRecordArmed] = useState(false);
  const piece = useMoppet((s) => s.piece);

  const stageCastIds = useMemo(() => {
    const raw = piece.stage?.filter((id) => id !== "band");
    return [...new Set(raw?.length ? raw : piece.tracks.map((t) => t.id))];
  }, [piece.stage, piece.tracks]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1400) setMixerOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className="desk-console-bg flex h-screen w-screen flex-col overflow-hidden text-[#f4ecdd]">
      <TrackTopBar
        mixerOpen={mixerOpen} toggleMixer={() => setMixerOpen((v) => !v)}
        stageOpen={stageOpen} toggleStage={() => setStageOpen((v) => !v)}
        recordArmed={recordArmed} toggleRecord={() => setRecordArmed((v) => !v)}
      />
      <main className="flex min-h-0 flex-1 gap-2 overflow-hidden p-2.5">
        <HeroSplitArea stageOpen={stageOpen} castIds={stageCastIds} recordArmed={recordArmed} />
        {mixerOpen && <MixerExportRail />}
      </main>
      <MidiPanel recordArmed={recordArmed} />
    </div>
  );
}
