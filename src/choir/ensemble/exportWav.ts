import type { ToSinger } from "../audioPorts.ts";
import { bandFor } from "../band.ts";
import { getG2pLoader } from "../chimera.ts";
import { mixStems, wavBytes } from "../mix.ts";
import type { Piece } from "../music.ts";
import { setLiveVocalTiming, type VocalTiming } from "../vocalTiming.ts";
import { voiceLevel } from "../voiceLevels.ts";
import type { MoppetVoice } from "../voices.ts";
import { loadRecordedStems } from "./recordedStems.ts";
import { EnsembleSession } from "./session.ts";
import { get, rt, set } from "./state.ts";
import { disposeSession, sessionFresh } from "./transport.ts";

interface CachedDryMix {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sampleRate: number;
  readonly peak: number;
  readonly limited: number;
  readonly nonFinite: number;
  readonly durationSec: number;
  readonly vocalTiming: VocalTiming;
}

const dryMixCache = new Map<string, CachedDryMix>();
const MAX_DRY_CACHE = 4;

function dryMixCacheKey(p: Piece, vs: MoppetVoice[]): string {
  const trackKey = p.tracks.map((t) => `${t.id}:${t.events.length}:${voiceLevel(t.id).toFixed(2)}`).join(",");
  const voiceKey = vs.map((v) => `${v.id}:${v.size}:${v.level}`).join(",");
  return `${p.title}|${p.bpm}|${p.beats}|${bandFor(p) ?? ""}|${trackKey}|${voiceKey}`;
}

function toResult(hit: CachedDryMix) {
  return {
    bytes: wavBytes(hit.left, hit.sampleRate, hit.right),
    left: hit.left,
    right: hit.right,
    sampleRate: hit.sampleRate,
    peak: hit.peak,
    limited: hit.limited,
    nonFinite: hit.nonFinite,
    durationSec: hit.durationSec,
    vocalTiming: hit.vocalTiming,
  };
}

function storeCache(key: string, entry: CachedDryMix): void {
  dryMixCache.set(key, entry);
  while (dryMixCache.size > MAX_DRY_CACHE) {
    const oldest = dryMixCache.keys().next().value;
    if (oldest !== undefined) dryMixCache.delete(oldest);
  }
}

async function prepareOfflineSession(requested: Piece, voices: MoppetVoice[]): Promise<EnsembleSession> {
  const sampleRate = rt.audioPort?.sampleRate() ?? 48000;
  if (!rt.session || !sessionFresh()) {
    disposeSession();
    const token = rt.playToken;
    const recordedStems = await loadRecordedStems(requested, voices, sampleRate);
    if (rt.piece !== requested || token !== rt.playToken) throw new Error("Performance changed during vocal export");
    rt.session = new EnsembleSession(requested, voices, sampleRate, false, false, recordedStems);
    setLiveVocalTiming(rt.session.vocalTiming);
    set({ duration: rt.session.frames / rt.session.sampleRate, progress: 0, status: "rendering", vocalTiming: rt.session.vocalTiming });
  } else {
    for (const s of rt.session.singers) s.worker.postMessage({ type: "pace", paced: false } satisfies ToSinger);
  }
  return rt.session;
}

async function waitForRenderAndCollect(s: EnsembleSession, token: number): Promise<Float32Array[]> {
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (token !== rt.exportToken || rt.session !== s) return reject(new Error("cancelled"));
      if (s.singers.every((v) => v.rendered >= v.frames)) return resolve();
      set({ message: `Rendering the WAV ${Math.round(get().progress * 100)} %…` });
      setTimeout(check, 60);
    };
    check();
  });
  return new Promise<Float32Array[]>((resolve) => {
    const out: Float32Array[] = [];
    let n = 0;
    rt.pendingStems = {
      deliver: (i, pcm) => {
        out[i] = pcm;
        if (++n === s.singers.length) {
          rt.pendingStems = null;
          resolve(out);
        }
      },
    };
    for (const v of s.singers) v.worker.postMessage({ type: "stem" } satisfies ToSinger);
  });
}

function normalizeSoloStem(s: EnsembleSession, stems: Float32Array[], only: number) {
  const stem = stems[only];
  let peak = 0;
  for (let i = 0; i < stem.length; i++) peak = Math.max(peak, Math.abs(stem[i]));
  const level = s.levels()[only] ?? 1;
  const g = peak > 0 ? (level * 0.75) / peak : 1;
  const samples = new Float32Array(stem.length);
  for (let i = 0; i < stem.length; i++) samples[i] = stem[i] * g;
  return {
    bytes: wavBytes(samples, s.sampleRate),
    left: samples,
    right: samples,
    sampleRate: s.sampleRate,
    peak,
    limited: 0,
    nonFinite: 0,
    durationSec: s.frames / s.sampleRate,
    vocalTiming: s.vocalTiming,
  };
}

export async function exportWav(_start?: () => Promise<void>, only?: number, skipCache = false) {
  await getG2pLoader().ensureLyricsLexicons(rt.piece ?? undefined);
  if (!rt.piece) throw new Error("no piece");
  const requested = rt.piece;
  const voices = rt.voicesProvider();
  const cacheKey = dryMixCacheKey(requested, voices);
  if (only === undefined && !skipCache) {
    const hit = dryMixCache.get(cacheKey);
    if (hit) {
      dryMixCache.delete(cacheKey);
      dryMixCache.set(cacheKey, hit);
      return toResult(hit);
    }
  }
  const s = await prepareOfflineSession(requested, voices);
  const token = ++rt.exportToken;
  let stems: Float32Array[];
  try {
    stems = await waitForRenderAndCollect(s, token);
  } finally {
    if (get().status === "rendering" && token === rt.exportToken) set({ status: "idle", message: "" });
  }
  if (only !== undefined) return normalizeSoloStem(s, stems, only);
  const { left, right, limited, peak, nonFinite } = mixStems(stems, s.gains, s.frames, s.piece.tracks.length, s.sampleRate, s.section, s.levels());
  const entry: CachedDryMix = { left, right, sampleRate: s.sampleRate, peak, limited, nonFinite, durationSec: s.frames / s.sampleRate, vocalTiming: s.vocalTiming };
  storeCache(cacheKey, entry);
  return toResult(entry);
}
