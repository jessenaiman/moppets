import { ensureGmSynth, getActiveGmSynth, latestPrograms, pendingMessages } from "./runtime.ts";

interface HeldLiveGmNote {
  readonly channel: number;
  readonly program: number;
  readonly isDrums: boolean;
  readonly midi: number;
  readonly velocity: number;
  readonly downAtMs: number;
  releasedAfterMs: number | null;
  triggeredOnSynth: boolean;
}

const heldLiveNotes = new Map<string, HeldLiveGmNote>();

export function sendGmMidiBytes(data: readonly number[], deltaSec = 0): void {
  if (!data.length) return;
  const status = data[0]! & 0xf0;
  const ch = data[0]! & 0x0f;
  if (status === 0xc0 && data.length >= 2 && ch !== 9) latestPrograms.set(ch, data[1]! & 0x7f);
  const synth = getActiveGmSynth();
  if (synth) {
    synth.sendMessage(data, 0, { time: synth.currentTime + Math.max(0, deltaSec) });
    return;
  }
  if (pendingMessages.length < 256) {
    pendingMessages.push({ bytes: [...data], targetPerfMs: performance.now() + Math.max(0, deltaSec) * 1000 });
  }
  void ensureGmSynth();
}

export function gmAllNotesOff(force = true): void {
  pendingMessages.length = 0;
  heldLiveNotes.clear();
  const synth = getActiveGmSynth();
  if (synth) { try { synth.stopAll(force); } catch { /* ignore */ } }
}

export function gmLiveNoteOn(channel: number, program: number, isDrums: boolean, midi: number, velocity = 100): void {
  const ch = (isDrums ? 9 : channel) & 0x0f;
  const prog = Math.max(0, Math.min(127, program & 0x7f));
  const note = Math.max(0, Math.min(127, Math.round(midi)));
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  const key = `${ch}:${note}`;
  if (ch !== 9) latestPrograms.set(ch, prog);
  const active = getActiveGmSynth();
  if (active) {
    if (ch !== 9) active.programChange(ch, prog);
    active.noteOn(ch, note, vel);
    heldLiveNotes.set(key, { channel: ch, program: prog, isDrums, midi: note, velocity: vel, downAtMs: performance.now(), releasedAfterMs: null, triggeredOnSynth: true });
    return;
  }
  const entry: HeldLiveGmNote = { channel: ch, program: prog, isDrums, midi: note, velocity: vel, downAtMs: performance.now(), releasedAfterMs: null, triggeredOnSynth: false };
  heldLiveNotes.set(key, entry);
  void ensureGmSynth().then((synth) => {
    if (!synth || heldLiveNotes.get(key) !== entry) return;
    if (ch !== 9) synth.programChange(ch, prog);
    if (entry.releasedAfterMs !== null) {
      heldLiveNotes.delete(key);
      const t0 = synth.currentTime;
      synth.noteOn(ch, note, vel, { time: t0 });
      synth.noteOff(ch, note, { time: t0 + Math.max(0.18, Math.min(2.0, entry.releasedAfterMs / 1000)) });
    } else {
      entry.triggeredOnSynth = true;
      synth.noteOn(ch, note, vel);
    }
  });
}

export function gmLiveNoteOff(channel: number, midi: number): void {
  const ch = channel & 0x0f;
  const note = Math.max(0, Math.min(127, Math.round(midi)));
  const key = `${ch}:${note}`;
  const entry = heldLiveNotes.get(key);
  if (entry && !entry.triggeredOnSynth) { entry.releasedAfterMs = Math.max(120, performance.now() - entry.downAtMs); return; }
  heldLiveNotes.delete(key);
  getActiveGmSynth()?.noteOff(ch, note);
}

export async function auditionGmNote(channel: number, program: number, midi: number, durationMs = 300, velocity = 98): Promise<void> {
  const synth = await ensureGmSynth();
  if (!synth) return;
  const ch = channel & 0x0f;
  const note = Math.max(0, Math.min(127, Math.round(midi)));
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  if (ch !== 9) {
    const prog = Math.max(0, Math.min(127, Math.round(program)));
    latestPrograms.set(ch, prog);
    synth.programChange(ch, prog);
  }
  const t0 = synth.currentTime;
  synth.noteOn(ch, note, vel, { time: t0 });
  synth.noteOff(ch, note, { time: t0 + Math.max(0.06, durationMs / 1000) });
}
