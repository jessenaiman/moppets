import type { MidiOutputInfo } from "../../choir/midiDevicePort.ts";

export const isLaunchkeyDaw = (name: string | null | undefined): boolean =>
  /launchkey/i.test(name ?? "") && /daw|incontrol|midi\s*2|midi(?:in|out)2/i.test(name ?? "");

const dawPadNote = (i: number) => (i < 8 ? 96 + i : 112 + i - 8);

let padColors: number[] = [];
const dawOutputs = new Map<string, MIDIOutput>();
export const musicalOutputs = new Map<string, MIDIOutput>();
let outputsListener: ((ports: MidiOutputInfo[]) => void) | null = null;

export const setOutputsListener = (fn: ((ports: MidiOutputInfo[]) => void) | null) => { outputsListener = fn; };

function notifyMusicalOutputs(): void {
  if (!outputsListener) return;
  const list: MidiOutputInfo[] = [];
  for (const [id, port] of musicalOutputs) if (port.state !== "disconnected") list.push({ id, name: port.name || `MIDI Out ${id}` });
  outputsListener(list);
}

export function syncMidiOutputs(a: MIDIAccess): void {
  const liveMusicalIds = new Set<string>();
  for (const port of a.outputs.values()) {
    if (port.state === "disconnected") { dawOutputs.delete(port.id); musicalOutputs.delete(port.id); continue; }
    if (isLaunchkeyDaw(port.name)) {
      if (dawOutputs.has(port.id)) continue;
      dawOutputs.set(port.id, port);
      try {
        port.send([0x9f, 12, 127]);
        port.send([0xbf, 3, 2]);
        port.send([0xbf, 9, 1]);
        padColors.forEach((c, i) => port.send([0x90, dawPadNote(i), c]));
      } catch { dawOutputs.delete(port.id); }
      continue;
    }
    musicalOutputs.set(port.id, port);
    liveMusicalIds.add(port.id);
  }
  for (const id of musicalOutputs.keys()) if (!liveMusicalIds.has(id)) musicalOutputs.delete(id);
  notifyMusicalOutputs();
}

export function releaseLaunchkeyOutputs(allNotesOff: (id: string) => void): void {
  for (const id of musicalOutputs.keys()) allNotesOff(id);
  musicalOutputs.clear();
  for (const port of dawOutputs.values()) {
    if (port.state !== "disconnected") { try { port.send([0x9f, 12, 0]); } catch { /* ignore */ } }
  }
  dawOutputs.clear();
  notifyMusicalOutputs();
}
