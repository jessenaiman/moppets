/**
 * The Moppets' state: the cast's recipes (saved locally), who is on the workbench, and the choice
 * of performance. Selecting a Moppet makes it the one the stage's views follow.
 */
import { create } from "zustand";
import { DEFAULT_INVENTION, invent, KEYS, makeRound, makeSolo, noteName, scalePitch, SCALES, type KeyName, type Piece, type RoundLyrics, type RoundLyricsId, type ScaleMode } from "./music.ts";
import { roundProblems } from "./roundCheck.ts";
import { buildSong, SONGBOOK, type SongId } from "./songbook.ts";
import { catalogSong, fileOf, persistDraft, SONG_FILES, SONG_SOURCES } from "./songs.ts";
import { parseSongFile, printSongFile, type SongFile } from "./songFile.ts";
import { checkSung, songProblems } from "./songCheck.ts";
import { shownWords } from "./captions.ts";
import { sungSyllables } from "./plan.ts";
import { midiToScaleDegree, shiftMidiByScaleSteps } from "./staffMath.ts";
import { rememberSavedMidi, withSongMidi } from "./songMidi.ts";
import { openMidiPiece, parseMidi, withAddedLyrics } from "./midi.ts";
import { midiBytes } from "./performanceMidi.ts";
import { padOf } from "./cast/index.ts";
import { setBandEnabled } from "./band.ts";
import { makeSkit, SKITS, skitProblems, type Skit, type SkitId } from "./skits.ts";
import { inspect, loadPiece, setVoicesProvider } from "./ensemble.ts";
import { setLiveVoice, setLiveWords, setMelodyEditHook } from "./live.ts";
import { CAST as defaults, type MoppetVoice } from "./voices.ts";
import { voicesForMode } from "./studio404.ts";
import { g2p } from "../audio/g2p.ts";

export type Lesson = "intro" | "school" | "round" | "chip" | "tabby" | "gruff" | SongId | SkitId | "newskit";
export type TempoScale = 0.5 | 0.75 | 1;
/**
 * Saved recipes override the cast, and an edit saves every Moppet. Bump the version when the cast
 * itself is retuned, or anyone who once touched a knob keeps hearing the old voices.
 * v2: the cartoon-range cast (airway size).
 */
const STORAGE_KEY = "moppet-voices-v3";

function loadSaved(): MoppetVoice[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (
      Array.isArray(saved) &&
      saved.length === defaults.length &&
      saved.every((v, i) => v?.id === defaults[i].id && v.artic && v.source && v.body)
    ) {
      return defaults.map((d, i) => {
        const old = saved[i];
        return {
          ...structuredClone(d),
          body: { ...d.body, ...old?.body },
          artic: { ...d.artic, ...old?.artic },
          source: { ...d.source, ...old?.source },
          vibrato: old?.vibrato ?? d.vibrato,
          size: old?.size ?? d.size,
        };
      });
    }
  } catch {
    // no saved voices
  }
  return structuredClone(defaults) as MoppetVoice[];
}

interface MoppetState {
  voices: MoppetVoice[];
  selected: number;
  lesson: Lesson;
  piece: Piece;
  recordedPiece: Piece | null;
  key: KeyName;
  mode: ScaleMode;
  bpm: number;
  baseBpm: number;
  tempoScale: TempoScale;
  setTempoScale: (scale: TempoScale) => void;
  repeats: number;
  /** which words the round sings: a written set, all three at once, or Claude's latest */
  roundLyrics: RoundLyricsId | "fresh";
  /** the words Claude wrote last (dev server only) */
  freshRound: RoundLyrics | null;
  /** edited lead sheets by file name (the words editor), kept until saved or reverted */
  songEdits: Record<string, string>;
  /** change the open song's or skit's lead sheet; the score follows once every line can be sung */
  editSongFile: (change: (f: SongFile) => void) => void;
  revertSongFile: () => void;
  /** write the open lead sheet into songs/ (dev server), or download it */
  saveSongFile: () => Promise<void>;
  /** the backing band (bass, electric piano, drums) under every song */
  band: boolean;
  setBand: (on: boolean) => void;
  /** Studio 404 cast look (Neon, Cue, Watt, Tabby, Gruff, Chip, Clank + Tracking & Hertz) */
  studio404: boolean;
  setStudio404: (on: boolean) => void;
  /** the skit Claude wrote last (dev server only) */
  freshSkit: Skit | null;
  writing: boolean;
  /** have Claude write a new skit for the cast, check it, and stage it */
  writeSkit: () => Promise<void>;
  /** have Claude write a new round, check it fits the tune, and sing it */
  writeRound: () => Promise<void>;
  seed: number;
  progression: string;
  groove: string;
  palette: string;
  soul: boolean;
  /** the score drawn differs from what would play (settings moved, nothing rendered yet) */
  status: string;
  select: (i: number) => void;
  setLesson: (l: Lesson) => void;
  setSettings: (s: Partial<Pick<MoppetState, "key" | "mode" | "bpm" | "repeats" | "roundLyrics" | "seed" | "progression" | "groove" | "palette" | "soul">>) => void;
  invent: () => void;
  rehearse: () => void;
  singSolo: () => void;
  edit: (fn: (v: MoppetVoice) => void, index?:number) => void;
  reset: () => void;
  savePreset: () => void;
  loadPreset: (file: File) => Promise<void>;
  /** load any MIDI file (`Load .MID`) and map all its channels into CHIMERA stems */
  singMidi: (bytes: Uint8Array, fileName?: string) => void;
  addScoreNote: (trackId: string, beat: number, midi: number, length: number, lyric: string) => { index: number; undo: () => void } | { error: string };
  editNotePitch: (trackId: string, eventIndex: number, midi: number) => void;
  /** shift one track note by `steps` scale degrees (writing back to the lead sheet when applicable); returns new MIDI pitch */
  shiftTrackNote: (trackId: string, eventIndex: number, steps: number) => number | null;
  /** edit a sung phrase's lyrics in memory for built-in songs/rounds/intros after CHIMERA syllable validation */
  editPhraseWords: (trackId: string, lineIndex: number, words: string) => { ok: boolean; problem: string };
}

function applyTempo(rawPiece: Piece, scale: TempoScale): { piece: Piece; baseBpm: number } {
  const baseBpm = rawPiece.bpm;
  if (rawPiece.kind === "skit" || scale === 1) return { piece: rawPiece, baseBpm };
  return { piece: { ...rawPiece, bpm: Math.max(30, Math.round(baseBpm * scale)) }, baseBpm };
}

const SCHOOL_BPM = 112, ROUND_BPM = 108;

function scoreFor(
  s: Pick<MoppetState, "lesson" | "key" | "mode" | "bpm" | "repeats" | "roundLyrics" | "freshRound" | "freshSkit" | "seed" | "progression" | "groove" | "palette" | "soul" | "studio404">,
  init?: { edits?: Record<string, string>; voices?: MoppetVoice[] },
): Piece {
  // an edited song or skit (words editor) plays as edited, once every line can be sung
  const edited = editedFile(s.lesson, init?.edits);
  if (edited?.kind === "skit") return makeSkit(edited.skit, init?.voices ?? useMoppet.getState().voices);
  if (edited?.kind === "song" && !songProblems(edited.song).length) {
    const id = s.lesson;
    const source = SONG_FILES.find((f) => f.id === id && f.kind === "song");
    return withSongMidi(id, buildSong(edited.song), source?.kind === "song" ? buildSong(source.song) : undefined);
  }
  const skit = s.lesson === "newskit" ? s.freshSkit : SKITS.find((x) => x.id === s.lesson);
  if (skit) return makeSkit(skit, init?.voices ?? useMoppet.getState().voices);
  if (s.lesson === "intro") {
    return withSongMidi("intro", buildSong(catalogSong("intro")));
  }
  const original = SONGBOOK.find((x) => x.id === s.lesson);
  if (original) return original.make();
  if (s.lesson === "round") {
    const round = makeRound({ sets: edited?.kind === "round" && !fileProblems(edited).length ? edited.sets : undefined, key: s.key, bpm: s.bpm, repeats: s.repeats, lyrics: s.roundLyrics === "fresh" ? (s.freshRound ?? "jam") : s.roundLyrics });
    return s.key === "D" && s.bpm === ROUND_BPM && s.repeats === 2 && s.roundLyrics === "jam" && !edited
      ? withSongMidi("round",round) : round;
  }
  return invent({ seed: s.seed, key: s.key, mode: s.mode, progression: s.progression, groove: s.groove, palette: s.palette, soul: s.soul });
}

// ------------------------------------------------------------------------- the words editor

/** Edited lead sheets, by file name (songs/<file>), kept in this browser until saved or reverted. */
const EDITS_KEY = "moppet-song-edits-v1";
function loadEdits(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(EDITS_KEY) ?? "{}") as Record<string, string>;
    // an edit that now matches its file (saved since) is no edit
    return Object.fromEntries(Object.entries(saved).filter(([f, t]) => SONG_SOURCES.has(f) && SONG_SOURCES.get(f) !== t));
  } catch {
    return {};
  }
}
function persistEdits(edits: Record<string, string>): void {
  try {
    localStorage.setItem(EDITS_KEY, JSON.stringify(edits));
  } catch {
    // private window
  }
}

/** The lead-sheet file behind a lesson, if it has one. */
export function lessonFile(lesson: string): string | null {
  if (lesson === "round") return "round.song";
  if (lesson === "intro") return "intro.song";
  if (SONGBOOK.some((x) => x.id === lesson)) return fileOf(lesson, "song");
  if (SKITS.some((x) => x.id === lesson)) return fileOf(lesson, "skit");
  return null;
}

/** A lesson's lead sheet as edited, or null when it has no edits. */
function editedFile(lesson: string, editsOverride?: Record<string, string>): SongFile | null {
  const file = lessonFile(lesson);
  const edits = editsOverride ?? useMoppet.getState().songEdits;
  const text = file ? edits[file] : undefined;
  if (!file || text === undefined) return null;
  try {
    return parseSongFile(text, `songs/${file}`);
  } catch {
    return null;
  }
}

/** A lesson's lead sheet as it stands: edited, or as loaded from songs/. */
export function currentFile(lesson: string): { file: string; parsed: SongFile; text: string; edited: boolean } | null {
  const file = lessonFile(lesson);
  if (!file) return null;
  const edits = useMoppet.getState().songEdits;
  const text = edits[file] ?? SONG_SOURCES.get(file)!;
  return { file, parsed: parseSongFile(text, `songs/${file}`), text, edited: file in edits };
}

function fileProblems(file: SongFile): string[] {
  if (file.kind === "song") return songProblems(file.song);
  if (file.kind === "round") return file.sets.flatMap(set => roundProblems(set));
  return [];
}

function persist(voices: MoppetVoice[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(voices));
  } catch {
    // private window
  }
}

const BUILTIN_LESSONS = new Set(["intro", "school", "round", "chip", "tabby", "gruff"]);

function resolveInitialLesson(): Lesson {
  if (typeof window === "undefined") return "tabby-solo";
  const act = new URLSearchParams(window.location.search).get("act");
  if (
    act &&
    (BUILTIN_LESSONS.has(act) ||
      SONGBOOK.some((x) => x.id === act) ||
      SKITS.some((x) => x.id === act))
  ) {
    return act as Lesson;
  }
  return "tabby-solo";
}

export const useMoppet = create<MoppetState>((set, get) => {
  const initialVoices = loadSaved();
  const initialEdits = loadEdits();
  const initialLesson = resolveInitialLesson();
  const initialPiece = scoreFor(
    {
      ...DEFAULT_INVENTION,
      lesson: initialLesson,
      key: "D",
      mode: "major",
      bpm: initialLesson === "round" ? ROUND_BPM : SCHOOL_BPM,
      repeats: 2,
      roundLyrics: "jam",
      freshRound: null,
      freshSkit: null,
      studio404: true,
    },
    { edits: initialEdits, voices: initialVoices },
  );
  const firstActiveIdx = initialVoices.findIndex(
    (v) =>
      initialPiece.tracks.some((t) => t.id === v.id && t.events.length) &&
      (!initialPiece.stage || initialPiece.stage.includes(v.id)),
  );
  const openingSinger = initialPiece.tracks.map(track => ({ id: track.id, beat: track.events.find(note => note.line !== undefined)?.beat ?? Infinity })).sort((a, b) => a.beat - b.beat)[0];
  const leadIndex =
    firstActiveIdx >= 0
      ? firstActiveIdx
      : initialVoices.findIndex(v => v.id === (openingSinger ?? initialPiece.tracks[0])?.id);
  return {
  voices: initialVoices,
  selected: Math.max(0, leadIndex),
  lesson: initialLesson,
  piece: initialPiece,
  recordedPiece: null,
  progression: DEFAULT_INVENTION.progression,
  groove: DEFAULT_INVENTION.groove,
  palette: DEFAULT_INVENTION.palette,
  soul: DEFAULT_INVENTION.soul,
  key: "D",
  mode: "major",
  bpm: SCHOOL_BPM,
  baseBpm: initialPiece.bpm,
  tempoScale: 1,
  setTempoScale: (tempoScale) => {
    const cur = get();
    const { piece, baseBpm } = applyTempo({ ...cur.piece, bpm: cur.baseBpm }, tempoScale);
    set({
      tempoScale,
      baseBpm,
      piece,
      status: tempoScale === 1 ? "Rehearsal tempo back to 1.0×." : `Rehearsal tempo ${tempoScale}× (${piece.bpm} BPM).`,
    });
    loadPiece(piece);
  },
  repeats: 2,
  roundLyrics: "jam",
  freshRound: null,
  freshSkit: null,
  songEdits: initialEdits,
  editSongFile: (change) => {
    const cur = currentFile(get().lesson);
    if (!cur) return;
    change(cur.parsed);
    const text = printSongFile(cur.parsed);
    const songEdits = { ...get().songEdits };
    if (text === SONG_SOURCES.get(cur.file)) delete songEdits[cur.file];
    else songEdits[cur.file] = text;
    persistEdits(songEdits);
    set({ songEdits });
    // syllables are counted by the pronouncing dictionary: without it, the letter rules miscount
    // ("check" as two) and a good edit read as unsingable
    const apply = () => {
      if (get().songEdits[cur.file] !== (text === SONG_SOURCES.get(cur.file) ? undefined : text)) return; // edited again since
      const problems = fileProblems(cur.parsed);
      if (problems.length) return set({ status: `Not singable yet: ${problems[0]}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""}. The score keeps the last version that fits.` });
      const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
      set({ piece, baseBpm, status: cur.parsed.kind === "song" ? "Edited: every line fits its notes." : "Edited." });
      loadPiece(piece);
    };
    if (g2p.loaded) apply();
    else {
      set({ status: "Loading the pronouncing dictionary…" });
      void g2p.load().then(apply, apply);
    }
  },
  revertSongFile: () => {
    const file = lessonFile(get().lesson);
    if (!file) return;
    const songEdits = { ...get().songEdits };
    delete songEdits[file];
    persistEdits(songEdits);
    set({ songEdits });
    const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
    set({ piece, baseBpm, status: `Back to songs/${file} as it was.` });
    loadPiece(piece);
  },
  saveSongFile: async () => {
    const cur = currentFile(get().lesson);
    if (!cur) return;
    if (fileProblems(cur.parsed).length) return set({ status: "Fix the lines that don't fit before saving." });
    let saved = false;
    if (/^(skit-)?draft-/.test(cur.file)) {
      persistDraft(cur.file,cur.text);
      const songEdits={...get().songEdits};delete songEdits[cur.file];persistEdits(songEdits);
      if(cur.parsed.kind==="song"){
        const entry=SONGBOOK.find(e=>e.id===cur.parsed.id);
        const song=cur.parsed.song;if(entry){entry.song=song;entry.make=()=>buildSong(song)}
      }else if(cur.parsed.kind==="skit"){
        const index=SKITS.findIndex(e=>e.id===cur.parsed.id);if(index>=0)SKITS[index]=cur.parsed.skit;
      }
      set({songEdits,status:"Draft saved in this browser."});return;
    }
    if (import.meta.env.DEV) {
      const r = await fetch("/__songs/save", { method: "POST", body: JSON.stringify({ file: cur.file, text: cur.text }) }).catch(() => null);
      if (r?.ok) {
        saved = true;
        if (cur.parsed.kind !== "round") {
          const midSlug = `${cur.parsed.id}.mid`;
          const mid = midiBytes(get().piece);
          const mr = await fetch(`/__songs/save-midi?file=${encodeURIComponent(midSlug)}`, { method: "POST", body: mid as BlobPart }).catch(() => null);
          if (mr?.ok) rememberSavedMidi(cur.parsed.id, mid);
        }
      } else if (r) return set({ status: `Couldn't save: ${await r.text()}` });
    }
    if (!saved) {
      const a = document.createElement("a");
      const u = URL.createObjectURL(new Blob([cur.text], { type: "text/plain" }));
      a.href = u;
      a.download = cur.file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    }
    if (!saved) return set({ status: `Downloaded ${cur.file}: put it in songs/ to keep it (the edit stays in this browser until then).` });
    // the file now holds this text: it is no longer an edit
    SONG_SOURCES.set(cur.file, cur.text);
    const savedFile = SONG_FILES.find(f => f.kind === cur.parsed.kind && f.id === cur.parsed.id);
    if (savedFile?.kind === "song" && cur.parsed.kind === "song") Object.assign(savedFile.song, cur.parsed.song);
    if (savedFile?.kind === "round" && cur.parsed.kind === "round") {
      for (const set of cur.parsed.sets) Object.assign(savedFile.sets.find(s => s.id === set.id)!, set);
    }

    const songEdits = { ...get().songEdits };
    delete songEdits[cur.file];
    persistEdits(songEdits);
    set({ songEdits, status: `Saved songs/${cur.file}. Commit it to keep it.` });
  },
  band: true,
  setBand: (band) => {
    setBandEnabled(band);
    set({ band, status: band ? "The band is in." : "The band sits this one out." });
    loadPiece(get().piece); // re-render with or without it
  },
  studio404: true,
  setStudio404: (studio404) => {
    set({ studio404 });
    const s = get();
    if (s.lesson === "intro" || s.piece.kind === "solo") {
      const piece = s.piece.kind === "solo" ? makeSolo(voicesForMode(s.voices, studio404)[s.selected]) : scoreFor(s);
      const scaled = applyTempo(piece, s.tempoScale);
      set(scaled);
      loadPiece(scaled.piece);
    }
  },
  writing: false,
  writeSkit: async () => {
    set({ writing: true, status: "Claude is writing a new skit…" });
    let feedback: string | undefined;
    try {
      await g2p.load(); // line lengths are timed from the dictionary's syllables
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await fetch("/__claude/skit", { method: "POST", body: JSON.stringify({ feedback, cast: get().voices.map((v) => ({ id: v.id, name: v.name, role: v.role })) }) });
        if (!r.ok) throw new Error(await r.text());
        const w = (await r.json()) as Skit & { object?: string };
        const problems = skitProblems(w, get().voices);
        if (!problems.length) {
          const freshSkit: Skit = { id: "newskit", title: w.title, description: w.description || "Written by Claude", scenes: w.scenes };
          set({ freshSkit, lesson: "newskit" });
          const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
          set({ piece, baseBpm, status: `New skit${w.object ? ` about ${w.object}` : ""}, written by Claude${attempt ? ` (try ${attempt + 1})` : ""}.` });
          loadPiece(piece);
          return;
        }
        feedback = problems.join("; ");
        set({ status: `Claude's skit didn't fit (${feedback}). Asking again…` });
      }
      set({ status: `Claude couldn't write a usable skit in three tries (${feedback}).` });
    } catch (e) {
      set({ status: `Couldn't write a skit: ${e instanceof Error ? e.message : e}` });
    } finally {
      set({ writing: false });
    }
  },
  writeRound: async () => {
    set({ writing: true, status: "Claude is writing a new round…" });
    let feedback: string | undefined;
    try {
      await g2p.load(); // the syllable check needs the dictionary, not just the letter rules
      for (let attempt = 0; attempt < 3; attempt++) {
        const r = await fetch("/__claude/round", { method: "POST", body: JSON.stringify({ feedback }) });
        if (!r.ok) throw new Error(await r.text());
        const w = (await r.json()) as RoundLyrics & { object?: string };
        const problems = roundProblems(w);
        if (!problems.length) {
          const freshRound = { id: "fresh", title: w.title, lines: w.lines.map((l) => l.trim()), last: w.last };
          set({ freshRound, roundLyrics: "fresh", lesson: "round" });
          const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
          set({ piece, baseBpm, status: `New round${w.object ? ` about ${w.object}` : ""}, written by Claude${attempt ? ` (try ${attempt + 1})` : ""}.` });
          loadPiece(piece);
          return;
        }
        feedback = problems.join("; ");
        set({ status: `Claude's words didn't fit the tune (${feedback}). Asking again…` });
      }
      set({ status: `Claude couldn't fit the tune in three tries (${feedback}). Kept the old words.` });
    } catch (e) {
      set({ status: `Couldn't write a round: ${e instanceof Error ? e.message : e}` });
    } finally {
      set({ writing: false });
    }
  },
  seed: 404,
  status: "",
  select: (i) => {
    set({ selected: i });
    inspect(get().voices[i].id);
  },
  setLesson: (lesson) => {
    const s = get();
    const bpm = lesson === "round" ? ROUND_BPM : SCHOOL_BPM;
    const next = { ...s, lesson, bpm, mode: lesson === "round" ? ("major" as ScaleMode) : s.mode };
    const { piece, baseBpm } = applyTempo(scoreFor(next), s.tempoScale);
    const stockRound = next.key === "D" && next.repeats === 2 && next.roundLyrics === "jam";
    const stockInvention = Object.entries(DEFAULT_INVENTION).every(([key,value]) => next[key as keyof typeof next] === value);
    const recorded = next.tempoScale === 1 && !editedFile(lesson) && lesson !== "newskit"
      && (lesson !== "round" || stockRound) && (lesson !== "school" || stockInvention);
    set({ lesson, bpm, baseBpm, mode: next.mode, piece, recordedPiece: recorded ? piece : null, status: "" });
    loadPiece(piece);
    const singing = (id:string) => piece.tracks.some(t => t.id === id && t.events.length) && (!piece.stage || piece.stage.includes(id));
    if (!singing(s.voices[s.selected].id)) {
      const first = s.voices.findIndex(v=>singing(v.id));
      if (first >= 0) get().select(first);
    }
  },
  setSettings: (changes) => {
    set(changes);
    if ("key" in changes && !(changes.key! in KEYS)) return;
    if ("mode" in changes && !(changes.mode! in SCALES)) return;
    const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
    set({ piece, baseBpm, status: "Settings changed: the score below is the new version." });
    loadPiece(piece);
  },
  invent: () => {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    set({ seed });
    const { piece, baseBpm } = applyTempo(scoreFor({ ...get(), seed }), get().tempoScale);
    set({ piece, baseBpm, status: `New invention, seed ${seed}.` });
    loadPiece(piece);
  },
  rehearse: () => {
    const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
    set({ piece, baseBpm, status: "Rehearsing the round from the top." });
    loadPiece(piece);
  },
  singSolo: () => {
    const s = get();
    const v = voicesForMode(s.voices, s.studio404)[s.selected];
    const { piece, baseBpm } = applyTempo(makeSolo(v), s.tempoScale);
    set({ piece, baseBpm, status: "" });
    loadPiece(piece);
  },
  edit: (fn, index=get().selected) => {
    const voices = structuredClone(get().voices);
    fn(voices[index]);
    set({ voices });
    persist(voices);
  },
  reset: () => {
    const voices = structuredClone(get().voices);
    voices[get().selected] = structuredClone(defaults[get().selected]) as MoppetVoice;
    set({ voices });
    persist(voices);
    inspect(voices[get().selected].id);
    const s = get();
    loadPiece(s.piece);
  },
  savePreset: () => {
    const v = get().voices[get().selected];
    const a = document.createElement("a");
    const u = URL.createObjectURL(new Blob([JSON.stringify(v, null, 2)], { type: "application/json" }));
    a.href = u;
    a.download = `moppet-${v.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  },
  loadPreset: async (file) => {
    const v = JSON.parse(await file.text()) as MoppetVoice;
    const i = get().voices.findIndex((x) => x.id === v.id);
    if (i < 0 || !v.artic || !v.source || !v.body) throw new Error("Not a Moppet preset");
    const voices = structuredClone(get().voices);
    voices[i] = { ...voices[i], body: { ...voices[i].body, ...v.body }, artic: { ...voices[i].artic, ...v.artic }, source: { ...voices[i].source, ...v.source }, vibrato: v.vibrato ?? voices[i].vibrato, size: v.size ?? voices[i].size };
    set({ voices, selected: i });
    persist(voices);
    inspect(voices[i].id);
    const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
    set({ piece, baseBpm });
    loadPiece(piece);
  },
  singMidi: (bytes, fileName) => {
    try {
      const parsed = parseMidi(bytes);
      const slug = fileName?.replace(/^songs\//, "").replace(/\.(mid|midi)$/i, "").toLowerCase();
      const matchedSong = slug ? SONGBOOK.find((s) => s.id === slug) : undefined;
      const basePiece = matchedSong ? buildSong(matchedSong.song) : { ...get().piece, bpm: get().baseBpm };
      const castSpec = get().voices.map((v) => ({ id: v.id, register: v.register, pad: padOf(v.id) }));
      const { piece: raw, summary } = openMidiPiece(basePiece, parsed, castSpec, fileName);
      const { piece, baseBpm } = applyTempo(raw, get().tempoScale);
      set({
        ...(matchedSong ? { lesson: matchedSong.id } : {}),
        piece,
        baseBpm,
        status: summary,
      });
      loadPiece(piece);
    } catch (error) {
      set({ status: error instanceof Error ? error.message : String(error) });
    }
  },
  addScoreNote: (trackId, beat, midi, length, lyric) => {
    const cur = get().piece;
    const track = cur.tracks.find(t => t.id === trackId);
    if (!track || !Number.isFinite(beat) || beat < 0 || beat >= cur.beats ||
        !Number.isInteger(midi) || midi < 0 || midi > 127 || !Number.isFinite(length) || length <= 0)
      return { error: "Choose a position on the staff." };
    const text = lyric.trim();
    const syllables = sungSyllables(text);
    if (syllables.length !== 1 || syllables[0].melisma)
      return { error: "Enter one sung syllable for this note." };
    const events = track.events.slice();
    const following = events.findIndex(e => e.beat >= beat - 1e-6);
    const index = following < 0 ? events.length : following;
    const next = events[index];
    if (next && Math.abs(next.beat - beat) < 1e-6)
      return { error: "This voice already starts a note here. Choose another beat or voice." };
    const previous = events[index - 1];
    if (previous && previous.beat + previous.beats > beat)
      events[index - 1] = { ...previous, beats: beat - previous.beat };
    const beats = Math.min(length, (next?.beat ?? cur.beats) - beat);
    events.splice(index, 0, { beat, beats, midi, text, added: true });
    const piece = { ...cur, tracks: cur.tracks.map(t => t === track ? withAddedLyrics({ ...t, events }) : t) };
    set({ piece });
    loadPiece(piece);
    return { index, undo: () => {
      if (get().piece !== piece) return;
      set({ piece: cur });
      loadPiece(cur);
    } };
  },
  editNotePitch: (trackId, eventIndex, midi) => {
    const cur = get().piece;
    const ti = cur.tracks.findIndex((t) => t.id === trackId);
    const ev = cur.tracks[ti]?.events[eventIndex];
    if (ti < 0 || !ev) return;
    const file = currentFile(get().lesson);
    if (ev.src && file?.parsed.kind === "song") {
      const [si, li, ai, ni] = ev.src;
      const lineObj = [...new Set(file.parsed.song.sections)][si]?.lines[li];
      const sung = lineObj && !("rest" in lineObj) ? (ai < 0 ? lineObj : lineObj.with?.[ai]) : null;
      if (sung && sung.degrees[ni] !== undefined) {
        const newDeg = midiToScaleDegree(midi, ev.midi, sung.degrees[ni], cur.key, cur.mode);
        const register = ev.midi - scalePitch(sung.degrees[ni], cur.key, cur.mode);
        if(scalePitch(newDeg,cur.key,cur.mode)+register!==midi){
          // The scale-degree file cannot encode this accidental. Keep its exact
          // MIDI pitch in the performance, as we do for imported MIDI edits.
          const piece=structuredClone(cur);
          piece.tracks[ti].events[eventIndex].midi=midi;
          set({piece,status:`MIDI ${midi} in this performance · export MIDI to save the accidental.`});
          loadPiece(piece);return;
        }
        get().editSongFile((x) => {
          if (x.kind !== "song") return;
          const l = [...new Set(x.song.sections)][si]?.lines[li];
          const s = l && !("rest" in l) ? (ai < 0 ? l : l.with?.[ai]) : null;
          if (s) s.degrees[ni] = newDeg;
        });
        const actual = get().piece.tracks.find((t) => t.id === trackId)?.events[eventIndex]?.midi ?? midi;
        const snapped = actual !== midi ? " (lead-sheet scale)" : "";
        set({ status: `Updated ${trackId} note #${eventIndex + 1} → ${noteName(actual, cur.key, cur.mode)}${snapped}` });
        return;
      }
    }
    const piece = structuredClone(cur);
    piece.tracks[ti].events[eventIndex].midi = midi;
    set({ piece, status: `Updated ${trackId} note #${eventIndex + 1} → ${noteName(midi, cur.key, cur.mode)}` });
    loadPiece(piece);
  },
  shiftTrackNote: (trackId, eventIndex, steps) => {
    const cur = get().piece;
    const ti = cur.tracks.findIndex((t) => t.id === trackId);
    const ev = cur.tracks[ti]?.events[eventIndex];
    if (ti < 0 || !ev) return null;
    if (!steps) return ev.midi;
    const file = currentFile(get().lesson);
    if (ev.src && file?.parsed.kind === "song") {
      const [si, li, ai, ni] = ev.src;
      const lineObj = [...new Set(file.parsed.song.sections)][si]?.lines[li];
      const sung = lineObj && !("rest" in lineObj) ? (ai < 0 ? lineObj : lineObj.with?.[ai]) : null;
      if (lineObj && !("rest" in lineObj) && sung && sung.degrees[ni] !== undefined) {
        const newDeg = sung.degrees[ni] + steps;
        const oldDeg = sung.degrees[ni];
        const octaveShift = 12 * Math.round((ev.midi - scalePitch(oldDeg, cur.key, cur.mode)) / 12);
        get().editSongFile((x) => {
          if (x.kind !== "song") return;
          const l = [...new Set(x.song.sections)][si]?.lines[li];
          const s = l && !("rest" in l) ? (ai < 0 ? l : l.with?.[ai]) : null;
          if (s) s.degrees[ni] = newDeg;
        });
        const actual = get().piece.tracks.find((t) => t.id === trackId)?.events[eventIndex]?.midi ?? (scalePitch(newDeg, cur.key, cur.mode) + octaveShift);
        set({ status: `Shifted ${trackId} note #${eventIndex + 1} → ${noteName(actual, cur.key, cur.mode)}` });
        return actual;
      }
    }
    const nextMidi = shiftMidiByScaleSteps(ev.midi, steps, cur.key, cur.mode);
    get().editNotePitch(trackId, eventIndex, nextMidi);
    return nextMidi;
  },
  editPhraseWords: (trackId, lineIndex, words) => {
    const cur = get().piece;
    const ti = cur.tracks.findIndex((t) => t.id === trackId);
    if (ti < 0) return { ok: false, problem: "Track not found" };
    const firstPassRhythm = (events: typeof cur.tracks[number]["events"], li: number) => {
      const rhythm: number[] = [];
      let seen = false, prevEnd = -Infinity;
      for (const ev of events) {
        if (ev.line === li) {
          if (seen && ev.beat - prevEnd >= 4) break;
          seen = true;
          prevEnd = ev.beat + ev.beats;
          rhythm.push(ev.beats);
        } else if (seen) break;
      }
      return rhythm;
    };
    const rhythm = firstPassRhythm(cur.tracks[ti].events, lineIndex);
    if (!rhythm.length) return { ok: false, problem: "No notes in phrase" };
    const check = checkSung({ words, rhythm });
    if (!check.ok) return { ok: false, problem: check.problem };
    const piece = structuredClone(cur);
    const t = piece.tracks[ti];
    if (t.phrases) {
      t.phrases[lineIndex] = words;
    }
    if (t.lines) {
      t.lines[lineIndex] = words;
      let passNote = 0, lastBeat = -Infinity, inPass = false;
      for (const ev of t.events) {
        if (ev.line === lineIndex) {
          if (!inPass || ev.beat - lastBeat >= 4) passNote = 0;
          inPass = true;
          lastBeat = ev.beat + ev.beats;
          if (check.syllables[passNote] !== undefined) ev.text = check.syllables[passNote];
          passNote++;
        } else {
          inPass = false;
        }
      }
      if (!t.phrases) {
        const candidatePhrases = [...t.lines];
        const allFit = candidatePhrases.every((lineText, k) => {
          const lineRhythm = firstPassRhythm(t.events, k);
          if (!lineRhythm.length) return false;
          try {
            return sungSyllables(lineText).length === lineRhythm.length;
          } catch {
            return false;
          }
        });
        if (allFit) t.phrases = candidatePhrases;
      }
    }
    set({ piece, status: `Updated lyric: “${shownWords(words)}”.` });
    loadPiece(piece);
    return { ok: true, problem: "" };
  },
}; });

setVoicesProvider(() => useMoppet.getState().voices);
loadPiece(useMoppet.getState().piece);

// the live Moppet (live.ts) is the selected one, singing its lines in the piece on stage
let liveKey = "";
useMoppet.subscribe((m) => {
  const v = m.voices[m.selected];
  const key = `${JSON.stringify(v)}|${m.selected}`;
  if (key !== liveKey) {
    liveKey = key;
    setLiveVoice(v);
  }
});
let wordsKey: [Piece | null, number] = [null, -1];
useMoppet.subscribe((m) => {
  if (m.piece === wordsKey[0] && m.selected === wordsKey[1]) return;
  wordsKey = [m.piece, m.selected];
  setLiveWords(m.piece, m.voices[m.selected].id);
});
setLiveVoice(useMoppet.getState().voices[useMoppet.getState().selected]);

setMelodyEditHook((midi, index) => {
  const s = useMoppet.getState();
  const id = s.voices[s.selected]?.id;
  const track = s.piece.tracks.find((t) => t.id === id) ?? s.piece.tracks[0];
  if (!track || !track.events.length) return null;
  const idx = Math.max(0, Math.min(track.events.length - 1, index));
  const sung = midi;
  s.editNotePitch(track.id, idx, sung);
  const nextIndex = (idx + 1) % track.events.length;
  return { nextIndex, label: `${track.id} note ${idx + 1}/${track.events.length} → ${noteName(sung, s.piece.key, s.piece.mode)}` };
});
