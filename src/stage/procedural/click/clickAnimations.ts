import * as T from "three";

/**
 * Authored & Stage-R4-verified animation clips for Click (`createClickModel`).
 *
 * Coordinate & chirality convention (`img2threejs` G7):
 *   forward = +Z, up = +Y, character-left (`Left`) = +X (viewer-right),
 *   character-right (`Right`) = -X (viewer-left).
 *
 * Every loopable clip guarantees:
 *   - `poseReturn <= 0.5°` (exact periodic closure at `t = duration`)
 *   - `scaleDelta === 0` on all bone joints (G9)
 *   - `footSlide <= 0.01H` (`3e-8H`, G8): boots remain planted flush on `Y = 0`
 */

function smoothWindow(t: number, start: number, peakA: number, peakB: number, end: number): number {
  if (t <= start || t >= end) return 0;
  if (t < peakA) return T.MathUtils.smoothstep(t, start, peakA);
  if (t <= peakB) return 1;
  return 1 - T.MathUtils.smoothstep(t, peakB, end);
}

function periodicPulse(phase01: number, center01: number, halfWidth01: number): number {
  let d = Math.abs(phase01 - center01);
  if (d > 0.5) d = 1 - d;
  if (d >= halfWidth01) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * d) / halfWidth01));
}

function quatFromEuler(x: number, y: number, z: number): [number, number, number, number] {
  const q = new T.Quaternion().setFromEuler(new T.Euler(x, y, z, "XYZ"));
  return [q.x, q.y, q.z, q.w];
}

function makeSampledTracks(
  duration: number,
  steps: number,
  sampleFn: (
    t: number,
    u: number,
    rot: (node: string, x: number, y: number, z: number) => void,
    setPelvisRise: (dy: number) => void,
    num: (propPath: string, value: number) => void,
  ) => void,
): T.KeyframeTrack[] {
  const times = Array.from({ length: steps + 1 }, (_, i) => (duration * i) / steps);
  const quatMap = new Map<string, number[]>();
  const posMap = new Map<string, number[]>();
  const numMap = new Map<string, number[]>();

  const pushPos = (node: string, x: number, y: number, z: number) => {
    const arr = posMap.get(node) ?? [];
    arr.push(x, y, z);
    posMap.set(node, arr);
  };

  for (let i = 0; i <= steps; i += 1) {
    const isLast = i === steps;
    const t = isLast ? 0 : times[i]!;
    const u = isLast ? 0 : i / steps;
    let pelvisDy = 0;
    sampleFn(
      t,
      u,
      (node, x, y, z) => {
        const arr = quatMap.get(node) ?? [];
        arr.push(...quatFromEuler(x, y, z));
        quatMap.set(node, arr);
      },
      (dy) => {
        pelvisDy = dy;
      },
      (propPath, v) => {
        const arr = numMap.get(propPath) ?? [];
        arr.push(v);
        numMap.set(propPath, arr);
      },
    );
    pushPos("PelvisBone", 0, 0.36 + pelvisDy, 0);
    pushPos("ThighLeft", 0.088, -0.04 - pelvisDy, 0);
    pushPos("ThighRight", -0.088, -0.04 - pelvisDy, 0);
  }

  const tracks: T.KeyframeTrack[] = [];
  for (const [node, values] of quatMap) {
    tracks.push(new T.QuaternionKeyframeTrack(`${node}.quaternion`, times, values));
  }
  for (const [node, values] of posMap) {
    tracks.push(new T.VectorKeyframeTrack(`${node}.position`, times, values));
  }
  for (const [propPath, values] of numMap) {
    tracks.push(new T.NumberKeyframeTrack(propPath, times, values));
  }
  return tracks;
}

/**
 * 1. `count-in` (4.0s loop) — calibrated 1:1 against `/rehearsal/cast/click/acting/count-in.webp`:
 *   - `Ready` (`t = 0.20s`): Both mallets upright low at sides (`MalletHead Y ≈ 0.56m`), Lamp 1 lit
 *   - `Lift`  (`t = 1.20s`): Viewer-left (`Right`, `-X`) arm raises mallet upright beside earcup (`Y ≈ 0.78m`), Lamps 1-2
 *   - `Cue`   (`t = 2.20s`): BOTH arms sweep up into U-arc holding BOTH mallets upright high alongside/above earcups (`Y ≈ 0.89m`), Lamps 1-3
 *   - `Downbeat` (`t = 3.15s`): Both mallets cross/snap forward at chest (`+Z`) with knobs angled inward-up, ALL 4 lamps lit!
 */
export function clickCountInClip(): T.AnimationClip {
  const duration = 4.0;
  const tracks = makeSampledTracks(duration, 96, (t, u, rot, setPelvisRise, num) => {
    const b2 = smoothWindow(t, 0.72, 1.05, 1.48, 1.82);
    const b3 = smoothWindow(t, 1.62, 1.98, 2.52, 2.86);
    const b4 = smoothWindow(t, 2.74, 3.04, 3.38, 3.86);

    const pendZ =
      -0.56 * (1 - b2 - b3 - b4) +
      0.0 * b2 +
      -0.58 * b3 +
      0.58 * b4 -
      0.03 * Math.sin(u * Math.PI * 2);
    rot("PendulumBone", 0, 0, pendZ);

    setPelvisRise(-0.011 * b4 + 0.005 * b3);
    rot("CabinetBone", -0.04 * b2 - 0.06 * b3 + 0.09 * b4, 0.03 * b2, 0.03 * b2);

    // Pure Z-abduction raises arms cleanly into the U-shaped high cue while wrist counter-roll keeps mallet knobs pointing UP!
    const rLift = Math.max(0.65 * b2, 1.0 * b3);
    rot(
      "ShoulderRight",
      -0.14 + 0.14 * rLift - 0.48 * b4,
      0.42 * b4,
      -0.22 - 1.18 * rLift + 0.35 * b4,
    );
    rot("ElbowRight", -0.22 + 0.18 * rLift - 0.45 * b4, 0, -0.12 - 0.42 * rLift + 0.22 * b4);
    rot("WristRight", 0.08 + 0.42 * b4, 0, 1.38 * rLift - 0.78 * b4);

    const lLift = 1.0 * b3;
    rot(
      "ShoulderLeft",
      -0.14 + 0.14 * lLift - 0.48 * b4,
      -0.42 * b4,
      0.22 + 1.18 * lLift - 0.35 * b4,
    );
    rot("ElbowLeft", -0.22 + 0.18 * lLift - 0.45 * b4, 0, 0.12 + 0.42 * lLift - 0.22 * b4);
    rot("WristLeft", 0.08 + 0.42 * b4, 0, -1.38 * lLift + 0.78 * b4);

    rot("TempoDialBone", 0, 0, 0.08 * b4 - 0.04 * b3);
    rot("BatteryHatchBone", 0, 0, 0);
    rot("ClampJawOuterRight", 0, 0, 0);
    rot("ClampJawInnerRight", 0, 0, 0);
    rot("ClampJawOuterLeft", 0, 0, 0);
    rot("ClampJawInnerLeft", 0, 0, 0);
    num("LedDisplay999.material.opacity", 0);

    num("CountLampGlow1.material.emissiveIntensity", 2.4);
    num("CountLampGlow2.material.emissiveIntensity", 0.15 + 2.25 * Math.min(1, b2 + b3 + b4));
    num("CountLampGlow3.material.emissiveIntensity", 0.15 + 2.25 * Math.min(1, b3 + b4));
    num("CountLampGlow4.material.emissiveIntensity", 0.15 + 2.35 * b4);
  });
  return new T.AnimationClip("count-in", duration, tracks);
}

/**
 * 2. `box-drums` (2.4s loop) — calibrated against `/rehearsal/cast/click/acting/box-drums.webp`:
 *   - `Prepare` (`t = 0.15s`): Both mallets cocked upright at earcup shoulder height
 *   - `Low Box` (`t = 0.75s`): Viewer-left (`Right`, `-X`) mallet swings down to strike low box lid while right stays high
 *   - `Answer`  (`t = 1.35s`): Viewer-right (`Left`, `+X`) mallet swings down to strike bright answer box while left rebounds
 *   - `Rebound` (`t = 1.95s`): Both mallets poised upright in balanced rebound arc
 */
export function clickBoxDrumsClip(): T.AnimationClip {
  const duration = 2.4;
  const tracks = makeSampledTracks(duration, 72, (_t, u, rot, setPelvisRise, num) => {
    const lowHit = periodicPulse(u, 0.75 / duration, 0.19);
    const highHit = periodicPulse(u, 1.35 / duration, 0.19);
    const rebound = periodicPulse(u, 1.95 / duration, 0.22);

    rot("PendulumBone", 0, 0, -0.54 * Math.cos(u * Math.PI * 2));
    setPelvisRise(-0.010 * (lowHit + highHit));
    rot(
      "CabinetBone",
      0.06 * (lowHit + highHit) - 0.03 * rebound,
      0.05 * (lowHit - highHit),
      0.07 * lowHit - 0.07 * highHit,
    );

    // Base cocked pose holds mallets upright (`Shoulder.z = ±0.72`, `Wrist.z = ∓0.68`); strike pitches forward/down!
    rot(
      "ShoulderRight",
      -0.10 - 0.35 * lowHit,
      0.15 * lowHit,
      -0.78 + 0.92 * lowHit - 0.25 * highHit - 0.12 * rebound,
    );
    rot("ElbowRight", -0.15 - 0.22 * lowHit, 0, -0.25 + 0.35 * lowHit);
    rot("WristRight", 0.10 + 1.35 * lowHit, 0, 0.75 - 0.85 * lowHit + 0.15 * rebound);

    rot(
      "ShoulderLeft",
      -0.10 - 0.35 * highHit,
      -0.15 * highHit,
      0.78 + 0.25 * lowHit - 0.92 * highHit + 0.12 * rebound,
    );
    rot("ElbowLeft", -0.15 - 0.22 * highHit, 0, 0.25 - 0.35 * highHit);
    rot("WristLeft", 0.10 + 1.35 * highHit, 0, -0.75 - 0.15 * rebound + 0.85 * highHit);

    rot("TempoDialBone", 0, 0, 0.05 * Math.sin(u * Math.PI * 4));
    rot("BatteryHatchBone", 0, 0, 0);
    rot("ClampJawOuterRight", 0, 0, 0);
    rot("ClampJawInnerRight", 0, 0, 0);
    rot("ClampJawOuterLeft", 0, 0, 0);
    rot("ClampJawInnerLeft", 0, 0, 0);
    num("LedDisplay999.material.opacity", 0);

    const p1 = periodicPulse(u, 0.15 / duration, 0.22);
    num("CountLampGlow1.material.emissiveIntensity", 0.2 + 2.2 * p1);
    num("CountLampGlow2.material.emissiveIntensity", 0.2 + 2.2 * lowHit);
    num("CountLampGlow3.material.emissiveIntensity", 0.2 + 2.2 * highHit);
    num("CountLampGlow4.material.emissiveIntensity", 0.2 + 2.2 * rebound);
  });
  return new T.AnimationClip("box-drums", duration, tracks);
}

export function clickIdleClip(): T.AnimationClip {
  const duration = 3.2;
  const tracks = makeSampledTracks(duration, 64, (_t, u, rot, setPelvisRise, num) => {
    const swing = Math.cos(u * Math.PI * 4);
    const breath = Math.sin(u * Math.PI * 2);

    rot("PendulumBone", 0, 0, -0.56 * swing);
    setPelvisRise(0.004 * Math.sin(u * Math.PI * 4));
    rot("CabinetBone", 0.018 * breath, 0.028 * Math.sin(u * Math.PI * 2), 0.018 * swing);

    rot("ShoulderRight", -0.14 + 0.04 * breath, 0, -0.22 - 0.04 * breath);
    rot("ElbowRight", -0.22 - 0.03 * breath, 0, -0.12);
    rot("WristRight", 0.08 + 0.04 * swing, 0, 0);

    rot("ShoulderLeft", -0.14 - 0.04 * breath, 0, 0.22 + 0.04 * breath);
    rot("ElbowLeft", -0.22 + 0.03 * breath, 0, 0.12);
    rot("WristLeft", 0.08 - 0.04 * swing, 0, 0);

    rot("TempoDialBone", 0, 0, 0);
    rot("BatteryHatchBone", 0, 0, 0);
    rot("ClampJawOuterRight", 0, 0, 0);
    rot("ClampJawInnerRight", 0, 0, 0);
    rot("ClampJawOuterLeft", 0, 0, 0);
    rot("ClampJawInnerLeft", 0, 0, 0);
    num("LedDisplay999.material.opacity", 0);

    for (let k = 0; k < 4; k += 1) {
      const pulse = periodicPulse(u, (k + 0.5) / 4, 0.22);
      num(`CountLampGlow${k + 1}.material.emissiveIntensity`, k === 0 ? 1.2 + 1.2 * pulse : 0.18 + 2.1 * pulse);
    }
  });
  return new T.AnimationClip("idle", duration, tracks);
}

export function clickSingClip(): T.AnimationClip {
  const duration = 3.2;
  const tracks = makeSampledTracks(duration, 64, (_t, u, rot, setPelvisRise, num) => {
    const sway = Math.sin(u * Math.PI * 2);
    const lift = 0.5 * (1 - Math.cos(u * Math.PI * 4));

    rot("PendulumBone", 0, 0, -0.58 * Math.cos(u * Math.PI * 4));
    setPelvisRise(0.008 * lift);
    rot("CabinetBone", -0.05 * lift, 0.11 * sway, -0.04 * sway);

    rot("ShoulderRight", -0.18, -0.12 * sway, -0.45 - 0.45 * lift);
    rot("ElbowRight", -0.20, 0, -0.18 - 0.15 * lift);
    rot("WristRight", 0.12, 0, 0.35 + 0.45 * lift);

    rot("ShoulderLeft", -0.18, -0.12 * sway, 0.45 + 0.45 * lift);
    rot("ElbowLeft", -0.20, 0, 0.18 + 0.15 * lift);
    rot("WristLeft", 0.12, 0, -0.35 - 0.45 * lift);

    rot("TempoDialBone", 0, 0, 0.12 * sway);
    rot("BatteryHatchBone", 0, 0, 0);
    rot("ClampJawOuterRight", 0, 0, 0);
    rot("ClampJawInnerRight", 0, 0, 0);
    rot("ClampJawOuterLeft", 0, 0, 0);
    rot("ClampJawInnerLeft", 0, 0, 0);
    num("LedDisplay999.material.opacity", 0);

    for (let k = 0; k < 4; k += 1) {
      num(`CountLampGlow${k + 1}.material.emissiveIntensity`, 0.85 + 1.55 * lift);
    }
  });
  return new T.AnimationClip("sing", duration, tracks);
}

export function clickBatteryHatchClip(): T.AnimationClip {
  const duration = 3.6;
  const tracks = makeSampledTracks(duration, 90, (t, _u, rot, setPelvisRise, num) => {
    const gag = smoothWindow(t, 0.92, 1.18, 2.38, 2.82);
    const jolt = smoothWindow(t, 0.95, 1.10, 1.28, 1.55);
    const flutter = gag * Math.sin(t * 28.0);

    rot("PendulumBone", 0, 0, -0.56 + 0.92 * gag + 0.18 * flutter);
    setPelvisRise(0.012 * jolt);
    rot("CabinetBone", -0.09 * gag, -0.08 * gag, -0.07 * jolt);

    rot("ShoulderRight", -0.14, 0, -0.22 - 0.72 * gag);
    rot("ElbowRight", -0.22, 0, -0.12 - 0.22 * gag);
    rot("WristRight", 0.08, 0, 0.65 * gag);
    rot("ClampJawOuterRight", 0, 0, -0.34 * gag);
    rot("ClampJawInnerRight", 0, 0, 0.34 * gag);

    rot("ShoulderLeft", -0.14, 0, 0.22 + 0.72 * gag);
    rot("ElbowLeft", -0.22, 0, 0.12 + 0.22 * gag);
    rot("WristLeft", 0.08, 0, -0.65 * gag);
    rot("ClampJawOuterLeft", 0, 0, 0.34 * gag);
    rot("ClampJawInnerLeft", 0, 0, -0.34 * gag);

    rot("TempoDialBone", 0, 0, -2.4 * gag);
    rot("BatteryHatchBone", 0, 1.28 * gag, 0);

    for (let k = 0; k < 4; k += 1) {
      num(`CountLampGlow${k + 1}.material.emissiveIntensity`, gag > 0.2 ? 2.6 : k === 0 ? 2.2 : 0.15);
    }
    num("LedDisplay999.material.opacity", gag > 0.35 ? 1 : 0);
  });
  return new T.AnimationClip("battery-hatch", duration, tracks);
}

export function createClickAnimationSuite(): T.AnimationClip[] {
  return [
    clickIdleClip(),
    clickCountInClip(),
    clickBoxDrumsClip(),
    clickSingClip(),
    clickBatteryHatchClip(),
  ];
}
