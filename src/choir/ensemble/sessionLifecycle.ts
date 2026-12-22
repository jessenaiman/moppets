import { getG2pLoader } from "../chimera.ts";
import type { Piece } from "../music.ts";
import { setLiveVocalTiming } from "../vocalTiming.ts";
import { stopVisuals } from "./clock.ts";
import { loadRecordedStems } from "./recordedStems.ts";
import { EnsembleSession } from "./session.ts";
import { post, rt, set } from "./state.ts";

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

export function cancelSession(): void {
  rt.playToken++;
  disposeSession();
  set({ status: "idle", time: 0, progress: 0, message: "Rendering cancelled. Nothing is playing.", howPlaying: null, loopRange: null });
}

export async function prepareAudioAndLexicons(
  target: Piece,
  start: () => Promise<void>,
  token: number,
  ensureMixerFn: () => Promise<void>,
): Promise<boolean> {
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
    await ensureMixerFn();
  } catch (error) {
    if (token === rt.playToken) set({ status: "idle", message: `Could not start the mixer: ${error instanceof Error ? error.message : String(error)}` });
    return false;
  }
  return token === rt.playToken;
}

export async function createFreshSession(requested: Piece, sr: number, token: number): Promise<boolean> {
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
