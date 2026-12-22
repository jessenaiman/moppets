import { useEffect, useMemo, useState } from "react";
import "vextab/vextab.css";
import { hasAccompaniment } from "../../choir/mix.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { compilePieceToVexTab, listVexTabParts, vexKeySignature, type ScoreNoteRef } from "../../choir/vextabScore.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";
import { useMoppet } from "../choirStores.ts";
import { exportSheetEdition, handleScoreKeyDown, resolveActiveNoteRef } from "./scoreInteractions.ts";
import { SelectedNoteBar } from "./SelectedNoteBar.tsx";
import { SheetToolbar } from "./SheetToolbar.tsx";
import { SpokenSkitReader } from "./SpokenSkitReader.tsx";
import type { SelectedNote } from "./types.ts";
import { useSheetEngine } from "./useSheetEngine.ts";
import { VexTabEditorDrawer } from "./VexTabEditorDrawer.tsx";

export function ResponsiveSheetMusic({ recordArmed = false }: { recordArmed?: boolean }) {
  const s = useMoppet();
  const [viewTarget, setViewTarget] = useState("conductor");
  const [layoutMode, setLayoutMode] = useState<"condensed" | "open">("condensed");
  const [surface, setSurface] = useState<"paper" | "dark">("paper");
  const [zoom, setZoom] = useState<80 | 100 | 125>(100);
  const [follow, setFollow] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [sourceOverride, setSourceOverride] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [diagCount, setDiagCount] = useState(0);
  const [selectedNote, setSelectedNote] = useState<SelectedNote | null>(null);
  const [lyricDraft, setLyricDraft] = useState("");
  const [lyricErr, setLyricErr] = useState("");

  const singerSpecs = useMemo(() => s.piece.tracks.filter((t) => t.events.length > 0).map((t, i) => {
    const v = s.voices.find((x) => x.id === t.id);
    const ident = v ? resolvePerformerIdentity(v, s.studio404, s.piece.title) : { artKey: t.id, name: t.id, color: undefined };
    const pair = resolveVoiceColorPair(ident.artKey, i, ident.color);
    return { id: t.id, name: ident.name, paper: pair.paper, dark: pair.stage };
  }), [s.piece, s.voices, s.studio404]);
  const partOptions = useMemo(() => listVexTabParts(s.piece, s.voices, s.studio404), [s.piece, s.voices, s.studio404]);
  const effectiveScale = useMemo(() => Number((0.7 * (zoom / 100)).toFixed(2)), [zoom]);
  const compiled = useMemo(() => s.piece.kind === "skit" ? { source: "", notes: [] as ScoreNoteRef[] } : compilePieceToVexTab(s.piece, {
    voices: s.voices, studio404: s.studio404, includeBand: s.band || viewTarget === "band" || viewTarget === "drums",
    surface, scale: effectiveScale, mode: viewTarget === "conductor" && layoutMode === "condensed" ? "conductor" : "parts",
  }), [s.piece, s.voices, s.studio404, s.band, surface, effectiveScale, viewTarget, layoutMode]);
  const activeSource = sourceOverride ?? compiled.source;
  const activeNoteRef = useMemo(() => resolveActiveNoteRef(selectedNote, compiled.notes, s.piece, singerSpecs, surface), [selectedNote, compiled.notes, s.piece, singerSpecs, surface]);

  useEffect(() => { setViewTarget("conductor"); setSourceOverride(null); setErrorMsg(null); setSelectedNote(null); }, [s.lesson]);
  useEffect(() => { if (activeNoteRef) { setLyricDraft(activeNoteRef.lyric); setLyricErr(""); } }, [activeNoteRef?.trackId, activeNoteRef?.eventIndex, activeNoteRef?.lyric]);

  const eng = useSheetEngine({ piece: s.piece, activeSource, notes: compiled.notes, viewTarget, effectiveScale, follow, recordArmed, surface, selectedNote, setSelectedNote, sourceOverride, setSourceOverride, setErrorMsg, setDiagCount });
  const { useFlats } = vexKeySignature(s.piece.key, s.piece.mode);

  return (
    <section aria-label="Sheet music stand" data-testid="responsive-sheet-music" tabIndex={0} onKeyDown={(e) => handleScoreKeyDown(e, selectedNote, s.piece, s, setSelectedNote)} className="@container desk-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl outline-none">
      <SheetToolbar
        piece={s.piece} singerSpecs={singerSpecs} pieceHasBand={hasAccompaniment(s.piece)} hasDrumsPart={partOptions.some((p) => p.id === "drums")}
        viewTarget={viewTarget} setViewTarget={setViewTarget} layoutMode={layoutMode} setLayoutMode={setLayoutMode}
        band={s.band} setBand={s.setBand} follow={follow} toggleFollow={() => setFollow((v) => !v)} zoom={zoom} setZoom={setZoom}
        surface={surface} setSurface={setSurface} editorOpen={editorOpen} toggleEditor={() => setEditorOpen((v) => !v)}
        errorMsg={errorMsg} diagCount={diagCount}
        selectedNoteSlot={activeNoteRef && s.piece.kind !== "skit" ? <SelectedNoteBar note={activeNoteRef} useFlats={useFlats} voices={s.voices} lyricDraft={lyricDraft} setLyricDraft={setLyricDraft} lyricErr={lyricErr} hasEdits={Object.keys(s.songEdits).length > 0} onCommitLyric={() => { if (!selectedNote) return; const r = s.editNoteLyric(selectedNote.trackId, selectedNote.eventIndex, lyricDraft); setLyricErr(r.ok ? "" : r.problem); }} onRevert={s.revertSongFile} onClose={() => setSelectedNote(null)} shiftTrackNote={s.shiftTrackNote} shiftBandNote={s.shiftBandNote} editNoteDuration={s.editNoteDuration} editBandNoteDuration={s.editBandNoteDuration} /> : undefined}
        onSelectVoice={(id) => { const idx = s.voices.findIndex((v) => v.id === id); if (idx >= 0) s.select(idx); }}
        onExportEdition={(kind) => exportSheetEdition(kind, activeSource, viewTarget, s.piece.title)}
      />
      {errorMsg && <div role="alert" className="border-b border-rose-500/50 bg-rose-950/80 px-3 py-1.5 font-mono text-xs text-rose-100">{errorMsg}</div>}
      {editorOpen && s.piece.kind !== "skit" && <VexTabEditorDrawer editorKey={`${s.lesson}-${viewTarget}-${layoutMode}`} activeSource={activeSource} piece={s.piece} setSourceOverride={setSourceOverride} setErrorMsg={setErrorMsg} onClose={() => setEditorOpen(false)} />}
      {s.piece.kind === "skit" ? <SpokenSkitReader piece={s.piece} isPaper={surface === "paper"} /> : <div ref={eng.scrollWrap} data-testid="vextab-scroll-wrap" onPointerDown={eng.onPointerDown} onPointerMove={eng.onPointerMove} onPointerUp={eng.onPointerUp} onPointerCancel={eng.onPointerUp} style={{ backgroundColor: surface === "paper" ? "#FAF5E8" : "#120F0C", cursor: eng.cursor, touchAction: eng.touchAction as React.CSSProperties["touchAction"] }} className="vextab-paper-surface relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-2 select-none"><div ref={eng.scoreHost} data-testid="vextab-score-host" className="mx-auto w-full" /></div>}
    </section>
  );
}
