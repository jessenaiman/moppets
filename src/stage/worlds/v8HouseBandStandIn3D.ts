/**
 * Studio 404 v8-rooms 7-member House Band stand-ins grounded at physical stage instruments (`<180 LOC`).
 * Switches cleanly across `papercraft`, `procedural-3d`, and `blender-glb` tiers with `1x`/`2.5x` DU scaling.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { PlayerRigMode } from "../../play/playStudioTypes.ts";
import { V8PapercraftHouseBand3D } from "../papercraft/v8PapercraftHouseBand3D.ts";
import { getProceduralCharacter } from "../proceduralRegistry.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { V8BandKitProps3D } from "./v8BandKitProps3D.ts";
import { disposeObjectResources, loadShadowedGlb } from "./v8RoomMaterialAndInk.ts";

export interface HouseBandStationSpec {
	readonly id: string;
	readonly heightDu: number;
	readonly glbUrl: string;
	readonly pos1x: readonly [number, number, number];
	readonly pos25x: readonly [number, number, number];
	readonly yaw: number;
	readonly phase: number;
}

export const HOUSE_BAND_STANDINS: readonly HouseBandStationSpec[] = [
	{ id: "tabby", heightDu: 100, glbUrl: "/cast/tabby/tabby-3d.glb", pos1x: [0.67, 0.322, 3.74], pos25x: [0.32, 0.0, 3.32], yaw: 0, phase: 0.0 },
	{ id: "leadsinger", heightDu: 102, glbUrl: "/cast/leadsinger/leadsinger-3d.glb", pos1x: [-0.95, 0.0, 3.62], pos25x: [-0.95, 0.0, 3.62], yaw: 0, phase: 0.9 },
	{ id: "click", heightDu: 82, glbUrl: "/cast/click/click-3d.glb", pos1x: [-0.88, 0.297, -3.28], pos25x: [-0.88, 0.297, -3.28], yaw: 0, phase: 1.7 },
	{ id: "gruff", heightDu: 200, glbUrl: "/cast/gruff/gruff-3d.glb", pos1x: [-3.35, 0.0, 0.52], pos25x: [-3.35, 0.0, 0.52], yaw: 0.72, phase: 2.5 },
	{ id: "clacker", heightDu: 98, glbUrl: "/cast/clacker/clacker-3d.glb", pos1x: [3.1, 0.0, 2.38], pos25x: [3.1, 0.0, 2.38], yaw: Math.PI, phase: 3.3 },
	{ id: "fuzz", heightDu: 94, glbUrl: "/cast/fuzz/fuzz-3d.glb", pos1x: [2.25, 0.0, 2.1], pos25x: [2.25, 0.0, 2.1], yaw: -0.25, phase: 4.1 },
	{ id: "thrum", heightDu: 106, glbUrl: "/cast/thrum/thrum-3d.glb", pos1x: [-2.35, 0.0, -0.85], pos25x: [-2.35, 0.0, -0.85], yaw: 0.22, phase: 4.9 },
];

export function computeCanonDuScale(heightDu: number, rawHeightM: number, scaleMode: "1x" | "2.5x"): number {
	return ((heightDu / 100) * (scaleMode === "1x" ? 0.254 : 0.635)) / Math.max(0.01, rawHeightM);
}

interface LoadedStandIn {
	readonly spec: HouseBandStationSpec; readonly anchor: THREE.Group; readonly model: THREE.Group;
	readonly rawH: number; readonly rawMinY: number; readonly rawCx: number; readonly rawCz: number;
	readonly mixer?: THREE.AnimationMixer; readonly actions?: ReadonlyMap<string, THREE.AnimationAction>; baseOffsetY: number;
}

export class V8HouseBandStandIn3D {
	readonly group = new THREE.Group();
	private readonly loader = new GLTFLoader();
	private readonly bandKit: V8BandKitProps3D;
	private readonly papercraftBand: V8PapercraftHouseBand3D;
	private readonly glbItems = new Map<string, LoadedStandIn>();
	private readonly procItems = new Map<string, LoadedStandIn>();
	private glbLoadStarted = false;
	private lastScaleMode: "1x" | "2.5x" | null = null;
	private lastTimeSec = -1;
	private disposed = false;

	constructor(parent: THREE.Group) {
		this.group.name = "V8HouseBandStandIn3D";
		this.group.visible = false;
		this.bandKit = new V8BandKitProps3D(this.group, this.loader);
		this.papercraftBand = new V8PapercraftHouseBand3D(this.group, HOUSE_BAND_STANDINS);
		parent.add(this.group);
	}

	private mountEntry(target: Map<string, LoadedStandIn>, spec: HouseBandStationSpec, model: THREE.Group, box: THREE.Box3, withMixer: boolean): void {
		const anchor = Object.assign(new THREE.Group(), { name: `${withMixer ? "Proc" : "StandIn"}_${spec.id}` });
		anchor.rotation.y = spec.yaw;
		anchor.add(model);
		this.group.add(anchor);
		let mixer: THREE.AnimationMixer | undefined;
		let actions: Map<string, THREE.AnimationAction> | undefined;
		if (withMixer && model.animations.length > 0) {
			mixer = new THREE.AnimationMixer(model);
			actions = new Map();
			for (const clip of model.animations) {
				const act = mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity);
				actions.set(clip.name.trim().toLowerCase(), act);
			}
			(actions.get("play-instrument") ?? actions.get("idle") ?? actions.values().next().value)?.play();
		}
		const entry: LoadedStandIn = {
			spec, anchor, model, mixer, actions, baseOffsetY: 0,
			rawH: Math.max(0.01, box.max.y - box.min.y), rawMinY: box.min.y,
			rawCx: (box.min.x + box.max.x) * 0.5, rawCz: (box.min.z + box.max.z) * 0.5,
		};
		this.applyScale(entry, this.lastScaleMode ?? "2.5x");
		target.set(spec.id, entry);
	}

	private ensureProceduralModels(): void {
		for (const spec of HOUSE_BAND_STANDINS) {
			if (this.procItems.has(spec.id)) continue;
			const model = getProceduralCharacter(spec.id)?.createModel();
			if (!model) continue;
			model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; } });
			model.updateMatrixWorld(true);
			this.mountEntry(this.procItems, spec, model, new THREE.Box3().setFromObject(model), true);
		}
	}

	private applyScale(entry: LoadedStandIn, mode: "1x" | "2.5x"): void {
		const s = computeCanonDuScale(entry.spec.heightDu, entry.rawH, mode);
		const pos = mode === "1x" ? entry.spec.pos1x : entry.spec.pos25x;
		entry.anchor.position.set(pos[0], pos[1], pos[2]);
		entry.model.scale.setScalar(s);
		entry.baseOffsetY = -entry.rawMinY * s;
		entry.model.position.set(-entry.rawCx * s, entry.baseOffsetY, -entry.rawCz * s);
	}

	private stepEntry(entry: LoadedStandIn, hidden: boolean, modeChanged: boolean, scaleMode: "1x" | "2.5x", timeSec: number, dt: number, voiceEnergy: number): void {
		if (modeChanged) this.applyScale(entry, scaleMode);
		entry.anchor.visible = !hidden;
		if (hidden) return;
		const p = entry.spec.phase;
		const bobAmp = (scaleMode === "1x" ? 0.008 : 0.016) * (0.6 + voiceEnergy * 0.8);
		entry.anchor.rotation.z = Math.sin(timeSec * 2.2 + p) * 0.025;
		entry.model.position.y = entry.baseOffsetY + Math.max(0, Math.sin(timeSec * 4.4 + p)) * bobAmp;
		const singing = voiceEnergy > 0.14;
		const hasPlayInst = Boolean(entry.actions?.has("play-instrument"));
		const clipName = hasPlayInst ? "play-instrument" : singing ? "sing" : "idle";
		if (entry.mixer && entry.actions) {
			const next = entry.actions.get(clipName) ?? entry.actions.values().next().value;
			for (const a of entry.actions.values()) a.setEffectiveWeight(a === next ? 1 : 0);
			if (next) {
				next.timeScale = hasPlayInst ? (singing ? 1.18 : 0.76) : 1;
				next.play();
			}
			entry.mixer.update(dt);
		}
		const onFrame = entry.model.userData.onProceduralFrame as ((inp: Record<string, unknown>) => void) | undefined;
		onFrame?.({ singing, performing: true, atInstrumentStation: hasPlayInst, level: voiceEnergy, mouthOpen: singing && Math.sin(timeSec * 11 + p) > 0, beat: timeSec * 1.9, timeSec, actionClip: clipName });
	}

	private sync3dStandIns(rigMode: PlayerRigMode, scaleMode: "1x" | "2.5x", activeSongCastIds: readonly string[], timeSec: number, voiceEnergy: number): void {
		if (!this.glbLoadStarted) {
			this.glbLoadStarted = true;
			for (const spec of HOUSE_BAND_STANDINS) {
				void loadShadowedGlb(spec.glbUrl, this.loader, () => this.disposed, (m, box) => this.mountEntry(this.glbItems, spec, m, box, false));
			}
		}
		if (rigMode === "procedural-3d") this.ensureProceduralModels();
		this.bandKit.update(scaleMode, rigMode === "procedural-3d");
		const rawDt = this.lastTimeSec >= 0 ? timeSec - this.lastTimeSec : 1 / 60;
		const dt = rawDt <= 0 || rawDt > 0.5 ? 1 / 60 : rawDt;
		this.lastTimeSec = timeSec;
		const modeChanged = this.lastScaleMode !== scaleMode;
		this.lastScaleMode = scaleMode;
		const activeSet = new Set(activeSongCastIds);
		for (const spec of HOUSE_BAND_STANDINS) {
			const hidden = activeSet.has(spec.id);
			const proc = this.procItems.get(spec.id);
			const glb = this.glbItems.get(spec.id);
			const useProc = rigMode === "procedural-3d" && Boolean(proc);
			if (proc) this.stepEntry(proc, hidden || !useProc, modeChanged, scaleMode, timeSec, dt, voiceEnergy);
			if (glb) this.stepEntry(glb, hidden || useProc, modeChanged, scaleMode, timeSec, dt, voiceEnergy);
		}
	}

	update(worldId: StageWorldId, scaleMode: "1x" | "2.5x", activeSongCastIds: readonly string[], timeSec: number, voiceEnergy: number, rigMode: PlayerRigMode = "papercraft", foldFlat = false): void {
		if (this.disposed) return;
		const isBandStage = worldId === "theater" || worldId === "s404-crt-riser";
		this.group.visible = isBandStage;
		const isPaper = isBandStage && rigMode === "papercraft";
		this.papercraftBand.update(worldId, isPaper, scaleMode, activeSongCastIds, timeSec, voiceEnergy, foldFlat);
		if (!isBandStage) return;
		this.bandKit.group.visible = !isPaper;
		if (isPaper) {
			for (const e of [...this.glbItems.values(), ...this.procItems.values()]) e.anchor.visible = false;
			return;
		}
		this.sync3dStandIns(rigMode, scaleMode, activeSongCastIds, timeSec, voiceEnergy);
	}

	dispose(): void {
		this.disposed = true;
		this.bandKit.dispose();
		this.papercraftBand.dispose();
		for (const entry of [...this.glbItems.values(), ...this.procItems.values()]) {
			entry.mixer?.stopAllAction();
			disposeObjectResources(entry.anchor);
		}
		this.glbItems.clear();
		this.procItems.clear();
		this.group.removeFromParent();
	}
}
