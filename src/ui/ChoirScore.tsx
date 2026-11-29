import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Music, Play, Plus } from "lucide-react";
import { auditionNote } from "../choir/live.ts";
import { livePlaybackClock, seek, useEnsemble } from "../choir/ensemble.ts";
import { measures } from "../choir/meter.ts";
import { noteName, type Piece } from "../choir/music.ts";
import { resolvePerformerIdentity } from "../choir/performer.ts";
import { useMoppet } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import {
  buildSingerParts,
  renderVexScoreSheet,
  type NoteMeta,
  type RenderedVexScore,
  type ScoreInkTheme,
  type ScoreLayoutMode,
} from "./vexScore.ts";

export type { ScoreInkTheme, ScoreLayoutMode };

export type RackProps = {
  timeSec?: number;
  playing?: boolean;
  onSeek?: (seconds: number) => void;
  inkTheme?: ScoreInkTheme;
  zoom?: number;
  visibleVoiceIds?: readonly string[] | "all";
  layoutMode?: ScoreLayoutMode;
  showBand?: boolean;
  onRevealVoice?: (id: string) => void;
  embedded?: boolean;
  follow?: boolean;
  onFollowChange?: (next: boolean) => void;
};

export const palette = [
  "#097364",
  "#9a442b",
  "#7048a0",
  "#236a9c",
  "#805e13",
  "#a33f71",
  "#466527",
  "#505baf",
  "#a3413b",
  "#176a80",
  "#655a23",
  "#654b68",
];

export const darkPalette = [
  "#34D399",
  "#FB923C",
  "#C084FC",
  "#38BDF8",
  "#F5B851",
  "#F472B6",
  "#A3E635",
  "#818CF8",
  "#FB7185",
  "#22D3EE",
  "#FACC15",
  "#E879F9",
];

export function applyScoreInk(container: HTMLElement | null, inkTheme: ScoreInkTheme): void {
  if (!container || inkTheme !== "dark") return;
  container.querySelectorAll("svg").forEach((svg) => {
    svg.querySelectorAll<SVGElement>("path, rect, line, polygon, text, circle, ellipse").forEach((el) => {
      if (el.dataset.overlay) return;
      const fill = el.getAttribute("fill")?.toLowerCase();
      const stroke = el.getAttribute("stroke")?.toLowerCase();
      const isStaveLine =
        el.closest(".vf-stave") !== null &&
        !el.closest(".vf-clef, .vf-keysignature, .vf-timesignature");
      if (fill === "black" || fill === "#000" || fill === "#000000") {
        el.setAttribute("fill", "#F0E9DC");
      } else if (fill === "#536c60" || fill === "#786146" || fill === "#999999") {
        el.setAttribute("fill", "#A79E90");
      }
      if (stroke === "black" || stroke === "#000" || stroke === "#000000") {
        el.setAttribute("stroke", isStaveLine ? "#3E382F" : "#F0E9DC");
      } else if (stroke === "#999999" || stroke === "#999") {
        el.setAttribute("stroke", "#3E382F");
      }
    });
  });
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function scrollSvgYIntoStand(paper: HTMLElement, svg: SVGSVGElement, yTop: number, yBottom: number, immediate = false): void {
  if (paper.clientHeight < 40) return;
  const vb = svg.viewBox.baseVal;
  const scale = vb && vb.height > 0 ? svg.clientHeight / vb.height : 1;
  const topPx = yTop * scale;
  const botPx = yBottom * scale;
  const viewTop = paper.scrollTop;
  const viewBot = viewTop + paper.clientHeight;
  if (topPx < viewTop + 8 || botPx > viewBot - 14 || topPx > viewTop + paper.clientHeight * 0.48) {
    const target = Math.max(0, topPx - 18);
    if (typeof paper.scrollTo === "function" && !immediate) {
      paper.scrollTo({ top: target, behavior: "smooth" });
    } else {
      paper.scrollTop = target;
    }
  }
}

export function SpokenSkitScript({
  piece,
  timeSec,
  playing,
  onSeek = seek,
  onLyrics,
  inkTheme = "dark",
  zoom = 100,
  follow = true,
  onFollowChange,
}: {
  piece: Piece;
  timeSec?: number;
  playing?: boolean;
  onSeek?: (seconds: number) => void;
  onLyrics?: () => void;
  inkTheme?: ScoreInkTheme;
  zoom?: number;
  follow?: boolean;
  onFollowChange?: (next: boolean) => void;
}) {
  const voices = useMoppet((s) => s.voices);
  const studio = useMoppet((s) => s.studio404);
  const ensembleSec = useEnsemble((s) => (timeSec === undefined ? s.time : 0));
  const isPlaying = useEnsemble((s) => s.status === "playing" || s.status === "buffering");
  const currentSec = timeSec ?? ensembleSec;
  const activeMode = playing ?? isPlaying;
  const bs = beatSeconds(piece);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scenes = useMemo(() => {
    const rawLines = piece.tracks
      .flatMap((t) => {
        const v = voices.find((x) => x.id === t.id);
        const ident = v
          ? resolvePerformerIdentity(v, studio, piece.title)
          : { id: t.id, name: t.id, color: "#34D399" };
        return t.events
          .filter((ev) => ev.text.trim().length > 0)
          .map((ev, idx) => ({
            id: `${t.id}-${idx}`,
            speakerId: t.id,
            speaker: ident.name,
            color: ident.color,
            beat: ev.beat,
            startSec: LEAD_IN + ev.beat * bs,
            endSec: LEAD_IN + (ev.beat + Math.max(0.8, ev.beats)) * bs,
            text: ev.text.trim(),
          }));
      })
      .sort((a, b) => a.beat - b.beat);

    const sceneList = piece.scenes?.length
      ? piece.scenes
      : [{ beat: 0, beats: Math.max(1, piece.beats), cast: piece.tracks.map((t) => t.id) }];

    const grouped = sceneList
      .map((sc, idx) => {
        const lines = rawLines.filter(
          (l) => l.beat >= sc.beat - 0.05 && l.beat < sc.beat + sc.beats - 0.05,
        );
        return {
          index: idx + 1,
          startSec: LEAD_IN + sc.beat * bs,
          endSec: LEAD_IN + (sc.beat + sc.beats) * bs,
          lines,
        };
      })
      .filter((g) => g.lines.length > 0);

    if (grouped.length > 0) return grouped;
    if (rawLines.length > 0) {
      return [{ index: 1, startSec: LEAD_IN, endSec: LEAD_IN + piece.beats * bs, lines: rawLines }];
    }
    return [];
  }, [piece, voices, studio, bs]);

  useEffect(() => {
    if (!follow || !scrollRef.current) return;
    const activeLine = scrollRef.current.querySelector<HTMLElement>('[data-skit-active="true"]');
    if (activeLine) activeLine.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [currentSec, follow]);

  const isPaper = inkTheme === "paper";
  const lineTextClass = zoom >= 150 ? "text-base" : zoom >= 125 ? "text-[15px]" : "text-sm";

  return (
    <section
      aria-label="Spoken skit script"
      data-testid="spoken-skit-script"
      className={`flex h-full min-h-0 flex-col overflow-hidden rounded-xl border ${
        isPaper
          ? "border-[#DFD4BF] bg-[#FAF5E8] text-[#1E1914]"
          : "border-[#2E2B26] bg-[#141311] text-[#F4EFE6]"
      }`}
    >
      {onLyrics && (
        <header
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 ${
            isPaper ? "border-[#DFD4BF] bg-[#F2EBD9]" : "border-[#2E2B26] bg-[#1D1B18]"
          }`}
        >
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight">{piece.title}</h2>
            <p className={`text-xs ${isPaper ? "text-[#6E5A44]" : "text-[#B7AEA0]"}`}>
              Spoken Skit · {scenes.length} scene{scenes.length === 1 ? "" : "s"} · Click any line to cue stage
            </p>
          </div>
          <button
            type="button"
            onClick={onLyrics}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
              isPaper
                ? "border-[#CBBFA8] bg-white text-[#2A2118] hover:border-[#D9A75C]"
                : "border-[#3B362E] bg-[#1E1C19] text-[#F4EFE6] hover:border-[#D9A75C]"
            }`}
          >
            Lyrics View
          </button>
        </header>
      )}

      <div
        ref={scrollRef}
        onWheel={() => onFollowChange?.(false)}
        onTouchMove={() => onFollowChange?.(false)}
        className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4"
      >
        {scenes.length === 0 ? (
          <p className="text-xs text-[#B7AEA0]">No spoken dialogue lines found in this skit.</p>
        ) : (
          scenes.map((scene) => (
            <div key={scene.index} className="space-y-2">
              <div
                className={`flex items-center justify-between border-b pb-1.5 ${
                  isPaper ? "border-[#DFD4BF]" : "border-[#2E2B26]"
                }`}
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#D99B38]">
                  Scene {scene.index}
                </h3>
                <span className={`font-mono text-xs tabular-nums ${isPaper ? "text-[#6E5A44]" : "text-[#B7AEA0]"}`}>
                  {formatClock(scene.startSec)} – {formatClock(scene.endSec)}
                </span>
              </div>

              <div className="space-y-1.5">
                {scene.lines.map((line) => {
                  const isActive =
                    (activeMode || currentSec > LEAD_IN) &&
                    currentSec >= line.startSec - 0.05 &&
                    currentSec < line.endSec;
                  return (
                    <button
                      key={line.id}
                      type="button"
                      onClick={() => onSeek(line.startSec)}
                      data-skit-active={isActive ? "true" : undefined}
                      aria-current={isActive ? "true" : undefined}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? isPaper
                            ? "border-[#D99B38] bg-[#FDF1D6] text-[#1E1914] shadow-2xs"
                            : "border-[#F5B851] bg-[#241E14] text-[#F4EFE6] ring-1 ring-[#F5B851]/45"
                          : isPaper
                            ? "border-[#E4DAC6] bg-white/85 text-[#1E1914] hover:border-[#D9A75C]"
                            : "border-[#2E2B26] bg-[#1A1815] text-[#EFE8DA] hover:border-[#D9A75C]/70 hover:bg-[#221F1B]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          isPaper
                            ? "border-[#DFD4BF] bg-[#FAF5E8] text-[#1E1914]"
                            : "border-[#3B362E] bg-[#121110] text-[#F4EFE6]"
                        }`}
                      >
                        <span className="size-2 rounded-full" style={{ backgroundColor: line.color }} />
                        {line.speaker}
                      </span>
                      <span className={`min-w-0 flex-1 leading-snug font-medium ${lineTextClass}`}>
                        {line.text}
                      </span>
                      <span
                        className={`mt-0.5 inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums ${
                          isActive
                            ? isPaper
                              ? "text-[#9A5812] font-bold"
                              : "text-[#F5B851] font-bold"
                            : isPaper
                              ? "text-[#6E5A44]"
                              : "text-[#B7AEA0]"
                        }`}
                      >
                        {isActive && <Play className="size-3 fill-current" />}
                        {formatClock(line.startSec)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export function ChoirScore({
  timeSec,
  playing,
  onSeek = seek,
  onPart,
  onLyrics,
  inkTheme = "paper",
  zoom = 100,
  visibleVoiceIds = "all",
  layoutMode = "condensed",
  showBand = false,
  embedded = false,
  follow: externalFollow,
  onFollowChange,
}: RackProps & { onPart: () => void; onLyrics?: () => void }) {
  const piece = useMoppet((s) => s.piece);
  const studio = useMoppet((s) => s.studio404);
  const voices = useMoppet((s) => s.voices);
  const isPlaying = useEnsemble((s) => s.status === "playing" || s.status === "buffering");
  const sounding = playing ?? isPlaying;

  if (piece.kind === "skit") {
    return (
      <SpokenSkitScript
        piece={piece}
        timeSec={timeSec}
        playing={playing}
        onSeek={onSeek}
        onLyrics={onLyrics}
        inkTheme={inkTheme}
        zoom={zoom}
        follow={externalFollow}
        onFollowChange={onFollowChange}
      />
    );
  }

  return (
    <VexSheetScore
      piece={piece}
      studio={studio}
      voices={voices}
      timeSec={timeSec}
      sounding={sounding}
      onSeek={onSeek}
      onPart={onPart}
      onLyrics={onLyrics}
      inkTheme={inkTheme}
      zoom={zoom}
      visibleVoiceIds={visibleVoiceIds}
      layoutMode={layoutMode}
      showBand={showBand}
      embedded={embedded}
      externalFollow={externalFollow}
      onExternalFollowChange={onFollowChange}
    />
  );
}

function VexSheetScore({
  piece,
  studio,
  voices,
  timeSec,
  sounding,
  onSeek,
  onPart,
  onLyrics,
  inkTheme,
  zoom,
  visibleVoiceIds,
  layoutMode,
  showBand,
  embedded,
  externalFollow,
  onExternalFollowChange,
}: {
  piece: Piece;
  studio: boolean;
  voices: ReturnType<typeof useMoppet.getState>["voices"];
  timeSec?: number;
  sounding: boolean;
  onSeek: (seconds: number) => void;
  onPart: () => void;
  onLyrics?: () => void;
  inkTheme: ScoreInkTheme;
  zoom: number;
  visibleVoiceIds: readonly string[] | "all";
  layoutMode: ScoreLayoutMode;
  showBand: boolean;
  embedded: boolean;
  externalFollow?: boolean;
  onExternalFollowChange?: (next: boolean) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    Promise.all([
      import("../audio/g2p.ts").then(({ g2p }) => g2p.load()),
      document.fonts?.ready ?? Promise.resolve(),
      document.fonts?.load("16px Bravura", "\uE050").catch(() => undefined) ?? Promise.resolve(),
      document.fonts?.load("16px Academico", "A").catch(() => undefined) ?? Promise.resolve(),
    ])
      .then(() => {
        if (mounted) setReady(true);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const sheetHostRef = useRef<HTMLDivElement>(null);
  const renderedRef = useRef<RenderedVexScore | null>(null);
  const activeRowRef = useRef<number>(-1);
  const [containerWidth, setContainerWidth] = useState(740);
  const [rowRanges, setRowRanges] = useState<{ first: number; last: number; startBeat: number }[]>([]);
  const [currentRow, setCurrentRow] = useState(0);
  const [selectedNote, setSelectedNote] = useState<NoteMeta | null>(null);
  const [internalFollow, setInternalFollow] = useState(true);
  const follow = externalFollow ?? internalFollow;

  const setFollow = useCallback(
    (next: boolean) => {
      setInternalFollow(next);
      onExternalFollowChange?.(next);
    },
    [onExternalFollowChange],
  );

  useEffect(() => {
    if (sounding) setFollow(true);
  }, [sounding, setFollow]);

  useEffect(() => {
    setSelectedNote(null);
    setCurrentRow(0);
    activeRowRef.current = -1;
    if (scrollWrapRef.current) scrollWrapRef.current.scrollTop = 0;
  }, [piece.title]);

  useLayoutEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const measure = () => setContainerWidth(Math.max(320, Math.floor(el.clientWidth) - 16));
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const logicalWidth = Math.max(340, Math.round(containerWidth / (zoom / 100)));
  const bars = useMemo(() => measures(piece), [piece]);
  const allParts = useMemo(
    () => buildSingerParts(piece, voices, studio, inkTheme, ready),
    [piece, voices, studio, inkTheme, ready],
  );

  // Render native VexFlow 5.11.0 `EasyScore.compose` + `Sheet` + `ScoreNavigation`
  useLayoutEffect(() => {
    const host = sheetHostRef.current;
    if (!host || !ready) return;
    try {
      const rendered = renderVexScoreSheet(host, piece, logicalWidth, {
        voices,
        studio404: studio,
        inkTheme,
        lyricsReady: ready,
        visibleVoiceIds,
        layoutMode,
        showBand,
      });
      renderedRef.current = rendered;
      setRowRanges(
        rendered.rows.map((r) => ({
          first: r.firstMeasure,
          last: r.lastMeasure,
          startBeat: r.startBeat,
        })),
      );

      // Keep selectedNote synced if pitch was just edited
      setSelectedNote((prev) => {
        if (!prev) return null;
        for (const m of rendered.noteMeta.values()) {
          if (m.voiceId === prev.voiceId && m.eventIndex === prev.eventIndex) return m;
        }
        return null;
      });
    } catch (err) {
      console.error("VexFlow compose error:", err);
    }
  }, [piece, voices, studio, inkTheme, ready, visibleVoiceIds, layoutMode, showBand, logicalWidth]);

  // Explicit `timeSec` prop sync (e.g. external scrubber)
  useLayoutEffect(() => {
    if (timeSec === undefined || !renderedRef.current) return;
    const beat = Math.max(0, (timeSec - LEAD_IN) / Math.max(1e-6, beatSeconds(piece)));
    const rowIdx = renderedRef.current.updateAtBeat(beat, sounding);
    if (rowIdx >= 0) setCurrentRow(rowIdx);
  }, [timeSec, sounding, piece]);

  // 60fps `livePlaybackClock()` playhead, amber active-note highlight & smooth row auto-scroll
  useEffect(() => {
    if (timeSec !== undefined || !ready) return;
    let raf = 0;
    const bs = beatSeconds(piece);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const rendered = renderedRef.current;
      if (!rendered) return;
      const ens = useEnsemble.getState();
      const clock = livePlaybackClock();
      const liveSec = clock.status === "playing" ? clock.timeSec : ens.time;
      const isLive =
        clock.status === "playing" ||
        clock.status === "buffering" ||
        (clock.status === "paused" && liveSec > 0.02);
      const isSounding =
        (clock.status === "playing" || clock.status === "buffering") && liveSec >= LEAD_IN - 0.02;
      const liveBeat = isLive ? Math.max(0, (liveSec - LEAD_IN) / Math.max(1e-6, bs)) : null;

      const rowIdx = rendered.updateAtBeat(liveBeat, isSounding);
      if (rowIdx !== activeRowRef.current) {
        activeRowRef.current = rowIdx;
        if (rowIdx >= 0) {
          setCurrentRow(rowIdx);
          if (follow && scrollWrapRef.current && rendered.rows[rowIdx]) {
            const r = rendered.rows[rowIdx]!;
            scrollSvgYIntoStand(scrollWrapRef.current, rendered.svg, r.yTop, r.yBottom);
          }
        }
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeSec, ready, piece, follow]);

  const auditionMeta = useCallback(
    (meta: NoteMeta, overrideMidi?: number) => {
      const singer = voices.find((v) => v.id === meta.voiceId);
      const durBeats = Math.max(0.25, meta.endBeat - meta.beat);
      if (singer) {
        void auditionNote(singer, overrideMidi ?? meta.midi, meta.syllable || "oo", durBeats * beatSeconds(piece) * 1000);
      }
    },
    [voices, piece],
  );

  const shiftSelected = useCallback(
    (steps: number) => {
      if (!selectedNote || selectedNote.isBand) return;
      const nextMidi = useMoppet.getState().shiftTrackNote(selectedNote.voiceId, selectedNote.eventIndex, steps);
      if (nextMidi !== null) {
        auditionMeta(selectedNote, nextMidi);
      }
    },
    [selectedNote, auditionMeta],
  );

  const handleScoreClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const rendered = renderedRef.current;
      if (!rendered) return;
      const groupEl = (e.target as Element).closest<HTMLElement>("[data-note-id]");
      if (groupEl?.dataset.noteId) {
        const meta = rendered.noteMeta.get(groupEl.dataset.noteId);
        if (meta && !meta.isBand) {
          setSelectedNote(meta);
          auditionMeta(meta);
          return;
        }
      }
      // Fallback to VexFlow 5.11.0 `ScoreNavigation.hitTest(x, y)` in SVG viewBox coordinates
      const pt = rendered.svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const ctm = rendered.svg.getScreenCTM();
      if (ctm) {
        const svgPt = pt.matrixTransform(ctm.inverse());
        const hit = rendered.navigation.hitTest(svgPt.x, svgPt.y);
        if (hit?.kind === "event") {
          const meta = rendered.noteMeta.get(hit.id);
          if (meta && !meta.isBand) {
            setSelectedNote(meta);
            auditionMeta(meta);
          }
        }
      }
    },
    [auditionMeta],
  );

  const jumpToRow = (idx: number) => {
    const rendered = renderedRef.current;
    const range = rowRanges[idx];
    const row = rendered?.rows[idx];
    if (!rendered || !range || !row || !scrollWrapRef.current) return;
    setCurrentRow(idx);
    if (follow) {
      onSeek(LEAD_IN + range.startBeat * beatSeconds(piece));
    }
    scrollSvgYIntoStand(scrollWrapRef.current, rendered.svg, row.yTop, row.yBottom);
  };

  const isDark = inkTheme === "dark";
  const button = `inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
    isDark
      ? "border-[#3B362E] bg-[#1E1C19] text-[#F4EFE6] hover:border-[#D9A75C]"
      : "border-[#CBBFA8] bg-white text-[#2A2118] hover:border-[#D99B38]"
  }`;

  const beatNow = timeSec !== undefined ? Math.max(0, (timeSec - LEAD_IN) / Math.max(1e-6, beatSeconds(piece))) : 0;

  return (
    <section
      aria-label="Combined choir score"
      data-midi-file={piece.midiFile}
      data-playhead-beat={beatNow.toFixed(4)}
      className="music-rack choir-score flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {!embedded && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2B26] bg-[#1D1B18] px-3 py-2 text-[#F4EFE6]">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#F4EFE6]">{piece.title}</h2>
            <small className="text-xs text-[#B7AEA0]">
              {piece.key} {piece.mode} · {bars[0]?.signature ?? "4/4"} · {Number(piece.bpm.toFixed(2))} BPM
            </small>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onLyrics && (
              <button type="button" className={button} onClick={onLyrics}>
                Lyrics
              </button>
            )}
            <button type="button" className={button} onClick={onPart}>
              Edit Score
            </button>
          </div>
        </header>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#141311] p-2">
        <div
          className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border shadow-inner ${
            isDark
              ? "border-[#2E2B26] bg-[#141311] text-[#EFE8DA]"
              : "border-[#DFD4BF] bg-[#FAF5E8] text-[#1E1914]"
          }`}
        >
          {piece.midiNotice && (
            <p role="status" className="m-0 bg-[#F5B851]/20 px-3 py-1.5 text-xs font-medium text-[#F5B851]">
              {piece.midiNotice}
            </p>
          )}

          {!embedded && (
            <div
              className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-xs ${
                isDark ? "border-[#2E2B26] bg-[#181614]" : "border-[#DFD4BF] bg-[#F2EBD9]"
              }`}
              aria-label="Singer colors"
            >
              {allParts.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1.5 font-semibold">
                  <i style={{ background: p.color }} className="size-2.5 rounded-full" />
                  {p.name}
                </span>
              ))}
            </div>
          )}

          <div
            ref={scrollWrapRef}
            aria-label="Entire choir score"
            tabIndex={0}
            className="relative min-h-[8rem] flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-1"
            onWheel={() => follow && setFollow(false)}
            onTouchMove={() => follow && setFollow(false)}
            onClick={handleScoreClick}
            onKeyDown={(e) => {
              if (selectedNote && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                e.preventDefault();
                shiftSelected(e.key === "ArrowUp" ? 1 : -1);
                return;
              }
              if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).dataset?.noteId) {
                e.preventDefault();
                const meta = renderedRef.current?.noteMeta.get((e.target as HTMLElement).dataset.noteId!);
                if (meta && !meta.isBand) {
                  setSelectedNote(meta);
                  auditionMeta(meta);
                }
              }
            }}
          >
            {!ready && (
              <p role="status" className="p-3 text-xs">
                Preparing VexFlow 5.11.0 score…
              </p>
            )}
            <div ref={sheetHostRef} className="w-full" />
          </div>

          {selectedNote && (
            <div
              className={`flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-1.5 text-xs ${
                isDark ? "border-[#2E2B26] bg-[#181614]" : "border-[#DFD4BF] bg-[#F2EBD9]"
              }`}
            >
              <b style={{ color: selectedNote.color }}>{selectedNote.voiceName}</b>
              {selectedNote.syllable && <span className="italic">“{selectedNote.syllable}”</span>}
              <b className="text-[#D99B38]">{noteName(selectedNote.midi, piece.key, piece.mode)}</b>
              <span>
                MIDI {selectedNote.midi} · {Number((selectedNote.endBeat - selectedNote.beat).toFixed(2))} beat
                {Math.abs(selectedNote.endBeat - selectedNote.beat - 1) < 1e-3 ? "" : "s"}
              </span>
              <button
                type="button"
                className={button}
                aria-label="Audition selected note"
                onClick={() => auditionMeta(selectedNote)}
              >
                <Music className="size-3.5" />
                Hear
              </button>
              {[-1, 1].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className={button}
                  aria-label={delta < 0 ? "Lower selected note" : "Raise selected note"}
                  onClick={() => shiftSelected(delta)}
                >
                  {delta < 0 ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bar Jumper Footer */}
      {rowRanges.length > 0 && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2E2B26] bg-[#1B1916] px-3 py-1.5 text-[#F4EFE6]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-md border border-[#3B362E] bg-[#121110] px-2 py-1 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] disabled:opacity-45 cursor-pointer"
              disabled={currentRow <= 0}
              aria-label="Previous score row"
              onClick={() => jumpToRow(currentRow - 1)}
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#B7AEA0]">
              Bars
              <select
                aria-label="Go to score system"
                value={Math.min(Math.max(0, currentRow), rowRanges.length - 1)}
                onChange={(e) => jumpToRow(Number(e.target.value))}
                className="rounded-md border border-[#3B362E] bg-[#121110] px-2 py-0.5 text-xs font-semibold text-[#F4EFE6]"
              >
                {rowRanges.map((r, i) => (
                  <option key={`${r.first}-${i}`} value={i}>
                    {r.first === r.last ? `${r.first}` : `${r.first}–${r.last}`}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-md border border-[#3B362E] bg-[#121110] px-2 py-1 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] disabled:opacity-45 cursor-pointer"
              disabled={currentRow >= rowRanges.length - 1}
              aria-label="Next score row"
              onClick={() => jumpToRow(currentRow + 1)}
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </footer>
      )}
    </section>
  );
}
