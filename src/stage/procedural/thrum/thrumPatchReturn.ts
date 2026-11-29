import * as T from "three";

/** Pose the patch hand from the physical pivot to the return knob, then let the two meters decay. */
export function thrumPatchReturn(): T.AnimationClip {
  const duration = 4;
  const times = Array.from({ length: 97 }, (_, i) => duration * i / 96);
  const tracks = new Map<string, number[]>();
  const write = (name: string, rotation: T.Quaternion) => {
    const samples = tracks.get(name) ?? [];
    samples.push(...rotation.toArray());
    tracks.set(name, samples);
  };
  const turn = (name: string, x: number, y: number, z: number) =>
    write(name, new T.Quaternion().setFromEuler(new T.Euler(x, y, z)));
  const shoulder = new T.Vector3(-.28, 1.36, 0);
  const restingTip = new T.Vector3(-.43, .84, .09);
  const contact = new T.Vector3(-.109, 1.016, .190);
  const upper = new T.Vector3(0, -.265, 0);
  const forearm = new T.Vector3(.013, -.295, .072);
  for (const t of times) {
    const ease = (from: number, to: number) => T.MathUtils.smoothstep(t, from, to);
    const reach = ease(.35, 1.28) * (1 - ease(2.9, 3.82));
    const catchEcho = ease(1.3, 1.68) * (1 - ease(2.48, 3.34));
    const tip = restingTip.clone().lerp(contact, reach);
    tip.z += .065 * Math.sin(reach * Math.PI);
    const axis = tip.sub(shoulder);
    const distance = axis.length();
    axis.normalize();
    const pole = new T.Vector3(-1, 0, -.2);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    const along = (upper.lengthSq() - forearm.lengthSq() + distance * distance) / (2 * distance);
    const elbow = axis.clone().multiplyScalar(along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, upper.lengthSq() - along * along)));
    const upperRotation = new T.Quaternion().setFromUnitVectors(upper.clone().normalize(), elbow.clone().normalize());
    const foreDirection = axis.multiplyScalar(distance).sub(elbow).normalize();
    const foreRotation = new T.Quaternion().setFromUnitVectors(forearm.clone().normalize(), foreDirection);
    write("ArmLeft", upperRotation);
    write("ElbowLeft", upperRotation.clone().invert().multiply(foreRotation));
    turn("ArmRight", -.06 - .51 * catchEcho, 0, .27 + .83 * catchEcho);
    turn("ElbowRight", -.13 - 1.48 * catchEcho, 0, .09 + .40 * catchEcho);
    turn("WristRight", .08 - .19 * catchEcho, -.20 * catchEcho, .12 * catchEcho);
    for (let i = 0; i < 4; i++) {
      turn("FingerRight" + i, .22 * (1 - catchEcho), 0, (i-1.5) * .13 * catchEcho);
      turn("FingerLeft" + i, i === 2 ? 0 : .26 * reach, 0, 0);
    }
    turn("MeterHead", .125 * reach, -.17 * reach + .18 * catchEcho, -.03 * reach);
    turn("ReturnControl", 0, 0, -.83 * catchEcho);
    turn("TapeReel", 0, 0, 2 * Math.PI * t / duration);
    for (const [side, lag] of [["Left", 0], ["Right", .20]] as const) {
      const age = Math.max(0, t - 1.28 - lag);
      const envelope = Math.min(1, age / .095) * Math.exp(-2.4 * Math.max(0, age-.095));
      turn("Needle" + side, 0, 0, -.39 + 1.02 * envelope);
    }
  }
  return new T.AnimationClip("patch return", duration, [...tracks].map(([name, samples]) =>
    new T.QuaternionKeyframeTrack(name + ".quaternion", times, samples)));
}
