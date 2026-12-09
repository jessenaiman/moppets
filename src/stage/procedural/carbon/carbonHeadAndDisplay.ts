/**
 * Carbon (`124 DU`) anodized carbon-steel chassis, 50%-drooped amber LED eyes,
 * recessed amber mouth slot, and `404 AUDIT · C-6` brushed brass chest nameplate.
 */
import * as THREE from "three";
import type { CarbonMaterials } from "./carbonMaterials.ts";

export interface CarbonFaceHandle {
	readonly eyeLidL: THREE.Object3D;
	readonly eyeLidR: THREE.Object3D;
	readonly eyeLedMat: THREE.MeshStandardMaterial;
	readonly mouthLedMat: THREE.MeshStandardMaterial;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
	const s = new THREE.Shape();
	const hw = w / 2;
	const hh = h / 2;
	s.moveTo(-hw + r, -hh);
	s.lineTo(hw - r, -hh);
	s.quadraticCurveTo(hw, -hh, hw, -hh + r);
	s.lineTo(hw, hh - r);
	s.quadraticCurveTo(hw, hh, hw - r, hh);
	s.lineTo(-hw + r, hh);
	s.quadraticCurveTo(-hw, hh, -hw, hh - r);
	s.lineTo(-hw, -hh + r);
	s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
	return s;
}

function normalizeFrontPlanarUvs(geom: THREE.BufferGeometry, w: number, h: number): void {
	const pos = geom.getAttribute("position");
	const uv = geom.getAttribute("uv");
	if (!pos || !uv) return;
	for (let i = 0; i < pos.count; i += 1) {
		const u = Math.max(0, Math.min(1, pos.getX(i) / w + 0.5));
		const v = Math.max(0, Math.min(1, pos.getY(i) / h + 0.5));
		uv.setXY(i, u, v);
	}
	uv.needsUpdate = true;
}

function buildEyeSocket(parent: THREE.Object3D, mats: CarbonMaterials, side: "L" | "R", x: number): THREE.Group {
	const housing = new THREE.Group();
	housing.name = `EyeHousing${side}`;
	housing.position.set(x, 0.455, 0.118);
	parent.add(housing);

	const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.014, 14, 28), mats.bezel);
	bezel.name = `EyeBezel${side}`;
	housing.add(bezel);

	const led = new THREE.Mesh(new THREE.SphereGeometry(0.056, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.eyeLed);
	led.rotation.x = Math.PI / 2;
	led.scale.set(1, 0.45, 1);
	led.position.z = -0.002;
	led.name = `EyeLed${side}`;
	housing.add(led);

	const pupil = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.008, 16), mats.pupil);
	pupil.rotation.x = Math.PI / 2;
	pupil.position.set(0, -0.004, 0.021);
	pupil.name = `EyePupil${side}`;
	housing.add(pupil);

	const lidBone = new THREE.Group();
	lidBone.name = `EyeLid${side}Bone`;
	lidBone.position.set(0, 0.006, 0.004);
	housing.add(lidBone);

	const lid = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.bezel);
	lid.scale.set(1, 0.94, 0.58);
	lid.name = `Eyelid${side}`;
	lidBone.add(lid);
	return lidBone;
}

export function buildCarbonChassisAndFace(torso: THREE.Group, mats: CarbonMaterials): CarbonFaceHandle {
	const chassisShape = makeRoundedRectShape(0.46, 0.63, 0.072);
	const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
		depth: 0.18,
		bevelEnabled: true,
		bevelThickness: 0.026,
		bevelSize: 0.024,
		bevelSegments: 4,
		curveSegments: 16,
	});
	chassisGeo.center();
	const chassis = new THREE.Mesh(chassisGeo, mats.chassis);
	chassis.name = "CarbonChassis";
	chassis.position.set(0, 0.325, 0);
	torso.add(chassis);

	const head = new THREE.Group();
	head.name = "HeadBone";
	head.position.set(0, 0.02, 0);
	torso.add(head);

	const eyeLidL = buildEyeSocket(head, mats, "L", -0.108);
	const eyeLidR = buildEyeSocket(head, mats, "R", 0.108);

	const mouthBezel = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.052, 0.022), mats.bezel);
	mouthBezel.name = "MouthBezel";
	mouthBezel.position.set(0, 0.305, 0.118);
	head.add(mouthBezel);

	const mouthLed = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.02, 0.014), mats.mouthLed);
	mouthLed.name = "MouthLed";
	mouthLed.position.set(0, 0.305, 0.125);
	head.add(mouthLed);

	const plateGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(0.24, 0.135, 0.014), {
		depth: 0.01,
		bevelEnabled: true,
		bevelThickness: 0.003,
		bevelSize: 0.003,
		bevelSegments: 2,
	});
	plateGeo.center();
	normalizeFrontPlanarUvs(plateGeo, 0.246, 0.141);
	const nameplate = new THREE.Mesh(plateGeo, mats.brassPlate);
	nameplate.name = "ChestNameplate";
	nameplate.position.set(0, 0.145, 0.124);
	torso.add(nameplate);

	return { eyeLidL, eyeLidR, eyeLedMat: mats.eyeLed, mouthLedMat: mats.mouthLed };
}
