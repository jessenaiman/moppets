/**
 * Always-Visible Responsive Sheet Music Stand powered by VexFlow 5.11.0 (`compose`, `Sheet`,
 * `ContinuousLayout`, `PercussionMap`, `Publication`, `ScoreNavigation`):
 * - Condensed Grand/Choir Score by default (`stemPolicy: 'active-voices'`, braced staves, aligned `textLanes: 'system'`),
 *   toggleable to Open Choir staves (`Open`) and full Band staves (`+ Band` with `PercussionMap` drum notation).
 * - Clicking any singer pill extracts their individual part (`compressRests: true` multimeasure rests).
 * - Direct `.song` editing via `Edit <file>.song` or clicking any note on the staff (`-`/`+`, `ArrowUp`/`ArrowDown`).
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Drum, Expand, Layers, LocateFixed, Minimize, Moon, Music2, Pause, Pencil, Play, Printer, RotateCcw, Save, Square, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAudio } from "../../audio/audio.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import { play, stop, useEnsemble } from "../../choir/ensemble.ts";
import { currentFile, useMoppet } from "../../choir/store.ts";
import { useStageDirector } from "../../stage/stageDirectorStore.ts";
import { ChoirScore, SpokenSkitScript, type ScoreLayoutMode } from "../ChoirScore.tsx";
import { buildPublicationPages } from "../vexScore.ts";
import { buildPieceVoiceSpecs, type PieceVoiceSpec } from "./voiceSpecs.ts";

const SongFileEditor = lazy(() =>
  import("../SongFileEditor.tsx").then((m) => ({ default: m.SongFileEditor })),
);
const RehearsalStaffPanel = lazy(() =>
  import("../StaffEditor.tsx").then((m) => ({ default: m.RehearsalStaffPanel })),
);

export function ResponsiveSheetMusic() {
  const piece = useMoppet((s) => s.piece);
  const lesson = useMoppet((s) => s.lesson);
  const songEdits = useMoppet((s) => s.songEdits);
  const saveSongFile = useMoppet((s) => s.saveSongFile);
  const revertSongFile = useMoppet((s) => s.revertSongFile);
  const voices = useMoppet((s) => s.voices);
  const select = useMoppet((s) => s.select);
  const studio404 = useMoppet((s) => s.studio404);
  const startAudio = useAudio((s) => s.start);
  const ensembleStatus = useEnsemble((s) => s.status);
  const setStagePaused = useStageDirector((s) => s.setStagePaused);
  const isPlaying = ensembleStatus === "playing";
  const isBusy = ensembleStatus === "rendering" || ensembleStatus === "buffering";

  const [visibleVoiceIds, setVisibleVoiceIds] = useState<string[] | "all">("all");
  const [layoutMode, setLayoutMode] = useState<ScoreLayoutMode>("condensed");
  const [showBand, setShowBand] = useState(true);
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [standZoom, setStandZoom] = useState(100);
  const [expandedZoom, setExpandedZoom] = useState(80);
  const [follow, setFollow] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const zoom = expanded ? expandedZoom : standZoom;
  const setZoom = expanded ? setExpandedZoom : setStandZoom;

  useEffect(() => {
    setStagePaused(expanded);
    return () => setStagePaused(false);
  }, [expanded, setStagePaused]);

  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);

  const fileStatus = useMemo(() => {
    void songEdits;
    return currentFile(lesson);
  }, [lesson, songEdits]);

  const allVoiceSpecs = useMemo(
    () => buildPieceVoiceSpecs(piece, voices, studio404),
    [piece, voices, studio404],
  );

  const groupedVoices = useMemo(() => {
    const groups = new Map<string, PieceVoiceSpec[]>();
    for (const sp of allVoiceSpecs) {
      const list = groups.get(sp.group) ?? [];
      list.push(sp);
      groups.set(sp.group, list);
    }
    return [...groups.entries()];
  }, [allVoiceSpecs]);

  const pieceHasBand = useMemo(() => hasAccompaniment(piece), [piece]);

  useEffect(() => {
    setVisibleVoiceIds("all");
    setFollow(true);
    setEditMode(false);
  }, [lesson]);

  useEffect(() => {
    if (ensembleStatus === "playing" || ensembleStatus === "buffering") {
      setFollow(true);
    }
  }, [ensembleStatus]);

  const isPaper = surface === "paper";

  const toggleVoicePill = (voiceId: string) => {
    const idx = voices.findIndex((v) => v.id === voiceId);
    if (idx >= 0) select(idx);
    if (visibleVoiceIds === "all") {
      setVisibleVoiceIds([voiceId]);
      return;
    }
    if (visibleVoiceIds.length === 1 && visibleVoiceIds[0] === voiceId) {
      setVisibleVoiceIds("all");
      return;
    }
    setVisibleVoiceIds([voiceId]);
  };

  const toggleGroupPill = (groupSpecs: readonly PieceVoiceSpec[]) => {
    const ids = groupSpecs.map((s) => s.id);
    if (
      Array.isArray(visibleVoiceIds) &&
      visibleVoiceIds.length === ids.length &&
      ids.every((id) => visibleVoiceIds.includes(id))
    ) {
      setVisibleVoiceIds("all");
    } else {
      setVisibleVoiceIds(ids);
    }
  };

  const handleDownloadPublicationSvg = () => {
    try {
      const result = buildPublicationPages(piece, {
        voices,
        studio404,
        inkTheme: "paper",
        lyricsReady: true,
        visibleVoiceIds,
        layoutMode,
        showBand,
      });
      if (!result.pages.length) return;
      const svgMarkup = result.toSVG(1);
      const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${piece.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-score.svg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error("Publication SVG export failed:", err);
    }
  };

  const meterLabel = piece.meter?.trim() || "4/4";

  return (
    <section
      aria-label="Sheet music stand"
      data-testid="responsive-sheet-music"
      className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#34302A] bg-[#161513] shadow-lg ${expanded ? "fixed inset-1 z-50" : ""}`}
    >
      {/* Conductor's Stand Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#2E2B26] bg-[#1D1B18] px-3 py-1.5">
        <div className="min-w-0 flex flex-col">
          <h2 className="truncate text-sm font-bold leading-tight text-[#F4EFE6]">{piece.title}</h2>
          <span className="truncate text-[11px] tabular-nums text-[#B7AEA0]">
            {piece.kind === "skit"
              ? `Stage Play Script · ${piece.scenes?.length ?? 1} scenes`
              : `${piece.key} ${piece.mode} · ${meterLabel} · ${piece.bpm} BPM`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {expanded && (
            <>
              <Button
                type="button"
                size="sm"
                data-testid="sheet-play"
                disabled={isBusy}
                onClick={() => void play(startAudio)}
                title="Play audio and follow the sheet music without 3D stage animation"
                className="h-7 bg-[#34D399] px-2.5 text-xs font-bold text-[#051A12] hover:bg-[#4ade80]"
              >
                {isPlaying ? <Pause className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
                {isPlaying ? "Pause" : isBusy ? "…" : "Play"}
              </Button>
              {ensembleStatus !== "idle" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Stop sheet playback"
                  onClick={stop}
                  className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#F4EFE6] hover:border-[#D9A75C]"
                >
                  <Square className="size-3 fill-current" />
                </Button>
              )}
            </>
          )}
          {!editMode && piece.kind !== "skit" && allVoiceSpecs.length > 1 && visibleVoiceIds === "all" && (
            <button
              type="button"
              aria-pressed={layoutMode === "open"}
              onClick={() => setLayoutMode((m) => (m === "condensed" ? "open" : "condensed"))}
              title="Switch between Condensed Grand/Choir staves and Open separate singer staves"
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer ${
                layoutMode === "open"
                  ? "border-[#D9A75C] bg-[#282015] text-[#F5B851]"
                  : "border-[#3B362E] bg-[#121110] text-[#F4EFE6] hover:border-[#D9A75C]"
              }`}
            >
              <Layers className="size-3.5" />
              {layoutMode === "condensed" ? "Condensed" : "Open Staves"}
            </button>
          )}

          {!editMode && piece.kind !== "skit" && pieceHasBand && (
            <button
              type="button"
              aria-pressed={showBand}
              onClick={() => setShowBand((v) => !v)}
              title="Toggle MIDI Band staves (Keys, Bass, PercussionMap Drum-set)"
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer ${
                showBand
                  ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]"
                  : "border-[#3B362E] bg-[#121110] text-[#B7AEA0] hover:text-[#F4EFE6]"
              }`}
            >
              <Drum className="size-3.5" />
              + Band
            </button>
          )}

          {!editMode && piece.kind !== "skit" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadPublicationSvg}
              title="Export VexFlow 5.11.0 Publication SVG"
              className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#B7AEA0] hover:text-[#F4EFE6]"
            >
              <Printer className="size-3.5" />
              SVG
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
            className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#F4EFE6]"
          >
            {expanded ? <Minimize size={14} /> : <Expand size={14} />} {expanded ? "Restore" : "Expand"}
          </Button>

          <button
            type="button"
            data-testid="score-follow-toggle"
            aria-pressed={follow}
            onClick={() => setFollow((v) => !v)}
            title={
              follow
                ? "Auto-following the live playhead (scroll manually anytime to read ahead)"
                : "Click to snap back and follow the live playhead"
            }
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer transition-colors ${
              follow
                ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]"
                : "border-[#D9A75C] bg-[#282015] text-[#F5B851] hover:bg-[#33281A]"
            }`}
          >
            <LocateFixed className="size-3.5" />
            {follow ? "Following" : "Follow"}
          </button>

          <ToggleGroup
            type="single"
            value={String(zoom)}
            onValueChange={(val) => {
              if (val) setZoom(Number(val));
            }}
            size="sm"
            aria-label="Score zoom"
            className="rounded-lg border border-[#3B362E] bg-[#121110] p-0.5"
          >
            {[80, 100, 125].map((percent) => (
              <ToggleGroupItem
                key={percent}
                value={String(percent)}
                className="h-6 px-1.5 text-xs font-semibold text-[#B7AEA0] data-[state=on]:bg-[#2A2621] data-[state=on]:text-[#F4EFE6]"
              >
                {percent}%
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <ToggleGroup
            type="single"
            value={surface}
            onValueChange={(val) => {
              if (val === "paper" || val === "dark") setSurface(val);
            }}
            size="sm"
            aria-label="Sheet music surface"
            className="rounded-lg border border-[#3B362E] bg-[#121110] p-0.5"
          >
            <ToggleGroupItem
              value="paper"
              aria-label="Paper sheet music"
              style={
                surface === "paper"
                  ? { backgroundColor: "#D9A75C", color: "#18130D" }
                  : { color: "#B7AEA0" }
              }
              className="h-6 gap-1 px-2 text-xs font-semibold"
            >
              <Sun className="size-3" />
              Paper
            </ToggleGroupItem>
            <ToggleGroupItem
              value="dark"
              aria-label="Dark ink sheet music"
              style={
                surface === "dark"
                  ? { backgroundColor: "#2E2A23", color: "#F4EFE6" }
                  : { color: "#B7AEA0" }
              }
              className="h-6 gap-1 px-2 text-xs font-semibold"
            >
              <Moon className="size-3" />
              Dark
            </ToggleGroupItem>
          </ToggleGroup>

          {fileStatus?.edited && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void saveSongFile()}
                className="h-7 border-[#34D399] bg-[#152821] px-2 text-xs font-semibold text-[#D8FFF3] hover:bg-[#1E382E]"
              >
                <Save className="size-3.5" />
                {import.meta.env.DEV ? `Save songs/${fileStatus.file}` : `Download ${fileStatus.file}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={revertSongFile}
                className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#B7AEA0] hover:text-[#F4EFE6]"
              >
                <RotateCcw className="size-3" />
                Revert
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={editMode}
            onClick={() => setEditMode((v) => !v)}
            className={`h-7 px-2 text-xs font-semibold ${
              editMode
                ? "border-[#D9A75C] bg-[#282015] text-[#F5B851]"
                : "border-[#3B362E] bg-[#121110] text-[#F4EFE6] hover:border-[#D9A75C]"
            }`}
          >
            {editMode ? <Music2 className="size-3.5" /> : <Pencil className="size-3.5" />}
            {editMode ? "View Score" : fileStatus ? `Edit ${fileStatus.file}` : "Edit Staff"}
          </Button>
        </div>
      </div>

      {/* Color-Coded Voice Grouping & Extracted Part Pills */}
      {!editMode && piece.kind !== "skit" && allVoiceSpecs.length > 0 && (
        <div
          aria-label="Singer colors and extracted parts"
          className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-1.5 text-xs ${
            isPaper
              ? "border-[#DFD4BF] bg-[#F2EBD9] text-[#2A2118]"
              : "border-[#2E2B26] bg-[#191714] text-[#EFE8DA]"
          }`}
        >
          {allVoiceSpecs.length > 1 && (
            <button
              type="button"
              aria-pressed={visibleVoiceIds === "all"}
              onClick={() => setVisibleVoiceIds("all")}
              style={
                visibleVoiceIds === "all"
                  ? isPaper
                    ? { backgroundColor: "#2A2118", color: "#FAF5E8", borderColor: "#2A2118" }
                    : { backgroundColor: "#2A2621", color: "#F4EFE6", borderColor: "#D9A75C" }
                  : isPaper
                    ? { backgroundColor: "rgba(255,255,255,0.8)", color: "#3A2E22", borderColor: "#CBBFA8" }
                    : { backgroundColor: "#121110", color: "#B7AEA0", borderColor: "#3B362E" }
              }
              className="rounded-md border px-2.5 py-0.5 text-xs font-semibold cursor-pointer"
            >
              All Voices ({allVoiceSpecs.length})
            </button>
          )}

          {groupedVoices.map(([groupName, groupSpecs]) => (
            <div key={groupName} className="flex flex-wrap items-center gap-1.5">
              {groupedVoices.length > 1 && (
                <button
                  type="button"
                  onClick={() => toggleGroupPill(groupSpecs)}
                  title={`Extract ${groupName} staves`}
                  style={{
                    backgroundColor: "transparent",
                    borderColor: "transparent",
                    color: isPaper ? "#5C4B38" : "#A79E90",
                  }}
                  className="px-0.5 text-xs font-semibold cursor-pointer hover:underline"
                >
                  {groupName}:
                </button>
              )}
              {groupSpecs.map((sp) => {
                const color = isPaper ? sp.paperColor : sp.darkColor;
                const active = visibleVoiceIds === "all" || visibleVoiceIds.includes(sp.id);
                const isolated =
                  Array.isArray(visibleVoiceIds) &&
                  visibleVoiceIds.length === 1 &&
                  visibleVoiceIds[0] === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    aria-pressed={isolated}
                    onClick={() => toggleVoicePill(sp.id)}
                    title={isolated ? "Click to show full choir score" : `Extract ${sp.name}'s part`}
                    style={{
                      backgroundColor: isolated
                        ? isPaper
                          ? "#FFFFFF"
                          : "#26221B"
                        : isPaper
                          ? "rgba(255,255,255,0.75)"
                          : "#1E1C19",
                      borderColor: isolated
                        ? isPaper
                          ? "#2A2118"
                          : "#D9A75C"
                        : isPaper
                          ? "#D8CDB8"
                          : "#2E2B26",
                      color: isolated || active ? color : isPaper ? "#6E5A44" : "#8E8577",
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold cursor-pointer transition-opacity ${
                      active ? "opacity-100" : "opacity-45"
                    }`}
                  >
                    <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span>{sp.name}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Inline `.song` Editor OR Native VexFlow 5.11.0 Sheet */}
      {editMode ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <Suspense fallback={<p className="p-4 text-xs text-[#B7AEA0]">Loading song editor…</p>}>
            {fileStatus ? (
              <SongFileEditor inkTheme={surface} zoom={zoom} />
            ) : (
              <RehearsalStaffPanel inkTheme={surface} zoom={zoom} />
            )}
          </Suspense>
        </div>
      ) : piece.kind === "skit" ? (
        <div className="min-h-0 flex-1 overflow-hidden bg-[#141311] p-2">
          <SpokenSkitScript
            piece={piece}
            inkTheme={surface}
            zoom={zoom}
            follow={follow}
            onFollowChange={setFollow}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ChoirScore
            embedded
            inkTheme={surface}
            zoom={zoom}
            visibleVoiceIds={visibleVoiceIds}
            layoutMode={layoutMode}
            showBand={showBand}
            onRevealVoice={(id) => {
              if (visibleVoiceIds !== "all" && !visibleVoiceIds.includes(id)) setVisibleVoiceIds([id]);
            }}
            follow={follow}
            onFollowChange={setFollow}
            onPart={() => setEditMode(true)}
          />
        </div>
      )}
    </section>
  );
}
