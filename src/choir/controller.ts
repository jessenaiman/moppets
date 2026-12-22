/**
 * MIDI & Launchkey Mini MK3 Controller barrel (`src/choir/controller/` <= 250 LOC/file, <= 60 LOC/fn).
 */
export { type ControlKey } from "./controller/controls.ts";
export {
  BUILTIN_GM_ID,
  configureController,
  configureGmLivePort,
  type ControllerPort,
  type ControllerState,
  type ControllerToastEvent,
  type LaunchkeyKnobMode,
  type LaunchkeyPadMode,
  type MidiOutputRoute,
} from "./controller/types.ts";
export { controllerStore, hydrateController } from "./controller/store.ts";
export { handleControl } from "./controller/handleControl.ts";
