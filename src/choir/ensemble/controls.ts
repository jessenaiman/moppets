import type { ToSinger } from "../audioPorts.ts";
import { setLiveVocalTiming } from "../vocalTiming.ts";
import type { MoppetArtic, MoppetSource } from "../voices.ts";
import { soloMixIndex, tick } from "./clock.ts";
import { loadRecordedStems } from "./recordedStems.ts";
import { EnsembleSession } from "./session.ts";
import { get, post, rt, set, type LoopRange } from "./state.ts";
import { beginPlaying, disposeSession, ensureMixer } from "./transport.ts";

function canRebuildStatus(st: string): boolean {
  return st === "playing" || st === "buffering" || st === "paused" || st === "preparing";
}

function applyRebuiltSession(s: EnsembleSession, resumeSec: number, wasPaused: boolean, savedLoop: LoopRange | null): void {
  rt.session = s;
  setLiveVocalTiming(s.vocalTiming);
  const resumeFrame = Math.min(s.frames, Math.round(resumeSec * s.sampleRate));
  rt.resumeAt = resumeFrame;
  rt.playFromFrame = resumeFrame;
  rt.highWaterFrame = resumeFrame;
  set({ duration: s.frames / s.sampleRate, progress: 0, vocalTiming: s.vocalTiming, loopRange: savedLoop });
  if (wasPaused) set({ status: "paused", time: resumeFrame / s.sampleRate, message: "Paused." });
  else beginPlaying(resumeFrame);
}

export async function rebuildSession(start: () => Promise<void>): Promise<void> {
  if (rt.externalDriver || !rt.piece || !canRebuildStatus(get().status)) return;
  const resumeSec = Math.max(0, get().time);
  const wasPaused = get().status === "paused";
  const savedLoop = get().loopRange;
  const token = ++rt.playToken;
  disposeSession();
  set({ status: "preparing", time: resumeSec, loopRange: savedLoop, message: "Switching audio to 32 kHz…" });
  try {
    await start();
    if (token !== rt.playToken || !rt.piece) return;
    if (!rt.audioPort?.isRunning()) {
      set({ status: "paused", time: resumeSec, loopRange: savedLoop, message: "Audio switched to 32 kHz — press Play to continue." });
      return;
    }
    await ensureMixer();
    if (token !== rt.playToken || !rt.piece) return;
    const requested = rt.piece;
    const voices = rt.voicesProvider();
    const recordedStems = await loadRecordedStems(requested, voices, rt.audioPort.sampleRate());
    if (token !== rt.playToken || rt.piece !== requested) return;
    applyRebuiltSession(new EnsembleSession(requested, voices, rt.audioPort.sampleRate(), true, true, recordedStems), resumeSec, wasPaused, savedLoop);
  } catch (error) {
    if (token !== rt.playToken) return;
    set({ status: "paused", time: resumeSec, loopRange: savedLoop, message: `Audio rebuild paused: ${error instanceof Error ? error.message : String(error)}` });
  }
}

export function setSoloMix(on: boolean): void {
  set({ soloMix: on });
  if (rt.session) post({ type: "soloMix", voice: soloMixIndex() });
}

export function setLoopRange(range: LoopRange | null): void {
  set({ loopRange: range });
}

export function inspect(id: string): void {
  rt.soloId = id;
  if (rt.session) {
    post({ type: "solo", voice: Math.max(0, rt.session.indexOf(id)) });
    post({ type: "soloMix", voice: soloMixIndex() });
  }
  tick();
}

export function editVoice(id: string, edit: { source?: Partial<MoppetSource>; artic?: MoppetArtic; rerender?: boolean }): void {
  const i = rt.session?.singers.findIndex((s) => s.voice?.id === id) ?? -1;
  if (i < 0 || !rt.session) return;
  const s = rt.session.singers[i];
  if (edit.source) s.worker.postMessage({ type: "source", values: edit.source } satisfies ToSinger);
  if (edit.artic) s.worker.postMessage({ type: "character", artic: edit.artic } satisfies ToSinger);
  s.edited = true;
}
