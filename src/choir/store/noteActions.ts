import type { BandId } from "../band.ts";
import { shownWords } from "../captions.ts";
import { loadPiece } from "../ensemble.ts";
import { withAddedLyrics } from "../midi.ts";
import { noteName, scalePitch, type Piece } from "../music.ts";
import { sungSyllables } from "../plan.ts";
import { checkSung } from "../songCheck.ts";
import { midiToScaleDegree, shiftMidiByScaleSteps } from "../staffMath.ts";
import { currentFile } from "./helpers.ts";
import { recordNoteImpl } from "./recordNote.ts";
import type { MoppetState, StoreGet, StoreSet } from "./types.ts";

function findLeadSheetSung(src: [number, number, number, number], lesson: string) {
  const file = currentFile(lesson);
  if (file?.parsed.kind !== "song") return null;
  const [si, li, ai, ni] = src;
  const lineObj = [...new Set(file.parsed.song.sections)][si]?.lines[li];
  const sung = lineObj && !("rest" in lineObj) ? (ai < 0 ? lineObj : lineObj.with?.[ai]) : null;
  return sung && sung.degrees[ni] !== undefined ? { si, li, ai, ni, sung } : null;
}

function writeLeadSheetDegree(get: StoreGet, src: [number, number, number, number], newDeg: number): void {
  const [si, li, ai, ni] = src;
  get().editSongFile((x) => {
    if (x.kind !== "song") return;
    const l = [...new Set(x.song.sections)][si]?.lines[li];
    const s = l && !("rest" in l) ? (ai < 0 ? l : l.with?.[ai]) : null;
    if (s) s.degrees[ni] = newDeg;
  });
}

function firstPassRhythm(events: Piece["tracks"][number]["events"], li: number): number[] {
  const rhythm: number[] = [];
  let seen = false;
  let prevEnd = -Infinity;
  for (const ev of events) {
    if (ev.line === li) {
      if (seen && ev.beat - prevEnd >= 4) break;
      seen = true;
      prevEnd = ev.beat + ev.beats;
      rhythm.push(ev.beats);
    } else if (seen) break;
  }
  return rhythm;
}

function setTrackNotePitch(cur: Piece, ti: number, eventIndex: number, midi: number, status: string, set: StoreSet): void {
  const piece = structuredClone(cur);
  piece.tracks[ti].events[eventIndex].midi = midi;
  set({ piece, status });
  loadPiece(piece);
}

function addScoreNoteImpl(get: StoreGet, set: StoreSet, trackId: string, beat: number, midi: number, length: number, lyric: string) {
  const cur = get().piece;
  const track = cur.tracks.find((t) => t.id === trackId);
  if (!track || !Number.isFinite(beat) || beat < 0 || beat >= cur.beats || !Number.isInteger(midi) || midi < 0 || midi > 127 || !Number.isFinite(length) || length <= 0) {
    return { error: "Choose a position on the staff." };
  }
  const text = lyric.trim();
  const syllables = sungSyllables(text);
  if (syllables.length !== 1 || syllables[0].melisma) return { error: "Enter one sung syllable for this note." };
  const events = track.events.slice();
  const following = events.findIndex((e) => e.beat >= beat - 1e-6);
  const index = following < 0 ? events.length : following;
  const next = events[index];
  if (next && Math.abs(next.beat - beat) < 1e-6) return { error: "This voice already starts a note here. Choose another beat or voice." };
  const previous = events[index - 1];
  if (previous && previous.beat + previous.beats > beat) events[index - 1] = { ...previous, beats: beat - previous.beat };
  events.splice(index, 0, { beat, beats: Math.min(length, (next?.beat ?? cur.beats) - beat), midi, text, added: true });
  const piece = { ...cur, tracks: cur.tracks.map((t) => (t === track ? withAddedLyrics({ ...t, events }) : t)) };
  set({ piece });
  loadPiece(piece);
  return { index, undo: () => { if (get().piece === piece) { set({ piece: cur }); loadPiece(cur); } } };
}

function editNotePitchImpl(get: StoreGet, set: StoreSet, trackId: string, eventIndex: number, midi: number): void {
  const cur = get().piece;
  const ti = cur.tracks.findIndex((t) => t.id === trackId);
  const ev = cur.tracks[ti]?.events[eventIndex];
  if (ti < 0 || !ev) return;
  const ref = ev.src ? findLeadSheetSung(ev.src, get().lesson) : null;
  if (ev.src && ref) {
    const newDeg = midiToScaleDegree(midi, ev.midi, ref.sung.degrees[ref.ni], cur.key, cur.mode);
    const register = ev.midi - scalePitch(ref.sung.degrees[ref.ni], cur.key, cur.mode);
    if (scalePitch(newDeg, cur.key, cur.mode) + register !== midi) {
      setTrackNotePitch(cur, ti, eventIndex, midi, `MIDI ${midi} in this performance · export MIDI to save the accidental.`, set);
      return;
    }
    writeLeadSheetDegree(get, ev.src, newDeg);
    const actual = get().piece.tracks.find((t) => t.id === trackId)?.events[eventIndex]?.midi ?? midi;
    set({ status: `Updated ${trackId} note #${eventIndex + 1} → ${noteName(actual, cur.key, cur.mode)}${actual !== midi ? " (lead-sheet scale)" : ""}` });
    return;
  }
  setTrackNotePitch(cur, ti, eventIndex, midi, `Updated ${trackId} note #${eventIndex + 1} → ${noteName(midi, cur.key, cur.mode)}`, set);
}

function shiftTrackNoteImpl(get: StoreGet, set: StoreSet, trackId: string, eventIndex: number, steps: number): number | null {
  const cur = get().piece;
  const ti = cur.tracks.findIndex((t) => t.id === trackId);
  const ev = cur.tracks[ti]?.events[eventIndex];
  if (ti < 0 || !ev) return null;
  if (!steps) return ev.midi;
  const ref = ev.src ? findLeadSheetSung(ev.src, get().lesson) : null;
  if (ev.src && ref) {
    const oldDeg = ref.sung.degrees[ref.ni];
    const newDeg = oldDeg + steps;
    const octaveShift = 12 * Math.round((ev.midi - scalePitch(oldDeg, cur.key, cur.mode)) / 12);
    writeLeadSheetDegree(get, ev.src, newDeg);
    const actual = get().piece.tracks.find((t) => t.id === trackId)?.events[eventIndex]?.midi ?? scalePitch(newDeg, cur.key, cur.mode) + octaveShift;
    set({ status: `Shifted ${trackId} note #${eventIndex + 1} → ${noteName(actual, cur.key, cur.mode)}` });
    return actual;
  }
  const nextMidi = shiftMidiByScaleSteps(ev.midi, steps, cur.key, cur.mode);
  get().editNotePitch(trackId, eventIndex, nextMidi);
  return nextMidi;
}

function editNoteDurationImpl(get: StoreGet, set: StoreSet, trackId: string, eventIndex: number, beats: number): void {
  const cur = get().piece;
  const ti = cur.tracks.findIndex((t) => t.id === trackId);
  const track = cur.tracks[ti];
  const ev = track?.events[eventIndex];
  if (!track || !ev || !Number.isFinite(beats) || beats <= 0) return;
  const nextEv = track.events[eventIndex + 1];
  const maxBeats = nextEv ? Math.max(0.25, nextEv.beat - ev.beat) : Math.max(0.25, cur.beats - ev.beat);
  const clamped = Math.max(0.25, Math.min(maxBeats, Math.round(beats * 4) / 4));
  const piece = structuredClone(cur);
  piece.tracks[ti]!.events[eventIndex]!.beats = clamped;
  set({ piece, status: `Updated ${trackId} note #${eventIndex + 1} length → ${clamped} beats` });
  loadPiece(piece);
}

function editBandNoteDurationImpl(get: StoreGet, set: StoreSet, partId: BandId, noteIndex: number, beats: number): void {
  const cur = get().piece;
  const bi = cur.band?.findIndex((b) => b.id === partId) ?? -1;
  const part = cur.band?.[bi];
  const note = part?.notes[noteIndex];
  if (bi < 0 || !part || !note || !Number.isFinite(beats) || beats <= 0) return;
  const nextSameBeat = part.notes.slice(noteIndex + 1).find((n) => n.beat > note.beat + 1e-4);
  const maxBeats = nextSameBeat ? Math.max(0.25, nextSameBeat.beat - note.beat) : Math.max(0.25, cur.beats - note.beat);
  const clamped = Math.max(0.25, Math.min(maxBeats, Math.round(beats * 4) / 4));
  const piece = structuredClone(cur);
  piece.band![bi]!.notes[noteIndex]!.beats = clamped;
  set({ piece, status: `Updated GM ${partId} note #${noteIndex + 1} length → ${clamped} beats` });
}

function editNoteLyricImpl(get: StoreGet, set: StoreSet, trackId: string, eventIndex: number, word: string) {
  const clean = word.trim();
  if (!clean) return { ok: false, problem: "Enter a word or syllable" };
  const cur = get().piece;
  const ti = cur.tracks.findIndex((t) => t.id === trackId);
  const track = cur.tracks[ti];
  const ev = track?.events[eventIndex];
  if (!track || !ev) return { ok: false, problem: "Note not found" };
  if (ev.line !== undefined && /\s/.test(clean)) return get().editPhraseWords(trackId, ev.line, clean);
  const piece = structuredClone(cur);
  const t = piece.tracks[ti]!;
  if (ev.line !== undefined && t.phrases?.[ev.line]) {
    const syls = sungSyllables(t.phrases[ev.line]!, cur.lang);
    let k = 0;
    for (const item of t.events) {
      if (item.line === ev.line) { item.text = syls[k]?.text ?? item.text ?? "la"; delete item.line; k++; }
    }
  }
  t.events[eventIndex]!.text = clean;
  delete t.events[eventIndex]!.line;
  t.events[eventIndex]!.added = true;
  piece.tracks[ti] = withAddedLyrics(t);
  set({ piece, status: `Updated ${trackId} note #${eventIndex + 1} lyric → “${clean}”` });
  loadPiece(piece);
  return { ok: true, problem: "" };
}

function editPhraseWordsImpl(get: StoreGet, set: StoreSet, trackId: string, lineIndex: number, words: string) {
  const cur = get().piece;
  const ti = cur.tracks.findIndex((t) => t.id === trackId);
  if (ti < 0) return { ok: false, problem: "Track not found" };
  const rhythm = firstPassRhythm(cur.tracks[ti].events, lineIndex);
  if (!rhythm.length) return { ok: false, problem: "No notes in phrase" };
  const check = checkSung({ words, rhythm });
  if (!check.ok) return { ok: false, problem: check.problem };
  const piece = structuredClone(cur);
  if (piece.tracks[ti]!.phrases) piece.tracks[ti]!.phrases![lineIndex] = words;
  set({ piece, status: `Updated lyric: “${shownWords(words)}”.` });
  loadPiece(piece);
  return { ok: true, problem: "" };
}

export function createNoteActions(set: StoreSet, get: StoreGet): Pick<
  MoppetState,
  "addScoreNote" | "recordNote" | "editNotePitch" | "shiftTrackNote" | "editNoteDuration" | "editBandNotePitch" | "shiftBandNote" | "editBandNoteDuration" | "editNoteLyric" | "editPhraseWords"
> {
  return {
    addScoreNote: (id, beat, midi, len, lyric) => addScoreNoteImpl(get, set, id, beat, midi, len, lyric),
    recordNote: (input) => recordNoteImpl(get, set, input),
    editNotePitch: (id, i, midi) => editNotePitchImpl(get, set, id, i, midi),
    shiftTrackNote: (id, i, steps) => shiftTrackNoteImpl(get, set, id, i, steps),
    editNoteDuration: (id, i, beats) => editNoteDurationImpl(get, set, id, i, beats),
    editBandNotePitch: (partId, i, midi) => {
      const cur = get().piece;
      const bi = cur.band?.findIndex((b) => b.id === partId) ?? -1;
      if (bi < 0 || !cur.band?.[bi]?.notes[i]) return;
      const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
      const piece = structuredClone(cur);
      piece.band![bi]!.notes[i]!.midi = clampedMidi;
      set({ piece, status: `Updated GM ${partId} note #${i + 1} → ${noteName(clampedMidi, cur.key, cur.mode)}` });
    },
    shiftBandNote: (partId, i, steps) => {
      const cur = get().piece;
      const bi = cur.band?.findIndex((b) => b.id === partId) ?? -1;
      const note = cur.band?.[bi]?.notes[i];
      if (bi < 0 || !note) return null;
      if (!steps) return note.midi;
      const nextMidi = shiftMidiByScaleSteps(note.midi, steps, cur.key, cur.mode);
      get().editBandNotePitch(partId, i, nextMidi);
      return nextMidi;
    },
    editBandNoteDuration: (partId, i, beats) => editBandNoteDurationImpl(get, set, partId, i, beats),
    editNoteLyric: (id, i, word) => editNoteLyricImpl(get, set, id, i, word),
    editPhraseWords: (id, li, words) => editPhraseWordsImpl(get, set, id, li, words),
  };
}
