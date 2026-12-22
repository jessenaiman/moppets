import type { MixerOut, ToSinger } from "../audioPorts.ts";
import { getG2pLoader } from "../chimera.ts";
import type { Piece } from "../music.ts";
import { pieceSeconds } from "../plan.ts";
import { setLiveVocalTiming } from "../vocalTiming.ts";
import { audibleFrame, soloMixIndex, startTick, stopVisuals } from "./clock.ts";
import { loadRecordedStems } from "./recordedStems.ts";
import { EnsembleSession } from "./session.ts";
import { get, post, rt, set } from "./state.ts";

export function disposeSession(): void {
  stopVisuals();
  post({ type: "clear", generation: ++rt.generation });
  rt.session?.dispose();
  rt.session = null;
  rt.pos = null;
  rt.resumeAt = 0;
  rt.playFromFrame = 0;
  rt.highWaterFrame = 0;
  setLiveVocalTiming(undefined);
  set({ vocalTiming: undefined });
}

export function sessionFresh(): boolean {
  return !!rt.session && !rt.session.singers.some((s) => s.edited);
}

function finishPlaying(frame: number): void {
  const loop = get().loopRange;
  if (loop && rt.session) {
    const startFrame = Math.max(0, Math.min(rt.session.frames, Math.round(loop.startSec * rt.session.sampleRate)));
    rt.resumeAt = startFrame;
    set({ time: startFrame / rt.session.sampleRate });
    beginPlaying(startFrame);
    return;
  }
  stopVisuals();
  set({ status: "ended", time: frame / (rt.session?.sampleRate ?? 48000), message: "The workshop is awake.", howPlaying: null });
}

function onMixer(m: MixerOut): void {
  if (m.generation !== rt.generation) return;
  if (m.type === "pos") {
    rt.pos = m;
    set({ underruns: m.underruns, peak: m.peak, limited: m.limited });
    if (get().status === "buffering" && !m.buffering && m.playing) {
      const hasRecorded = Boolean(rt.session?.hasRecordedStems);
      set({ status: "playing", message: hasRecorded ? "Voicebox whispers · live mix." : "CHIMERA vocals · live mix." });
    } else if (get().status === "playing" && m.buffering) {
      const holdSec = rt.session ? Math.max(get().time, rt.highWaterFrame / rt.session.sampleRate) : get().time;
      set({ status: "buffering", time: holdSec, message: "Waiting for the singers…" });
    }
  } else if (m.type === "ended" && rt.session) {
    finishPlaying(m.frame);
  }
}

export async function ensureMixer(): Promise<void> {
  if (!rt.audioPort) throw new Error("Ensemble audio port not configured");
  await rt.audioPort.ensureMixer(onMixer, pause);
}

export function beginPlaying(frame: number): void {
  const s = rt.session;
  if (!s) return;
  if (!rt.audioPort?.isRunning()) {
    rt.resumeAt = frame;
    rt.playFromFrame = frame;
    rt.highWaterFrame = frame;
    set({ status: "paused", time: frame / s.sampleRate, howPlaying: "live", message: "Audio was interrupted. Press Play to resume." });
    return;
  }
  rt.playFromFrame = frame;
  rt.highWaterFrame = frame;
  rt.pos = null;
  rt.generation++;
  const muteAll = rt.onScreenCastIds !== null && rt.onScreenCastIds.size === 0;
  post({ type: "gains", gains: muteAll ? s.gains.map(() => 0) : s.gains });
  post({ type: "voiceLevels", values: s.levels() });
  post({ type: "solo", voice: Math.max(0, s.indexOf(rt.soloId)) });
  post({ type: "soloMix", voice: soloMixIndex() });
  post({ type: "play", generation: rt.generation, frame });
  for (const singer of s.singers) {
    singer.worker.postMessage({ type: "seek", frame, generation: rt.generation } satisfies ToSinger);
    singer.worker.postMessage({ type: "pace", paced: true } satisfies ToSinger);
  }
  startTick();
  set({ status: "buffering", time: frame / s.sampleRate, howPlaying: "live", message: "Waiting for the singers…", progress: get().progress });
}

export function loadPiece(next: Piece): void {
  rt.playToken++;
  disposeSession();
  rt.piece = next;
  set({ status: "idle", time: 0, duration: 0, progress: 0, message: "", howPlaying: null, underruns: 0, rtf: 0, peak: 0, limited: 0, loopRange: null });
}

async function resumePaused(start: () => Promise<void>): Promise<void> {
  const pausedSession = rt.session;
  try {
    await start();
  } catch (error) {
    if (rt.session === pausedSession && get().status === "paused") {
      set({ message: `Could not resume audio: ${error instanceof Error ? error.message : String(error)}` });
    }
    return;
  }
  if (rt.session === pausedSession && get().status === "paused") beginPlaying(rt.resumeAt);
}

async function prepareAudioAndLexicons(target: Piece, start: () => Promise<void>, token: number): Promise<boolean> {
  try {
    await start();
  } catch (e) {
    if (token === rt.playToken) set({ status: "idle", message: e instanceof Error ? e.message : String(e) });
    return false;
  }
  try {
    await getG2pLoader().ensureLyricsLexicons(target);
  } catch (e) {
    if (token === rt.playToken) set({ status: "idle", message: `Could not load the pronunciation dictionary: ${e instanceof Error ? e.message : String(e)}` });
    return false;
  }
  if (token !== rt.playToken) return false;
  if (!rt.audioPort?.isRunning()) {
    set({ status: "idle", message: "Audio could not start." });
    return false;
  }
  try {
    await ensureMixer();
  } catch (error) {
    if (token === rt.playToken) set({ status: "idle", message: `Could not start the mixer: ${error instanceof Error ? error.message : String(error)}` });
    return false;
  }
  return token === rt.playToken;
}

export async function play(start: () => Promise<void>, startSec = 0): Promise<void> {
  if (rt.externalDriver) {
    const st = rt.externalDriver.getStatus();
    if (st === "playing" || st === "buffering") rt.externalDriver.pause();
    else rt.externalDriver.play(startSec > 0 ? startSec : undefined);
    return;
  }
  const st = get().status;
  if (!rt.piece || st === "preparing" || st === "rendering" || st === "buffering") return;
  if (st === "playing") return pause();
  if (st === "paused" && rt.session) return resumePaused(start);
  const token = ++rt.playToken;
  set({ status: "preparing", time: startSec, message: "Waking the singers…" });
  if (!(await prepareAudioAndLexicons(rt.piece, start, token))) return;
  if (rt.onScreenCastIds !== null && rt.onScreenCastIds.size === 0) {
    set({ status: "idle", message: "No performer on screen — audio muted." });
    return;
  }
  const sr = rt.audioPort!.sampleRate();
  if (!sessionFresh() || !rt.session?.connectToMixer || rt.session.sampleRate !== sr) {
    if (!(await createFreshSession(rt.piece, sr, token))) return;
  }
  beginPlaying(Math.min(rt.session!.frames, Math.round(get().time * rt.session!.sampleRate)));
}

async function createFreshSession(requested: Piece, sr: number, token: number): Promise<boolean> {
  disposeSession();
  try {
    const voices = rt.voicesProvider();
    const recordedStems = await loadRecordedStems(requested, voices, sr);
    if (token !== rt.playToken || rt.piece !== requested) return false;
    rt.session = new EnsembleSession(requested, voices, sr, true, true, recordedStems);
  } catch (error) {
    if (token !== rt.playToken) return false;
    rt.session = null;
    set({ status: "idle", message: `Could not prepare the vocal: ${error instanceof Error ? error.message : String(error)}` });
    return false;
  }
  setLiveVocalTiming(rt.session.vocalTiming);
  set({ duration: rt.session.frames / rt.session.sampleRate, progress: 0, vocalTiming: rt.session.vocalTiming });
  return true;
}

export function pause(): void {
  if (rt.externalDriver) return rt.externalDriver.pause();
  const st = get().status;
  if (st === "preparing") {
    rt.playToken++;
    set({ status: "idle", message: "" });
    return;
  }
  if (st !== "playing" && st !== "buffering") return;
  const s = rt.session;
  const time = get().time;
  if (s) {
    rt.resumeAt = Math.floor(st === "buffering" ? time * s.sampleRate : audibleFrame());
    rt.highWaterFrame = rt.resumeAt;
  }
  post({ type: "pause" });
  set({ status: "paused", message: "Paused.", time: s ? rt.resumeAt / s.sampleRate : time });
}

export function stop(): void {
  if (rt.externalDriver) {
    rt.externalDriver.stop();
  } else {
    rt.playToken++;
    post({ type: "pause" });
    stopVisuals();
    rt.resumeAt = 0;
    rt.playFromFrame = 0;
    rt.highWaterFrame = 0;
  }
  set({ status: "idle", time: 0, message: "", howPlaying: null, loopRange: null });
}

function cancel(): void {
  rt.playToken++;
  disposeSession();
  set({ status: "idle", time: 0, progress: 0, message: "Rendering cancelled. Nothing is playing.", howPlaying: null, loopRange: null });
}

export function seek(seconds: number): void {
  if (rt.externalDriver) {
    const maxSec = Math.max(rt.piece ? pieceSeconds(rt.piece) : 0, rt.externalDriver.getDuration());
    const clamped = Math.max(0, maxSec > 0 ? Math.min(maxSec, seconds) : seconds);
    rt.externalDriver.seek(clamped);
    set({ time: clamped });
    return;
  }
  if (!rt.piece) return;
  const time = Math.max(0, Math.min(pieceSeconds(rt.piece), seconds));
  if (!rt.session || get().status === "preparing") {
    rt.resumeAt = 0;
    rt.playFromFrame = 0;
    rt.highWaterFrame = 0;
    set({ time });
    return;
  }
  const frame = Math.min(rt.session.frames, Math.round(time * rt.session.sampleRate));
  rt.resumeAt = frame;
  rt.playFromFrame = frame;
  rt.highWaterFrame = frame;
  set({ time: frame / rt.session.sampleRate });
  const st = get().status;
  if (st === "playing" || st === "buffering") beginPlaying(frame);
}

rt.fail = (message: string) => {
  cancel();
  set({ status: "idle", message: `Could not sing: ${message}` });
};
rt.seek = seek;
