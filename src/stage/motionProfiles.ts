export interface MotionProfile {
  readonly stiffness: number;
  readonly damping: number;
  readonly hopScale: number;
  readonly hopFloor: number;
  readonly swayAmp: number;
  readonly swayFreq: number;
  readonly idleSwayAmp: number;
  readonly idleSwayFreq: number;
  readonly stepZ: number;
  readonly quantizeSteps: number;
  readonly phaseBias: number;
}

const DEFAULT_PROFILE: MotionProfile = {
  stiffness: 118, damping: 14, hopScale: 0.055, hopFloor: 0.012,
  swayAmp: 0.036, swayFreq: 4.8, idleSwayAmp: 0.008, idleSwayFreq: 1.05,
  stepZ: 0.14, quantizeSteps: 0, phaseBias: 0,
};

const CAST_PROFILES: Readonly<Record<string, MotionProfile>> = {
  gruff: {
    stiffness: 78, damping: 13, hopScale: 0.032, hopFloor: 0.004,
    swayAmp: 0.024, swayFreq: 2.6, idleSwayAmp: 0.005, idleSwayFreq: 0.65,
    stepZ: 0.12, quantizeSteps: 0, phaseBias: 0.4,
  },
  tabby: {
    stiffness: 150, damping: 12, hopScale: 0.072, hopFloor: 0.016,
    swayAmp: 0.056, swayFreq: 5.8, idleSwayAmp: 0.012, idleSwayFreq: 1.35,
    stepZ: 0.17, quantizeSteps: 0, phaseBias: 1.1,
  },
  tracker: {
    stiffness: 140, damping: 18, hopScale: 0.034, hopFloor: 0.008,
    swayAmp: 0.032, swayFreq: 4.2, idleSwayAmp: 0.006, idleSwayFreq: 0.9,
    stepZ: 0.11, quantizeSteps: 6, phaseBias: 0.8,
  },
  fuzz: {
    stiffness: 105, damping: 12, hopScale: 0.048, hopFloor: 0.01,
    swayAmp: 0.068, swayFreq: 4.4, idleSwayAmp: 0.014, idleSwayFreq: 0.95,
    stepZ: 0.2, quantizeSteps: 0, phaseBias: 2.1,
  },
  clank: {
    stiffness: 165, damping: 20, hopScale: 0.04, hopFloor: 0.01,
    swayAmp: 0.028, swayFreq: 4.0, idleSwayAmp: 0.005, idleSwayFreq: 0.8,
    stepZ: 0.12, quantizeSteps: 4, phaseBias: 1.6,
  },
  chip: {
    stiffness: 185, damping: 13, hopScale: 0.082, hopFloor: 0.02,
    swayAmp: 0.062, swayFreq: 7.4, idleSwayAmp: 0.014, idleSwayFreq: 1.85,
    stepZ: 0.15, quantizeSteps: 0, phaseBias: 2.9,
  },
  neon: {
    stiffness: 92, damping: 14, hopScale: 0.042, hopFloor: 0.01,
    swayAmp: 0.064, swayFreq: 3.1, idleSwayAmp: 0.015, idleSwayFreq: 0.85,
    stepZ: 0.16, quantizeSteps: 0, phaseBias: 3.5,
  },
  folio: {
    stiffness: 84, damping: 15, hopScale: 0.028, hopFloor: 0.006,
    swayAmp: 0.026, swayFreq: 2.4, idleSwayAmp: 0.006, idleSwayFreq: 0.72,
    stepZ: 0.1, quantizeSteps: 0, phaseBias: 4.1,
  },
  clacker: {
    stiffness: 195, damping: 14, hopScale: 0.066, hopFloor: 0.018,
    swayAmp: 0.046, swayFreq: 6.4, idleSwayAmp: 0.01, idleSwayFreq: 1.5,
    stepZ: 0.16, quantizeSteps: 5, phaseBias: 4.7,
  },
  cue: {
    stiffness: 108, damping: 13, hopScale: 0.046, hopFloor: 0.012,
    swayAmp: 0.058, swayFreq: 3.6, idleSwayAmp: 0.011, idleSwayFreq: 1.0,
    stepZ: 0.14, quantizeSteps: 0, phaseBias: 5.2,
  },
  watt: {
    stiffness: 205, damping: 12, hopScale: 0.078, hopFloor: 0.018,
    swayAmp: 0.054, swayFreq: 6.9, idleSwayAmp: 0.013, idleSwayFreq: 1.65,
    stepZ: 0.17, quantizeSteps: 0, phaseBias: 0.2,
  },
};

export function getMotionProfile(id: string): MotionProfile {
  return CAST_PROFILES[id.trim().toLowerCase()] ?? DEFAULT_PROFILE;
}

export function sampleProfileSway(p: MotionProfile, timeSec: number, seed: number, singing: boolean): number {
  const freq = singing ? p.swayFreq : p.idleSwayFreq;
  const amp = singing ? p.swayAmp : p.idleSwayAmp;
  const raw = Math.sin(timeSec * freq + p.phaseBias + seed * 0.7);
  if (p.quantizeSteps > 0 && singing) {
    return (Math.round(raw * p.quantizeSteps) / p.quantizeSteps) * amp;
  }
  return raw * amp;
}
