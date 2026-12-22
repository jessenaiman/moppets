import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderConductor, renderScore, ScoreV2Error, type PlaybackOverlay } from "vextab/browser";
import { auditionGmNote } from "../../audio/gmSynth.ts";
import { seek } from "../../choir/ensemble.ts";
import { auditionNote, setStaffMidiHook } from "../../choir/live.ts";
import type { Piece } from "../../choir/music.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { parseScore, type ScoreNoteRef } from "../../choir/vextabScore.ts";
import { useController, useEnsemble, useMoppet } from "../choirStores.ts";
import { scoreMeasures } from "../vextabPlayback.ts";
import { applyDragPitch, highlightSelectedNoteSvg, seekToDraggedNote, syncPlayheadToOverlay } from "./scoreInteractions.ts";
import { polishRenderedScoreSvg } from "./svgThemePolish.ts";
import { parseBandTrackId, type DragState, type RenderedApi, type SelectedNote, type SheetRefs } from "./types.ts";

function recordIncomingMidiNote(midi: number, velocity: number): void {
  const st = useMoppet.getState();
  const playTarget = useController.getState().playTarget;
  const beat = Math.max(0, (useEnsemble.getState().time - LEAD_IN) / beatSeconds(st.piece));
  const voiceId = st.voices[st.selected]?.id;
  const trackId = playTarget === "gm"
    ? "band:keys"
    : (st.piece.tracks.find((t) => t.id === voiceId)?.id ?? voiceId ?? st.piece.tracks[0]?.id ?? "neon");
  st.recordNote({ trackId, beat, midi, beats: 0.5, vel: velocity, lyric: "la", quantize: 0.25 });
}

function installStaffMidiHook(selectedNote: SelectedNote | null, isSkit: boolean, recordArmed: boolean, setSelectedNote: (n: SelectedNote | null) => void): () => void {
  if ((!selectedNote && !recordArmed) || isSkit) { setStaffMidiHook(null); return () => undefined; }
  setStaffMidiHook((midi, velocity) => {
    if (!selectedNote) { recordIncomingMidiNote(midi, velocity); return false; }
    const st = useMoppet.getState();
    const bandId = parseBandTrackId(selectedNote.trackId);
    if (bandId) {
      const part = st.piece.band?.find((b) => b.id === bandId);
      if (!part?.notes[selectedNote.eventIndex]) return false;
      st.editBandNotePitch(bandId, selectedNote.eventIndex, midi);
      void auditionGmNote(part.channel, part.program, midi, 300);
      if (selectedNote.eventIndex + 1 < part.notes.length) setSelectedNote({ trackId: selectedNote.trackId, eventIndex: selectedNote.eventIndex + 1 });
      return true;
    }
    const tr = st.piece.tracks.find((t) => t.id === selectedNote.trackId);
    const ev = tr?.events[selectedNote.eventIndex];
    if (!tr || !ev) return false;
    st.editNotePitch(selectedNote.trackId, selectedNote.eventIndex, midi);
    const voice = st.voices.find((v) => v.id === selectedNote.trackId) ?? st.voices[st.selected];
    if (voice) void auditionNote(voice, midi, ev.text || "la", 320);
    if (selectedNote.eventIndex + 1 < tr.events.length) setSelectedNote({ trackId: selectedNote.trackId, eventIndex: selectedNote.eventIndex + 1 });
    return true;
  });
  return () => setStaffMidiHook(null);
}

function renderScoreToHost(host: HTMLDivElement, source: string, width: number, viewTarget: string) {
  const once = (text: string, w: number) => {
    const doc = parseScore(text);
    const isConductor = viewTarget === "conductor" || !doc.parts.some((p) => p.id === viewTarget);
    const rendered = isConductor ? renderConductor(host, doc, { width: w, renderer: "svg" }) : renderScore(host, doc, { partId: viewTarget, width: w, renderer: "svg" });
    return { doc, isConductor, rendered };
  };
  try { return once(source, width); } catch (err) {
    if (!String(err).includes("InsufficientOpticalSpace")) throw err;
    return once(source.replace(/^\s*spacing\s+optical\s*\r?\n?/m, ""), Math.max(1180, Math.round(width * 1.28)));
  }
}

export interface SheetEngineArgs {
  piece: Piece; activeSource: string; notes: readonly ScoreNoteRef[]; viewTarget: string; effectiveScale: number; follow: boolean; recordArmed: boolean; surface: "paper" | "dark";
  selectedNote: SelectedNote | null; setSelectedNote: (n: SelectedNote | null) => void;
  sourceOverride: string | null; setSourceOverride: (v: string | null) => void;
  setErrorMsg: (m: string | null) => void; setDiagCount: (n: number) => void;
}

function mountRenderedScore(a: SheetEngineArgs, refs: SheetRefs, containerWidth: number, notes: readonly ScoreNoteRef[]): (() => void) | undefined {
  const host = refs.scoreHost.current;
  if (!host) return undefined;
  refs.overlay.current?.dispose();
  let cancelled = false;
  let raf = 0;
  try {
    const { doc, isConductor, rendered } = renderScoreToHost(host, a.activeSource, Math.max(940, Math.round(containerWidth / a.effectiveScale)), a.viewTarget);
    a.setDiagCount(rendered.diagnostics.length + (rendered.composition.sheet.getContinuousLayout()?.diagnostics.length ?? 0));
    a.setErrorMsg(null);
    refs.api.current = { layoutMap: rendered.layoutMap, hitTest: rendered.hitTest, rangeFor: rendered.rangeFor, source: rendered.score.source, partCount: isConductor ? Math.max(1, doc.parts.length) : 1 };
    refs.overlay.current = rendered.createPlaybackOverlay();
    refs.lastSystem.current = -1;
    const svg = host.querySelector("svg");
    if (svg) {
      const rawW = svg.viewBox?.baseVal?.width || svg.width?.baseVal?.value || parseFloat(svg.getAttribute("width") || "0");
      const rawH = svg.viewBox?.baseVal?.height || svg.height?.baseVal?.value || parseFloat(svg.getAttribute("height") || "0");
      if (rawW > 0 && rawH > 0 && !svg.getAttribute("viewBox")) svg.setAttribute("viewBox", `0 0 ${rawW} ${rawH}`);
      Object.assign(svg.style, { display: "block", zoom: "", width: "100%", height: "auto", maxWidth: "100%" });
      const wrap = host.firstElementChild as HTMLElement | null;
      if (wrap && wrap !== (svg as unknown as HTMLElement)) wrap.style.width = "100%";
      if (a.selectedNote && !a.sourceOverride) highlightSelectedNoteSvg(svg, rendered, a.selectedNote, notes);
      polishRenderedScoreSvg(svg, a.surface);
      void document.fonts?.ready.then(() => { if (!cancelled) polishRenderedScoreSvg(svg, a.surface); });
    }
    raf = requestAnimationFrame(() => {
      if (cancelled) return;
      if (svg) polishRenderedScoreSvg(svg, a.surface);
      syncPlayheadToOverlay(refs, useMoppet.getState().piece, a.effectiveScale, a.follow, true);
    });
  } catch (err) {
    a.setDiagCount(1);
    a.setErrorMsg(err instanceof ScoreV2Error ? `${err.line}:${err.column} — ${err.message}` : String(err));
  }
  return () => { cancelled = true; cancelAnimationFrame(raf); };
}

export function useSheetEngine(a: SheetEngineArgs) {
  const scrollWrap = useRef<HTMLDivElement>(null), scoreHost = useRef<HTMLDivElement>(null);
  const overlay = useRef<PlaybackOverlay | null>(null), api = useRef<RenderedApi | null>(null);
  const notesRef = useRef(a.notes); notesRef.current = a.notes;
  const lastSystem = useRef(-1), lastScrollAt = useRef(0), dragRef = useRef<DragState | null>(null);
  const [hoverNote, setHoverNote] = useState(false), [containerWidth, setContainerWidth] = useState(720);
  const refs = useMemo(() => ({ api, overlay, scrollWrap, scoreHost, lastSystem, lastScrollAt }), []);

  useEffect(() => installStaffMidiHook(a.selectedNote, a.piece.kind === "skit", a.recordArmed, a.setSelectedNote), [a.selectedNote, a.piece.kind, a.recordArmed, a.setSelectedNote]);
  useEffect(() => {
    const el = scrollWrap.current; if (!el) return;
    const measure = () => { const w = Math.floor((scoreHost.current?.clientWidth || 0) > 180 ? scoreHost.current!.clientWidth : el.clientWidth - 24); if (w > 220) setContainerWidth(w); };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, [a.piece.kind]);
  useEffect(() => {
    if (a.piece.kind === "skit") return;
    const cleanupPolish = mountRenderedScore(a, refs, containerWidth, notesRef.current);
    return () => { cleanupPolish?.(); refs.overlay.current?.dispose(); };
  }, [a.activeSource, a.viewTarget, containerWidth, a.effectiveScale, a.piece.kind, a.selectedNote, a.sourceOverride, a.follow, a.surface, refs]);
  useEffect(() => {
    if (a.piece.kind === "skit") return;
    let raf = 0; const tick = () => { raf = requestAnimationFrame(tick); syncPlayheadToOverlay(refs, a.piece, a.effectiveScale, a.follow, false); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [a.piece, a.effectiveScale, a.follow, refs]);

  const hitScoreNote = useCallback((e: { clientX: number; clientY: number }) => {
    if (a.sourceOverride) return undefined;
    const pt = api.current?.layoutMap.clientPoint(e);
    const reg = api.current && pt ? api.current.hitTest(pt.x, pt.y) : undefined;
    const rng = api.current && reg ? api.current.rangeFor(reg.id, api.current.source) : undefined;
    return rng ? notesRef.current.find((n) => rng.start < n.end && rng.end > n.start) : undefined;
  }, [a.sourceOverride]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = useMoppet.getState(), note = hitScoreNote(e);
    if (note) {
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); a.setSelectedNote({ trackId: note.trackId, eventIndex: note.eventIndex });
      if (note.kind !== "band") { const idx = st.voices.findIndex((v) => v.id === note.trackId); if (idx >= 0) st.select(idx); }
      dragRef.current = { trackId: note.trackId, eventIndex: note.eventIndex, startY: e.clientY, baseMidi: note.midi, appliedDelta: 0, moved: false, alt: e.altKey };
      return;
    }
    a.setSelectedNote(null);
    const pt = api.current?.layoutMap.clientPoint(e), hit = api.current && pt ? api.current.layoutMap.hitTest(pt) : undefined;
    const bar = hit ? scoreMeasures(st.piece)[hit.measure - 1] : undefined;
    if (hit && bar) { seek(LEAD_IN + (bar.start + Number(hit.offset) * 4) * beatSeconds(st.piece)); requestAnimationFrame(() => syncPlayheadToOverlay(refs, st.piece, a.effectiveScale, false, false)); }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current; if (!drag) { setHoverNote(Boolean(hitScoreNote(e))); return; }
    const dy = drag.startY - e.clientY; if (Math.abs(dy) >= 4) drag.moved = true;
    const targetDelta = Math.trunc(dy / 8);
    if (targetDelta !== drag.appliedDelta) { const diff = targetDelta - drag.appliedDelta; drag.appliedDelta = targetDelta; a.setSourceOverride(null); const st = useMoppet.getState(); applyDragPitch(drag, targetDelta, diff, e.altKey, st.piece, st.voices, st); }
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current; if (!drag) return; dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!drag.moved) seekToDraggedNote(drag, useMoppet.getState().piece);
  };
  return { scrollWrap, scoreHost, cursor: dragRef.current || hoverNote ? "ns-resize" : "pointer", touchAction: dragRef.current ? "none" : "pan-y", onPointerDown, onPointerMove, onPointerUp };
}
