/**
 * Web MIDI + Novation Launchkey Mini MK3 bridge built 100% on upstream `@chimera/ui/midi.ts`:
 *  - Delegates keyboard connection, permission races, polyphonic `input \0 channel` ownership,
 *    `CC 120`/`123` All-Notes-Off, and hot-unplug release directly to `@chimera/ui/midi.ts`.
 *  - Layers Launchkey Mini MK3 DAW Port handshake (`[0x9f, 12, 127]`, Session RGB pads `[0xbf, 3, 2]`,
 *    Device Pots `[0xbf, 9, 1]`), 128-color Novation RGB pad output (`padSwatch` / `setPadLights`),
 *    and MPE/CC/Pad pre-filtering before `@chimera/ui/midi.ts` processes musical notes.
 */
import {
  connectMidi as chimeraConnectMidi,
  disconnectMidi as chimeraDisconnectMidi,
  midiSupported,
  type MidiHandlers,
  type MidiStatus,
} from "@chimera/ui/midi.ts";

export { midiSupported, type MidiHandlers, type MidiStatus };

export interface MidiControl {
  kind: "cc" | "note" | "bend" | "pressure" | "keyPressure";
  /** 0-based MIDI channel (0 = Ch 1 master, 1..15 = MPE note channels, 9 = Ch 10 pads) */
  channel: number;
  number: number;
  /** 0..127 (or -1..1 for pitch bend) */
  value: number;
  /** Launchkey Mini MK3 DAW-port Session pad index (0..15) or side button (104 = Scene, 105 = SSM) */
  dawPad?: number;
}

import type { MidiDevicePort, MidiOutputInfo } from "../choir/midiDevicePort.ts";

export interface ExtendedMidiHandlers extends MidiHandlers {
  noteOnWithChannel?: (note: number, velocity: number, channel: number) => void;
  outputs?: (ports: MidiOutputInfo[]) => void;
}

// Novation Launchkey MK3 Programmer's Reference (p. 11) 128-velocity RGB palette.
const NOVATION_PALETTE = (
  "616161 b3b3b3 dddddd ffffff ffb3b2 ff615b e35d61 b16160 fff2d7 ffb067 d88f60 b07761 ffeda4 fffe5f dade61 b0b261 " +
  "defca4 c3fe62 a0dc66 81b35d c2feb4 61fd61 61db5d 60b163 c2fec5 60fe94 63da7b 62b36b c3fece 5fffce 5bdfa0 61b57f " +
  "c1fef4 5efde8 5adfc2 61b496 c3f3fe 5ff0fb 60c8db 60a3b2 c1ddfc 60c6ff 5fa2de 5e82af a08dfd 6060fb 6260e0 625fb3 " +
  "c9b3fe a060fd 7f61db 765fb1 feb3fd ff61fe de61de b260ae feb3d6 ff61c1 dc61a0 b3618c fe7660 e8b364 dcc261 a2a061 " +
  "5fb25a 5db389 588ad1 6061fc 5bb2af 8a5ff0 ccb1c0 8a7681 ff5e66 f5fea1 effa61 ccff60 78dc62 61fcca 60e9fd 5e9ffc " +
  "8c5ffa c85ffa ed8adc a3745f fea263 ddf660 d6ff8b 5efe5e b3fd9f cafdd8 aefef7 cbe6ff a2c0f9 d8c2fb fe88ff fd60c9 " +
  "ffbf5d f5ed62 e4fe60 decf5e afa161 5fbd6e 74c08f 7f80a0 828bcc d1a97c e0605c fab39f f6ba78 fcf38a e8f9a0 d5ec7b " +
  "7f81a1 f8f8d4 ddfce4 e9eafb e3d6fe b2b2b0 d5d5d5 f8fefd e7615e ab605e 80f65f 60b461 f2ef61 b1a15f efc061 c27561"
)
  .trim()
  .split(/\s+/)
  .map((hex) => parseInt(hex, 16));

export function padSwatch(hexColor: string): { index: number; color: string } {
  const clean = hexColor.trim().replace(/^#/, "");
  const rgb = parseInt(clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean, 16) || 0xd9a75c;
  let closest = 1, best = Infinity;
  for (let i = 1; i < NOVATION_PALETTE.length; i++) {
    const val = NOVATION_PALETTE[i]!;
    const dr = (rgb >> 16) - (val >> 16), dg = ((rgb >> 8) & 255) - ((val >> 8) & 255), db = (rgb & 255) - (val & 255);
    const dist = 2 * dr * dr + 4 * dg * dg + db * db;
    if (dist < best) { best = dist; closest = i; }
  }
  return { index: closest, color: `#${NOVATION_PALETTE[closest]!.toString(16).padStart(6, "0")}` };
}

export const isLaunchkeyDaw = (name: string | null | undefined): boolean =>
  /launchkey/i.test(name ?? "") && /daw|incontrol|midi\s*2|midi(?:in|out)2/i.test(name ?? "");

const dawPadNote = (i: number) => (i < 8 ? 96 + i : 112 + i - 8);
let padColors: number[] = [];
const dawOutputs = new Map<string, MIDIOutput>();
const musicalOutputs = new Map<string, MIDIOutput>();
let outputsListener: ((ports: MidiOutputInfo[]) => void) | null = null;

function notifyMusicalOutputs(): void {
  if (!outputsListener) return;
  const list: MidiOutputInfo[] = [];
  for (const [id, port] of musicalOutputs) {
    if (port.state === "disconnected") continue;
    list.push({ id, name: port.name || `MIDI Out ${id}` });
  }
  outputsListener(list);
}

function syncMidiOutputs(a: MIDIAccess): void {
  const liveMusicalIds = new Set<string>();
  for (const port of a.outputs.values()) {
    if (port.state === "disconnected") {
      dawOutputs.delete(port.id);
      musicalOutputs.delete(port.id);
      continue;
    }
    if (isLaunchkeyDaw(port.name)) {
      if (dawOutputs.has(port.id)) continue;
      dawOutputs.set(port.id, port);
      try {
        port.send([0x9f, 12, 127]); // Enter DAW mode
        port.send([0xbf, 3, 2]);    // Session RGB pad layout
        port.send([0xbf, 9, 1]);    // Device Pot mode (CC 21–28 on Knobs 1–8)
        padColors.forEach((c, i) => port.send([0x90, dawPadNote(i), c]));
      } catch {
        dawOutputs.delete(port.id);
      }
      continue;
    }
    musicalOutputs.set(port.id, port);
    liveMusicalIds.add(port.id);
  }
  for (const id of [...musicalOutputs.keys()]) {
    if (!liveMusicalIds.has(id)) musicalOutputs.delete(id);
  }
  notifyMusicalOutputs();
}

export function sendMidiOutput(outputId: string, data: readonly number[], timestamp?: number): void {
  const port = musicalOutputs.get(outputId);
  if (!port || port.state === "disconnected") return;
  try {
    if (timestamp !== undefined) port.send(data, timestamp);
    else port.send(data);
  } catch {
    // Ignore transient hot-unplug errors
  }
}

export function allMidiNotesOff(outputId: string): void {
  const port = musicalOutputs.get(outputId);
  if (!port || port.state === "disconnected") return;
  for (let ch = 0; ch < 16; ch++) {
    try {
      port.send([0xb0 | ch, 123, 0]);
      port.send([0xb0 | ch, 120, 0]);
    } catch {
      break;
    }
  }
}

export function setPadLights(next: readonly number[]): void {
  if (padColors.length === next.length && padColors.every((v, i) => v === next[i])) return;
  const prev = padColors;
  padColors = [...next];
  for (const port of dawOutputs.values()) {
    if (port.state === "disconnected") continue;
    next.forEach((c, i) => {
      if (prev[i] !== c) {
        try { port.send([0x90, dawPadNote(i), c]); } catch { /* ignore */ }
      }
    });
  }
}

function releaseLaunchkeyOutputs(): void {
  for (const id of musicalOutputs.keys()) allMidiNotesOff(id);
  musicalOutputs.clear();
  for (const port of dawOutputs.values()) {
    if (port.state !== "disconnected") {
      try { port.send([0x9f, 12, 0]); } catch { /* ignore */ }
    }
  }
  dawOutputs.clear();
  notifyMusicalOutputs();
}

const controlListeners = new Set<(c: MidiControl) => boolean | void>();
export function onMidiControl(fn: (c: MidiControl) => boolean | void): () => void {
  controlListeners.add(fn);
  return () => void controlListeners.delete(fn);
}

function offer(c: MidiControl): boolean {
  let claimed = false;
  for (const fn of controlListeners) if (fn(c)) claimed = true;
  return claimed;
}

const wrappedInputs = new WeakSet<MIDIInput>();
const claimedNotes = new Set<string>();
let lastNoteChannel = 0;
let activeAccess: MIDIAccess | null = null;

function interceptInput(input: MIDIInput): void {
  if (wrappedInputs.has(input) || !input.onmidimessage) return;
  const chimeraOnMessage = input.onmidimessage;
  const dawPort = isLaunchkeyDaw(input.name);
  wrappedInputs.add(input);

  input.onmidimessage = function (this: MIDIInput, e: MIDIMessageEvent) {
    const d = e.data;
    if (!d || d.length < 2) return;
    const kind = d[0]! & 0xf0;
    const channel = d[0]! & 0x0f;
    const num = d[1]!;
    const val = d[2] ?? 0;
    const claimKey = `${input.id}\u0000${channel}\u0000${num}`;

    if (kind === 0xe0 && d.length >= 3 && offer({ kind: "bend", channel, number: 0, value: ((val << 7) + num - 8192) / 8192 })) return;
    if (kind === 0xd0 && offer({ kind: "pressure", channel, number: 0, value: num })) return;
    if (kind === 0xa0 && d.length >= 3 && offer({ kind: "keyPressure", channel, number: num, value: val })) return;
    if (kind === 0xb0 && d.length >= 3 && num !== 120 && num !== 123) {
      if (offer({ kind: "cc", channel, number: num, value: val }) || dawPort) return;
    }

    if ((kind === 0x90 || kind === 0x80) && d.length >= 3) {
      const velocity = kind === 0x80 ? 0 : val;
      const dawPad = dawPort && channel === 0
        ? num >= 96 && num <= 103 ? num - 96 : num >= 112 && num <= 119 ? 8 + (num - 112) : num === 104 || num === 105 ? num : undefined
        : undefined;
      if (velocity > 0) {
        if (offer({ kind: "note", channel, number: num, value: velocity, dawPad }) || dawPort) {
          claimedNotes.add(claimKey);
          return;
        }
      } else if (claimedNotes.delete(claimKey) || dawPort) {
        offer({ kind: "note", channel, number: num, value: 0, dawPad });
        return;
      }
      lastNoteChannel = channel;
    } else if (dawPort) {
      return; // Never let DAW handshake echoes trigger notes in @chimera/ui/midi.ts
    }

    chimeraOnMessage.call(this, e);
  };
}

function wrapAccess(a: MIDIAccess): void {
  syncMidiOutputs(a);
  a.inputs.forEach((input) => {
    if (input.state !== "disconnected") interceptInput(input);
  });
}

export async function connectMidi(h: ExtendedMidiHandlers): Promise<void> {
  outputsListener = h.outputs ?? null;
  await chimeraConnectMidi({
    noteOn: (note, velocity) => {
      if (h.noteOnWithChannel) h.noteOnWithChannel(note, velocity, lastNoteChannel);
      else h.noteOn(note, velocity);
    },
    noteOff: (note) => h.noteOff(note),
    inputs: (names) => h.inputs(names),
  });
  if (!midiSupported()) return;
  const a = await navigator.requestMIDIAccess({ sysex: false });
  activeAccess = a;
  const chimeraStateChange = a.onstatechange;
  a.onstatechange = function (this: MIDIAccess, ev: MIDIConnectionEvent) {
    chimeraStateChange?.call(this, ev);
    wrapAccess(a);
  };
  wrapAccess(a);
}

export function disconnectMidi(): void {
  claimedNotes.clear();
  releaseLaunchkeyOutputs();
  outputsListener = null;
  activeAccess = null;
  chimeraDisconnectMidi();
}

export const browserMidiDevicePort: MidiDevicePort = {
  supported: midiSupported,
  connect: connectMidi,
  disconnect: disconnectMidi,
  onControl: onMidiControl,
  sendOutput: sendMidiOutput,
  allNotesOff: allMidiNotesOff,
};
