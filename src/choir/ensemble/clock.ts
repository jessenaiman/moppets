import { get, post, rt, set, telemetryStore, type Status } from "./state.ts";

export function stopVisuals(): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rt.raf);
  telemetryStore.setState({ tele: null });
}

export function startTick(): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rt.raf);
  const loop = () => {
    rt.raf = requestAnimationFrame(loop);
    tick();
  };
  if (typeof requestAnimationFrame === "function") rt.raf = requestAnimationFrame(loop);
}

export function audibleFrame(): number {
  const st = get().status;
  if (st === "paused") return rt.resumeAt;
  const outputTime = rt.audioPort?.audibleContextSeconds() ?? null;
  if (!rt.pos || outputTime === null || !rt.session || !rt.pos.playing || rt.pos.buffering) {
    return Math.max(rt.playFromFrame, rt.highWaterFrame);
  }
  const frame = rt.pos.frame + outputTime * rt.session.sampleRate - rt.pos.contextFrame;
  const clamped = Math.max(rt.playFromFrame, Math.min(frame, rt.pos.frame + 2048));
  if (st === "playing") {
    rt.highWaterFrame = Math.max(rt.highWaterFrame, clamped);
    return rt.highWaterFrame;
  }
  return Math.max(rt.playFromFrame, rt.highWaterFrame, clamped);
}

export function tick(): void {
  const s = rt.session;
  if (!s) return;
  const st = get().status;
  if (st !== "playing" && st !== "paused") return;
  const frame = st === "paused" ? rt.resumeAt : audibleFrame();
  const tele = s.telemetry(s.indexOf(rt.soloId), Math.floor(frame / s.hop));
  if (tele) telemetryStore.setState({ id: rt.soloId, tele });
  const sec = frame / s.sampleRate;
  set({ time: sec });
  const loop = get().loopRange;
  if (st === "playing" && loop && sec >= loop.endSec) rt.seek(loop.startSec);
}

export function soloMixIndex(): number {
  return rt.session && get().soloMix ? rt.session.indexOf(rt.soloId) : -1;
}

export function syncEnsembleVoiceLevels(): void {
  if (!rt.session) return;
  post({ type: "voiceLevels", values: rt.session.levels() });
  const muteAll = rt.onScreenCastIds !== null && rt.onScreenCastIds.size === 0;
  post({ type: "gains", gains: muteAll ? rt.session.gains.map(() => 0) : rt.session.gains });
}

export function livePlaybackClock(): { timeSec: number; performing: boolean; status: Status } {
  if (rt.externalDriver) {
    const st = rt.externalDriver.getStatus();
    const timeSec = rt.externalDriver.getTime();
    return { timeSec, performing: st === "playing" || st === "buffering" || (st === "paused" && timeSec > 0.01), status: st };
  }
  const st = get().status;
  if (st === "playing") {
    return { timeSec: rt.session ? audibleFrame() / rt.session.sampleRate : get().time, performing: true, status: st };
  }
  if (st === "buffering") {
    const timeSec = get().time;
    return { timeSec, performing: timeSec > 0.01 || get().howPlaying === "live", status: st };
  }
  if (st === "paused") {
    const timeSec = get().time;
    return { timeSec, performing: timeSec > 0.01, status: st };
  }
  return { timeSec: 0, performing: false, status: st };
}
