import { connectMidi as chimeraConnectMidi, disconnectMidi as chimeraDisconnectMidi, midiSupported, type MidiHandlers } from "@chimera/ui/midi.ts";
import type { MidiDevicePort, MidiOutputInfo } from "../choir/midiDevicePort.ts";
import { isLaunchkeyDaw, musicalOutputs, releaseLaunchkeyOutputs, setOutputsListener, syncMidiOutputs } from "./midi/launchkey.ts";

interface MidiControl {
  kind: "cc" | "note" | "bend" | "pressure" | "keyPressure";
  channel: number;
  number: number;
  value: number;
  dawPad?: number;
}

interface ExtendedMidiHandlers extends MidiHandlers {
  noteOnWithChannel?: (note: number, velocity: number, channel: number) => void;
  outputs?: (ports: MidiOutputInfo[]) => void;
}

export function sendMidiOutput(outputId: string, data: readonly number[], timestamp?: number): void {
  const port = musicalOutputs.get(outputId);
  if (!port || port.state === "disconnected") return;
  try {
    if (timestamp !== undefined) port.send(data, timestamp);
    else port.send(data);
  } catch { /* ignore transient hot-unplug errors */ }
}

export function allMidiNotesOff(outputId: string): void {
  const port = musicalOutputs.get(outputId);
  if (!port || port.state === "disconnected") return;
  for (let ch = 0; ch < 16; ch++) {
    try { port.send([0xb0 | ch, 123, 0]); port.send([0xb0 | ch, 120, 0]); } catch { break; }
  }
}

const controlListeners = new Set<(c: MidiControl) => boolean | void>();
function onMidiControl(fn: (c: MidiControl) => boolean | void): () => void {
  controlListeners.add(fn);
  return () => void controlListeners.delete(fn);
}

const offer = (c: MidiControl) => {
  let claimed = false;
  for (const fn of controlListeners) if (fn(c)) claimed = true;
  return claimed;
};

const wrappedInputs = new WeakSet<MIDIInput>();
const claimedNotes = new Set<string>();
let lastNoteChannel = 0;

function interceptInput(input: MIDIInput): void {
  if (wrappedInputs.has(input) || !input.onmidimessage) return;
  const chimeraOnMessage = input.onmidimessage;
  const dawPort = isLaunchkeyDaw(input.name);
  wrappedInputs.add(input);
  input.onmidimessage = function (this: MIDIInput, e: MIDIMessageEvent) {
    const d = e.data;
    if (!d || d.length < 2) return;
    const kind = d[0]! & 0xf0, channel = d[0]! & 0x0f, num = d[1]!, val = d[2] ?? 0;
    const claimKey = `${input.id}\u0000${channel}\u0000${num}`;
    if (kind === 0xe0 && d.length >= 3 && offer({ kind: "bend", channel, number: 0, value: ((val << 7) + num - 8192) / 8192 })) return;
    if (kind === 0xd0 && offer({ kind: "pressure", channel, number: 0, value: num })) return;
    if (kind === 0xa0 && d.length >= 3 && offer({ kind: "keyPressure", channel, number: num, value: val })) return;
    if (kind === 0xb0 && d.length >= 3 && num !== 120 && num !== 123 && (offer({ kind: "cc", channel, number: num, value: val }) || dawPort)) return;
    if ((kind === 0x90 || kind === 0x80) && d.length >= 3) {
      const velocity = kind === 0x80 ? 0 : val;
      const dawPad = dawPort && channel === 0 ? (num >= 96 && num <= 103 ? num - 96 : num >= 112 && num <= 119 ? 8 + (num - 112) : num === 104 || num === 105 ? num : undefined) : undefined;
      if (velocity > 0) { if (offer({ kind: "note", channel, number: num, value: velocity, dawPad }) || dawPort) { claimedNotes.add(claimKey); return; } }
      else if (claimedNotes.delete(claimKey) || dawPort) { offer({ kind: "note", channel, number: num, value: 0, dawPad }); return; }
      lastNoteChannel = channel;
    } else if (dawPort) return;
    chimeraOnMessage.call(this, e);
  };
}

function wrapAccess(a: MIDIAccess): void {
  syncMidiOutputs(a);
  a.inputs.forEach((input) => { if (input.state !== "disconnected") interceptInput(input); });
}

async function connectMidi(h: ExtendedMidiHandlers): Promise<void> {
  setOutputsListener(h.outputs ?? null);
  await chimeraConnectMidi({
    noteOn: (note, velocity) => (h.noteOnWithChannel ? h.noteOnWithChannel(note, velocity, lastNoteChannel) : h.noteOn(note, velocity)),
    noteOff: (note) => h.noteOff(note),
    inputs: (names) => h.inputs(names),
  });
  if (!midiSupported()) return;
  const a = await navigator.requestMIDIAccess({ sysex: false });
  const chimeraStateChange = a.onstatechange;
  a.onstatechange = function (this: MIDIAccess, ev: MIDIConnectionEvent) { chimeraStateChange?.call(this, ev); wrapAccess(a); };
  wrapAccess(a);
}

function disconnectMidi(): void {
  claimedNotes.clear();
  releaseLaunchkeyOutputs(allMidiNotesOff);
  setOutputsListener(null);
  chimeraDisconnectMidi();
}

export const browserMidiDevicePort: MidiDevicePort = {
  supported: midiSupported, connect: connectMidi, disconnect: disconnectMidi,
  onControl: onMidiControl, sendOutput: sendMidiOutput, allNotesOff: allMidiNotesOff,
};
