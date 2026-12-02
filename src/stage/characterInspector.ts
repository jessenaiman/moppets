/**
 * Pure Three.js inspection, segment-recoloring, explode, and multi-format export helpers
 * for the integrated Studio 404 Character Inspector (`?inspector`).
 */
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { PLYExporter } from "three/examples/jsm/exporters/PLYExporter.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

export type InspectorExportFormat = "glb" | "gltf" | "obj" | "stl" | "ply" | "usdz";

export const INSPECTOR_EXPORT_FORMATS: readonly {
  readonly id: InspectorExportFormat;
  readonly label: string;
  readonly ext: string;
  readonly note: string;
}[] = [
  { id: "glb", label: "GLB (Binary glTF)", ext: "glb", note: "Textures + animations + skeleton" },
  { id: "gltf", label: "glTF (JSON)", ext: "gltf", note: "Embedded JSON glTF" },
  { id: "usdz", label: "USDZ (Apple / Quick Look)", ext: "usdz", note: "Static/PBR scene package" },
  { id: "obj", label: "OBJ (Wavefront Mesh)", ext: "obj", note: "Static geometry" },
  { id: "stl", label: "STL (3D Print Binary)", ext: "stl", note: "Watertight print mesh" },
  { id: "ply", label: "PLY (Polygon Binary)", ext: "ply", note: "Vertex/mesh interchange" },
];

export interface InspectorMeshPart {
  readonly id: string;
  readonly index: number;
  readonly name: string;
  readonly mesh: THREE.Mesh;
  readonly triangles: number;
  readonly vertices: number;
  readonly materialName: string;
  readonly originalColorHex: string | null;
  readonly basePosition: THREE.Vector3;
  readonly explodeOffset: THREE.Vector3;
  currentColorHex: string | null;
  visible: boolean;
}

export interface InspectorModelAnalysis {
  readonly parts: InspectorMeshPart[];
  readonly totalTriangles: number;
  readonly totalVertices: number;
  readonly boneNames: string[];
  readonly animatedPivotCount: number;
  readonly clipNames: string[];
  readonly boundsSize: THREE.Vector3;
  readonly boundsCenter: THREE.Vector3;
  readonly boundsMin: THREE.Vector3;
  readonly boundsMax: THREE.Vector3;
}

function createLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

export async function loadGltfFromUrl(url: string): Promise<GLTF> {
  return createLoader().loadAsync(url);
}

export async function loadGltfFromLocalFile(file: File): Promise<GLTF> {
  const loader = createLoader();
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".glb")) {
    const buffer = await file.arrayBuffer();
    return new Promise<GLTF>((resolve, reject) => {
      loader.parse(buffer, "", resolve, reject);
    });
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await loader.loadAsync(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function cloneGltfSceneForInspection(gltf: GLTF): {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const cloned = SkeletonUtils.clone(gltf.scene);
  const wrapper = new THREE.Group();
  wrapper.name = "InspectedCharacterRoot";
  wrapper.add(cloned);
  return {
    root: wrapper,
    animations: gltf.animations.map((clip) => clip.clone()),
  };
}

function getPrimaryColorMaterial(mesh: THREE.Mesh): (THREE.Material & { color?: THREE.Color }) | null {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!mat) return null;
  return mat as THREE.Material & { color?: THREE.Color };
}

function formatPartName(mesh: THREE.Mesh, index: number): string {
  const raw = mesh.name?.trim() || mesh.parent?.name?.trim() || "";
  if (raw && raw !== "Scene" && raw !== "InspectedCharacterRoot") {
    return raw.replaceAll("_", " ");
  }
  return `Part ${index + 1}`;
}

function triangleCountOf(geom: THREE.BufferGeometry): number {
  if (geom.index) return Math.floor(geom.index.count / 3);
  const pos = geom.getAttribute("position");
  return pos ? Math.floor(pos.count / 3) : 0;
}

export function analyzeAndPrepareModel(
  root: THREE.Object3D,
  animations: readonly THREE.AnimationClip[],
): InspectorModelAnalysis {
  root.updateMatrixWorld(true);
  const wholeBox = new THREE.Box3().setFromObject(root);
  const wholeCenter = new THREE.Vector3();
  const wholeSize = new THREE.Vector3();
  wholeBox.getCenter(wholeCenter);
  wholeBox.getSize(wholeSize);
  const maxDim = Math.max(wholeSize.x, wholeSize.y, wholeSize.z, 0.5);

  const parts: InspectorMeshPart[] = [];
  const boneSet = new Set<string>();
  let totalTriangles = 0;
  let totalVertices = 0;

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneSet.add(obj.name || `bone_${boneSet.size}`);
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const index = parts.length;
    const triangles = triangleCountOf(mesh.geometry);
    const vertices = mesh.geometry.getAttribute("position")?.count ?? 0;
    totalTriangles += triangles;
    totalVertices += vertices;

    const mat = getPrimaryColorMaterial(mesh);
    const originalColorHex = mat?.color ? `#${mat.color.getHexString()}` : null;
    const materialName = mat?.name?.trim() || (mat?.type ?? "Material");

    const meshBox = new THREE.Box3().setFromObject(mesh);
    const meshCenter = new THREE.Vector3();
    meshBox.getCenter(meshCenter);

    let localDir: THREE.Vector3;
    if (mesh.userData?.explodeOffset instanceof THREE.Vector3) {
      localDir = mesh.userData.explodeOffset.clone();
    } else {
      const worldDir = meshCenter.sub(wholeCenter);
      if (worldDir.lengthSq() < 1e-6) {
        const angle = index * 2.39996;
        worldDir.set(Math.cos(angle), 0.35, Math.sin(angle));
      }
      worldDir.normalize().multiplyScalar(maxDim * 0.45);

      localDir = worldDir.clone();
      if (mesh.parent) {
        const parentQuat = new THREE.Quaternion();
        const parentScale = new THREE.Vector3(1, 1, 1);
        mesh.parent.matrixWorld.decompose(new THREE.Vector3(), parentQuat, parentScale);
        localDir.applyQuaternion(parentQuat.invert());
        localDir.set(
          localDir.x / (Math.abs(parentScale.x) > 1e-4 ? parentScale.x : 1),
          localDir.y / (Math.abs(parentScale.y) > 1e-4 ? parentScale.y : 1),
          localDir.z / (Math.abs(parentScale.z) > 1e-4 ? parentScale.z : 1),
        );
      }
    }

    parts.push({
      id: `${mesh.uuid}:${index}`,
      index,
      name: formatPartName(mesh, index),
      mesh,
      triangles,
      vertices,
      materialName,
      originalColorHex,
      basePosition: mesh.position.clone(),
      explodeOffset: localDir,
      currentColorHex: originalColorHex,
      visible: mesh.visible,
    });
  });

  return {
    parts,
    totalTriangles,
    totalVertices,
    boneNames: Array.from(boneSet),
    animatedPivotCount: new Set(animations.flatMap(clip => clip.tracks.flatMap(track => {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      if (!binding.nodeName || !["quaternion", "rotation"].includes(binding.propertyName)) return [];
      const target = THREE.PropertyBinding.findNode(root, binding.nodeName);
      return target instanceof THREE.Object3D && !(target instanceof THREE.Bone) ? [target.uuid] : [];
    }))).size,
    clipNames: animations.map((c) => c.name || "Clip"),
    boundsSize: wholeSize,
    boundsCenter: wholeCenter,
    boundsMin: wholeBox.min.clone(),
    boundsMax: wholeBox.max.clone(),
  };
}

function ensureClonedMaterials(mesh: THREE.Mesh): void {
  if (mesh.userData.__inspectorMatCloned) return;
  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map((m) => m.clone());
  } else if (mesh.material) {
    mesh.material = mesh.material.clone();
  }
  mesh.userData.__inspectorMatCloned = true;
}

export function setPartColor(part: InspectorMeshPart, hex: string): void {
  ensureClonedMaterials(part.mesh);
  const mats = Array.isArray(part.mesh.material) ? part.mesh.material : [part.mesh.material];
  for (const m of mats) {
    const colored = m as THREE.Material & { color?: THREE.Color };
    if (colored?.color) {
      colored.color.set(hex);
      colored.needsUpdate = true;
    }
  }
  part.currentColorHex = hex;
}

export function restorePartColor(part: InspectorMeshPart): void {
  if (!part.originalColorHex) return;
  setPartColor(part, part.originalColorHex);
}

export function setModelWireframe(root: THREE.Object3D, wireframe: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const wired = m as THREE.Material & { wireframe?: boolean };
      if (wired && "wireframe" in wired) {
        wired.wireframe = wireframe;
        wired.needsUpdate = true;
      }
    }
  });
}

export function applyExplodeAmount(parts: readonly InspectorMeshPart[], amount01: number): void {
  const clamped = Math.max(0, Math.min(1, amount01));
  for (const part of parts) {
    part.mesh.position.copy(part.basePosition).addScaledVector(part.explodeOffset, clamped);
  }
}

export function disposeObjectHierarchy(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) if (m) materials.add(m);
    } else if (mat) {
      materials.add(mat);
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportInspectorModel(
  root: THREE.Object3D,
  animations: readonly THREE.AnimationClip[],
  parts: readonly InspectorMeshPart[],
  format: InspectorExportFormat,
  baseName: string,
  currentExplode01: number,
): Promise<void> {
  const safeName = baseName.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-|-$/g, "") || "moppet-character";
  // Temporarily zero explode so exports always keep authored bind/rest positions
  if (currentExplode01 > 0) applyExplodeAmount(parts, 0);
  root.updateMatrixWorld(true);

  try {
    if (format === "glb" || format === "gltf") {
      const exporter = new GLTFExporter();
      const binary = format === "glb";
      const result = await exporter.parseAsync(root, {
        binary,
        onlyVisible: true,
        animations: animations.length > 0 ? [...animations] : undefined,
      });
      if (result instanceof ArrayBuffer) {
        triggerDownload(new Blob([result], { type: "model/gltf-binary" }), `${safeName}.glb`);
      } else {
        triggerDownload(
          new Blob([JSON.stringify(result, null, 2)], { type: "model/gltf+json" }),
          `${safeName}.gltf`,
        );
      }
      return;
    }

    if (format === "obj") {
      const text = new OBJExporter().parse(root);
      triggerDownload(new Blob([text], { type: "text/plain;charset=utf-8" }), `${safeName}.obj`);
      return;
    }

    if (format === "stl") {
      const view = new STLExporter().parse(root, { binary: true });
      const copy = new Uint8Array(view.byteLength);
      copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
      triggerDownload(new Blob([copy], { type: "model/stl" }), `${safeName}.stl`);
      return;
    }

    if (format === "ply") {
      const data = await new Promise<ArrayBuffer>((resolve) => {
        new PLYExporter().parse(root, (res) => resolve(res), { binary: true });
      });
      triggerDownload(new Blob([data], { type: "application/octet-stream" }), `${safeName}.ply`);
      return;
    }

    if (format === "usdz") {
      const bytes = await new USDZExporter().parseAsync(root, {
        onlyVisible: true,
        animations: animations.length > 0 ? [...animations] : undefined,
      });
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      triggerDownload(new Blob([copy], { type: "model/vnd.usdz+zip" }), `${safeName}.usdz`);
    }
  } finally {
    if (currentExplode01 > 0) applyExplodeAmount(parts, currentExplode01);
  }
}

export function downloadInspectorManifest(
  characterId: string,
  sourceLabel: string,
  analysis: InspectorModelAnalysis,
): void {
  const payload = {
    characterId,
    source: sourceLabel,
    exportedAt: new Date().toISOString(),
    meshCount: analysis.parts.length,
    totalTriangles: analysis.totalTriangles,
    totalVertices: analysis.totalVertices,
    boneCount: analysis.boneNames.length,
    bones: analysis.boneNames,
    clipCount: analysis.clipNames.length,
    clips: analysis.clipNames,
    bounds: {
      size: analysis.boundsSize.toArray(),
      min: analysis.boundsMin.toArray(),
      max: analysis.boundsMax.toArray(),
    },
    parts: analysis.parts.map((p) => ({
      index: p.index,
      name: p.name,
      triangles: p.triangles,
      vertices: p.vertices,
      materialName: p.materialName,
      originalColorHex: p.originalColorHex,
      currentColorHex: p.currentColorHex,
      visible: p.visible,
    })),
  };
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    `${characterId}-inspector-manifest.json`,
  );
}
