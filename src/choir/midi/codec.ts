import { BasicMIDI, MIDIMessage, MIDIMessageTypes, MIDITrack } from "spessasynth_core";
import { chimeraReady, parseBeat } from "../chimera.ts";
import type { BeatNote, MidiExpression, Piece } from "../musicTypes.ts";
import { authoredBandParts, BEAT_GM, HUM_DOWN, HUM_FROM } from "../band.ts";
import { ADDED_LYRICS_MARKER, DEFAULT_BASS_NOTE, PPQ, type MidiFileData, type MidiTrackIn } from "./types.ts";

const SINGER_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 15];
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type StatusByte = MIDIMessage["statusByte"];
interface OutPart {
  name: string;
  channel: number;
  program?: number;
  hasAdded?: boolean;
  expression?: MidiExpression;
  notes: { beat: number; beats: number; midi: number; vel: number; lyric?: string }[];
}

const msg = (ticks: number, status: number, data: Uint8Array | number[]) =>
  new MIDIMessage(ticks, status as StatusByte, data instanceof Uint8Array ? (data as Uint8Array<ArrayBuffer>) : new Uint8Array(data));

function resolveBeatNotes(piece: Piece): BeatNote[] {
  if (piece.beat?.notes?.length) return piece.beat.notes;
  if (!piece.beat?.text) return [];
  if (chimeraReady()) {
    const steps = parseBeat(piece.beat.text);
    const notes: BeatNote[] = [];
    const stepLen = 0.25;
    for (let i = 0; steps.length && i * stepLen < piece.beats; i++) {
      const step = steps[i % steps.length];
      if (!step) continue;
      const swingShift = i % 2 ? Math.max(0, Math.min(0.6, piece.beat.swing)) * 0.5 : 0;
      const beat = (i + swingShift) * stepLen;
      if (beat >= piece.beats) break;
      let len = 1;
      while (len < steps.length && !steps[(i + len) % steps.length]) len++;
      const hum = step.note !== undefined ? (step.note >= HUM_FROM ? step.note : step.note + HUM_DOWN) : DEFAULT_BASS_NOTE + HUM_DOWN;
      const midi = step.id === "m" ? hum : (BEAT_GM[step.id] ?? 39);
      notes.push({ beat, beats: Math.min(len * stepLen, piece.beats - beat), id: step.id, midi, vel: Math.max(1, Math.min(127, Math.round((step.accent ?? 1) * 100))) });
    }
    return notes;
  }
  const tokens = piece.beat.text.replace(/\([^)]*\)/g, "").replace(/\|/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const out: BeatNote[] = [];
  const swing = piece.beat.swing ?? 0;
  for (let s = 0; s < Math.ceil(piece.beats * 4); s++) {
    const tok = tokens[s % tokens.length]!;
    const gm = BEAT_GM[tok];
    if (!gm) continue;
    out.push({ id: tok, beat: s * 0.25 + (s % 2 === 1 ? swing * 0.125 : 0), beats: 0.2, midi: gm, vel: 92 });
  }
  return out;
}

function buildConductorTrack(piece: Piece): MIDITrack {
  const tempo = Math.round(60000000 / piece.bpm);
  const track = new MIDITrack();
  const events: MIDIMessage[] = [msg(0, MIDIMessageTypes.setTempo, [(tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255])];
  let endTick = 0;
  for (const change of [{ beat: 0, signature: piece.meter ?? "4/4" }, ...(piece.meterChanges ?? [])]) {
    const [count, unit] = change.signature.split("/").map(Number);
    const tick = Math.round(change.beat * PPQ);
    const clocks = unit === 8 && count >= 6 && count % 3 === 0 ? 36 : 24;
    events.push(msg(tick, MIDIMessageTypes.timeSignature, [count, Math.log2(unit), clocks, 8]));
    endTick = Math.max(endTick, tick);
  }
  events.push(msg(endTick, MIDIMessageTypes.endOfTrack, []));
  track.pushEvents(...events);
  return track;
}

function buildParts(piece: Piece): OutPart[] {
  const beatNotes = resolveBeatNotes(piece);
  return [
    ...piece.tracks.map((t, i) => ({
      name: t.id,
      channel: t.channel ?? SINGER_CHANNELS[i % SINGER_CHANNELS.length]!,
      program: t.program ?? 52,
      hasAdded: t.events.some((e) => e.added),
      expression: t.midiExpression,
      notes: t.events.map((e) => ({ ...e, vel: e.vel ?? 85, lyric: e.text || undefined })),
    })),
    ...[...new Set(beatNotes.map((n) => n.id))].map((id) => ({
      name: "beatbox " + id,
      channel: 9,
      notes: beatNotes
        .filter((n) => n.id === id)
        .map((n) => ({ ...n, midi: id === "m" ? (n.midi >= HUM_FROM ? n.midi : n.midi + HUM_DOWN) : (BEAT_GM[id] ?? n.midi), vel: n.vel ?? 100 })),
    })),
    ...authoredBandParts(piece).map((b) => ({ name: `band ${b.id}`, channel: b.channel, program: b.id === "drums" ? undefined : b.program, notes: b.notes })),
  ];
}

function buildPartTrack(part: OutPart): MIDITrack {
  const ch = part.channel & 15;
  const queued: { tick: number; order: number; message: MIDIMessage }[] = [];
  for (const n of part.notes) {
    if (n.lyric) queued.push({ tick: Math.round(n.beat * PPQ), order: 1, message: msg(Math.round(n.beat * PPQ), MIDIMessageTypes.lyric, encoder.encode(n.lyric)) });
    const onTick = Math.round(n.beat * PPQ);
    const offTick = Math.round((n.beat + n.beats) * PPQ);
    queued.push(
      { tick: onTick, order: 2, message: msg(onTick, MIDIMessageTypes.noteOn + ch, [n.midi, Math.max(1, Math.min(127, Math.round(n.vel)))]) },
      { tick: offTick, order: 0, message: msg(offTick, MIDIMessageTypes.noteOff + ch, [n.midi, 0]) },
    );
  }
  for (const b of part.expression?.bends ?? []) {
    const raw = Math.max(0, Math.min(16383, Math.round((b.value + 1) * 8192)));
    const tick = Math.round(b.beat * PPQ);
    queued.push({ tick, order: 3, message: msg(tick, MIDIMessageTypes.pitchWheel + ch, [raw & 0x7f, (raw >> 7) & 0x7f]) });
  }
  for (const pr of part.expression?.pressures ?? []) {
    const val = Math.max(0, Math.min(127, Math.round(pr.value * 127)));
    const tick = Math.round(pr.beat * PPQ);
    const message = pr.note !== undefined ? msg(tick, MIDIMessageTypes.polyPressure + ch, [pr.note & 0x7f, val]) : msg(tick, MIDIMessageTypes.channelPressure + ch, [val]);
    queued.push({ tick, order: 3, message });
  }
  for (const sl of part.expression?.slides ?? []) {
    const tick = Math.round(sl.beat * PPQ);
    queued.push({ tick, order: 3, message: msg(tick, MIDIMessageTypes.controllerChange + ch, [74, Math.max(0, Math.min(127, Math.round(sl.value * 127)))]) });
  }
  // note-offs (0) before lyrics (1) and note-ons (2) at identical ticks so repeated pitches re-strike
  queued.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track = new MIDITrack();
  track.name = part.name;
  const header: MIDIMessage[] = [msg(0, MIDIMessageTypes.trackName, encoder.encode(part.name))];
  if (part.program !== undefined) header.push(msg(0, MIDIMessageTypes.programChange + ch, [part.program]));
  if (part.hasAdded) header.push(msg(0, MIDIMessageTypes.text, encoder.encode(ADDED_LYRICS_MARKER)));
  const lastTick = queued.length ? queued[queued.length - 1]!.tick : 0;
  track.pushEvents(...header, ...queued.map((q) => q.message), msg(lastTick, MIDIMessageTypes.endOfTrack, []));
  return track;
}

/** Format 1 SMF written via `spessasynth_core` `BasicMIDI`: tempo track plus one track per part. */
export function midiBytes(piece: Piece): Uint8Array {
  const midi = new BasicMIDI();
  midi.format = 1;
  midi.timeDivision = PPQ;
  midi.tracks.push(buildConductorTrack(piece), ...buildParts(piece).map(buildPartTrack));
  midi.flush(false);
  return new Uint8Array(midi.writeMIDI());
}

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
