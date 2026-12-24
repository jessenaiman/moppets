import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { canonicalCastId } from "../choir/voiceColors.ts";

export interface GlbActorInstance {
  readonly id: string;
  readonly group: THREE.Group;
  readonly mixer: THREE.AnimationMixer;
  readonly clips: ReadonlyMap<string, THREE.AnimationClip>;
  readonly clipNames: readonly string[];
  readonly dispose: () => void;
}

const GLB_IDS = new Set([
  "carbon", "chip", "clacker", "clank", "click", "cue", "deck", "folio", "fuzz",
  "gruff", "hertz", "leadsinger", "midge", "moonbell", "neon", "ozzi", "penny", "splice",
  "tabby", "tally", "thrum", "tracker", "watt", "zap",
]);
const GLB_URL_OVERRIDE: Readonly<Record<string, string>> = {
  penny: "/cast/penny-preview/penny-3d.glb",
};

/** Canonical Bible body heights (meters, soles-to-crown excluding detachable instruments/props). */
const BIBLE_HEIGHT_M: Readonly<Record<string, number>> = {
  cue: 0.8,
  penny: 0.82,
  clank: 0.92,
  watt: 0.95,
  neon: 0.95,
  tabby: 0.96,
  gruff: 1.5,
};
const DEFAULT_BIBLE_HEIGHT_M = 0.96;
/** Shared stage multiplier preserving exact Bible ratios (gruff = 1.68, cue = 0.896, tabby = 1.075). */
const STAGE_SCALE_FACTOR = 1.12;
const EXCLUDED_BODY_PART = /^(washtub[_\s]+bass|floor[_\s]+xlr[_\s]+tail)$/i;
const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<GLTF | null>>();

export function hasGlbForCast(rawId: string): boolean {
  return GLB_IDS.has(canonicalCastId(rawId));
}

export function getActorHeight(rawId: string): number {
  const id = canonicalCastId(rawId);
  return (BIBLE_HEIGHT_M[id] ?? DEFAULT_BIBLE_HEIGHT_M) * STAGE_SCALE_FACTOR;
}

function loadGlbTemplate(rawId: string): Promise<GLTF | null> {
  const id = canonicalCastId(rawId);
  if (!GLB_IDS.has(id)) return Promise.resolve(null);
  const cached = templateCache.get(id);
  if (cached) return cached;
  const url = GLB_URL_OVERRIDE[id] ?? `/cast/${id}/${id}-3d.glb`;
  const promise = loader.loadAsync(url).catch(() => {
    templateCache.delete(id);
    return null;
  });
  templateCache.set(id, promise);
  return promise;
}

function isExcludedPropMesh(obj: THREE.Object3D, id: string): boolean {
  if (id !== "gruff") return false;
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (EXCLUDED_BODY_PART.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function measureBodyBounds(root: THREE.Object3D, id: string): THREE.Box3 {
  const box = new THREE.Box3();
  const partBox = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || isExcludedPropMesh(obj, id)) return;
    partBox.setFromObject(obj);
    if (!partBox.isEmpty()) box.union(partBox);
  });
  return box.isEmpty() ? new THREE.Box3().setFromObject(root) : box;
}

function normalizeRigBounds(root: THREE.Object3D, id: string): THREE.Group {
  const mount = new THREE.Group();
  const box = measureBodyBounds(root, id);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const targetH = (BIBLE_HEIGHT_M[id] ?? DEFAULT_BIBLE_HEIGHT_M) * STAGE_SCALE_FACTOR;
  const scale = targetH / Math.max(0.05, size.y);
  root.scale.multiplyScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj instanceof THREE.SkinnedMesh) obj.frustumCulled = false;
    }
  });
  mount.add(root);
  return mount;
}

let cachedCueHappyTex: THREE.CanvasTexture | null = null;

function getCueHappyFaceTex(): THREE.CanvasTexture {
  if (cachedCueHappyTex) return cachedCueHappyTex;
  const c = document.createElement("canvas"); c.width = 256; c.height = 224;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f0c98d";
  ctx.beginPath(); ctx.roundRect(14, 18, 228, 188, 26); ctx.fill();
  ctx.strokeStyle = "#5c3b20"; ctx.lineWidth = 8; ctx.stroke();
  // Soft rosy cheeks + happy ^ ^ crescent-smile ink eyes + warm smile matching cue_happy_crate_still.jpg.
  ctx.fillStyle = "rgba(232,142,108,0.58)";
  ctx.beginPath(); ctx.ellipse(66, 132, 22, 14, 0, 0, Math.PI * 2); ctx.ellipse(190, 132, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#2b1b12"; ctx.lineWidth = 11; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(82, 108, 24, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.beginPath(); ctx.arc(174, 108, 24, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.beginPath(); ctx.arc(128, 132, 34, Math.PI * 0.14, Math.PI * 0.86); ctx.stroke();
  const drawPencil = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.save(); ctx.strokeStyle = "#3a2513"; ctx.lineWidth = 18; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = "#f4c434"; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
  };
  drawPencil(120, 20, 24, 96); drawPencil(136, 20, 232, 96);
  cachedCueHappyTex = new THREE.CanvasTexture(c);
  cachedCueHappyTex.colorSpace = THREE.SRGBColorSpace;
  return cachedCueHappyTex;
}

function attachCueHappyFace(root: THREE.Object3D): void {
  const faceBone = root.getObjectByName("moppet_face_mount");
  if (!faceBone) return;
  const mat = new THREE.MeshBasicMaterial({ map: getCueHappyFaceTex(), transparent: true, side: THREE.DoubleSide });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.21), mat);
  card.name = "CueHappyFaceCard"; card.position.set(0, 0.01, 0.14);
  faceBone.add(card);
}

/**
 * Load & clone a cached Studio 404 GLB rig normalized by Bible body height ratio with soles at `y=0`.
 * Never destroys cached source template assets when an instance is disposed.
 */
export async function instantiateGlbActor(rawId: string): Promise<GlbActorInstance | null> {
  const gltf = await loadGlbTemplate(rawId);
  if (!gltf) return null;
  const id = canonicalCastId(rawId);
  const cloned = SkeletonUtils.clone(gltf.scene);
  if (id === "cue") attachCueHappyFace(cloned);
  const group = normalizeRigBounds(cloned, id);
  const mixer = new THREE.AnimationMixer(cloned);
  const clips = new Map<string, THREE.AnimationClip>();
  const clipNames: string[] = [];
  for (const clip of gltf.animations) {
    clips.set(clip.name, clip);
    clipNames.push(clip.name);
  }
  return {
    id,
    group,
    mixer,
    clips,
    clipNames,
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      group.removeFromParent();
    },
  };
}
