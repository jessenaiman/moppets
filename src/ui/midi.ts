/**
 * MPE / CC / Pad Web MIDI router compatible with unmodified upstream `@chimera/ui/midi.ts`.
 * Tracks polyphonic pitch ownership across inputs/channels (`CC 120`/`123` All-Notes-Off and
 * hot-unplug release) while routing MPE pitch bend (`0xe0`), pressure (`0xd0`/`0xa0`), and CCs.
 */
import { midiSupported, type MidiHandlers, type MidiStatus } from "@chimera/ui/midi.ts";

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
  const kind = data[0]! & 0xf0;
  const channel = data[0]! & 0x0f;
  const number = data[1]!;
  const value = data[2] ?? 0;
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

let handlers: ExtendedMidiHandlers | null = null;
let access: MIDIAccess | null = null;
let pending: Promise<void> | null = null;
let generation = 0;
const owners = new Map<number, Set<string>>();
const SEP = "\u0000";

function press(owner: string, note: number, velocity: number, channel: number): void {
  let set = owners.get(note);
  if (!set) owners.set(note, (set = new Set()));
  const first = set.size === 0;
  set.add(owner);
  if (first) {
    if (handlers?.noteOnWithChannel) handlers.noteOnWithChannel(note, velocity, channel);
    else handlers?.noteOn(note, velocity);
  }
}

function lift(owner: string, note: number): void {
  const set = owners.get(note);
  if (!set || !set.delete(owner)) return;
  if (set.size > 0) return;
  owners.delete(note);
  handlers?.noteOff(note);
}

function liftWhere(match: (owner: string) => boolean): void {
  for (const [note, set] of [...owners]) {
    for (const o of [...set]) {
      if (match(o)) lift(o, note);
    }
  }
}

function attach(a: MIDIAccess): void {
  const names: string[] = [];
  const live = new Set<string>();
  a.inputs.forEach((input) => {
    if (input.state === "disconnected") return;
    live.add(input.id);
    names.push(input.name || "MIDI keyboard");
    input.onmidimessage = (e: MIDIMessageEvent) => {
      const d = e.data;
      if (!d || d.length < 2 || consumeControllerMessage(d)) return;
      const kind = d[0]! & 0xf0;
      const channel = d[0]! & 0x0f;
      const owner = input.id + SEP + channel;
      if (kind === 0x90 && d.length > 2 && d[2]! > 0) press(owner, d[1]!, d[2]!, channel);
      else if (kind === 0x80 || kind === 0x90) lift(owner, d[1]!);
      else if (kind === 0xb0 && (d[1] === 123 || d[1] === 120)) liftWhere((o) => o === owner);
    };
  });
  liftWhere((o) => !live.has(o.slice(0, o.indexOf(SEP))));
  handlers?.inputs(names);
}

export function connectMidi(h: ExtendedMidiHandlers): Promise<void> {
  handlers = h;
  if (access) {
    attach(access);
    return Promise.resolve();
  }
  if (pending) return pending;
  const gen = generation;
  const p = navigator.requestMIDIAccess({ sysex: false }).then((a) => {
    if (gen !== generation) return;
    access = a;
    a.onstatechange = () => attach(a);
    attach(a);
  });
  pending = p;
  const clear = () => {
    if (pending === p) pending = null;
  };
  p.then(clear, clear);
  return p;
}

export function disconnectMidi(): void {
  generation++;
  pending = null;
  if (access) {
    access.inputs.forEach((input) => (input.onmidimessage = null));
    access.onstatechange = null;
    access = null;
  }
  liftWhere(() => true);
}
