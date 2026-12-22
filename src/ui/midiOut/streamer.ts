import { BUILTIN_GM_OUTPUT_ID, ensureGmSynth, gmAllNotesOff, sendGmMidiBytes } from "../../audio/gmSynth.ts";
import { controllerStore, type MidiOutputRoute } from "../../choir/controller.ts";
import { ensembleStore, livePlaybackClock } from "../../choir/ensemble.ts";
import type { Piece } from "../../choir/music.ts";
import { moppetStore } from "../../choir/store.ts";
import { allMidiNotesOff, sendMidiOutput } from "../midi.ts";
import { buildMidiTimeline, type ScheduledMidiEvent } from "./timeline.ts";

const LOOKAHEAD_SEC = 0.11;
const TICK_INTERVAL_MS = 24;

function dispatchMidiBytes(outputId: string, bytes: readonly number[], deltaSec: number, perfNow: number): void {
  if (outputId === BUILTIN_GM_OUTPUT_ID) sendGmMidiBytes(bytes, Math.max(0, deltaSec));
  else sendMidiOutput(outputId, bytes, perfNow + Math.max(0, deltaSec) * 1000);
}

function silenceMidiTarget(outputId: string): void {
  if (outputId === BUILTIN_GM_OUTPUT_ID) gmAllNotesOff(true);
  else allMidiNotesOff(outputId);
}

class MidiPlaybackStreamer {
  private timerId: ReturnType<typeof setInterval> | null = null;
  private activeOutputId: string | null = null;
  private activePiece: Piece | null = null;
  private activeRoute: MidiOutputRoute = "band";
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
    return () => { u1(); u2(); u3(); this.stopLoop(); };
  }

  private silenceCurrent(): void {
    if (this.activeOutputId) silenceMidiTarget(this.activeOutputId);
    this.programsSent = false;
    this.lastClockSec = -1;
  }

  private stopLoop(): void {
    if (this.timerId !== null) { clearInterval(this.timerId); this.timerId = null; }
    this.silenceCurrent();
  }

  private sync(): void {
    const ctl = controllerStore.getState();
    const ens = ensembleStore.getState();
    const piece = moppetStore.getState().piece;
    const rawSelected = ctl.midi.selectedOutputId;
    const outputId = rawSelected === BUILTIN_GM_OUTPUT_ID ? BUILTIN_GM_OUTPUT_ID : ctl.midi.status === "on" ? rawSelected : null;
    if (outputId !== this.activeOutputId) { this.silenceCurrent(); this.activeOutputId = outputId; }
    if (piece !== this.activePiece || ctl.midi.outputRoute !== this.activeRoute) {
      this.silenceCurrent();
      this.activePiece = piece;
      this.activeRoute = ctl.midi.outputRoute;
      const built = buildMidiTimeline(piece, this.activeRoute);
      this.programs = built.programs;
      this.events = built.events;
      this.cursor = 0;
    }
    if (outputId === BUILTIN_GM_OUTPUT_ID && (ens.status === "preparing" || ens.status === "rendering" || ens.status === "playing")) void ensureGmSynth();
    if (!outputId || ens.status !== "playing") { this.stopLoop(); return; }
    if (this.timerId === null) { this.tick(); this.timerId = setInterval(this.tick, TICK_INTERVAL_MS); }
  }

  private seekCursor(sec: number): void {
    let lo = 0, hi = this.events.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (this.events[mid]!.sec < sec) lo = mid + 1; else hi = mid; }
    this.cursor = lo;
  }

  private readonly tick = (): void => {
    const outputId = this.activeOutputId;
    const clk = livePlaybackClock();
    if (!outputId || clk.status !== "playing") { this.stopLoop(); return; }
    const nowSec = clk.timeSec, perfNow = performance.now();
    if (this.lastClockSec < 0 || nowSec < this.lastClockSec - 0.05 || nowSec > this.lastClockSec + 0.5) {
      if (this.lastClockSec >= 0) silenceMidiTarget(outputId);
      for (const msg of this.programs) dispatchMidiBytes(outputId, msg, 0, perfNow);
      this.programsSent = true;
      this.seekCursor(Math.max(0, nowSec - 0.01));
    } else if (!this.programsSent) {
      for (const msg of this.programs) dispatchMidiBytes(outputId, msg, 0, perfNow);
      this.programsSent = true;
    }
    const horizonSec = nowSec + LOOKAHEAD_SEC;
    while (this.cursor < this.events.length && this.events[this.cursor]!.sec <= horizonSec) {
      const ev = this.events[this.cursor++]!;
      dispatchMidiBytes(outputId, ev.bytes, Math.max(0, ev.sec - nowSec), perfNow);
    }
    this.lastClockSec = nowSec;
  };
}

let activeStreamerStop: (() => void) | null = null;
export function startMidiOutputStreamer(): void {
  if (activeStreamerStop) return;
  activeStreamerStop = new MidiPlaybackStreamer().start();
}
