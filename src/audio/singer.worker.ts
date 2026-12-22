/**
 * A Web Worker hosting one CHIMERA stem (`SingerCore` or `CueCore`): its own wasm engine instance
 * renders ahead of the shared timeline. Audio goes straight to the mixer worklet over a MessagePort;
 * telemetry goes to the main thread in batches. Supports zero-cost Worker pooling via `{ type: "reset" }`.
 */
import { CueCore, SingerCore, type EngineExports } from "../choir/singerCore.ts";
import type { FromSinger, MixerIn, ToSinger } from "../choir/audioPorts.ts";

export type { FromSinger, ToSinger };

const scope = self as unknown as {
  postMessage(m: FromSinger | { type: "reset-ack" }, t?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToSinger>) => void) | null;
};

const SEND_AHEAD = 2.2;
const TELE_BATCH = 12;
const SLICE_BUDGET_MS = 8;
const CATCHUP_SLICE_BUDGET_MS = 24;

// Zero-clamp macrotask scheduler inside the worker thread (avoids Chrome's 4 ms nested setTimeout clamp).
const tickChannel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
if (tickChannel) {
  tickChannel.port1.onmessage = () => {
    if (scheduled) work();
  };
}

let core: SingerCore | CueCore | null = null;
let pluck: Float32Array | null = null;
let port: MessagePort | null = null;
let voiceIndex = 0;
let frames = 0;
let hop = 800;
let sampleRate = 48000;
let paced = true;
let lookahead = 1.8;
let generation = 0;
let playhead = 0;
let sent = 0;
let renderMs = 0;
let scheduled = false;
let timerId: ReturnType<typeof setTimeout> | null = null;
let lastProgress = 0;

function rendered(): number {
  return core ? core.rendered : frames;
}

function resetState(): void {
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
  scheduled = false;
  if (core) {
    try {
      core.dispose();
    } catch {
      // ignore wasm cleanup errors
    }
    core = null;
  }
  pluck = null;
  if (port) {
    try {
      port.onmessage = null;
      port.close();
    } catch {
      // ignore closed port
    }
    port = null;
  }
  frames = 0;
  generation = 0;
  playhead = 0;
  sent = 0;
  renderMs = 0;
  lastProgress = 0;
}

function fail(err: unknown): void {
  scope.postMessage({ type: "error", voiceIndex, message: err instanceof Error ? err.message : String(err) });
}

function postTelemetry(force: boolean): void {
  if (!core || !core.tele) return;
  const done = Math.floor(core.rendered / hop);
  if (!force && done - core.telePosted < TELE_BATCH) return;
  if (done <= core.telePosted) return;
  const from = core.telePosted;
  const records = core.tele.slice(from * core.recordSize, done * core.recordSize);
  core.telePosted = done;
  scope.postMessage({ type: "telemetry", voiceIndex, recordSize: core.recordSize, from, records }, [records.buffer]);
}

function postProgress(force: boolean): void {
  const now = performance.now();
  if (!force && now - lastProgress < 120) return;
  lastProgress = now;
  const r = rendered();
  scope.postMessage({
    type: "progress",
    voiceIndex,
    rendered: r,
    frames,
    rtf: r > 0 ? renderMs / 1000 / (r / sampleRate) : 0,
  });
}

function pump(): void {
  const stem = core ? core.stem : pluck;
  if (!stem || !port) return;
  const limit = Math.min(rendered(), playhead + Math.round(SEND_AHEAD * sampleRate));
  while (limit - sent >= (limit >= frames ? 1 : 2048) && sent < limit) {
    const n = Math.min(4096, limit - sent);
    const pcm = stem.slice(sent, sent + n);
    const m: MixerIn = { type: "chunk", voice: voiceIndex, generation, frame: sent, pcm };
    port.postMessage(m, [pcm.buffer]);
    sent += n;
  }
}

function work(): void {
  scheduled = false;
  timerId = null;
  try {
    if (!port) return;
    if (core && core.rendered < frames) {
      const target = paced ? Math.min(frames, playhead + Math.round(lookahead * sampleRate)) : frames;
      const t0 = performance.now();
      let did = 0;
      const budgetMs = core.rendered < playhead ? CATCHUP_SLICE_BUDGET_MS : SLICE_BUDGET_MS;
      // Resting hops cost ~0.0005 ms (zero WASM DSP), so a time-sliced loop fast-forwards
      // silent singers past lookahead in a single tick instead of yielding every 12 hops!
      while (core.rendered < target) {
        const stepFrames = core.step();
        if (stepFrames <= 0) break;
        did += stepFrames;
        if (performance.now() - t0 >= budgetMs) break;
      }
      if (did) renderMs += performance.now() - t0;
      postTelemetry(core.rendered >= frames);
    }
    pump();
    postProgress(rendered() >= frames);
    if (core && core.rendered < frames && (!paced || core.rendered < playhead + Math.round(lookahead * sampleRate))) {
      schedule();
    }
  } catch (err) {
    fail(err);
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  if (tickChannel) {
    tickChannel.port2.postMessage(null);
  } else {
    timerId = setTimeout(work, 0);
  }
}

scope.onmessage = (e: MessageEvent<ToSinger>) => {
  const m = e.data;
  try {
    switch (m.type) {
      case "reset":
        resetState();
        scope.postMessage({ type: "reset-ack" });
        break;
      case "init": {
        resetState();
        port = m.port;
        voiceIndex = m.voiceIndex;
        paced = m.paced;
        lookahead = m.lookahead;
        port.onmessage = (ev: MessageEvent<{ playhead: number }>) => {
          playhead = ev.data.playhead;
          schedule();
        };
        if (m.config) {
          const x = new WebAssembly.Instance(m.module!, {}).exports as unknown as EngineExports;
          core = new SingerCore(x, m.config);
          frames = m.config.frames;
          hop = m.config.hop;
          sampleRate = m.config.sampleRate;
        } else if (m.cue) {
          const x = new WebAssembly.Instance(m.module!, {}).exports as unknown as EngineExports;
          core = new CueCore(x, m.cue);
          frames = m.cue.frames;
          hop = m.cue.hop;
          sampleRate = m.cue.sampleRate;
        } else {
          pluck = m.pluck!;
          frames = pluck.length;
          sampleRate = m.sampleRate ?? 48000;
        }
        schedule();
        break;
      }
      case "pace":
        paced = m.paced;
        schedule();
        break;
      case "seek":
        generation = m.generation;
        playhead = m.frame;
        sent = m.frame;
        schedule();
        break;
      case "source":
        if (core instanceof SingerCore) core.setSource(m.values);
        break;
      case "character":
        if (core instanceof SingerCore) core.setCharacter(m.artic);
        break;
      case "stem": {
        const stem = core ? core.stem : pluck;
        if (!stem) break;
        const pcm = stem.slice(0, rendered());
        scope.postMessage({ type: "stem", voiceIndex, pcm }, [pcm.buffer]);
        break;
      }
    }
  } catch (err) {
    fail(err);
  }
};
