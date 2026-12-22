import type { MidiDevicePort, MidiOutputInfo, MidiStatus } from "../midiDevicePort.ts";

export type LaunchkeyKnobMode = "mixer" | "synth" | "mouth";
export type LaunchkeyPadMode = "stage" | "beatbox";
export type MidiOutputRoute = "all" | "vocals" | "band";
type MidiPlayTarget = "voice" | "gm";

export const BUILTIN_GM_ID = "builtin-gm";

export interface OnstagePadSlot {
  readonly padIndex: number;
  readonly voiceIndex: number;
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

export type ControllerToastEvent =
  | { kind: "knobMode"; mode: LaunchkeyKnobMode }
  | { kind: "padMode"; mode: LaunchkeyPadMode }
  | { kind: "resetMap" }
  | { kind: "midiNote"; name: string; midi: number; velocity: number }
  | { kind: "selectedSinger"; name: string; pct: number }
  | { kind: "padSelect"; padNumber: number; name: string; pct?: number }
  | { kind: "transportPlayPause"; hwButton?: boolean }
  | { kind: "solo"; on: boolean; name: string }
  | { kind: "mute"; muted: boolean; name: string }
  | { kind: "action"; name: string; action: string }
  | { kind: "bend"; channel: number; value: number }
  | { kind: "pressure"; pct: number }
  | { kind: "beatbox"; sound: string; note: number; velocity: number }
  | { kind: "singerVolume"; name: string; pct: number; knobNumber?: number }
  | { kind: "slide"; pct: number }
  | { kind: "mouthKnob"; knobNumber: number; label: string; pct: number }
  | { kind: "learnedCc"; cc: number; label: string }
  | { kind: "paramValue"; label: string; value: number };

export interface ControllerPort {
  loadMap(): Record<string, unknown> | null;
  saveMap(map: Record<number, string>): void;
  loadKnobMode(): string | null;
  saveKnobMode(mode: LaunchkeyKnobMode): void;
  loadPadMode(): string | null;
  savePadMode(mode: LaunchkeyPadMode): void;
  formatToast(event: ControllerToastEvent): string;
}

export interface GmLiveCallbacks {
  noteOn: (presetId: string, midi: number, velocity: number) => void;
  noteOff: (presetId: string, midi: number) => void;
  allNotesOff: () => void;
}

export interface ControllerState {
  gesture: { id: string; action: string; at: number } | null;
  bend: number;
  mod: number;
  slide: number;
  knobValues: readonly number[];
  heldMidiKeys: number[];
  knobMode: LaunchkeyKnobMode;
  setKnobMode: (mode: LaunchkeyKnobMode) => void;
  padMode: LaunchkeyPadMode;
  setPadMode: (mode: LaunchkeyPadMode) => void;
  map: Record<number, ControlKeyLike>;
  learning: ControlKeyLike | null;
  last: string;
  touched: { what: "knob" | "pad" | "key"; n: number; at: number } | null;
  learn: (key: ControlKeyLike | null) => void;
  resetMap: () => void;
  midi: {
    status: MidiStatus;
    inputs: string[];
    outputs: MidiOutputInfo[];
    selectedOutputId: string | null;
    outputRoute: MidiOutputRoute;
  };
  playTarget: MidiPlayTarget;
  gmPresetId: string;
  setPlayTarget: (target: MidiPlayTarget) => void;
  setGmPresetId: (presetId: string) => void;
  setMidi: (on: boolean) => void;
  setMidiOutput: (id: string | null) => void;
  setMidiOutputRoute: (route: MidiOutputRoute) => void;
}

type ControlKeyLike =
  | "size" | "child" | "female" | "larynx" | "velum" | "root"
  | "ventricular" | "tension" | "brightness" | "roughness" | "breathiness" | "fry";

export const ports = {
  controller: null as ControllerPort | null,
  midi: null as MidiDevicePort | null,
  gmLive: null as GmLiveCallbacks | null,
  startAudio: (async () => {}) as () => Promise<void>,
};

export function configureGmLivePort(cbs: GmLiveCallbacks): void {
  ports.gmLive = cbs;
}

export function configureController(deps: {
  port: ControllerPort;
  midi: MidiDevicePort;
  startAudio: () => Promise<void>;
}): void {
  ports.controller = deps.port;
  ports.midi = deps.midi;
  ports.startAudio = deps.startAudio;
}

export const toast = (event: ControllerToastEvent): string =>
  ports.controller ? ports.controller.formatToast(event) : "";
