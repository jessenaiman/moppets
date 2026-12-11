import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const BOX_POS = new THREE.Vector3();
const BOX_NRM = new THREE.Vector3();

/** Generate simple world-scale box-projected UVs when an imported static mesh lacks TEXCOORD_0. */
export function ensureBoxUvs(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) return;
  const pos = geo.attributes.position;
  if (!pos) return;
  const nrm = geo.attributes.normal;
  const uvArr = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    BOX_POS.fromBufferAttribute(pos, i);
    if (nrm) {
      BOX_NRM.fromBufferAttribute(nrm, i);
    } else {
      BOX_NRM.set(0, 1, 0);
    }
    const ax = Math.abs(BOX_NRM.x);
    const ay = Math.abs(BOX_NRM.y);
    const az = Math.abs(BOX_NRM.z);
    if (ay >= ax && ay >= az) {
      uvArr[i * 2] = BOX_POS.x;
      uvArr[i * 2 + 1] = BOX_POS.z;
    } else if (ax >= az) {
      uvArr[i * 2] = BOX_POS.z;
      uvArr[i * 2 + 1] = BOX_POS.y;
    } else {
      uvArr[i * 2] = BOX_POS.x;
      uvArr[i * 2 + 1] = BOX_POS.y;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
}

interface MergeBucket {
  readonly material: THREE.Material;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly sources: THREE.Mesh[];
}

function normalizeForMerge(
  mesh: THREE.Mesh,
  hasUvInBucket: boolean,
  relMatrix: THREE.Matrix4,
): THREE.BufferGeometry | null {
  const src = mesh.geometry;
  if (!src || !src.attributes.position) return null;

  const work = src.index ? src.toNonIndexed() : src.clone();
  work.applyMatrix4(relMatrix);

  if (!work.attributes.normal) {
    work.computeVertexNormals();
  }
  if (hasUvInBucket && !work.attributes.uv) {
    ensureBoxUvs(work);
  }

  for (const attrName of Object.keys(work.attributes)) {
    if (attrName === "position" || attrName === "normal") continue;
    if (hasUvInBucket && attrName === "uv") continue;
    work.deleteAttribute(attrName);
  }
  work.morphAttributes = {};
  work.clearGroups();
  return work;
}

/**
 * Collapse static multi-mesh GLB trees sharing identical materials into 1 draw call per material,
 * preserving anchor Empties (`STATION_*`, `PROP_*`, `CAM_*`, `PERCH_*`) and `CUTAWAY_*` nodes.
 */
export function mergeStaticMeshesByMaterial(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map<string, MergeBucket>();
  const removable: THREE.Mesh[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material;
    if (!mat) return;

    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        sources: [],
      };
      buckets.set(key, bucket);
    }
    bucket.sources.push(mesh);
  });

  for (const bucket of buckets.values()) {
    if (bucket.sources.length <= 1) continue;

    const anyHasUv = bucket.sources.some((m) => Boolean(m.geometry?.attributes?.uv));
    const geos: THREE.BufferGeometry[] = [];
    for (const srcMesh of bucket.sources) {
      relMatrix.multiplyMatrices(invRoot, srcMesh.matrixWorld);
      const norm = normalizeForMerge(srcMesh, anyHasUv, relMatrix);
      if (norm) geos.push(norm);
    }
    if (geos.length <= 1) {
      for (const g of geos) g.dispose();
      continue;
    }

    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.name = `Merged_${bucket.material.name || "Static"}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;

    for (const srcMesh of bucket.sources) {
      removable.push(srcMesh);
    }
    root.add(mergedMesh);
  }

  for (const oldMesh of removable) {
    oldMesh.parent?.remove(oldMesh);
    oldMesh.geometry?.dispose();
  }
}
