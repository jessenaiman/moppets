/**
 * Entrypoint factory for Carbon (`124 DU`, `src/stage/procedural/carbon/`):
 * Matte-black anodized carbon-steel frame (`404 AUDIT · C-6`), 50%-drooped amber LED eyelids,
 * recessed amber mouth slot, articulated arms holding brushed-steel clipboard (L) + forged crowbar (R),
 * industrial boots, 5 AnimationClips, and 60 fps `userData.onProceduralFrame` driver.
 */
import * as THREE from "three";
import type { ProceduralModelOptions } from "../click/createClickModel.ts";
import { bakeRestPoseProjectedUvs } from "../shared/projectedDelitMaterial.ts";
import { attachCarbonLiveDriver, createCarbonAnimations } from "./carbonAnimations.ts";
import { buildCarbonChassisAndFace } from "./carbonHeadAndDisplay.ts";
import { createCarbonMaterials } from "./carbonMaterials.ts";
import { buildCarbonTorsoAndLimbs } from "./carbonTorsoAndLimbs.ts";

const CARBON_PROJECTED_MESHES = new Set(["CarbonChassis"]);

export function createCarbonModel(options: ProceduralModelOptions = {}): THREE.Group {
	const mats = createCarbonMaterials(Boolean(options.wireframe));
	const { root, torso } = buildCarbonTorsoAndLimbs(mats);
	const faceHandle = buildCarbonChassisAndFace(torso, mats);
	root.name = "CarbonProceduralModel";

	const restBox = new THREE.Box3().setFromObject(root);
	// Project CarbonChassis into the clean brushed-anodized forehead zone of delit-albedo.png
	// so facial LEDs, brass plate, and green chroma fringe never double-project onto the shell.
	bakeRestPoseProjectedUvs(root, CARBON_PROJECTED_MESHES, {
		minX: -1.3,
		maxX: 1.3,
		minY: restBox.min.y - 6.8,
		maxY: restBox.max.y + 0.04,
	});

	const castShadow = options.castShadow ?? true;
	const receiveShadow = options.receiveShadow ?? true;
	root.traverse((obj) => {
		if ((obj as THREE.Mesh).isMesh) {
			const mesh = obj as THREE.Mesh;
			mesh.castShadow = castShadow;
			mesh.receiveShadow = receiveShadow;
		}
	});

	root.animations = createCarbonAnimations();
	attachCarbonLiveDriver(root, faceHandle);
	root.userData.strideLengthM = 0.56;
	return root;
}
