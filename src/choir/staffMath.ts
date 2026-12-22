/**
 * Pure notation & pitch math for VexFlow musical staff rendering and note editing.
 * Engine-free: imports only pure music/songbook modules (verified by tests/engine-free.test.ts).
 */
import { scalePitch, type KeyName, type ScaleMode } from "./music.ts";

/** Map a target MIDI pitch back to the nearest integer scale degree for a lead-sheet note. */
export function midiToScaleDegree(
  targetMidi: number,
  refEventMidi: number,
  refDegree: number,
  key: KeyName,
  mode: ScaleMode,
): number {
  const octaveShift = 12 * Math.round((refEventMidi - scalePitch(refDegree, key, mode)) / 12);
  let best = refDegree;
  let bestDist = Infinity;
  for (let d = refDegree - 14; d <= refDegree + 14; d++) {
    const dist = Math.abs(scalePitch(d, key, mode) + octaveShift - targetMidi);
    if (dist < bestDist || (dist === bestDist && Math.abs(d - refDegree) < Math.abs(best - refDegree))) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

/** Shift a raw MIDI pitch by `steps` scale degrees (for non-lead-sheet pieces). */
export function shiftMidiByScaleSteps(midi: number, steps: number, key: KeyName, mode: ScaleMode): number {
  let d0 = 0;
  let bestDist = Infinity;
  for (let d = -21; d <= 28; d++) {
    const dist = Math.abs(scalePitch(d, key, mode) - midi);
    if (dist < bestDist) {
      bestDist = dist;
      d0 = d;
    }
  }
  const shifted = scalePitch(d0 + steps, key, mode);
  return Math.max(36, Math.min(92, shifted));
}
