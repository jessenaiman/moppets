/**
 * Real Standard Web MIDI Output playback streamer + Standard `.mid` export/import (`moppet-choir-e9b.48`).
 * Streams authentic Standard MIDI messages (GM Program Change, Note On/Off, Velocity, Pitch Bend,
 * Channel/Poly Pressure, CC 74 Slide, All-Notes-Off) directly to any selected hardware or virtual
 * `MIDIOutput` port synced to `livePlaybackClock()` — zero invented WebAudio synths.
 */
import { authoredBandParts, BEAT_GM, HUM_DOWN, HUM_FROM } from "../choir/band.ts";
import { controllerStore, type MidiOutputRoute } from "../choir/controller.ts";
import { ensembleStore, livePlaybackClock } from "../choir/ensemble.ts";
import { midiBytes } from "../choir/midi.ts";
import type { Piece } from "../choir/music.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { allMidiNotesOff, sendMidiOutput } from "./midi.ts";

interface ScheduledMidiEvent {
  readonly sec: number;
  readonly order: number;
  readonly bytes: readonly number[];
}

const SINGER_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 15] as const;
const LOOKAHEAD_SEC = 0.09;

function buildMidiTimeline(piece: Piece, route: MidiOutputRoute): {
  programs: readonly (readonly number[])[];
  events: ScheduledMidiEvent[];
} {
  const bs = beatSeconds(piece);
  const programs: number[][] = [];
  const events: ScheduledMidiEvent[] = [];

  const includeVocals = route === "all" || route === "vocals";
  const includeBand = route === "all" || route === "band";

  if (includeVocals) {
    piece.tracks.forEach((t, idx) => {
      if (!t.events.length) return;
      const ch = (t.channel ?? SINGER_CHANNELS[idx % SINGER_CHANNELS.length]!) & 0x0f;
      const program = (t.program ?? 52) & 0x7f;
      programs.push([0xc0 | ch, program]);
      for (const e of t.events) {
        const startSec = LEAD_IN + e.beat * bs;
        const endSec = LEAD_IN + (e.beat + Math.max(0.05, e.beats)) * bs;
        const midi = Math.max(0, Math.min(127, Math.round(e.midi)));
        const vel = Math.max(1, Math.min(127, Math.round(e.vel ?? 85)));
        events.push({ sec: startSec, order: 2, bytes: [0x90 | ch, midi, vel] });
        events.push({ sec: endSec, order: 0, bytes: [0x80 | ch, midi, 0] });
      }
      for (const b of t.midiExpression?.bends ?? []) {
        const raw = Math.max(0, Math.min(16383, Math.round((b.value + 1) * 8192)));
        events.push({ sec: LEAD_IN + b.beat * bs, order: 1, bytes: [0xe0 | ch, raw & 0x7f, (raw >> 7) & 0x7f] });
      }
      for (const pr of t.midiExpression?.pressures ?? []) {
        const val = Math.max(0, Math.min(127, Math.round(pr.value * 127)));
        if (pr.note !== undefined) {
          events.push({ sec: LEAD_IN + pr.beat * bs, order: 1, bytes: [0xa0 | ch, pr.note & 0x7f, val] });
        } else {
          events.push({ sec: LEAD_IN + pr.beat * bs, order: 1, bytes: [0xd0 | ch, val] });
        }
      }
      for (const sl of t.midiExpression?.slides ?? []) {
        const val = Math.max(0, Math.min(127, Math.round(sl.value * 127)));
        events.push({ sec: LEAD_IN + sl.beat * bs, order: 1, bytes: [0xb0 | ch, 74, val] });
      }
    });
  }

  if (includeBand) {
    for (const part of authoredBandParts(piece)) {
      const ch = part.channel & 0x0f;
      if (part.id !== "drums" && ch !== 9) {
        programs.push([0xc0 | ch, part.program & 0x7f]);
      }
      for (const n of part.notes) {
        const startSec = LEAD_IN + n.beat * bs;
        const endSec = LEAD_IN + (n.beat + Math.max(0.05, n.beats)) * bs;
        const midi = Math.max(0, Math.min(127, Math.round(n.midi)));
        const vel = Math.max(1, Math.min(127, Math.round(n.vel ?? 82)));
        events.push({ sec: startSec, order: 2, bytes: [0x90 | ch, midi, vel] });
        events.push({ sec: endSec, order: 0, bytes: [0x80 | ch, midi, 0] });
      }
    }
    if (piece.beat?.notes?.length) {
      for (const hit of piece.beat.notes) {
        const midi =
          hit.id === "m"
            ? hit.midi >= HUM_FROM
              ? hit.midi
              : hit.midi + HUM_DOWN
            : (BEAT_GM[hit.id] ?? hit.midi);
        const startSec = LEAD_IN + hit.beat * bs;
        const endSec = LEAD_IN + (hit.beat + Math.max(0.05, hit.beats)) * bs;
        const vel = Math.max(1, Math.min(127, Math.round(hit.vel ?? 96)));
        events.push({ sec: startSec, order: 2, bytes: [0x99, midi & 0x7f, vel] });
        events.push({ sec: endSec, order: 0, bytes: [0x89, midi & 0x7f, 0] });
      }
    }
  }

  events.sort((a, b) => a.sec - b.sec || a.order - b.order);
  return { programs, events };
}

class MidiPlaybackStreamer {
  private raf = 0;
  private activeOutputId: string | null = null;
  private activePiece: Piece | null = null;
  private activeRoute: MidiOutputRoute = "all";
  private programs: readonly (readonly number[])[] = [];
  private events: ScheduledMidiEvent[] = [];
  private cursor = 0;
  private lastClockSec = -1;
  private programsSent = false;

  start(): () => void {
    const check = () => this.sync();
    const u1 = controllerStore.subscribe(check);
    const u2 = ensembleStore.subscribe(check);
    const u3 = moppetStore.subscribe(check);
    this.sync();
    return () => {
      u1();
      u2();
      u3();
      this.stopLoop();
    };
  }

  private silenceCurrent(): void {
    if (this.activeOutputId) {
      allMidiNotesOff(this.activeOutputId);
    }
    this.programsSent = false;
    this.lastClockSec = -1;
  }

  private stopLoop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.silenceCurrent();
  }

  private sync(): void {
    const ctl = controllerStore.getState();
    const ens = ensembleStore.getState();
    const piece = moppetStore.getState().piece;
    const outputId = ctl.midi.status === "on" ? ctl.midi.selectedOutputId : null;
    const route = ctl.midi.outputRoute;

    if (outputId !== this.activeOutputId) {
      this.silenceCurrent();
      this.activeOutputId = outputId;
    }

    if (piece !== this.activePiece || route !== this.activeRoute) {
      this.silenceCurrent();
      this.activePiece = piece;
      this.activeRoute = route;
      const built = buildMidiTimeline(piece, route);
      this.programs = built.programs;
      this.events = built.events;
      this.cursor = 0;
    }

    if (!outputId || ens.status !== "playing") {
      this.stopLoop();
      return;
    }

    if (!this.raf) {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private seekCursor(sec: number): void {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.events[mid]!.sec < sec) lo = mid + 1;
      else hi = mid;
    }
    this.cursor = lo;
  }

  private readonly tick = (): void => {
    this.raf = 0;
    const outputId = this.activeOutputId;
    const clk = livePlaybackClock();
    if (!outputId || clk.status !== "playing") {
      this.silenceCurrent();
      return;
    }

    const nowSec = clk.timeSec;
    const perfNow = performance.now();

    if (this.lastClockSec < 0 || nowSec < this.lastClockSec - 0.05 || nowSec > this.lastClockSec + 0.5) {
      if (this.lastClockSec >= 0) allMidiNotesOff(outputId);
      for (const msg of this.programs) {
        sendMidiOutput(outputId, msg, perfNow);
      }
      this.programsSent = true;
      this.seekCursor(Math.max(0, nowSec - 0.01));
    } else if (!this.programsSent) {
      for (const msg of this.programs) {
        sendMidiOutput(outputId, msg, perfNow);
      }
      this.programsSent = true;
    }

    const horizonSec = nowSec + LOOKAHEAD_SEC;
    while (this.cursor < this.events.length) {
      const ev = this.events[this.cursor]!;
      if (ev.sec > horizonSec) break;
      const deltaMs = Math.max(0, (ev.sec - nowSec) * 1000);
      sendMidiOutput(outputId, ev.bytes, perfNow + deltaMs);
      this.cursor++;
    }

    this.lastClockSec = nowSec;
    this.raf = requestAnimationFrame(this.tick);
  };
}

let activeStreamerStop: (() => void) | null = null;

export function startMidiOutputStreamer(): void {
  if (activeStreamerStop) return;
  const streamer = new MidiPlaybackStreamer();
  activeStreamerStop = streamer.start();
}

export function downloadPieceMidi(piece: Piece): void {
  const bytes = midiBytes(piece);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const slug = (piece.title || "studio-404")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug || "studio-404"}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importMidiFromFile(file: File): Promise<void> {
  const buf = await file.arrayBuffer();
  moppetStore.getState().singMidi(new Uint8Array(buf), file.name);
}
