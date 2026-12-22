import type { Piece } from "../music.ts";
import { beatSeconds, LEAD_IN, pieceSeconds } from "../plan.ts";
import { hopFor, midiToHz } from "../singerCore.ts";
import {
  createVocalTeleBuffer,
  VOCAL_TIMING_STRIDE,
  VT_F0,
  VT_JAW,
  VT_LABIODENTAL,
  VT_LIP_WIDTH,
  VT_MOUTH_PRESSURE,
  VT_OPEN,
  VT_RMS,
  VT_ROUND,
  VT_VISEME,
  VT_VOICING,
} from "../vocalTiming.ts";
import type { MoppetVoice } from "../voices.ts";
import { rt } from "./state.ts";

export interface RecordedStemBundle {
  readonly stems: ReadonlyMap<string, Float32Array>;
  readonly timings: ReadonlyMap<string, Float32Array>;
}

const decodedClipCache = new Map<string, Float32Array>();

function measureWindow(pcm: Float32Array, start: number, end: number): { rms: number; zcr: number } {
  let sumSq = 0;
  let zc = 0;
  let prev = pcm[start]!;
  for (let i = start; i < end; i++) {
    const s = pcm[i]!;
    sumSq += s * s;
    if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) zc++;
    prev = s;
  }
  const n = end - start;
  return { rms: Math.sqrt(sumSq / n), zcr: zc / n };
}

function buildRecordedVocalTiming(
  pcm: Float32Array,
  hop: number,
  hopCount: number,
  voice: MoppetVoice,
): Float32Array {
  const buf = createVocalTeleBuffer(hopCount);
  const f0Base = midiToHz((voice.register[0] + 1) | 0);
  let smoothOpen = 0;
  let smoothJaw = 0;
  for (let h = 0; h < hopCount; h++) {
    const start = h * hop;
    const end = Math.min(pcm.length, start + hop);
    if (start >= end) continue;
    const { rms, zcr } = measureWindow(pcm, start, end);
    const active = rms >= 0.008;
    const env = active ? Math.min(1, Math.pow(rms * 6.5, 0.72)) : 0;
    const fricative = zcr > 0.16 ? Math.min(1, (zcr - 0.16) * 4.5) : 0;
    const targetOpen = active ? Math.min(1, env * (1 - 0.48 * fricative)) : 0;
    const targetJaw = active ? Math.min(1, env * (0.85 - 0.35 * fricative)) : 0;
    smoothOpen += (targetOpen - smoothOpen) * (targetOpen > smoothOpen ? 0.65 : 0.42);
    smoothJaw += (targetJaw - smoothJaw) * (targetJaw > smoothJaw ? 0.6 : 0.38);
    const dst = h * VOCAL_TIMING_STRIDE;
    buf[dst + VT_RMS] = rms;
    buf[dst + VT_OPEN] = smoothOpen;
    buf[dst + VT_JAW] = smoothJaw;
    buf[dst + VT_ROUND] = active && fricative < 0.35 ? Math.min(0.65, smoothOpen * 0.55) : 0.08;
    buf[dst + VT_LIP_WIDTH] = active ? Math.min(0.92, 0.48 + fricative * 0.38) : 0.5;
    buf[dst + VT_LABIODENTAL] = active && zcr > 0.2 ? Math.min(0.75, (zcr - 0.2) * 3.5) : 0;
    buf[dst + VT_MOUTH_PRESSURE] = active ? Math.min(1, env * 0.95) : 0;
    buf[dst + VT_VOICING] = active ? Math.max(0.2, env * (1 - 0.5 * fricative)) : 0;
    buf[dst + VT_F0] = active ? f0Base : 0;
    buf[dst + VT_VISEME] = !active ? 0 : fricative > 0.45 ? 6 : smoothOpen > 0.5 ? 4 : smoothOpen > 0.22 ? 2 : 1;
  }
  return buf;
}

function mixClipIntoStem(
  stem: Float32Array,
  clip: Float32Array,
  startFrame: number,
  fadeSamples: number,
): void {
  const copyLen = Math.min(clip.length, Math.max(0, stem.length - startFrame));
  for (let i = 0; i < copyLen; i++) {
    let g = 1;
    if (i < fadeSamples) g = i / fadeSamples;
    else if (copyLen - i <= fadeSamples) g = (copyLen - i) / fadeSamples;
    stem[startFrame + i]! += clip[i]! * g;
  }
}

export async function loadRecordedStems(
  targetPiece: Piece,
  voices: MoppetVoice[],
  sampleRate: number,
): Promise<RecordedStemBundle | null> {
  const decode = rt.audioPort?.decodeAudioUrl;
  if (!decode) return null;
  const recordedTracks = targetPiece.tracks.filter(
    (t) => t.events.length > 0 && t.events.every((e) => typeof e.audioUrl === "string" && e.audioUrl.length > 0),
  );
  if (!recordedTracks.length) return null;

  const uniqueUrls = [...new Set(recordedTracks.flatMap((t) => t.events.map((e) => e.audioUrl!)))];
  await Promise.all(
    uniqueUrls.map(async (url) => {
      const key = `${sampleRate}|${url}`;
      if (decodedClipCache.has(key)) return;
      decodedClipCache.set(key, await decode(url, sampleRate));
    }),
  );

  const frames = Math.ceil(pieceSeconds(targetPiece) * sampleRate);
  const hop = hopFor(sampleRate);
  const hopCount = Math.ceil(frames / hop);
  const bs = beatSeconds(targetPiece);
  const fadeSamples = Math.max(1, Math.round(0.004 * sampleRate));
  const stems = new Map<string, Float32Array>();
  const timings = new Map<string, Float32Array>();
  for (const track of recordedTracks) {
    const stem = new Float32Array(frames);
    for (const ev of track.events) {
      const clip = decodedClipCache.get(`${sampleRate}|${ev.audioUrl!}`);
      if (!clip) continue;
      mixClipIntoStem(stem, clip, Math.max(0, Math.round((LEAD_IN + ev.beat * bs) * sampleRate)), fadeSamples);
    }
    const voice = voices.find((v) => v.id === track.id) ?? voices[0]!;
    stems.set(track.id, stem);
    timings.set(track.id, buildRecordedVocalTiming(stem, hop, hopCount, voice));
  }
  return { stems, timings };
}
