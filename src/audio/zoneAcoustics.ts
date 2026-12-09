/**
 * Minimal Studio 404 acoustic profile & DSP parameter resolver for Web Audio coloration.
 */
export type StageWorldId = "theater" | string;

export interface StageAcousticProfile {
  readonly warmthDb: number;
  readonly airDb: number;
  readonly preDelayMs: number;
  readonly slapbackMs: number;
  readonly rt60Sec: number;
  readonly dampHz: number;
  readonly wetMix: number;
}

export interface ZoneAcousticsDspParams {
  readonly warmthGainDb: number;
  readonly airGainDb: number;
  readonly dryGain: number;
  readonly preDelaySec: number;
  readonly slapbackSec: number;
  readonly dampHz: number;
  readonly feedbackGain: number;
  readonly wetGain: number;
}

const DEFAULT_STUDIO_404_PROFILE: StageAcousticProfile = {
  warmthDb: 1.4,
  airDb: -0.6,
  preDelayMs: 18,
  slapbackMs: 68,
  rt60Sec: 0.85,
  dampHz: 3600,
  wetMix: 0.14,
};

export function resolveZoneAcousticsDsp(
  _worldId: StageWorldId,
  overrideProfile?: StageAcousticProfile,
): ZoneAcousticsDspParams {
  const p = overrideProfile ?? DEFAULT_STUDIO_404_PROFILE;
  const wet = Math.max(0, Math.min(0.45, p.wetMix));
  const slapSec = Math.max(0.015, Math.min(0.35, p.slapbackMs / 1000));
  const feedbackGain = Math.min(0.65, Math.pow(0.001, slapSec / Math.max(0.25, p.rt60Sec)));
  return {
    warmthGainDb: p.warmthDb,
    airGainDb: p.airDb,
    dryGain: 1 - wet * 0.35,
    preDelaySec: Math.max(0.002, Math.min(0.2, p.preDelayMs / 1000)),
    slapbackSec: slapSec,
    dampHz: p.dampHz,
    feedbackGain,
    wetGain: wet,
  };
}
