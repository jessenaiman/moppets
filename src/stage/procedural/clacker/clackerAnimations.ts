/**
 * 5 AnimationClips (`idle`, distance-locked `walk`, 3D 2-bone IK `play-instrument` bench-clavinet,
 * `sing`, and `sustain-kick` gag) plus 60 fps `404` LED & keycap-blink driver for Clacker (`98 DU`).
 */
import type * as THREE from "three";
import { sampleProceduralClip, solveTwoBoneArmIk3D } from "../shared/proceduralClipAndIk3D.ts";
import type { ClackerLedHandle } from "./clackerHeadAndDisplay.ts";

export interface ClackerLiveFrameInput {
	readonly timeSec: number;
	readonly beat: number;
	readonly singing: boolean;
	readonly level: number;
	readonly mouthOpen?: boolean;
}

const TAU = Math.PI * 2;
const PELVIS_Y = 0.365;
const SHOULDER_L: readonly [number, number, number] = [0.215, 0.225, 0];
const SHOULDER_R: readonly [number, number, number] = [-0.215, 0.225, 0];
const UPPER_LEN = 0.162;
const FORE_LEN = 0.185;

function setEyeBlink(pos: (n: string, x: number, y: number, z: number) => void, amt: number): void {
	const z = 0.132 - amt * 0.011;
	pos("EyeKeyLBone", 0.058, 0.158, z);
	pos("EyeKeyRBone", -0.058, 0.158, z);
}

export function createClackerAnimations(): THREE.AnimationClip[] {
	const idle = sampleProceduralClip("idle", 2.6, 26, (u, rot, pos) => {
		const ph = u * TAU;
		const blink = u > 0.78 && u < 0.88 ? Math.sin(((u - 0.78) / 0.1) * Math.PI) : 0;
		pos("PelvisBone", 0, PELVIS_Y + Math.sin(ph) * 0.004, 0);
		rot("TorsoBone", Math.sin(ph) * 0.025, 0, Math.sin(ph * 0.5) * 0.015);
		rot("HeadBone", Math.sin(ph - 0.5) * 0.035, Math.sin(ph * 0.5) * 0.05, 0);
		// Hands stay poised outward, never touching Clacker's own chest keys
		rot("ShoulderLBone", -0.08, 0, 0.14);
		rot("ForearmLBone", -0.32, 0, 0.06);
		rot("ShoulderRBone", -0.08, 0, -0.14);
		rot("ForearmRBone", -0.32, 0, -0.06);
		setEyeBlink(pos, blink);
	});

	const walk = sampleProceduralClip("walk", 1.0, 20, (u, rot, pos) => {
		const ph = u * TAU;
		const s = Math.sin(ph);
		const c = Math.cos(ph);
		pos("PelvisBone", 0, PELVIS_Y + Math.abs(c) * 0.016, 0);
		rot("TorsoBone", 0.05, -s * 0.08, c * 0.035);
		rot("HeadBone", -0.03, s * 0.06, -c * 0.025);
		rot("HipLBone", s * 0.45, 0, 0);
		rot("ShinLBone", Math.max(0, -c) * 0.5, 0, 0);
		rot("HipRBone", -s * 0.45, 0, 0);
		rot("ShinRBone", Math.max(0, c) * 0.5, 0, 0);
		rot("ShoulderLBone", -s * 0.36, 0, 0.16);
		rot("ForearmLBone", -0.24 - Math.max(0, -s) * 0.2, 0, 0);
		rot("ShoulderRBone", s * 0.36, 0, -0.16);
		rot("ForearmRBone", -0.24 - Math.max(0, s) * 0.2, 0, 0);
		setEyeBlink(pos, 0);
	});

	const playInstrument = sampleProceduralClip("play-instrument", 2.0, 24, (u, rot, pos) => {
		const ph = u * TAU;
		const strikeL = Math.max(0, Math.sin(ph * 4));
		const strikeR = Math.max(0, Math.cos(ph * 4 + 0.5));
		pos("PelvisBone", 0, PELVIS_Y + Math.sin(ph * 2) * 0.008, 0);
		rot("TorsoBone", 0.06 + Math.sin(ph * 2) * 0.03, Math.sin(ph) * 0.05, Math.cos(ph) * 0.03);
		rot("HeadBone", 0.08 + Math.sin(ph * 4) * 0.04, Math.sin(ph) * 0.07, Math.cos(ph * 2) * 0.04);

		// Sweep external bench clavinet plane at z = +0.28 (clear of chest keys at z = 0.12)
		const ikL = solveTwoBoneArmIk3D(SHOULDER_L, [0.15 + Math.sin(ph) * 0.055, 0.04 + strikeL * 0.035, 0.28 + Math.cos(ph * 2) * 0.02], UPPER_LEN, FORE_LEN, 1);
		const ikR = solveTwoBoneArmIk3D(SHOULDER_R, [-0.14 + Math.sin(ph * 2 + 0.6) * 0.075, 0.04 + strikeR * 0.04, 0.28 + Math.sin(ph * 2) * 0.02], UPPER_LEN, FORE_LEN, 1);
		rot("ShoulderLBone", ...ikL.shoulderEuler);
		rot("ForearmLBone", ...ikL.forearmEuler);
		rot("HandLBone", -0.35 - strikeL * 0.28, 0, 0);
		rot("ShoulderRBone", ...ikR.shoulderEuler);
		rot("ForearmRBone", ...ikR.forearmEuler);
		rot("HandRBone", -0.35 - strikeR * 0.28, 0, 0);
		setEyeBlink(pos, u > 0.45 && u < 0.53 ? 1 : 0);
	});

	const sing = sampleProceduralClip("sing", 1.6, 20, (u, rot, pos) => {
		const ph = u * TAU;
		pos("PelvisBone", 0, PELVIS_Y + Math.sin(ph * 2) * 0.01, 0);
		rot("TorsoBone", -0.04 + Math.sin(ph) * 0.05, Math.sin(ph * 0.5) * 0.07, 0);
		rot("HeadBone", 0.05 + Math.sin(ph * 2) * 0.07, Math.cos(ph) * 0.09, Math.sin(ph) * 0.05);
		rot("ShoulderLBone", -0.22 + Math.sin(ph) * 0.12, 0, 0.26);
		rot("ForearmLBone", -0.45, 0, 0.1);
		rot("ShoulderRBone", -0.22 - Math.sin(ph) * 0.12, 0, -0.26);
		rot("ForearmRBone", -0.45, 0, -0.1);
		setEyeBlink(pos, u > 0.82 && u < 0.9 ? 1 : 0);
	});

	const sustainKick = sampleProceduralClip("sustain-kick", 1.4, 22, (u, rot, pos) => {
		const kick = Math.sin(Math.min(1, u * 1.35) * Math.PI);
		const snap = u > 0.35 && u < 0.55 ? 1 : 0;
		pos("PelvisBone", 0, PELVIS_Y + kick * 0.014, 0);
		rot("TorsoBone", -0.06 * kick, -0.1 * kick, 0.05 * kick);
		rot("HeadBone", -0.1 * kick, 0.12 * kick, -0.08 * kick);
		rot("HipRBone", -0.52 * kick, 0, -0.08 * kick);
		rot("ShinRBone", 0.58 * kick, 0, 0);
		rot("FootRBone", 0.35 * kick, 0, 0);
		rot("ShoulderLBone", -0.18 * kick, 0, 0.38 * kick);
		rot("ShoulderRBone", -0.25 * kick, 0, -0.42 * kick);
		setEyeBlink(pos, snap);
	});

	return [idle, walk, playInstrument, sing, sustainKick];
}

export function attachClackerLiveDriver(root: THREE.Group, ledHandle: ClackerLedHandle): void {
	const eyeL = root.getObjectByName("EyeKeyLBone");
	const eyeR = root.getObjectByName("EyeKeyRBone");
	root.userData.onProceduralFrame = (inp: ClackerLiveFrameInput) => {
		ledHandle.update(inp.singing, inp.level, inp.timeSec);
		if (inp.singing && eyeL && eyeR) {
			const clickPulse = Math.sin(inp.beat * Math.PI * 2) > 0.92 ? 0.008 : 0;
			eyeL.position.z = Math.min(eyeL.position.z, 0.132 - clickPulse);
			eyeR.position.z = Math.min(eyeR.position.z, 0.132 - clickPulse);
		}
	};
}
