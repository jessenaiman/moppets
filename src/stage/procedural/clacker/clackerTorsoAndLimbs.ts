/**
 * Clacker (`98 DU`) chassis torso (untouched chest keys), crimson velvet bow tie + brass hammer collar,
 * flexible hose/ribbon arms with spring-wire key-hammer hands, and steel rod legs grounded at `y = 0`.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ClackerMaterials } from "./clackerHeadAndDisplay.ts";

const rbox = (w: number, h: number, d: number, r = 0.008) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);

function add(p: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, pos: readonly [number, number, number], rot: readonly [number, number, number] = [0, 0, 0]): THREE.Mesh {
	const mesh = new THREE.Mesh(geo, mat);
	mesh.name = name;
	mesh.position.set(pos[0], pos[1], pos[2]);
	mesh.rotation.set(rot[0], rot[1], rot[2]);
	p.add(mesh);
	return mesh;
}

function buildChest(torso: THREE.Object3D, mats: ClackerMaterials): void {
	add(torso, "TorsoWoolShell", rbox(0.41, 0.28, 0.215, 0.032), mats.feltOlive, [0, 0.14, 0]);
	add(torso, "TorsoFrontBezel", rbox(0.365, 0.238, 0.022, 0.01), mats.plasticBeige, [0, 0.14, 0.104]);
	add(torso, "TorsoSynthPanel", rbox(0.325, 0.072, 0.016, 0.004), mats.panelDark, [0, 0.206, 0.115]);
	add(torso, "TorsoOrangeBtn", rbox(0.026, 0.026, 0.012, 0.003), mats.orangeBtn, [-0.015, 0.208, 0.123]);
	add(torso, "Torso404Led", new THREE.PlaneGeometry(0.074, 0.035), mats.ledScreen, [0.102, 0.21, 0.125]);
	for (let k = 0; k < 4; k++) add(torso, `PanelKnob${k}`, cyl(0.011, 0.011, 0.012, 10), mats.keyEbony, [-0.13 + k * 0.028, 0.21, 0.123], [Math.PI * 0.5, 0, 0]);
	for (let i = 0; i < 13; i++) add(torso, `ChestWhiteKey${i}`, rbox(0.022, 0.11, 0.016, 0.003), mats.keycapBeige, [-0.144 + i * 0.024, 0.102, 0.115]);
	for (let i = 0; i < 12; i++) {
		if (i % 7 === 2 || i % 7 === 6) continue;
		add(torso, `ChestBlackKey${i}`, rbox(0.013, 0.068, 0.018, 0.002), mats.keyEbony, [-0.132 + i * 0.024, 0.122, 0.123]);
	}
	add(torso, "TorsoRearPlate", rbox(0.295, 0.195, 0.018, 0.008), mats.plasticBeige, [0, 0.14, -0.104]);
	for (let sIdx = 0; sIdx < 4; sIdx++) add(torso, `TorsoRearScrew${sIdx}`, cyl(0.006, 0.006, 0.01, 8), mats.steel, [sIdx % 2 ? 0.125 : -0.125, sIdx < 2 ? 0.06 : 0.22, -0.112], [Math.PI * 0.5, 0, 0]);
	add(torso, "SideSafetyPin", cyl(0.003, 0.003, 0.056, 8), mats.steel, [-0.208, 0.09, 0.01], [0.22, 0, 0]);

	// Exposed brass hammer collar & crimson velvet bow tie
	for (let hIdx = 0; hIdx < 3; hIdx++) add(torso, `CollarBrassHammer${hIdx}`, rbox(0.014, 0.024, 0.014, 0.003), mats.brass, [(hIdx - 1) * 0.048, 0.29, 0.045]);
	const bow = Object.assign(new THREE.Group(), { name: "BowTieGroup" });
	bow.position.set(0, 0.278, 0.108);
	add(bow, "BowKnot", rbox(0.028, 0.024, 0.02, 0.006), mats.velvetBow, [0, 0, 0]);
	for (const sx of [-1, 1]) {
		add(bow, `BowLoop${sx > 0 ? "L" : "R"}`, rbox(0.055, 0.032, 0.016, 0.006), mats.velvetBow, [sx * 0.036, 0.004, 0], [0, 0, -sx * 0.22]);
		add(bow, `BowTail${sx > 0 ? "L" : "R"}`, rbox(0.022, 0.064, 0.01, 0.003), mats.velvetBow, [sx * 0.024, -0.034, -0.002], [0, 0, sx * 0.34]);
	}
	add(bow, "BowSafetyPin", cyl(0.003, 0.003, 0.062, 8), mats.steel, [0.008, -0.006, 0.014], [0, 0, 0.85]);
	torso.add(bow);
}

function buildArm(torso: THREE.Object3D, mats: ClackerMaterials, isLeft: boolean): void {
	const s = isLeft ? 1 : -1;
	const side = isLeft ? "L" : "R";
	const shoulder = Object.assign(new THREE.Group(), { name: `Shoulder${side}Bone` });
	shoulder.position.set(s * 0.215, 0.225, 0);
	torso.add(shoulder);
	add(shoulder, `UpperHose${side}`, cyl(0.022, 0.022, 0.16, 12), mats.hoseBlack, [s * 0.018, -0.08, 0], [0, 0, s * 0.22]);
	add(shoulder, `ArmRibbon${side}`, rbox(0.024, 0.145, 0.005, 0.001), mats.ribbonGrey, [s * 0.006, -0.075, -0.018], [0, 0, s * 0.12]);

	const forearm = Object.assign(new THREE.Group(), { name: `Forearm${side}Bone` });
	forearm.position.set(s * 0.036, -0.158, 0);
	shoulder.add(forearm);
	add(forearm, `KnitCuff${side}`, cyl(0.036, 0.042, 0.095, 12), mats.knitMoss, [0, -0.045, 0]);
	add(forearm, `GafferBand${side}`, cyl(0.041, 0.042, 0.024, 12), mats.tapeBlack, [0, -0.045, 0]);

	const hand = Object.assign(new THREE.Group(), { name: `Hand${side}Bone` });
	hand.position.set(0, -0.1, 0);
	forearm.add(hand);
	add(hand, `WristPlate${side}`, rbox(0.046, 0.02, 0.024, 0.004), mats.steel, [0, -0.01, 0]);
	for (let f = 0; f < 5; f++) {
		const angle = ((f - 2) / 2) * 0.44;
		const finger = Object.assign(new THREE.Group(), { name: `KeyFinger${side}${f}` });
		finger.position.set((f - 2) * 0.012, -0.016, 0);
		finger.rotation.set(0.22, 0, angle);
		add(finger, `HammerWire${side}${f}`, cyl(0.003, 0.003, 0.068, 6), mats.steel, [0, -0.034, 0]);
		add(finger, `HammerKey${side}${f}`, rbox(0.018, 0.018, 0.018, 0.003), mats.keycapBeige, [0, -0.07, 0]);
		hand.add(finger);
	}
}

function buildLeg(pelvis: THREE.Object3D, mats: ClackerMaterials, isLeft: boolean): void {
	const s = isLeft ? 1 : -1;
	const side = isLeft ? "L" : "R";
	const hip = Object.assign(new THREE.Group(), { name: `Hip${side}Bone` });
	hip.position.set(s * 0.1, 0.02, 0);
	pelvis.add(hip);
	add(hip, `ThighRod${side}`, cyl(0.014, 0.014, 0.19, 10), mats.steel, [0, -0.09, 0]);

	const shin = Object.assign(new THREE.Group(), { name: `Shin${side}Bone` });
	shin.position.set(0, -0.185, 0);
	hip.add(shin);
	add(shin, `ShinRod${side}`, cyl(0.014, 0.014, 0.15, 10), mats.steel, [0, -0.075, 0]);
	add(shin, `KneeKnit${side}`, cyl(0.034, 0.036, 0.088, 12), mats.knitMoss, [0, -0.025, 0]);
	add(shin, `KneeTape${side}`, cyl(0.037, 0.038, 0.026, 12), mats.tapeBlack, [0, -0.025, 0]);

	const foot = Object.assign(new THREE.Group(), { name: `Foot${side}Bone` });
	foot.position.set(0, -0.145, 0);
	shin.add(foot);
	add(foot, `AnkleCuff${side}`, cyl(0.036, 0.04, 0.044, 12), mats.knitMoss, [0, 0.02, 0]);
	add(foot, `BootUpper${side}`, rbox(0.076, 0.056, 0.118, 0.016), mats.leatherBoot, [0, -0.024, 0.02]);
	add(foot, `BootSole${side}`, rbox(0.082, 0.016, 0.128, 0.004), mats.panelDark, [0, -0.047, 0.02]);
}

export function buildClackerTorsoAndLimbs(mats: ClackerMaterials): { root: THREE.Group; torso: THREE.Group } {
	const root = Object.assign(new THREE.Group(), { name: "RootBone" });
	const pelvis = Object.assign(new THREE.Group(), { name: "PelvisBone" });
	pelvis.position.set(0, 0.365, 0);
	root.add(pelvis);
	const torso = Object.assign(new THREE.Group(), { name: "TorsoBone" });
	torso.position.set(0, 0.015, 0);
	pelvis.add(torso);
	buildChest(torso, mats);
	buildArm(torso, mats, true);
	buildArm(torso, mats, false);
	buildLeg(pelvis, mats, true);
	buildLeg(pelvis, mats, false);
	return { root, torso };
}
