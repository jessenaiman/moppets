/**
 * Dead-matte `/papercraft` Z-01 folded cardstock band-kit instruments on staggered `PopupHinge` creases.
 * Includes Gruff's washtub bass, Click's suitcase drums + `404` snare, Clacker's clavinet, and Fuzz's rig.
 */
import * as THREE from "three";
import { attachInkEdges, INK_SEPIA_CUT_HEX } from "./cardstockInkEdge.ts";
import { getSharedPaperGrainTexture } from "./cutoutExtruder.ts";
import { PopupHinge } from "./popupMechanisms.ts";

const INK = INK_SEPIA_CUT_HEX;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

function paintCard(w: number, h: number, bg: string, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture | null {
	if (typeof document === "undefined") return null;
	const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
	const ctx = cv.getContext("2d");
	if (!ctx) return null;
	ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
	draw(ctx, w, h);
	ctx.strokeStyle = "rgba(255, 246, 230, 0.34)"; ctx.lineWidth = 3;
	ctx.beginPath(); ctx.moveTo(2, h - 2); ctx.lineTo(2, 2); ctx.lineTo(w - 2, 2); ctx.stroke();
	ctx.strokeStyle = INK; ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
	const tex = new THREE.CanvasTexture(cv);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.needsUpdate = true;
	return tex;
}

function paperMat(tex: THREE.CanvasTexture | null, color: number, emissive = 0x000000, emisInt = 0): THREE.MeshStandardMaterial {
	const grain = getSharedPaperGrainTexture(256);
	return new THREE.MeshStandardMaterial({
		color: tex ? 0xffffff : color,
		map: tex ?? undefined,
		roughness: 1.0,
		metalness: 0.0,
		...(grain ? { bumpMap: grain, bumpScale: 0.008 } : {}),
		emissive: new THREE.Color(emissive),
		emissiveIntensity: emisInt,
	});
}

function part(g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, pos: readonly [number, number, number], rot: readonly [number, number, number] = [0, 0, 0]): void {
	const m = new THREE.Mesh(geo, mat);
	m.position.set(pos[0], pos[1], pos[2]);
	m.rotation.set(rot[0], rot[1], rot[2]);
	m.castShadow = m.receiveShadow = true;
	attachInkEdges(m, { color: 0x2c1e16, thresholdAngle: 24, opacity: 0.85 });
	g.add(m);
}

function buildWashtub(g: THREE.Group): void {
	const tubTex = paintCard(256, 128, "#7E8790", (c, w, h) => {
		c.fillStyle = "#5F6872"; c.fillRect(0, h * 0.62, w, h * 0.38);
		c.fillStyle = "#9BA5AE"; c.fillRect(0, 0, w, 14);
		c.strokeStyle = INK; c.lineWidth = 3;
		for (let y = 34; y < h; y += 26) { c.beginPath(); c.moveTo(8, y); c.lineTo(w - 8, y); c.stroke(); }
	});
	const woodTex = paintCard(64, 256, "#8C5D3C", (c, w, h) => { c.fillStyle = "#6F462A"; c.fillRect(w * 0.55, 0, w * 0.45, h); });
	const tubMat = paperMat(tubTex, 0x7e8790);
	part(g, box(0.66, 0.38, 0.016), tubMat, [0, 0.19, 0]);
	part(g, box(0.66, 0.38, 0.016), tubMat, [0, 0.19, 0], [0, Math.PI * 0.5, 0]);
	part(g, box(0.055, 1.18, 0.018), paperMat(woodTex, 0x8c5d3c), [-0.26, 0.59, 0], [0, 0, -0.08]);
	part(g, box(0.016, 0.88, 0.01), paperMat(null, 0xd7ba89), [-0.11, 0.72, 0.01], [0, 0, 0.31]);
}

function buildDrums(g: THREE.Group): void {
	const caseTex = paintCard(256, 192, "#7D482A", (c, w, h) => {
		c.fillStyle = "#5C321B"; c.fillRect(18, 16, w - 36, h - 32);
		c.fillStyle = "#D4A44D"; c.fillRect(52, 8, 22, h - 16); c.fillRect(w - 74, 8, 22, h - 16);
	});
	const snareTex = paintCard(192, 128, "#B8BFC7", (c, w, h) => {
		c.fillStyle = "#ECE3D0"; c.fillRect(0, 0, w, 18);
		c.fillStyle = INK; c.font = "bold 46px monospace"; c.textAlign = "center"; c.fillText("404", w * 0.5, h * 0.68);
	});
	const reelTex = paintCard(128, 128, "#C9A14A", (c, w, h) => {
		c.fillStyle = "#2C1E16";
		for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; c.beginPath(); c.arc(w * 0.5 + Math.cos(a) * 32, h * 0.5 + Math.sin(a) * 32, 13, 0, Math.PI * 2); c.fill(); }
	});
	part(g, box(0.36, 0.24, 0.18), paperMat(caseTex, 0x7d482a), [0, 0.12, 0.04]);
	part(g, box(0.18, 0.16, 0.18), paperMat(snareTex, 0xb8bfc7), [-0.21, 0.16, 0.08]);
	part(g, box(0.024, 0.42, 0.014), paperMat(null, 0x6f5a44), [0.24, 0.21, 0.02]);
	part(g, new THREE.CylinderGeometry(0.13, 0.13, 0.012, 16), paperMat(reelTex, 0xc9a14a), [0.24, 0.42, 0.02], [0.22, 0, -0.14]);
}

function buildClavinet(g: THREE.Group): void {
	const cabTex = paintCard(256, 128, "#8B5734", (c, w, h) => { c.fillStyle = "#6C4024"; c.fillRect(10, 18, w - 20, h - 36); c.fillStyle = "#D4A359"; c.fillRect(w - 64, 24, 38, 18); });
	const keyTex = paintCard(256, 64, "#F0E5CE", (c, w, h) => { c.fillStyle = INK; for (let x = 14; x < w - 12; x += 22) c.fillRect(x, 0, 10, h * 0.58); });
	const oak = paperMat(cabTex, 0x8b5734);
	part(g, box(0.84, 0.16, 0.36), oak, [0, 0.52, 0]);
	part(g, box(0.74, 0.035, 0.14), paperMat(keyTex, 0xf0e5ce), [0, 0.615, 0.09]);
	for (const lx of [-0.36, 0.36]) for (const lz of [-0.13, 0.13]) part(g, box(0.04, 0.46, 0.04), oak, [lx, 0.23, lz]);
	part(g, box(0.54, 0.34, 0.24), oak, [0, 0.17, 0.36]);
}

function buildFuzzRig(g: THREE.Group): void {
	const ampTex = paintCard(192, 192, "#4A2328", (c, w, h) => { c.fillStyle = "#2A2422"; c.fillRect(16, 44, w - 32, h - 62); c.fillStyle = "#FFAF47"; c.fillRect(36, 12, w - 72, 22); });
	const crateTex = paintCard(128, 128, "#2759A8", (c, w, h) => { c.fillStyle = "#183366"; for (let y = 18; y < h - 14; y += 28) c.fillRect(16, y, w - 32, 14); });
	const rulerTex = paintCard(64, 256, "#EAB308", (c, _w, h) => { c.fillStyle = INK; for (let y = 10; y < h; y += 16) c.fillRect(0, y, y % 32 === 10 ? 28 : 16, 4); });
	part(g, box(0.42, 0.46, 0.28), paperMat(ampTex, 0x4a2328), [0.08, 0.23, -0.08]);
	part(g, box(0.24, 0.06, 0.02), paperMat(null, 0xffb35c, 0xff9a2e, 0.7), [0.08, 0.39, 0.065]);
	part(g, box(0.32, 0.3, 0.32), paperMat(crateTex, 0x2759a8), [-0.08, 0.15, 0.08], [0, 0.18, 0]);
	part(g, box(0.26, 0.32, 0.024), paperMat(null, 0x7c2d23), [-0.04, 0.22, 0.04], [0.14, -0.25, -0.16]);
	part(g, box(0.075, 0.78, 0.018), paperMat(rulerTex, 0xeab308), [0.01, 0.44, 0.07], [0.14, -0.25, -0.16]);
}

interface BandPropEntry {
	readonly hingePivot: THREE.Group;
	readonly scaleGroup: THREE.Group;
	readonly hinge: PopupHinge;
	readonly delaySec: number;
	waitSec: number;
	targetUp: boolean;
}

const STATIONS: readonly { id: string; pos: readonly [number, number, number]; build: (g: THREE.Group) => void }[] = [
	{ id: "washtub", pos: [-2.86, 0.0, 0.88], build: buildWashtub },
	{ id: "drums", pos: [-0.84, 0.297, -2.9], build: buildDrums },
	{ id: "clavinet", pos: [2.82, 0.0, 2.38], build: buildClavinet },
	{ id: "fuzzrig", pos: [2.54, 0.0, 2.12], build: buildFuzzRig },
];

export class V8PapercraftBandProps3D {
	readonly group = new THREE.Group();
	private readonly props: BandPropEntry[] = [];
	private lastFoldFlat = false;
	private lastBeatIdx = -1;

	constructor(parent: THREE.Group) {
		this.group.name = "V8PapercraftBandProps3D";
		STATIONS.forEach((st, idx) => {
			const hingePivot = Object.assign(new THREE.Group(), { name: `PaperBandProp_${st.id}` });
			hingePivot.position.set(st.pos[0], st.pos[1], st.pos[2]);
			const scaleGroup = new THREE.Group();
			st.build(scaleGroup);
			hingePivot.add(scaleGroup);
			this.group.add(hingePivot);
			this.props.push({
				hingePivot, scaleGroup,
				hinge: new PopupHinge(hingePivot, { foldLayer: idx, baseY: st.pos[1], initiallyUp: true }),
				delaySec: idx * 0.07, waitSec: 0, targetUp: true,
			});
		});
		parent.add(this.group);
	}

	update(scaleMode: "1x" | "2.5x", foldFlat: boolean, dt: number, beat: number, voiceEnergy: number): void {
		const scale = scaleMode === "1x" ? 0.4 : 1.0;
		const foldChanged = foldFlat !== this.lastFoldFlat;
		this.lastFoldFlat = foldFlat;
		const beatIdx = Math.floor(beat);
		const beatHit = beatIdx !== this.lastBeatIdx && voiceEnergy > 0.18;
		this.lastBeatIdx = beatIdx;
		for (const p of this.props) {
			p.scaleGroup.scale.setScalar(scale);
			if (foldChanged) { p.targetUp = !foldFlat; p.waitSec = p.delaySec; }
			if (p.waitSec > 0) {
				p.waitSec = Math.max(0, p.waitSec - dt);
				if (p.waitSec === 0) p.hinge.setState(p.targetUp, foldFlat, false);
			} else if (foldChanged && p.delaySec === 0) p.hinge.setState(p.targetUp, foldFlat, false);
			if (beatHit && p.hinge.isUp) p.hinge.impulse(0.28 + voiceEnergy * 0.35);
		}
	}

	dispose(): void {
		for (const p of this.props) {
			p.hinge.dispose();
			p.hingePivot.traverse((o) => {
				const m = o as THREE.Mesh;
				m.geometry?.dispose();
				const mats = Array.isArray(m.material) ? m.material : [m.material];
				for (const mat of mats) if (mat) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); }
			});
		}
		this.props.length = 0;
		this.group.removeFromParent();
	}
}
