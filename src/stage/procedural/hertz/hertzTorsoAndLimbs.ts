import * as THREE from "three";
import type { HertzMaterials } from "./hertzHeadAndScreen.ts";

function addMesh(parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot?: [number, number, number]): THREE.Mesh {
	const m = new THREE.Mesh(geo, mat);
	m.name = name;
	m.position.set(...pos);
	if (rot) m.rotation.set(...rot);
	parent.add(m);
	return m;
}

function buildAvCartBase(root: THREE.Group, mats: HertzMaterials): void {
	const cart = new THREE.Group();
	cart.name = "AvCartDollyBase";
	root.add(cart);
	addMesh(cart, "AvCartDeck", new THREE.BoxGeometry(0.39, 0.016, 0.25, 2, 1, 2), mats.bezel, [0, 0.028, 0.005]);
	addMesh(cart, "AvCartRailFront", new THREE.BoxGeometry(0.4, 0.012, 0.012), mats.steel, [0, 0.037, 0.125]);
	addMesh(cart, "AvCartRailBack", new THREE.BoxGeometry(0.4, 0.012, 0.012), mats.steel, [0, 0.037, -0.115]);
	addMesh(cart, "AvCartStickyNote", new THREE.BoxGeometry(0.056, 0.042, 0.004), mats.stickyNote, [0, 0.024, 0.133], [0.06, 0, -0.04]);
	for (const [cx, cz, tag] of [[-0.165, 0.095, "FR"], [0.165, 0.095, "FL"], [-0.165, -0.085, "RR"], [0.165, -0.085, "RL"]] as const) {
		addMesh(cart, `AvCartBracket${tag}`, new THREE.BoxGeometry(0.036, 0.022, 0.036), mats.brass, [cx, 0.028, cz]);
		addMesh(cart, `AvCartFork${tag}`, new THREE.CylinderGeometry(0.008, 0.01, 0.014, 8), mats.steel, [cx, 0.015, cz]);
		addMesh(cart, `AvCartCasterWheel${tag}`, new THREE.CylinderGeometry(0.011, 0.011, 0.012, 12), mats.conduit, [cx, 0.011, cz], [0, 0, Math.PI / 2]);
	}
}

function buildConduitArm(torso: THREE.Group, mats: HertzMaterials, side: "L" | "R", sign: 1 | -1): void {
	const shoulder = new THREE.Group();
	shoulder.name = `Shoulder${side}Bone`;
	shoulder.position.set(sign * 0.165, 0.175, 0);
	torso.add(shoulder);

	addMesh(shoulder, `ShoulderCollar${side}`, new THREE.CylinderGeometry(0.032, 0.036, 0.034, 12), mats.steel, [0, 0, 0], [0, 0, sign * 0.45]);
	const upperCurve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(0, 0, 0),
		new THREE.Vector3(sign * 0.042, -0.055, 0.005),
		new THREE.Vector3(sign * 0.056, -0.125, 0.012),
	]);
	addMesh(shoulder, `UpperConduit${side}`, new THREE.TubeGeometry(upperCurve, 12, 0.022, 10, false), mats.conduit, [0, 0, 0]);

	const forearm = new THREE.Group();
	forearm.name = `Forearm${side}Bone`;
	forearm.position.set(sign * 0.056, -0.125, 0.012);
	shoulder.add(forearm);

	const foreCurve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(0, 0, 0),
		new THREE.Vector3(sign * 0.008, -0.055, 0.01),
		new THREE.Vector3(sign * 0.004, -0.105, 0.014),
	]);
	addMesh(forearm, `ForearmConduit${side}`, new THREE.TubeGeometry(foreCurve, 10, 0.021, 10, false), mats.conduit, [0, 0, 0]);
	addMesh(forearm, `WristCollar${side}`, new THREE.CylinderGeometry(0.028, 0.028, 0.026, 12), mats.steel, [sign * 0.004, -0.095, 0.014]);

	const hand = new THREE.Group();
	hand.name = `Hand${side}Bone`;
	hand.position.set(sign * 0.004, -0.108, 0.014);
	forearm.add(hand);

	const clawMat = side === "R" ? mats.redClaw : mats.bezel;
	addMesh(hand, `ClampPalm${side}`, new THREE.BoxGeometry(0.056, 0.04, 0.036), clawMat, [0, -0.02, 0]);
	addMesh(hand, `ClampPivot${side}`, new THREE.CylinderGeometry(0.009, 0.009, 0.042, 10), mats.brass, [0, -0.02, 0], [Math.PI / 2, 0, 0]);
	addMesh(hand, `ClampJawOuter${side}`, new THREE.BoxGeometry(0.022, 0.068, 0.026), clawMat, [sign * 0.022, -0.056, 0], [0, 0, sign * 0.14]);
	addMesh(hand, `ClampJawInner${side}`, new THREE.BoxGeometry(0.022, 0.068, 0.026), clawMat, [-sign * 0.02, -0.056, 0], [0, 0, -sign * 0.18]);
}

function buildPistonLeg(pelvis: THREE.Group, mats: HertzMaterials, side: "L" | "R", sign: 1 | -1): void {
	const hip = new THREE.Group();
	hip.name = `Hip${side}Bone`;
	hip.position.set(sign * 0.088, -0.01, 0);
	pelvis.add(hip);

	addMesh(hip, `ThighPiston${side}`, new THREE.CylinderGeometry(0.022, 0.02, 0.14, 12), mats.steel, [0, -0.035, 0]);
	addMesh(hip, `KneeCollar${side}`, new THREE.CylinderGeometry(0.028, 0.028, 0.022, 12), mats.steel, [0, -0.105, 0]);

	const shin = new THREE.Group();
	shin.name = `Shin${side}Bone`;
	shin.position.set(0, -0.115, 0);
	hip.add(shin);

	addMesh(shin, `ShinPiston${side}`, new THREE.CylinderGeometry(0.024, 0.022, 0.115, 12), mats.steel, [0, -0.05, 0]);
	const cableCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(sign * 0.022, 0.02, 0), new THREE.Vector3(sign * 0.04, -0.045, 0), new THREE.Vector3(sign * 0.028, -0.105, 0.006)]);
	addMesh(shin, `BypassCable${side}`, new THREE.TubeGeometry(cableCurve, 10, 0.0055, 6, false), mats.conduit, [0, 0, 0]);

	const foot = new THREE.Group();
	foot.name = `Foot${side}Bone`;
	foot.position.set(0, -0.105, 0.012);
	shin.add(foot);

	addMesh(foot, `SneakerUpper${side}`, new THREE.BoxGeometry(0.095, 0.068, 0.145, 3, 3, 3), mats.sneakerCanvas, [0, -0.03, 0.01]);
	addMesh(foot, `SneakerToeCap${side}`, new THREE.BoxGeometry(0.092, 0.036, 0.055), mats.creamRubber, [0, -0.046, 0.064]);
	addMesh(foot, `SneakerSole${side}`, new THREE.BoxGeometry(0.104, 0.02, 0.162), mats.creamRubber, [0, -0.068, 0.014]);
	for (let i = 0; i < 3; i += 1) {
		addMesh(foot, `SneakerLace${side}${i}`, new THREE.BoxGeometry(0.048, 0.007, 0.009), mats.creamRubber, [0, -0.008 - i * 0.013, 0.05 + i * 0.012]);
	}
}

export function buildHertzTorsoAndLimbs(mats: HertzMaterials): { root: THREE.Group; torso: THREE.Group } {
	const root = new THREE.Group();
	buildAvCartBase(root, mats);

	const pelvis = new THREE.Group();
	pelvis.name = "PelvisBone";
	pelvis.position.set(0, 0.308, 0);
	root.add(pelvis);

	const torso = new THREE.Group();
	torso.name = "TorsoBone";
	torso.position.set(0, 0.032, 0);
	pelvis.add(torso);

	addMesh(torso, "VestTorsoShell", new THREE.CylinderGeometry(0.145, 0.172, 0.265, 18, 4), mats.vest, [0, 0.1, 0]);
	addMesh(torso, "VestNeckCollar", new THREE.CylinderGeometry(0.088, 0.105, 0.04, 14), mats.creamRubber, [0, 0.228, 0.015]);
	addMesh(torso, "VestCargoPocket", new THREE.BoxGeometry(0.088, 0.078, 0.022), mats.creamPatch, [-0.082, 0.072, 0.152], [0, -0.18, 0.04]);
	addMesh(torso, "VestCreamPatch", new THREE.BoxGeometry(0.074, 0.056, 0.012), mats.creamPatch, [0.078, 0.065, 0.156], [0, 0.16, -0.08]);
	addMesh(torso, "VestSafetyPin", new THREE.BoxGeometry(0.054, 0.014, 0.01), mats.steel, [0.072, 0.146, 0.154], [0, 0.12, 0.22]);
	addMesh(torso, "VestTapeTop", new THREE.BoxGeometry(0.062, 0.02, 0.01), mats.darkTape, [-0.068, 0.175, 0.148], [0, -0.15, -0.35]);
	addMesh(torso, "VestStickyNote", new THREE.BoxGeometry(0.058, 0.05, 0.008), mats.stickyNote, [0.07, 0.18, 0.154], [-0.08, 0.15, -0.06]);
	for (let i = 0; i < 3; i += 1) {
		addMesh(torso, `VestButton${i}`, new THREE.CylinderGeometry(0.011, 0.011, 0.01, 10), mats.brass, [0, 0.035 + i * 0.052, 0.162], [Math.PI / 2, 0, 0]);
	}

	buildConduitArm(torso, mats, "L", 1);
	buildConduitArm(torso, mats, "R", -1);
	buildPistonLeg(pelvis, mats, "L", 1);
	buildPistonLeg(pelvis, mats, "R", -1);
	return { root, torso };
}
