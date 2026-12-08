/**
 * Studio 404 v8-rooms dead-matte cardstock material tuning, batched `#1c1c1c` ink outlines
 * (using root-relative transforms for both main and cutaway walls), and `CUTAWAY_*` tracking (`<120 LOC`).
 */
import * as THREE from "three";

export interface PreparedRoomAssets {
  readonly cutawayMeshes: readonly THREE.Object3D[];
  readonly inkLines: THREE.LineSegments | null;
  readonly cutawayInkLines: THREE.LineSegments | null;
}

function tuneDeadMatteMaterial(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!("isMeshStandardMaterial" in std) || !std.isMeshStandardMaterial) return;
  const hasGlow = Boolean(
    std.emissive && (std.emissive.r + std.emissive.g + std.emissive.b) * (std.emissiveIntensity ?? 1) > 0.05,
  );
  if (!hasGlow) {
    std.roughness = Math.max(0.86, std.roughness);
    std.metalness = Math.min(0.18, std.metalness);
  }
  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
    std.map.anisotropy = 4;
  }
  std.needsUpdate = true;
}

function buildInkSegments(edgePositions: number[], name: string): THREE.LineSegments | null {
  if (edgePositions.length === 0) return null;
  const mergedGeo = new THREE.BufferGeometry();
  mergedGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgePositions, 3));
  const inkMat = new THREE.LineBasicMaterial({
    color: 0x1c1c1c,
    transparent: true,
    opacity: 0.72,
  });
  const lines = new THREE.LineSegments(mergedGeo, inkMat);
  lines.name = name;
  return lines;
}

export function prepareRoomVisualsAndInk(root: THREE.Object3D): PreparedRoomAssets {
  const cutawayMeshes: THREE.Object3D[] = [];
  const mainEdgePositions: number[] = [];
  const cutawayEdgePositions: number[] = [];
  const v = new THREE.Vector3();

  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const isCutaway = obj.name.startsWith("CUTAWAY_");
    if (isCutaway) {
      cutawayMeshes.push(obj);
    }
    mesh.castShadow = !isCutaway;
    mesh.receiveShadow = true;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m) tuneDeadMatteMaterial(m);
    }

    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    const targetArr = isCutaway ? cutawayEdgePositions : mainEdgePositions;
    const edges = new THREE.EdgesGeometry(mesh.geometry, 24);
    const posAttr = edges.getAttribute("position");
    if (posAttr) {
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(relMat);
        targetArr.push(v.x, v.y, v.z);
      }
    }
    edges.dispose();
  });

  const inkLines = buildInkSegments(mainEdgePositions, "MergedInkOutlines");
  const cutawayInkLines = buildInkSegments(cutawayEdgePositions, "CutawayInkOutlines");
  if (inkLines) root.add(inkLines);
  if (cutawayInkLines) root.add(cutawayInkLines);

  return { cutawayMeshes, inkLines, cutawayInkLines };
}
