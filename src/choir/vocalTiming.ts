/**
 * Flat `Float32Array` vocal telemetry stride buffer (`TeleTrack` pattern, `S-18` Req 3):
 * One contiguous `Float32Array` (`hops * VOCAL_TIMING_STRIDE`) per singing stem replaces 10
 * parallel `number[]` arrays while preserving exact 60 Hz articulator, viseme, and RMS lookups.
 */

export const VOCAL_TIMING_STRIDE = 10;
export const VT_RMS = 0;
export const VT_VISEME = 1;
export const VT_VOICING = 2;
export const VT_OPEN = 3;
export const VT_JAW = 4;
export const VT_ROUND = 5;
export const VT_LIP_WIDTH = 6;
export const VT_LABIODENTAL = 7;
export const VT_MOUTH_PRESSURE = 8;
export const VT_F0 = 9;

export interface VocalTiming {
  readonly framesPerSecond: number;
  readonly hops: number;
  /** Per-singer flat interleaved `Float32Array` (`hops * VOCAL_TIMING_STRIDE`). */
  readonly tracks: Record<string, Float32Array>;
}

export interface VocalArticSample {
  readonly open: number;
  readonly jaw: number;
  readonly round: number;
  readonly lipWidth: number;
  readonly labiodental: number;
  readonly mouthPressure: number;
  readonly f0: number;
  readonly voicing: number;
}

export function createVocalTeleBuffer(hops: number): Float32Array {
  const buf = new Float32Array(Math.max(0, hops) * VOCAL_TIMING_STRIDE);
  for (let i = VT_LIP_WIDTH; i < buf.length; i += VOCAL_TIMING_STRIDE) {
    buf[i] = 0.5;
  }
  return buf;
}

let liveVocalTiming: VocalTiming | undefined;

export function setLiveVocalTiming(timing: VocalTiming | undefined): void {
  liveVocalTiming = timing;
}

export function getLiveVocalTiming(): VocalTiming | undefined {
  return liveVocalTiming;
}

export function vocalLevelAt(timing: VocalTiming | undefined, singerId: string, seconds: number): number | undefined {
  const buf = timing?.tracks[singerId];
  if (!timing || !buf) return;
  const idx = Math.floor(seconds * timing.framesPerSecond);
  if (idx < 0 || idx >= timing.hops) return 0;
  const rms = buf[idx * VOCAL_TIMING_STRIDE + VT_RMS] ?? 0;
  return rms < 0.008 ? 0 : Math.min(1, rms * 5);
}

/** True if the singer has audible vocal RMS anywhere within ±windowSec (prevents idle<->sing body flashing on consonants). */
export function vocalPhraseActiveAt(
  timing: VocalTiming | undefined,
  singerId: string,
  seconds: number,
  windowSec = 0.28,
): boolean | undefined {
  const buf = timing?.tracks[singerId];
  if (!timing || !buf || timing.hops <= 0) return;
  const center = Math.floor(seconds * timing.framesPerSecond);
  const span = Math.max(1, Math.round(windowSec * timing.framesPerSecond));
  const lo = Math.max(0, center - span);
  const hi = Math.min(timing.hops - 1, center + span);
  for (let i = lo; i <= hi; i++) {
    if ((buf[i * VOCAL_TIMING_STRIDE + VT_RMS] ?? 0) >= 0.012) return true;
  }
  return false;
}

export function visemeAt(timing: VocalTiming | undefined, singerId: string, seconds: number): number | undefined {
  const buf = timing?.tracks[singerId];
  if (!timing || !buf) return;
  const idx = Math.floor(seconds * timing.framesPerSecond);
  return idx >= 0 && idx < timing.hops ? buf[idx * VOCAL_TIMING_STRIDE + VT_VISEME] : undefined;
}

/**
 * Deterministically sample continuous CHIMERA mouth/face articulators at `seconds`.
 * Averages over ±18ms to remove single-hop jitter while preserving strict bilabial closures
 * (`open === 0` at center hop stays closed so `/m b p/` never blurs open across neighboring vowels).
 */
export function vocalArticAt(
  timing: VocalTiming | undefined,
  singerId: string,
  seconds: number,
): VocalArticSample | undefined {
  const buf = timing?.tracks[singerId];
  if (!timing || !buf || timing.hops <= 0) return;

  const center = Math.floor(seconds * timing.framesPerSecond);
  const half = Math.max(1, Math.round(0.018 * timing.framesPerSecond));
  const lo = Math.max(0, center - half);
  const hi = Math.min(timing.hops - 1, center + half);
  if (hi < lo) {
    return { open: 0, jaw: 0, round: 0, lipWidth: 0.5, labiodental: 0, mouthPressure: 0, f0: 0, voicing: 0 };
  }

  let oSum = 0;
  let jSum = 0;
  let rSum = 0;
  let wSum = 0;
  let lSum = 0;
  let pSum = 0;
  let fSum = 0;
  let fCount = 0;
  let vSum = 0;
  let n = 0;

  for (let i = lo; i <= hi; i++) {
    const base = i * VOCAL_TIMING_STRIDE;
    oSum += buf[base + VT_OPEN]!;
    jSum += buf[base + VT_JAW]!;
    rSum += buf[base + VT_ROUND]!;
    wSum += buf[base + VT_LIP_WIDTH]!;
    lSum += buf[base + VT_LABIODENTAL]!;
    pSum += buf[base + VT_MOUTH_PRESSURE]!;
    vSum += buf[base + VT_VOICING]!;
    const fi = buf[base + VT_F0]!;
    if (fi > 20) {
      fSum += fi;
      fCount++;
    }
    n++;
  }

  const centerOpen =
    center >= 0 && center < timing.hops ? buf[center * VOCAL_TIMING_STRIDE + VT_OPEN]! : 0;
  const open = centerOpen <= 0.01 ? 0 : oSum / n;

  return {
    open,
    jaw: jSum / n,
    round: rSum / n,
    lipWidth: wSum / n,
    labiodental: lSum / n,
    mouthPressure: pSum / n,
    f0: fCount > 0 ? fSum / fCount : 0,
    voicing: vSum / n,
  };
}
