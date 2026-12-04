/**
 * Outer-circle browser adapter for `ControllerPort` (`S-9`):
 * `localStorage` persistence for MIDI CC maps and Launchkey knob/pad bank modes,
 * plus UI toast banner formatting.
 */
import type {
  ControlKey,
  ControllerPort,
  ControllerToastEvent,
  LaunchkeyKnobMode,
  LaunchkeyPadMode,
} from "../choir/controller.ts";

const MAP_STORAGE = "moppet-midi-map-v3";
const KNOB_MODE_STORAGE = "moppet-lk-knob-mode-v1";
const PAD_MODE_STORAGE = "moppet-lk-pad-mode-v1";

export function formatControllerToast(e: ControllerToastEvent): string {
  switch (e.kind) {
    case "knobMode":
      return e.mode === "mixer"
        ? "Launchkey Knobs 1–8 → Onstage Singer Volumes (0–160%)"
        : e.mode === "mouth"
          ? "Launchkey Knobs 1–8 → CHIMERA Jaw, Tongue, Lips & Velum"
          : "Launchkey Knobs 1–8 → Selected Singer Vol + CHIMERA Synth";
    case "padMode":
      return e.mode === "beatbox"
        ? "Ch 10 Pads → CHIMERA Beatbox drum_pad (35–59 pads, C4+ hum)"
        : "Ch 10 Pads → Stage Cast & Transport";
    case "resetMap":
      return "Reset Launchkey CC 21–28 encoders.";
    case "midiNote":
      return `${e.name} · MIDI ${e.midi} (vel ${e.velocity})`;
    case "selectedSinger":
      return `Selected ${e.name} (${e.pct}%)`;
    case "padSelect":
      return e.pct !== undefined ? `Pad ${e.padNumber} → ${e.name} (${e.pct}%)` : `Pad ${e.padNumber} → ${e.name}`;
    case "transportPlayPause":
      return e.hwButton ? "Launchkey ▶ Play / Pause" : "Launchkey → Play / Pause";
    case "solo":
      return e.on ? `Solo ON · ${e.name}` : "Solo OFF";
    case "mute":
      return e.muted ? `Muted ${e.name}` : `Unmuted ${e.name}`;
    case "action":
      return `${e.name} · ${e.action}`;
    case "bend":
      return `Pitch bend Ch ${e.channel}: ${e.value >= 0 ? "+" : ""}${Math.round(e.value * 100)}%`;
    case "pressure":
      return `Breath pressure: ${e.pct}%`;
    case "beatbox":
      return e.sound === "m"
        ? `Beatbox Hum (${e.note - 24}) · vel ${e.velocity}`
        : `Beatbox [${e.sound}] · vel ${e.velocity}`;
    case "singerVolume":
      return e.knobNumber !== undefined
        ? e.knobNumber === 1
          ? `Knob 1 · ${e.name} Vol ${e.pct}%`
          : `Knob ${e.knobNumber} · ${e.name} ${e.pct}%`
        : `${e.name} volume · ${e.pct}%`;
    case "slide":
      return `Slide CC74 · ${e.pct}%`;
    case "mouthKnob":
      return `Knob ${e.knobNumber} · ${e.label} ${e.pct}%`;
    case "learnedCc":
      return `CC ${e.cc} → ${e.label}`;
    case "paramValue":
      return `${e.label}: ${e.value}`;
  }
}

export class BrowserControllerAdapter implements ControllerPort {
  loadMap(): Record<string, unknown> | null {
    try {
      return JSON.parse(localStorage.getItem(MAP_STORAGE) ?? "null") as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }

  saveMap(map: Record<number, ControlKey>): void {
    try {
      localStorage.setItem(MAP_STORAGE, JSON.stringify(map));
    } catch {
      // ignore storage block
    }
  }

  loadKnobMode(): string | null {
    try {
      return localStorage.getItem(KNOB_MODE_STORAGE);
    } catch {
      return null;
    }
  }

  saveKnobMode(mode: LaunchkeyKnobMode): void {
    try {
      localStorage.setItem(KNOB_MODE_STORAGE, mode);
    } catch {
      // ignore storage block
    }
  }

  loadPadMode(): string | null {
    try {
      return localStorage.getItem(PAD_MODE_STORAGE);
    } catch {
      return null;
    }
  }

  savePadMode(mode: LaunchkeyPadMode): void {
    try {
      localStorage.setItem(PAD_MODE_STORAGE, mode);
    } catch {
      // ignore storage block
    }
  }

  formatToast(event: ControllerToastEvent): string {
    return formatControllerToast(event);
  }
}
