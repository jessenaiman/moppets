import { withSongMidi } from "../midi.ts";
import { invent, makeRound, type Piece } from "../music.ts";
import { roundProblems } from "../roundCheck.ts";
import { makeSkit, SKITS } from "../skits.ts";
import { buildSong, SONGBOOK } from "../songbook.ts";
import { songProblems } from "../songCheck.ts";
import { parseSongFile, type SongFile } from "../songFile.ts";
import { fileOf, SONG_FILES, SONG_SOURCES } from "../songs.ts";
import { CAST as defaults, type MoppetVoice } from "../voices.ts";
import { ports, ROUND_BPM, type Lesson, type MoppetState, type TempoScale } from "./types.ts";

const BUILTIN_LESSONS = new Set(["school", "round"]);

export function parseSavedVoices(saved: unknown): MoppetVoice[] {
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
  return structuredClone(defaults) as MoppetVoice[];
}

export function applyTempo(rawPiece: Piece, scale: TempoScale): { piece: Piece; baseBpm: number } {
  const baseBpm = rawPiece.bpm;
  if (rawPiece.kind === "skit" || scale === 1) return { piece: rawPiece, baseBpm };
  return { piece: { ...rawPiece, bpm: Math.max(30, Math.round(baseBpm * scale)) }, baseBpm };
}

export function filterSavedEdits(saved: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(saved).filter(([f, t]) => SONG_SOURCES.has(f) && SONG_SOURCES.get(f) !== t));
}

export function lessonFile(lesson: string): string | null {
  if (lesson === "round") return "round.song";
  if (SONGBOOK.some((x) => x.id === lesson)) return fileOf(lesson, "song");
  if (SKITS.some((x) => x.id === lesson)) return fileOf(lesson, "skit");
  return null;
}

export function editedFile(lesson: string, editsOverride?: Record<string, string>): SongFile | null {
  const file = lessonFile(lesson);
  const edits = editsOverride ?? ports.getState().songEdits;
  const text = file ? edits[file] : undefined;
  if (!file || text === undefined) return null;
  try {
    return parseSongFile(text, `songs/${file}`);
  } catch {
    return null;
  }
}

export function currentFile(lesson: string): { file: string; parsed: SongFile; text: string; edited: boolean } | null {
  const file = lessonFile(lesson);
  if (!file) return null;
  const edits = ports.getState().songEdits;
  const text = edits[file] ?? SONG_SOURCES.get(file)!;
  return { file, parsed: parseSongFile(text, `songs/${file}`), text, edited: file in edits };
}

export function fileProblems(file: SongFile): string[] {
  if (file.kind === "song") return songProblems(file.song);
  if (file.kind === "round") return file.sets.flatMap((set) => roundProblems(set));
  return [];
}

export function scoreFor(
  s: Pick<MoppetState, "lesson" | "key" | "mode" | "bpm" | "repeats" | "roundLyrics" | "freshRound" | "freshSkit" | "seed" | "progression" | "groove" | "palette" | "soul" | "studio404">,
  init?: { edits?: Record<string, string>; voices?: MoppetVoice[] },
): Piece {
  const edited = editedFile(s.lesson, init?.edits);
  if (edited?.kind === "skit") return makeSkit(edited.skit, init?.voices ?? ports.getState().voices);
  if (edited?.kind === "song" && !songProblems(edited.song).length) {
    const id = s.lesson;
    const source = SONG_FILES.find((f) => f.id === id && f.kind === "song");
    return withSongMidi(id, buildSong(edited.song), source?.kind === "song" ? buildSong(source.song) : undefined);
  }
  const skit = s.lesson === "newskit" ? s.freshSkit : SKITS.find((x) => x.id === s.lesson);
  if (skit) return makeSkit(skit, init?.voices ?? ports.getState().voices);
  const original = SONGBOOK.find((x) => x.id === s.lesson);
  if (original) return original.make();
  if (s.lesson === "round") {
    const round = makeRound({
      sets: edited?.kind === "round" && !fileProblems(edited).length ? edited.sets : undefined,
      key: s.key,
      bpm: s.bpm,
      repeats: s.repeats,
      lyrics: s.roundLyrics === "fresh" ? (s.freshRound ?? "jam") : s.roundLyrics,
    });
    return s.key === "D" && s.bpm === ROUND_BPM && s.repeats === 2 && s.roundLyrics === "jam" && !edited
      ? withSongMidi("round", round)
      : round;
  }
  return invent({ seed: s.seed, key: s.key, mode: s.mode, progression: s.progression, groove: s.groove, palette: s.palette, soul: s.soul });
}

export function resolveValidLesson(act?: string | null): Lesson {
  if (act && (BUILTIN_LESSONS.has(act) || SONGBOOK.some((x) => x.id === act) || SKITS.some((x) => x.id === act))) {
    return act as Lesson;
  }
  return "tabby-solo";
}

export function selectLeadIndex(piece: Piece, voices: readonly MoppetVoice[]): number {
  const firstActiveIdx = voices.findIndex(
    (v) => piece.tracks.some((t) => t.id === v.id && t.events.length) && (!piece.stage || piece.stage.includes(v.id)),
  );
  const openingSinger = piece.tracks
    .map((track) => ({ id: track.id, beat: track.events.find((note) => note.line !== undefined)?.beat ?? Infinity }))
    .sort((a, b) => a.beat - b.beat)[0];
  const leadIndex = firstActiveIdx >= 0 ? firstActiveIdx : voices.findIndex((v) => v.id === (openingSinger ?? piece.tracks[0])?.id);
  return Math.max(0, leadIndex);
}
