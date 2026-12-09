import * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { HertzCrtController } from "./hertzHeadAndScreen.ts";

const TAU = Math.PI * 2;
const SHOULDER_L: readonly [number, number, number] = [0.165, 0.175, 0];
const SHOULDER_R: readonly [number, number, number] = [-0.165, 0.175, 0];

export function createHertzAnimations(): THREE.AnimationClip[] {
	const idle = sampleProceduralClip("idle", 2.6, 20, (u, rot, pos) => {
		const a = u * TAU;
		const bob = Math.sin(a) * 0.005;
		pos("PelvisBone", 0, 0.308 + bob, 0);
		rot("TorsoBone", Math.sin(a) * 0.025, Math.sin(a * 0.5) * 0.02, 0);
		rot("HeadBone", -0.02 + Math.sin(a) * 0.03, Math.sin(a) * 0.05, Math.cos(a) * 0.02);
		rot("ShoulderLBone", 0, 0, -0.05 + Math.sin(a) * 0.03);
		rot("ShoulderRBone", 0, 0, 0.05 - Math.sin(a) * 0.03);
	});

	const sing = sampleProceduralClip("sing", 1.6, 20, (u, rot, pos) => {
		const a = u * TAU;
		pos("PelvisBone", 0, 0.308 + Math.abs(Math.sin(a)) * 0.008, 0);
		rot("TorsoBone", -0.03 + Math.sin(a) * 0.04, Math.sin(a) * 0.06, 0);
		rot("HeadBone", -0.06 + Math.sin(a * 2) * 0.05, Math.sin(a) * 0.07, 0);
		const lIk = solveTwoBoneArmIk3D(SHOULDER_L, [0.22, 0.1 + Math.sin(a) * 0.03, 0.14], 0.14, 0.12, 1);
		const rIk = solveTwoBoneArmIk3D(SHOULDER_R, [-0.22, 0.1 + Math.cos(a) * 0.03, 0.14], 0.14, 0.12, 1);
		rot("ShoulderLBone", ...lIk.shoulderEuler);
		rot("ForearmLBone", ...lIk.forearmEuler);
		rot("ShoulderRBone", ...rIk.shoulderEuler);
		rot("ForearmRBone", ...rIk.forearmEuler);
	});

	const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos) => {
		const a = u * TAU;
		pos("PelvisBone", 0, 0.308 + Math.abs(Math.sin(a)) * 0.012, 0);
		rot("TorsoBone", 0.04, Math.sin(a) * 0.06, Math.cos(a) * 0.03);
		rot("HeadBone", -0.02, -Math.sin(a) * 0.04, 0);
		rot("HipLBone", Math.sin(a) * 0.35, 0, 0);
		rot("ShinLBone", Math.max(0, -Math.sin(a)) * 0.42, 0, 0);
		rot("HipRBone", -Math.sin(a) * 0.35, 0, 0);
		rot("ShinRBone", Math.max(0, Math.sin(a)) * 0.42, 0, 0);
		rot("ShoulderLBone", -Math.sin(a) * 0.32, 0, -0.06);
		rot("ShoulderRBone", Math.sin(a) * 0.32, 0, 0.06);
	});

	const groove = sampleProceduralClip("groove", 1.8, 20, (u, rot, pos) => {
		const a = u * TAU;
		pos("PelvisBone", Math.sin(a) * 0.015, 0.308 + Math.abs(Math.sin(a * 2)) * 0.007, 0);
		rot("TorsoBone", 0.03, Math.sin(a) * 0.11, Math.cos(a) * 0.07);
		rot("HeadBone", Math.sin(a * 2) * 0.06, -Math.sin(a) * 0.09, Math.sin(a) * 0.06);
		rot("ShoulderLBone", -0.25 + Math.sin(a) * 0.14, 0, -0.14);
		rot("ForearmLBone", -0.45, 0, 0);
		rot("ShoulderRBone", -0.25 - Math.sin(a) * 0.14, 0, 0.14);
		rot("ForearmRBone", -0.45, 0, 0);
	});

	const surprise = sampleProceduralClip("surprise", 1.4, 20, (u, rot, pos) => {
		const pulse = Math.sin(u * Math.PI);
		pos("PelvisBone", 0, 0.308 + pulse * 0.018, 0);
		rot("TorsoBone", -pulse * 0.12, 0, 0);
		rot("HeadBone", -pulse * 0.14, Math.sin(u * TAU * 2) * pulse * 0.1, 0);
		rot("ShoulderLBone", -pulse * 0.85, 0, -0.22 * pulse);
		rot("ShoulderRBone", -pulse * 0.85, 0, 0.22 * pulse);
	});

	return [idle, sing, walk, groove, surprise];
}

export function attachHertzLiveDriver(root: THREE.Group, crtCtrl: HertzCrtController): void {
	const head = root.getObjectByName("HeadBone");
	const wheels = ["FL", "FR", "RL", "RR"].map((t) => root.getObjectByName(`AvCartCasterWheel${t}`)).filter(Boolean) as THREE.Object3D[];
	root.userData.onProceduralFrame = (ctx: { timeSec?: number; level?: number; singing?: boolean; mouthOpen?: boolean; speedNorm?: number }) => {
		const t = ctx.timeSec ?? 0;
		const level = ctx.level ?? 0;
		const singing = Boolean(ctx.singing);
		const mouthOpen = Boolean(ctx.mouthOpen);
		crtCtrl.update(t, level, singing, mouthOpen);
		if (head && singing) head.rotation.z += Math.sin(t * 7.5) * 0.018;
		const roll = (ctx.speedNorm ?? 0) * t * 14;
		for (const w of wheels) w.rotation.x = roll;
	};
}
