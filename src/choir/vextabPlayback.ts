/**
 * Native VexTab `PlaybackPlugin` + `ScoreLocation` clock bridge into the CHIMERA vocal engine.
 *
 * Connects VexTab's built-in floating sheet transport (`Player` / `Div` `playbackControls`)
 * and `createPlaybackOverlay()` directly to `ensemble.ts` (`play`, `stop`, `livePlaybackClock`),
 * with zero duplicate transport state.
 */
import { createWebAudioPlayback, type PlaybackNote, type PlaybackPlugin, type PlaybackSession, type ScoreLocation } from "vextab/browser";
import { useAudio } from "../audio/audio.ts";
import { livePlaybackClock, play as playEnsemble, stop as stopEnsemble, useEnsemble } from "./ensemble.ts";
import { measures } from "./meter.ts";
import type { Piece } from "./music.ts";
import { beatSeconds, LEAD_IN } from "./timeline.ts";

/** Convert elapsed ensemble playback time (seconds) into VexTab's 1-based `ScoreLocation` (whole-note offset). */
export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreLocation | null {
  const songSec = timeSec - LEAD_IN;
  if (songSec < -0.02) return null;
  const beat = Math.max(0, songSec / beatSeconds(piece));
  const bars = measures(piece);
  if (!bars.length) return null;

  let barIdx = bars.findIndex((b) => beat >= b.start - 1e-4 && beat < b.end - 1e-4);
  if (barIdx < 0) {
    if (beat >= bars[bars.length - 1]!.end - 1e-4) return null;
    barIdx = 0;
  }
  const bar = bars[barIdx]!;
  const relBeats = Math.max(0, Math.min(bar.end - bar.start - 1e-4, beat - bar.start));
  // VexTab ScoreLocation.offset is measured in whole notes (1 quarter-note beat = 0.25 whole notes)
  return {
    partIndex,
    measure: barIdx + 1,
    offset: relBeats / 4,
  };
}

/**
 * VexTab `PlaybackPlugin` backed by CHIMERA's Rust/WASM vocal ensemble + band mix.
 *
 * VexTab opens one `PlaybackSession` per part in the score when the user clicks the sheet's
 * floating Play button; reference-counting ensures all parts share one sample-locked CHIMERA
 * ensemble run while exposing CHIMERA's real audio clock back to VexTab's cursor & note glow.
 */
export function createChimeraPlaybackPlugin(): PlaybackPlugin {
  const fallbackSynth = createWebAudioPlayback();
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
          void playEnsemble(useAudio.getState().start);
        }
      }

      // Keep lightweight WebAudio session ready only if ensemble isn't used
      let fallbackSession: PlaybackSession | null = null;

      return {
        get currentTime(): number {
          const clk = livePlaybackClock();
          return Math.max(0, clk.timeSec - LEAD_IN);
        },
        playNote(note: PlaybackNote): void {
          // CHIMERA's Rust vocal workers + band mix render sample-accurately via `ensemble.ts`;
          // only fall back to WebAudio tone if CHIMERA is idle/unavailable.
          const st = useEnsemble.getState().status;
          if (st === "idle") {
            if (!fallbackSession) {
              void Promise.resolve(fallbackSynth.open(program, signal)).then((s) => {
                fallbackSession = s;
                s.playNote(note);
              });
            } else {
              fallbackSession.playNote(note);
            }
          }
        },
        stop(): void {
          fallbackSession?.stop();
          activeSessions = Math.max(0, activeSessions - 1);
          if (activeSessions === 0 && startedEnsemble) {
            startedEnsemble = false;
            const st = useEnsemble.getState().status;
            if (st === "playing" || st === "buffering" || st === "preparing" || st === "rendering") {
              stopEnsemble();
            }
          }
        },
      };
    },
  };
}
