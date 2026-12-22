import { RotateCcw, X } from "lucide-react";
import { auditionGmNote } from "../../audio/gmSynth.ts";
import type { BandId } from "../../choir/band.ts";
import { auditionNote } from "../../choir/live.ts";
import { midiToVexPitch, type ScoreNoteRef } from "../../choir/vextabScore.ts";
import type { MoppetVoice } from "../../choir/voices.ts";
import { DUR_CHOICES } from "./types.ts";

interface SelectedNoteBarProps {
  note: ScoreNoteRef;
  useFlats: boolean;
  voices: readonly MoppetVoice[];
  lyricDraft: string;
  setLyricDraft: (v: string) => void;
  lyricErr: string;
  hasEdits: boolean;
  onCommitLyric: () => void;
  onRevert: () => void;
  onClose: () => void;
  shiftTrackNote: (trackId: string, idx: number, dir: number) => number | null;
  shiftBandNote: (bandId: BandId, idx: number, dir: number) => number | null;
  editNoteDuration: (trackId: string, idx: number, beats: number) => void;
  editBandNoteDuration: (bandId: BandId, idx: number, beats: number) => void;
}

function DurationPicker({ note, editNoteDuration, editBandNoteDuration }: Pick<SelectedNoteBarProps, "note" | "editNoteDuration" | "editBandNoteDuration">) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded border border-[#413529] bg-[#0f0c09] p-0.5">
      {DUR_CHOICES.map((d) => (
        <button key={d.label} type="button"
          onClick={() => (note.kind === "band" && note.bandPartId ? editBandNoteDuration(note.bandPartId, note.eventIndex, d.beats) : editNoteDuration(note.trackId, note.eventIndex, d.beats))}
          className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition cursor-pointer ${Math.abs(note.beats - d.beats) < 0.06 ? "bg-[#d9a453] font-bold text-[#1a1209]" : "text-[var(--desk-ink-muted)] hover:text-[#f4ecdd]"}`}>
          {d.label}
        </button>
      ))}
    </div>
  );
}

export function SelectedNoteBar(p: SelectedNoteBarProps) {
  const step = (dir: number) => {
    if (p.note.kind === "band" && p.note.bandPartId) {
      const next = p.shiftBandNote(p.note.bandPartId, p.note.eventIndex, dir);
      if (next !== null) void auditionGmNote(p.note.channel ?? 11, p.note.program ?? 4, next, 240);
      return;
    }
    const next = p.shiftTrackNote(p.note.trackId, p.note.eventIndex, dir);
    const v = p.voices.find((x) => x.id === p.note.trackId);
    if (next !== null && v) void auditionNote(v, next, p.note.lyric || "la", 240);
  };

  return (
    <div data-testid="selected-note-bar" className="flex flex-wrap items-center gap-2 border-b border-[#45382b] bg-[#211b14] px-3 py-1.5 text-xs text-[#f4ecdd]">
      <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: p.note.ink }}>
        <span className="size-2.5 rounded-full" style={{ backgroundColor: p.note.ink }} />{p.note.singerName}
      </span>
      <span data-testid="selected-note-pitch" className="rounded bg-[#2f261b] px-2 py-0.5 font-mono font-bold text-[#f0c16e]">{midiToVexPitch(p.note.midi, p.useFlats)}</span>
      <span className="rounded border border-[#38d49c]/40 bg-[#12261e] px-1.5 py-0.5 text-[10px] font-semibold text-[#6be5b8]">Play MIDI key to edit</span>
      <div className="inline-flex rounded border border-[#413529] bg-[#120f0c]">
        <button type="button" data-testid="note-step-down" onClick={() => step(-1)} className="px-2 py-0.5 font-bold hover:text-[#f0c16e] cursor-pointer" title="Step pitch down">−</button>
        <button type="button" data-testid="note-step-up" onClick={() => step(1)} className="border-l border-[#413529] px-2 py-0.5 font-bold hover:text-[#f0c16e] cursor-pointer" title="Step pitch up">+</button>
      </div>
      <DurationPicker note={p.note} editNoteDuration={p.editNoteDuration} editBandNoteDuration={p.editBandNoteDuration} />
      {p.note.kind === "band" ? (
        <span className="rounded border border-amber-400/30 bg-amber-950/40 px-2 py-0.5 font-mono text-[11px] text-amber-200">GM Ch {(p.note.channel ?? 0) + 1} · Prog {(p.note.program ?? 0) + 1}</span>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); p.onCommitLyric(); }} className="flex min-w-[160px] flex-1 items-center gap-1.5">
          <label htmlFor="selected-note-lyric-input" className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--desk-ink-faint)]">Lyric</label>
          <input id="selected-note-lyric-input" type="text" data-testid="selected-note-lyric" value={p.lyricDraft} onChange={(e) => p.setLyricDraft(e.target.value)} onBlur={p.onCommitLyric} placeholder="Lyric syllable…" className="h-6 min-w-0 flex-1 rounded border border-[#45382b] bg-[#120f0c] px-2 font-mono text-xs text-[#f4ecdd]" />
          {p.lyricErr && <span className="text-[11px] text-rose-400">{p.lyricErr}</span>}
        </form>
      )}
      {p.hasEdits && (
        <button type="button" onClick={p.onRevert} className="inline-flex items-center gap-1 rounded border border-[#4B3F2F] px-2 py-0.5 text-[11px] text-[#D9A75C] hover:bg-[#2A2319] cursor-pointer"><RotateCcw className="size-3" /> Revert Song</button>
      )}
      <button type="button" onClick={p.onClose} aria-label="Close note editor" title="Close note editor" className="inline-flex size-[24px] shrink-0 items-center justify-center rounded border border-[#413529] bg-[#120f0c] text-[var(--desk-ink-muted)] hover:border-[#d9a453] hover:text-[#f4ecdd] cursor-pointer"><X className="size-3.5" /></button>
    </div>
  );
}
