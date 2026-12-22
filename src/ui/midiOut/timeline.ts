import { authoredBandParts, BEAT_GM, HUM_DOWN, HUM_FROM } from "../../choir/band.ts";
import type { MidiOutputRoute } from "../../choir/controller.ts";
import type { Piece } from "../../choir/music.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";

export interface ScheduledMidiEvent {
  readonly sec: number;
  readonly order: number;
  readonly bytes: readonly number[];
}

const SINGER_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 15] as const;

function pushNote(events: ScheduledMidiEvent[], ch: number, midi: number, vel: number, beat: number, beats: number, bs: number, isDrum = false): void {
  const startSec = LEAD_IN + beat * bs;
  const endSec = LEAD_IN + (beat + Math.max(0.05, beats)) * bs;
  const m = Math.max(0, Math.min(127, Math.round(midi))) & 0x7f;
  const v = Math.max(1, Math.min(127, Math.round(vel)));
  events.push({ sec: startSec, order: 2, bytes: [(isDrum ? 0x99 : 0x90 | ch), m, v] });
  events.push({ sec: endSec, order: 0, bytes: [(isDrum ? 0x89 : 0x80 | ch), m, 0] });
}

function appendVocalEvents(piece: Piece, bs: number, programs: number[][], events: ScheduledMidiEvent[]): void {
  piece.tracks.forEach((t, idx) => {
    if (!t.events.length) return;
    const ch = (t.channel ?? SINGER_CHANNELS[idx % SINGER_CHANNELS.length]!) & 0x0f;
    programs.push([0xc0 | ch, (t.program ?? 52) & 0x7f]);
    for (const e of t.events) pushNote(events, ch, e.midi, e.vel ?? 85, e.beat, e.beats, bs);
    for (const b of t.midiExpression?.bends ?? []) {
      const raw = Math.max(0, Math.min(16383, Math.round((b.value + 1) * 8192)));
      events.push({ sec: LEAD_IN + b.beat * bs, order: 1, bytes: [0xe0 | ch, raw & 0x7f, (raw >> 7) & 0x7f] });
    }
    for (const pr of t.midiExpression?.pressures ?? []) {
      const val = Math.max(0, Math.min(127, Math.round(pr.value * 127)));
      events.push({ sec: LEAD_IN + pr.beat * bs, order: 1, bytes: pr.note !== undefined ? [0xa0 | ch, pr.note & 0x7f, val] : [0xd0 | ch, val] });
    }
    for (const sl of t.midiExpression?.slides ?? []) {
      events.push({ sec: LEAD_IN + sl.beat * bs, order: 1, bytes: [0xb0 | ch, 74, Math.max(0, Math.min(127, Math.round(sl.value * 127)))] });
    }
  });
}

function appendBandEvents(piece: Piece, bs: number, programs: number[][], events: ScheduledMidiEvent[]): void {
  const bandParts = authoredBandParts(piece);
  const hasDrums = bandParts.some((p) => (p.id === "drums" || (p.channel & 0x0f) === 9) && p.notes.length > 0);
  const hasBass = bandParts.some((p) => p.id === "bass" && p.notes.length > 0);
  for (const part of bandParts) {
    const ch = part.channel & 0x0f;
    if (part.id !== "drums" && ch !== 9) programs.push([0xc0 | ch, part.program & 0x7f]);
    for (const n of part.notes) pushNote(events, ch, n.midi, n.vel ?? 82, n.beat, n.beats, bs);
  }
  if (!hasBass && piece.pluck?.length) {
    programs.push([0xc0 | 10, 33]);
    piece.pluck.forEach((midiVal, beatIdx) => {
      if (midiVal != null) pushNote(events, 10, Math.max(28, Math.min(84, Math.round(midiVal))), 84, beatIdx, 0.85, bs);
    });
  }
  if (!hasDrums && piece.beat?.notes?.length) {
    for (const hit of piece.beat.notes) {
      const midi = hit.id === "m" ? (hit.midi >= HUM_FROM ? hit.midi : hit.midi + HUM_DOWN) : (BEAT_GM[hit.id] ?? hit.midi);
      pushNote(events, 9, midi, hit.vel ?? 88, hit.beat, hit.beats, bs, true);
    }
  }
}

export function buildMidiTimeline(piece: Piece, route: MidiOutputRoute): { programs: readonly (readonly number[])[]; events: ScheduledMidiEvent[] } {
  const bs = beatSeconds(piece);
  const programs: number[][] = [];
  const events: ScheduledMidiEvent[] = [];
  if (route === "all" || route === "vocals") appendVocalEvents(piece, bs, programs, events);
  if (route === "all" || route === "band") appendBandEvents(piece, bs, programs, events);
  events.sort((a, b) => a.sec - b.sec || a.order - b.order);
  return { programs, events };
}
