import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useMoppet } from "../choirStores.ts";
import { MidiPanel } from "../midiPanel/MidiPanel.tsx";
import { ResponsiveSheetMusic } from "../sheetMusic/ResponsiveSheetMusic.tsx";
import { MixerExportRail } from "./MixerExportRail.tsx";
import { TrackTopBar } from "./TrackTopBar.tsx";

const StageDrawer = lazy(() => import("../../stage/StageDrawer.tsx"));

export function TrackDeskApp() {
  const [mixerOpen, setMixerOpen] = useState(() => (typeof window === "undefined" ? true : window.innerWidth >= 1100));
  const [stageOpen, setStageOpen] = useState(false);
  const [recordArmed, setRecordArmed] = useState(false);
  const piece = useMoppet((s) => s.piece);

  const stageCastIds = useMemo(() => {
    const raw = piece.stage?.filter((id) => id !== "band");
    return [...new Set(raw?.length ? raw : piece.tracks.map((t) => t.id))];
  }, [piece.stage, piece.tracks]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 960) setMixerOpen(false);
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
      <main className="flex min-h-0 flex-1 gap-2.5 overflow-hidden p-2.5">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ResponsiveSheetMusic recordArmed={recordArmed} />
        </div>
        {mixerOpen && <MixerExportRail />}
      </main>
      {stageOpen && (
        <div className="shrink-0 border-t border-[#4b3d2d] bg-[#0e0b08] shadow-[0_-10px_24px_rgba(0,0,0,0.45)]">
          <Suspense fallback={<div className="flex h-60 items-center justify-center bg-[#0e0b08] font-mono text-xs text-[#b7a994]">Cueing Studio 404 stage…</div>}>
            <StageDrawer castIds={stageCastIds} />
          </Suspense>
        </div>
      )}
      <MidiPanel recordArmed={recordArmed} />
    </div>
  );
}
