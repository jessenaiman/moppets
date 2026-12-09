/**
 * Carbon (`124 DU`) PBR materials and `404 AUDIT · C-6` brushed brass chest nameplate texture.
 */
import * as THREE from "three";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

export interface CarbonMaterials {
	readonly chassis: THREE.MeshPhysicalMaterial;
	readonly chassisDark: THREE.MeshStandardMaterial;
	readonly bezel: THREE.MeshStandardMaterial;
	readonly chamferTrim: THREE.MeshStandardMaterial;
	readonly eyeLed: THREE.MeshStandardMaterial;
	readonly mouthLed: THREE.MeshStandardMaterial;
	readonly pupil: THREE.MeshStandardMaterial;
	readonly brassPlate: THREE.MeshStandardMaterial;
	readonly clipboardSteel: THREE.MeshStandardMaterial;
	readonly paper: THREE.MeshStandardMaterial;
	readonly crowbar: THREE.MeshStandardMaterial;
}

function createNameplateTexture(): THREE.CanvasTexture | null {
	if (typeof document === "undefined") return null;
	const canvas = document.createElement("canvas");
	canvas.width = 512;
	canvas.height = 288;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	const grad = ctx.createLinearGradient(0, 0, 512, 288);
	grad.addColorStop(0, "#B39B5E");
	grad.addColorStop(0.5, "#9D8751");
	grad.addColorStop(1, "#7F6B3C");
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, 512, 288);

	ctx.strokeStyle = "rgba(40, 32, 16, 0.25)";
	ctx.lineWidth = 2;
	for (let y = 4; y < 288; y += 6) {
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(512, y);
		ctx.stroke();
	}

	ctx.strokeStyle = "#3E331A";
	ctx.lineWidth = 10;
	ctx.strokeRect(10, 10, 492, 268);

	ctx.fillStyle = "#1D1B16";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = "900 122px system-ui, -apple-system, sans-serif";
	ctx.fillText("404", 256, 114);
	ctx.font = "700 44px system-ui, -apple-system, sans-serif";
	ctx.fillText("AUDIT · C-6", 256, 212);

	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.needsUpdate = true;
	return tex;
}

export function createCarbonMaterials(wireframe = false): CarbonMaterials {
	const plateTex = wireframe ? null : createNameplateTexture();
	return {
		chassis: createProjectedClothMaterial({
			textureUrl: "/cast/carbon/delit-albedo.png",
			baseHex: 0x1a1c20,
			roughness: 0.56,
			metalness: 0.62,
			sheen: 0.18,
			sheenHex: 0x6b727d,
			sheenRoughness: 0.72,
			wireframe,
		}),
		chassisDark: new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.58, metalness: 0.65, wireframe }),
		bezel: new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.62, metalness: 0.55, wireframe }),
		chamferTrim: new THREE.MeshStandardMaterial({ color: 0x7e848d, roughness: 0.42, metalness: 0.78, wireframe }),
		eyeLed: new THREE.MeshStandardMaterial({
			color: 0xffa62b,
			emissive: 0xff9412,
			emissiveIntensity: 1.5,
			roughness: 0.22,
			metalness: 0.05,
			wireframe,
		}),
		mouthLed: new THREE.MeshStandardMaterial({
			color: 0xffa62b,
			emissive: 0xff9412,
			emissiveIntensity: 1.45,
			roughness: 0.22,
			metalness: 0.05,
			wireframe,
		}),
		pupil: new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.35, metalness: 0.2, wireframe }),
		brassPlate: new THREE.MeshStandardMaterial({
			map: plateTex,
			color: plateTex ? 0xffffff : 0x9d8751,
			roughness: 0.38,
			metalness: 0.72,
			wireframe,
		}),
		clipboardSteel: new THREE.MeshStandardMaterial({ color: 0xa2a8b0, roughness: 0.34, metalness: 0.82, wireframe }),
		paper: new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.88, metalness: 0.0, wireframe }),
		crowbar: new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.46, metalness: 0.8, wireframe }),
	};
}
