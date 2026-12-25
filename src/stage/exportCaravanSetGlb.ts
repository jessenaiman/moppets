import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { StageHandlesRef } from "./stageMountStep.ts";

interface ActiveStageGlbExportResult {
  readonly ok: boolean;
  readonly path?: string;
  readonly bytes?: number;
  readonly detachedRiders: number;
  readonly skippedNodes: string[];
  readonly error?: string;
}

declare global {
  interface Window {
    __moppetExportActiveStageGlb?: (
      episodeSlug?: string,
      filename?: string,
    ) => Promise<ActiveStageGlbExportResult>;
  }
}

interface DetachedEntry {
  readonly parent: THREE.Object3D;
  readonly child: THREE.Object3D;
}

interface SavedTransform {
  readonly obj: THREE.Object3D;
  readonly pos: THREE.Vector3;
  readonly rot: THREE.Euler;
  readonly scale: THREE.Vector3;
}

interface SavedTexOffset {
  readonly tex: THREE.Texture;
  readonly offset: THREE.Vector2;
}

const RESET_NODE_NAMES = new Set(["OrbitPivot", "WagonGroup", "CardboardHorse", "FenceGroup", "WindmillSails"]);
const RESET_TEX_NODES = new Set(["HillFar", "HillNear"]);

function hasShaderMaterial(obj: THREE.Object3D): boolean {
  const mat = (obj as THREE.Mesh).material;
  if (!mat) return false;
  return Array.isArray(mat) ? mat.some((m) => (m as THREE.ShaderMaterial).isShaderMaterial) : Boolean((mat as THREE.ShaderMaterial).isShaderMaterial);
}

function collectImages(root: THREE.Object3D): HTMLImageElement[] {
  const out = new Set<HTMLImageElement>();
  root.traverse((obj) => {
    const mat = (obj as THREE.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      const map = (m as THREE.MeshStandardMaterial).map;
      if (map?.image instanceof HTMLImageElement) out.add(map.image);
    }
  });
  return [...out];
}

async function waitForImages(root: THREE.Object3D, timeoutMs = 5000): Promise<void> {
  const pending = collectImages(root).filter((img) => !img.complete);
  if (!pending.length) return;
  await Promise.race([
    Promise.all(pending.map((img) => new Promise<void>((res) => { img.addEventListener("load", () => res(), { once: true }); img.addEventListener("error", () => res(), { once: true }); }))),
    new Promise<void>((res) => setTimeout(res, timeoutMs)),
  ]);
}

function snapshotAndResetRestPose(root: THREE.Object3D): { transforms: SavedTransform[]; texOffsets: SavedTexOffset[] } {
  const transforms: SavedTransform[] = [];
  const texOffsets: SavedTexOffset[] = [];
  root.traverse((obj) => {
    const isWheel = obj.name.startsWith("Wheel_");
    if (RESET_NODE_NAMES.has(obj.name) || isWheel) {
      transforms.push({ obj, pos: obj.position.clone(), rot: obj.rotation.clone(), scale: obj.scale.clone() });
      if (obj.name === "OrbitPivot") obj.rotation.y = 0;
      else if (obj.name === "WagonGroup") { obj.position.y = 0; obj.rotation.z = 0; }
      else if (obj.name === "CardboardHorse") { obj.position.y = 0.04; obj.rotation.z = 0; }
      else if (obj.name === "FenceGroup") obj.position.x = 0;
      else if (obj.name === "WindmillSails" || isWheel) obj.rotation.z = 0;
    }
    if (RESET_TEX_NODES.has(obj.name)) {
      const map = ((obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.map;
      if (map) { texOffsets.push({ tex: map, offset: map.offset.clone() }); map.offset.set(0, 0); }
    }
  });
  return { transforms, texOffsets };
}

const EXCLUDED_TURNTABLE_NODES = new Set([
  "Ground",
  "Hills",
  "FenceGroup",
  "GrassTufts",
  "Windmill",
  "TallyPerchActor",
  "ChipImg2ThreeJS",
]);

function detachExcluded(
  root: THREE.Object3D,
  riderMount?: THREE.Group,
  turntableOnly = true,
): { detached: DetachedEntry[]; detachedRiders: number; skippedNodes: string[] } {
  const detached: DetachedEntry[] = [];
  const skippedNodes: string[] = [];
  let detachedRiders = 0;
  if (riderMount) {
    for (const child of riderMount.children.slice()) {
      detached.push({ parent: riderMount, child });
      riderMount.remove(child);
      detachedRiders += 1;
    }
  }
  const toSkip: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if ((obj as THREE.Points).isPoints || hasShaderMaterial(obj) || (turntableOnly && EXCLUDED_TURNTABLE_NODES.has(obj.name))) {
      toSkip.push(obj);
    }
  });
  const skipSet = new Set(toSkip);
  for (const obj of toSkip) {
    if (!obj.parent || skipSet.has(obj.parent)) continue;
    detached.push({ parent: obj.parent, child: obj });
    skippedNodes.push(obj.name || obj.type);
    obj.parent.remove(obj);
  }
  return { detached, detachedRiders, skippedNodes };
}

export interface CaravanGlbExportDeps {
  readonly refs: { current: StageHandlesRef };
  readonly setPaused: (paused: boolean) => void;
}

export function registerCaravanSetGlbExporter(deps: CaravanGlbExportDeps): () => void {
  const fn = async (episodeSlug = "cardboard-horse", filename = "00_caravan_set.glb"): Promise<ActiveStageGlbExportResult> => {
    const bg = deps.refs.current.stage?.getActiveBg();
    if (!bg) throw new Error("No active stage backdrop mounted.");
    if (bg.ready) await bg.ready;
    await waitForImages(bg.group);
    deps.setPaused(true);
    const { detached, detachedRiders, skippedNodes } = detachExcluded(bg.group, bg.riderMount);
    const { transforms, texOffsets } = snapshotAndResetRestPose(bg.group);
    let glb: ArrayBuffer;
    try {
      const out = await new GLTFExporter().parseAsync(bg.group, { binary: true });
      if (!(out instanceof ArrayBuffer)) throw new Error("GLTFExporter did not return binary ArrayBuffer.");
      glb = out;
    } finally {
      for (const s of transforms) { s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.scale.copy(s.scale); }
      for (const s of texOffsets) s.tex.offset.copy(s.offset);
      for (const d of detached) d.parent.add(d.child);
      deps.setPaused(false);
    }
    const qs = `episode=${encodeURIComponent(episodeSlug)}&file=${encodeURIComponent(filename)}`;
    const resp = await fetch(`/__export/save-glb?${qs}`, { method: "POST", headers: { "Content-Type": "model/gltf-binary" }, body: glb });
    const json = (await resp.json()) as { ok: boolean; path?: string; bytes?: number; error?: string };
    return { ...json, detachedRiders, skippedNodes };
  };
  window.__moppetExportActiveStageGlb = fn;
  return () => { if (window.__moppetExportActiveStageGlb === fn) delete window.__moppetExportActiveStageGlb; };
}
