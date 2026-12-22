import { Compass } from "lucide-react";
import { STAGE_BACKGROUNDS, type StageBackgroundId } from "./stageBackgrounds.ts";

interface StageTopBarProps {
  readonly title: string;
  readonly castLabel: string;
  readonly bgId: StageBackgroundId;
  readonly onSelectBg: (id: StageBackgroundId) => void;
  readonly onOpenMap: () => void;
  readonly loading: { readonly loaded: number; readonly total: number };
}

export function StageTopBar({ title, castLabel, bgId, onSelectBg, onOpenMap, loading }: StageTopBarProps) {
  const isLoading = loading.total > 0 && loading.loaded < loading.total;
  const idx = Math.max(0, STAGE_BACKGROUNDS.findIndex((b) => b.id === bgId));
  const stepBg = (delta: number) => {
    const next = STAGE_BACKGROUNDS[(idx + delta + STAGE_BACKGROUNDS.length) % STAGE_BACKGROUNDS.length]!;
    onSelectBg(next.id);
  };
  return (
    <div className="pointer-events-none absolute top-2 right-2.5 left-2.5 flex items-start justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded border border-[#5f4730]/80 bg-[#1a120d]/84 px-2 py-0.5 font-mono text-[10px] tracking-wide text-[#f2d39c] backdrop-blur-sm">
          <span className="inline-block size-1.5 shrink-0 rounded-full bg-[#e59a28]" />
          <span className="uppercase">Stage</span><span className="text-[#a89075]">·</span>
          <span className="text-[#f4ead8]">{title}</span><span className="text-[#a89075]">·</span>
          <span className="text-[#cbb69a]">{castLabel}</span>
        </div>
        {isLoading && (
          <div data-testid="stage-loading-badge" className="flex items-center gap-1.5 rounded border border-[#b98134]/90 bg-[#2d1e0e]/90 px-2 py-0.5 font-mono text-[10px] tracking-wide text-[#ffd98a] backdrop-blur-sm">
            <span className="inline-block size-1.5 animate-pulse rounded-full bg-[#ffbe45]" />
            <span>Loading 3D cast… ({loading.loaded}/{loading.total})</span>
          </div>
        )}
      </div>
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          data-testid="travel-farm-btn"
          onClick={onOpenMap}
          className="flex cursor-pointer items-center gap-1 rounded-md border border-[#8a6536]/90 bg-[#2a1c12]/92 px-2 py-1 font-mono text-[10px] font-semibold tracking-wide text-[#f6d99c] backdrop-blur-sm transition hover:border-[#e59a28] hover:bg-[#3a2716] hover:text-[#ffe7b3]"
        >
          <Compass className="size-3 text-[#e59a28]" />
          <span>Travel Farm</span>
        </button>
        <div role="group" aria-label="Stage background" className="flex shrink-0 items-center gap-0.5 rounded-md border border-[#5f4730]/85 bg-[#1a120d]/88 p-0.5 backdrop-blur-sm">
          <button type="button" aria-label="Previous stage background" onClick={() => stepBg(-1)}
            className="cursor-pointer rounded px-1.5 py-0.5 font-mono text-[11px] leading-none text-[#bba68c] hover:bg-[#2a1d13] hover:text-[#f6d99c]">‹</button>
          <select
            aria-label="Stage background"
            data-testid="stage-bg-select"
            value={bgId}
            onChange={(e) => onSelectBg(e.target.value as StageBackgroundId)}
            className="cursor-pointer rounded border border-[#684d33]/75 bg-[#2a1c12] px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-[#f6d99c] focus-visible:outline-1 focus-visible:outline-[#e59a28]"
          >
            {STAGE_BACKGROUNDS.map((bg) => (
              <option key={bg.id} value={bg.id}>{bg.label}</option>
            ))}
          </select>
          <button type="button" aria-label="Next stage background" onClick={() => stepBg(1)}
            className="cursor-pointer rounded px-1.5 py-0.5 font-mono text-[11px] leading-none text-[#bba68c] hover:bg-[#2a1d13] hover:text-[#f6d99c]">›</button>
        </div>
      </div>
    </div>
  );
}

interface StageClipBarProps {
  readonly castIds: readonly string[];
  readonly formatCastName: (id: string) => string;
  readonly clipsById: Readonly<Record<string, readonly string[]>>;
  readonly clipOverrides: Readonly<Record<string, string>>;
  readonly onClipChange: (canonId: string, clip: string) => void;
}

export function StageClipBar({ castIds, formatCastName, clipsById, clipOverrides, onClipChange }: StageClipBarProps) {
  const clipActors = castIds.filter((id) => (clipsById[id]?.length ?? 0) > 0);
  if (clipActors.length === 0) return null;
  return (
    <div data-testid="stage-clip-controls" className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-[#5f4730]/75 bg-[#1a120d] px-2 py-1">
      {clipActors.map((id) => {
        const clips = clipsById[id] ?? [];
        const val = clipOverrides[id] ?? "auto";
        return (
          <label key={id} className="flex shrink-0 items-center gap-1 rounded bg-[#2a1c12] px-1 py-0.5 font-mono text-[9.5px] text-[#e6cfab]">
            <span className="text-[#f2c879]">{formatCastName(id)}</span>
            <select
              aria-label={`${formatCastName(id)} animation clip`}
              data-testid={`stage-clip-${id}`}
              value={val}
              onChange={(e) => onClipChange(id, e.target.value)}
              className="max-w-[82px] cursor-pointer rounded border border-[#684d33]/80 bg-[#1a120d] px-0.5 py-0.5 font-mono text-[9.5px] text-[#f4ead8] focus-visible:outline-1 focus-visible:outline-[#e59a28]"
            >
              <option value="auto">Auto</option>
              {clips.map((clip) => (
                <option key={clip} value={clip}>{clip}</option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}
