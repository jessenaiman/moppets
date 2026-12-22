/**
 * Choir ensemble session & transport barrel.
 * Implementation lives in `src/choir/ensemble/` (each module <= 250 LOC, <= 60 LOC/fn).
 */
export {
  configureEnsemble,
  ensembleStore,
  getOnScreenCastIds,
  setVoicesProvider,
  type EnsembleState,
} from "./ensemble/state.ts";
export { livePlaybackClock, syncEnsembleVoiceLevels } from "./ensemble/clock.ts";
export { loadPiece, pause, play, seek, stop } from "./ensemble/transport.ts";
export { editVoice, inspect, rebuildSession, setLoopRange, setSoloMix } from "./ensemble/controls.ts";
export { exportWav } from "./ensemble/exportWav.ts";
