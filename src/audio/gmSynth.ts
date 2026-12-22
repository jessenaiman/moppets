/**
 * Built-in Browser Standard General MIDI SoundFont Synthesizer (`moppet-choir-k5r.3`).
 *
 * Uses maintained `spessasynth_lib` (`WorkletSynthesizer` running in a WebAudio `AudioWorklet`)
 * with `GeneralUserGS.sf3` attached directly to `useAudio`'s single shared `AudioContext`
 * (`audio.connectBand`). Zero custom JS DSP synths; zero fake CHIMERA vocal-tract instruments.
 */
import { WorkletSynthesizer } from "spessasynth_lib";
import spessaProcessorUrl from "spessasynth_lib/dist/spessasynth_processor.min.js?url";
import { audio, useAudio } from "./audio.ts";

export const BUILTIN_GM_OUTPUT_ID = "builtin-gm";
export const BUILTIN_GM_SOUNDFONT_URL = "/soundfonts/GeneralUserGS.sf3";

export interface GmInstrumentOption {
  readonly id: string;
  readonly label: string;
  readonly program: number;
  readonly channel: number;
  readonly isDrums?: boolean;
}

/** Studio 404 Band Instruments + Core General MIDI Palette for live keyboard & Score playback. */
export const GM_INSTRUMENT_PRESETS: readonly GmInstrumentOption[] = [
  { id: "epiano", label: "Clacker · Electric Piano (GM 5)", program: 4, channel: 11 },
  { id: "clav", label: "Clacker · Clavinet (GM 8)", program: 7, channel: 11 },
  { id: "bass", label: "Gruff · Electric Bass (GM 34)", program: 33, channel: 10 },
  { id: "synth-bass", label: "Gruff · Synth Bass (GM 39)", program: 38, channel: 10 },
  { id: "guitar", label: "Fuzz · Overdriven Guitar (GM 30)", program: 29, channel: 12 },
  { id: "clean-gtr", label: "Fuzz · Clean Jazz Guitar (GM 27)", program: 26, channel: 12 },
  { id: "lead-synth", label: "Zap · Square Lead Synth (GM 81)", program: 80, channel: 13 },
  { id: "saw-synth", label: "Zap · Sawtooth Lead (GM 82)", program: 81, channel: 13 },
  { id: "xylophone", label: "Moonbell · Xylophone (GM 14)", program: 13, channel: 14 },
  { id: "vibraphone", label: "Moonbell · Vibraphone (GM 12)", program: 11, channel: 14 },
  { id: "piano", label: "Acoustic Grand Piano (GM 1)", program: 0, channel: 0 },
  { id: "organ", label: "Drawbar Organ (GM 17)", program: 16, channel: 0 },
  { id: "strings", label: "String Ensemble (GM 49)", program: 48, channel: 0 },
  { id: "brass", label: "Brass Section (GM 62)", program: 61, channel: 0 },
  { id: "drums", label: "Click · Standard Drum Kit (Ch 10)", program: 0, channel: 9, isDrums: true },
] as const;

let soundBankBufferPromise: Promise<ArrayBuffer> | null = null;
let activeSynth: WorkletSynthesizer | null = null;
let activeSynthCtx: AudioContext | null = null;
let synthInitPromise: Promise<WorkletSynthesizer | null> | null = null;
const latestPrograms = new Map<number, number>();
const pendingMessages: Array<{ bytes: number[]; targetPerfMs: number }> = [];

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

function fetchSoundBankBuffer(): Promise<ArrayBuffer> {
  if (!soundBankBufferPromise) {
    soundBankBufferPromise = fetch(BUILTIN_GM_SOUNDFONT_URL)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to fetch GM SoundFont ${BUILTIN_GM_SOUNDFONT_URL} (${res.status})`);
        }
        return res.arrayBuffer();
      })
      .catch((err) => {
        soundBankBufferPromise = null;
        throw err;
      });
  }
  return soundBankBufferPromise;
}

// Pre-fetch the 8 MB GeneralUserGS.sf3 SoundFont on browser idle so first Sing / MIDI key press has zero network wait.
if (typeof window !== "undefined" && typeof fetch === "function") {
  const prefetch = () => {
    void fetchSoundBankBuffer().catch(() => undefined);
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(prefetch, { timeout: 1800 });
  } else {
    setTimeout(prefetch, 600);
  }
}

audio.onRebuilt(() => {
  if (activeSynth) {
    try {
      activeSynth.stopAll(true);
      activeSynth.destroy();
    } catch {
      // ignore closed context
    }
  }
  activeSynth = null;
  activeSynthCtx = null;
  synthInitPromise = null;
});

export async function ensureGmSynth(): Promise<WorkletSynthesizer | null> {
  if (typeof window === "undefined") return null;
  if (!audio.ctx) {
    await useAudio.getState().start();
  }
  const ctx = audio.ctx;
  if (!ctx) return null;

  if (activeSynth && activeSynthCtx === ctx) {
    return activeSynth;
  }
  if (synthInitPromise && activeSynthCtx === ctx) {
    return synthInitPromise;
  }

  activeSynthCtx = ctx;
  synthInitPromise = (async () => {
    try {
      const [sfontBuf] = await Promise.all([
        fetchSoundBankBuffer(),
        ctx.audioWorklet.addModule(spessaProcessorUrl),
      ]);
      if (audio.ctx !== ctx) return null;

      const synth = new WorkletSynthesizer(ctx);
      synth.connect(audio.destination());
      await synth.soundBankManager.addSoundBank(sfontBuf.slice(0), "main");
      await synth.isReady;
      if (audio.ctx !== ctx) {
        synth.destroy();
        return null;
      }

      // Restore any program assignments received while warming up.
      for (const [ch, prog] of latestPrograms) {
        if (ch !== 9) synth.programChange(ch, prog);
      }

      activeSynth = synth;

      if (pendingMessages.length > 0) {
        const queued = pendingMessages.splice(0, pendingMessages.length);
        const nowPerfMs = performance.now();
        const baseNow = synth.currentTime;
        for (const item of queued) {
          const offsetSec = Math.max(0, (item.targetPerfMs - nowPerfMs) / 1000);
          synth.sendMessage(item.bytes, 0, { time: baseNow + offsetSec });
        }
      }

      return synth;
    } catch (err) {
      console.error("[gmSynth] Failed to initialize spessasynth_lib WorkletSynthesizer:", err);
      if (activeSynthCtx === ctx) {
        activeSynth = null;
        activeSynthCtx = null;
      }
      return null;
    } finally {
      synthInitPromise = null;
    }
  })();

  return synthInitPromise;
}

export function isGmSynthReady(): boolean {
  return Boolean(activeSynth && activeSynthCtx === audio.ctx);
}

/**
 * Send raw Standard MIDI message bytes (`Note On/Off`, `Program Change`, `Pitch Bend`, `CC`)
 * to the built-in `spessasynth_lib` AudioWorklet with sample-accurate `AudioContext` timing.
 */
export function sendGmMidiBytes(data: readonly number[], deltaSec = 0): void {
  if (!data.length) return;
  const status = data[0]! & 0xf0;
  const ch = data[0]! & 0x0f;
  if (status === 0xc0 && data.length >= 2 && ch !== 9) {
    latestPrograms.set(ch, data[1]! & 0x7f);
  }

  if (activeSynth && activeSynthCtx === audio.ctx) {
    const targetTime = activeSynth.currentTime + Math.max(0, deltaSec);
    activeSynth.sendMessage(data, 0, { time: targetTime });
    return;
  }

  // Queue short burst while worklet finishes warming up so Bar 1 notes keep relative offsets.
  if (pendingMessages.length < 256) {
    pendingMessages.push({
      bytes: [...data],
      targetPerfMs: performance.now() + Math.max(0, deltaSec) * 1000,
    });
  }
  void ensureGmSynth();
}

export function gmAllNotesOff(force = true): void {
  pendingMessages.length = 0;
  heldLiveNotes.clear();
  if (activeSynth && activeSynthCtx === audio.ctx) {
    try {
      activeSynth.stopAll(force);
    } catch {
      // ignore
    }
  }
}

export function gmProgramChange(channel: number, program: number): void {
  const ch = channel & 0x0f;
  const prog = Math.max(0, Math.min(127, program & 0x7f));
  if (ch !== 9) latestPrograms.set(ch, prog);
  if (activeSynth && activeSynthCtx === audio.ctx) {
    if (ch !== 9) activeSynth.programChange(ch, prog);
    return;
  }
  void ensureGmSynth();
}

/**
 * Ordered live keyboard GM Note-On / Note-Off:
 * - Never drops a cold-start key tap while `GeneralUserGS.sf3` is initializing.
 * - Never leaves a stuck hanging note if `noteOff` fires before `ensureGmSynth()` resolves.
 */
export function gmLiveNoteOn(
  channel: number,
  program: number,
  isDrums: boolean,
  midi: number,
  velocity = 100,
): void {
  const ch = (isDrums ? 9 : channel) & 0x0f;
  const prog = Math.max(0, Math.min(127, program & 0x7f));
  const note = Math.max(0, Math.min(127, Math.round(midi)));
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  const key = `${ch}:${note}`;

  if (ch !== 9) latestPrograms.set(ch, prog);

  if (activeSynth && activeSynthCtx === audio.ctx) {
    if (ch !== 9) activeSynth.programChange(ch, prog);
    activeSynth.noteOn(ch, note, vel);
    heldLiveNotes.set(key, {
      channel: ch,
      program: prog,
      isDrums,
      midi: note,
      velocity: vel,
      downAtMs: performance.now(),
      releasedAfterMs: null,
      triggeredOnSynth: true,
    });
    return;
  }

  const entry: HeldLiveGmNote = {
    channel: ch,
    program: prog,
    isDrums,
    midi: note,
    velocity: vel,
    downAtMs: performance.now(),
    releasedAfterMs: null,
    triggeredOnSynth: false,
  };
  heldLiveNotes.set(key, entry);

  void ensureGmSynth().then((synth) => {
    if (!synth || heldLiveNotes.get(key) !== entry) return;
    if (ch !== 9) synth.programChange(ch, prog);
    if (entry.releasedAfterMs !== null) {
      heldLiveNotes.delete(key);
      const durSec = Math.max(0.18, Math.min(2.0, entry.releasedAfterMs / 1000));
      const t0 = synth.currentTime;
      synth.noteOn(ch, note, vel, { time: t0 });
      synth.noteOff(ch, note, { time: t0 + durSec });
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

  if (entry && !entry.triggeredOnSynth) {
    entry.releasedAfterMs = Math.max(120, performance.now() - entry.downAtMs);
    return;
  }

  heldLiveNotes.delete(key);
  if (activeSynth && activeSynthCtx === audio.ctx) {
    activeSynth.noteOff(ch, note);
  }
}

export function gmNoteOn(channel: number, midi: number, velocity = 100): void {
  const ch = channel & 0x0f;
  const prog = latestPrograms.get(ch) ?? 0;
  gmLiveNoteOn(ch, prog, ch === 9, midi, velocity);
}

export function gmNoteOff(channel: number, midi: number): void {
  gmLiveNoteOff(channel, midi);
}

/** Audition a single General MIDI note (e.g. when dragging or step-editing a Band/Drum note in Score). */
export async function auditionGmNote(
  channel: number,
  program: number,
  midi: number,
  durationMs = 300,
  velocity = 98,
): Promise<void> {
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
