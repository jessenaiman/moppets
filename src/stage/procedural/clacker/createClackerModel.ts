/**
 * Entrypoint factory for Clacker (`98 DU`, `src/stage/procedural/clacker/`):
 * 1980s keyboard head with depressible amber keycap eyes, untouched chest keys,
 * crimson velvet bow tie + brass hammer collar, spring-wire key-hammer fingers,
 * 5 AnimationClips (with 3D 2-bone IK bench-clavinet play), and live CHIMERA driver.
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachClackerLiveDriver, createClackerAnimations } from "./clackerAnimations.ts";
import { buildClackerHead, createClackerMaterials } from "./clackerHeadAndDisplay.ts";
import { buildClackerTorsoAndLimbs } from "./clackerTorsoAndLimbs.ts";

const CLACKER_PROJECTED_MESHES = new Set(["BootUpperL", "BootUpperR"]);

export function createClackerModel(options: ProceduralModelOptions = {}): THREE.Group {
	const mats = createClackerMaterials(Boolean(options.wireframe));
	const { root, torso } = buildClackerTorsoAndLimbs(mats);
	buildClackerHead(torso, mats);
	root.name = "ClackerProceduralModel";
	const restBox = new THREE.Box3().setFromObject(root);
	bakeRestPoseProjectedUvs(root, CLACKER_PROJECTED_MESHES, {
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

	root.animations = createClackerAnimations();
	attachClackerLiveDriver(root, mats.ledHandle);
	root.userData.strideLengthM = 0.52;
	return root;
}
