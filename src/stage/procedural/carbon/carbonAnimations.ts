/**
 * 5 AnimationClips (`idle`, `sing`, `walk`, `groove`, `surprise`) using
 * `sampleProceduralClip` + `solveTwoBoneArmIk3D` plus 60 fps `userData.onProceduralFrame`
 * driver for Carbon (`124 DU`) amber LED mouth/eye pulse & 50%-drooped eyelid blink.
 */
import type * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { CarbonFaceHandle } from "./carbonHeadAndDisplay.ts";

export interface CarbonLiveFrameInput {
	readonly timeSec: number;
	readonly beat: number;
	readonly singing: boolean;
	readonly level: number;
}

const TAU = Math.PI * 2;
const PELVIS_Y = 0.27;
const SHOULDER_L: readonly [number, number, number] = [-0.255, 0.28, 0.0];
const SHOULDER_R: readonly [number, number, number] = [0.255, 0.28, 0.0];
const UPPER_LEN = 0.15;
const FORE_LEN = 0.15;

function applyAuditArms(
	rot: (n: string, x: number, y: number, z: number) => void,
	targetL: readonly [number, number, number],
	targetR: readonly [number, number, number],
): void {
	const ikL = solveTwoBoneArmIk3D(SHOULDER_L, targetL, UPPER_LEN, FORE_LEN, 1);
	const ikR = solveTwoBoneArmIk3D(SHOULDER_R, targetR, UPPER_LEN, FORE_LEN, 1);
	rot("ShoulderLBone", ...ikL.shoulderEuler);
	rot("ForearmLBone", ...ikL.forearmEuler);
	rot("ShoulderRBone", ...ikR.shoulderEuler);
	rot("ForearmRBone", ...ikR.forearmEuler);
}

export function createCarbonAnimations(): THREE.AnimationClip[] {
	const idle = sampleProceduralClip("idle", 2.8, 28, (u, rot, pos) => {
		const ph = u * TAU;
		pos("PelvisBone", 0, PELVIS_Y + Math.sin(ph) * 0.003, 0);
		rot("TorsoBone", Math.sin(ph) * 0.018, 0, Math.sin(ph * 0.5) * 0.012);
		rot("HeadBone", Math.sin(ph - 0.4) * 0.02, Math.sin(ph * 0.5) * 0.03, 0);
		applyAuditArms(
			rot,
			[-0.39, 0.04 + Math.sin(ph) * 0.008, 0.12],
			[0.41, 0.02 + Math.cos(ph) * 0.006, 0.06],
		);
	});

	const sing = sampleProceduralClip("sing", 1.6, 20, (u, rot, pos) => {
		const ph = u * TAU;
		pos("PelvisBone", 0, PELVIS_Y + Math.sin(ph * 2) * 0.008, 0);
		rot("TorsoBone", -0.03 + Math.sin(ph) * 0.04, Math.sin(ph * 0.5) * 0.05, 0);
		rot("HeadBone", 0.04 + Math.sin(ph * 2) * 0.05, Math.cos(ph) * 0.06, 0);
		applyAuditArms(
			rot,
			[-0.34, 0.17 + Math.sin(ph) * 0.025, 0.15],
			[0.38, 0.09 + Math.cos(ph) * 0.02, 0.09],
		);
	});

	const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos) => {
		const ph = u * TAU;
		const s = Math.sin(ph);
		const c = Math.cos(ph);
		pos("PelvisBone", 0, PELVIS_Y + Math.abs(c) * 0.014, 0);
		rot("TorsoBone", 0.04, -s * 0.06, c * 0.028);
		rot("HipLBone", s * 0.42, 0, 0);
		rot("ShinLBone", Math.max(0, -c) * 0.45, 0, 0);
		rot("HipRBone", -s * 0.42, 0, 0);
		rot("ShinRBone", Math.max(0, c) * 0.45, 0, 0);
		applyAuditArms(
			rot,
			[-0.36, 0.13 - s * 0.025, 0.13 + s * 0.03],
			[0.37, 0.07 + s * 0.025, 0.07 - s * 0.03],
		);
	});

	const groove = sampleProceduralClip("groove", 1.8, 24, (u, rot, pos) => {
		const ph = u * TAU;
		pos("PelvisBone", 0, PELVIS_Y + Math.abs(Math.sin(ph * 2)) * 0.014, 0);
		rot("TorsoBone", Math.sin(ph * 2) * 0.04, Math.sin(ph) * 0.07, Math.cos(ph) * 0.04);
		rot("HeadBone", Math.sin(ph * 2) * 0.05, -Math.sin(ph) * 0.05, 0);
		applyAuditArms(
			rot,
			[-0.35, 0.16 + Math.sin(ph * 2) * 0.03, 0.16],
			[0.37, 0.11 + Math.cos(ph * 2) * 0.03, 0.1],
		);
	});

	const surprise = sampleProceduralClip("surprise", 1.2, 20, (u, rot, pos) => {
		const pop = Math.sin(Math.min(1, u * 1.4) * Math.PI);
		pos("PelvisBone", 0, PELVIS_Y + pop * 0.028, 0);
		rot("TorsoBone", -0.1 * pop, 0, 0);
		rot("HeadBone", -0.08 * pop, 0, 0);
		applyAuditArms(
			rot,
			[-0.39, 0.24 * pop + 0.12, 0.18],
			[0.4, 0.2 * pop + 0.08, 0.14],
		);
	});

	return [idle, sing, walk, groove, surprise];
}

export function attachCarbonLiveDriver(root: THREE.Group, face: CarbonFaceHandle): void {
	root.userData.onProceduralFrame = (input: CarbonLiveFrameInput) => {
		const t = input.timeSec ?? 0;
		const level = Math.max(0, Math.min(1, input.level ?? 0));
		const blinkCycle = t % 4.6;
		const blink = blinkCycle > 4.4 ? Math.sin(((blinkCycle - 4.4) / 0.2) * Math.PI) : 0;
		const droopOffset = blink * 0.016;
		face.eyeLidL.position.y = 0.008 - droopOffset;
		face.eyeLidR.position.y = 0.008 - droopOffset;
		face.eyeLedMat.emissiveIntensity = 1.45 + Math.sin(t * 2.2) * 0.1 + level * 0.35;
		face.mouthLedMat.emissiveIntensity = input.singing
			? 1.65 + level * 1.15 + Math.sin(t * 16) * 0.2
			: 1.25 + Math.sin(t * 1.8) * 0.08;
	};
}
