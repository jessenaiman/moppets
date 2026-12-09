/**
 * Shared De-Lit Orthographic UV Projection + `D_Charlie` Cloth Sheen (`#proj-shared`).
 * Implements `threejs_skin_and_cloth_materials.md` Rules S-1..S-3 and rest-pose UV baking.
 */
import * as THREE from "three";

export interface ProjectedClothMaterialOptions {
  readonly textureUrl?: string;
  readonly baseHex: number;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly sheen?: number;
  readonly sheenHex?: number;
  readonly sheenRoughness?: number;
  readonly wireframe?: boolean;
}

export interface ProjectedUvBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

const _invRoot = new THREE.Matrix4();
const _relMat = new THREE.Matrix4();
const _vertex = new THREE.Vector3();

let sharedTextureLoader: THREE.TextureLoader | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function getTextureLoader(): THREE.TextureLoader {
  if (!sharedTextureLoader) {
    sharedTextureLoader = new THREE.TextureLoader();
  }
  return sharedTextureLoader;
}

/**
 * Create a `MeshPhysicalMaterial` calibrated for `D_Charlie` cloth sheen (Rules S-1..S-3)
 * and optional de-lit albedo texture overlay.
 */
export function createProjectedClothMaterial(
  opts: ProjectedClothMaterialOptions,
): THREE.MeshPhysicalMaterial {
  const sheen = clamp(opts.sheen ?? 0.65, 0, 1);
  const sheenColor = new THREE.Color(opts.sheenHex ?? 0xffffff);
  // Rule S-2/S-3: Three.js scales diffuse light by (1 - 0.157 * max3(sheenColor * sheen)).
  const effectiveSheen = sheen * Math.max(sheenColor.r, sheenColor.g, sheenColor.b);
  const compScale = 1 / Math.max(0.5, 1 - 0.157 * effectiveSheen);

  const color = new THREE.Color(opts.baseHex);
  color.setRGB(
    Math.min(1, color.r * compScale),
    Math.min(1, color.g * compScale),
    Math.min(1, color.b * compScale),
  );

  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
    sheen,
    sheenColor,
    sheenRoughness: opts.sheenRoughness ?? 0.85,
    wireframe: Boolean(opts.wireframe),
  });

  if (opts.textureUrl && typeof document !== "undefined" && !opts.wireframe) {
    getTextureLoader().load(
      opts.textureUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        mat.map = tex;
        // Neutralize base tint once de-lit albedo loads so pixels are not double-tinted.
        mat.color.setHex(0xffffff);
        mat.needsUpdate = true;
      },
      undefined,
      () => {
        // Keep energy-compensated baseHex fallback if texture load fails.
      },
    );
  }

  return mat;
}

/**
 * Bake rest-pose orthographic front-projected `(u, v)` coordinates into cloned geometries
 * for matching meshes so de-lit albedos lock cleanly onto deforming limbs and coats.
 * Rear (`-Z`) vertices project through the `Z=0` mirror-symmetry plane for seamless side edges.
 */
export function bakeRestPoseProjectedUvs(
  root: THREE.Object3D,
  meshNames: ReadonlySet<string>,
  bounds: ProjectedUvBounds,
): void {
  root.updateMatrixWorld(true);
  _invRoot.copy(root.matrixWorld).invert();

  const spanX = Math.max(1e-5, bounds.maxX - bounds.minX);
  const spanY = Math.max(1e-5, bounds.maxY - bounds.minY);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !meshNames.has(mesh.name)) return;
    const srcGeom = mesh.geometry;
    const pos = srcGeom?.getAttribute("position");
    if (!srcGeom || !pos) return;

    const geom = srcGeom.clone();
    const uvs = new Float32Array(pos.count * 2);
    _relMat.multiplyMatrices(_invRoot, mesh.matrixWorld);

    for (let i = 0; i < pos.count; i++) {
      _vertex.fromBufferAttribute(pos, i).applyMatrix4(_relMat);
      // Mirror-symmetry projects both +Z front and -Z rear through the Z=0 XY plane.
      const u = clamp((_vertex.x - bounds.minX) / spanX, 0.04, 0.96);
      const v = clamp((_vertex.y - bounds.minY) / spanY, 0.04, 0.96);
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }

    geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    mesh.geometry = geom;
  });
}
