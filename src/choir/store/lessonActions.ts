import { padOf } from "../cast/index.ts";
import { inspect, loadPiece } from "../ensemble.ts";
import { openMidiPiece, parseMidi } from "../midi.ts";
import { DEFAULT_INVENTION, KEYS, makeSolo, SCALES, type ScaleMode } from "../music.ts";
import { buildSong, SONGBOOK } from "../songbook.ts";
import type { TextBlobSource } from "../songPorts.ts";
import { CAST as defaults, type MoppetVoice } from "../voices.ts";
import { applyTempo, editedFile, scoreFor } from "./helpers.ts";
import { persistVoices, ports, ROUND_BPM, SCHOOL_BPM, type Lesson, type MoppetState, type StoreGet, type StoreSet } from "./types.ts";

function setLessonImpl(lesson: Lesson, set: StoreSet, get: StoreGet): void {
  const s = get();
  const bpm = lesson === "round" ? ROUND_BPM : SCHOOL_BPM;
  const next = { ...s, lesson, bpm, mode: lesson === "round" ? ("major" as ScaleMode) : s.mode };
  const { piece, baseBpm } = applyTempo(scoreFor(next), s.tempoScale);
  const stockRound = next.key === "D" && next.repeats === 2 && next.roundLyrics === "jam";
  const stockInvention = Object.entries(DEFAULT_INVENTION).every(([k, v]) => next[k as keyof typeof next] === v);
  const recorded =
    next.tempoScale === 1 && !editedFile(lesson) && lesson !== "newskit" &&
    (lesson !== "round" || stockRound) && (lesson !== "school" || stockInvention);
  set({ lesson, bpm, baseBpm, mode: next.mode, piece, recordedPiece: recorded ? piece : null, status: "" });
  loadPiece(piece);
  const singing = (id: string) => piece.tracks.some((t) => t.id === id && t.events.length) && (!piece.stage || piece.stage.includes(id));
  if (!singing(s.voices[s.selected].id)) {
    const first = s.voices.findIndex((v) => singing(v.id));
    if (first >= 0) get().select(first);
  }
}

async function loadPresetImpl(file: TextBlobSource | string, set: StoreSet, get: StoreGet): Promise<void> {
  const rawText = typeof file === "string" ? file : await file.text();
  const v = JSON.parse(rawText) as MoppetVoice;
  const i = get().voices.findIndex((x) => x.id === v.id);
  if (i < 0 || !v.artic || !v.source || !v.body) throw new Error("Not a Moppet preset");
  const voices = structuredClone(get().voices);
  voices[i] = { ...voices[i], body: { ...voices[i].body, ...v.body }, artic: { ...voices[i].artic, ...v.artic }, source: { ...voices[i].source, ...v.source }, vibrato: v.vibrato ?? voices[i].vibrato, size: v.size ?? voices[i].size };
  set({ voices, selected: i });
  persistVoices(voices);
  inspect(voices[i].id);
  const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
  set({ piece, baseBpm });
  loadPiece(piece);
}

function singMidiImpl(bytes: Uint8Array, fileName: string | undefined, set: StoreSet, get: StoreGet): void {
  try {
    const parsed = parseMidi(bytes);
    const slug = fileName?.replace(/^songs\//, "").replace(/\.(mid|midi)$/i, "").toLowerCase();
    const matchedSong = slug ? SONGBOOK.find((s) => s.id === slug) : undefined;
    const basePiece = matchedSong ? buildSong(matchedSong.song) : { ...get().piece, bpm: get().baseBpm };
    const castSpec = get().voices.map((v) => ({ id: v.id, register: v.register, pad: padOf(v.id) }));
    const { piece: raw, summary } = openMidiPiece(basePiece, parsed, castSpec, fileName);
    const { piece, baseBpm } = applyTempo(raw, get().tempoScale);
    set({ ...(matchedSong ? { lesson: matchedSong.id } : {}), piece, baseBpm, status: summary });
    loadPiece(piece);
  } catch (error) {
    set({ status: error instanceof Error ? error.message : String(error) });
  }
}

function setSettingsImpl(
  changes: Partial<Pick<MoppetState, "key" | "mode" | "bpm" | "repeats" | "roundLyrics" | "seed" | "progression" | "groove" | "palette" | "soul">>,
  set: StoreSet,
  get: StoreGet,
): void {
  set(changes);
  if ("key" in changes && !(changes.key! in KEYS)) return;
  if ("mode" in changes && !(changes.mode! in SCALES)) return;
  const { piece, baseBpm } = applyTempo(scoreFor(get()), get().tempoScale);
  set({ piece, baseBpm, status: "Settings changed: the score below is the new version." });
  loadPiece(piece);
}

function editVoiceImpl(fn: (v: MoppetVoice) => void, index: number | undefined, set: StoreSet, get: StoreGet): void {
  const voices = structuredClone(get().voices);
  fn(voices[index ?? get().selected]);
  set({ voices });
  persistVoices(voices);
}

function resetVoiceImpl(set: StoreSet, get: StoreGet): void {
  const voices = structuredClone(get().voices);
  voices[get().selected] = structuredClone(defaults[get().selected]) as MoppetVoice;
  set({ voices });
  persistVoices(voices);
  inspect(voices[get().selected].id);
  loadPiece(get().piece);
}

export function createLessonActions(set: StoreSet, get: StoreGet): Pick<
  MoppetState,
  "select" | "setLesson" | "setSettings" | "invent" | "rehearse" | "singSolo" | "edit" | "reset" | "savePreset" | "loadPreset" | "singMidi"
> {
  return {
    select: (i) => { set({ selected: i }); inspect(get().voices[i].id); },
    setLesson: (lesson) => setLessonImpl(lesson, set, get),
    setSettings: (changes) => setSettingsImpl(changes, set, get),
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
      const { piece, baseBpm } = applyTempo(makeSolo(s.voices[s.selected]), s.tempoScale);
      set({ piece, baseBpm, status: "" });
      loadPiece(piece);
    },
    edit: (fn, index) => editVoiceImpl(fn, index, set, get),
    reset: () => resetVoiceImpl(set, get),
    savePreset: () => {
      const v = get().voices[get().selected];
      ports.exporter?.downloadFile(`moppet-${v.id}.json`, JSON.stringify(v, null, 2), "application/json");
    },
    loadPreset: (file) => loadPresetImpl(file, set, get),
    singMidi: (bytes, fileName) => singMidiImpl(bytes, fileName, set, get),
  };
}
