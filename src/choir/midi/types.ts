import type { MeterChange } from "../meter.ts";
import type { MidiExpression, Track } from "../musicTypes.ts";

export const PPQ = 480;
export const DEFAULT_BASS_NOTE = 40;
export const BAND_TRACK_RE = /^band (bass|guitar|keys|arp|drums|xylophone)$/i;
export const ADDED_LYRICS_MARKER = "CHIMERA additional vocal notes";

const LEGACY_TRACK_ID: Readonly<Record<string, string>> = {
  vee: "neon",
  scribe: "cue",
  pip: "watt",
  tracking: "tracker",
};

export function normTrackId(raw: string, lower = false): string {
  const clean = lower ? raw.trim().toLowerCase() : raw.trim();
  return LEGACY_TRACK_ID[clean] ?? clean;
}

/** One track of a standard MIDI file: its name, notes, and optional MIDI expression, in beats. */
export interface MidiTrackIn {
  name: string;
  channel?: number;
  program?: number;
  hasAddedMarker?: boolean;
  expression?: MidiExpression;
  notes: { beat: number; beats: number; midi: number; vel?: number; lyric?: string }[];
}

export interface MidiFileData {
  bpm: number | null;
  tracks: MidiTrackIn[];
  meters?: MeterChange[];
}

/** Give staff-entered syllables lyric phrases too, so captions and stage cues follow the new notes. */
export function withAddedLyrics(track: Track): Track {
  const words = [...(track.phrases ?? [])];
  const events = track.events.map((e) => {
    if (!e.added) return e;
    let line = words.indexOf(e.text);
    if (line < 0) line = words.push(e.text) - 1;
    return { ...e, line };
  });
  return { ...track, events, phrases: words };
}
