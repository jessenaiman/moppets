import type { PlaybackNote, PlaybackPlugin, PlaybackSession, ScoreLocation } from "vextab/browser";
import { livePlaybackClock, play as playEnsemble, stop as stopEnsemble, useEnsemble } from "./ensemble.ts";
import { measures } from "./meter.ts";
import type { Piece } from "./music.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";

const GRID = 0.25;
const snap = (b: number) => Math.round(b / GRID) * GRID;

export function scoreMeasures(piece: Piece): ReturnType<typeof measures> {
  return measures(piece).filter((b) => snap(b.end - b.start) >= GRID);
}

export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreLocation | null {
  const songSec = timeSec - LEAD_IN;
  if (songSec < -0.02) return null;
  const beat = Math.max(0, songSec / beatSeconds(piece));
  const bars = scoreMeasures(piece);
  if (!bars.length) return null;
  let barIdx = bars.findIndex((b) => beat >= b.start - 1e-4 && beat < b.end - 1e-4);
  if (barIdx < 0) {
    if (beat >= bars[bars.length - 1]!.end - 1e-4) return null;
    barIdx = 0;
  }
  const bar = bars[barIdx]!;
  return { partIndex, measure: barIdx + 1, offset: Math.max(0, Math.min(bar.end - bar.start - 1e-4, beat - bar.start)) / 4 };
}

export function createChimeraPlaybackPlugin(): PlaybackPlugin {
  let fallbackSynthPromise: Promise<PlaybackPlugin> | null = null;
  let activeSessions = 0;
  let startedEnsemble = false;

  return {
    async open(program: number, signal: AbortSignal): Promise<PlaybackSession> {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      activeSessions += 1;
      if (!startedEnsemble) {
        startedEnsemble = true;
        const cur = useEnsemble.getState().status;
        if (cur !== "playing" && cur !== "buffering") {
          const { useAudio } = await import("../audio/audio.ts");
          void playEnsemble(useAudio.getState().start);
        }
      }
      let fallback: PlaybackSession | null = null;
      return {
        get currentTime() {
          return Math.max(0, livePlaybackClock().timeSec - LEAD_IN);
        },
        playNote(note: PlaybackNote) {
          if (useEnsemble.getState().status !== "idle") return;
          if (fallback) fallback.playNote(note);
          else {
            fallbackSynthPromise ??= import("vextab/browser").then((m) => m.createWebAudioPlayback());
            void fallbackSynthPromise.then((fb) => fb.open(program, signal)).then((s) => { fallback = s; s.playNote(note); });
          }
        },
        stop() {
          fallback?.stop();
          if (Math.max(0, --activeSessions) === 0 && startedEnsemble) {
            startedEnsemble = false;
            const st = useEnsemble.getState().status;
            if (st === "playing" || st === "buffering" || st === "preparing" || st === "rendering") stopEnsemble();
          }
        },
      };
    },
  };
}
