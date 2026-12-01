/**
 * Studio 404 Conductor's Sheet Music Stand powered natively by VexTab 7 (`vextab/browser`):
 * - Preserves full Studio 404 character color-coding (`resolveVoiceColorPair` via VexTab `ink #HEX`
 *   on notes, stems, beams, and bold singer cues) plus interactive Character & Part color pills.
 * - Proportional multi-measure engraving (`scale` tuned to pane width + `80% | 100% | 125%` zoom)
 *   so 3–4 measures fit per system in Split Studio and 5–6 in Sheet-Only (matching vexflow.com).
 * - Switches seamlessly between `Condensed` vocal-conductor score, `Open Staves` (every singer on
 *   their own colored staff), and 1-click isolated part extraction (`compressRests on`).
 * - In `Sheet-Only` mode (`sheetOnly === true`), unmounts the 3D WebGL stage and mounts VexTab's
 *   single floating transport pill (`Player` + `PlaybackPlugin`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  Copy,
  Download,
  Drum,
  Expand,
  Layers,
  LocateFixed,
  Minimize,
  Moon,
  Printer,
  RotateCcw,
  Sun,
} from "lucide-react";
import {
  Player,
  renderConductor,
  renderEdition,
  renderScore,
  ScoreV2Error,
  type PlaybackOverlay,
  type ScoreLayoutMap,
} from "vextab/browser";
import "vextab/vextab.css";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { livePlaybackClock, loadPiece, seek, useEnsemble } from "../../choir/ensemble.ts";
import { measures } from "../../choir/meter.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import type { Piece } from "../../choir/music.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { useMoppet } from "../../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { createChimeraPlaybackPlugin, timeToScoreLocation } from "../../choir/vextabPlayback.ts";
import {
  applyVexTabToPiece,
  listVexTabParts,
  parseScore,
  pieceToVexTab,
} from "../../choir/vextabScore.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";
import { useStageView } from "../../stage/stageViewStore.ts";
import { buildPieceVoiceSpecs, type PieceVoiceSpec } from "./voiceSpecs.ts";

function SpokenSkitReader({ piece, surface }: { piece: Piece; surface: "paper" | "dark" }) {
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const time = useEnsemble((s) => s.time);
  const bs = beatSeconds(piece);

  const lines = useMemo(
    () =>
      piece.tracks
        .flatMap((t, idx) => {
          const v = voices.find((x) => x.id === t.id);
          const ident = v
            ? resolvePerformerIdentity(v, studio404, piece.title)
            : { artKey: t.id, name: t.id, color: "#D9A75C" };
          const pair = resolveVoiceColorPair(ident.artKey, idx, ident.color);
          return t.events
            .filter((ev) => ev.text.trim().length > 0)
            .map((ev, i) => ({
              key: `${t.id}-${i}`,
              speaker: ident.name,
              color: surface === "dark" ? pair.stage : pair.paper,
              startSec: LEAD_IN + ev.beat * bs,
              endSec: LEAD_IN + (ev.beat + Math.max(0.8, ev.beats)) * bs,
              text: ev.text.trim(),
            }));
        })
        .sort((a, b) => a.startSec - b.startSec),
    [piece, voices, studio404, bs, surface],
  );

  const isPaper = surface === "paper";
  return (
    <div
      className={`flex-1 overflow-y-auto p-5 font-serif ${
        isPaper ? "bg-[#FAF5E8] text-[#221C16]" : "bg-[#141311] text-[#EFE8DA]"
      }`}
    >
      <div className="mx-auto max-w-2xl space-y-2.5">
        {lines.map((l) => {
          const active = time >= l.startSec - 0.05 && time < l.endSec;
          return (
            <button
              key={l.key}
              type="button"
              onClick={() => seek(l.startSec)}
              className={`block w-full rounded-lg border px-3.5 py-2 text-left transition-colors cursor-pointer ${
                active
                  ? isPaper
                    ? "border-[#2A6F5B] bg-[#E8F4EF]"
                    : "border-[#34D399] bg-[#182B24]"
                  : isPaper
                    ? "border-[#DFD4BF] bg-white/80 hover:border-[#B8AA92]"
                    : "border-[#2A2722] bg-[#1B1916] hover:border-[#4A4338]"
              }`}
            >
              <span
                className="mr-2 text-xs font-bold uppercase tracking-wider"
                style={{ color: l.color }}
              >
                {l.speaker}:
              </span>
              <span className="text-sm">{l.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ResponsiveSheetMusic() {
  const piece = useMoppet((s) => s.piece);
  const lesson = useMoppet((s) => s.lesson);
  const voices = useMoppet((s) => s.voices);
  const selectVoice = useMoppet((s) => s.select);
  const studio404 = useMoppet((s) => s.studio404);
  const band = useMoppet((s) => s.band);
  const setBand = useMoppet((s) => s.setBand);
  const sheetOnly = useStageView((s) => s.sheetOnly);
  const setSheetOnly = useStageView((s) => s.setSheetOnly);

  const [viewTarget, setViewTarget] = useState<string>("conductor");
  const [layoutMode, setLayoutMode] = useState<"condensed" | "open">("condensed");
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [zoom, setZoom] = useState<80 | 100 | 125>(100);
  const [follow, setFollow] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [sourceOverride, setSourceOverride] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ message: string; range?: [number, number] } | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const [copied, setCopied] = useState(false);

  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const scoreHostRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<PlaybackOverlay | null>(null);
  const layoutMapRef = useRef<ScoreLayoutMap | null>(null);
  const playerRef = useRef<Player | null>(null);
  const [containerWidth, setContainerWidth] = useState(640);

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

  const partOptions = useMemo(
    () => listVexTabParts(piece, voices, studio404),
    [piece, voices, studio404],
  );
  const pieceHasBand = useMemo(() => hasAccompaniment(piece), [piece]);
  const hasDrumsPart = useMemo(() => partOptions.some((p) => p.id === "drums"), [partOptions]);

  useEffect(() => {
    setViewTarget("conductor");
    setSourceOverride(null);
    setErrorInfo(null);
  }, [lesson]);

  // Base scale adapts to Split-Pane vs Sheet-Only so 3-4 measures fit per system cleanly
  const effectiveScale = useMemo(() => {
    const base = sheetOnly ? 0.88 : 0.74;
    return Number((base * (zoom / 100)).toFixed(2));
  }, [sheetOnly, zoom]);

  const generatedSource = useMemo(() => {
    if (piece.kind === "skit") return "";
    const mode = viewTarget === "conductor" && layoutMode === "condensed" ? "conductor" : "parts";
    return pieceToVexTab(piece, {
      voices,
      studio404,
      includeBand: band || viewTarget === "band" || viewTarget === "drums",
      surface,
      scale: effectiveScale,
      mode,
    });
  }, [piece, voices, studio404, band, surface, effectiveScale, viewTarget, layoutMode]);

  const activeSource = sourceOverride ?? generatedSource;

  // Observe score container width for responsive VexTab reflow
  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.clientWidth - 20);
      if (w > 240) setContainerWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetOnly]);

  // Render VexTab score (`renderConductor` / `renderScore`), attach `createPlaybackOverlay()`,
  // and in `sheetOnly` mode mount VexTab's single floating `Player` pill.
  useEffect(() => {
    if (piece.kind === "skit") return;
    const host = scoreHostRef.current;
    if (!host) return;

    overlayRef.current?.dispose();
    overlayRef.current = null;
    playerRef.current?.dispose();
    playerRef.current = null;

    const targetWidth = Math.max(320, containerWidth);

    try {
      const doc = parseScore(activeSource);
      const rendered =
        viewTarget === "conductor" || !doc.parts.some((p) => p.id === viewTarget)
          ? renderConductor(host, doc, { width: targetWidth, renderer: "svg" })
          : renderScore(host, doc, { partId: viewTarget, width: targetWidth, renderer: "svg" });

      const contDiags = rendered.composition.sheet.getContinuousLayout()?.diagnostics ?? [];
      setDiagCount(rendered.diagnostics.length + contDiags.length);
      setErrorInfo(null);
      layoutMapRef.current = rendered.layoutMap;
      overlayRef.current = rendered.createPlaybackOverlay();

      const svg = host.querySelector("svg");
      if (svg) {
        svg.style.display = "block";
        svg.style.maxWidth = "100%";
        svg.style.height = "auto";
      }

      if (sheetOnly && svg) {
        const plugin = createChimeraPlaybackPlugin();
        const player = new Player(doc, {
          playback: plugin,
          tempo: Math.round(piece.bpm || 108),
          controls: {
            visibility: "always",
            size: "large",
            position: "bottom-center",
            inset: 16,
          },
        });
        player.render(svg);
        playerRef.current = player;
      }
    } catch (err) {
      setDiagCount(1);
      if (err instanceof ScoreV2Error) {
        setErrorInfo({ message: err.message, range: err.range });
      } else {
        setErrorInfo({ message: err instanceof Error ? err.message : String(err) });
      }
    }

    return () => {
      overlayRef.current?.dispose();
      overlayRef.current = null;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [activeSource, viewTarget, containerWidth, sheetOnly, piece.kind, piece.bpm]);

  // Synchronize `createPlaybackOverlay()` & auto-scroll with CHIMERA's audio clock
  useEffect(() => {
    if (piece.kind === "skit") return;

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const ov = overlayRef.current;
      const lm = layoutMapRef.current;
      if (!ov) return;
      const clk = livePlaybackClock();
      const active = clk.status === "playing" || (clk.status === "paused" && clk.timeSec > LEAD_IN);
      if (!active) {
        ov.clear();
        return;
      }
      const loc = timeToScoreLocation(piece, clk.timeSec, 0);
      if (!loc) {
        ov.clear();
        return;
      }
      ov.setPosition(loc, piece.bpm);
      if (follow && lm && scrollWrapRef.current) {
        const pos = lm.positionAt(loc);
        const wrap = scrollWrapRef.current;
        if (pos && wrap.clientHeight > 60) {
          const top = pos.systemBounds.top;
          const bottom = pos.systemBounds.bottom;
          if (top < wrap.scrollTop + 16 || bottom > wrap.scrollTop + wrap.clientHeight - 24) {
            wrap.scrollTo({ top: Math.max(0, top - 24), behavior: "smooth" });
          }
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [piece, follow]);

  // Click on score measure/note -> seek CHIMERA playback clock via VexTab's `ScoreLayoutMap`
  const handleScoreClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement | null)?.closest(".vextab-transport")) return;
      const lm = layoutMapRef.current;
      if (!lm) return;
      const pt = lm.clientPoint(e);
      if (!pt) return;
      const hit = lm.hitTest(pt);
      if (!hit) return;
      const bars = measures(piece);
      const bar = bars[hit.measure - 1];
      if (!bar) return;
      const beat = bar.start + Number(hit.offset) * 4;
      seek(LEAD_IN + beat * beatSeconds(piece));
    },
    [piece],
  );

  const runLiveEdit = useCallback(
    (text: string) => {
      setSourceOverride(text);
      try {
        const { piece: updated } = applyVexTabToPiece(text, piece);
        setErrorInfo(null);
        useMoppet.setState({ piece: updated });
        loadPiece(updated);
      } catch (err) {
        if (err instanceof ScoreV2Error) {
          setErrorInfo({ message: `${err.line}:${err.column} — ${err.message}`, range: err.range });
        } else {
          setErrorInfo({ message: err instanceof Error ? err.message : String(err) });
        }
      }
    },
    [piece],
  );

  const handleFindError = () => {
    if (!errorInfo?.range || !textareaRef.current) return;
    setEditorOpen(true);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(errorInfo.range![0], errorInfo.range![1]);
    });
  };

  const handleExportEdition = (kind: "svg" | "print") => {
    try {
      const doc = parseScore(activeSource);
      const offscreen = document.createElement("div");
      const target =
        viewTarget === "conductor" || !doc.parts.some((p) => p.id === viewTarget)
          ? "conductor"
          : { partId: viewTarget };
      const { publication } = renderEdition(offscreen, doc, target, {
        paper: "Letter",
        compressRests: true,
        pageNumbers: true,
        title: piece.title,
        subtitle: `${piece.key} ${piece.mode} · ${Math.round(piece.bpm)} BPM`,
      });
      if (!publication.pages.length) return;
      if (kind === "svg") {
        const svgMarkup = publication.toSVG(1);
        const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${piece.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${viewTarget}.svg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const html = publication.toPrintHTML([]);
        const win = window.open("", "_blank");
        if (win) {
          win.document.write(html);
          win.document.close();
          win.focus();
          win.print();
        }
      }
    } catch (err) {
      console.error("VexTab edition export failed:", err);
    }
  };

  const handleToggleVoicePill = (voiceId: string) => {
    const idx = voices.findIndex((v) => v.id === voiceId);
    if (idx >= 0) selectVoice(idx);
    setViewTarget((curr) => (curr === voiceId ? "conductor" : voiceId));
  };

  const isPaper = surface === "paper";
  const meterLabel = piece.meter?.trim() || "4/4";

  return (
    <section
      aria-label="Sheet music stand"
      data-testid="responsive-sheet-music"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#34302A] bg-[#161513] shadow-lg"
    >
      {/* Studio 404 Conductor's Stand Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#2E2B26] bg-[#1D1B18] px-3 py-1.5">
        <div className="min-w-0 flex flex-col">
          <h2 className="truncate text-sm font-bold leading-tight text-[#F4EFE6]">{piece.title}</h2>
          <span className="truncate text-[11px] tabular-nums text-[#B7AEA0]">
            {piece.kind === "skit"
              ? `Stage Play Script · ${piece.scenes?.length ?? 1} scenes`
              : `${piece.key} ${piece.mode} · ${meterLabel} · ${Math.round(piece.bpm)} BPM`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Hidden/Accessible diagnostics telemetry badge (only visible visually if an error occurs) */}
          <span
            data-testid="vextab-diagnostics-badge"
            data-diagnostics={errorInfo ? 1 : diagCount}
            className={
              errorInfo || diagCount > 0
                ? "rounded bg-[#3A1D1D] px-1.5 py-0.5 font-mono text-[11px] text-[#FCA5A5]"
                : "sr-only"
            }
          >
            {errorInfo ? "error" : diagCount === 0 ? "0 diagnostics" : `${diagCount} diag`}
          </span>

          {piece.kind !== "skit" && allVoiceSpecs.length > 1 && viewTarget === "conductor" && (
            <button
              type="button"
              aria-pressed={layoutMode === "open"}
              onClick={() => setLayoutMode((m) => (m === "condensed" ? "open" : "condensed"))}
              title="Switch between Condensed Choir score and Open separate singer staves"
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

          {piece.kind !== "skit" && pieceHasBand && viewTarget === "conductor" && (
            <button
              type="button"
              aria-pressed={band}
              onClick={() => setBand(!band)}
              title="Toggle Studio Band & Drums staves"
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer ${
                band
                  ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]"
                  : "border-[#3B362E] bg-[#121110] text-[#B7AEA0] hover:text-[#F4EFE6]"
              }`}
            >
              <Drum className="size-3.5" />
              + Band
            </button>
          )}

          {piece.kind !== "skit" && (
            <>
              <button
                type="button"
                data-testid="score-follow-toggle"
                aria-pressed={follow}
                onClick={() => setFollow((v) => !v)}
                title={follow ? "Auto-following playhead" : "Click to follow playhead"}
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer transition-colors ${
                  follow
                    ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]"
                    : "border-[#3B362E] bg-[#121110] text-[#B7AEA0] hover:text-[#F4EFE6]"
                }`}
              >
                <LocateFixed className="size-3.5" />
                Follow
              </button>

              <ToggleGroup
                type="single"
                value={String(zoom)}
                onValueChange={(val) => {
                  if (val === "80" || val === "100" || val === "125") setZoom(Number(val) as 80 | 100 | 125);
                }}
                size="sm"
                aria-label="Score zoom"
                className="rounded-lg border border-[#3B362E] bg-[#121110] p-0.5"
              >
                {([80, 100, 125] as const).map((percent) => (
                  <ToggleGroupItem
                    key={percent}
                    value={String(percent)}
                    className="h-6 px-1.5 text-xs font-semibold text-[#B7AEA0] data-[state=on]:bg-[#2A2621] data-[state=on]:text-[#F4EFE6]"
                  >
                    {percent}%
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          )}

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

          {piece.kind !== "skit" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleExportEdition("svg")}
                title="Download engraved edition SVG"
                className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#B7AEA0] hover:text-[#F4EFE6]"
              >
                <Download className="size-3.5" />
                SVG
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleExportEdition("print")}
                title="Print Letter edition"
                className="h-7 border-[#3B362E] bg-[#121110] px-2 text-xs text-[#B7AEA0] hover:text-[#F4EFE6]"
              >
                <Printer className="size-3.5" />
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="toggle-vextab-editor"
                aria-pressed={editorOpen}
                onClick={() => setEditorOpen((v) => !v)}
                title="Inspect or live-edit VexTab 7 source"
                className={`h-7 px-2 text-xs font-semibold ${
                  editorOpen
                    ? "border-[#D9A75C] bg-[#282015] text-[#F5B851]"
                    : "border-[#3B362E] bg-[#121110] text-[#F4EFE6] hover:border-[#D9A75C]"
                }`}
              >
                <Code2 className="size-3.5" />
                VexTab
              </Button>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="sheet-only-toggle"
            aria-pressed={sheetOnly}
            onClick={() => setSheetOnly(!sheetOnly)}
            title="Full-screen Sheet-Only mode (unmounts 3D WebGL stage)"
            className={`h-7 px-2 text-xs font-semibold ${
              sheetOnly
                ? "border-[#34D399] bg-[#152821] text-[#34D399]"
                : "border-[#3B362E] bg-[#121110] text-[#F4EFE6] hover:border-[#D9A75C]"
            }`}
          >
            {sheetOnly ? <Minimize className="size-3.5" /> : <Expand className="size-3.5" />}
            {sheetOnly ? "Studio" : "Sheet-Only"}
          </Button>
        </div>
      </div>

      {/* Studio 404 Color-Coded Character & Part Extraction Ribbon */}
      {piece.kind !== "skit" && allVoiceSpecs.length > 0 && (
        <div
          aria-label="Singer colors and extracted parts"
          className={`flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b px-3 py-1.5 text-xs ${
            isPaper
              ? "border-[#DFD4BF] bg-[#F2EBD9] text-[#2A2118]"
              : "border-[#2E2B26] bg-[#191714] text-[#EFE8DA]"
          }`}
        >
          <button
            type="button"
            aria-pressed={viewTarget === "conductor"}
            onClick={() => setViewTarget("conductor")}
            style={
              viewTarget === "conductor"
                ? isPaper
                  ? { backgroundColor: "#2A2118", color: "#FAF5E8", borderColor: "#2A2118" }
                  : { backgroundColor: "#2A2621", color: "#F4EFE6", borderColor: "#D9A75C" }
                : isPaper
                  ? { backgroundColor: "rgba(255,255,255,0.82)", color: "#3A2E22", borderColor: "#CBBFA8" }
                  : { backgroundColor: "#121110", color: "#B7AEA0", borderColor: "#3B362E" }
            }
            className="rounded-md border px-2.5 py-0.5 text-xs font-semibold cursor-pointer"
          >
            All Voices ({allVoiceSpecs.length})
          </button>

          {groupedVoices.map(([groupName, groupSpecs]) => (
            <div key={groupName} className="flex flex-wrap items-center gap-1">
              {groupedVoices.length > 1 && (
                <span
                  className="px-0.5 text-[11px] font-semibold"
                  style={{ color: isPaper ? "#6A5742" : "#9E9587" }}
                >
                  {groupName}:
                </span>
              )}
              {groupSpecs.map((sp) => {
                const color = isPaper ? sp.paperColor : sp.darkColor;
                const dotColor = sp.darkColor;
                const active = viewTarget === "conductor" || viewTarget === sp.id;
                const isolated = viewTarget === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    data-testid={`part-pill-${sp.id}`}
                    aria-pressed={isolated}
                    onClick={() => handleToggleVoicePill(sp.id)}
                    title={isolated ? "Return to full score" : `Extract ${sp.name}'s part`}
                    style={{
                      backgroundColor: isolated
                        ? isPaper
                          ? "#FFFFFF"
                          : "#26221B"
                        : isPaper
                          ? "rgba(255,255,255,0.78)"
                          : "#1E1C19",
                      borderColor: isolated
                        ? dotColor
                        : isPaper
                          ? "#D8CDB8"
                          : "#2E2B26",
                      color: isolated || active ? color : isPaper ? "#6E5A44" : "#8E8577",
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold cursor-pointer transition-opacity ${
                      active ? "opacity-100" : "opacity-50 hover:opacity-85"
                    }`}
                  >
                    <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                    <span>{sp.name}</span>
                  </button>
                );
              })}
            </div>
          ))}

          {pieceHasBand && (
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                data-testid="part-pill-band"
                aria-pressed={viewTarget === "band"}
                onClick={() => setViewTarget((c) => (c === "band" ? "conductor" : "band"))}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                  viewTarget === "band"
                    ? "border-[#D9A75C] bg-[#282015] text-[#F5B851]"
                    : isPaper
                      ? "border-[#D8CDB8] bg-white/70 text-[#5C4B38]"
                      : "border-[#2E2B26] bg-[#1E1C19] text-[#A79E90]"
                }`}
              >
                Keys / Bass
              </button>
              {hasDrumsPart && (
                <button
                  type="button"
                  data-testid="part-pill-drums"
                  aria-pressed={viewTarget === "drums"}
                  onClick={() => setViewTarget((c) => (c === "drums" ? "conductor" : "drums"))}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                    viewTarget === "drums"
                      ? "border-[#D9A75C] bg-[#282015] text-[#F5B851]"
                      : isPaper
                        ? "border-[#D8CDB8] bg-white/70 text-[#5C4B38]"
                        : "border-[#2E2B26] bg-[#1E1C19] text-[#A79E90]"
                  }`}
                >
                  Drums
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Error Banner with VexTab `Find error` button */}
      {errorInfo && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-rose-500/50 bg-rose-950/80 px-3 py-1.5 text-xs text-rose-100"
        >
          <span className="truncate font-mono">{errorInfo.message}</span>
          {errorInfo.range && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleFindError}
              className="h-6 border-rose-400/50 bg-rose-900/60 px-2 text-[11px] text-rose-100"
            >
              Find error
            </Button>
          )}
        </div>
      )}

      {/* Collapsible Live VexTab 7 Source Drawer */}
      {editorOpen && piece.kind !== "skit" && (
        <div className="flex flex-col gap-1.5 border-b border-[#2E2B26] bg-[#121110] p-2.5">
          <div className="flex items-center justify-between text-[11px] text-[#B7AEA0]">
            <span className="font-mono font-semibold text-[#D9A75C]">
              VexTab 7 Source (live two-way CHIMERA score)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                onClick={() => runLiveEdit(textareaRef.current?.value ?? activeSource)}
                className="h-6 bg-[#34D399] px-2.5 text-[11px] font-bold text-[#051A12] hover:bg-[#4ade80]"
              >
                Run (Ctrl+Enter)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSourceOverride(null);
                  setErrorInfo(null);
                }}
                className="h-6 border-[#3B362E] bg-[#1B1916] px-2 text-[11px] text-[#D6CEC0]"
              >
                <RotateCcw className="size-3" />
                Reset
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(activeSource);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="h-6 border-[#3B362E] bg-[#1B1916] px-2 text-[11px] text-[#D6CEC0]"
              >
                <Copy className="size-3" />
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            aria-label="VexTab source editor"
            value={activeSource}
            onChange={(e) => setSourceOverride(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                runLiveEdit(e.currentTarget.value);
              }
            }}
            spellCheck={false}
            className="h-44 w-full resize-y rounded-md border border-[#2E2B26] bg-[#0D0C0B] p-2.5 font-mono text-xs leading-relaxed text-[#EFE8DA] focus:border-[#D9A75C] focus:outline-none"
          />
        </div>
      )}

      {/* Main Sheet Music Viewport */}
      {piece.kind === "skit" ? (
        <SpokenSkitReader piece={piece} surface={surface} />
      ) : (
        <div
          ref={scrollWrapRef}
          className={`relative flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 transition-colors ${
            isPaper
              ? "bg-[#FAF5E8] text-[#221C16]"
              : "bg-[#141311] text-[#EFE8DA] [&_svg_text]:fill-[#EFE8DA]"
          }`}
        >
          <div
            ref={scoreHostRef}
            data-testid="vextab-score-host"
            onClick={handleScoreClick}
            className="mx-auto w-full cursor-pointer select-none"
          />
        </div>
      )}
    </section>
  );
}
