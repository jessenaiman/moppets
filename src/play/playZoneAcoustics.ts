/**
 * Pure Zone Acoustics DSP Mapper, Spatial Panner Solver & Scouting Cue Planner (`S-29`).
 * Zero React, DOM, Web Audio, or Three.js imports (`clean-architecture`).
 */
import { STAGE_WORLDS, type StageAcousticProfile, type StageWorldId } from "../stage/stageWorlds.ts";

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface ZoneAcousticsDspParams {
  readonly worldId: StageWorldId;
  readonly label: string;
  readonly warmthGainDb: number;
  readonly airGainDb: number;
  readonly preDelaySec: number;
  readonly slapbackSec: number;
  readonly slapbackGain: number;
  readonly feedbackGain: number;
  readonly dampHz: number;
  readonly dryGain: number;
  readonly wetGain: number;
  readonly refDistance: number;
  readonly maxDistance: number;
  readonly rolloffFactor: number;
}

export const resolveZoneAcousticsDsp = (
  worldId: StageWorldId,
  overrideProfile?: StageAcousticProfile,
): ZoneAcousticsDspParams => {
  const ac = overrideProfile ?? STAGE_WORLDS[worldId].acoustics;
  const slapbackSec = clamp(ac.slapbackMs / 1000, 0.012, 0.28);
  const preDelaySec = clamp(ac.preDelayMs / 1000, 0.004, 0.12);
  const rt60 = clamp(ac.rt60Sec, 0.12, 6.5);
  // T60 decay feedback gain per slapback loop iteration (`10^(-3 * delay / rt60)`), safely bounded < 0.80
  const feedbackGain = clamp(Math.pow(0.001, slapbackSec / rt60), 0.08, 0.78);
  const wetGain = clamp(ac.wetMix, 0.02, 0.65);
  const dryGain = clamp(1 - wetGain * 0.34, 0.65, 1.0);
  const wideSpace = rt60 >= 1.5;

  return {
    worldId,
    label: ac.label,
    warmthGainDb: clamp(ac.warmthDb, -6, 8),
    airGainDb: clamp(ac.airDb, -8, 8),
    preDelaySec,
    slapbackSec,
    slapbackGain: clamp(ac.slapbackGain, 0, 0.55),
    feedbackGain,
    dampHz: clamp(ac.dampHz, 900, 12000),
    dryGain,
    wetGain,
    refDistance: wideSpace ? 2.6 : 1.9,
    maxDistance: wideSpace ? 36 : 24,
    rolloffFactor: wideSpace ? 0.85 : 1.15,
  };
};

export interface SpatialListenerTransform {
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly forwardX: number;
  readonly forwardY: number;
  readonly forwardZ: number;
  readonly upX: number;
  readonly upY: number;
  readonly upZ: number;
}

export interface SpatialPannerTarget {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly refDistance: number;
  readonly maxDistance: number;
  readonly rolloffFactor: number;
}

export const computeSpatialPannerTarget = (
  pos: { readonly x: number; readonly y: number; readonly z: number },
  dsp: ZoneAcousticsDspParams,
): SpatialPannerTarget => ({
  x: Number.isFinite(pos.x) ? pos.x : 0,
  y: Number.isFinite(pos.y) ? pos.y + 0.95 : 0.95,
  z: Number.isFinite(pos.z) ? pos.z : 0,
  refDistance: dsp.refDistance,
  maxDistance: dsp.maxDistance,
  rolloffFactor: dsp.rolloffFactor,
});

export interface ActorScoutCueSpec {
  readonly midi: number;
  readonly syllable: string;
  readonly durationMs: number;
}

const VOICE_TRIAD_NOTES: Readonly<Record<string, readonly number[]>> = {
  soprano: [72, 76, 79],
  mezzo: [67, 71, 74],
  alto: [64, 67, 72],
  tenor: [60, 64, 67],
  baritone: [55, 59, 62],
  bass: [48, 52, 55],
};

const CAST_CUE_SYLLABLES: Readonly<Record<string, readonly string[]>> = {
  tabby: ["la", "da", "ah"],
  click: ["ti", "ta", "la"],
  watt: ["oh", "ah", "yo"],
  clank: ["mm", "oh", "ah"],
  cue: ["mi", "la", "ee"],
  tracker: ["ah", "oh", "la"],
  hertz: ["ee", "mi", "la"],
};

export const resolveActorScoutCueSpec = (
  castId: string,
  voiceId: string,
  cueCounter = 0,
): ActorScoutCueSpec => {
  const notes = VOICE_TRIAD_NOTES[voiceId] ?? VOICE_TRIAD_NOTES.alto!;
  const syls = CAST_CUE_SYLLABLES[castId] ?? ["la", "mi", "ah"];
  const idx = Math.abs(Math.floor(cueCounter));
  return {
    midi: notes[idx % notes.length]!,
    syllable: syls[idx % syls.length]!,
    durationMs: castId === "clank" ? 410 : 320,
  };
};
