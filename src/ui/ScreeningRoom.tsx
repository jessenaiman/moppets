/**
 * Integrated Live Theater View (default primary view in the unified Studio 404 app):
 *  - Shares live CHIMERA playback, song state, world, camera, and caption mode with `Studio & MIDI`
 *    (zero page reload or audio interruption when switching views!)
 *  - Full-width 16:9 3D stage with connected rainbow speech bubbles, 3D-anchored rising notes,
 *    per-singer colored floor rings, and a live colored singer legend strip below the stage
 *  - YouTube 1080p Export toolbar: 1-click Export Full Song (auto-rewind + intro/outro cards +
 *    burned-in bubbles/notes), Title Cards toggle, manual Record Clip, and synced .SRT captions
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  Clapperboard,
  Film,
  Music2,
  Pause,
  Play,
  SlidersHorizontal,
  Square,
  Subtitles,
  Tv,
  Video,
} from "lucide-react";
import { useAudio } from "../audio/audio.ts";
import { auditionNote } from "../choir/live.ts";
import { play, pose, seek, stop as stopEnsemble, useEnsemble } from "../choir/ensemble.ts";
import { stageVoicesForPiece } from "../choir/stageCast.ts";
import { useMoppet, type Lesson } from "../choir/store.ts";
import { pieceSeconds } from "../choir/timeline.ts";
import { canRecordClip } from "../stage/recordClip.ts";
import {
  useStageView,
  type AppViewMode,
  type StageCameraPreset,
  type StageCaptionMode,
} from "../stage/stageViewStore.ts";
import { resolveStageWorld, STAGE_WORLD_LIST, type StageWorldId } from "../stage/stageWorlds.ts";
import { buildCatalog } from "./SongNavigator.tsx";

const fmt = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, "0")}`;

const CAMERA_OPTIONS: readonly { id: StageCameraPreset; label: string }[] = [
  { id: "authored", label: "Auto Cam" },
  { id: "wide", label: "Wide" },
  { id: "closeup", label: "Close" },
  { id: "low-angle", label: "Low" },
];

const CAPTION_OPTIONS: readonly { id: StageCaptionMode; label: string }[] = [
  { id: "bubbles", label: "Bubbles" },
  { id: "subtitles", label: "Subtitles" },
  { id: "off", label: "Off" },
];

export interface TheaterViewProps {
  readonly stageNode: ReactNode;
  readonly recordingClip: boolean;
  readonly exportingFullSong: boolean;
  readonly exportStatusText: string;
  readonly onToggleRecordClip: () => void;
  readonly onExportFullSong: () => void;
  readonly onDownloadSrt: () => void;
  readonly onSwitchView: (view: AppViewMode) => void;
  readonly onSelectLesson: (id: Lesson) => void;
}

export function TheaterView({
  stageNode,
  recordingClip,
  exportingFullSong,
  exportStatusText,
  onToggleRecordClip,
  onExportFullSong,
  onDownloadSrt,
  onSwitchView,
  onSelectLesson,
}: TheaterViewProps) {
  const piece = useMoppet((s) => s.piece);
  const lesson = useMoppet((s) => s.lesson);
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const selectVoice = useMoppet((s) => s.select);

  const status = useEnsemble((s) => s.status);
  const time = useEnsemble((s) => s.time);
  const duration = useEnsemble((s) => s.duration);
  const ensembleMessage = useEnsemble((s) => s.message);

  const startAudio = useAudio((s) => s.start);
  const worldId = useAudio((s) => s.world);
  const setWorld = useAudio((s) => s.setWorld);

  const cameraMode = useStageView((s) => s.cameraMode);
  const setCameraMode = useStageView((s) => s.setCameraMode);
  const captionMode = useStageView((s) => s.captionMode);
  const setCaptionMode = useStageView((s) => s.setCaptionMode);
  const titleCardsEnabled = useStageView((s) => s.titleCardsEnabled);
  const setTitleCardsEnabled = useStageView((s) => s.setTitleCardsEnabled);

  const catalog = useMemo(() => buildCatalog(studio404), [studio404]);
  const stageSingers = useMemo(
    () => stageVoicesForPiece(piece, voices, studio404),
    [piece, voices, studio404],
  );

  const isPlaying = status === "playing" || status === "buffering";
  const isBusy = status === "preparing" || status === "rendering";
  const shown = Math.max(1, duration || pieceSeconds(piece));
  const worldSpec = resolveStageWorld(worldId);

  // Track which onstage singers are actively singing for the live colored legend bar
  const [activeSingers, setActiveSingers] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!isPlaying) {
      setActiveSingers((prev) => (Object.keys(prev).length > 0 ? {} : prev));
      return;
    }
    let raf = 0;
    let lastSig = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const next: Record<string, boolean> = {};
      const ids: string[] = [];
      for (const sv of stageSingers) {
        const p = pose(sv.id);
        if (p?.singing && p.level > 0.04) {
          next[sv.id] = true;
          ids.push(sv.id);
        }
      }
      const sig = ids.join(",");
      if (sig !== lastSig) {
        lastSig = sig;
        setActiveSingers(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, stageSingers]);

  const anyRecording = recordingClip || exportingFullSong;
  const notice = exportStatusText || ensembleMessage;

  return (
    <main
      className="min-h-screen w-full bg-[#140f0d] px-3 py-3 text-[#fff4df] sm:px-6 sm:py-4"
      data-testid="theater-view"
    >
      <div className="mx-auto flex max-w-[1040px] flex-col gap-2.5">
        {/* Top Unified Mode Switcher + Stage / Lyrics Controls */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#3a2b24] pb-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Primary 2-View Switcher: Theater | Studio & MIDI */}
            <div
              role="tablist"
              aria-label="Workspace view"
              className="inline-flex items-center rounded-lg border border-[#4a372e] bg-[#1e1511] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected="true"
                data-testid="view-tab-theater"
                onClick={() => onSwitchView("theater")}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#D9A75C] px-3 py-1.5 text-xs font-bold text-[#140f0d] shadow-sm cursor-pointer"
              >
                <Tv className="size-3.5" />
                Theater
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                data-testid="view-tab-studio"
                onClick={() => onSwitchView("studio")}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-[#d9cbb8] hover:text-white cursor-pointer"
              >
                <Music2 className="size-3.5" />
                Studio &amp; MIDI
              </button>
            </div>

            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-[#fff6e5] sm:text-xl">
                {piece.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Lyrics Display Mode: Bubbles | Subtitles | Off */}
            <div
              role="group"
              aria-label="Lyrics display mode"
              className="inline-flex items-center rounded-lg border border-[#4a372e] bg-[#1b1310] p-0.5 text-xs"
            >
              {CAPTION_OPTIONS.map((opt) => {
                const active = captionMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`caption-mode-${opt.id}`}
                    onClick={() => setCaptionMode(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[#2c211b] text-[#fff6e5] shadow-sm ring-1 ring-[#D9A75C]/60"
                        : "text-[#bfa993] hover:text-[#fff6e5]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Stage World Selector */}
            <select
              aria-label="Stage world"
              value={worldId}
              onChange={(e) => setWorld(e.target.value as StageWorldId)}
              className="h-8 rounded-lg border border-[#4a372e] bg-[#1b1310] px-2.5 text-xs font-semibold text-[#fff4df] cursor-pointer"
            >
              {STAGE_WORLD_LIST.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.shortLabel}
                </option>
              ))}
            </select>

            {/* Camera Selector */}
            <select
              aria-label="Stage camera"
              value={cameraMode}
              onChange={(e) => setCameraMode(e.target.value as StageCameraPreset)}
              className="h-8 rounded-lg border border-[#4a372e] bg-[#1b1310] px-2.5 text-xs font-semibold text-[#fff4df] cursor-pointer"
            >
              {CAMERA_OPTIONS.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>

            <nav className="hidden items-center gap-2.5 pl-1 text-xs text-[#cbb8a4] underline-offset-4 md:inline-flex">
              <a className="hover:text-white hover:underline" href="?cast">
                Cast
              </a>
              <a className="hover:text-white hover:underline" href="?inspector">
                Inspector
              </a>
              <a className="hover:text-white hover:underline" href="?scale">
                Size Chart
              </a>
              <a className="hover:text-white hover:underline" href={`?songbook=${encodeURIComponent(lesson)}`}>
                Songbook
              </a>
            </nav>
          </div>
        </header>

        {/* Stage Status Eyebrow */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Onstage singers">
            {stageSingers.map((sv) => {
              const singingNow = Boolean(activeSingers[sv.id]);
              return (
                <button
                  key={sv.id}
                  type="button"
                  title={`Click to audition ${sv.name}`}
                  onClick={() => {
                    const idx = voices.findIndex((v) => v.id === sv.id);
                    if (idx >= 0) {
                      selectVoice(idx);
                      const v = voices[idx]!;
                      void startAudio();
                      const mid = Math.round((v.register[0] + v.register[1]) / 2);
                      void auditionNote(v, mid, "la", 360);
                    }
                  }}
                  style={{
                    borderColor: singingNow ? sv.color : `${sv.color}44`,
                    backgroundColor: singingNow ? `${sv.color}26` : "rgba(26, 18, 15, 0.85)",
                    boxShadow: singingNow ? `0 0 14px ${sv.color}66` : "none",
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-[#fff4df] transition-all cursor-pointer"
                >
                  <span
                    className="size-2.5 rounded-full transition-transform"
                    style={{
                      backgroundColor: sv.color,
                      boxShadow: `0 0 ${singingNow ? 10 : 4}px ${sv.color}`,
                      transform: singingNow ? "scale(1.25)" : "scale(1)",
                    }}
                  />
                  <span>{sv.name}</span>
                </button>
              );
            })}
          </div>
          <span className="font-mono text-xs text-[#9decd5]">
            {worldSpec.label} · {worldSpec.acousticBadge}
          </span>
        </div>

        {/* Full-Width 16:9 Cinema Stage */}
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#775846]/70 bg-[#0d070a] shadow-2xl"
          data-testid="screening-room-stage"
        >
          {stageNode}
        </motion.div>

        {/* Playback + 1080p YouTube Video & .SRT Export Deck */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-[#614738]/75 bg-[#201612] px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-testid="moppet-play"
              disabled={isBusy}
              onClick={() => void play(startAudio)}
              style={{ color: "#04140e" }}
              className="moppet-play inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-500 px-3.5 py-1.5 text-sm font-bold text-[#04140e] hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              {isPlaying ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
              {isPlaying ? "Pause" : isBusy ? "Rendering…" : "Play Live"}
            </button>

            <button
              type="button"
              aria-label="Stop playback"
              disabled={status === "idle" && !anyRecording}
              onClick={stopEnsemble}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-[#6d5141] bg-[#16100e] text-[#fff4df] disabled:opacity-40 cursor-pointer"
            >
              <Square className="size-3.5 fill-current" />
            </button>

            <div className="flex min-w-[160px] flex-1 items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-[#d5c5b2]">{fmt(time)}</span>
              <input
                aria-label="Song position"
                type="range"
                min={0}
                max={shown}
                step={0.05}
                value={Math.min(time, shown)}
                onChange={(e) => seek(Number(e.target.value))}
                className="flex-1 accent-emerald-400 cursor-pointer"
              />
              <span className="font-mono text-xs tabular-nums text-[#d5c5b2]">{fmt(shown)}</span>
            </div>
          </div>

          {/* YouTube 1080p Production Export Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3b2c24] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {canRecordClip() && (
                <>
                  <button
                    type="button"
                    data-testid="export-full-song-button"
                    onClick={onExportFullSong}
                    aria-pressed={exportingFullSong}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      exportingFullSong
                        ? "border-rose-400 bg-rose-500/25 text-rose-100 animate-pulse"
                        : "border-[#D9A75C] bg-[#D9A75C]/20 text-[#fff4df] hover:bg-[#D9A75C]/30"
                    }`}
                  >
                    <Film className="size-3.5 text-[#D9A75C]" />
                    {exportingFullSong ? "Stop & Save Now" : "Export Full Song (1080p)"}
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-title-cards"
                    aria-pressed={titleCardsEnabled}
                    disabled={anyRecording}
                    onClick={() => setTitleCardsEnabled(!titleCardsEnabled)}
                    title="Include animated Studio 404 Intro & Outro Song Title Cards in Full-Song YouTube exports"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                      titleCardsEnabled
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : "border-[#5d4537] bg-[#16100e] text-[#bba793]"
                    }`}
                  >
                    <Clapperboard className="size-3.5" />
                    Title Cards: {titleCardsEnabled ? "On" : "Off"}
                  </button>

                  <button
                    type="button"
                    data-testid="record-clip-button"
                    disabled={exportingFullSong}
                    onClick={onToggleRecordClip}
                    aria-pressed={recordingClip}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer ${
                      recordingClip
                        ? "border-rose-400 bg-rose-500/25 text-rose-100 animate-pulse"
                        : "border-[#5d4537] bg-[#16100e] text-[#fff4df] hover:border-emerald-400/60"
                    }`}
                  >
                    <Video className="size-3.5" />
                    {recordingClip ? "Stop Clip" : "Record Clip"}
                  </button>
                </>
              )}

              <button
                type="button"
                data-testid="download-srt-button"
                onClick={onDownloadSrt}
                title="Download YouTube-ready .srt subtitle file synced to this song (including Intro Card offset when Title Cards are On)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#5d4537] bg-[#16100e] px-2.5 py-1.5 text-xs font-semibold text-[#fff4df] hover:border-[#D9A75C] cursor-pointer"
              >
                <Subtitles className="size-3.5 text-[#38CFFF]" />
                Download .SRT
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSwitchView("studio")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#4a372e] bg-[#16100e] px-2.5 py-1.5 text-xs font-semibold text-[#d9cbb8] hover:border-[#D9A75C] hover:text-white cursor-pointer"
            >
              <SlidersHorizontal className="size-3.5" />
              Edit Notes &amp; MIDI
            </button>
          </div>
        </div>

        {notice && (
          <p role="status" className="font-mono text-xs text-[#9decd5]">
            {notice}
          </p>
        )}

        {/* Fast In-Place Song Catalog Grid (zero page reload!) */}
        <nav aria-label="Animated performances" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {catalog.map((item) => {
            const selected = item.id === lesson;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={selected ? "page" : undefined}
                onClick={() => onSelectLesson(item.id)}
                className={`group flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                  selected
                    ? "border-[#2EE6B8] bg-[#1b332b] text-[#fff8eb]"
                    : "border-[#5a4236] bg-[#1a120f] text-[#efe3d0] hover:border-[#D9A75C] hover:bg-[#231814]"
                }`}
              >
                <strong className="block truncate text-xs font-bold sm:text-sm">{item.title}</strong>
                {item.cast.length > 0 && (
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {item.cast.slice(0, 5).map((c) => (
                      <span
                        key={`${item.id}-${c.id}`}
                        className="size-2 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </main>
  );
}
