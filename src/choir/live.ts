/**
 * Live Moppet singing, puppeteer mouth control, and Beatbox pads barrel
 * (`src/choir/live/` <= 250 LOC/file, <= 60 LOC/fn).
 */
export {
  MOUTH,
  PAD_VOWELS,
  configureLive,
  offerStaffMidi,
  setMelodyEditHook,
  setStaffMidiHook,
  type LiveMode,
  type LiveState,
} from "./live/types.ts";
export {
  auditionNote,
  liveBeatboxKey,
  liveNoteOff,
  liveNoteOn,
  liveStore,
  moveMouth,
  padVowel,
  resetLiveWorklet,
  setLiveKeyPressure,
  setLivePitchBend,
  setLivePressure,
  setLiveSlide,
  setLiveVoice,
  setLiveWords,
  syncLiveEngineSpecs,
  syncLiveVoiceVolume,
} from "./live/store.ts";
