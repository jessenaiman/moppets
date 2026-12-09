/**
 * Clacker (`98 DU`) materials, 1980s tactile keyboard head with depressible amber keycap eyes
 * (`EyeKeyLBone`, `EyeKeyRBone`), and live green 3-digit `404` 7-segment chest LED CanvasTexture.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

const rbox = (w: number, h: number, d: number, r = 0.01) => new RoundedBoxGeometry(w, h, d, 2, r);
const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);

export interface ClackerLedHandle {
	update: (singing: boolean, level: number, timeSec: number) => void;
	dispose: () => void;
}

export interface ClackerMaterials {
	readonly feltOlive: THREE.MeshPhysicalMaterial;
	readonly knitMoss: THREE.MeshPhysicalMaterial;
	readonly plasticBeige: THREE.MeshStandardMaterial;
	readonly keycapBeige: THREE.MeshStandardMaterial;
	readonly keyEbony: THREE.MeshStandardMaterial;
	readonly panelDark: THREE.MeshStandardMaterial;
	readonly velvetBow: THREE.MeshPhysicalMaterial;
	readonly brass: THREE.MeshStandardMaterial;
	readonly steel: THREE.MeshStandardMaterial;
	readonly hoseBlack: THREE.MeshStandardMaterial;
	readonly tapeSilver: THREE.MeshStandardMaterial;
	readonly tapeBlack: THREE.MeshStandardMaterial;
	readonly leatherBoot: THREE.MeshStandardMaterial;
	readonly amberLed: THREE.MeshStandardMaterial;
	readonly orangeBtn: THREE.MeshStandardMaterial;
	readonly ribbonGrey: THREE.MeshStandardMaterial;
	readonly facePlate: THREE.MeshStandardMaterial;
	readonly ledScreen: THREE.MeshStandardMaterial;
	readonly ledHandle: ClackerLedHandle;
}

function makeTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
	if (typeof document === "undefined") return null;
	const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
	const ctx = cv.getContext("2d");
	if (!ctx) return null;
	draw(ctx);
	const tex = new THREE.CanvasTexture(cv);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.needsUpdate = true;
	return tex;
}

function createLedController(wf: boolean): { mat: THREE.MeshStandardMaterial; handle: ClackerLedHandle } {
	let canvas: HTMLCanvasElement | null = null;
	let ctx: CanvasRenderingContext2D | null = null;
	let tex: THREE.CanvasTexture | null = null;
	let lastKey = "";
	const drawLed = (text: string, bright: number) => {
		if (!ctx || !canvas || !tex) return;
		const key = `${text}:${bright.toFixed(1)}`;
		if (key === lastKey) return;
		lastKey = key;
		ctx.fillStyle = "#08140C";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.strokeStyle = "#1E3B26";
		ctx.lineWidth = 4;
		ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
		ctx.fillStyle = `rgba(92, 255, 134, ${(0.72 + bright * 0.28).toFixed(2)})`;
		ctx.font = "bold 56px monospace";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.54);
		tex.needsUpdate = true;
	};
	if (typeof document !== "undefined") {
		canvas = Object.assign(document.createElement("canvas"), { width: 160, height: 76 });
		ctx = canvas.getContext("2d");
		tex = new THREE.CanvasTexture(canvas);
		tex.colorSpace = THREE.SRGBColorSpace;
		drawLed("404", 0.5);
	}
	const mat = new THREE.MeshStandardMaterial({
		...(tex ? { map: tex, emissiveMap: tex } : {}),
		emissive: new THREE.Color(0x3cff7a), emissiveIntensity: 1.0,
		roughness: 0.35, metalness: 0.1, wireframe: wf,
	});
	return {
		mat,
		handle: {
			update: (singing, level, timeSec) => {
				const alt = singing && level > 0.45 && Math.sin(timeSec * 6) > 0.72 ? "4/4" : "404";
				mat.emissiveIntensity = singing ? 0.9 + level * 1.1 : 0.7;
				drawLed(alt, singing ? Math.min(1, 0.5 + level) : 0.4);
			},
			dispose: () => tex?.dispose(),
		},
	};
}

export function createClackerMaterials(wireframe = false): ClackerMaterials {
	const m = (color: number, roughness: number, metalness = 0.05, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
		new THREE.MeshStandardMaterial({ color, roughness, metalness, wireframe, ...opts });
	const faceTex = makeTex(256, 160, (c) => {
		c.fillStyle = "#C8BC9A"; c.fillRect(0, 0, 256, 160);
		c.strokeStyle = "#3B2D20"; c.lineWidth = 6; c.lineCap = "round";
		c.beginPath(); c.arc(128, 86, 44, 0.22 * Math.PI, 0.78 * Math.PI); c.stroke();
		c.fillStyle = "#CC3B2B"; c.fillRect(28, 34, 8, 8); c.fillStyle = "#6BFF7A"; c.fillRect(218, 34, 8, 8);
	});
	const ribTex = makeTex(64, 64, (c) => {
		c.fillStyle = "#B8B5AD"; c.fillRect(0, 0, 64, 64);
		c.fillStyle = "#C63B2B"; c.fillRect(0, 0, 6, 64);
		c.fillStyle = "#6F7278"; for (let x = 14; x < 64; x += 12) c.fillRect(x, 0, 4, 64);
	});
	const led = createLedController(wireframe);
	const delitUrl = "/cast/clacker/delit-albedo.png";
	const cloth = (baseHex: number, roughness: number, sheen: number, sheenHex: number, sheenRoughness: number, texUrl?: string) =>
		createProjectedClothMaterial({ textureUrl: texUrl, baseHex, roughness, sheen, sheenHex, sheenRoughness, wireframe });
	return {
		feltOlive: cloth(0x6f7347, 0.94, 0.65, 0xd9e0b0, 0.85),
		knitMoss: cloth(0x636b3d, 0.95, 0.72, 0xd9e0b0, 0.85),
		plasticBeige: m(0xc8bc9a, 0.72, 0.08),
		keycapBeige: m(0xd7ccb0, 0.65, 0.08),
		keyEbony: m(0x23201d, 0.55, 0.12),
		panelDark: m(0x363430, 0.65, 0.2),
		velvetBow: cloth(0x4b1d1b, 0.9, 0.75, 0xa64e4a, 0.55),
		brass: m(0xc99c46, 0.35, 0.78),
		steel: m(0xb8c0c8, 0.32, 0.45),
		hoseBlack: m(0x27292d, 0.65, 0.15),
		tapeSilver: m(0x9da4aa, 0.52, 0.35),
		tapeBlack: m(0x1c1c1e, 0.6, 0.1),
		leatherBoot: cloth(0x824b2b, 0.58, 0.18, 0xd4956a, 0.65, delitUrl),
		amberLed: m(0xffa933, 0.3, 0.1, { emissive: new THREE.Color(0xff9b24), emissiveIntensity: 1.4 }),
		orangeBtn: m(0xd9612b, 0.45, 0.1),
		ribbonGrey: m(ribTex ? 0xffffff : 0xb8b5ad, 0.72, 0.08, ribTex ? { map: ribTex } : {}),
		facePlate: m(faceTex ? 0xffffff : 0xc8bc9a, 0.74, 0.06, faceTex ? { map: faceTex } : {}),
		ledScreen: led.mat,
		ledHandle: led.handle,
	};
}

function add(p: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, pos: readonly [number, number, number], rot: readonly [number, number, number] = [0, 0, 0]): THREE.Mesh {
	const mesh = new THREE.Mesh(geo, mat);
	mesh.name = name;
	mesh.position.set(pos[0], pos[1], pos[2]);
	mesh.rotation.set(rot[0], rot[1], rot[2]);
	p.add(mesh);
	return mesh;
}

export function buildClackerHead(torso: THREE.Object3D, mats: ClackerMaterials): void {
	const head = Object.assign(new THREE.Group(), { name: "HeadBone" });
	head.position.set(0, 0.315, 0);
	torso.add(head);

	add(head, "HeadWoolShell", rbox(0.45, 0.285, 0.24, 0.036), mats.feltOlive, [0, 0.145, 0]);
	add(head, "CornerDuctTapeA", rbox(0.095, 0.036, 0.248, 0.004), mats.tapeSilver, [-0.185, 0.258, 0.002], [0, 0, 0.72]);
	add(head, "HeadFaceBezel", rbox(0.4, 0.24, 0.024, 0.012), mats.plasticBeige, [0, 0.145, 0.114]);
	add(head, "HeadCenterSmilePlate", new THREE.PlaneGeometry(0.18, 0.115), mats.facePlate, [0, 0.136, 0.128]);
	add(head, "HeadRearPlate", rbox(0.32, 0.195, 0.016, 0.008), mats.plasticBeige, [0, 0.145, -0.118]);
	for (const rx of [-0.078, 0.078]) add(head, "NeckRibbon", rbox(0.032, 0.13, 0.008, 0.002), mats.ribbonGrey, [rx, 0.02, -0.12]);

	for (let i = 0; i < 8; i++) add(head, `BrowKey${i}`, rbox(0.038, 0.032, 0.018, 0.004), mats.keycapBeige, [-0.148 + i * 0.042, 0.232, 0.126]);
	for (let i = 0; i < 6; i++) add(head, `JawKey${i}`, rbox(0.052, 0.032, 0.018, 0.004), mats.keycapBeige, [-0.135 + i * 0.054, 0.054, 0.126]);
	for (const sx of [-0.155, 0.155]) for (let r = 0; r < 3; r++) add(head, `SideKey${sx > 0 ? "L" : "R"}${r}`, rbox(0.05, 0.034, 0.018, 0.004), mats.keycapBeige, [sx, 0.098 + r * 0.044, 0.126]);

	for (const isLeft of [true, false]) {
		const sx = isLeft ? 0.058 : -0.058;
		add(head, `EyeSocket${isLeft ? "L" : "R"}`, cyl(0.034, 0.034, 0.014, 16), mats.panelDark, [sx, 0.158, 0.124], [Math.PI * 0.5, 0, 0]);
		const eyeBone = Object.assign(new THREE.Group(), { name: isLeft ? "EyeKeyLBone" : "EyeKeyRBone" });
		eyeBone.position.set(sx, 0.158, 0.132);
		add(eyeBone, "EyeKeyRim", cyl(0.028, 0.031, 0.016, 16), mats.keycapBeige, [0, 0, 0], [Math.PI * 0.5, 0, 0]);
		add(eyeBone, "EyeAmberLed", cyl(0.013, 0.015, 0.018, 14), mats.amberLed, [0, 0, 0.003], [Math.PI * 0.5, 0, 0]);
		head.add(eyeBone);
	}
	const headTop = Object.assign(new THREE.Group(), { name: "HeadTopBone" });
	headTop.position.set(0, 0.288, 0);
	head.add(headTop);
}
