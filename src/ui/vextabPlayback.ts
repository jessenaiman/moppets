/**
 * Outer-circle `vextab/browser` playback adapter (`S-9`).
 * Bridges VexTab's browser `Player` session to CHIMERA's ensemble playback clock.
 */
import type { PlaybackNote, PlaybackPlugin, PlaybackSession, ScoreLocation } from "vextab/browser";
import { useAudio } from "../audio/audio.ts";
import { ensembleStore, livePlaybackClock, play as playEnsemble, stop as stopEnsemble } from "../choir/ensemble.ts";
import { LEAD_IN } from "../choir/timeline.ts";
import { scoreMeasures, timeToScoreLocation as domainTimeToScoreLocation } from "../choir/vextabPlayback.ts";
import type { Piece } from "../choir/music.ts";

export { scoreMeasures };

export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreLocation | null {
  return domainTimeToScoreLocation(piece, timeSec, partIndex);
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
        const cur = ensembleStore.getState().status;
        if (cur !== "playing" && cur !== "buffering") {
          void playEnsemble(useAudio.getState().start);
        }
      }
      let fallback: PlaybackSession | null = null;
      return {
        get currentTime() {
          return Math.max(0, livePlaybackClock().timeSec - LEAD_IN);
        },
        playNote(note: PlaybackNote) {
          if (ensembleStore.getState().status !== "idle") return;
          if (fallback) fallback.playNote(note);
          else {
            fallbackSynthPromise ??= import("vextab/browser").then((m) => m.createWebAudioPlayback());
            void fallbackSynthPromise
              .then((fb) => fb.open(program, signal))
              .then((s) => {
                fallback = s;
                s.playNote(note);
              });
          }
        },
        stop() {
          fallback?.stop();
          if (Math.max(0, --activeSessions) === 0 && startedEnsemble) {
            startedEnsemble = false;
            const st = ensembleStore.getState().status;
            if (st === "playing" || st === "buffering" || st === "preparing" || st === "rendering") {
              stopEnsemble();
            }
          }
        },
      };
    },
  };
}
