/**
 * Studio 404 Camera Director (`threejs-camera-direction`).
 * Single projection owner with smooth lerp/slerp handoffs across Director, Walk, Free,
 * Top (cutaway), 1x Eye, Catwalk, Riser, and CAD Presets.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { getStudio404Room, type CadCameraPresetSpec, type Studio404RoomId } from "../core/roomRegistry.ts";
import type { CastScaleMode } from "../core/scale.ts";
import type { CameraPreset } from "../core/stageState.ts";

export class CameraDirector {
  readonly camera: THREE.PerspectiveCamera;
  readonly orbit: OrbitControls;
  private preset: CameraPreset = "director";
  private roomId: Studio404RoomId = "theater";
  private scaleMode: CastScaleMode = "2.5x";
  private cadOverride: CadCameraPresetSpec | null = null;

  private readonly desiredPos = new THREE.Vector3(0, 1.85, 6.25);
  private readonly desiredTarget = new THREE.Vector3(0, 0.72, 0.1);
  private readonly currentTarget = new THREE.Vector3(0, 0.72, 0.1);
  private readonly lookMatrix = new THREE.Matrix4();
  private readonly desiredQuat = new THREE.Quaternion();

  constructor(domElement: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.08, 80);
    this.camera.position.copy(this.desiredPos);
    this.camera.lookAt(this.desiredTarget);

    this.orbit = new OrbitControls(this.camera, domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.minPolarAngle = 0.08;
    this.orbit.minDistance = 0.65;
    this.orbit.maxDistance = 18.0;
    this.orbit.target.copy(this.desiredTarget);
    this.orbit.enabled = false;
  }

  getPreset(): CameraPreset {
    return this.preset;
  }

  setRoom(roomId: Studio404RoomId): void {
    this.roomId = roomId;
    this.cadOverride = null;
    if (this.preset === "free") {
      const [cx, cy, cz] = getStudio404Room(roomId).centerThree;
      this.orbit.target.set(cx, cy + 0.55, cz);
    }
  }

  setScaleMode(mode: CastScaleMode): void {
    this.scaleMode = mode;
  }

  setPreset(next: CameraPreset, performerPos?: THREE.Vector3): void {
    this.preset = next;
    this.cadOverride = null;
    this.orbit.enabled = next === "free";
    if (next === "free") {
      if (performerPos) {
        this.orbit.target.set(performerPos.x, performerPos.y + 0.35, performerPos.z);
      } else {
        const [cx, cy, cz] = getStudio404Room(this.roomId).centerThree;
        this.orbit.target.set(cx, cy + 0.45, cz);
      }
    }
  }

  applyCadPreset(spec: CadCameraPresetSpec): void {
    this.cadOverride = spec;
    this.preset = "director";
    this.orbit.enabled = false;
    if (this.camera.fov !== spec.fov) {
      this.camera.fov = spec.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, performerPos: THREE.Vector3, performerYaw: number): void {
    if (this.preset === "free") {
      this.orbit.update();
      return;
    }

    const [rcx, rcy, rcz] = getStudio404Room(this.roomId).centerThree;
    if (this.cadOverride) {
      this.desiredPos.set(...this.cadOverride.pos);
      this.desiredTarget.set(...this.cadOverride.target);
    } else if (this.preset === "director") {
      if (this.roomId === "theater") {
        this.desiredPos.set(0, 1.85, 6.25);
        this.desiredTarget.set(0, 0.72, 0.1);
      } else {
        this.desiredPos.set(rcx, rcy + 1.45, rcz + 4.2);
        this.desiredTarget.set(rcx, rcy + 0.55, rcz);
      }
    } else if (this.preset === "top") {
      this.desiredPos.set(rcx, rcy + 8.5, rcz + 2.6);
      this.desiredTarget.set(rcx, rcy, rcz);
    } else if (this.preset === "catwalk") {
      this.desiredPos.set(rcx - 4.4, rcy + 4.2, rcz + 3.8);
      this.desiredTarget.set(rcx + 0.2, rcy + 0.55, rcz - 0.6);
    } else if (this.preset === "eye-1x") {
      const eyeH = this.scaleMode === "1x" ? 0.28 : 0.62;
      const dist = this.scaleMode === "1x" ? 0.95 : 1.75;
      this.desiredPos.set(performerPos.x + 0.25, performerPos.y + eyeH, performerPos.z + dist);
      this.desiredTarget.set(performerPos.x, performerPos.y + eyeH * 0.8, performerPos.z);
    } else if (this.preset === "riser") {
      this.desiredPos.set(performerPos.x + 0.55, performerPos.y + 0.72, performerPos.z + 1.85);
      this.desiredTarget.set(performerPos.x, performerPos.y + 0.32, performerPos.z);
    } else if (this.preset === "walk") {
      const dist = this.scaleMode === "1x" ? 1.25 : 2.15;
      const h = this.scaleMode === "1x" ? 0.55 : 0.95;
      const backX = -Math.sin(performerYaw) * dist;
      const backZ = -Math.cos(performerYaw) * dist;
      this.desiredPos.set(performerPos.x + backX, performerPos.y + h, performerPos.z + backZ);
      this.desiredTarget.set(performerPos.x, performerPos.y + h * 0.45, performerPos.z);
    }

    const alpha = 1 - Math.exp(-dt * 6.5);
    this.camera.position.lerp(this.desiredPos, alpha);
    this.currentTarget.lerp(this.desiredTarget, alpha);
    this.lookMatrix.lookAt(this.camera.position, this.currentTarget, this.camera.up);
    this.desiredQuat.setFromRotationMatrix(this.lookMatrix);
    this.camera.quaternion.slerp(this.desiredQuat, alpha);
  }

  dispose(): void {
    this.orbit.dispose();
  }
}
