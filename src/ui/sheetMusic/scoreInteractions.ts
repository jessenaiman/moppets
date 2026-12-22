import { renderEdition } from "vextab/browser";
import { auditionGmNote } from "../../audio/gmSynth.ts";
import { BAND_SETUP } from "../../choir/band.ts";
import { livePlaybackClock, seek } from "../../choir/ensemble.ts";
import { auditionNote } from "../../choir/live.ts";
import type { Piece } from "../../choir/music.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { parseScore, type ScoreNoteRef } from "../../choir/vextabScore.ts";
import type { MoppetVoice } from "../../choir/voices.ts";
import { timeToScoreLocation } from "../vextabPlayback.ts";
import { parseBandTrackId, type DragState, type RenderedApi, type SelectedNote, type SheetRefs, type SingerSpec } from "./types.ts";

export function resolveActiveNoteRef(
  selectedNote: SelectedNote | null,
  compiledNotes: readonly ScoreNoteRef[],
  piece: Piece,
  singerSpecs: readonly SingerSpec[],
  surface: "paper" | "dark",
): ScoreNoteRef | null {
  if (!selectedNote) return null;
  const hit = compiledNotes.find((n) => n.trackId === selectedNote.trackId && n.eventIndex === selectedNote.eventIndex);
  if (hit) return hit;
  const bandId = parseBandTrackId(selectedNote.trackId);
  if (bandId) {
    const part = piece.band?.find((b) => b.id === bandId);
    const n = part?.notes[selectedNote.eventIndex];
    if (!part || !n) return null;
    const spec = BAND_SETUP[bandId];
    return {
      start: 0, end: 0, kind: "band", trackId: selectedNote.trackId, bandPartId: bandId,
      program: part.program, channel: part.channel, eventIndex: selectedNote.eventIndex,
      singerName: spec ? `GM ${spec.name}` : `GM ${bandId}`,
      ink: surface === "dark" ? "#F5B851" : "#8A5212",
      midi: n.midi, beat: n.beat, beats: n.beats, lyric: "",
    };
  }
  const ev = piece.tracks.find((t) => t.id === selectedNote.trackId)?.events[selectedNote.eventIndex];
  const sp = singerSpecs.find((s) => s.id === selectedNote.trackId);
  if (!ev || !sp) return null;
  return {
    start: 0, end: 0, kind: "vocal", trackId: sp.id, eventIndex: selectedNote.eventIndex,
    singerName: sp.name, ink: surface === "dark" ? sp.dark : sp.paper,
    midi: ev.midi, beat: ev.beat, beats: ev.beats, lyric: ev.text || "",
  };
}

export function syncPlayheadToOverlay(
  refs: SheetRefs,
  pieceNow: Piece,
  effectiveScale: number,
  shouldFollow: boolean,
  instant = false,
): void {
  const ov = refs.overlay.current;
  const api = refs.api.current;
  if (!ov || !api) return;
  const clk = livePlaybackClock();
  const active = clk.status === "playing" || ((clk.status === "paused" || clk.status === "buffering") && clk.timeSec > LEAD_IN);
  const baseLoc = active ? timeToScoreLocation(pieceNow, clk.timeSec, 0) : null;
  if (!baseLoc) {
    ov.clear();
    refs.scoreHost.current?.removeAttribute("data-active-measure");
    refs.lastSystem.current = -1;
    return;
  }
  let resolvedLoc = baseLoc;
  let pos = api.layoutMap.positionAt(resolvedLoc);
  for (let p = 1; p < api.partCount && !pos; p++) {
    const alt = { ...baseLoc, partIndex: p };
    pos = api.layoutMap.positionAt(alt);
    if (pos) resolvedLoc = alt;
  }
  ov.setPosition(resolvedLoc, pieceNow.bpm);
  refs.scoreHost.current?.setAttribute("data-active-measure", String(resolvedLoc.measure));
  if (!shouldFollow || !pos) return;
  const wrap = refs.scrollWrap.current;
  const svg = refs.scoreHost.current?.querySelector("svg");
  if (!wrap || !svg || wrap.clientHeight <= 60) return;
  const svgRect = svg.getBoundingClientRect();
  const wrapRect = wrap.getBoundingClientRect();
  const intrinsicH = svg.viewBox?.baseVal?.height || svg.height?.baseVal?.value || parseFloat(svg.getAttribute("height") || svg.style.height || "0");
  const scaleY = intrinsicH > 0 && svgRect.height > 0 ? svgRect.height / intrinsicH : effectiveScale;
  const sysTop = svgRect.top + pos.systemBounds.top * scaleY;
  const sysBot = svgRect.top + pos.systemBounds.bottom * scaleY;
  const outOfView = sysTop < wrapRect.top + 14 || sysBot > wrapRect.bottom - 18;
  const systemKey = Math.round(pos.systemBounds.top);
  const now = performance.now();
  if ((refs.lastSystem.current !== systemKey && outOfView) || (instant && outOfView) || (outOfView && now - refs.lastScrollAt.current > 450)) {
    refs.lastSystem.current = systemKey;
    refs.lastScrollAt.current = now;
    const targetTop = Math.max(0, wrap.scrollTop + (sysTop - wrapRect.top) - 24);
    wrap.scrollTo({ top: targetTop, behavior: instant || Math.abs(targetTop - wrap.scrollTop) > wrap.clientHeight * 1.25 ? "auto" : "smooth" });
  } else if (!outOfView) {
    refs.lastSystem.current = systemKey;
  }
}

export interface PitchActions {
  shiftTrackNote: (trackId: string, idx: number, delta: number) => number | null;
  editNotePitch: (trackId: string, idx: number, midi: number) => void;
  shiftBandNote: (bandId: NonNullable<ReturnType<typeof parseBandTrackId>>, idx: number, delta: number) => number | null;
  editBandNotePitch: (bandId: NonNullable<ReturnType<typeof parseBandTrackId>>, idx: number, midi: number) => void;
}

export function applyDragPitch(
  drag: DragState,
  targetDelta: number,
  diff: number,
  altKey: boolean,
  piece: Piece,
  voices: readonly MoppetVoice[],
  actions: PitchActions,
): void {
  const bandId = parseBandTrackId(drag.trackId);
  if (bandId) {
    const part = piece.band?.find((b) => b.id === bandId);
    const nextMidi = altKey || drag.alt
      ? Math.max(24, Math.min(96, drag.baseMidi + targetDelta))
      : actions.shiftBandNote(bandId, drag.eventIndex, diff);
    if (altKey || drag.alt) actions.editBandNotePitch(bandId, drag.eventIndex, nextMidi!);
    if (nextMidi !== null && part) void auditionGmNote(part.channel, part.program, nextMidi, 190, 86);
    return;
  }
  const voice = voices.find((v) => v.id === drag.trackId);
  if (altKey || drag.alt) {
    const nextMidi = Math.max(36, Math.min(88, drag.baseMidi + targetDelta));
    actions.editNotePitch(drag.trackId, drag.eventIndex, nextMidi);
    if (voice) void auditionNote(voice, nextMidi, "la", 220);
  } else {
    const nextMidi = actions.shiftTrackNote(drag.trackId, drag.eventIndex, diff);
    if (nextMidi !== null && voice) void auditionNote(voice, nextMidi, "la", 220);
  }
}

export function seekToDraggedNote(drag: DragState, piece: Piece): void {
  const bandId = parseBandTrackId(drag.trackId);
  if (bandId) {
    const part = piece.band?.find((b) => b.id === bandId);
    const n = part?.notes[drag.eventIndex];
    if (part && n) {
      void auditionGmNote(part.channel, part.program, n.midi, 260, 92);
      seek(LEAD_IN + n.beat * beatSeconds(piece));
    }
    return;
  }
  const ev = piece.tracks.find((t) => t.id === drag.trackId)?.events[drag.eventIndex];
  if (ev) seek(LEAD_IN + ev.beat * beatSeconds(piece));
}

export function handleScoreKeyDown(
  e: React.KeyboardEvent<HTMLElement>,
  selectedNote: SelectedNote | null,
  piece: Piece,
  actions: PitchActions,
  setSelectedNote: (n: SelectedNote | null) => void,
): void {
  if (!selectedNote || ["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
  const bandId = parseBandTrackId(selectedNote.trackId);
  const bandPart = bandId ? piece.band?.find((b) => b.id === bandId) : undefined;
  const vocalTrack = bandId ? undefined : piece.tracks.find((t) => t.id === selectedNote.trackId);
  const count = bandPart ? bandPart.notes.length : (vocalTrack?.events.length ?? 0);
  if (!count) return;
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    const dir = e.key === "ArrowUp" ? 1 : -1;
    if (bandId && bandPart) {
      const next = e.altKey ? (bandPart.notes[selectedNote.eventIndex]?.midi ?? 60) + dir : actions.shiftBandNote(bandId, selectedNote.eventIndex, dir);
      if (e.altKey) actions.editBandNotePitch(bandId, selectedNote.eventIndex, next!);
      if (next !== null) void auditionGmNote(bandPart.channel, bandPart.program, next, 240);
    } else if (vocalTrack) {
      if (e.altKey) actions.editNotePitch(selectedNote.trackId, selectedNote.eventIndex, (vocalTrack.events[selectedNote.eventIndex]?.midi ?? 60) + dir);
      else actions.shiftTrackNote(selectedNote.trackId, selectedNote.eventIndex, dir);
    }
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    setSelectedNote({ trackId: selectedNote.trackId, eventIndex: Math.max(0, Math.min(count - 1, selectedNote.eventIndex + (e.key === "ArrowRight" ? 1 : -1))) });
  } else if (e.key === "Escape") {
    setSelectedNote(null);
  }
}

export function exportSheetEdition(kind: "svg" | "print", activeSource: string, viewTarget: string, title: string): void {
  try {
    const doc = parseScore(activeSource);
    const off = document.createElement("div");
    const target = viewTarget === "conductor" || !doc.parts.some((p) => p.id === viewTarget) ? "conductor" : { partId: viewTarget };
    const { publication } = renderEdition(off, doc, target, { paper: "Letter", compressRests: true, pageNumbers: true, title });
    if (!publication.pages.length) return;
    if (kind === "svg") {
      const url = URL.createObjectURL(new Blob([publication.toSVG(1)], { type: "image/svg+xml;charset=utf-8" }));
      Object.assign(document.createElement("a"), { href: url, download: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      const win = window.open("", "_blank");
      if (win) { win.document.write(publication.toPrintHTML([])); win.document.close(); win.focus(); win.print(); }
    }
  } catch (err) {
    console.error(err);
  }
}

export function highlightSelectedNoteSvg(
  svg: SVGSVGElement,
  rendered: { navigation: { regions: readonly { id: string; kind: string; x: number; y: number; w: number; h: number }[] }; rangeFor: RenderedApi["rangeFor"]; score: { source: string } },
  selectedNote: SelectedNote,
  notes: readonly ScoreNoteRef[],
): void {
  const span = notes.find((n) => n.trackId === selectedNote.trackId && n.eventIndex === selectedNote.eventIndex);
  if (!span) return;
  const reg = rendered.navigation.regions.find((r) => {
    const rng = rendered.rangeFor(r.id, rendered.score.source);
    return r.kind === "event" && rng && rng.start < span.end && rng.end > span.start;
  });
  if (!reg) return;
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const attrs: [string, string | number][] = [
    ["x", reg.x - 5], ["y", reg.y - 5], ["width", Math.max(16, reg.w + 10)], ["height", Math.max(16, reg.h + 10)],
    ["rx", 5], ["fill", "rgba(245, 184, 81, 0.22)"], ["stroke", "#D97706"], ["stroke-width", 2], ["pointer-events", "none"],
  ];
  for (const [k, v] of attrs) rect.setAttribute(k, String(v));
  svg.appendChild(rect);
}
