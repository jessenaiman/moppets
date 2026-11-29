/**
 * Thin MPE / CC / Pad extension on top of CHIMERA's official `@chimera/ui/midi.ts`.
 * Zero duplicated note-ownership or hot-plug state: `@chimera/ui/midi.ts` owns polyphonic
 * key tracking and All-Notes-Off (`CC 120`/`123`), while this module taps channel metadata,
 * MPE pitch bend (`0xe0`), channel/poly pressure (`0xd0`/`0xa0`), and CCs (`CC 74` slide, `CC 21–28`).
 */
import {
  connectMidi as connectChimeraMidi,
  disconnectMidi as disconnectChimeraMidi,
  midiSupported,
  type MidiHandlers,
  type MidiStatus,
} from "@chimera/ui/midi.ts";

export { midiSupported, type MidiHandlers, type MidiStatus };

export interface MidiControl {
  kind: "cc" | "note" | "bend" | "pressure" | "keyPressure";
  /** 0-based MIDI channel (0 = Ch 1 master, 1..15 = MPE note channels, 9 = Ch 10 pads) */
  channel: number;
  /** CC number, MIDI note (for note / keyPressure), or 0 (channel bend / channel pressure) */
  number: number;
  /** 0..127 (or -1..1 for pitch bend) */
  value: number;
}

export interface ExtendedMidiHandlers extends MidiHandlers {
  noteOnWithChannel?: (note: number, velocity: number, channel: number) => void;
}

const controlListeners = new Set<(c: MidiControl) => boolean | void>();
export function onMidiControl(fn: (c: MidiControl) => boolean | void): () => void {
  controlListeners.add(fn);
  return () => void controlListeners.delete(fn);
}

function offer(c: MidiControl): boolean {
  let claimed = false;
  for (const fn of controlListeners) {
    if (fn(c)) claimed = true;
  }
  return claimed;
}

function consumeControllerMessage(data: Uint8Array): boolean {
  const kind = data[0] & 0xf0;
  const channel = data[0] & 0x0f;
  const number = data[1];
  const value = data[2];
  if ((kind === 0x90 || kind === 0x80) && data.length >= 3)
    return offer({ kind: "note", channel, number, value: kind === 0x80 ? 0 : value });
  if (kind === 0xe0 && data.length >= 3)
    return offer({ kind: "bend", channel, number: 0, value: ((value << 7) + number - 8192) / 8192 });
  if (kind === 0xd0) return offer({ kind: "pressure", channel, number: 0, value: number });
  if (kind === 0xa0 && data.length >= 3) return offer({ kind: "keyPressure", channel, number, value });
  if (kind === 0xb0 && data.length >= 3 && number !== 120 && number !== 123)
    return offer({ kind: "cc", channel, number, value });
  return false;
}

export function connectMidi(h: ExtendedMidiHandlers): Promise<void> {
  return connectChimeraMidi({
    ...h,
    noteOn: h.noteOnWithChannel ?? h.noteOn,
    consumeMessage: consumeControllerMessage,
  });
}

export const disconnectMidi = disconnectChimeraMidi;
