import type { WattHeadRig, WattViseme } from './parts/headMouthAndHat';
import type { WattHandPose, WattLimbsRig } from './parts/limbsHandsAndShoes';
import type { WattTorsoRig } from './parts/torsoJacketAndTail';

export interface WattAnimationAction {
  id: string;
  label: string;
  loop: boolean;
}

export interface WattAnimationController {
  actions: WattAnimationAction[];
  readonly active: string;
  play: (id: string) => void;
  stop: () => void;
  update: (dt: number) => void;
  subscribe: (listener: (activeId: string) => void) => () => void;
}

export function createWattAnimationController(
  head: WattHeadRig | undefined,
  limbs: WattLimbsRig | undefined,
  torso: WattTorsoRig | undefined,
): WattAnimationController {
  const actions: WattAnimationAction[] = [
    { id: 'idle', label: 'Idle Breath & Pilot Glow', loop: true },
    { id: 'sing-visemes', label: 'Speaking shapes', loop: true },
    { id: 'point-and-pinch', label: 'Point & Pinch', loop: true },
    { id: 'count-in', label: 'Bandleader 4-Count', loop: false },
    { id: 'walk-cycle', label: 'Walk Cycle (Y=0 Roll)', loop: true },
    { id: 'spark-surge', label: 'Spark Surge · 18° Rocker', loop: false },
  ];

  let active = 'idle';
  let elapsed = 0;
  let oneShotRemaining = 0;
  const listeners = new Set<(id: string) => void>();

  const notify = (): void => {
    for (const l of listeners) l(active);
  };

  const applyStopMotionQuantize = (t: number, fps = 12): number => Math.floor(t * fps) / fps;

  const update = (dt: number): void => {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;
    if (oneShotRemaining > 0) {
      oneShotRemaining -= safeDt;
      if (oneShotRemaining <= 0) {
        active = 'idle';
        elapsed = 0;
        notify();
      }
    }

    // 24fps twos (12Hz stepped stop-motion cadence) for authentic puppet weight
    const q = applyStopMotionQuantize(elapsed, 12);
    const tailDelay = applyStopMotionQuantize(Math.max(0, elapsed - 0.083), 12);

    // Clear channels that a subsequent action does not key.
    if (limbs && active !== 'walk-cycle') {
      limbs.hipRight.rotation.x = limbs.hipLeft.rotation.x = 0;
      limbs.ankleRight.rotation.x = limbs.ankleLeft.rotation.x = 0;
      limbs.toeRollRight.rotation.x = limbs.toeRollLeft.rotation.x = 0;
    }
    if (torso && active !== 'walk-cycle') torso.torsoGroup.position.y = 0;
    if (limbs && active !== 'point-and-pinch') limbs.handRight.wristBone.rotation.set(0,0,0);
    if (active === 'idle') {
      head?.setViseme('REST', 0.8 + 0.2 * Math.sin(q * 2.4));
      if (head) {
        head.headGroup.rotation.set(0.02 * Math.sin(q * 1.6), 0.05 * Math.sin(q * 0.9), 0.02 * Math.cos(q * 1.1));
      }
      torso?.setRocker(false);
      if (torso) {
        torso.tailBase.rotation.set(0.02 * Math.sin(tailDelay * 1.8), 0.06 * Math.cos(tailDelay * 1.2), 0);
      }
      if (limbs) {
        limbs.shoulderRight.rotation.set(-0.06, 0, -0.22);
        limbs.shoulderLeft.rotation.set(-0.06, 0, 0.22);
        limbs.elbowRight.rotation.set(-0.22, 0, 0);
        limbs.elbowLeft.rotation.set(-0.22, 0, 0);
        limbs.handRight.setPose('REST');
        limbs.handLeft.setPose('REST');
        limbs.toeRollRight.rotation.x = 0;
        limbs.toeRollLeft.rotation.x = 0;
      }
      return;
    }

    if (active === 'sing-visemes') {
      const seq: WattViseme[] = ['AH', 'EE', 'OO', 'FV_TH', 'AH', 'M_BP'];
      const v = seq[Math.floor(q * 3.0) % seq.length];
      head?.setViseme(v, 1.0);
      if (head) {
        head.headGroup.rotation.set(-0.06 + 0.05 * Math.sin(q * 5.0), 0.08 * Math.sin(q * 2.5), 0);
      }
      torso?.setRocker(v === 'AH' || v === 'M_BP');
      if (torso) {
        torso.tailBase.rotation.set(0.04 * Math.sin(tailDelay * 4.0), 0.09 * Math.sin(tailDelay * 2.5), 0);
      }
      if (limbs) {
        limbs.shoulderRight.rotation.set(-0.42 + 0.14 * Math.sin(q * 3.5), 0, -0.26);
        limbs.elbowRight.rotation.set(-0.55 - 0.12 * Math.sin(q * 3.5), 0, 0);
        limbs.handRight.setPose(v === 'AH' ? 'OPEN_PALM' : 'MIC_GRIP');
        limbs.shoulderLeft.rotation.set(-0.18, 0, 0.24);
        limbs.elbowLeft.rotation.set(-0.32, 0, 0);
        limbs.handLeft.setPose('REST');
      }
      return;
    }

    if (active === 'point-and-pinch') {
      const poses: WattHandPose[] = ['OPEN_PALM', 'POINT', 'PINCH', 'MIC_GRIP', 'FIST'];
      const p = poses[Math.floor(q * 1.1) % poses.length];
      head?.setViseme('EE', 0.65);
      torso?.setRocker(p === 'POINT');
      if (limbs) {
        limbs.shoulderRight.rotation.set(-0.68, 0.18, -0.22);
        limbs.elbowRight.rotation.set(-0.45, 0, 0);
        limbs.handRight.wristBone.rotation.set(-0.15, 0.25 * Math.sin(q * 2.2), 0);
        limbs.handRight.setPose(p);
        limbs.shoulderLeft.rotation.set(-0.45, -0.15, 0.24);
        limbs.elbowLeft.rotation.set(-0.52, 0, 0);
        limbs.handLeft.setPose(p === 'POINT' ? 'PINCH' : 'OPEN_PALM');
      }
      return;
    }

    if (active === 'count-in') {
      const beat = Math.floor(q * 2.0) % 4;
      head?.setViseme(beat % 2 === 0 ? 'AH' : 'OO', 0.9);
      torso?.setRocker(beat === 0 || beat === 2);
      if (head) {
        head.headGroup.rotation.set(0.08 * Math.sin(q * 6.28), 0, 0);
      }
      if (limbs) {
        limbs.shoulderRight.rotation.set(-0.55 - 0.22 * Math.sin(q * 6.28), 0, -0.22);
        limbs.elbowRight.rotation.set(-0.45, 0, 0);
        limbs.handRight.setPose('POINT');
        limbs.toeRollRight.rotation.x = Math.max(0, Math.sin(q * 6.28)) * 0.35;
      }
      return;
    }

    if (active === 'walk-cycle') {
      const w = Math.sin(q * 4.5);
      const wc = Math.cos(q * 4.5);
      head?.setViseme('REST', 0.7);
      torso?.setRocker(false);
      if (torso) {
        torso.torsoGroup.position.y = Math.abs(w) * 0.018;
        torso.tailBase.rotation.set(0.05 * wc, 0.12 * w, 0);
      }
      if (limbs) {
        limbs.hipRight.rotation.x = w * 0.32;
        limbs.hipLeft.rotation.x = -w * 0.32;
        limbs.ankleRight.rotation.order = limbs.ankleLeft.rotation.order = "ZXY";
        limbs.ankleRight.rotation.x = -w * 0.32;
        limbs.ankleLeft.rotation.x = w * 0.32;
        limbs.toeRollRight.rotation.x = Math.max(0, -wc) * 0.42;
        limbs.toeRollLeft.rotation.x = Math.max(0, wc) * 0.42;
        limbs.shoulderRight.rotation.set(-w * 0.35, 0, -0.22);
        limbs.shoulderLeft.rotation.set(w * 0.35, 0, 0.22);
        limbs.handRight.setPose('REST');
        limbs.handLeft.setPose('REST');
      }
      return;
    }

    if (active === 'spark-surge') {
      head?.setViseme('AH', 1.25);
      torso?.setRocker(true);
      if (torso) {
        torso.tailBase.rotation.set(0.08 * Math.sin(q * 12), 0.16 * Math.cos(q * 12), 0);
      }
      if (limbs) {
        limbs.shoulderRight.rotation.set(-0.85, 0, -0.45);
        limbs.shoulderLeft.rotation.set(-0.85, 0, 0.45);
        limbs.handRight.setPose('OPEN_PALM');
        limbs.handLeft.setPose('OPEN_PALM');
      }
    }
  };

  return {
    actions,
    get active() { return active; },
    play: (id: string) => {
      const found = actions.find((a) => a.id === id);
      if (!found) return;
      active = id;
      elapsed = 0;
      oneShotRemaining = found.loop ? 0 : 2.6;
      notify();
    },
    stop: () => {
      active = 'idle';
      elapsed = 0;
      oneShotRemaining = 0;
      notify();
    },
    update,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(active);
      return () => listeners.delete(listener);
    },
  };
}
