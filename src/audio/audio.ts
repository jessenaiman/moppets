/**
 * The Moppets' audio (`S-19`):
 *  - iOS silent-switch bypass via `preferPlaybackSession()` (`navigator.audioSession.type = "playback"`)
 *  - Gesture-synchronous `ctx.resume()` before async worklet loading + one-shot `pointerdown`/`keydown` auto-resume
 *  - Sustained render-load monitor (`> 90%` over 2 s after 2 s warm-up) that automatically rebuilds the
 *    `AudioContext` from `48000 Hz` down to `32000 Hz` (`~40%` less vocal-tract CPU) matching CHIMERA `AudioEngine.ts`.
 */
import { preferPlaybackSession } from "@chimera/audio/session.ts";
import { create } from "zustand";
import { g2p } from "./g2p.ts";

export const FULL_RATE = 48000;
export const LIGHT_RATE = 32000;
const OVERLOADED = 0.9;
const KEEPING_UP = 0.6;
const AVERAGE_S = 2;
const MOST = 1.5;
const RESUME_WAIT_MS = 3000;
const WARM_UP_MS = 2000;

export interface AppAudio {
  started: boolean;
  starting: boolean;
  error: string;
  volume: number;
  sampleRate: number;
  light: boolean;
  overloaded: boolean;
  start: () => Promise<void>;
  setVolume: (v: number) => void;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let liveAnalyser: AnalyserNode | null = null;
let analyserBuf: Float32Array<ArrayBuffer> | null = null;
let recordDest: MediaStreamAudioDestinationNode | null = null;
let starting: Promise<void> | null = null;

let builtAt = 0;
let loadAt = 0;
let slowLoad = 0;
let rebuilding = false;
let triedLighter = false;
const rebuiltListeners = new Set<() => void>();

async function buildAudioGraph(
  rate: number,
  getState: () => AppAudio,
  setState: (partial: Partial<AppAudio>) => void,
): Promise<void> {
  if (typeof window === "undefined" || !window.isSecureContext || typeof AudioWorkletNode === "undefined") {
    throw new Error(
      `No sound here: browsers only allow the voices on localhost or HTTPS, and this page is ${typeof location !== "undefined" ? location.origin : "headless"}. Open it as http://localhost:${typeof location !== "undefined" ? location.port || "80" : "80"}/ on this computer, or over HTTPS (for example \`tailscale serve\`) from another device.`,
    );
  }

  preferPlaybackSession();
  const nextCtx = new AudioContext({ latencyHint: "interactive", sampleRate: rate });
  // Kick off resume() synchronously while the user gesture is active on the call stack (required by iOS Safari).
  const resumed = nextCtx.resume().catch(() => {});

  const nextMaster = nextCtx.createGain();
  nextMaster.gain.value = getState().volume;
  nextMaster.connect(nextCtx.destination);

  const nextAnalyser = nextCtx.createAnalyser();
  nextAnalyser.fftSize = 256;
  nextMaster.connect(nextAnalyser);

  let nextRecordDest: MediaStreamAudioDestinationNode | null = null;
  if (typeof nextCtx.createMediaStreamDestination === "function") {
    nextRecordDest = nextCtx.createMediaStreamDestination();
    nextMaster.connect(nextRecordDest);
  }

  const oldCtx = ctx;
  ctx = nextCtx;
  master = nextMaster;
  liveAnalyser = nextAnalyser;
  analyserBuf = new Float32Array(nextAnalyser.fftSize);
  recordDest = nextRecordDest;
  builtAt = loadAt = performance.now();
  slowLoad = 0;
  if (oldCtx) void oldCtx.close().catch(() => {});

  const autoResume = () => void nextCtx.resume().catch(() => {});
  for (const ev of ["pointerdown", "keydown"] as const) {
    window.addEventListener(ev, autoResume, { once: true, capture: true });
  }

  await Promise.race([
    resumed.then(() => nextCtx.resume().catch(() => {})),
    new Promise<void>((r) => setTimeout(r, RESUME_WAIT_MS)),
  ]);

  setState({
    started: nextCtx.state === "running",
    starting: false,
    error: nextCtx.state === "running" ? "" : "Audio context suspended — click Sing again.",
    sampleRate: nextCtx.sampleRate,
    light: nextCtx.sampleRate <= LIGHT_RATE,
    overloaded: false,
  });
}

async function rebuildLighter(): Promise<void> {
  rebuilding = triedLighter = true;
  try {
    await buildAudioGraph(LIGHT_RATE, useAudio.getState, useAudio.setState);
  } catch (e) {
    console.error("audio: couldn't rebuild at 32 kHz:", e);
    return;
  } finally {
    rebuilding = false;
  }
  console.warn(`audio: sustained render load > 90% at ${FULL_RATE} Hz — switched AudioContext to ${ctx?.sampleRate ?? LIGHT_RATE} Hz`);
  useAudio.setState({ light: true, overloaded: false, sampleRate: ctx?.sampleRate ?? LIGHT_RATE });
  for (const cb of rebuiltListeners) cb();
}

function watchLoad(load: number): void {
  if (!Number.isFinite(load) || !ctx) return;
  const t = performance.now();
  const dt = Math.min(0.1, Math.max(0, (t - loadAt) / 1000));
  loadAt = t;
  if (t - builtAt < WARM_UP_MS || rebuilding) return;
  slowLoad += ((Math.min(MOST, Math.max(0, load)) - slowLoad) * dt) / AVERAGE_S;
  const curRate = ctx.sampleRate || FULL_RATE;
  if (slowLoad > OVERLOADED && curRate > LIGHT_RATE && !triedLighter) {
    void rebuildLighter();
  } else if (slowLoad > OVERLOADED) {
    if (!useAudio.getState().overloaded) useAudio.setState({ overloaded: true });
  } else if (slowLoad < KEEPING_UP) {
    if (useAudio.getState().overloaded) useAudio.setState({ overloaded: false });
  }
}

export const useAudio = create<AppAudio>((set, get) => ({
  started: false,
  starting: false,
  error: "",
  volume: 1,
  sampleRate: FULL_RATE,
  light: false,
  overloaded: false,
  start: () => {
    preferPlaybackSession();
    if (ctx) {
      if (ctx.state === "running") {
        if (!get().started) set({ started: true, starting: false, sampleRate: ctx.sampleRate });
        return Promise.resolve();
      }
      // Resume synchronously inside the user gesture; bound wait so a blocked autoplay
      // context never deadlocks ensemble.play() permanently in "preparing".
      const activeCtx = ctx;
      const p = activeCtx.resume().catch(() => {});
      return Promise.race([
        p.then(() => activeCtx.resume().catch(() => {})),
        new Promise<void>((r) => setTimeout(r, RESUME_WAIT_MS)),
      ]).then(() => {
        set({
          started: activeCtx.state === "running",
          starting: false,
          error: activeCtx.state === "running" ? "" : "Audio context suspended — click Sing again.",
          sampleRate: activeCtx.sampleRate ?? FULL_RATE,
        });
      });
    }
    return (starting ??= (async () => {
      set({ starting: true, error: "" });
      try {
        await buildAudioGraph(FULL_RATE, get, set);
        void g2p.load();
      } catch (e) {
        set({ starting: false, error: e instanceof Error ? e.message : String(e) });
        throw e;
      }
    })().finally(() => {
      starting = null;
    }));
  },
  setVolume: (v) => {
    set({ volume: v });
    if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  },
}));

export const audio = {
  get ctx(): AudioContext | null {
    return ctx;
  },
  get sampleRate(): number {
    return ctx?.sampleRate ?? useAudio.getState().sampleRate;
  },
  /** Report worklet/mixer render load (`0..1+`) so sustained >90% load triggers 48->32 kHz relief. */
  noteLoad(load: number): void {
    watchLoad(load);
  },
  /** Subscribe to automatic `48 kHz -> 32 kHz` AudioContext rebuilds so worklets re-attach cleanly. */
  onRebuilt(cb: () => void): () => void {
    rebuiltListeners.add(cb);
    return () => {
      rebuiltListeners.delete(cb);
    };
  },
  /** Shared live output stream from `master` for CHIMERA `MediaRecorder` clip capture (`recordClip.ts`). */
  recordStream(): MediaStream | null {
    return recordDest?.stream ?? null;
  },
  /** Read real-time linear peak level (0..1) from the master WebAudio output (no fake sine animation). */
  readLiveLevel(): number {
    if (!liveAnalyser || !analyserBuf || !ctx || ctx.state !== "running") return 0;
    liveAnalyser.getFloatTimeDomainData(analyserBuf);
    let pk = 0;
    for (let i = 0; i < analyserBuf.length; i++) {
      const a = Math.abs(analyserBuf[i]!);
      if (a > pk) pk = a;
    }
    return Math.min(1, pk);
  },
  /** Play `mix` through the single master GainNode. */
  connect(mix: AudioNode): void {
    if (!master) throw new Error("audio not started");
    mix.connect(master);
  },
  /** Single master GainNode destination (for `WorkletSynthesizer.connect(...)`). */
  destination(): AudioNode {
    if (!master) throw new Error("audio not started");
    return master;
  },
};
