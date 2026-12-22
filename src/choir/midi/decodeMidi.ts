import { BasicMIDI, MIDIMessageTypes, type MIDIMessage, type MIDITrack } from "spessasynth_core";
import type { MidiExpression } from "../musicTypes.ts";
import { ADDED_LYRICS_MARKER, type MidiFileData, type MidiTrackIn } from "./types.ts";

const decoder = new TextDecoder();

interface ParseContext {
  division: number;
  bpm: number | null;
  signatures: Map<number, string>;
}

interface TrackAccumulator {
  name: string;
  channel?: number;
  program?: number;
  addedLyrics: boolean;
  open: Map<number, number[]>;
  notes: MidiTrackIn["notes"];
  lyrics: Map<number, string>;
  bends: NonNullable<MidiExpression["bends"]>;
  pressures: NonNullable<MidiExpression["pressures"]>;
  slides: NonNullable<MidiExpression["slides"]>;
}

function applyTrackEvent(ev: MIDIMessage, acc: TrackAccumulator, ctx: ParseContext): void {
  const s = ev.statusByte;
  const d = ev.data;
  if (s === MIDIMessageTypes.timeSignature && d.length === 4 && d[0]! > 0 && d[1]! <= 5) {
    ctx.signatures.set(ev.ticks / ctx.division, `${d[0]}/${2 ** d[1]!}`);
  } else if (s === MIDIMessageTypes.text && decoder.decode(d) === ADDED_LYRICS_MARKER) {
    acc.addedLyrics = true;
  } else if (s === MIDIMessageTypes.lyric) {
    acc.lyrics.set(ev.ticks, decoder.decode(d));
  } else if (s === MIDIMessageTypes.trackName && !acc.name) {
    acc.name = decoder.decode(d);
  } else if (s === MIDIMessageTypes.setTempo && d.length === 3) {
    const micros = (d[0]! << 16) | (d[1]! << 8) | d[2]!;
    if (!micros) throw new Error("Invalid MIDI tempo");
    const next = 60000000 / micros;
    if (ev.ticks && next !== (ctx.bpm ?? 120)) {
      throw new Error("This rehearsal supports one conductor tempo per song. Export a constant-tempo MIDI file.");
    }
    ctx.bpm = next;
  } else if ((s & 0xf0) === MIDIMessageTypes.programChange && acc.program === undefined) {
    acc.program = d[0];
  } else if ((s & 0xf0) === MIDIMessageTypes.noteOn && (d[1] ?? 0) > 0) {
    acc.channel ??= s & 15;
    const key = ((s & 15) << 8) | d[0]!;
    acc.open.set(key, [...(acc.open.get(key) ?? []), ev.ticks * 128 + d[1]!]);
  } else if ((s & 0xf0) === MIDIMessageTypes.noteOff || (s & 0xf0) === MIDIMessageTypes.noteOn) {
    const on = acc.open.get(((s & 15) << 8) | d[0]!)?.shift();
    if (on !== undefined) {
      const start = Math.floor(on / 128);
      acc.notes.push({ beat: start / ctx.division, beats: (ev.ticks - start) / ctx.division, midi: d[0]!, vel: on % 128 });
    }
  } else if ((s & 0xf0) === MIDIMessageTypes.pitchWheel) {
    acc.bends.push({ beat: ev.ticks / ctx.division, value: Math.max(-1, Math.min(1, (((d[1] ?? 0) << 7) + (d[0] ?? 0) - 8192) / 8192)) });
  } else if ((s & 0xf0) === MIDIMessageTypes.channelPressure) {
    acc.pressures.push({ beat: ev.ticks / ctx.division, value: (d[0] ?? 0) / 127 });
  } else if ((s & 0xf0) === MIDIMessageTypes.polyPressure) {
    acc.pressures.push({ beat: ev.ticks / ctx.division, note: d[0], value: (d[1] ?? 0) / 127 });
  } else if ((s & 0xf0) === MIDIMessageTypes.controllerChange && d[0] === 74) {
    acc.slides.push({ beat: ev.ticks / ctx.division, value: (d[1] ?? 0) / 127 });
  }
}

function parseTrackEvents(track: MIDITrack, ctx: ParseContext): MidiTrackIn {
  const acc: TrackAccumulator = {
    name: track.name || "",
    addedLyrics: false,
    open: new Map(),
    notes: [],
    lyrics: new Map(),
    bends: [],
    pressures: [],
    slides: [],
  };
  for (const ev of track.events) applyTrackEvent(ev, acc, ctx);
  for (const note of acc.notes) {
    const lyric = acc.lyrics.get(Math.round(note.beat * ctx.division));
    if (lyric) note.lyric = lyric;
  }
  acc.notes.sort((a, b) => a.beat - b.beat || b.midi - a.midi);
  const expression = acc.bends.length || acc.pressures.length || acc.slides.length
    ? { ...(acc.bends.length ? { bends: acc.bends } : {}), ...(acc.pressures.length ? { pressures: acc.pressures } : {}), ...(acc.slides.length ? { slides: acc.slides } : {}) }
    : undefined;
  return { name: acc.name, channel: acc.channel, program: acc.program, hasAddedMarker: acc.addedLyrics || undefined, expression, notes: acc.notes };
}

/** Read a standard MIDI file (SMF format 0/1, RMIDI, XMF) via `spessasynth_core` `BasicMIDI`. */
export function parseMidi(bytes: Uint8Array): MidiFileData {
  if (bytes.byteLength >= 14 && String.fromCharCode(...bytes.subarray(0, 4)) === "MThd") {
    const rawDiv = (bytes[12]! << 8) | bytes[13]!;
    if (!rawDiv) throw new Error("MIDI file has no ticks per beat");
    if (rawDiv & 0x8000) throw new Error("MIDI timed in SMPTE frames isn't supported; export it in beats");
  }
  const midi = BasicMIDI.fromArrayBuffer(bytes.slice().buffer);
  const division = midi.timeDivision;
  if (!division) throw new Error("MIDI file has no ticks per beat");
  const ctx: ParseContext = { division, bpm: null, signatures: new Map() };
  const tracks = midi.tracks.map((tr) => parseTrackEvents(tr, ctx));
  return {
    bpm: ctx.bpm,
    tracks,
    meters: [...ctx.signatures].sort((a, b) => a[0] - b[0]).map(([beat, signature]) => ({ beat, signature })),
  };
}
