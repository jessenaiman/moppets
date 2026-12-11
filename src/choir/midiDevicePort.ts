/**
 * Pure domain port for Web MIDI hardware device access (`S-8` / `S-9` / `S-10`, `moppet-choir-e9b.48`).
 * Concrete browser MIDI implementation lives in `src/ui/midi.ts` and is injected via `src/app/wire.ts`.
 */

export type MidiStatus = "off" | "connecting" | "on" | "unsupported" | "denied";

export interface MidiOutputInfo {
  readonly id: string;
  readonly name: string;
}

export interface MidiControl {
  kind: "cc" | "note" | "bend" | "pressure" | "keyPressure";
  channel: number;
  number: number;
  value: number;
  dawPad?: number;
}

export interface MidiDeviceHandlers {
  noteOn: (note: number, velocity: number) => void;
  noteOnWithChannel?: (note: number, velocity: number, channel: number) => void;
  noteOff: (note: number) => void;
  inputs: (names: string[]) => void;
  outputs?: (ports: MidiOutputInfo[]) => void;
  status?: (status: MidiStatus, detail?: string) => void;
}

export interface MidiDevicePort {
  supported: () => boolean;
  connect: (handlers: MidiDeviceHandlers) => Promise<void>;
  disconnect: () => void;
  onControl: (fn: (c: MidiControl) => boolean | void) => () => void;
  sendOutput: (outputId: string, data: readonly number[], timestamp?: number) => void;
  allNotesOff: (outputId: string) => void;
}
