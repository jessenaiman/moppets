import * as THREE from "three";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";
export interface HertzCrtController { update(t: number, level: number, singing: boolean, mouthOpen: boolean): void; }
export interface HertzMaterials {
	readonly wood: THREE.MeshStandardMaterial;
	readonly bezel: THREE.MeshStandardMaterial;
	readonly brass: THREE.MeshStandardMaterial;
	readonly steel: THREE.MeshStandardMaterial;
	readonly vest: THREE.Material;
	readonly creamPatch: THREE.Material;
	readonly sneakerCanvas: THREE.Material;
	readonly conduit: THREE.MeshStandardMaterial;
	readonly redClaw: THREE.MeshStandardMaterial;
	readonly creamRubber: THREE.MeshStandardMaterial;
	readonly darkTape: THREE.MeshStandardMaterial;
	readonly rcaYellow: THREE.MeshStandardMaterial;
	readonly rcaRed: THREE.MeshStandardMaterial;
	readonly stickyNote: THREE.MeshStandardMaterial;
	readonly crtScreen: THREE.MeshStandardMaterial;
	readonly crtCtrl: HertzCrtController;
}
function paintCanvasTex(draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
	if (typeof document === "undefined") return null;
	const c = document.createElement("canvas");
	c.width = 128;
	c.height = 128;
	const g = c.getContext("2d");
	if (!g) return null;
	draw(g);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	return tex;
}

function createHertzCrtController(wireframe: boolean): { mat: THREE.MeshStandardMaterial; ctrl: HertzCrtController } {
	if (typeof document === "undefined" || wireframe) {
		return {
			mat: new THREE.MeshStandardMaterial({ color: 0x1a2c27, emissive: 0x102820, roughness: 0.16, wireframe }),
			ctrl: { update() {} },
		};
	}
	const c = document.createElement("canvas");
	c.width = 256;
	c.height = 192;
	const g = c.getContext("2d");
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xdffef2, emissiveIntensity: 0.72, roughness: 0.16 });
	const ctrl: HertzCrtController = {
		update(t, level, singing, mouthOpen) {
			if (!g) return;
			g.fillStyle = "#182824";
			g.fillRect(0, 0, 256, 192);
			g.strokeStyle = "rgba(88,255,168,0.12)";
			for (let x = 32; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 192); g.stroke(); }
			for (let y = 32; y < 192; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
			g.font = "bold 14px monospace";
			g.fillStyle = "#6cffc2";
			g.fillText("CH 04", 16, 24);
			g.fillStyle = "#f4be4e";
			g.fillText("VIDEO 1", 180, 24);
			const h = Math.max(3, Math.round(26 * (Math.abs(Math.sin(t * 0.75)) > 0.985 ? 0.12 : 1.0)));
			for (const cx of [84, 172]) {
				g.fillStyle = "#76ffea";
				g.fillRect(cx - 14, 92 - h, 28, h * 2);
				g.fillRect(cx - 18, 92 - Math.round(h * 0.75), 36, Math.round(h * 1.5));
				if (h > 10) { g.fillStyle = "#162622"; g.fillRect(cx - 4, 92 - Math.round(h * 0.42), 8, Math.round(h * 0.84)); }
			}
			g.fillStyle = "#f7bd46";
			g.fillRect(68, 50, 32, 6);
			g.fillRect(156, 50, 32, 6);
			g.fillRect(104, 128, 8, 8);
			g.fillRect(144, 128, 8, 8);
			g.fillRect(112, 134, 32, mouthOpen || singing ? 10 + Math.round(level * 10) : 7);
			g.strokeStyle = "#62ff9e";
			g.lineWidth = 2;
			g.beginPath();
			const amp = 6 + (singing ? 12 : 4) * Math.max(0.25, level);
			for (let x = 10; x <= 246; x += 6) {
				const y = 168 + Math.sin(x * 0.085 + t * 9.0) * amp * Math.cos(x * 0.025 - t * 3.0);
				if (x === 10) g.moveTo(x, y); else g.lineTo(x, y);
			}
			g.stroke();
			tex.needsUpdate = true;
		},
	};
	ctrl.update(0, 0.25, false, false);
	return { mat, ctrl };
}

export function createHertzMaterials(wireframe: boolean): HertzMaterials {
	const crt = createHertzCrtController(wireframe);
	const woodTex = wireframe ? null : paintCanvasTex((g) => {
		g.fillStyle = "#9c6638";
		g.fillRect(0, 0, 128, 128);
		for (let x = 0; x < 128; x += 4) { g.fillStyle = x % 8 === 0 ? "rgba(64,34,14,0.26)" : "rgba(210,160,104,0.20)"; g.fillRect(x, 0, 2, 128); }
	});
	const stickyTex = wireframe ? null : paintCanvasTex((g) => {
		g.fillStyle = "#f4da64";
		g.fillRect(0, 0, 128, 128);
		g.fillStyle = "rgba(180,140,40,0.22)";
		g.fillRect(0, 0, 128, 16);
		g.fillStyle = "#221e16";
		g.font = "bold 20px monospace";
		g.textAlign = "center";
		g.fillText("STOP", 64, 52);
		g.font = "bold 14px monospace";
		g.fillText("BUFFERING!!!", 64, 78);
		g.fillRect(18, 90, 92, 3);
	});
	return {
		wood: new THREE.MeshStandardMaterial({ color: 0xa16a3c, map: woodTex, roughness: 0.56, metalness: 0.04, wireframe }),
		bezel: new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.54, metalness: 0.08, wireframe }),
		brass: new THREE.MeshStandardMaterial({ color: 0xcfa44e, roughness: 0.34, metalness: 0.68, wireframe }),
		steel: new THREE.MeshStandardMaterial({ color: 0xb6bcc2, roughness: 0.36, metalness: 0.58, wireframe }),
		vest: createProjectedClothMaterial({ baseHex: 0x6b4326, sheenHex: 0xaa8058, sheen: 0.65, sheenRoughness: 0.85, roughness: 0.88, textureUrl: "/cast/hertz/delit-albedo.png", wireframe }),
		creamPatch: createProjectedClothMaterial({ baseHex: 0xc2a57a, sheenHex: 0xead8b8, sheen: 0.52, sheenRoughness: 0.86, roughness: 0.88, wireframe }),
		sneakerCanvas: createProjectedClothMaterial({ baseHex: 0x34363a, sheenHex: 0x74777e, sheen: 0.35, sheenRoughness: 0.88, roughness: 0.84, wireframe }),
		conduit: new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.72, metalness: 0.06, wireframe }),
		redClaw: new THREE.MeshStandardMaterial({ color: 0xb63b30, roughness: 0.44, metalness: 0.34, wireframe }),
		creamRubber: new THREE.MeshStandardMaterial({ color: 0xd9ccb2, roughness: 0.8, metalness: 0.02, wireframe }),
		darkTape: new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.42, metalness: 0.08, wireframe }),
		rcaYellow: new THREE.MeshStandardMaterial({ color: 0xd9ad30, roughness: 0.48, metalness: 0.08, wireframe }),
		rcaRed: new THREE.MeshStandardMaterial({ color: 0xb8362c, roughness: 0.48, metalness: 0.08, wireframe }),
		stickyNote: new THREE.MeshStandardMaterial({ color: 0xf6de68, map: stickyTex, roughness: 0.78, metalness: 0.0, wireframe }),
		crtScreen: crt.mat,
		crtCtrl: crt.ctrl,
	};
}

function addPart(parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot?: [number, number, number]): THREE.Mesh {
	const m = new THREE.Mesh(geo, mat);
	m.name = name;
	m.position.set(...pos);
	if (rot) m.rotation.set(...rot);
	parent.add(m);
	return m;
}

export function buildHertzHead(torso: THREE.Group, mats: HertzMaterials): void {
	const head = new THREE.Group();
	head.name = "HeadBone";
	head.position.set(0, 0.255, 0);
	torso.add(head);

	addPart(head, "HeadNeckCollar", new THREE.CylinderGeometry(0.065, 0.075, 0.06, 16), mats.steel, [0, 0.01, 0]);
	addPart(head, "HeadCrtCabinet", new THREE.BoxGeometry(0.46, 0.33, 0.26, 4, 4, 4), mats.wood, [0, 0.175, -0.01]);
	addPart(head, "HeadCrtBackShell", new THREE.BoxGeometry(0.32, 0.22, 0.08, 2, 2, 2), mats.bezel, [0, 0.175, -0.15]);
	addPart(head, "HeadFaceBezel", new THREE.BoxGeometry(0.425, 0.295, 0.032, 3, 3, 2), mats.bezel, [0, 0.175, 0.115]);
	addPart(head, "HeadCrtScreen", new THREE.PlaneGeometry(0.275, 0.225, 4, 4), mats.crtScreen, [-0.048, 0.175, 0.133]);

	for (const [tag, xPos, yPos] of [["Top", 0.145, 0.24], ["Bot", 0.145, 0.155]] as const) {
		addPart(head, `TuningDial${tag}`, new THREE.CylinderGeometry(0.034, 0.036, 0.022, 16), mats.bezel, [xPos, yPos, 0.134], [Math.PI / 2, 0, 0]);
		addPart(head, `TuningDialBar${tag}`, new THREE.BoxGeometry(0.048, 0.01, 0.014), mats.steel, [xPos, yPos, 0.146], [0, 0, 0.55]);
	}
	for (let i = 0; i < 6; i += 1) {
		addPart(head, `SpeakerLouver${i}`, new THREE.BoxGeometry(0.088, 0.006, 0.008), mats.conduit, [0.145, 0.056 + i * 0.011, 0.132]);
	}

	const coilPts = Array.from({ length: 33 }, (_, i) => {
		const a = (i / 32) * Math.PI * 8;
		return new THREE.Vector3(Math.cos(a) * 0.016, 0.34 + (i / 32) * 0.075, Math.sin(a) * 0.016);
	});
	addPart(head, "AerialMountPlate", new THREE.CylinderGeometry(0.042, 0.048, 0.018, 12), mats.bezel, [0, 0.342, 0]);
	addPart(head, "AerialBrassCoil", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 28, 0.004, 6, false), mats.brass, [0, 0, 0]);
	for (const [side, sx, rz] of [["L", 1, -0.68], ["R", -1, 0.68]] as const) {
		addPart(head, `AerialRod${side}`, new THREE.CylinderGeometry(0.005, 0.007, 0.18, 8), mats.steel, [sx * 0.072, 0.415, 0], [0, 0, rz]);
		addPart(head, `AerialTip${side}`, new THREE.SphereGeometry(0.012, 10, 8), mats.steel, [sx * 0.13, 0.485, 0]);
	}

	const rca = new THREE.Group();
	rca.name = "RcaPlugGroup";
	rca.position.set(0.23, 0.16, 0);
	head.add(rca);
	for (const [idx, dx, mPlug] of [[0, 0.025, mats.rcaYellow], [1, 0.048, mats.rcaRed], [2, 0.072, mats.steel]] as const) {
		const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, -0.03, 0.01), new THREE.Vector3(dx * 0.9, -0.095, 0.015)]);
		addPart(rca, `RcaCable${idx}`, new THREE.TubeGeometry(curve, 10, 0.0045, 6, false), mats.conduit, [0, 0, 0]);
		addPart(rca, `RcaPlugBody${idx}`, new THREE.CylinderGeometry(0.008, 0.009, 0.028, 8), mPlug, [dx * 0.9, -0.105, 0.015]);
	}
}
