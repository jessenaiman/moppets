/**
 * 5 AnimationClips (`idle`, `sing`, distance-locked `walk`, `groove`, `surprise`)
 * + 60 fps CHIMERA live driver pulsing Tally's ON-AIR dome & HOOT ticker strip.
 */
import * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";

export interface TallyFrameInput {
  readonly timeSec: number;
  readonly beat: number;
  readonly singing: boolean;
  readonly level: number;
  readonly mouthOpen: boolean;
}

export function createTallyAnimations(): THREE.AnimationClip[] {
  const tau = Math.PI * 2;
  const idle = sampleProceduralClip("idle", 2.4, 24, (u, rot, pos, scl) => {
    const ph = u * tau;
    pos("PelvisBone", 0, 0.34 + Math.sin(ph) * 0.005, 0);
    rot("TorsoBone", Math.sin(ph) * 0.025, 0, Math.sin(ph * 0.5) * 0.02);
    rot("HeadBone", Math.sin(ph - 0.4) * 0.035, Math.sin(ph * 0.5) * 0.06, 0);
    scl("TickerStripBone", 0.85);
  });

  const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos) => {
    const ph = u * tau;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    pos("PelvisBone", 0, 0.34 + Math.abs(c) * 0.018, 0);
    rot("TorsoBone", 0.05, -s * 0.08, c * 0.04);
    rot("HeadBone", -0.04, s * 0.06, -c * 0.03);
    rot("HipLBone", s * 0.44, 0, 0);
    rot("ShinLBone", Math.max(0, -c) * 0.48, 0, 0);
    rot("HipRBone", -s * 0.44, 0, 0);
    rot("ShinRBone", Math.max(0, c) * 0.48, 0, 0);
    rot("ShoulderLBone", -s * 0.32, 0, -0.06);
    rot("ShoulderRBone", s * 0.32, 0, 0.06);
  });

  const sing = sampleProceduralClip("sing", 1.6, 20, (u, rot, pos, scl) => {
    const ph = u * tau;
    const bob = Math.sin(ph * 2);
    pos("PelvisBone", 0, 0.34 + bob * 0.01, 0);
    rot("TorsoBone", -0.05 + Math.sin(ph) * 0.05, Math.sin(ph * 0.5) * 0.08, 0);
    rot("HeadBone", 0.05 + bob * 0.07, Math.cos(ph) * 0.09, Math.sin(ph) * 0.06);
    const ikL = solveTwoBoneArmIk3D([0.16, 0.26, 0], [0.23, 0.14 + bob * 0.03, 0.12], 0.15, 0.13, -1);
    const ikR = solveTwoBoneArmIk3D([-0.16, 0.26, 0], [-0.23, 0.14 - bob * 0.03, 0.12], 0.15, 0.13, -1);
    rot("ShoulderLBone", ...ikL.shoulderEuler);
    rot("ForearmLBone", ...ikL.forearmEuler);
    rot("ShoulderRBone", ...ikR.shoulderEuler);
    rot("ForearmRBone", ...ikR.forearmEuler);
    scl("TickerStripBone", 1.0 + Math.max(0, bob) * 0.25);
  });

  const groove = sampleProceduralClip("groove", 1.6, 20, (u, rot, pos) => {
    const ph = u * tau;
    pos("PelvisBone", 0, 0.34 + Math.abs(Math.sin(ph)) * 0.015, 0);
    rot("TorsoBone", 0.04, Math.sin(ph) * 0.12, Math.cos(ph) * 0.06);
    rot("HeadBone", -0.04, -Math.sin(ph) * 0.1, Math.cos(ph) * 0.08);
    rot("ShoulderLBone", -0.25, 0, -0.35 - Math.sin(ph) * 0.18);
    rot("ShoulderRBone", -0.25, 0, 0.35 + Math.sin(ph) * 0.18);
  });

  const surprise = sampleProceduralClip("surprise", 1.5, 22, (u, rot, pos, scl) => {
    const pop = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    pos("PelvisBone", 0, 0.34 + pop * 0.022, 0);
    rot("TorsoBone", -0.1 * pop, 0, 0);
    rot("HeadBone", -0.16 * pop, 0.12 * Math.sin(u * tau * 2) * pop, 0);
    rot("ShoulderLBone", -0.45 * pop, 0, -0.55 * pop);
    rot("ShoulderRBone", -0.45 * pop, 0, 0.55 * pop);
    scl("TickerStripBone", 0.9 + pop * 0.75);
    rot("TickerStripBone", 0, 0, 0.25 * Math.sin(u * tau * 3) * pop);
  });

  return [idle, walk, sing, groove, surprise];
}

export function attachTallyLiveDriver(root: THREE.Group): void {
  const dome = root.getObjectByName("OnAirDomeMesh") as THREE.Mesh | undefined;
  const domeMat = dome?.material as THREE.MeshStandardMaterial | undefined;
  const ticker = root.getObjectByName("TickerStripBone");

  root.userData.onProceduralFrame = (inp: TallyFrameInput) => {
    if (domeMat) {
      const pulse = 0.5 + 0.5 * Math.sin(inp.beat * Math.PI * 2);
      domeMat.emissiveIntensity = inp.singing ? 1.4 + inp.level * 1.8 + pulse * 0.6 : 0.9 + pulse * 0.35;
    }
    if (ticker) {
      const ext = inp.singing || inp.mouthOpen ? 1.0 + inp.level * 0.45 : 0.85;
      ticker.scale.x = ext;
    }
  };
}
