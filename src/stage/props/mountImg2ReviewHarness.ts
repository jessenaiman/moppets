/**
 * Deterministic `/img2threejs` browser evaluation & turntable capture harness (`?img2review=click-drumkit&az=0`).
 * Uses a plain `WebGLRenderer` with NO post-processing composer per `R-POSTFX` in `createClickSuitcaseDrumKitModel.ts`.
 */
import * as THREE from "three";
import {
	configureClickSuitcaseDrumKitRenderer,
	createClickSuitcaseDrumKitEnvironment,
	createClickSuitcaseDrumKitModel,
	createClickSuitcaseDrumKitLookDevLights,
	frameClickSuitcaseDrumKitCamera,
} from "./createClickSuitcaseDrumKitModel.ts";

export function mountImg2ReviewHarness(host: HTMLElement): void {
	const params = new URLSearchParams(window.location.search);
	const az = Number(params.get("az") ?? "0");
	const el = Number(params.get("el") ?? "4");

	host.innerHTML = "";
	host.style.cssText = "margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;background:#808080;";

	const w = window.innerWidth || 1128;
	const h = window.innerHeight || 1342;
	const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
	renderer.setPixelRatio(1);
	renderer.setSize(w, h);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	configureClickSuitcaseDrumKitRenderer(renderer);
	host.appendChild(renderer.domElement);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x808080);
	scene.environment = createClickSuitcaseDrumKitEnvironment(renderer);

	const lights = createClickSuitcaseDrumKitLookDevLights();
	scene.add(lights);

	const model = createClickSuitcaseDrumKitModel({ castShadow: true, receiveShadow: true, textureSize: 512 });
	scene.add(model);
	scene.updateMatrixWorld(true);

	const camera = new THREE.PerspectiveCamera(28, w / h, 0.05, 30);
	frameClickSuitcaseDrumKitCamera(camera, model, { margin: 1.22, azimuthDeg: az, elevationDeg: el });

	const renderAt = (nextAz: number, nextEl = el) => {
		frameClickSuitcaseDrumKitCamera(camera, model, { margin: 1.22, azimuthDeg: nextAz, elevationDeg: nextEl });
		renderer.render(scene, camera);
	};

	// Wait briefly for any async referencePbr Image textures to decode, then re-render cleanly
	renderAt(az, el);
	setTimeout(() => renderAt(az, el), 220);
	setTimeout(() => renderAt(az, el), 550);

	(window as unknown as Record<string, unknown>).__img2Review = {
		setAngle(nextAz: number, nextEl = 4) {
			renderAt(nextAz, nextEl);
			return true;
		},
		exportPartManifest() {
			const runtime = model.userData.sculptRuntime as {
				nodes: Record<string, THREE.Object3D>;
				meshes: Record<string, THREE.Mesh>;
			};
			return {
				parts: Object.keys(runtime?.meshes ?? {}).map((id) => ({
					id,
					meshName: runtime.meshes[id]?.name ?? id,
					vertexCount: runtime.meshes[id]?.geometry?.attributes?.position?.count ?? 0,
				})),
			};
		},
	};
}
