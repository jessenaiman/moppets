import { WorkletSynthesizer } from "spessasynth_lib";
import spessaProcessorUrl from "spessasynth_lib/dist/spessasynth_processor.min.js?url";
import { audio, useAudio } from "../audio.ts";
import { BUILTIN_GM_SOUNDFONT_URL } from "./presets.ts";

let soundBankBufferPromise: Promise<ArrayBuffer> | null = null;
let activeSynth: WorkletSynthesizer | null = null;
let activeSynthCtx: AudioContext | null = null;
let synthInitPromise: Promise<WorkletSynthesizer | null> | null = null;
export const latestPrograms = new Map<number, number>();
export const pendingMessages: Array<{ bytes: number[]; targetPerfMs: number }> = [];

export function getActiveGmSynth(): WorkletSynthesizer | null {
  return activeSynth && activeSynthCtx === audio.ctx ? activeSynth : null;
}

function fetchSoundBankBuffer(): Promise<ArrayBuffer> {
  if (!soundBankBufferPromise) {
    soundBankBufferPromise = fetch(BUILTIN_GM_SOUNDFONT_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch GM SoundFont ${BUILTIN_GM_SOUNDFONT_URL} (${res.status})`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        soundBankBufferPromise = null;
        throw err;
      });
  }
  return soundBankBufferPromise;
}

if (typeof window !== "undefined" && typeof fetch === "function") {
  const prefetch = () => void fetchSoundBankBuffer().catch(() => undefined);
  if (typeof requestIdleCallback === "function") requestIdleCallback(prefetch, { timeout: 1800 });
  else setTimeout(prefetch, 600);
}

audio.onRebuilt(() => {
  if (activeSynth) {
    try { activeSynth.stopAll(true); activeSynth.destroy(); } catch { /* ignore closed context */ }
  }
  activeSynth = null;
  activeSynthCtx = null;
  synthInitPromise = null;
});

async function initSynthOnContext(ctx: AudioContext): Promise<WorkletSynthesizer | null> {
  try {
    const [sfontBuf] = await Promise.all([fetchSoundBankBuffer(), ctx.audioWorklet.addModule(spessaProcessorUrl)]);
    if (audio.ctx !== ctx) return null;
    const synth = new WorkletSynthesizer(ctx);
    synth.connect(audio.destination());
    await synth.soundBankManager.addSoundBank(sfontBuf.slice(0), "main");
    await synth.isReady;
    if (audio.ctx !== ctx) { synth.destroy(); return null; }
    for (const [ch, prog] of latestPrograms) if (ch !== 9) synth.programChange(ch, prog);
    activeSynth = synth;
    const queued = pendingMessages.splice(0, pendingMessages.length);
    const nowPerfMs = performance.now();
    const baseNow = synth.currentTime;
    for (const item of queued) synth.sendMessage(item.bytes, 0, { time: baseNow + Math.max(0, (item.targetPerfMs - nowPerfMs) / 1000) });
    return synth;
  } catch (err) {
    console.error("[gmSynth] Failed to initialize spessasynth_lib WorkletSynthesizer:", err);
    if (activeSynthCtx === ctx) { activeSynth = null; activeSynthCtx = null; }
    return null;
  } finally {
    synthInitPromise = null;
  }
}

export async function ensureGmSynth(): Promise<WorkletSynthesizer | null> {
  if (typeof window === "undefined") return null;
  if (!audio.ctx) await useAudio.getState().start();
  const ctx = audio.ctx;
  if (!ctx) return null;
  if (activeSynth && activeSynthCtx === ctx) return activeSynth;
  if (synthInitPromise && activeSynthCtx === ctx) return synthInitPromise;
  activeSynthCtx = ctx;
  synthInitPromise = initSynthOnContext(ctx);
  return synthInitPromise;
}
