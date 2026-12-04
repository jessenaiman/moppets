/**
 * Pure Procedural Locomotion, Turn Banking & Director Cue Kinematics (`S-26` / `S-27`).
 *
 * Follows `threejs-procedural-animation`:
 *  - Driven strictly by elapsed/remaining seconds and displacement-locked `stridePhase`
 *  - Area-conserving squash & stretch (`squashX * stretchY ≈ 1`)
 *  - Bounded cue/rally anticipation & hop envelope that settles to exact terminal rest (`0`)
 */

export interface ProceduralMotionEnvelope {
  readonly hopY: number;
  readonly squashX: number;
  readonly stretchY: number;
  readonly leanRad: number;
  readonly actionClip: "idle" | "walk" | "sing" | "cheer";
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const resolveActorProceduralKinematics = (params: {
  readonly speed: number;
  readonly stridePhase: number;
  readonly bankRad: number;
  readonly singing: boolean;
  readonly cueRemainingSec: number;
}): ProceduralMotionEnvelope => {
  const walking = params.speed > 0.12;
  const speedWeight = clamp(params.speed / 2.4, 0, 1);

  let hopY = 0;
  let stretchDelta = 0;
  let leanRad = clamp(params.bankRad, -0.16, 0.16);
  let actionClip: ProceduralMotionEnvelope["actionClip"] = "idle";

  if (walking) {
    const strideSin = Math.abs(Math.sin(params.stridePhase));
    hopY += strideSin * 0.058 * speedWeight;
    stretchDelta += (strideSin - 0.5) * 0.045 * speedWeight;
    actionClip = "walk";
  }

  // Analytic bounded director Cue / Rally gesture (`0.9s` window: anticipation dip -> hop -> exact terminal rest)
  if (params.cueRemainingSec > 0.001) {
    const u = clamp(1 - params.cueRemainingSec / 0.9, 0, 1);
    if (u < 0.22) {
      // Quick anticipation crouch
      const a = Math.sin((u / 0.22) * Math.PI);
      stretchDelta -= a * 0.065;
    } else if (u < 0.78) {
      // Upward cue hop arc
      const h = Math.sin(((u - 0.22) / 0.56) * Math.PI);
      hopY += h * 0.095;
      stretchDelta += h * 0.075;
    }
    // At u >= 0.78 -> terminal settle to exact rest (0)
    actionClip = "cheer";
  } else if (params.singing) {
    actionClip = walking ? "walk" : "sing";
  }

  const stretchY = clamp(1 + stretchDelta, 0.9, 1.12);
  const squashX = clamp(1 / Math.sqrt(stretchY), 0.92, 1.08);

  return {
    hopY,
    squashX,
    stretchY,
    leanRad,
    actionClip,
  };
};
