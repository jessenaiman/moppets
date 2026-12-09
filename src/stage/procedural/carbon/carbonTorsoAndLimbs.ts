/**
 * Carbon (`124 DU`) articulated limbs, grounded industrial boots,
 * viewer-left brushed-steel clipboard, and viewer-right forged crowbar.
 */
import * as THREE from "three";
import type { CarbonMaterials } from "./carbonMaterials.ts";

export interface CarbonRigHierarchy {
	readonly root: THREE.Group;
	readonly pelvis: THREE.Group;
	readonly torso: THREE.Group;
}

function buildClipboardProp(handL: THREE.Group, mats: CarbonMaterials): void {
	const group = new THREE.Group();
	group.name = "BrushedSteelClipboard";
	group.position.set(-0.02, 0.04, 0.05);
	group.rotation.set(-0.28, 0.45, 0.28);
	handL.add(group);

	const board = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.22, 0.01), mats.clipboardSteel);
	board.name = "ClipboardPlate";
	group.add(board);

	for (let i = 0; i < 4; i += 1) {
		const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.195, 0.004), mats.paper);
		sheet.name = `ClipboardSheet${i}`;
		sheet.position.set(0.003 * i, -0.004, 0.007 + i * 0.004);
		sheet.rotation.z = (i - 1.5) * 0.018;
		group.add(sheet);
	}

	const clipBase = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.024, 0.02), mats.clipboardSteel);
	clipBase.name = "ClipboardSpringClip";
	clipBase.position.set(0, 0.098, 0.015);
	group.add(clipBase);

	const clipLoop = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 8, 16, Math.PI), mats.clipboardSteel);
	clipLoop.name = "ClipboardClipLoop";
	clipLoop.position.set(0, 0.114, 0.012);
	group.add(clipLoop);
}

function buildCrowbarProp(handR: THREE.Group, mats: CarbonMaterials): void {
	const group = new THREE.Group();
	group.name = "ForgedCrowbar";
	group.position.set(0.02, 0.02, 0.02);
	group.rotation.set(0.04, 0, -0.03);
	handR.add(group);

	const curve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(-0.012, -0.25, 0),
		new THREE.Vector3(0.0, -0.11, 0),
		new THREE.Vector3(0.0, 0.13, 0),
		new THREE.Vector3(0.015, 0.21, 0),
		new THREE.Vector3(0.052, 0.23, 0),
		new THREE.Vector3(0.075, 0.18, 0),
	]);
	const shaft = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.015, 8, false), mats.crowbar);
	shaft.name = "CrowbarShaft";
	group.add(shaft);

	const clawTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.016), mats.crowbar);
	clawTip.name = "CrowbarClawTip";
	clawTip.position.set(-0.016, -0.262, 0);
	clawTip.rotation.z = -0.32;
	group.add(clawTip);
}

function buildArm(torso: THREE.Group, mats: CarbonMaterials, side: "L" | "R"): void {
	const sign = side === "L" ? -1 : 1;
	const shoulder = new THREE.Group();
	shoulder.name = `Shoulder${side}Bone`;
	shoulder.position.set(sign * 0.255, 0.28, 0.0);
	shoulder.rotation.set(-0.08, 0, sign * 0.38);
	torso.add(shoulder);

	const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.036, 14), mats.bezel);
	socket.rotation.z = Math.PI / 2;
	socket.name = `ShoulderSocket${side}`;
	shoulder.add(socket);

	const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.15, 12), mats.chassisDark);
	upper.position.set(0, -0.075, 0);
	upper.name = `UpperArm${side}`;
	shoulder.add(upper);

	const forearmBone = new THREE.Group();
	forearmBone.name = `Forearm${side}Bone`;
	forearmBone.position.set(0, -0.15, 0);
	forearmBone.rotation.set(side === "L" ? -0.52 : -0.22, 0, -sign * 0.32);
	shoulder.add(forearmBone);

	const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.017, 0.15, 12), mats.chassisDark);
	forearm.position.set(0, -0.075, 0);
	forearm.name = `Forearm${side}`;
	forearmBone.add(forearm);

	const handBone = new THREE.Group();
	handBone.name = `Hand${side}Bone`;
	handBone.position.set(0, -0.15, 0);
	forearmBone.add(handBone);

	const handPod = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), mats.chassisDark);
	handPod.scale.set(1.05, 0.9, 1.15);
	handPod.name = `Hand${side}`;
	handBone.add(handPod);

	if (side === "L") buildClipboardProp(handBone, mats);
	else buildCrowbarProp(handBone, mats);
}

function buildLeg(pelvis: THREE.Group, mats: CarbonMaterials, side: "L" | "R"): void {
	const sign = side === "L" ? -1 : 1;
	const hip = new THREE.Group();
	hip.name = `Hip${side}Bone`;
	hip.position.set(sign * 0.095, 0, 0);
	pelvis.add(hip);

	const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.021, 0.12, 12), mats.chassisDark);
	thigh.position.set(0, -0.06, 0);
	thigh.name = `Thigh${side}`;
	hip.add(thigh);

	const shinBone = new THREE.Group();
	shinBone.name = `Shin${side}Bone`;
	shinBone.position.set(0, -0.12, 0);
	hip.add(shinBone);

	const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 12), mats.chassisDark);
	shin.position.set(0, -0.06, 0);
	shin.name = `Shin${side}`;
	shinBone.add(shin);

	const footBone = new THREE.Group();
	footBone.name = `Foot${side}Bone`;
	footBone.position.set(0, -0.12, 0);
	shinBone.add(footBone);

	const boot = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.chassisDark);
	boot.scale.set(0.95, 0.92, 1.28);
	boot.position.set(0, -0.03, 0.022);
	boot.name = `Boot${side}`;
	footBone.add(boot);

	const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.066, 0.012, 18), mats.bezel);
	sole.scale.set(0.95, 1, 1.28);
	sole.position.set(0, -0.025, 0.022);
	sole.name = `BootSole${side}`;
	footBone.add(sole);
}

export function buildCarbonTorsoAndLimbs(mats: CarbonMaterials): CarbonRigHierarchy {
	const root = new THREE.Group();
	const pelvis = new THREE.Group();
	pelvis.name = "PelvisBone";
	pelvis.position.set(0, 0.27, 0);
	root.add(pelvis);

	const torso = new THREE.Group();
	torso.name = "TorsoBone";
	torso.position.set(0, -0.01, 0);
	pelvis.add(torso);

	buildArm(torso, mats, "L");
	buildArm(torso, mats, "R");
	buildLeg(pelvis, mats, "L");
	buildLeg(pelvis, mats, "R");
	return { root, pelvis, torso };
}
