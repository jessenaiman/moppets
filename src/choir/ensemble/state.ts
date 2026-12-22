import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import type { EnsembleAudioPort, MixerIn, MixerOut, SingerWorkerHandle } from "../audioPorts.ts";
import type { Piece } from "../music.ts";
import { createStateBox } from "../stateBox.ts";
import type { VocalTiming } from "../vocalTiming.ts";
import type { MoppetVoice } from "../voices.ts";
import type { EnsembleSession } from "./session.ts";

export type Status = "idle" | "preparing" | "rendering" | "buffering" | "playing" | "paused" | "ended";

export interface LoopRange {
  startSec: number;
  endSec: number;
  label: string;
}

export interface EnsembleState {
  status: Status;
  time: number;
  duration: number;
  progress: number;
  message: string;
  howPlaying: "live" | null;
  underruns: number;
  rtf: number;
  peak: number;
  limited: number;
  soloMix: boolean;
  loopRange: LoopRange | null;
  vocalTiming?: VocalTiming;
}

export interface Singer {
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

export const LOOKAHEAD = 1.8;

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

export const set = ensembleStore.setState;
export const get = ensembleStore.getState;

export const rt = {
  audioPort: null as EnsembleAudioPort | null,
  soloId: "neon",
  session: null as EnsembleSession | null,
  generation: 0,
  pos: null as Extract<MixerOut, { type: "pos" }> | null,
  raf: 0,
  workersAlive: 0,
  sessionsMade: 0,
  onScreenCastIds: null as ReadonlySet<string> | null,
  resumeAt: 0,
  playFromFrame: 0,
  highWaterFrame: 0,
  externalDriver: null as ExternalStageDriver | null,
  piece: null as Piece | null,
  voicesProvider: (() => []) as () => MoppetVoice[],
  playToken: 0,
  exportToken: 0,
  pendingStems: null as { deliver: (i: number, pcm: Float32Array) => void } | null,
  fail: (_message: string): void => undefined,
  seek: (_seconds: number): void => undefined,
};

export function post(m: MixerIn, t: Transferable[] = []): void {
  rt.audioPort?.postMixer(m, t);
}

export function configureEnsemble(port: EnsembleAudioPort): void {
  rt.audioPort = port;
}

export function setVoicesProvider(fn: () => MoppetVoice[]): void {
  rt.voicesProvider = fn;
}

export function getOnScreenCastIds(): ReadonlySet<string> | null {
  return rt.onScreenCastIds;
}
