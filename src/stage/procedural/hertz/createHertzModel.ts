/**
 * Entrypoint factory for Hertz (`150 DU`, `src/stage/procedural/hertz/`):
 * 1990s wood-grain CRT TV + live phosphor oscilloscope CanvasTexture,
 * coiled brass spring + V-antennas, dangling RCA plugs, patched vest (D_Charlie sheen)
 * with yellow STOP BUFFERING!!! sticky note, red/charcoal clamp claws,
 * high-top sneakers, compact rolling AV-cart dolly with 4 casters, and 5 clips.
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachHertzLiveDriver, createHertzAnimations } from "./hertzAnimations.ts";
import { buildHertzHead, createHertzMaterials } from "./hertzHeadAndScreen.ts";
import { buildHertzTorsoAndLimbs } from "./hertzTorsoAndLimbs.ts";

const HERTZ_PROJECTED_MESHES = new Set(["VestTorsoShell"]);

export function createHertzModel(options: ProceduralModelOptions = {}): THREE.Group {
	const mats = createHertzMaterials(Boolean(options.wireframe));
	const { root, torso } = buildHertzTorsoAndLimbs(mats);
	buildHertzHead(torso, mats);
	root.name = "HertzProceduralModel";
	const restBox = new THREE.Box3().setFromObject(root);
	bakeRestPoseProjectedUvs(root, HERTZ_PROJECTED_MESHES, {
		minX: restBox.min.x,
		maxX: restBox.max.x,
		minY: restBox.min.y,
		maxY: restBox.max.y,
	});

	const castShadow = options.castShadow ?? true;
	const receiveShadow = options.receiveShadow ?? true;
	root.traverse((obj) => {
		if ((obj as THREE.Mesh).isMesh) {
			const m = obj as THREE.Mesh;
			m.castShadow = castShadow;
			m.receiveShadow = receiveShadow;
		}
	});

	root.animations = createHertzAnimations();
	attachHertzLiveDriver(root, mats.crtCtrl);
	root.userData.strideLengthM = 0.56;
	return root;
}
