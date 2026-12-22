import type { BandId } from "../band.ts";
import type { KeyName, Piece, RoundLyrics, RoundLyricsId, ScaleMode } from "../music.ts";
import type { Skit, SkitId } from "../skits.ts";
import type { SongId } from "../songbook.ts";
import type { SongFile } from "../songFile.ts";
import type { SongExportPort, SongStoragePort, TextBlobSource } from "../songPorts.ts";
import { registerDraftInMemory } from "../songs.ts";
import type { MoppetVoice } from "../voices.ts";

export type Lesson = "school" | "round" | SongId | SkitId | "newskit";
export type TempoScale = 0.5 | 0.75 | 1;

export const SCHOOL_BPM = 112;
export const ROUND_BPM = 108;

export interface MoppetState {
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
  roundLyrics: RoundLyricsId | "fresh";
  freshRound: RoundLyrics | null;
  songEdits: Record<string, string>;
  editSongFile: (change: (f: SongFile) => void) => void;
  revertSongFile: () => void;
  saveSongFile: () => Promise<void>;
  band: boolean;
  setBand: (on: boolean) => void;
  studio404: boolean;
  setStudio404: (on: boolean) => void;
  freshSkit: Skit | null;
  seed: number;
  progression: string;
  groove: string;
  palette: string;
  soul: boolean;
  status: string;
  select: (i: number) => void;
  setLesson: (l: Lesson) => void;
  setSettings: (
    s: Partial<Pick<MoppetState, "key" | "mode" | "bpm" | "repeats" | "roundLyrics" | "seed" | "progression" | "groove" | "palette" | "soul">>,
  ) => void;
  invent: () => void;
  rehearse: () => void;
  singSolo: () => void;
  edit: (fn: (v: MoppetVoice) => void, index?: number) => void;
  reset: () => void;
  savePreset: () => void;
  loadPreset: (file: TextBlobSource | string) => Promise<void>;
  singMidi: (bytes: Uint8Array, fileName?: string) => void;
  addScoreNote: (trackId: string, beat: number, midi: number, length: number, lyric: string) => { index: number; undo: () => void } | { error: string };
  recordNote: (input: {
    trackId: string;
    beat: number;
    midi: number;
    beats?: number;
    vel?: number;
    lyric?: string;
    quantize?: number;
  }) => { ok: boolean; trackId: string; beat: number; midi: number; beats: number; error?: string };
  editNotePitch: (trackId: string, eventIndex: number, midi: number) => void;
  shiftTrackNote: (trackId: string, eventIndex: number, steps: number) => number | null;
  editNoteDuration: (trackId: string, eventIndex: number, beats: number) => void;
  editBandNotePitch: (partId: BandId, noteIndex: number, midi: number) => void;
  shiftBandNote: (partId: BandId, noteIndex: number, steps: number) => number | null;
  editBandNoteDuration: (partId: BandId, noteIndex: number, beats: number) => void;
  editNoteLyric: (trackId: string, eventIndex: number, word: string) => { ok: boolean; problem: string };
  editPhraseWords: (trackId: string, lineIndex: number, words: string) => { ok: boolean; problem: string };
}

export type StoreSet = (partial: Partial<MoppetState>) => void;
export type StoreGet = () => MoppetState;

export const ports = {
  storage: null as SongStoragePort | null,
  exporter: null as SongExportPort | null,
  getState: (() => {
    throw new Error("moppetStore not initialized");
  }) as StoreGet,
  setState: (() => {
    throw new Error("moppetStore not initialized");
  }) as StoreSet,
};

export function configureMoppetStore(deps: { storage: SongStoragePort; exporter: SongExportPort }): void {
  ports.storage = deps.storage;
  ports.exporter = deps.exporter;
}

export function persistNewDraft(file: string, text: string): void {
  ports.storage?.saveDraft(file, text);
  registerDraftInMemory(file, text);
}

export function persistEdits(edits: Record<string, string>): void {
  ports.storage?.saveEdits(edits);
}

export function persistVoices(voices: MoppetVoice[]): void {
  ports.storage?.saveVoices(voices);
}
