import { voiceLevel } from "./voiceLevels.ts";
/**
 * The choir on one audio timeline (`S-9` / `S-10`): pure domain session & transport orchestration.
 * Worker and AudioWorklet plumbing are injected via `EnsembleAudioPort` (`src/audio/choirAudioAdapters.ts`).
 */
import { beatReady, chimeraModule, getG2pLoader, parseBeat } from "./chimera.ts";
import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import type {
  EnsembleAudioPort,
  FromSinger,
  MixerIn,
  MixerOut,
  SingerWorkerHandle,
  ToSinger,
} from "./audioPorts.ts";
import { beatSeconds, LEAD_IN, pieceSeconds, planTrack } from "./plan.ts";
import { midiToHz, hopFor, TELE, TELE_HEADER, type CueConfig, type SingerConfig } from "./singerCore.ts";
import { createStateBox } from "./stateBox.ts";

import { extraStems, mixStems, pieceGains, wavBytes, type GainSection } from "./mix.ts";
import { bandFor } from "./band.ts";
import { planMidiChannelStems } from "./midiChannels.ts";
import { poseFromRecord, SILENT_POSE, type Pose } from "./pose.ts";
import { MIX_LEVEL, type MoppetArtic, type MoppetSource, type MoppetVoice } from "./voices.ts";
import { canonicalCastId } from "./voiceColors.ts";
import type { Piece } from "./music.ts";
import {
  createVocalTeleBuffer,
  setLiveVocalTiming,
  VOCAL_TIMING_STRIDE,
  vocalLevelAt,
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
  type VocalTiming,
} from "./vocalTiming.ts";

export type Status = "idle" | "preparing" | "rendering" | "buffering" | "playing" | "paused" | "ended";

export interface EnsembleState {
  status: Status;
  time: number;
  duration: number;
  /** 0..1 of the whole score rendered */
  progress: number;
  message: string;
  howPlaying: "live" | null;
  underruns: number;
  /** worst worker's seconds of CPU per second of audio */
  rtf: number;
  peak: number;
  limited: number;
  soloMix: boolean;
  loopRange: { startSec: number; endSec: number; label: string } | null;
  vocalTiming?: VocalTiming;
}

/**
 * The playing singer's latest telemetry (CHIMERA's snapshot: airway pressure and flow, the folds,
 * the articulators), at the moment now sounding; null when nothing plays.
 */
export const telemetryStore = createStateBox<{ id: string; tele: TelemetryMessage | null }>(() => ({
  id: "",
  tele: null,
}));

export const ensembleStore = createStateBox<EnsembleState>(() => ({
  status: "idle",
  time: 0,
  duration: 0,
  progress: 0,
  message: "",
  howPlaying: null,
  underruns: 0,
  rtf: 0,
  peak: 0,
  limited: 0,
  soloMix: false,
  loopRange: null,
}));

/** How far ahead of the playhead live mode renders: prevents startup underruns while keeping controls responsive. */
const LOOKAHEAD = 1.8;
type Singer = {
  nativeTele?: Float32Array;
  worker: SingerWorkerHandle;
  voice: MoppetVoice | null;
  index: number;
  rendered: number;
  frames: number;
  rtf: number;
  tele: Float32Array | null;
  recordSize: number;
  nArtic: number;
  nPh: number;
  nOr: number;
  nScope: number;
  edited: boolean;
};

const set = ensembleStore.setState;
const get = ensembleStore.getState;

let audioPort: EnsembleAudioPort | null = null;
let soloId = "neon";
let session: Session | null = null;
let generation = 0;
let pos: Extract<MixerOut, { type: "pos" }> | null = null;
let raf = 0;
let workersAlive = 0;
let sessionsMade = 0;
let onScreenCastIds: ReadonlySet<string> | null = null;

export function configureEnsemble(port: EnsembleAudioPort): void {
  audioPort = port;
}

const post = (m: MixerIn, t: Transferable[] = []) => audioPort?.postMixer(m, t);

/**
 * Restrict live ensemble vocal output strictly to cast IDs visible on-screen (`null` disables the
 * gate when not actively gating stage performance).
 */
export function setOnScreenCastIds(ids: ReadonlySet<string> | null): void {
  if (ids === null) {
    onScreenCastIds = null;
  } else {
    const normalized = new Set<string>();
    for (const id of ids) {
      const canon = canonicalCastId(id);
      if (canon) normalized.add(canon);
    }
    onScreenCastIds = normalized;
  }
  syncEnsembleVoiceLevels();
}

export function getOnScreenCastIds(): ReadonlySet<string> | null {
  return onScreenCastIds;
}

export function syncEnsembleVoiceLevels(): void {
  if (!session) return;
  post({ type: "voiceLevels", values: session.levels() });
  const muteAll = onScreenCastIds !== null && onScreenCastIds.size === 0;
  post({ type: "gains", gains: muteAll ? session.gains.map(() => 0) : session.gains });
}

async function ensureMixer(): Promise<void> {
  if (!audioPort) throw new Error("Ensemble audio port not configured");
  await audioPort.ensureMixer(onMixer, pause);
}

export function setPerformanceVolume(_value: number): void {
  // Master volume lives in src/audio/audio.ts (single clean GainNode).
}

function onMixer(m: MixerOut): void {
  if (m.generation !== generation) return;
  if (m.type === "pos") {
    pos = m;
    set({ underruns: m.underruns, peak: m.peak, limited: m.limited });
    if (get().status === "buffering" && !m.buffering && m.playing) {
      const hasRecorded = Boolean(session?.hasRecordedStems);
      set({ status: "playing", message: hasRecorded ? "Voicebox whispers · live mix." : "CHIMERA vocals · live mix." });
    } else if (get().status === "playing" && m.buffering) {
      const holdSec = session ? Math.max(get().time, highWaterFrame / session.sampleRate) : get().time;
      set({ status: "buffering", time: holdSec, message: "Waiting for the singers…" });
    }
  } else if (m.type === "ended" && session) {
    finishPlaying(m.frame);
  }
}

interface RecordedStemBundle {
  readonly stems: ReadonlyMap<string, Float32Array>;
  readonly timings: ReadonlyMap<string, Float32Array>;
}

const decodedClipCache = new Map<string, Float32Array>();

/** Compute 60 Hz lip-sync & mouth articulator telemetry from a decoded Voicebox whisper PCM stem. */
function buildRecordedVocalTiming(
  pcm: Float32Array,
  sampleRate: number,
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
    const rms = Math.sqrt(sumSq / n);
    const zcr = zc / n; // higher zcr (~0.18+) = whisper fricative (/s sh f/), lower = open vowel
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

/** Pre-fetch and decode any Voicebox audio clips attached to spoken skit tracks on the single AudioContext. */
async function loadRecordedStems(
  targetPiece: Piece,
  voices: MoppetVoice[],
  sampleRate: number,
): Promise<RecordedStemBundle | null> {
  if (!audioPort?.decodeAudioUrl) return null;
  const recordedTracks = targetPiece.tracks.filter(
    (t) => t.events.length > 0 && t.events.every((e) => typeof e.audioUrl === "string" && e.audioUrl.length > 0),
  );
  if (!recordedTracks.length) return null;

  const uniqueUrls = [...new Set(recordedTracks.flatMap((t) => t.events.map((e) => e.audioUrl!)))];
  await Promise.all(
    uniqueUrls.map(async (url) => {
      const key = `${sampleRate}|${url}`;
      if (decodedClipCache.has(key)) return;
      const pcm = await audioPort!.decodeAudioUrl!(url, sampleRate);
      decodedClipCache.set(key, pcm);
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
      const startFrame = Math.max(0, Math.round((LEAD_IN + ev.beat * bs) * sampleRate));
      const copyLen = Math.min(clip.length, Math.max(0, frames - startFrame));
      for (let i = 0; i < copyLen; i++) {
        let g = 1;
        if (i < fadeSamples) g = i / fadeSamples;
        else if (copyLen - i <= fadeSamples) g = (copyLen - i) / fadeSamples;
        stem[startFrame + i]! += clip[i]! * g;
      }
    }
    const voice = voices.find((v) => v.id === track.id) ?? voices[0]!;
    stems.set(track.id, stem);
    timings.set(track.id, buildRecordedVocalTiming(stem, sampleRate, hop, hopCount, voice));
  }
  return { stems, timings };
}

class Session {
  readonly frames: number;
  readonly sampleRate: number;
  readonly hop: number;
  readonly vocalTiming: VocalTiming;
  readonly singers: Singer[] = [];
  readonly gains: number[];
  readonly hasRecordedStems: boolean;
  section: GainSection | undefined;
  planError: string | null = null;

  constructor(
    readonly piece: Piece,
    readonly voices: MoppetVoice[],
    sampleRate: number,
    paced: boolean,
    readonly connectToMixer = true,
    recordedStems: RecordedStemBundle | null = null,
  ) {
    sessionsMade++;
    this.sampleRate = sampleRate;
    this.frames = Math.ceil(pieceSeconds(piece) * this.sampleRate);
    this.hop = hopFor(this.sampleRate);
    this.hasRecordedStems = Boolean(recordedStems && recordedStems.stems.size > 0);
    const hopCount = Math.ceil(this.frames / this.hop);
    this.vocalTiming = {
      framesPerSecond: this.sampleRate / this.hop,
      hops: hopCount,
      tracks: {},
    };
    const needWasm =
      piece.tracks.some((t) => t.events.length > 0 && !recordedStems?.stems.has(t.id)) ||
      extraStems(piece).length > 0;
    const module = needWasm ? chimeraModule() : null;
    const ports: MessagePort[] = [];
    const ends: number[] = [];
    const spawn = (i: number, cfg: SingerConfig | null, voice: MoppetVoice | null, pluck?: Float32Array, cue?: CueConfig) => {
      if (!audioPort) throw new Error("Ensemble audio port not configured");
      const worker = audioPort.spawnSinger(
        (data) => this.onSinger(data),
        (msg) => fail(`Singer ${voice?.name ?? "channel"}: ${msg}`),
      );
      workersAlive++;
      const channel = new MessageChannel();
      ports.push(channel.port1);
      const init: ToSinger = { type: "init", module: cfg || cue ? module : null, port: channel.port2, voiceIndex: i, config: cfg, cue, pluck, sampleRate: this.sampleRate, paced, lookahead: LOOKAHEAD };
      worker.postMessage(init, pluck ? [channel.port2, pluck.buffer] : [channel.port2]);
      const s: Singer = { worker, voice, index: i, rendered: 0, frames: this.frames, rtf: 0, tele: null, recordSize: 0, nArtic: 0, nPh: 0, nOr: 0, nScope: 0, edited: false };
      this.singers.push(s);
      ends.push(this.frames);
    };
    const attachStemTiming = (s: Singer, voiceId: string) => {
      const track = createVocalTeleBuffer(hopCount);
      s.nativeTele = track;
      this.vocalTiming.tracks[voiceId] = track;
    };

    const plans = piece.tracks.map((track) =>
      !track.events.length || recordedStems?.stems.has(track.id)
        ? null
        : planTrack(track, piece, voices.find((v) => v.id === track.id)!),
    );
    piece.tracks.forEach((track, i) => {
      const voice = voices.find((v) => v.id === track.id)!;
      const recordedPcm = recordedStems?.stems.get(track.id);
      if (recordedPcm) {
        // Clone before transferring to worker so cached audio remains reusable
        const transferPcm = new Float32Array(recordedPcm);
        spawn(i, null, voice, transferPcm);
        const recTiming = recordedStems!.timings.get(track.id);
        if (recTiming) this.vocalTiming.tracks[track.id] = recTiming;
        return;
      }
      const plan = plans[i];
      if (!plan) {
        spawn(i, null, voice, new Float32Array(this.frames));
        return;
      }
      spawn(
        i,
        {
          sampleRate: this.sampleRate,
          frames: this.frames,
          hop: this.hop,
          voice,
          gestures: plan.gestures,
          nasal: plan.nasal,
          speech: piece.kind === "skit",
          firstF0: midiToHz(plan.firstMidi),
          brightnessEvents: plan.brightnessEvents,
        },
        voice,
      );
      attachStemTiming(this.singers[i], track.id);
    });
    // Accompaniment MIDI channels render audio only; they never drive singer mouths or vocalTiming.
    for (const chStem of planMidiChannelStems(piece, voices, this.sampleRate, this.frames)) {
      const idx = this.singers.length;
      if (chStem.kind === "singer") spawn(idx, chStem.config, null);
      else spawn(idx, null, null, undefined, chStem.cue);
    }
    {
      const hop = this.hop, sampleRate = this.sampleRate, frames = this.frames, start = LEAD_IN;
      let index = this.singers.length;
      for (const e of extraStems(piece)) {
        if (e === "beat") {
          const b = piece.beat!;
          spawn(index++, null, null, undefined, { sampleRate, frames, hop, beat: { steps: parseBeat(b.text), notes: b.notes, bpm: piece.bpm, swing: b.swing, startSeconds: start, ready: { ...beatReady({ female: 0, child: 0 }) } as Record<string, number> } });
        } else {
          const calls = (piece.cameos ?? []).filter((c) => c.creature === e).map((c) => ({ id: c.call, seconds: LEAD_IN + c.beat * beatSeconds(piece) }));
          spawn(index++, null, null, undefined, { sampleRate, frames, hop, creature: { id: e, calls } });
        }
      }
    }
    // Recorded Voicebox tracks are already LUFS-matched across all 23 cast members; avoid CHIMERA airway-size gains (e.g. zap: 1.95)
    const effectiveLevels = this.hasRecordedStems
      ? Object.fromEntries(piece.tracks.map((t) => [t.id, recordedStems!.stems.has(t.id) ? 1.0 : (MIX_LEVEL[t.id] ?? 1)]))
      : MIX_LEVEL;
    const mixPlan = pieceGains(piece, this.sampleRate, LEAD_IN + piece.tracks.length * 20 * beatSeconds(piece), effectiveLevels);
    this.gains = mixPlan.gains;
    this.section = mixPlan.section;
    const gains = this.gains;
    if (connectToMixer) {
      post({ type: "setup", voiceCount: piece.tracks.length, ends, gains, ports, section: this.section }, ports);
      post({ type: "voiceLevels", values: this.levels() });
    } else {
      for (const p of ports) p.close();
    }
  }

  levels() {
    return this.piece.tracks.map((t) => {
      if (onScreenCastIds !== null && !onScreenCastIds.has(canonicalCastId(t.id))) {
        return 0;
      }
      return voiceLevel(t.id);
    });
  }

  private onSinger(m: FromSinger): void {
    if (session !== this) return;
    const s = this.singers[m.voiceIndex];
    if (!s) return;
    switch (m.type) {
      case "progress":
        s.rendered = m.rendered;
        s.rtf = m.rtf;
        this.onProgress();
        break;
      case "telemetry": {
        if (!s.tele) {
          s.recordSize = m.recordSize;
          const head = m.records;
          s.nArtic = head[TELE.nArtic];
          s.nPh = head[TELE.nPh];
          s.nOr = head[TELE.nOr];
          s.nScope = head[TELE.nScope];
          s.tele = new Float32Array(m.recordSize * Math.ceil(this.frames / this.hop));
        }
        const dstOffset = m.from * m.recordSize;
        if (dstOffset < 0 || dstOffset + m.records.length > s.tele.length) break;
        s.tele.set(m.records, dstOffset);
        if (s.nativeTele) {
          const buf = s.nativeTele;
          const count = m.records.length / m.recordSize;
          for (let i = 0; i < count; i++) {
            const hopIdx = m.from + i;
            if (hopIdx < 0 || (hopIdx + 1) * VOCAL_TIMING_STRIDE > buf.length) continue;
            const off = i * m.recordSize;
            const p = poseFromRecord(m.records, off);
            const dst = hopIdx * VOCAL_TIMING_STRIDE;
            buf[dst + VT_RMS] = m.records[off + TELE.outRms] ?? 0;
            buf[dst + VT_VISEME] = p.viseme;
            buf[dst + VT_VOICING] = p.voicing;
            buf[dst + VT_OPEN] = p.open;
            buf[dst + VT_JAW] = p.jaw;
            buf[dst + VT_ROUND] = p.round;
            buf[dst + VT_LIP_WIDTH] = p.lipWidth;
            buf[dst + VT_LABIODENTAL] = p.labiodental;
            buf[dst + VT_MOUTH_PRESSURE] = p.mouthPressure;
            buf[dst + VT_F0] = p.f0;
          }
        }
        break;
      }
      case "error":
        fail(`${s.voice?.name ?? "Accompaniment"}: ${m.message}`);
        break;
      case "stem":
        pendingStems?.deliver(m.voiceIndex, m.pcm);
        break;
    }
  }

  private onProgress(): void {
    const total = this.singers.length * this.frames;
    const done = this.singers.reduce((a, s) => a + s.rendered, 0);
    const progress = done / total;
    const rtf = Math.max(0, ...this.singers.filter((s) => s.voice).map((s) => s.rtf));
    set({ progress, rtf });

  }

  indexOf(id: string): number {
    return this.singers.findIndex((s) => s.voice?.id === id);
  }

  telemetry(index: number, hop: number, reuseSnapshot?: TelemetryMessage): TelemetryMessage | null {
    const s = this.singers[index];
    if (!s?.tele || !s.voice) return null;
    const r = s.recordSize, n = Math.floor(s.tele.length / r);
    if (hop < 0 || hop >= n) return null;
    const a = hop * r;
    let o = a + TELE_HEADER;
    const take = (k: number) => s.tele!.subarray(o, (o += k));
    const artic = take(s.nArtic), phAreas = take(s.nPh), orAreas = take(s.nOr), pressureRms = take(s.nPh + s.nOr), flow = take(s.nPh + s.nOr), glottalArea = take(s.nScope), glottalFlow = take(s.nScope);
    const sec = (hop * this.hop) / this.sampleRate;
    const bs = beatSeconds(this.piece);
    const beatStep = bs > 0 && sec >= LEAD_IN ? Math.floor((4 * (sec - LEAD_IN)) / bs) : -1;
    if (reuseSnapshot) {
      const t = reuseSnapshot.t;
      t.artic = artic;
      t.phAreas = phAreas;
      t.orAreas = orAreas;
      t.phLen = s.tele[a + 0];
      t.orLen = s.tele[a + 1];
      t.pressureRms = pressureRms;
      t.flow = flow;
      t.velumPort = s.tele[a + 2];
      t.glottalArea = glottalArea;
      t.glottalFlow = glottalFlow;
      t.f0 = s.tele[a + 3];
      t.voicing = s.tele[a + 4];
      t.pLung = s.tele[a + 5];
      t.outRms = s.tele[a + 6];
      t.noiseLevel = s.tele[a + 7];
      t.noiseNode = s.tele[a + 8];
      t.gate = s.tele[a + 9];
      t.clock = s.tele[a + 10];
      reuseSnapshot.load = s.rtf;
      reuseSnapshot.body = s.voice.body;
      reuseSnapshot.nPh = s.nPh;
      reuseSnapshot.nOr = s.nOr;
      reuseSnapshot.beatStep = beatStep;
      return reuseSnapshot;
    }
    return {
      type: "telemetry",
      t: { artic, phAreas, orAreas, phLen: s.tele[a + 0], orLen: s.tele[a + 1], pressureRms, flow, velumPort: s.tele[a + 2], glottalArea, glottalFlow, f0: s.tele[a + 3], voicing: s.tele[a + 4], pLung: s.tele[a + 5], outRms: s.tele[a + 6], noiseLevel: s.tele[a + 7], noiseNode: s.tele[a + 8], gate: s.tele[a + 9], clock: s.tele[a + 10], active: [] },
      load: s.rtf,
      body: s.voice.body,
      nPh: s.nPh,
      nOr: s.nOr,
      beatStep,
    };
  }

  poseForVoice(id: string, hop: number): Pose {
    let fallback: Pose = SILENT_POSE;
    for (let i = 0; i < this.piece.tracks.length; i++) {
      if (this.singers[i]?.voice?.id !== id) continue;
      const p = this.pose(i, hop);
      if (p.singing || p.mouthPressure > 0.35) return p;
      if (fallback === SILENT_POSE) fallback = p;
    }
    return fallback;
  }

  pose(index: number, hop: number): Pose {
    const s = this.singers[index];
    if (s?.tele && s.recordSize) {
      const at = hop * s.recordSize;
      if (at < 0 || at + s.recordSize > s.tele.length) return SILENT_POSE;
      return poseFromRecord(s.tele, at);
    }
    // Recorded stems have an RMS envelope but no jaw or lip telemetry.
    const level = s?.voice && vocalLevelAt(this.vocalTiming, s.voice.id, hop * this.hop / this.sampleRate);
    if (!level) return SILENT_POSE;
    return { ...SILENT_POSE, singing: true, open: level, jaw: level, level, voicing: 1, pressure: level, viseme: level > 0.35 ? 4 : 1 };
  }

  dispose(): void {
    for (const s of this.singers) {
      s.worker.terminate();
      workersAlive--;
    }
  }
}

let resumeAt = 0;
let playFromFrame = 0;
let highWaterFrame = 0;
let pendingStems: { deliver: (i: number, pcm: Float32Array) => void } | null = null;

function fail(message: string): void {
  cancel();
  set({ status: "idle", message: `Could not sing: ${message}` });
}

function startTick(): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
  const loop = () => {
    raf = requestAnimationFrame(loop);
    tick();
  };
  if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(loop);
}

function audibleFrame(): number {
  const st = get().status;
  if (st === "paused") return resumeAt;
  const outputTime = audioPort?.audibleContextSeconds() ?? null;
  if (!pos || outputTime === null || !session) return Math.max(playFromFrame, highWaterFrame);
  if (!pos.playing || pos.buffering) {
    return Math.max(playFromFrame, highWaterFrame);
  }
  const frame = pos.frame + outputTime * session.sampleRate - pos.contextFrame;
  const clamped = Math.max(playFromFrame, Math.min(frame, pos.frame + 2048));
  if (st === "playing") {
    highWaterFrame = Math.max(highWaterFrame, clamped);
    return highWaterFrame;
  }
  return Math.max(playFromFrame, highWaterFrame, clamped);
}

export interface ExternalStageDriver {
  getTime: () => number;
  getDuration: () => number;
  getStatus: () => Status;
  play: (startSec?: number) => void;
  pause: () => void;
  stop: () => void;
  seek: (seconds: number) => void;
}

let externalDriver: ExternalStageDriver | null = null;

/**
 * Attach or detach an external timeline clock (e.g. the lightweight YouTube reader stage)
 * so transport controls, VexFlow sheet-music following, and the MIDI mini-navigator run on one clock.
 */
export function setExternalStageClock(driver: ExternalStageDriver | null): void {
  if (driver && session) {
    post({ type: "pause" });
    stopVisuals();
  }
  externalDriver = driver;
  if (driver) {
    set({
      status: driver.getStatus(),
      time: driver.getTime(),
      duration: driver.getDuration() || (piece ? pieceSeconds(piece) : 0),
      howPlaying: null,
      message: "YouTube broadcast · score synced.",
    });
  } else if (!session) {
    set({
      status: "idle",
      time: 0,
      duration: piece ? pieceSeconds(piece) : 0,
      howPlaying: null,
      message: "",
    });
  }
}

export function livePlaybackClock(): { timeSec: number; performing: boolean; status: Status } {
  if (externalDriver) {
    const st = externalDriver.getStatus();
    const timeSec = externalDriver.getTime();
    return {
      timeSec,
      performing: st === "playing" || st === "buffering" || (st === "paused" && timeSec > 0.01),
      status: st,
    };
  }
  const st = get().status;
  if (st === "playing") {
    const s = session;
    return {
      timeSec: s ? audibleFrame() / s.sampleRate : get().time,
      performing: true,
      status: st,
    };
  }
  if (st === "buffering") {
    const timeSec = get().time;
    return {
      timeSec,
      performing: timeSec > 0.01 || get().howPlaying === "live",
      status: st,
    };
  }
  if (st === "paused") {
    const timeSec = get().time;
    return {
      timeSec,
      performing: timeSec > 0.01,
      status: st,
    };
  }
  return { timeSec: 0, performing: false, status: st };
}

function tick(): void {
  const s = session;
  if (!s) return;
  const st = get().status;
  if (st === "playing" || st === "paused") {
    // paused, the timeline is where the pause (or a seek) put it: the mixer's last report runs on for
    // a moment and isn't latency-corrected, so reading it moved a paused playhead by ~0.1 s
    const frame = st === "paused" ? resumeAt : audibleFrame();
    const hop = Math.floor(frame / s.hop);
    const tele = s.telemetry(s.indexOf(soloId), hop);
    if (tele) telemetryStore.setState({ id: soloId, tele });
    const sec = frame / s.sampleRate;
    set({ time: sec });
    const loop = get().loopRange;
    if (st === "playing" && loop && sec >= loop.endSec) seek(loop.startSec);
  }
}

function soloMixIndex(): number {
  if (!session || !get().soloMix) return -1;
  return session.indexOf(soloId);
}

function beginPlaying(frame: number): void {
  if (!session) return;
  if (!audioPort?.isRunning()) {
    resumeAt = frame;
    playFromFrame = frame;
    highWaterFrame = frame;
    set({
      status: "paused",
      time: frame / session.sampleRate,
      howPlaying: "live",
      message: "Audio was interrupted. Press Play to resume.",
    });
    return;
  }
  playFromFrame = frame;
  highWaterFrame = frame;
  pos = null;
  generation++;
  const muteAll = onScreenCastIds !== null && onScreenCastIds.size === 0;
  post({ type: "gains", gains: muteAll ? session.gains.map(() => 0) : session.gains });
  post({ type: "voiceLevels", values: session.levels() });
  post({ type: "solo", voice: Math.max(0, session.indexOf(soloId)) });
  post({ type: "soloMix", voice: soloMixIndex() });
  post({ type: "play", generation, frame });
  for (const s of session.singers) {
    s.worker.postMessage({ type: "seek", frame, generation } satisfies ToSinger);
    s.worker.postMessage({ type: "pace", paced: true } satisfies ToSinger);
  }
  startTick();
  set({ status: "buffering", time: frame / session.sampleRate, howPlaying: "live", message: "Waiting for the singers…", progress: get().progress });
}

function finishPlaying(frame: number): void {
  const loop = get().loopRange;
  if (loop && session) {
    const startFrame = Math.max(0, Math.min(session.frames, Math.round(loop.startSec * session.sampleRate)));
    resumeAt = startFrame;
    set({ time: startFrame / session.sampleRate });
    beginPlaying(startFrame);
    return;
  }
  stopVisuals();
  set({ status: "ended", time: frame / (session?.sampleRate ?? 48000), message: "The workshop is awake.", howPlaying: null });
}

function stopVisuals(): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
  telemetryStore.setState({ tele: null });
}

/** Choose the next performance. Clears whatever was prepared. */
export function loadPiece(next: Piece): void {
  playToken++;
  disposeSession();
  piece = next;
  set({ status: "idle", time: 0, duration: 0, progress: 0, message: "", howPlaying: null, underruns: 0, rtf: 0, peak: 0, limited: 0, loopRange: null });
}

let piece: Piece | null = null;
let voicesProvider: () => MoppetVoice[] = () => [];
export function setVoicesProvider(fn: () => MoppetVoice[]): void {
  voicesProvider = fn;
}

function disposeSession(): void {
  stopVisuals();
  post({ type: "clear", generation: ++generation });
  session?.dispose();
  session = null;
  pos = null;
  resumeAt = 0;
  playFromFrame = 0;
  highWaterFrame = 0;
  setLiveVocalTiming(undefined);
  set({ vocalTiming: undefined });
}

/** Everything ready to start? (a session exists, with no edits waiting for a re-render) */
function sessionFresh(): boolean {
  return !!session && !session.singers.some((s) => s.edited);
}

export async function play(start: () => Promise<void>, startSec = 0): Promise<void> {
  if (externalDriver) {
    const st = externalDriver.getStatus();
    if (st === "playing" || st === "buffering") {
      externalDriver.pause();
    } else {
      externalDriver.play(startSec > 0 ? startSec : undefined);
    }
    return;
  }
  const st = get().status;
  if (!piece || st === "preparing" || st === "rendering" || st === "buffering") return;
  if (st === "playing") return pause();
  if (st === "paused" && session) {
    const pausedSession = session;
    try {
      await start();
    } catch (error) {
      if (session === pausedSession && get().status === "paused")
        set({ message: `Could not resume audio: ${error instanceof Error ? error.message : String(error)}` });
      return;
    }
    if (session === pausedSession && get().status === "paused") resume();
    return;
  }
  const token = ++playToken;
  set({ status: "preparing", time: startSec, message: "Waking the singers…" });
  try {
    await start();
  } catch (e) {
    // no audio (an insecure page, a blocked device): say why instead of waking forever
    if (token === playToken) set({ status: "idle", message: e instanceof Error ? e.message : String(e) });
    return;
  }
  // the lyric planner reads CMUdict: without it words fall back to letter-to-sound and weak forms vanish
  try {
    await getG2pLoader().ensureLyricsLexicons(piece);
  } catch (e) {
    if (token === playToken) set({ status: "idle", message: `Could not load the pronunciation dictionary: ${e instanceof Error ? e.message : String(e)}` });
    return;
  }
  if (token !== playToken) return;
  if (!audioPort || !audioPort.isRunning()) return set({ status: "idle", message: "Audio could not start." });
  try {
    await ensureMixer();
  } catch (error) {
    if (token === playToken) set({ status: "idle", message: `Could not start the mixer: ${error instanceof Error ? error.message : String(error)}` });
    return;
  }
  if (token !== playToken) return;
  if (onScreenCastIds !== null && onScreenCastIds.size === 0) {
    set({ status: "idle", message: "No performer on screen — audio muted." });
    return;
  }
  const sr = audioPort.sampleRate();
  if (!sessionFresh() || !session?.connectToMixer || session.sampleRate !== sr) {
    disposeSession();
    try {
      const requested = piece, voices = voicesProvider();
      const recordedStems = await loadRecordedStems(requested, voices, sr);
      if (token !== playToken || piece !== requested) return;
      session = new Session(requested, voices, sr, true, true, recordedStems);
    } catch (error) {
      if (token !== playToken) return;
      session = null;
      set({ status: "idle", message: `Could not prepare the vocal: ${error instanceof Error ? error.message : String(error)}` });
      return;
    }
    setLiveVocalTiming(session.vocalTiming);
    set({ duration: session.frames / session.sampleRate, progress: 0, vocalTiming: session.vocalTiming });
  }
  const active = session!;
  beginPlaying(Math.min(active.frames, Math.round(get().time * active.sampleRate)));
}
let playToken = 0;

export function pause(): void {
  if (externalDriver) {
    externalDriver.pause();
    return;
  }
  const st = get().status;
  if (st === "preparing") {
    playToken++;
    set({ status: "idle", message: "" });
    return;
  }
  if (st !== "playing" && st !== "buffering") return;
  const s = session;
  const time = get().time;
  if (s) {
    resumeAt = Math.floor(get().status === "buffering" ? time * s.sampleRate : audibleFrame());
    highWaterFrame = resumeAt;
  }
  post({ type: "pause" });
  set({ status: "paused", message: "Paused.", time: s ? resumeAt / s.sampleRate : time });
}

function resume(): void {
  beginPlaying(resumeAt);
}

/** Back to the top, keeping what was rendered. */
export function stop(): void {
  if (externalDriver) {
    externalDriver.stop();
    set({ status: "idle", time: 0, message: "", howPlaying: null, loopRange: null });
    return;
  }
  playToken++;
  post({ type: "pause" });
  stopVisuals();
  resumeAt = 0;
  playFromFrame = 0;
  highWaterFrame = 0;
  set({ status: "idle", time: 0, message: "", howPlaying: null, loopRange: null });
}

/** Abandon a render in progress. */
export function cancel(): void {
  playToken++;
  disposeSession();
  set({ status: "idle", time: 0, progress: 0, message: "Rendering cancelled. Nothing is playing.", howPlaying: null, loopRange: null });
}

/**
 * Seamlessly rebuild the CHIMERA mixer/session after an automatic `48 kHz -> 32 kHz` AudioContext
 * switch without flashing `status: "idle"` (which would despawn the performing cast mid-song).
 */
export async function rebuildSession(start: () => Promise<void>): Promise<void> {
  if (externalDriver || !piece) return;
  const st = get().status;
  if (st !== "playing" && st !== "buffering" && st !== "paused" && st !== "preparing") return;
  const resumeSec = Math.max(0, get().time);
  const wasPaused = st === "paused";
  const savedLoop = get().loopRange;
  const token = ++playToken;
  disposeSession();
  set({
    status: "preparing",
    time: resumeSec,
    loopRange: savedLoop,
    message: "Switching audio to 32 kHz…",
  });
  try {
    await start();
    if (token !== playToken || !piece) return;
    if (!audioPort || !audioPort.isRunning()) {
      set({
        status: "paused",
        time: resumeSec,
        loopRange: savedLoop,
        message: "Audio switched to 32 kHz — press Play to continue.",
      });
      return;
    }
    await ensureMixer();
    if (token !== playToken || !piece) return;
    const sr = audioPort.sampleRate();
    const requested = piece;
    const voices = voicesProvider();
    const recordedStems = await loadRecordedStems(requested, voices, sr);
    if (token !== playToken || piece !== requested) return;
    session = new Session(requested, voices, sr, true, true, recordedStems);
    setLiveVocalTiming(session.vocalTiming);
    const resumeFrame = Math.min(session.frames, Math.round(resumeSec * session.sampleRate));
    resumeAt = resumeFrame;
    playFromFrame = resumeFrame;
    highWaterFrame = resumeFrame;
    set({
      duration: session.frames / session.sampleRate,
      progress: 0,
      vocalTiming: session.vocalTiming,
      loopRange: savedLoop,
    });
    if (wasPaused) {
      set({ status: "paused", time: resumeFrame / session.sampleRate, message: "Paused." });
    } else {
      beginPlaying(resumeFrame);
    }
  } catch (error) {
    if (token !== playToken) return;
    set({
      status: "paused",
      time: resumeSec,
      loopRange: savedLoop,
      message: `Audio rebuild paused: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

export function seek(seconds: number): void {
  if (externalDriver) {
    const maxSec = Math.max(piece ? pieceSeconds(piece) : 0, externalDriver.getDuration());
    const clamped = Math.max(0, maxSec > 0 ? Math.min(maxSec, seconds) : seconds);
    externalDriver.seek(clamped);
    set({ time: clamped });
    return;
  }
  if (!piece) return;
  const time = Math.max(0, Math.min(pieceSeconds(piece), seconds));
  if (!session || get().status === "preparing") {
    resumeAt = 0;
    playFromFrame = 0;
    highWaterFrame = 0;
    set({ time });
    return;
  }
  const frame = Math.min(session.frames, Math.round(time * session.sampleRate));
  resumeAt = frame;
  playFromFrame = frame;
  highWaterFrame = frame;
  set({ time: frame / session.sampleRate });
  const st = get().status;
  if (st === "playing" || st === "buffering") {
    // forward of the render head the singers race there; the shared timeline waits for them all
    beginPlaying(frame);
  }
}

/** Solo one Moppet in the main mix (or restore the full choir). */
export function setSoloMix(on: boolean): void {
  set({ soloMix: on });
  if (session) post({ type: "soloMix", voice: soloMixIndex() });
}

/** Set or clear a rehearsal loop range in seconds. */
export function setLoopRange(range: { startSec: number; endSec: number; label: string } | null): void {
  set({ loopRange: range });
}

/** Start or seek playback into a loop over `range`. */
export async function playLoop(start: () => Promise<void>, range: { startSec: number; endSec: number; label: string }): Promise<void> {
  if (externalDriver) {
    set({ loopRange: range });
    externalDriver.seek(range.startSec);
    externalDriver.play(range.startSec);
    return;
  }
  set({ loopRange: range });
  const st = get().status;
  if (session && sessionFresh() && (st === "playing" || st === "buffering" || st === "paused")) {
    seek(range.startSec);
    if (st === "paused") await play(start, range.startSec);
    return;
  }
  await play(start, range.startSec);
}

/** Choose which singer the instruments inspect. */
export function inspect(id: string): void {
  soloId = id;
  if (session) {
    post({ type: "solo", voice: Math.max(0, session.indexOf(id)) });
    post({ type: "soloMix", voice: soloMixIndex() });
  }
  tick();
}

/** A control moved: it reaches the singer's own engine at its render head. */
export function editVoice(id: string, edit: { source?: Partial<MoppetSource>; artic?: MoppetArtic; rerender?: boolean }): void {
  const i = session?.singers.findIndex((s) => s.voice?.id === id) ?? -1;
  if (i < 0 || !session) return;
  const s = session.singers[i];
  if (edit.source) s.worker.postMessage({ type: "source", values: edit.source } satisfies ToSinger);
  if (edit.artic) s.worker.postMessage({ type: "character", artic: edit.artic } satisfies ToSinger);
  s.edited = true;
}

/** A singer's pose at a time of the rendered session, whatever is playing (video capture). */
export function poseAt(id: string, seconds: number): Pose {
  const s = session;
  if (!s) return SILENT_POSE;
  return s.poseForVoice(id, Math.floor((seconds * s.sampleRate) / s.hop));
}

export function pose(id: string): Pose {
  const s = session;
  if (!s) return SILENT_POSE;
  if (externalDriver) return poseAt(id, externalDriver.getTime());
  const st = get().status;
  if (st !== "playing" && st !== "buffering" && st !== "paused") return SILENT_POSE;
  return s.poseForVoice(id, Math.floor(audibleFrame() / s.hop));
}

/**
 * A singer's glottal flow over the last few milliseconds (CHIMERA's scope: the air pulses the
 * folds let through), at the moment now sounding, or at `seconds` of the rendered session
 * (video capture). Null when silent or not rendered.
 */
const stageTeleScratch = new Map<string, TelemetryMessage>();
const EMPTY_FLOAT = new Float32Array(0);

function ensureStageTeleScratch(id: string, body: { female: number; child: number }): TelemetryMessage {
  let snap = stageTeleScratch.get(id);
  if (!snap) {
    snap = {
      type: "telemetry",
      t: {
        artic: EMPTY_FLOAT,
        phAreas: EMPTY_FLOAT,
        orAreas: EMPTY_FLOAT,
        phLen: 0,
        orLen: 0,
        pressureRms: EMPTY_FLOAT,
        flow: EMPTY_FLOAT,
        velumPort: 0,
        glottalArea: EMPTY_FLOAT,
        glottalFlow: EMPTY_FLOAT,
        f0: 0,
        voicing: 0,
        pLung: 0,
        outRms: 0,
        noiseLevel: 0,
        noiseNode: 0,
        gate: 0,
        clock: 0,
        active: [],
      },
      load: 0,
      body,
      nPh: 0,
      nOr: 0,
      beatStep: -1,
    };
    stageTeleScratch.set(id, snap);
  }
  return snap;
}

/**
 * Zero-allocation per-singer CHIMERA `TelemetryMessage` + `beatStep` at the moment now sounding
 * (or at `seconds` when passed), so every onstage performer drives its own `Expression` and
 * vocal-tract articulators at 60 fps (`D-15`, `S-8` Req 2).
 */
export function telemetryOf(id: string, seconds?: number): TelemetryMessage | null {
  const s = session;
  if (!s) return null;
  const st = get().status;
  if (seconds === undefined && st !== "playing" && st !== "buffering" && st !== "paused") return null;
  const idx = s.indexOf(id);
  if (idx < 0) return null;
  const singer = s.singers[idx];
  if (!singer?.voice) return null;
  const frame = seconds === undefined ? (st === "paused" ? resumeAt : audibleFrame()) : seconds * s.sampleRate;
  return s.telemetry(idx, Math.floor(frame / s.hop), ensureStageTeleScratch(id, singer.voice.body));
}

export function scopeOf(id: string, seconds?: number): Float32Array | null {
  const s = session;
  if (!s) return null;
  const st = get().status;
  if (seconds === undefined && st !== "playing" && st !== "buffering" && st !== "paused") return null;
  const frame = seconds === undefined ? audibleFrame() : seconds * s.sampleRate;
  const t = s.telemetry(s.indexOf(id), Math.floor(frame / s.hop));
  return t ? (t.t.glottalFlow as Float32Array) : null;
}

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

/**
 * Render the piece offline in CHIMERA WASM workers (48 kHz, zero live AudioContext / AudioWorklet
 * needed!) and return both Float32 stereo dry stems and encoded 16-bit WAV bytes.
 * Dry mixes are LRU-cached per piece+voices so interactive preview & world switches are instant.
 */
export async function exportWav(_start?: () => Promise<void>, only?: number, skipCache = false) {
  await getG2pLoader().ensureLyricsLexicons(piece ?? undefined);
  if (!piece) throw new Error("no piece");
  const requested = piece;
  const voices = voicesProvider();
  const cacheKey = dryMixCacheKey(requested, voices);

  if (only === undefined && !skipCache) {
    const hit = dryMixCache.get(cacheKey);
    if (hit) {
      dryMixCache.delete(cacheKey);
      dryMixCache.set(cacheKey, hit);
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
  }

  // Offline synthesis uses 48 kHz without booting a competing live AudioContext or AudioWorklet
  const sampleRate = audioPort?.sampleRate() ?? 48000;
  if (!session || !sessionFresh()) {
    disposeSession();
    const token = playToken;
    const recordedStems = await loadRecordedStems(requested, voices, sampleRate);
    if (piece !== requested || token !== playToken) throw new Error("Performance changed during vocal export");
    session = new Session(requested, voices, sampleRate, false, false, recordedStems);
    setLiveVocalTiming(session.vocalTiming);
    set({ duration: session.frames / session.sampleRate, progress: 0, status: "rendering", vocalTiming: session.vocalTiming });
  } else {
    for (const s of session.singers) s.worker.postMessage({ type: "pace", paced: false } satisfies ToSinger);
  }
  const s = session;
  const token = ++exportToken;
  let stems: Float32Array[];
  try {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (token !== exportToken || session !== s) return reject(new Error("cancelled"));
        if (s.singers.every((v) => v.rendered >= v.frames)) return resolve();
        set({ status: get().status === "rendering" ? "rendering" : get().status, message: `Rendering the WAV ${Math.round(get().progress * 100)} %…` });
        setTimeout(check, 60);
      };
      check();
    });
    stems = await new Promise((resolve) => {
      const out: Float32Array[] = [];
      let n = 0;
      pendingStems = {
        deliver: (i, pcm) => {
          out[i] = pcm;
          if (++n === s.singers.length) {
            pendingStems = null;
            resolve(out);
          }
        },
      };
      for (const v of s.singers) v.worker.postMessage({ type: "stem" } satisfies ToSinger);
    });
  } finally {
    if (get().status === "rendering" && token === exportToken) {
      set({ status: "idle", message: "" });
    }
  }
  if (only !== undefined) {
    const stem = stems[only];
    let peak = 0;
    for (let i = 0; i < stem.length; i++) peak = Math.max(peak, Math.abs(stem[i]));
    const level = s.levels()[only] ?? 1;
    const g = peak > 0 ? level * 0.75 / peak : 1;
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
  const { left, right, limited, peak, nonFinite } = mixStems(stems, s.gains, s.frames, s.piece.tracks.length, s.sampleRate, s.section, s.levels());
  const durationSec = s.frames / s.sampleRate;
  const entry: CachedDryMix = { left, right, sampleRate: s.sampleRate, peak, limited, nonFinite, durationSec, vocalTiming: s.vocalTiming };
  dryMixCache.set(cacheKey, entry);
  while (dryMixCache.size > MAX_DRY_CACHE) {
    const oldest = dryMixCache.keys().next().value;
    if (oldest !== undefined) dryMixCache.delete(oldest);
  }
  return {
    bytes: wavBytes(left, s.sampleRate, right),
    left,
    right,
    sampleRate: s.sampleRate,
    peak,
    limited,
    nonFinite,
    durationSec,
    vocalTiming: s.vocalTiming,
  };
}
let exportToken = 0;

export function ensembleDebug() {
  return { pos, workersAlive, sessionsMade, hasSession: !!session, singers: session?.singers.map((s) => ({ id: s.voice?.id ?? "pluck", rendered: s.rendered, frames: s.frames, rtf: s.rtf })) ?? [] };
}

/** Called when leaving Moppet mode: nothing keeps playing or running. */
export function leaveEnsemble(): void {
  playToken++;
  disposeSession();
  set({ status: "idle", time: 0, progress: 0, message: "", howPlaying: null });
}
