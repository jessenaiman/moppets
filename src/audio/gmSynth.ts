export { BUILTIN_GM_OUTPUT_ID, GM_INSTRUMENT_PRESETS } from "./gmSynth/presets.ts";
export { ensureGmSynth } from "./gmSynth/runtime.ts";
export {
  auditionGmNote,
  gmAllNotesOff,
  gmLiveNoteOff,
  gmLiveNoteOn,
  sendGmMidiBytes,
} from "./gmSynth/liveNotes.ts";
