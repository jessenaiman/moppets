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
  "gruff", "hertz", "leadsinger", "midge", "moonbell", "neon", "ozzi", "splice",
  "tabby", "tally", "thrum", "tracker", "watt", "zap",
]);

const TARGET_HEIGHT = 1.64;
const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<GLTF | null>>();

export function hasGlbForCast(rawId: string): boolean {
  return GLB_IDS.has(canonicalCastId(rawId));
}

function loadGlbTemplate(rawId: string): Promise<GLTF | null> {
  const id = canonicalCastId(rawId);
  if (!GLB_IDS.has(id)) return Promise.resolve(null);
  const cached = templateCache.get(id);
  if (cached) return cached;
  const url = `/cast/${id}/${id}-3d.glb`;
  const promise = loader.loadAsync(url).catch(() => null);
  templateCache.set(id, promise);
  return promise;
}

function normalizeRigBounds(root: THREE.Object3D): THREE.Group {
  const mount = new THREE.Group();
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const scale = TARGET_HEIGHT / Math.max(0.05, size.y);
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

/**
 * Load & clone a cached Studio 404 GLB rig normalized to `TARGET_HEIGHT` with feet flush at `y=0`.
 * Never destroys cached source template assets when an instance is disposed.
 */
export async function instantiateGlbActor(rawId: string): Promise<GlbActorInstance | null> {
  const gltf = await loadGlbTemplate(rawId);
  if (!gltf) return null;
  const id = canonicalCastId(rawId);
  const cloned = SkeletonUtils.clone(gltf.scene);
  const group = normalizeRigBounds(cloned);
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
