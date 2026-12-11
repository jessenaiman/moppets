/**
 * Studio 404 Conductor's Sheet Music Stand (`vextab/browser`):
 * - Multi-measure VexTab 7 engraving (`unscaledWidth = containerWidth / scale`)
 * - Studio 404 character ink color-coding (`alias`) + 1-click part extraction pills
 * - Real-time CHIMERA playhead cursor, sounding-note glow, and viewBox-scaled auto-scroll
 * - Direct SVG grab-and-drag pitch editing (`hitTest` + `rangeFor`) + quick duration/lyric bar
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code2, Download, Expand, Layers, LocateFixed, Minimize, Moon, Printer, RotateCcw, Sun, Upload, X } from "lucide-react";
import { Player, renderConductor, renderEdition, renderScore, ScoreV2Error, type PlaybackOverlay, type ScoreLayoutMap } from "vextab/browser";
import type { ScoreHitRegion } from "vexflow";
import "vextab/vextab.css";
import { livePlaybackClock, loadPiece, seek } from "../../choir/ensemble.ts";
import { auditionNote, setStaffMidiHook } from "../../choir/live.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import type { Piece } from "../../choir/music.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { applyVexTabToPiece, compilePieceToVexTab, listVexTabParts, midiToVexPitch, parseScore, vexKeySignature, type ScoreNoteRef } from "../../choir/vextabScore.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";
import { downloadPieceMidi, importMidiFromFile } from "../midiOut.ts";
import { createChimeraPlaybackPlugin, scoreMeasures, timeToScoreLocation } from "../vextabPlayback.ts";

interface RenderedApi {
  layoutMap: ScoreLayoutMap;
  hitTest: (x: number, y: number) => ScoreHitRegion | undefined;
  rangeFor: (id: string, revision: string) => { start: number; end: number } | undefined;
  source: string;
  partCount: number;
}

const DUR_CHOICES = [{ label: "1/16", beats: 0.25 }, { label: "1/8", beats: 0.5 }, { label: "1/4", beats: 1 }, { label: "1/2", beats: 2 }, { label: "1", beats: 4 }] as const;

function SpokenSkitReader({ piece, isPaper }: { piece: Piece; isPaper: boolean }) {
  const voices = useMoppet((s) => s.voices), studio404 = useMoppet((s) => s.studio404), time = useEnsemble((s) => s.time);
  const bs = beatSeconds(piece);
  const lines = useMemo(
    () =>
      piece.tracks
        .flatMap((t, idx) => {
          const v = voices.find((x) => x.id === t.id);
          const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : { artKey: t.id, name: t.id, color: "#D9A75C" };
          const pair = resolveVoiceColorPair(ident.artKey, idx, ident.color);
          return t.events.filter((ev) => ev.text.trim()).map((ev, i) => ({
            key: `${t.id}-${i}`, speaker: ident.name, color: isPaper ? pair.paper : pair.stage,
            startSec: LEAD_IN + ev.beat * bs, endSec: LEAD_IN + (ev.beat + Math.max(0.8, ev.beats)) * bs, text: ev.text.trim(),
          }));
        })
        .sort((a, b) => a.startSec - b.startSec),
    [piece, voices, studio404, bs, isPaper],
  );
  return (
    <div className={`flex-1 overflow-y-auto p-5 font-serif ${isPaper ? "bg-[#FAF5E8] text-[#221C16]" : "bg-[#141311] text-[#EFE8DA]"}`}>
      <div className="mx-auto max-w-2xl space-y-2">
        {lines.map((l) => (
          <button key={l.key} type="button" onClick={() => seek(l.startSec)} className={`block w-full rounded-lg border px-3.5 py-2 text-left cursor-pointer ${time >= l.startSec - 0.05 && time < l.endSec ? (isPaper ? "border-[#2A6F5B] bg-[#E8F4EF]" : "border-[#34D399] bg-[#182B24]") : (isPaper ? "border-[#DFD4BF] bg-white/80" : "border-[#2A2722] bg-[#1B1916]")}`}>
            <span className="mr-2 text-xs font-bold uppercase tracking-wider" style={{ color: l.color }}>{l.speaker}:</span>
            <span className="text-sm">{l.text}</span>
          </button>
        ))}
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
  const hasEdits = useMoppet((s) => Object.keys(s.songEdits).length > 0);
  const revertSongFile = useMoppet((s) => s.revertSongFile);
  const shiftTrackNote = useMoppet((s) => s.shiftTrackNote);
  const editNotePitch = useMoppet((s) => s.editNotePitch);
  const editNoteDuration = useMoppet((s) => s.editNoteDuration);
  const editNoteLyric = useMoppet((s) => s.editNoteLyric);

  const [viewTarget, setViewTarget] = useState("conductor");
  const [layoutMode, setLayoutMode] = useState<"condensed" | "open">("condensed");
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [zoom, setZoom] = useState<80 | 100 | 125>(100);
  const [follow, setFollow] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [sourceOverride, setSourceOverride] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const [selectedNote, setSelectedNote] = useState<{ trackId: string; eventIndex: number } | null>(null);
  const [lyricDraft, setLyricDraft] = useState("");
  const [lyricErr, setLyricErr] = useState("");
  const [hoverNote, setHoverNote] = useState(false);
  const [containerWidth, setContainerWidth] = useState(560);

  const [sheetOnly, setSheetOnly] = useState(false);
  const midiImportRef = useRef<HTMLInputElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null), scoreHostRef = useRef<HTMLDivElement>(null), textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<PlaybackOverlay | null>(null), apiRef = useRef<RenderedApi | null>(null), playerRef = useRef<Player | null>(null);
  const notesRef = useRef<ScoreNoteRef[]>([]);
  const lastScrolledSystemRef = useRef<number>(-1);
  const lastScrollAtRef = useRef<number>(0);
  const dragRef = useRef<{ trackId: string; eventIndex: number; startY: number; baseMidi: number; appliedDelta: number; moved: boolean; alt: boolean } | null>(null);

  const singerSpecs = useMemo(
    () => piece.tracks.filter((t) => t.events.length > 0).map((t, i) => {
      const v = voices.find((x) => x.id === t.id), ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : { artKey: t.id, name: t.id, color: undefined };
      const pair = resolveVoiceColorPair(ident.artKey, i, ident.color);
      return { id: t.id, name: ident.name, paper: pair.paper, dark: pair.stage };
    }),
    [piece, voices, studio404],
  );
  const partOptions = useMemo(() => listVexTabParts(piece, voices, studio404), [piece, voices, studio404]);
  const pieceHasBand = useMemo(() => hasAccompaniment(piece), [piece]);
  const hasDrumsPart = useMemo(() => partOptions.some((p) => p.id === "drums"), [partOptions]);

  useEffect(() => { setViewTarget("conductor"); setSourceOverride(null); setErrorMsg(null); setSelectedNote(null); lastScrolledSystemRef.current = -1; }, [lesson]);

  const effectiveScale = useMemo(() => Number(((sheetOnly ? 0.8 : 0.64) * (zoom / 100)).toFixed(2)), [sheetOnly, zoom]);
  const compiled = useMemo(
    () => piece.kind === "skit" ? { source: "", notes: [] as ScoreNoteRef[] } : compilePieceToVexTab(piece, {
      voices, studio404, includeBand: band || viewTarget === "band" || viewTarget === "drums", surface, scale: effectiveScale,
      mode: viewTarget === "conductor" && layoutMode === "condensed" ? "conductor" : "parts",
    }),
    [piece, voices, studio404, band, surface, effectiveScale, viewTarget, layoutMode],
  );
  notesRef.current = compiled.notes;
  const activeSource = sourceOverride ?? compiled.source;

  const activeNoteRef = useMemo(() => {
    if (!selectedNote) return null;
    const hit = compiled.notes.find((n) => n.trackId === selectedNote.trackId && n.eventIndex === selectedNote.eventIndex);
    if (hit) return hit;
    const ev = piece.tracks.find((t) => t.id === selectedNote.trackId)?.events[selectedNote.eventIndex], sp = singerSpecs.find((s) => s.id === selectedNote.trackId);
    return ev && sp ? { start: 0, end: 0, trackId: sp.id, eventIndex: selectedNote.eventIndex, singerName: sp.name, ink: surface === "dark" ? sp.dark : sp.paper, midi: ev.midi, beat: ev.beat, beats: ev.beats, lyric: ev.text || "" } : null;
  }, [selectedNote, compiled.notes, piece.tracks, singerSpecs, surface]);

  useEffect(() => { if (activeNoteRef) { setLyricDraft(activeNoteRef.lyric); setLyricErr(""); } }, [activeNoteRef?.trackId, activeNoteRef?.eventIndex, activeNoteRef?.lyric]);

  // Direct Web MIDI keyboard -> Score note editing: click a note on the staff, press a MIDI key to set pitch & advance.
  useEffect(() => {
    if (!selectedNote || piece.kind === "skit") {
      setStaffMidiHook(null);
      return;
    }
    setStaffMidiHook((midi) => {
      const state = useMoppet.getState();
      const tr = state.piece.tracks.find((t) => t.id === selectedNote.trackId);
      const ev = tr?.events[selectedNote.eventIndex];
      if (!tr || !ev) return false;
      state.editNotePitch(selectedNote.trackId, selectedNote.eventIndex, midi);
      const voice = state.voices.find((v) => v.id === selectedNote.trackId) ?? state.voices[state.selected];
      if (voice) {
        void auditionNote(voice, midi, ev.text || "la", 320);
      }
      const nextIdx = selectedNote.eventIndex + 1;
      if (nextIdx < tr.events.length) {
        setSelectedNote({ trackId: selectedNote.trackId, eventIndex: nextIdx });
      }
      return true;
    });
    return () => setStaffMidiHook(null);
  }, [selectedNote, piece.kind]);

  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const measure = () => {
      const hostW = scoreHostRef.current?.clientWidth ?? 0;
      const w = Math.floor(hostW > 180 ? hostW : el.clientWidth - 24);
      if (w > 220) setContainerWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (scoreHostRef.current) ro.observe(scoreHostRef.current);
    return () => ro.disconnect();
  }, [sheetOnly, piece.kind]);

  const syncPlayheadNow = useCallback((pieceNow: Piece, shouldFollow: boolean, instant = false) => {
    const ov = overlayRef.current, api = apiRef.current;
    if (!ov || !api) return;
    const clk = livePlaybackClock();
    const active = clk.status === "playing" || ((clk.status === "paused" || clk.status === "buffering") && clk.timeSec > LEAD_IN);
    const baseLoc = active ? timeToScoreLocation(pieceNow, clk.timeSec, 0) : null;
    if (!baseLoc) {
      ov.clear();
      scoreHostRef.current?.removeAttribute("data-active-measure");
      lastScrolledSystemRef.current = -1;
      return;
    }
    let resolvedLoc = baseLoc;
    let pos = api.layoutMap.positionAt(resolvedLoc);
    if (!pos && api.partCount > 1) {
      for (let p = 1; p < api.partCount && !pos; p++) {
        const alt = { ...baseLoc, partIndex: p };
        pos = api.layoutMap.positionAt(alt);
        if (pos) resolvedLoc = alt;
      }
    }
    ov.setPosition(resolvedLoc, pieceNow.bpm);
    scoreHostRef.current?.setAttribute("data-active-measure", String(resolvedLoc.measure));

    if (!shouldFollow || !pos) return;
    const wrap = scrollWrapRef.current, svg = scoreHostRef.current?.querySelector("svg");
    if (!wrap || !svg || wrap.clientHeight <= 60) return;

    // VexTab scales SVG via `svg.style.zoom = String(effectiveScale)` rather than `viewBox`.
    // Compare `svg.getBoundingClientRect().height` against intrinsic SVG height for exact CSS pixels.
    const svgRect = svg.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const intrinsicH =
      svg.viewBox?.baseVal?.height ||
      svg.height?.baseVal?.value ||
      parseFloat(svg.getAttribute("height") || svg.style.height || "0");
    const scaleY = intrinsicH > 0 && svgRect.height > 0 ? svgRect.height / intrinsicH : effectiveScale;
    const sysTopClientY = svgRect.top + pos.systemBounds.top * scaleY;
    const sysBotClientY = svgRect.top + pos.systemBounds.bottom * scaleY;
    const outOfView = sysTopClientY < wrapRect.top + 14 || sysBotClientY > wrapRect.bottom - 18;
    const systemKey = Math.round(pos.systemBounds.top);
    const now = performance.now();
    const systemChanged = lastScrolledSystemRef.current !== systemKey;

    if ((systemChanged && outOfView) || (instant && outOfView) || (outOfView && now - lastScrollAtRef.current > 450)) {
      lastScrolledSystemRef.current = systemKey;
      lastScrollAtRef.current = now;
      const targetTop = Math.max(0, wrap.scrollTop + (sysTopClientY - wrapRect.top) - 24);
      wrap.scrollTo({ top: targetTop, behavior: instant || Math.abs(targetTop - wrap.scrollTop) > wrap.clientHeight * 1.25 ? "auto" : "smooth" });
    } else if (!outOfView) {
      lastScrolledSystemRef.current = systemKey;
    }
  }, [effectiveScale]);

  useEffect(() => {
    if (piece.kind === "skit" || !scoreHostRef.current) return;
    const host = scoreHostRef.current;
    const unscaledWidth = Math.max(940, Math.round(containerWidth / effectiveScale));
    overlayRef.current?.dispose(); playerRef.current?.dispose();
    try {
      const renderDocAtWidth = (srcText: string, w: number) => {
        const parsed = parseScore(srcText);
        const cond = viewTarget === "conductor" || !parsed.parts.some((p) => p.id === viewTarget);
        const res = cond
          ? renderConductor(host, parsed, { width: w, renderer: "svg" })
          : renderScore(host, parsed, { partId: viewTarget, width: w, renderer: "svg" });
        return { doc: parsed, isConductor: cond, rendered: res };
      };

      let attempt: ReturnType<typeof renderDocAtWidth>;
      try {
        attempt = renderDocAtWidth(activeSource, unscaledWidth);
      } catch (firstErr) {
        const msg = String(firstErr);
        if (msg.includes("InsufficientOpticalSpace")) {
          const relaxedSource = activeSource.replace(/^\s*spacing\s+optical\s*\r?\n?/m, "");
          attempt = renderDocAtWidth(relaxedSource, Math.max(1180, Math.round(unscaledWidth * 1.28)));
        } else {
          throw firstErr;
        }
      }

      const { doc, isConductor, rendered } = attempt;
      setDiagCount(rendered.diagnostics.length + (rendered.composition.sheet.getContinuousLayout()?.diagnostics.length ?? 0));
      setErrorMsg(null);
      apiRef.current = {
        layoutMap: rendered.layoutMap,
        hitTest: rendered.hitTest,
        rangeFor: rendered.rangeFor,
        source: rendered.score.source,
        partCount: isConductor ? Math.max(1, doc.parts.length) : 1,
      };
      overlayRef.current = rendered.createPlaybackOverlay();
      lastScrolledSystemRef.current = -1;
      const svg = host.querySelector("svg");
      if (svg) {
        svg.style.display = "block";
        if (!sheetOnly) {
          const rawW = svg.viewBox?.baseVal?.width || svg.width?.baseVal?.value || parseFloat(svg.getAttribute("width") || svg.style.width || "0");
          const rawH = svg.viewBox?.baseVal?.height || svg.height?.baseVal?.value || parseFloat(svg.getAttribute("height") || svg.style.height || "0");
          if (rawW > 0 && rawH > 0 && !svg.getAttribute("viewBox")) {
            svg.setAttribute("viewBox", `0 0 ${rawW} ${rawH}`);
          }
          svg.style.zoom = "";
          svg.style.width = "100%";
          svg.style.height = "auto";
          svg.style.maxWidth = "100%";
          const wrapper = host.firstElementChild as HTMLElement | null;
          if (wrapper && wrapper !== (svg as unknown as HTMLElement)) {
            wrapper.style.width = "100%";
          }
        }
        if (selectedNote && !sourceOverride) {
          const span = notesRef.current.find((n) => n.trackId === selectedNote.trackId && n.eventIndex === selectedNote.eventIndex);
          const reg = span ? rendered.navigation.regions.find((r) => { const rng = rendered.rangeFor(r.id, rendered.score.source); return r.kind === "event" && rng && rng.start < span.end && rng.end > span.start; }) : undefined;
          if (reg) {
            const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            for (const [k, v] of [["x", reg.x - 5], ["y", reg.y - 5], ["width", Math.max(16, reg.w + 10)], ["height", Math.max(16, reg.h + 10)], ["rx", 5], ["fill", "rgba(245, 184, 81, 0.22)"], ["stroke", "#D97706"], ["stroke-width", 2], ["pointer-events", "none"]]) rect.setAttribute(String(k), String(v));
            svg.appendChild(rect);
          }
        }
        if (sheetOnly) {
          const player = new Player(doc, { playback: createChimeraPlaybackPlugin(), tempo: Math.round(piece.bpm || 108), controls: { visibility: "always", size: "large", position: "bottom-center", inset: 16 } });
          player.render(svg);
          playerRef.current = player;
        }
      }
      requestAnimationFrame(() => syncPlayheadNow(useMoppet.getState().piece, follow, true));
    } catch (err) {
      setDiagCount(1);
      setErrorMsg(err instanceof ScoreV2Error ? `${err.line}:${err.column} — ${err.message}` : String(err));
    }
    return () => { overlayRef.current?.dispose(); playerRef.current?.dispose(); };
  }, [activeSource, viewTarget, containerWidth, effectiveScale, sheetOnly, piece.kind, piece.bpm, selectedNote, sourceOverride, follow, syncPlayheadNow]);

  useEffect(() => {
    if (piece.kind === "skit") return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      syncPlayheadNow(piece, follow, false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [piece, follow, syncPlayheadNow]);

  const hitVocalNote = useCallback((e: { clientX: number; clientY: number }): ScoreNoteRef | undefined => {
    if (sourceOverride) return undefined;
    const api = apiRef.current, pt = api?.layoutMap.clientPoint(e), reg = api && pt ? api.hitTest(pt.x, pt.y) : undefined;
    const rng = api && reg ? api.rangeFor(reg.id, api.source) : undefined;
    return rng ? notesRef.current.find((n) => rng.start < n.end && rng.end > n.start) : undefined;
  }, [sourceOverride]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement | null)?.closest(".vextab-transport")) return;
    const note = hitVocalNote(e);
    if (note) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedNote({ trackId: note.trackId, eventIndex: note.eventIndex });
      const vIdx = voices.findIndex((v) => v.id === note.trackId);
      if (vIdx >= 0) selectVoice(vIdx);
      dragRef.current = { trackId: note.trackId, eventIndex: note.eventIndex, startY: e.clientY, baseMidi: note.midi, appliedDelta: 0, moved: false, alt: e.altKey };
      return;
    }
    setSelectedNote(null);
    const api = apiRef.current, pt = api?.layoutMap.clientPoint(e), hit = api && pt ? api.layoutMap.hitTest(pt) : undefined;
    const bar = hit ? scoreMeasures(piece)[hit.measure - 1] : undefined;
    if (hit && bar) {
      seek(LEAD_IN + (bar.start + Number(hit.offset) * 4) * beatSeconds(piece));
      requestAnimationFrame(() => syncPlayheadNow(piece, false, false));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) { setHoverNote(Boolean(hitVocalNote(e))); return; }
    const dy = drag.startY - e.clientY;
    if (Math.abs(dy) >= 4) drag.moved = true;
    const targetDelta = Math.trunc(dy / 8);
    if (targetDelta !== drag.appliedDelta) {
      const diff = targetDelta - drag.appliedDelta;
      drag.appliedDelta = targetDelta;
      setSourceOverride(null);
      if (e.altKey || drag.alt) editNotePitch(drag.trackId, drag.eventIndex, Math.max(36, Math.min(88, drag.baseMidi + targetDelta)));
      else shiftTrackNote(drag.trackId, drag.eventIndex, diff);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const ev = !drag.moved ? piece.tracks.find((t) => t.id === drag.trackId)?.events[drag.eventIndex] : undefined;
    if (ev) seek(LEAD_IN + ev.beat * beatSeconds(piece));
  };

  const onScoreKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!selectedNote || ["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
    const tr = piece.tracks.find((t) => t.id === selectedNote.trackId);
    if (!tr) return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const dir = e.key === "ArrowUp" ? 1 : -1;
      if (e.altKey) editNotePitch(selectedNote.trackId, selectedNote.eventIndex, (tr.events[selectedNote.eventIndex]?.midi ?? 60) + dir);
      else shiftTrackNote(selectedNote.trackId, selectedNote.eventIndex, dir);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedNote({ trackId: selectedNote.trackId, eventIndex: Math.max(0, Math.min(tr.events.length - 1, selectedNote.eventIndex + (e.key === "ArrowRight" ? 1 : -1))) });
    } else if (e.key === "Escape") setSelectedNote(null);
  };

  const commitLyric = () => {
    if (!selectedNote) return;
    const res = editNoteLyric(selectedNote.trackId, selectedNote.eventIndex, lyricDraft);
    setLyricErr(res.ok ? "" : res.problem);
  };

  const exportEdition = (kind: "svg" | "print") => {
    try {
      const doc = parseScore(activeSource), off = document.createElement("div");
      const target = viewTarget === "conductor" || !doc.parts.some((p) => p.id === viewTarget) ? "conductor" : { partId: viewTarget };
      const { publication } = renderEdition(off, doc, target, { paper: "Letter", compressRests: true, pageNumbers: true, title: piece.title });
      if (!publication.pages.length) return;
      if (kind === "svg") {
        const url = URL.createObjectURL(new Blob([publication.toSVG(1)], { type: "image/svg+xml;charset=utf-8" }));
        Object.assign(document.createElement("a"), { href: url, download: `${piece.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else { const win = window.open("", "_blank"); if (win) { win.document.write(publication.toPrintHTML([])); win.document.close(); win.focus(); win.print(); } }
    } catch (err) { console.error(err); }
  };

  const isPaper = surface === "paper", { useFlats } = vexKeySignature(piece.key, piece.mode);
  const pillCls = (on: boolean) => `inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer ${on ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]" : "border-[#3B362E] bg-[#121110] text-[#D6CEC0] hover:border-[#D9A75C]"}`;

  return (
    <section aria-label="Sheet music stand" data-testid="responsive-sheet-music" tabIndex={0} onKeyDown={onScoreKeyDown} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#34302A] bg-[#161513] shadow-lg outline-none">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#2E2B26] bg-[#1D1B18] px-3 py-1.5">
        <div className="min-w-0 flex flex-col">
          <h2 className="truncate text-sm font-bold leading-tight text-[#F4EFE6]">{piece.title}</h2>
          <span className="truncate text-[11px] tabular-nums text-[#B7AEA0]">
            {piece.kind === "skit" ? `Stage Play · ${piece.scenes?.length ?? 1} scenes` : `${piece.key} ${piece.mode} · ${piece.meter || "4/4"} · ${Math.round(piece.bpm)} BPM · Drag notes ↕ to edit`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span data-testid="vextab-diagnostics-badge" data-diagnostics={errorMsg ? 1 : diagCount} className={errorMsg ? "rounded bg-[#3A1D1D] px-1.5 py-0.5 font-mono text-[11px] text-[#FCA5A5]" : "sr-only"}>{errorMsg ? "error" : `${diagCount} diag`}</span>
          {piece.kind !== "skit" && singerSpecs.length > 1 && viewTarget === "conductor" && (
            <button type="button" aria-pressed={layoutMode === "open"} onClick={() => setLayoutMode((m) => (m === "condensed" ? "open" : "condensed"))} className={pillCls(layoutMode === "open")}><Layers className="size-3.5" /> {layoutMode === "condensed" ? "Condensed" : "Open Staves"}</button>
          )}
          {piece.kind !== "skit" && pieceHasBand && viewTarget === "conductor" && (
            <button type="button" aria-pressed={band} onClick={() => setBand(!band)} className={pillCls(band)}>+ Authored MIDI</button>
          )}
          {piece.kind !== "skit" && (
            <>
              <button type="button" data-testid="score-follow-toggle" aria-pressed={follow} onClick={() => { setFollow((v) => { const next = !v; if (next) requestAnimationFrame(() => syncPlayheadNow(piece, true, true)); return next; }); }} className={pillCls(follow)}><LocateFixed className="size-3.5" /> Follow</button>
              <div className="inline-flex rounded-lg border border-[#3B362E] bg-[#121110] p-0.5">
                {([80, 100, 125] as const).map((pct) => <button key={pct} type="button" onClick={() => setZoom(pct)} className={`h-6 rounded px-1.5 text-xs font-semibold cursor-pointer ${zoom === pct ? "bg-[#2A2621] text-[#F4EFE6]" : "text-[#B7AEA0]"}`}>{pct}%</button>)}
              </div>
            </>
          )}
          <div className="inline-flex rounded-lg border border-[#3B362E] bg-[#121110] p-0.5">
            <button type="button" onClick={() => setSurface("paper")} className={`inline-flex h-6 items-center gap-1 rounded px-2 text-xs font-semibold cursor-pointer ${isPaper ? "bg-[#D9A75C] text-[#18130D]" : "text-[#B7AEA0]"}`}><Sun className="size-3" /> Paper</button>
            <button type="button" onClick={() => setSurface("dark")} className={`inline-flex h-6 items-center gap-1 rounded px-2 text-xs font-semibold cursor-pointer ${!isPaper ? "bg-[#2E2A23] text-[#F4EFE6]" : "text-[#B7AEA0]"}`}><Moon className="size-3" /> Dark</button>
          </div>
          {piece.kind !== "skit" && (
            <>
              <button type="button" onClick={() => downloadPieceMidi(piece)} title="Export Standard MIDI (.mid)" className={pillCls(false)}><Download className="size-3.5" /> .MID</button>
              <button type="button" onClick={() => midiImportRef.current?.click()} title="Import edited Standard MIDI (.mid)" className={pillCls(false)}><Upload className="size-3.5" /> Load .MID</button>
              <input ref={midiImportRef} type="file" accept=".mid,.midi,audio/midi" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importMidiFromFile(f); e.target.value = ""; }} />
              <button type="button" onClick={() => exportEdition("svg")} title="Download SVG" className={pillCls(false)}><Download className="size-3.5" /> SVG</button>
              <button type="button" onClick={() => exportEdition("print")} title="Print" className={pillCls(false)}><Printer className="size-3.5" /></button>
              <button type="button" data-testid="toggle-vextab-editor" aria-pressed={editorOpen} onClick={() => setEditorOpen((v) => !v)} className={pillCls(editorOpen)}><Code2 className="size-3.5" /> VexTab</button>
            </>
          )}
          <button type="button" data-testid="sheet-only-toggle" aria-pressed={sheetOnly} onClick={() => setSheetOnly(!sheetOnly)} className={pillCls(sheetOnly)}>
            {sheetOnly ? <Minimize className="size-3.5" /> : <Expand className="size-3.5" />} {sheetOnly ? "Studio" : "Sheet-Only"}
          </button>
        </div>
      </div>

      {piece.kind !== "skit" && singerSpecs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#2E2B26] bg-[#191714] px-3 py-1.5 text-xs text-[#EFE8DA]">
          <button type="button" onClick={() => setViewTarget("conductor")} className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${viewTarget === "conductor" ? "border-[#34D399]/80 bg-[#152821] text-[#34D399]" : "border-[#3B362E] bg-[#121110] text-[#D6CEC0] hover:border-[#D9A75C]"}`}>
            All Voices ({singerSpecs.length})
          </button>
          {singerSpecs.map((sp) => {
            const isolated = viewTarget === sp.id, active = viewTarget === "conductor" || isolated;
            return (
              <button key={sp.id} type="button" data-testid={`part-pill-${sp.id}`} aria-pressed={isolated} onClick={() => { const idx = voices.findIndex((v) => v.id === sp.id); if (idx >= 0) selectVoice(idx); setViewTarget((c) => (c === sp.id ? "conductor" : sp.id)); }} style={{ borderColor: isolated ? sp.dark : "#34302A", backgroundColor: isolated ? "#26221B" : "#141311", color: sp.dark }} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold cursor-pointer ${active ? "" : "opacity-55 hover:opacity-95"}`}>
                <span className="size-2.5 rounded-full" style={{ backgroundColor: sp.dark }} />
                <span>{sp.name}</span>
              </button>
            );
          })}
          {pieceHasBand && (
            <div className="ml-auto flex items-center gap-1">
              <button type="button" data-testid="part-pill-band" onClick={() => setViewTarget((c) => (c === "band" ? "conductor" : "band"))} className={pillCls(viewTarget === "band")}>Keys / Bass</button>
              {hasDrumsPart && <button type="button" data-testid="part-pill-drums" onClick={() => setViewTarget((c) => (c === "drums" ? "conductor" : "drums"))} className={pillCls(viewTarget === "drums")}>Drums</button>}
            </div>
          )}
        </div>
      )}

      {activeNoteRef && piece.kind !== "skit" && (
        <div data-testid="selected-note-bar" className="flex flex-wrap items-center gap-2 border-b border-[#3A3327] bg-[#1E1A14] px-3 py-1.5 text-xs text-[#F4EFE6]">
          <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: activeNoteRef.ink }}><span className="size-2.5 rounded-full" style={{ backgroundColor: activeNoteRef.ink }} />{activeNoteRef.singerName}</span>
          <span data-testid="selected-note-pitch" className="rounded bg-[#2C261E] px-2 py-0.5 font-mono font-bold text-[#F5B851]">{midiToVexPitch(activeNoteRef.midi, useFlats)}</span>
          <span className="rounded border border-emerald-500/40 bg-emerald-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">Play MIDI key to edit</span>
          <div className="inline-flex rounded border border-[#3B362E] bg-[#121110]">
            <button type="button" data-testid="note-step-down" onClick={() => shiftTrackNote(activeNoteRef.trackId, activeNoteRef.eventIndex, -1)} className="px-2 py-0.5 font-bold hover:text-[#F5B851] cursor-pointer" title="Step pitch down (ArrowDown)">−</button>
            <button type="button" data-testid="note-step-up" onClick={() => shiftTrackNote(activeNoteRef.trackId, activeNoteRef.eventIndex, 1)} className="border-l border-[#3B362E] px-2 py-0.5 font-bold hover:text-[#F5B851] cursor-pointer" title="Step pitch up (ArrowUp)">+</button>
          </div>
          <div className="inline-flex items-center gap-0.5 rounded border border-[#3B362E] bg-[#121110] p-0.5">
            {DUR_CHOICES.map((d) => <button key={d.label} type="button" onClick={() => editNoteDuration(activeNoteRef.trackId, activeNoteRef.eventIndex, d.beats)} className={`rounded px-1.5 py-0.5 font-mono text-[11px] cursor-pointer ${Math.abs(activeNoteRef.beats - d.beats) < 0.06 ? "bg-[#D9A75C] font-bold text-[#18130D]" : "text-[#B7AEA0] hover:text-white"}`}>{d.label}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); commitLyric(); }} className="flex flex-1 min-w-[140px] items-center gap-1">
            <input type="text" data-testid="selected-note-lyric" value={lyricDraft} onChange={(e) => setLyricDraft(e.target.value)} onBlur={commitLyric} placeholder="Lyric syllable…" className="h-6 min-w-0 flex-1 rounded border border-[#3B362E] bg-[#121110] px-2 font-mono text-xs text-[#F4EFE6]" />
            {lyricErr && <span className="text-[11px] text-rose-400">{lyricErr}</span>}
          </form>
          {hasEdits && <button type="button" onClick={revertSongFile} className="inline-flex items-center gap-1 rounded border border-[#4B3F2F] px-2 py-0.5 text-[11px] text-[#D9A75C] hover:bg-[#2A2319] cursor-pointer"><RotateCcw className="size-3" /> Revert Song</button>}
          <button type="button" onClick={() => setSelectedNote(null)} aria-label="Close note editor" className="text-[#9E9587] hover:text-white cursor-pointer"><X className="size-3.5" /></button>
        </div>
      )}

      {errorMsg && <div role="alert" className="border-b border-rose-500/50 bg-rose-950/80 px-3 py-1.5 font-mono text-xs text-rose-100">{errorMsg}</div>}

      {editorOpen && piece.kind !== "skit" && (
        <div className="flex flex-col gap-1.5 border-b border-[#2E2B26] bg-[#121110] p-2.5">
          <div className="flex items-center justify-between text-[11px] text-[#B7AEA0]">
            <span className="font-mono font-semibold text-[#D9A75C]">VexTab 7 Source</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => { const text = textareaRef.current?.value ?? activeSource; setSourceOverride(text); try { const { piece: updated } = applyVexTabToPiece(text, piece); setErrorMsg(null); useMoppet.setState({ piece: updated }); loadPiece(updated); } catch (err) { setErrorMsg(String(err)); } }} className="h-6 rounded bg-[#34D399] px-2.5 text-[11px] font-bold text-[#051A12] cursor-pointer">Run</button>
              <button type="button" onClick={() => { setSourceOverride(null); setErrorMsg(null); }} className="h-6 rounded border border-[#3B362E] px-2 text-[11px] text-[#D6CEC0] cursor-pointer">Reset</button>
            </div>
          </div>
          <textarea ref={textareaRef} key={`${lesson}-${viewTarget}-${layoutMode}`} defaultValue={activeSource} rows={6} spellCheck={false} className="w-full rounded border border-[#34302A] bg-[#0B0A09] p-2 font-mono text-xs text-[#F4EFE6]" />
        </div>
      )}

      {piece.kind === "skit" ? (
        <SpokenSkitReader piece={piece} isPaper={isPaper} />
      ) : (
        <div ref={scrollWrapRef} data-testid="vextab-scroll-wrap" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} style={{ backgroundColor: isPaper ? "#FAF5E8" : "#141311", cursor: dragRef.current || hoverNote ? "ns-resize" : "pointer", touchAction: dragRef.current ? "none" : "pan-y" }} className="vextab-paper-surface relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-2 select-none">
          <div ref={scoreHostRef} data-testid="vextab-score-host" className="mx-auto w-full" />
        </div>
      )}
    </section>
  );
}
