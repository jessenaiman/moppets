/**
 * Live CHIMERA Audio & Vocal Telemetry Bridge (`src/choir/` -> Three.js Z-01 Stage).
 */
import { useAudio } from "../audio/audio.ts";
import { ensembleStore, loadPiece, play, stop } from "../choir/ensemble.ts";
import { moppetStore, resolveValidLesson } from "../choir/store.ts";

export interface ChimeraFrameSnapshot {
  readonly playing: boolean;
  readonly songTitle: string;
  readonly timeSec: number;
  readonly voiceEnergy: number;
}

export function getChimeraSnapshot(): ChimeraFrameSnapshot {
  const ens = ensembleStore.getState();
  const mop = moppetStore.getState();
  const playing = ens.status === "playing";
  const voiceEnergy = playing ? Math.min(1, Math.max(0.18, ens.peak * 2.4)) : 0;
  return {
    playing,
    songTitle: mop.piece.title,
    timeSec: ens.time,
    voiceEnergy,
  };
}

export function selectSong(songId: string): void {
  const valid = resolveValidLesson(songId);
  const st = moppetStore.getState();
  if (st.lesson !== valid) {
    st.setLesson(valid);
  }
  loadPiece(moppetStore.getState().piece);
}

export async function toggleChimeraPlay(): Promise<void> {
  const st = ensembleStore.getState().status;
  if (st === "playing" || st === "buffering" || st === "preparing") {
    stop();
    return;
  }
  loadPiece(moppetStore.getState().piece);
  await play(() => useAudio.getState().start(), 0);
}
