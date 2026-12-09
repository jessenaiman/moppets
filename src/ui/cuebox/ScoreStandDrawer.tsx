/**
 * Slide-out VexFlow Score Stand & Seek Scrubber Drawer (`[N]`) + One-Click WAV Export.
 */
import { seek } from "../../choir/ensemble.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";
import { ResponsiveSheetMusic } from "./ResponsiveSheetMusic.tsx";

export function ScoreStandDrawer({
  open,
  onClose,
  playing,
  onTogglePlay,
  onExportWav,
  exportingWav,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly playing: boolean;
  readonly onTogglePlay: () => void;
  readonly onExportWav: () => void;
  readonly exportingWav: boolean;
}) {
  const ensembleStatus = useEnsemble((s) => s.status);
  const ensembleTime = useEnsemble((s) => s.time);
  const ensembleDuration = useEnsemble((s) => s.duration);
  const pieceTitle = useMoppet((s) => s.piece.title);

  if (!open) return null;

  const maxDuration = Math.max(0.1, ensembleDuration);

  return (
    <aside
      data-testid="score-stand-drawer"
      aria-label="Music & Score Stand"
      className="pointer-events-auto fixed top-3 bottom-16 left-3 z-30 flex w-[min(94vw,42rem)] flex-col overflow-hidden rounded-xl border border-[#5B4D38]/85 bg-[#141210]/96 p-3 shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold tracking-wider text-[#F6D38E] uppercase">
            Score Stand [N]
          </span>
          <span className="text-[11px] text-[#C8BFB2]">{pieceTitle}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className={`rounded border px-2.5 py-0.5 text-xs font-semibold ${
              playing
                ? "border-[#FF9B42] bg-[#301D10] text-[#FFBE78]"
                : "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
            }`}
          >
            {playing ? "Stop" : "Play"}
          </button>
          <button
            type="button"
            disabled={exportingWav}
            onClick={onExportWav}
            className="rounded border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {exportingWav ? "WAV…" : "Export WAV"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/15 px-2 py-0.5 text-[11px] text-[#C8BFB2] hover:text-white"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="mb-2 flex items-center gap-2 rounded-lg border border-white/10 bg-[#191613] px-2.5 py-1.5 text-[11px] text-[#D8CFC2]">
        <span className="font-mono text-[#7EF0B1] tabular-nums">
          {ensembleTime.toFixed(1)}s / {maxDuration.toFixed(1)}s
        </span>
        <input
          type="range"
          aria-label="Seek Score Time"
          min={0}
          max={maxDuration}
          step={0.1}
          value={Math.min(ensembleTime, maxDuration)}
          onChange={(e) => seek(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-[#D9A75C]"
        />
        <span className="text-[10px] tracking-wider text-[#9E9587] uppercase">
          {ensembleStatus}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 overflow-y-auto rounded-lg border border-white/10">
        <ResponsiveSheetMusic />
      </div>
    </aside>
  );
}
