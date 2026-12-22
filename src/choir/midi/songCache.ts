import type { Piece } from "../musicTypes.ts";
import { parseMidi } from "./codec.ts";
import { scoreFromMidi } from "./scoreFromMidi.ts";
import type { MidiFileData } from "./types.ts";

function bundledScores(): Record<string, string> {
  if (typeof Bun !== "undefined") return {};
  const files = import.meta.glob<string>("../../../songs/*.mid", { eager: true, import: "default", query: "?url&inline" });
  return Object.fromEntries(Object.entries(files).map(([path, data]) => [path.split("/").pop()!.slice(0, -4), data]));
}

const bundledSongSources = bundledScores();
const parsedSongCache = new Map<string, MidiFileData>();

/** The dev server saved this file. Use the same score when the song is reopened in this tab. */
export function rememberSavedMidi(id: string, bytes: Uint8Array): void {
  parsedSongCache.set(id, parseMidi(bytes));
}

function readSongScore(id: string): MidiFileData | undefined {
  let score = parsedSongCache.get(id);
  if (!score) {
    let bytes: Uint8Array;
    if (bundledSongSources[id]) {
      const uri = bundledSongSources[id]!;
      bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (char) => char.charCodeAt(0));
    } else if (typeof Bun !== "undefined" && /^[a-z0-9-]+$/.test(id)) {
      const fs: typeof import("node:fs") = import.meta.require("node:fs");
      const file = import.meta.dir + "/../../../songs/" + id + ".mid";
      if (!fs.existsSync(file)) return;
      bytes = fs.readFileSync(file);
    } else {
      return;
    }
    score = parseMidi(bytes);
    parsedSongCache.set(id, score);
  }
  return score;
}

function mergeDraftEdits(piece: Piece, sheet: Piece, originalSheet: Piece): void {
  if (sheet.bpm !== originalSheet.bpm) piece.bpm = sheet.bpm;
  piece.tracks = piece.tracks.map((track, i) => {
    const draft = sheet.tracks[i]!;
    const original = originalSheet.tracks.find((t) => t.id === track.id);
    if (!original || original.events.length !== draft.events.length) return draft;
    if (track.events.filter((n) => !n.added).length !== original.events.length) return track;
    let sheetIndex = 0;
    return {
      ...track,
      events: track.events.map((n) => {
        if (n.added) return n;
        const j = sheetIndex++;
        const a = original.events[j]!;
        const b = draft.events[j]!;
        return {
          ...n,
          midi: a.midi === b.midi ? n.midi : b.midi,
          beat: a.beat === b.beat ? n.beat : b.beat,
          beats: a.beats === b.beats ? n.beats : b.beats,
        };
      }),
    };
  });
}

export function withSongMidi(id: string, sheet: Piece, originalSheet?: Piece): Piece {
  const midiFile = `songs/${id}.mid`;
  try {
    const score = readSongScore(id);
    if (!score) return sheet;
    const { piece, kept } = scoreFromMidi(sheet, score);
    if (originalSheet) mergeDraftEdits(piece, sheet, originalSheet);
    const midiNotice = kept.length
      ? `Using lyric-sheet notes for ${kept.join(", ")}. Match the MIDI note count to the words.`
      : undefined;
    return { ...piece, midiFile, midiNotice };
  } catch (error) {
    return {
      ...sheet,
      midiFile,
      midiNotice: `Using the lyric sheet. ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
