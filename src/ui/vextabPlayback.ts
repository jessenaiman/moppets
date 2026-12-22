/**
 * Outer-circle `vextab/browser` playback adapter (`S-9`).
 * Bridges VexTab's browser `Player` session to CHIMERA vocals + `spessasynth_lib` GM SoundFont playback.
 */
import type { PlaybackNote, PlaybackPlugin, PlaybackSession, ScoreLocation } from "vextab/browser";
import { useAudio } from "../audio/audio.ts";
import { auditionGmNote, ensureGmSynth } from "../audio/gmSynth.ts";
import { ensembleStore, livePlaybackClock, play as playEnsemble, stop as stopEnsemble } from "../choir/ensemble.ts";
import { LEAD_IN } from "../choir/timeline.ts";
import { scoreMeasures, timeToScoreLocation as domainTimeToScoreLocation } from "../choir/vextabPlayback.ts";
import type { Piece } from "../choir/music.ts";

export { scoreMeasures };

export function timeToScoreLocation(piece: Piece, timeSec: number, partIndex = 0): ScoreLocation | null {
  return domainTimeToScoreLocation(piece, timeSec, partIndex);
}

export function createChimeraPlaybackPlugin(): PlaybackPlugin {
  let activeSessions = 0;
  let startedEnsemble = false;

  return {
    async open(program: number, signal: AbortSignal): Promise<PlaybackSession> {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      activeSessions += 1;
      void ensureGmSynth();
      if (!startedEnsemble) {
        startedEnsemble = true;
        const cur = ensembleStore.getState().status;
        if (cur !== "playing" && cur !== "buffering") {
          void playEnsemble(useAudio.getState().start);
        }
      }
      return {
        get currentTime() {
          return Math.max(0, livePlaybackClock().timeSec - LEAD_IN);
        },
        playNote(note: PlaybackNote) {
          if (ensembleStore.getState().status !== "idle") return;
          const effProg = note.program ?? program;
          const isDrums = effProg === 128;
          const ch = isDrums ? 9 : 0;
          const prog = isDrums ? 0 : effProg & 0x7f;
          const durMs = Math.round(Math.max(0.08, note.duration || 0.3) * 1000);
          const rawVel = note.velocity ?? 0.8;
          const vel = Math.round(Math.max(1, Math.min(127, rawVel <= 1 ? rawVel * 127 : rawVel)));
          void auditionGmNote(ch, prog, note.pitch, durMs, vel);
        },
        stop() {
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
