import { beatAccent, drumPad, HUM_DOWN, HUM_FROM } from "../band.ts";
import type { LiveWorkletHandle, ToLive } from "../audioPorts.ts";
import { BEAT_HIT_LEN, HUM_LEN, HUM_TAG } from "./types.ts";

export interface BeatHum {
  midi: number;
  pitch: number;
  accent: number;
}

function sendHum(arm: () => Promise<LiveWorkletHandle | null>, hum: BeatHum): void {
  void arm()
    .then((handle) => {
      if (!handle) return;
      handle.postMessage({ type: "release", tag: HUM_TAG });
      handle.postMessage({ type: "beatHit", id: "m", note: hum.pitch, accent: hum.accent, length: HUM_LEN, tag: HUM_TAG });
    })
    .catch(() => undefined);
}

export function handleBeatboxKey(
  midi: number,
  velocity: number,
  on: boolean,
  hasVoice: boolean,
  hums: BeatHum[],
  arm: () => Promise<LiveWorkletHandle | null>,
  post: (msg: ToLive) => void,
): { sound: string | null; nextHums: BeatHum[] } {
  const accent = beatAccent(velocity);
  if (midi < HUM_FROM) {
    if (!on) return { sound: null, nextHums: hums };
    const id = drumPad(midi);
    if (!id) return { sound: null, nextHums: hums };
    if (hasVoice) {
      void arm()
        .then((handle) => handle?.postMessage({ type: "beatHit", id, accent, length: BEAT_HIT_LEN }))
        .catch(() => undefined);
    }
    return { sound: id, nextHums: hums };
  }
  const pitch = midi - HUM_DOWN;
  const prevTop = hums[hums.length - 1]?.midi;
  const nextHums = hums.filter((h) => h.midi !== midi);
  if (on) {
    const hum: BeatHum = { midi, pitch, accent };
    nextHums.push(hum);
    if (hasVoice) sendHum(arm, hum);
    return { sound: "m", nextHums };
  }
  const nowTop = nextHums[nextHums.length - 1];
  if (nowTop && nowTop.midi !== prevTop && hasVoice) sendHum(arm, nowTop);
  else if (!nowTop && prevTop !== undefined) post({ type: "release", tag: HUM_TAG });
  return { sound: "m", nextHums };
}
