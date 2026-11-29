import type { CinemaShotPreset } from "../choir/music";
import type { CinemaCameraState } from "./cinemaDirector";

/** Keep Theatre 0.7's global Object.keys/entries overloads out of the synth's TypeScript modules. */
export function cameraTransition(
  from: CinemaShotPreset, to: CinemaShotPreset, solo: boolean, elapsedBeats: number,
): Pick<CinemaCameraState, "zoom" | "focusYNorm" | "depthHaze" | "vignette">;
