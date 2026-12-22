import { setBandEnabled } from "../band.ts";
import { getG2pLoader } from "../chimera.ts";
import { loadPiece } from "../ensemble.ts";
import { midiBytes, rememberSavedMidi } from "../midi.ts";
import { makeSolo } from "../music.ts";
import { SKITS } from "../skits.ts";
import { buildSong, SONGBOOK } from "../songbook.ts";
import { printSongFile, type SongFile } from "../songFile.ts";
import { SONG_FILES, SONG_SOURCES } from "../songs.ts";
import { applyTempo, currentFile, fileProblems, lessonFile, scoreFor } from "./helpers.ts";
import { persistEdits, persistNewDraft, ports, type MoppetState, type StoreGet, type StoreSet, type TempoScale } from "./types.ts";

function saveDraftEntry(cur: { file: string; parsed: SongFile; text: string }, get: StoreGet, set: StoreSet): void {
  persistNewDraft(cur.file, cur.text);
  const songEdits = { ...get().songEdits };
  delete songEdits[cur.file];
  persistEdits(songEdits);
  if (cur.parsed.kind === "song") {
    const entry = SONGBOOK.find((e) => e.id === cur.parsed.id);
    const song = cur.parsed.song;
    if (entry) {
      entry.song = song;
      entry.make = () => buildSong(song);
    }
  } else if (cur.parsed.kind === "skit") {
    const index = SKITS.findIndex((e) => e.id === cur.parsed.id);
    if (index >= 0) SKITS[index] = cur.parsed.skit;
  }
  set({ songEdits, status: "Draft saved in this browser." });
}

function applySavedSongSource(cur: { file: string; parsed: SongFile; text: string }, get: StoreGet, set: StoreSet): void {
  SONG_SOURCES.set(cur.file, cur.text);
  const savedFile = SONG_FILES.find((f) => f.kind === cur.parsed.kind && f.id === cur.parsed.id);
  if (savedFile?.kind === "song" && cur.parsed.kind === "song") Object.assign(savedFile.song, cur.parsed.song);
  if (savedFile?.kind === "round" && cur.parsed.kind === "round") {
    for (const s of cur.parsed.sets) Object.assign(savedFile.sets.find((x) => x.id === s.id)!, s);
  }
  const songEdits = { ...get().songEdits };
  delete songEdits[cur.file];
  persistEdits(songEdits);
  set({ songEdits, status: `Saved songs/${cur.file}. Commit it to keep it.` });
}

async function saveSongToServerOrDownload(cur: { file: string; parsed: SongFile; text: string }, get: StoreGet, set: StoreSet): Promise<void> {
  const serverRes = ports.storage ? await ports.storage.saveLeadSheetToServer(cur.file, cur.text) : null;
  if (serverRes?.ok) {
    if (cur.parsed.kind !== "round" && ports.storage) {
      const mid = midiBytes(get().piece);
      if (await ports.storage.saveMidiToServer(`${cur.parsed.id}.mid`, mid)) rememberSavedMidi(cur.parsed.id, mid);
    }
    applySavedSongSource(cur, get, set);
    return;
  }
  if (serverRes && !serverRes.ok) {
    set({ status: `Couldn't save: ${serverRes.error ?? "save failed"}` });
    return;
  }
  ports.exporter?.downloadFile(cur.file, cur.text, "text/plain");
  set({ status: `Downloaded ${cur.file}: put it in songs/ to keep it (the edit stays in this browser until then).` });
}

function editSongFileImpl(change: (f: SongFile) => void, set: StoreSet, get: StoreGet): void {
  const cur = currentFile(get().lesson);
  if (!cur) return;
  change(cur.parsed);
  const text = printSongFile(cur.parsed);
  const songEdits = { ...get().songEdits };
  if (text === SONG_SOURCES.get(cur.file)) delete songEdits[cur.file];
  else songEdits[cur.file] = text;
  persistEdits(songEdits);
  set({ songEdits });
  const apply = () => {
    if (get().songEdits[cur.file] !== (text === SONG_SOURCES.get(cur.file) ? undefined : text)) return;
    const problems = fileProblems(cur.parsed);
    if (problems.length) {
      set({ status: `Not singable yet: ${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""}. The score keeps the last version that fits.` });
      return;
    }
    const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
    set({ piece, baseBpm, status: cur.parsed.kind === "song" ? "Edited: every line fits its notes." : "Edited." });
    loadPiece(piece);
  };
  const loader = getG2pLoader();
  if (loader.englishLoaded()) apply();
  else {
    set({ status: "Loading the pronouncing dictionary…" });
    void loader.loadEnglish().then(apply, apply);
  }
}

function setTempoScaleImpl(tempoScale: TempoScale, set: StoreSet, get: StoreGet): void {
  const cur = get();
  const { piece, baseBpm } = applyTempo({ ...cur.piece, bpm: cur.baseBpm }, tempoScale);
  set({ tempoScale, baseBpm, piece, status: tempoScale === 1 ? "Rehearsal tempo back to 1.0×." : `Rehearsal tempo ${tempoScale}× (${piece.bpm} BPM).` });
  loadPiece(piece);
}

function revertSongFileImpl(set: StoreSet, get: StoreGet): void {
  const file = lessonFile(get().lesson);
  if (!file) return;
  const songEdits = { ...get().songEdits };
  delete songEdits[file];
  persistEdits(songEdits);
  set({ songEdits });
  const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
  set({ piece, baseBpm, status: `Back to songs/${file} as it was.` });
  loadPiece(piece);
}

async function saveSongFileImpl(set: StoreSet, get: StoreGet): Promise<void> {
  const cur = currentFile(get().lesson);
  if (!cur) return;
  if (fileProblems(cur.parsed).length) {
    set({ status: "Fix the lines that don't fit before saving." });
    return;
  }
  if (/^(skit-)?draft-/.test(cur.file)) return saveDraftEntry(cur, get, set);
  await saveSongToServerOrDownload(cur, get, set);
}

function setBandImpl(band: boolean, set: StoreSet): void {
  setBandEnabled(band);
  set({ band, status: band ? "Showing authored General MIDI band staves in Score." : "Showing vocal staves only in Score (GM MIDI band still plays via MIDI Out)." });
}

function setStudio404Impl(studio404: boolean, set: StoreSet, get: StoreGet): void {
  set({ studio404 });
  const s = get();
  if (s.lesson === "intro" || s.piece.kind === "solo") {
    const scaled = applyTempo(s.piece.kind === "solo" ? makeSolo(s.voices[s.selected]) : scoreFor(s), s.tempoScale);
    set(scaled);
    loadPiece(scaled.piece);
  }
}

export function createSongActions(set: StoreSet, get: StoreGet): Pick<
  MoppetState,
  "setTempoScale" | "editSongFile" | "revertSongFile" | "saveSongFile" | "setBand" | "setStudio404"
> {
  return {
    setTempoScale: (scale) => setTempoScaleImpl(scale, set, get),
    editSongFile: (change) => editSongFileImpl(change, set, get),
    revertSongFile: () => revertSongFileImpl(set, get),
    saveSongFile: () => saveSongFileImpl(set, get),
    setBand: (on) => setBandImpl(on, set),
    setStudio404: (on) => setStudio404Impl(on, set, get),
  };
}
