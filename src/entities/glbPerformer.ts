/**
 * Studio 404 GLB Performer Controller.
 * Supports canonical `2.5x` (`100 DU = 0.635 m`) and `1x` (`0.254 m`) scaling,
 * all 27-29 real GLB skeletal clips (`idle`, `walk`, `sing`, `drums`, `guitar`, `piano`),
 * Click's detached shin sliver cleanup, and `v8Navmesh` multi-floor clamping.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { duToCanonMeters, type CastScaleMode } from "../core/scale.ts";
import type { Studio404RoomId } from "../core/roomRegistry.ts";
import { resolveNavmeshPosition } from "../stage/rooms/v8Navmesh.ts";
import type { Studio404CastSpec } from "./studio404CastRegistry.ts";

const sharedLoader = new GLTFLoader();

export interface PerformerFrameInput {
  readonly dt: number;
  readonly timeSec: number;
  readonly voiceEnergy: number;
  readonly playing: boolean;
  readonly moveX: number;
  readonly moveZ: number;
  readonly roomId: Studio404RoomId;
}

function stripClickDetachedSliver(model: THREE.Object3D): void {
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute("position");
    const idx = mesh.geometry.getIndex();
    if (!pos) return;

    const inIsland = (i: number): boolean => {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      return x >= -0.22 && x <= -0.155 && y >= 0.035 && y <= 0.13 && z >= -0.065 && z <= -0.02;
    };

    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array;
      for (let t = 0; t + 2 < arr.length; t += 3) {
        if (inIsland(arr[t]!) && inIsland(arr[t + 1]!) && inIsland(arr[t + 2]!)) {
          arr[t + 1] = arr[t]!;
          arr[t + 2] = arr[t]!;
        }
      }
      idx.needsUpdate = true;
    }
  });
}

export class GlbPerformer {
  readonly root = new THREE.Group();
  readonly id: string;
  readonly spec: Studio404CastSpec;
  private readonly modelHolder = new THREE.Group();
  private readonly targetRing: THREE.Mesh;
  private readonly selectionRing: THREE.Mesh;
  private loadedModel: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private currentClipKey = "";
  private loaded = false;
  private disposed = false;

  private rawH = 1;
  private rawMinY = 0;
  private rawCx = 0;
  private rawCz = 0;
  private worldHeight = 0.635;
  private scaleMode: CastScaleMode = "2.5x";

  private pos = new THREE.Vector3();
  private yaw = 0;
  private walkTarget: THREE.Vector3 | null = null;
  private stridePhase = 0;

  constructor(spec: Studio404CastSpec, initialScale: CastScaleMode = "2.5x") {
    this.spec = spec;
    this.id = spec.id;
    this.scaleMode = initialScale;
    this.worldHeight = duToCanonMeters(spec.heightDu, initialScale);
    this.root.name = `Performer_${spec.id}`;
    this.root.userData.castId = spec.id;
    this.root.add(this.modelHolder);

    const ringGeo = new THREE.RingGeometry(0.16, 0.2, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#f2b857",
      transparent: true,
      opacity: 0.8,
      side: THREE.FrontSide,
    });
    this.targetRing = new THREE.Mesh(ringGeo, ringMat);
    this.targetRing.rotation.x = -Math.PI * 0.5;
    this.targetRing.visible = false;

    const selGeo = new THREE.RingGeometry(0.19, 0.23, 32);
    const selMat = new THREE.MeshBasicMaterial({
      color: "#60c9e8",
      transparent: true,
      opacity: 0.6,
      side: THREE.FrontSide,
    });
    this.selectionRing = new THREE.Mesh(selGeo, selMat);
    this.selectionRing.rotation.x = -Math.PI * 0.5;
    this.selectionRing.position.y = 0.005;
    this.selectionRing.visible = false;
    this.root.add(this.selectionRing);

    const p = initialScale === "1x" ? spec.pos1x : spec.pos25x;
    this.pos.set(p[0], p[1], p[2]);
    this.yaw = spec.defaultYaw;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    this.loadGlb(spec);
  }

  private applyScale(): void {
    if (!this.loadedModel) return;
    this.worldHeight = duToCanonMeters(this.spec.heightDu, this.scaleMode);
    const s = this.worldHeight / Math.max(0.01, this.rawH);
    this.loadedModel.scale.setScalar(s);
    this.loadedModel.position.set(-this.rawCx * s, -this.rawMinY * s, -this.rawCz * s);
  }

  private loadGlb(spec: Studio404CastSpec): void {
    sharedLoader.load(
      spec.url,
      (gltf) => {
        if (this.disposed) return;
        const model = gltf.scene;
        if (spec.id === "click") {
          stripClickDetachedSliver(model);
        }
        model.traverse((obj) => {
          obj.userData.castId = spec.id;
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        this.rawH = Math.max(0.01, box.max.y - box.min.y);
        this.rawMinY = box.min.y;
        this.rawCx = (box.min.x + box.max.x) * 0.5;
        this.rawCz = (box.min.z + box.max.z) * 0.5;

        this.loadedModel = model;
        this.applyScale();
        this.modelHolder.add(model);

        if (gltf.animations.length > 0) {
          this.mixer = new THREE.AnimationMixer(model);
          for (const clip of gltf.animations) {
            const key = clip.name.trim().toLowerCase();
            const act = this.mixer.clipAction(clip);
            act.setLoop(THREE.LoopRepeat, Infinity);
            this.actions.set(key, act);
          }
          this.playClip("idle");
        }
        this.loaded = true;
      },
      undefined,
      (err) => {
        console.error(`[GlbPerformer] Failed to load ${spec.url}`, err);
      },
    );
  }

  private playClip(preferred: string): void {
    if (this.actions.size === 0) return;
    const key = this.actions.has(preferred)
      ? preferred
      : this.actions.has("idle")
        ? "idle"
        : (this.actions.keys().next().value ?? "");
    if (!key || key === this.currentClipKey) return;
    const next = this.actions.get(key);
    if (!next) return;
    this.currentClipKey = key;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (this.currentAction && this.currentAction !== next) {
      this.currentAction.crossFadeTo(next, 0.22, false);
    }
    this.currentAction = next;
  }

  setScaleMode(mode: CastScaleMode): void {
    if (this.scaleMode === mode) return;
    this.scaleMode = mode;
    this.applyScale();
    const p = mode === "1x" ? this.spec.pos1x : this.spec.pos25x;
    this.placeAt(p[0], p[2], this.spec.defaultYaw, p[1]);
  }

  attachTargetRingTo(scene: THREE.Scene): void {
    scene.add(this.targetRing);
  }

  setSelected(selected: boolean): void {
    this.selectionRing.visible = selected;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
    if (!visible) this.targetRing.visible = false;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getPosition(): THREE.Vector3 {
    return this.pos;
  }

  getYaw(): number {
    return this.yaw;
  }

  getWorldHeight(): number {
    return this.worldHeight;
  }

  getHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + this.worldHeight * 1.06, this.pos.z);
  }

  setWalkTarget(x: number, z: number, yHint?: number): void {
    const ty = yHint ?? this.pos.y;
    this.walkTarget = new THREE.Vector3(x, ty, z);
    this.targetRing.position.set(x, ty + 0.008, z);
    this.targetRing.visible = true;
  }

  placeAt(x: number, z: number, yaw?: number, yExact?: number, roomId: Studio404RoomId = "theater"): void {
    this.walkTarget = null;
    this.targetRing.visible = false;
    if (yExact !== undefined) {
      this.pos.set(x, yExact, z);
    } else {
      const clamped = resolveNavmeshPosition(x, z, this.pos.y, roomId);
      this.pos.set(clamped.x, clamped.y, clamped.z);
    }
    if (yaw !== undefined) this.yaw = yaw;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }

  update(inp: PerformerFrameInput): void {
    if (!this.root.visible) return;
    const { dt, timeSec, voiceEnergy, playing, moveX, moveZ, roomId } = inp;
    const walkSpeed = this.scaleMode === "1x" ? 0.9 : 1.7;
    let moving = false;

    if (Math.abs(moveX) > 0.01 || Math.abs(moveZ) > 0.01) {
      this.walkTarget = null;
      this.targetRing.visible = false;
      const len = Math.hypot(moveX, moveZ) || 1;
      const dx = (moveX / len) * walkSpeed * dt;
      const dz = (moveZ / len) * walkSpeed * dt;
      const next = resolveNavmeshPosition(this.pos.x + dx, this.pos.z + dz, this.pos.y, roomId);
      this.pos.set(next.x, next.y, next.z);
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);
      moving = true;
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.pos.x;
      const dz = this.walkTarget.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.06) {
        this.pos.set(this.walkTarget.x, this.walkTarget.y, this.walkTarget.z);
        this.walkTarget = null;
        this.targetRing.visible = false;
      } else {
        const step = Math.min(dist, walkSpeed * dt);
        const nx = this.pos.x + (dx / dist) * step;
        const nz = this.pos.z + (dz / dist) * step;
        const next = resolveNavmeshPosition(nx, nz, this.pos.y, roomId);
        this.pos.set(next.x, next.y, next.z);
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 10);
        moving = true;
      }
    }

    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    if (this.mixer) {
      const targetClip = moving
        ? "walk"
        : playing || voiceEnergy > 0.08
          ? this.spec.playClip
          : "idle";
      this.playClip(targetClip);
      this.mixer.update(dt);
    } else {
      // Fallback subtle motion ONLY for unrigged GLBs (e.g., leadsinger-3d.glb)
      const p = this.spec.phase;
      if (moving) {
        this.stridePhase += dt * 11;
        this.modelHolder.position.y = Math.abs(Math.sin(this.stridePhase)) * 0.022;
        this.modelHolder.rotation.z = Math.sin(this.stridePhase) * 0.04;
      } else if (playing || voiceEnergy > 0.08) {
        this.modelHolder.position.y = Math.max(0, Math.sin(timeSec * 6.5 + p)) * (0.01 + voiceEnergy * 0.02);
        this.modelHolder.rotation.z = Math.sin(timeSec * 3.2 + p) * 0.03;
      } else {
        this.modelHolder.position.y = Math.max(0, Math.sin(timeSec * 2.1 + p) * 0.004);
        this.modelHolder.rotation.z = Math.sin(timeSec * 1.4 + p) * 0.01;
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.targetRing.geometry.dispose();
    (this.targetRing.material as THREE.Material).dispose();
    this.targetRing.removeFromParent();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
    this.root.removeFromParent();
  }
}
