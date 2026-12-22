/**
 * Pure domain audio/worker/worklet port contracts at the `src/choir/` boundary (`S-9`).
 * Keeps `src/choir/` 100% free of WebAudio, worklet, and thread-spawning imports.
 */
import type { Syllable } from "@chimera/wasm/types.ts";
import type { GainSection } from "./mix.ts";
import type { CueConfig, SingerConfig } from "./singerCore.ts";
import type { MoppetArtic, MoppetSource, MoppetVoice } from "./voices.ts";

export type MixerIn =
  | { type: "chunk"; voice: number; generation: number; frame: number; pcm: Float32Array }
  | { type: "setup"; voiceCount: number; ends: number[]; gains: number[]; ports: MessagePort[]; section?: GainSection }
  | { type: "play"; generation: number; frame: number }
  | { type: "pause" }
  | { type: "clear"; generation: number }
  | { type: "voiceLevels"; values: number[] }
  | { type: "gains"; gains: number[] }
  | { type: "solo"; voice: number }
  | { type: "soloMix"; voice: number };

export type MixerOut =
  | {
      type: "pos";
      generation: number;
      frame: number;
      contextFrame: number;
      playing: boolean;
      underruns: number;
      underrunFrames: number;
      load: number;
      limited: number;
      peak: number;
      buffering: boolean;
      missing: number;
    }
  | { type: "ended"; generation: number; frame: number; underruns: number; underrunFrames: number };

export type ToLive =
  | { type: "dispose" }
  | {
      type: "voice";
      body: { female: number; child: number };
      size: number;
      vibrato: number;
      artic: Record<string, number>;
      source: Record<string, number>;
    }
  | { type: "mouth"; values: Record<string, number> }
  | { type: "source"; values: Record<string, number> }
  | { type: "gate"; level: number }
  | { type: "syllables"; syllables: Syllable[] }
  | { type: "cursor"; index: number }
  | { type: "liveMode"; mode: "sing" | "puppet" }
  | { type: "mpe"; on: boolean }
  | { type: "noteOn"; midi: number; velocity: number; channel: number }
  | { type: "noteOff"; midi: number }
  | { type: "stopAll" }
  | { type: "bend"; channel: number; value: number }
  | { type: "pressure"; channel: number; value: number }
  | { type: "keyPressure"; midi: number; value: number }
  | { type: "slide"; channel: number; value: number }
  | { type: "release"; tag: number }
  | { type: "beatHit"; id: string; note?: number; accent: number; length: number; tag?: number }
  | { type: "closeMic"; on: boolean };

export interface FromLive {
  type: "pose";
  rms: number;
  voicing: number;
  f0: number;
  lipAp: number;
  lipProt: number;
  lipWidth: number;
  labiodental: number;
  mouthPressure: number;
  jaw: number;
  pLung: number;
  cursor: number;
  /** Sounding MIDI note (`0..127`), or `-1` when silent. */
  sounding: number;
  /** Audio-thread render load (`renderMs / quantumMs`) for 48->32 kHz overload fallback (`S-19`). */
  load?: number;
}

export type ToSinger =
  | {
      type: "init";
      module: WebAssembly.Module | null;
      port: MessagePort;
      voiceIndex: number;
      config: SingerConfig | null;
      cue?: CueConfig;
      pluck?: Float32Array;
      sampleRate?: number;
      paced: boolean;
      lookahead: number;
    }
  | { type: "seek"; frame: number; generation: number }
  | { type: "pace"; paced: boolean }
  | { type: "source"; values: Partial<MoppetSource> }
  | { type: "character"; artic: MoppetArtic }
  | { type: "stem" }
  | { type: "reset" };

export type FromSinger =
  | { type: "progress"; voiceIndex: number; rendered: number; frames: number; rtf: number }
  | { type: "telemetry"; voiceIndex: number; from: number; recordSize: number; records: Float32Array }
  | { type: "stem"; voiceIndex: number; pcm: Float32Array }
  | { type: "error"; voiceIndex: number; message: string };

export interface SingerWorkerHandle {
  postMessage(msg: ToSinger, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface EnsembleAudioPort {
  sampleRate(): number;
  isRunning(): boolean;
  audibleContextSeconds(): number | null;
  ensureMixer(onMessage: (msg: MixerOut) => void, onInterrupted: () => void): Promise<void>;
  postMixer(msg: MixerIn, transfer?: Transferable[]): void;
  spawnSinger(
    onMessage: (msg: FromSinger) => void,
    onError: (message: string) => void,
  ): SingerWorkerHandle;
  /** Decode an offline pre-rendered audio clip URL into mono Float32 PCM at `targetSampleRate` using the single AudioContext. */
  decodeAudioUrl?(url: string, targetSampleRate: number): Promise<Float32Array>;
}

export interface LiveWorkletHandle {
  postMessage(msg: ToLive): void;
  dispose(): void;
}

export interface LiveAudioPort {
  startAudio(): Promise<void>;
  ensureOutput(): Promise<void>;
  setGain(gain: number): void;
  openWorklet(
    voice: MoppetVoice,
    initialSource: Record<string, number>,
    initialMouth: Record<string, number> | null,
    onPose: (pose: FromLive) => void,
  ): Promise<LiveWorkletHandle>;
}
