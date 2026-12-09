/**
 * 7-piece `/papercraft` Z-01 Pop-Up House Band (`tabby`, `leadsinger`, `click`, `gruff`, `clacker`, `fuzz`, `thrum`)
 * pairing `PapercraftPerformer3D` (2-bone IK playing motion + `PopupHinge` unfold) with `V8PapercraftBandProps3D`.
 */
import * as THREE from "three";
import { getCastCharacter } from "../../choir/castManifest.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { clamp, type PerformerUpdateInput } from "../actors/actorShared.ts";
import { PapercraftPerformer3D } from "./papercraftPerformer3D.ts";
import { V8PapercraftBandProps3D } from "./v8PapercraftBandProps3D.ts";

export interface PapercraftBandStationSpec {
	readonly id: string;
	readonly heightDu: number;
	readonly pos1x: readonly [number, number, number];
	readonly pos25x: readonly [number, number, number];
	readonly yaw: number;
	readonly phase: number;
}

export class V8PapercraftHouseBand3D {
	readonly group = new THREE.Group();
	private readonly performers = new Map<string, PapercraftPerformer3D>();
	private readonly props: V8PapercraftBandProps3D;
	private initialized = false;
	private lastTimeSec = -1;
	private disposed = false;

	constructor(parent: THREE.Group, private readonly stations: readonly PapercraftBandStationSpec[]) {
		this.group.name = "V8PapercraftHouseBand3D";
		this.group.visible = false;
		this.props = new V8PapercraftBandProps3D(this.group);
		parent.add(this.group);
	}

	private ensureBandCreated(): void {
		if (this.initialized) return;
		this.initialized = true;
		this.stations.forEach((spec, idx) => {
			const manifest = getCastCharacter(spec.id);
			const perf = new PapercraftPerformer3D(
				spec.id,
				manifest?.displayName ?? spec.id,
				manifest?.color ?? "#d9a75c",
				idx,
				manifest?.bibleAudit?.bibleHeroUrl ?? manifest?.portraitUrl,
			);
			this.performers.set(spec.id, perf);
			this.group.add(perf.group);
		});
	}

	update(
		worldId: StageWorldId,
		visible: boolean,
		scaleMode: "1x" | "2.5x",
		activeSongCastIds: readonly string[],
		timeSec: number,
		voiceEnergy: number,
		foldFlat = false,
	): void {
		if (this.disposed) return;
		this.group.visible = visible;
		if (!visible) return;
		this.ensureBandCreated();

		const rawDt = this.lastTimeSec >= 0 ? timeSec - this.lastTimeSec : 1 / 60;
		const dt = rawDt <= 0 || rawDt > 0.5 ? 1 / 60 : rawDt;
		this.lastTimeSec = timeSec;
		const beat = timeSec * 1.9;
		this.props.update(scaleMode, foldFlat, dt, beat, voiceEnergy);

		const unit100M = scaleMode === "1x" ? 0.254 : 0.635;
		const activeSet = new Set(activeSongCastIds);
		const singing = voiceEnergy > 0.14;
		const level = clamp(0.18 + voiceEnergy * 0.82, 0, 1);

		this.stations.forEach((spec, idx) => {
			const perf = this.performers.get(spec.id);
			if (!perf) return;
			const hidden = activeSet.has(spec.id);
			perf.group.visible = !hidden;
			if (hidden) return;
			const manifest = getCastCharacter(spec.id);
			const pos = scaleMode === "1x" ? spec.pos1x : spec.pos25x;
			const inp: PerformerUpdateInput = {
				key: `paper-band-${spec.id}`,
				castId: spec.id,
				manifest,
				cel: {
					atlasUrl: manifest?.portraitUrl ?? "",
					cols: 1,
					rows: 1,
					frame: 0,
					action: singing ? "sing" : "idle",
					source: "pin-atlas",
					anchorY: 1,
				},
				accentColor: manifest?.color ?? "#d9a75c",
				worldId,
				x: pos[0],
				y: pos[1],
				z: pos[2],
				floorY: pos[1],
				worldHeight: (spec.heightDu / 100) * unit100M,
				facing: 0,
				rotY: spec.yaw,
				allowFullYaw: true,
				squashX: 1,
				stretchY: 1,
				leanRad: 0,
				timeSec,
				beat,
				performing: true,
				singing,
				level,
				mouthOpen: singing && Math.sin(timeSec * 11 + spec.phase) > 0,
				gagActive: false,
				phaseIndex: idx,
				actionClip: voiceEnergy > 0.1 ? "sing" : "groove",
				rigPreference: "papercraft",
				popupActive: true,
				foldFlat,
				foldLayer: idx,
			};
			perf.update(inp);
		});
	}

	dispose(): void {
		this.disposed = true;
		this.props.dispose();
		for (const perf of this.performers.values()) {
			perf.dispose();
			perf.group.removeFromParent();
		}
		this.performers.clear();
		this.group.removeFromParent();
	}
}
