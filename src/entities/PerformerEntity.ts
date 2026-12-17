/**
 * Generic Hybrid Stage Performer (`moppet-choir-e9b.36`).
 * Zero hardcoded character IDs or runtime mesh surgery: mounts either a `/papercraft` `imageCard`
 * cardstock cutout (with `hinge` / `FlapSpring` fold-flat) or a production `.glb` via `GLTFLoader`
 * + `AnimationMixer` per `world.json`.
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { PerformerRenderMode, WorldCastSpec } from "../core/WorldData.ts";
import { studioModels, type StudioModel } from "../stage/cast/studioModels.ts";
import type { VocalArticSample } from "../choir/vocalTiming.ts";
import { disposeObject3D } from "../utils/dispose.ts";
import {
  hinge,
  imageCard,
  type HingeHandle,
  type PaperTextureBundle,
} from "../vendor/papercraft/paperkit-3d.js";

function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
  grad.addColorStop(0.0, "rgba(18, 12, 8, 0.58)");
  grad.addColorStop(0.45, "rgba(24, 16, 11, 0.34)");
  grad.addColorStop(0.78, "rgba(28, 18, 12, 0.09)");
  grad.addColorStop(1.0, "rgba(28, 18, 12, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sharedShadowGeo = new THREE.PlaneGeometry(0.92, 0.72);
sharedShadowGeo.rotateX(-Math.PI / 2);

const sharedShadowTex = createSoftContactShadowTexture();
const sharedShadowMat = new THREE.MeshBasicMaterial({
  map: sharedShadowTex,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

const scratchBox = new THREE.Box3();
const scratchSize = new THREE.Vector3();
const scratchCenter = new THREE.Vector3();

function loadHtmlImage(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const finish = () => {
      const w = img.naturalWidth || img.width || 1;
      const h = img.naturalHeight || img.height || 1;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      // Trim 2 px outer safety margin so stray opaque export edge pixels never draw a hairline box.
      const m = Math.min(3, Math.floor(Math.min(w, h) * 0.01));
      if (m > 0) {
        ctx.clearRect(0, 0, w, m);
        ctx.clearRect(0, h - m, w, m);
        ctx.clearRect(0, 0, m, h);
        ctx.clearRect(w - m, 0, m, h);
      }
      resolve(c);
    };
    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = () => reject(new Error(`Failed to load cutout image: ${url}`));
    img.src = url;
  });
}

interface ProceduralBoneEntry {
  readonly bone: THREE.Bone;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly role: "spine" | "head" | "armL" | "armR";
}

interface RotoscopeCards {
  readonly base: THREE.Object3D;
  readonly walk: readonly THREE.Object3D[];
  readonly sing: readonly THREE.Object3D[];
  activeCard: THREE.Object3D;
}

interface ProceduralPoseRig {
  readonly wrapper: THREE.Group;
  readonly bones: readonly ProceduralBoneEntry[];
}

function classifyBoneRole(bone: THREE.Bone, sceneRoot: THREE.Object3D): ProceduralBoneEntry["role"] | null {
  const n = bone.name.toLowerCase();
  if (n.includes("head") || n === "neck" || n === "bone_15") return "head";
  if (n.includes("spine") || n.includes("chest") || n === "bone_13" || n === "bone_14") return "spine";
  if (
    n.includes("upper_arm_l") ||
    n.includes("shoulder_l") ||
    n.includes("arm_l") ||
    n === "bone_31" ||
    n === "bone_32"
  ) {
    return "armL";
  }
  if (
    n.includes("upper_arm_r") ||
    n.includes("shoulder_r") ||
    n.includes("arm_r") ||
    n === "bone_51" ||
    n === "bone_52"
  ) {
    return "armR";
  }
  // Heuristic fallback for anonymous numbered chains via world position relative to root.
  if (n.startsWith("bone_") && bone.parent && bone.parent.name.toLowerCase() === "bone_14") {
    const pos = new THREE.Vector3();
    bone.getWorldPosition(pos);
    const rootPos = new THREE.Vector3();
    sceneRoot.getWorldPosition(rootPos);
    const dx = pos.x - rootPos.x;
    if (Math.abs(dx) < 0.08) return "head";
    return dx > 0 ? "armL" : "armR";
  }
  return null;
}

function buildProceduralPoseRig(wrapper: THREE.Group, sceneRoot: THREE.Object3D): ProceduralPoseRig {
  sceneRoot.updateMatrixWorld(true);
  const bones: ProceduralBoneEntry[] = [];
  const seenRoles = new Set<string>();
  sceneRoot.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (!bone.isBone) return;
    const role = classifyBoneRole(bone, sceneRoot);
    if (!role) return;
    const key = role === "spine" ? `spine_${bones.filter((b) => b.role === "spine").length}` : role;
    if (seenRoles.has(key)) return;
    if (role === "spine" && bones.filter((b) => b.role === "spine").length >= 2) return;
    seenRoles.add(key);

    // Relax rigid T-pose shoulders gently downward at bind rest.
    let baseX = bone.rotation.x;
    const baseY = bone.rotation.y;
    let baseZ = bone.rotation.z;
    if (role === "armL") {
      baseZ -= 0.42;
      baseX += 0.12;
      bone.rotation.set(baseX, baseY, baseZ);
    } else if (role === "armR") {
      baseZ += 0.42;
      baseX += 0.12;
      bone.rotation.set(baseX, baseY, baseZ);
    }

    bones.push({ bone, baseX, baseY, baseZ, role });
  });
  return { wrapper, bones };
}

function conditionTripoPbrMaterial(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std || (!std.isMeshStandardMaterial && !("metalness" in std))) return;
  const n = (std.name || "").toLowerCase();
  const isScreenOrGlow =
    n.includes("screen") ||
    n.includes("crt") ||
    n.includes("visor") ||
    n.includes("glow") ||
    n.includes("emissive") ||
    std.emissiveIntensity > 0.45;
  if (isScreenOrGlow) return;

  // Tripo exports often omit metallicFactor (glTF default = 1.0), crushing albedo under soft HDRI.
  if (std.metalness >= 0.72) {
    std.metalness = Math.min(std.metalness, 0.34);
    std.roughness = Math.max(std.roughness, 0.46);
    std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.5);
    std.needsUpdate = true;
  } else {
    std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.25);
  }
}

function stripHorizontalRootMotion(clips: readonly THREE.AnimationClip[]): void {
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const lower = track.name.toLowerCase();
      if (
        lower !== "root.position" &&
        lower !== "hips.position" &&
        lower !== "pelvis.position" &&
        lower !== "bone_0.position"
      ) {
        continue;
      }
      const v = track.values;
      const x0 = v[0] ?? 0;
      const z0 = v[2] ?? 0;
      for (let i = 0; i < v.length; i += 3) {
        v[i] = x0;
        v[i + 2] = z0;
      }
    }
  }
}

export class PerformerEntity {
  readonly id: string;
  readonly spec: WorldCastSpec;
  readonly root = new THREE.Group();

  private readonly visualAnchor = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;

  private mode: PerformerRenderMode;
  private targetHeightMeters: number;
  private mountedNode: THREE.Object3D | null = null;
  private paperBundle: PaperTextureBundle | null = null;
  private hingeHandle: HingeHandle | null = null;
  private rotoscopeCards: RotoscopeCards | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeActionKey = "";
  private previewMotion = "";
  private proceduralRig: ProceduralPoseRig | null = null;
  private studioModel: StudioModel | null = null;
  private mouth: THREE.Object3D | null = null;
  private singClipHoldTimer = 0;
  private glbPopProgress = 1;
  private glbPopVelocity = 0;
  private glbPopWait = 0;
  private glbPopActive = false;
  private mountedScaleRatio = 1;
  private loadToken = 0;
  private folded = false;
  private foldLayer = 0;
  private selected = false;
  private vocalEnergy = 0;
  private walkPhase = 0;
  private facingFlip = 1;
  private currentFlipX = 1;
  private readonly phaseOffset: number;
  private readonly leanOffset: number;

  constructor(
    spec: WorldCastSpec,
    targetHeightMeters: number,
    rng: () => number,
  ) {
    this.id = spec.id;
    this.spec = spec;
    this.mode = spec.defaultMode;
    this.targetHeightMeters = targetHeightMeters;
    this.phaseOffset = rng() * Math.PI * 2;
    this.leanOffset = (rng() - 0.5) * 0.05;

    this.root.name = `Performer_${spec.id}`;
    this.root.rotation.order = "YXZ";
    this.visualAnchor.rotation.order = "YXZ";
    this.root.userData.performerId = spec.id;
    this.root.position.set(spec.position[0], spec.position[1], spec.position[2]);
    this.root.rotation.y = spec.yaw;
    this.root.visible = spec.onStageDefault;

    this.shadowMat = sharedShadowMat.clone();
    this.shadowMesh = new THREE.Mesh(sharedShadowGeo, this.shadowMat);
    this.shadowMesh.position.y = 0.005;
    this.shadowMesh.renderOrder = 1;
    this.root.add(this.shadowMesh);

    this.root.add(this.visualAnchor);
  }

  getMode(): PerformerRenderMode {
    return this.mode;
  }

  getMotions() {
    if (this.studioModel) return this.studioModel.motions;
    return Array.from(this.actions, ([id, action]) => ({ id, label: action.getClip().name }));
  }

  getWalkSpeed(): number {
    const speed = this.studioModel?.walkSpeed;
    return speed ? speed * this.mountedScaleRatio : 3.4;
  }

  setPreviewMotion(id: string): void {
    this.previewMotion = this.getMotions().some(m => m.id === id) ? id : "";
  }

  getPreviewMotion(): string {
    return this.previewMotion;
  }

  setModePreference(mode: PerformerRenderMode): void {
    this.mode = mode === "glb" && !this.spec.glbUrl && !this.spec.model ? "papercraft" : mode;
    if (this.mode === "glb") {
      this.folded = false;
      this.foldLayer = 0;
    }
  }

  isFolded(): boolean {
    return this.folded;
  }

  isMounted(): boolean {
    return this.mountedNode !== null;
  }

  getFoldProgress(): number {
    return this.hingeHandle ? this.hingeHandle.spring.p : this.folded ? 0 : 1;
  }

  unmountVisual(): void {
    this.loadToken++;
    this.folded = false;
    this.foldLayer = 0;
    this.clearMountedVisual();
  }

  setSelected(selected: boolean): void {
    this.selected = selected;
  }

  setTargetHeight(meters: number): void {
    if (Math.abs(meters - this.targetHeightMeters) < 1e-4) return;
    const ratio = meters / Math.max(0.05, this.targetHeightMeters);
    this.targetHeightMeters = meters;
    if (this.mountedNode) {
      this.mountedScaleRatio *= ratio;
      this.visualAnchor.scale.multiplyScalar(ratio);
    }
    const footprint = Math.max(0.45, Math.min(2.2, meters / 0.72));
    this.shadowMesh.scale.setScalar(footprint);
  }

  setFolded(folded: boolean, delaySec = 0, foldLayer = 0): void {
    if (this.mode === "glb") {
      this.folded = false;
      this.foldLayer = 0;
      return;
    }
    this.folded = folded;
    this.foldLayer = foldLayer;
    if (this.hingeHandle) {
      this.hingeHandle.set(folded ? 0 : 1, delaySec);
    }
  }

  async mount(
    mode: PerformerRenderMode,
    loader: GLTFLoader,
    paper: PaperTextureBundle,
    opts?: { startFolded?: boolean; popUpDelaySec?: number; foldLayer?: number },
  ): Promise<void> {
    const resolvedMode: PerformerRenderMode =
      mode === "glb" && !this.spec.glbUrl && !this.spec.model ? "papercraft" : mode;
    this.mode = resolvedMode;
    const token = ++this.loadToken;
    const startFolded = opts?.startFolded ?? false;
    const willPopUp = startFolded && opts?.popUpDelaySec !== undefined;
    if (resolvedMode === "glb" || willPopUp) {
      this.folded = false;
    }
    if (resolvedMode === "glb") {
      this.foldLayer = 0;
    } else if (opts?.foldLayer !== undefined) {
      this.foldLayer = opts.foldLayer;
    }

    this.clearMountedVisual();
    this.mountedScaleRatio = 1;
    this.visualAnchor.scale.setScalar(1);

    this.paperBundle = paper;
    const footprint = Math.max(0.45, Math.min(2.2, this.targetHeightMeters / 0.72));
    this.shadowMesh.scale.setScalar(footprint);

    if (resolvedMode === "papercraft") {
      try {
        const walkUrls = this.spec.rotoscope?.walk ?? [];
        const singUrls = this.spec.rotoscope?.sing ?? [];
        const [img, backImg, walkImgs, singImgs] = await Promise.all([
          loadHtmlImage(this.spec.cutoutUrl),
          this.spec.cutoutBackUrl
            ? loadHtmlImage(this.spec.cutoutBackUrl).catch(() => null)
            : Promise.resolve(null),
          Promise.all(walkUrls.map((url) => loadHtmlImage(url).catch(() => null))),
          Promise.all(singUrls.map((url) => loadHtmlImage(url).catch(() => null))),
        ]);
        if (token !== this.loadToken) return;

        const cardOpts = {
          height: this.targetHeightMeters,
          paper,
          thickness: Math.max(0.012, this.targetHeightMeters * 0.022),
          back: backImg ?? ("kraft" as const),
          rim: 0,
          tooth: 0.28,
          contact: 0.22,
          maxPx: 1024,
        };
        const baseCard = imageCard(img, cardOpts);
        baseCard.rotation.order = "YXZ";

        const walkCards: THREE.Object3D[] = [];
        for (const frameImg of walkImgs) {
          if (!frameImg) continue;
          const frameCard = imageCard(frameImg, cardOpts);
          frameCard.rotation.order = "YXZ";
          frameCard.visible = false;
          walkCards.push(frameCard);
        }
        const singCards: THREE.Object3D[] = [];
        for (const frameImg of singImgs) {
          if (!frameImg) continue;
          const frameCard = imageCard(frameImg, cardOpts);
          frameCard.rotation.order = "YXZ";
          frameCard.visible = false;
          singCards.push(frameCard);
        }

        let hingeChild: THREE.Object3D = baseCard;
        if (walkCards.length > 0 || singCards.length > 0) {
          const cardContainer = new THREE.Group();
          cardContainer.rotation.order = "YXZ";
          cardContainer.add(baseCard, ...walkCards, ...singCards);
          this.rotoscopeCards = {
            base: baseCard,
            walk: walkCards,
            sing: singCards,
            activeCard: baseCard,
          };
          hingeChild = cardContainer;
        }
        hingeChild.traverse((obj) => {
          obj.userData.performerId = this.id;
        });

        const flapSize = Math.max(0.18, Math.min(0.44, this.targetHeightMeters * 0.24));
        const h = hinge(hingeChild, {
          open: startFolded || this.folded ? 0 : 1,
          flat: -Math.PI * 0.495,
          size: flapSize,
          rest: this.leanOffset,
        });
        h.group.rotation.order = "YXZ";
        const pivot = (h as unknown as { pivot?: THREE.Object3D }).pivot ?? h.group.children[0];
        if (pivot) {
          pivot.rotation.order = "YXZ";
          pivot.rotation.x = Math.max(-Math.PI * 0.499, pivot.rotation.x);
        }
        this.hingeHandle = h;
        this.mountedNode = h.group;
        this.visualAnchor.add(h.group);
        if (startFolded && !this.folded) {
          h.set(1, opts?.popUpDelaySec ?? 0);
        }
      } catch (err) {
        console.warn(`[PerformerEntity] Cutout load failed for ${this.id}:`, err);
      }
      return;
    }

    const factory = this.spec.model && studioModels[this.spec.model];
    if (!factory && !this.spec.glbUrl) return;
    try {
      let scene: THREE.Object3D;
      let animations: readonly THREE.AnimationClip[] = [];
      if (factory) {
        const model = await factory();
        if (token !== this.loadToken) {
          disposeObject3D(model.root);
          return;
        }
        this.studioModel = model;
        scene = model.root;
      } else {
        const gltf = await loader.loadAsync(this.spec.glbUrl!);
        if (token !== this.loadToken) {
          disposeObject3D(gltf.scene);
          return;
        }
        scene = gltf.scene;
        animations = gltf.animations;
      }

      const wrapper = new THREE.Group();
      wrapper.rotation.order = "YXZ";
      wrapper.add(scene);

      // Keep authored transforms and clip targets intact. Normalize the parent only.
      wrapper.updateMatrixWorld(true);
      scratchBox.setFromObject(scene, true);
      scratchBox.getSize(scratchSize);
      scratchBox.getCenter(scratchCenter);

      const rawHeight = Math.max(0.01, scratchSize.y);
      const scale = this.targetHeightMeters / rawHeight;
      wrapper.scale.setScalar(scale);
      wrapper.position.set(
        -scratchCenter.x * scale,
        -scratchBox.min.y * scale,
        -scratchCenter.z * scale,
      );

      scene.traverse((obj) => {
        obj.userData.performerId = this.id;
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          if (!factory && !this.spec.authoredRig) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const mat of mats) {
              if (mat) conditionTripoPbrMaterial(mat);
            }
          }
        }
      });

      this.mountedNode = wrapper;
      this.visualAnchor.add(wrapper);

      if (willPopUp) {
        this.glbPopProgress = 0.04;
        this.glbPopVelocity = 0;
        this.glbPopWait = opts?.popUpDelaySec ?? 0;
        this.glbPopActive = true;
        this.visualAnchor.scale.set(1, 0.04, 1);
      } else {
        this.glbPopProgress = 1;
        this.glbPopActive = false;
      }

      if (this.studioModel) {
        this.studioModel.animate(0, "idle");
      } else if (animations.length > 0) {
        stripHorizontalRootMotion(animations);
        this.mixer = new THREE.AnimationMixer(scene);
        this.actions.clear();
        // A gesture can animate just one shoulder or the ears. Fill unkeyed
        // joints from the authored standing pose so the other arm stays down.
        const rest = animations.find(clip => clip.name === "Stand");
        for (const clip of animations) {
          if (rest && this.spec.authoredRig && clip !== rest) {
            const keys = new Set(clip.tracks.map(track => track.name));
            for (const track of rest.tracks) {
              if (!keys.has(track.name)) clip.tracks.push(track.clone());
            }
          }
          const key = clip.name.toLowerCase();
          this.actions.set(key, this.mixer.clipAction(clip));
        }
        this.mouth = this.spec.mouthNode ? scene.getObjectByName(this.spec.mouthNode) ?? null : null;
        this.playBestClip(["idle", "listen", "watching", "stand", "rest"], true);
      } else {
        this.proceduralRig = buildProceduralPoseRig(wrapper, scene);
      }
    } catch (err) {
      console.warn(`[PerformerEntity] GLB load failed for ${this.id}; falling back to papercraft:`, err);
      if (token === this.loadToken) {
        await this.mount("papercraft", loader, paper, opts);
      }
    }
  }

  private playBestClip(keywords: readonly string[], immediate = false): void {
    if (!this.mixer || this.actions.size === 0) return;
    let chosenKey = "";
    for (const kw of keywords) {
      for (const k of this.actions.keys()) {
        if (k.includes(kw)) {
          chosenKey = k;
          break;
        }
      }
      if (chosenKey) break;
    }
    if (!chosenKey) {
      chosenKey = this.actions.keys().next().value ?? "";
    }
    if (!chosenKey || chosenKey === this.activeActionKey) return;
    const prev = this.activeActionKey ? this.actions.get(this.activeActionKey) : undefined;
    const next = this.actions.get(chosenKey);
    if (!next) return;

    for (const [k, act] of this.actions) {
      if (k !== chosenKey && act !== prev) {
        act.stop();
      }
    }

    next.enabled = true;
    next.stopFading();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();

    if (prev && prev !== next && !immediate) {
      prev.stopFading();
      prev.enabled = true;
      prev.crossFadeTo(next, 0.22, false);
    }
    this.activeActionKey = chosenKey;
  }

  setFacingFlip(sign: 1 | -1): void {
    this.facingFlip = sign;
  }

  update(
    dt: number,
    elapsed: number,
    vocalLevel: number,
    isWalking: boolean,
    beat = 0,
    isPerforming = false,
    articulation?: VocalArticSample,
    actingCue?: string,
  ): void {
    if (!this.root.visible) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);

    // Smooth vocal envelope for responsive singing bounce without jitter.
    const smooth = 1 - Math.exp(-safeDt * 14);
    this.vocalEnergy += (vocalLevel - this.vocalEnergy) * smooth;

    if (this.mode === "papercraft") {
      this.currentFlipX += (this.facingFlip - this.currentFlipX) * (1 - Math.exp(-safeDt * 14));
      const sx = Math.abs(this.currentFlipX) < 0.08 ? (this.facingFlip >= 0 ? 0.08 : -0.08) : this.currentFlipX;
      this.visualAnchor.scale.x = Math.abs(this.visualAnchor.scale.y) * sx;
    } else if (this.visualAnchor.scale.x < 0) {
      this.visualAnchor.scale.x = Math.abs(this.visualAnchor.scale.x);
    }

    // GLB spring pop-up settle so entering Sing unfolds/rises smoothly.
    if (this.mode === "glb" && this.glbPopActive) {
      if (this.glbPopWait > 0) {
        this.glbPopWait -= safeDt;
      } else {
        const accel = (1 - this.glbPopProgress) * 180 - this.glbPopVelocity * 20;
        this.glbPopVelocity += accel * safeDt;
        this.glbPopProgress = Math.max(0.04, this.glbPopProgress + this.glbPopVelocity * safeDt);
        if (Math.abs(1 - this.glbPopProgress) < 0.004 && Math.abs(this.glbPopVelocity) < 0.02) {
          this.glbPopProgress = 1;
          this.glbPopVelocity = 0;
          this.glbPopActive = false;
        }
      }
      this.visualAnchor.scale.set(
        this.mountedScaleRatio,
        this.mountedScaleRatio * Math.max(0.04, this.glbPopProgress),
        this.mountedScaleRatio,
      );
    } else if (this.mode === "glb" && Math.abs(this.visualAnchor.scale.y - this.mountedScaleRatio) > 1e-4) {
      this.visualAnchor.scale.setScalar(this.mountedScaleRatio);
    }

    const singing = this.vocalEnergy > 0.05;
    if (singing) {
      this.singClipHoldTimer = 0.38;
    } else if (this.singClipHoldTimer > 0) {
      this.singClipHoldTimer = Math.max(0, this.singClipHoldTimer - safeDt);
    }

    if (isWalking) {
      this.walkPhase += safeDt * 10;
    }

    const beatSway = isPerforming
      ? Math.sin(beat * Math.PI * 2 + this.phaseOffset * 0.5) * 0.028
      : 0;

    if (this.hingeHandle) {
      const idleSway = Math.sin(elapsed * 1.4 + this.phaseOffset) * 0.016;
      const singSway = singing ? Math.sin(elapsed * 9.5 + this.phaseOffset) * 0.042 * this.vocalEnergy : 0;
      const walkTilt = isWalking ? Math.sin(this.walkPhase) * 0.065 : 0;
      this.hingeHandle.sway = idleSway + singSway + walkTilt + beatSway;
      this.hingeHandle.update(safeDt);
      const pivot =
        (this.hingeHandle as unknown as { pivot?: THREE.Object3D }).pivot ??
        this.hingeHandle.group.children[0];
      if (pivot) {
        pivot.rotation.x = Math.max(-Math.PI * 0.499, pivot.rotation.x);
      }
    }

    if (this.mode === "papercraft" && this.rotoscopeCards) {
      let nextCard = this.rotoscopeCards.base;
      if (!this.folded && isWalking && this.rotoscopeCards.walk.length > 0) {
        const idx = Math.floor((this.walkPhase * 0.7) % this.rotoscopeCards.walk.length);
        nextCard = this.rotoscopeCards.walk[idx] ?? this.rotoscopeCards.base;
      } else if (
        !this.folded &&
        (singing || this.singClipHoldTimer > 0) &&
        this.rotoscopeCards.sing.length > 0
      ) {
        const idx = Math.floor((elapsed * 3.5 + this.phaseOffset) % this.rotoscopeCards.sing.length);
        nextCard = this.rotoscopeCards.sing[idx] ?? this.rotoscopeCards.base;
      }
      if (nextCard !== this.rotoscopeCards.activeCard) {
        this.rotoscopeCards.activeCard.visible = false;
        nextCard.visible = true;
        this.rotoscopeCards.activeCard = nextCard;
      }
    }

    const preview = !isPerforming && !isWalking ? this.previewMotion : "";
    this.studioModel?.animate(safeDt, isWalking ? "walk" : singing || this.singClipHoldTimer > 0 ? "perform" : "idle", preview, actingCue);
    this.studioModel?.articulate?.(isPerforming ? articulation : undefined, vocalLevel);

    if (this.mixer) {
      if (isWalking) {
        this.playBestClip(["walk in place", "walk", "run", "move", "watching"]);
      } else if (preview) {
        this.playBestClip([preview]);
      } else if (actingCue) {
        this.playBestClip([actingCue, "listen", "idle", "stand"]);
      } else if (singing || this.singClipHoldTimer > 0) {
        this.playBestClip(["sing", "talk", "perform", "play", "proud", "paw wave", "idle"]);
      } else {
        this.playBestClip(["idle", "listen", "watching", "stand", "rest"]);
      }
      this.mixer.update(safeDt);
      if (this.mouth && articulation && isPerforming) {
        const openness = vocalLevel > 0 ? THREE.MathUtils.clamp(articulation.open, 0, 1) : 0;
        this.mouth.scale.y = 0.27 + 1.04 * openness;
        this.mouth.scale.x = 1 - 0.27 * articulation.round;
      }
    } else if (this.proceduralRig) {
      // Clip-less GLBs use breathing, singing nod and beat sway.
      const breath = Math.sin(elapsed * 1.9 + this.phaseOffset);
      const singOsc = Math.sin(elapsed * 8.4 + this.phaseOffset);
      const beatNod = isPerforming ? Math.sin(beat * Math.PI * 2 + this.phaseOffset) : 0;
      for (const entry of this.proceduralRig.bones) {
        if (entry.role === "spine") {
          entry.bone.rotation.x =
            entry.baseX +
            breath * 0.03 +
            (singing ? singOsc * 0.045 * this.vocalEnergy : 0) +
            beatNod * 0.032;
          entry.bone.rotation.z =
            entry.baseZ +
            (isWalking ? Math.sin(this.walkPhase) * 0.055 : beatSway * 0.7);
        } else if (entry.role === "head") {
          entry.bone.rotation.x =
            entry.baseX +
            (singing ? -0.06 * this.vocalEnergy + singOsc * 0.08 * this.vocalEnergy : breath * 0.025) +
            beatNod * 0.045;
          entry.bone.rotation.y =
            entry.baseY + Math.sin(elapsed * 1.1 + this.phaseOffset) * (singing ? 0.09 : 0.045);
        } else if (entry.role === "armL") {
          entry.bone.rotation.x =
            entry.baseX +
            (isWalking
              ? Math.sin(this.walkPhase) * 0.34
              : singing
                ? 0.18 * this.vocalEnergy + singOsc * 0.14 * this.vocalEnergy
                : breath * 0.035);
          entry.bone.rotation.z =
            entry.baseZ + (singing ? 0.1 * this.vocalEnergy : 0);
        } else if (entry.role === "armR") {
          entry.bone.rotation.x =
            entry.baseX +
            (isWalking
              ? -Math.sin(this.walkPhase) * 0.34
              : singing
                ? 0.18 * this.vocalEnergy - singOsc * 0.14 * this.vocalEnergy
                : breath * 0.035);
          entry.bone.rotation.z =
            entry.baseZ - (singing ? 0.1 * this.vocalEnergy : 0);
        }
      }
      this.proceduralRig.wrapper.rotation.z =
        (isWalking ? Math.sin(this.walkPhase) * 0.045 : beatSway * 0.6) +
        (singing ? Math.sin(elapsed * 5.2 + this.phaseOffset) * 0.025 * this.vocalEnergy : 0);
      this.proceduralRig.wrapper.rotation.x = singing
        ? Math.sin(elapsed * 7.8 + this.phaseOffset) * 0.025 * this.vocalEnergy
        : 0;
    }

    // Subtle ground-anchored singing hop / walking stride bob; lift folded cards cleanly above floor.
    const hop = isWalking
      ? Math.abs(Math.sin(this.walkPhase)) * 0.045
      : singing
        ? this.vocalEnergy * (0.025 + Math.abs(Math.sin(elapsed * 7 + this.phaseOffset)) * 0.03)
        : isPerforming
          ? Math.abs(Math.sin(beat * Math.PI + this.phaseOffset)) * 0.014
          : 0;
    const foldProgress = this.hingeHandle ? this.hingeHandle.spring.p : this.folded ? 0 : 1;
    const foldLift = this.hingeHandle ? (1 - foldProgress) * (0.035 + this.foldLayer * 0.014) : 0;
    const grounded = this.mode === "glb" && (this.spec.authoredRig || this.studioModel);
    this.visualAnchor.position.y = foldLift + (this.folded || grounded ? 0 : hop);

    // Keep grounded contact shadow natural while standing and ultra-soft when folded flat [F].
    const shadowTarget = this.folded ? 0.28 : this.selected ? 0.92 : 0.78;
    this.shadowMat.opacity += (shadowTarget - this.shadowMat.opacity) * smooth;
  }

  getHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    out.set(
      this.root.position.x,
      this.root.position.y + this.targetHeightMeters + 0.04,
      this.root.position.z,
    );
    return out;
  }

  private clearMountedVisual(): void {
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.actions.clear();
    this.activeActionKey = "";
    this.previewMotion = "";
    this.proceduralRig = null;
    this.studioModel = null;
    this.mouth = null;
    this.singClipHoldTimer = 0;
    this.glbPopActive = false;
    this.glbPopProgress = 1;
    this.glbPopVelocity = 0;
    this.hingeHandle = null;
    this.rotoscopeCards = null;
    if (this.mountedNode) {
      // Protect shared paper sheet textures from per-performer disposal.
      if (this.paperBundle) {
        const sharedMap = this.paperBundle.map;
        const sharedNormal = this.paperBundle.normalMap;
        this.mountedNode.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map === sharedMap) std.map = null;
            if (std.normalMap === sharedNormal) std.normalMap = null;
          }
        });
      }
      this.visualAnchor.remove(this.mountedNode);
      disposeObject3D(this.mountedNode);
      this.mountedNode = null;
    }
  }

  dispose(): void {
    this.loadToken++;
    this.clearMountedVisual();
    this.shadowMat.dispose();
  }
}
