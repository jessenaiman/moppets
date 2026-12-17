/**
 * Data-driven Stage Camera Rig (`threejs-camera-direction` + official `OrbitControls`).
 * Supports:
 * - Orbitable 3rd-person Follow Mode tracking the 1 walkable hero smoothly
 * - Bidirectional wall-occlusion raycast so tight rooms (Z-09, Z-10) never clip behind walls
 * - Smooth single-stage Performance Shot framing around the active song cast
 * - Programmatic right-stick Gamepad orbiting integrated cleanly with `unoccludedPos`
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { WorldCameraSpec } from "../core/WorldData.ts";

function isObjectAndAncestorsVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function isOpaqueWallHit(hit: THREE.Intersection): boolean {
  const obj = hit.object;
  if (!isObjectAndAncestorsVisible(obj)) return false;
  const mesh = obj as THREE.Mesh;
  if (!mesh.isMesh) return false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  // Ignore translucent glass panes (e.g. Z-02 control booth window)
  const anyOpaque = mats.some((m) => !m.transparent || m.opacity >= 0.85);
  return anyOpaque;
}

export interface StageCameraRestoreState {
  readonly activePresetId: string;
  readonly followEnabled: boolean;
  readonly fov: number;
  readonly lookHeight: number;
  readonly unoccludedPos: readonly [number, number, number];
  readonly cameraPos: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly defaultFollowOffset: readonly [number, number, number];
}

export class StageCamera {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;

  private activePresetId = "follow";
  private followEnabled = true;
  private followFov = 38;
  private followLookHeight = 0.78;
  private readonly defaultFollowOffset = new THREE.Vector3(0, 2.25, 5.1);
  private readonly unoccludedPos = new THREE.Vector3(0, 2.25, 6.45);
  private currentOcclusionDist = 5.6;
  private snapCollisionNextFrame = true;
  private orbiting = false;
  private reframeDelay = 0;

  private transitioning = false;
  private transitionElapsed = 0;
  private readonly transitionDuration = 0.55;

  private readonly startPos = new THREE.Vector3();
  private readonly endPos = new THREE.Vector3();
  private readonly startTarget = new THREE.Vector3();
  private readonly endTarget = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();
  private readonly deltaTarget = new THREE.Vector3();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly rayBackDir = new THREE.Vector3();
  private readonly raySide = new THREE.Vector3();
  private readonly rayUp = new THREE.Vector3();
  private readonly probeTarget = new THREE.Vector3();
  private readonly probeCam = new THREE.Vector3();
  private readonly probeDelta = new THREE.Vector3();
  private readonly spherical = new THREE.Spherical();
  private readonly orbitOffset = new THREE.Vector3();
  private readonly occluderRay = new THREE.Raycaster();
  private readonly scratchFwd = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchUp = new THREE.Vector3();
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchCandPos = new THREE.Vector3();
  private startFov = 38;
  private endFov = 38;
  private framingArrival = false;

  private readonly onControlStart = () => {
    this.framingArrival = false;
    this.orbiting = true;
    this.transitioning = false;
  };

  private readonly onControlEnd = () => {
    this.orbiting = false;
    this.reframeDelay = 0.6;
  };

  constructor(domElement: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.08, 180);
    this.camera.position.set(0, 2.25, 6.45);
    this.unoccludedPos.copy(this.camera.position);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 1.0;
    this.controls.maxDistance = 36;
    this.controls.target.set(0, 0.78, 1.35);
    this.controls.update();
    this.unoccludedPos.copy(this.camera.position);

    this.controls.addEventListener("start", this.onControlStart);
    this.controls.addEventListener("end", this.onControlEnd);
  }

  configureFollow(fov: number, offset: readonly [number, number, number], lookHeight: number, walking = false): void {
    this.defaultFollowOffset.set(offset[0], offset[1], offset[2]);
    this.followLookHeight = lookHeight;
    this.followFov = fov;
    this.endFov = fov;
    this.framingArrival = walking && this.followEnabled && !this.orbiting;
    if (this.framingArrival) return;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  setFollowLookHeight(lookHeight: number): void {
    this.followLookHeight = lookHeight;
  }

  getActivePresetId(): string {
    return this.activePresetId;
  }

  isFollowing(): boolean {
    return this.followEnabled;
  }

  getPlannedCameraPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.transitioning ? this.endPos : this.camera.position);
  }

  /** Update controls synchronously without OrbitControls damping inertia pulling position/target back. */
  private flushControlsInstant(): void {
    const prevDamp = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = prevDamp;
  }

  captureRestoreState(): StageCameraRestoreState {
    const u = this.unoccludedPos;
    const p = this.camera.position;
    const t = this.controls.target;
    const o = this.defaultFollowOffset;
    return {
      activePresetId: this.activePresetId,
      followEnabled: this.followEnabled,
      fov: this.followEnabled ? this.followFov : this.camera.fov,
      lookHeight: this.followLookHeight,
      unoccludedPos: [u.x, u.y, u.z],
      cameraPos: [p.x, p.y, p.z],
      target: [t.x, t.y, t.z],
      defaultFollowOffset: [o.x, o.y, o.z],
    };
  }

  restoreState(
    state: StageCameraRestoreState,
    occluderRoot?: THREE.Object3D,
    smooth = true,
  ): void {
    this.activePresetId = state.activePresetId;
    this.followEnabled = state.followEnabled;
    this.followLookHeight = state.lookHeight;
    this.defaultFollowOffset.set(
      state.defaultFollowOffset[0],
      state.defaultFollowOffset[1],
      state.defaultFollowOffset[2],
    );
    this.endFov = state.fov;
    this.endTarget.set(state.target[0], state.target[1], state.target[2]);
    this.endPos.set(state.unoccludedPos[0], state.unoccludedPos[1], state.unoccludedPos[2]);
    this.desiredTarget.copy(this.endTarget);

    if (occluderRoot) {
      const ceilingY = this.findCeilingYAbove(
        this.endTarget.x,
        this.endTarget.y,
        this.endTarget.z,
        occluderRoot,
      );
      if (ceilingY !== null) {
        this.endPos.y = Math.min(this.endPos.y, ceilingY - 0.36);
      }
      const camCeilingY = this.findCeilingYAbove(
        this.endPos.x,
        this.endTarget.y,
        this.endPos.z,
        occluderRoot,
      );
      if (camCeilingY !== null) {
        this.endPos.y = Math.min(this.endPos.y, camCeilingY - 0.36);
      }
      if (this.followEnabled) {
        const clearOff = this.findOpenFollowOffset(this.endTarget, this.defaultFollowOffset, occluderRoot);
        this.endPos.copy(this.endTarget).add(clearOff);
      }
    }

    if (!smooth) {
      this.transitioning = false;
      this.controls.target.copy(this.endTarget);
      this.camera.position.copy(this.endPos);
      if (Math.abs(this.camera.fov - this.endFov) > 0.01) {
        this.camera.fov = this.endFov;
        this.camera.updateProjectionMatrix();
      }
      this.flushControlsInstant();
      this.unoccludedPos.copy(this.camera.position);
      this.currentOcclusionDist = this.unoccludedPos.distanceTo(this.controls.target);
      this.snapCollisionNextFrame = true;
      if (occluderRoot) {
        this.applyWallOcclusion(1, occluderRoot);
      }
      return;
    }

    this.startPos.copy(this.camera.position);
    this.startTarget.copy(this.controls.target);
    this.startFov = this.camera.fov;
    this.transitionElapsed = 0;
    this.transitioning = true;
    this.snapCollisionNextFrame = true;
  }

  snapFollowTo(heroPos: THREE.Vector3, occluderRoot?: THREE.Object3D): void {
    this.activePresetId = "follow";
    this.followEnabled = true;
    this.transitioning = false;
    this.endFov = this.followFov;
    if (Math.abs(this.camera.fov - this.followFov) > 0.01) {
      this.camera.fov = this.followFov;
      this.camera.updateProjectionMatrix();
    }
    this.desiredTarget.set(heroPos.x, heroPos.y + this.followLookHeight, heroPos.z);
    this.controls.target.copy(this.desiredTarget);
    const chosenOffset = occluderRoot
      ? this.findOpenFollowOffset(this.desiredTarget, this.defaultFollowOffset, occluderRoot)
      : this.defaultFollowOffset;
    this.camera.position.copy(this.desiredTarget).add(chosenOffset);
    if (occluderRoot) {
      const ceilingY = this.findCeilingYAbove(
        this.camera.position.x,
        this.desiredTarget.y,
        this.camera.position.z,
        occluderRoot,
      );
      if (ceilingY !== null) {
        this.camera.position.y = Math.min(this.camera.position.y, ceilingY - 0.38);
      }
    }
    this.unoccludedPos.copy(this.camera.position);
    this.flushControlsInstant();
    this.unoccludedPos.copy(this.camera.position);
    this.currentOcclusionDist = this.unoccludedPos.distanceTo(this.controls.target);
    this.snapCollisionNextFrame = true;
    if (occluderRoot) {
      this.applyWallOcclusion(1, occluderRoot);
    }
  }

  enableFollow(heroPos: THREE.Vector3, smooth = true, occluderRoot?: THREE.Object3D): void {
    this.activePresetId = "follow";
    this.followEnabled = true;
    this.desiredTarget.set(heroPos.x, heroPos.y + this.followLookHeight, heroPos.z);
    this.endFov = this.followFov;
    if (!smooth) {
      this.snapFollowTo(heroPos, occluderRoot);
      return;
    }
    this.startPos.copy(this.camera.position);
    this.startTarget.copy(this.controls.target);
    this.endTarget.copy(this.desiredTarget);
    const chosenOffset = occluderRoot
      ? this.findOpenFollowOffset(this.desiredTarget, this.defaultFollowOffset, occluderRoot)
      : this.defaultFollowOffset;
    this.endPos.copy(this.desiredTarget).add(chosenOffset);
    if (occluderRoot) {
      const ceilingY = this.findCeilingYAbove(
        this.endPos.x,
        this.desiredTarget.y,
        this.endPos.z,
        occluderRoot,
      );
      if (ceilingY !== null) {
        this.endPos.y = Math.min(this.endPos.y, ceilingY - 0.38);
      }
    }
    this.startFov = this.camera.fov;
    this.transitionElapsed = 0;
    this.transitioning = true;
    this.snapCollisionNextFrame = true;
  }

  /**
   * When `+Z` follow offset runs straight into a cramped booth/corridor back wall (e.g. Z-02),
   * sweep yaw offsets to find an unobstructed sightline so Follow never parks inside doorway jambs.
   */
  private findOpenFollowOffset(
    targetPos: THREE.Vector3,
    baseOffset: THREE.Vector3,
    occluderRoot: THREE.Object3D,
  ): THREE.Vector3 {
    const out = this.scratchCandPos.copy(baseOffset);
    const ceilingAtTarget = this.findCeilingYAbove(targetPos.x, targetPos.y, targetPos.z, occluderRoot);
    const maxCamY = ceilingAtTarget !== null ? ceilingAtTarget - targetPos.y - 0.42 : baseOffset.y;

    const measureClear = (off: THREE.Vector3): number => {
      const dist = off.length();
      if (dist < 0.5) return 0;
      const dir = this.probeDelta.copy(off).normalize();
      const side = this.raySide.crossVectors(dir, this.camera.up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      else side.normalize();

      let minD = dist;
      for (const sx of [0, -0.35, 0.35]) {
        this.probeTarget.copy(targetPos).addScaledVector(side, sx);
        this.occluderRay.set(this.probeTarget, dir);
        this.occluderRay.near = 0.25;
        this.occluderRay.far = dist;
        const hits = this.occluderRay.intersectObjects(occluderRoot.children, true);
        for (const h of hits) {
          if (!isOpaqueWallHit(h)) continue;
          if (h.point.y < targetPos.y - 0.25 && h.face && Math.abs(h.face.normal.y) > 0.72) continue;
          minD = Math.min(minD, h.distance);
          break;
        }
      }
      return minD;
    };

    const baseClear = measureClear(out);
    if (baseClear >= 2.85) {
      return out;
    }

    const horizLen = Math.hypot(baseOffset.x, baseOffset.z) || 4.8;
    const baseAngle = Math.atan2(baseOffset.z, baseOffset.x);
    let bestScore = baseClear;
    let bestX = baseOffset.x;
    let bestY = Math.min(baseOffset.y, maxCamY);
    let bestZ = baseOffset.z;

    for (const deltaAng of [0.65, -0.65, 1.25, -1.25, Math.PI / 2, -Math.PI / 2, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
      const a = baseAngle + deltaAng;
      const candY = Math.min(baseOffset.y * 0.78, Math.max(1.15, maxCamY));
      const cand = this.scratchVec.set(Math.cos(a) * horizLen, candY, Math.sin(a) * horizLen);
      const clear = measureClear(cand);
      const score = clear - Math.abs(deltaAng) * 0.25;
      if (score > bestScore && clear > 2.2) {
        bestScore = score;
        bestX = cand.x;
        bestY = cand.y;
        bestZ = cand.z;
      }
    }

    return out.set(bestX, bestY, bestZ);
  }

  /** Find lowest opaque ceiling surface directly above `(x, refY, z)` so camera never enters upper floor slabs (e.g. Z-08 B1 -> L1). */
  private findCeilingYAbove(
    x: number,
    refY: number,
    z: number,
    occluderRoot: THREE.Object3D,
  ): number | null {
    this.occluderRay.set(
      this.scratchVec.set(x, refY + 0.15, z),
      this.scratchUp.set(0, 1, 0),
    );
    this.occluderRay.near = 0.35;
    this.occluderRay.far = 4.2;
    const hits = this.occluderRay.intersectObjects(occluderRoot.children, true);
    for (const hit of hits) {
      if (!isOpaqueWallHit(hit)) continue;
      if (hit.point.y > refY + 0.65) {
        return hit.point.y;
      }
    }
    return null;
  }

  /** Count opaque line-of-sight blockages between `camPos` and a set of performer sample points. */
  private countSightlineBlockages(
    camPos: THREE.Vector3,
    targetCenter: THREE.Vector3,
    castPositions: readonly { readonly x: number; readonly y: number; readonly z: number; readonly height?: number }[],
    occluderRoot: THREE.Object3D,
  ): number {
    let blocked = 0;
    const points =
      castPositions.length > 0
        ? castPositions.map((c) => ({ x: c.x, y: c.y + (c.height ?? 0.9) * 0.52, z: c.z }))
        : [{ x: targetCenter.x, y: targetCenter.y, z: targetCenter.z }];

    for (const pt of points) {
      this.probeTarget.set(pt.x, pt.y, pt.z);
      this.probeDelta.subVectors(camPos, this.probeTarget);
      const dist = this.probeDelta.length();
      if (dist < 0.45) continue;
      this.probeDelta.divideScalar(dist);

      this.occluderRay.set(this.probeTarget, this.probeDelta);
      this.occluderRay.near = 0.28;
      this.occluderRay.far = Math.max(0.3, dist - 0.12);
      const hits = this.occluderRay.intersectObjects(occluderRoot.children, true);
      let hitWall = false;
      for (const hit of hits) {
        if (!isOpaqueWallHit(hit)) continue;
        if (hit.point.y < pt.y - 0.25 && hit.face && Math.abs(hit.face.normal.y) > 0.72) continue;
        hitWall = true;
        break;
      }
      if (!hitWall) {
        this.rayBackDir.copy(this.probeDelta).negate();
        this.occluderRay.set(camPos, this.rayBackDir);
        this.occluderRay.near = 0.05;
        this.occluderRay.far = Math.max(0.3, dist - 0.32);
        const backHits = this.occluderRay.intersectObjects(occluderRoot.children, true);
        for (const hit of backHits) {
          if (!isOpaqueWallHit(hit)) continue;
          if (hit.point.y < pt.y - 0.25 && hit.face && Math.abs(hit.face.normal.y) > 0.72) continue;
          hitWall = true;
          break;
        }
      }
      if (hitWall) blocked++;
    }
    return blocked;
  }

  /** Compute horizontal & vertical angular span required so 100% of `castPositions` sit inside `marginFraction` of viewport. */
  private computeFitDistanceAndFov(
    camDir: THREE.Vector3,
    targetCenter: THREE.Vector3,
    camHeightOffset: number,
    baseDist: number,
    baseFov: number,
    maxAllowedDist: number,
    castPositions: readonly { readonly x: number; readonly y: number; readonly z: number; readonly height?: number }[],
    marginFraction = 0.84,
  ): { dist: number; fov: number } {
    if (castPositions.length === 0) {
      return { dist: Math.min(maxAllowedDist, baseDist), fov: baseFov };
    }
    const rawAspect = this.camera.aspect || 16 / 9;
    const aspect = Math.max(0.36, rawAspect);
    const effMargin = rawAspect < 0.75 ? Math.min(marginFraction, 0.74) : marginFraction;
    const dirLen = Math.hypot(camDir.x, camDir.z) || 1;
    const nx = camDir.x / dirLen;
    const nz = camDir.z / dirLen;

    let dist = baseDist;
    let fov = baseFov;

    // Two fast analytical passes: first extend distance up to room limit, then widen FOV if tight wall caps distance.
    for (let pass = 0; pass < 2; pass++) {
      const camPos = this.scratchCandPos.set(
        targetCenter.x + nx * dist,
        targetCenter.y - this.followLookHeight + camHeightOffset,
        targetCenter.z + nz * dist,
      );
      this.scratchFwd.subVectors(targetCenter, camPos).normalize();
      this.scratchRight.crossVectors(this.scratchFwd, this.camera.up);
      if (this.scratchRight.lengthSq() < 1e-4) this.scratchRight.set(1, 0, 0);
      else this.scratchRight.normalize();
      this.scratchUp.crossVectors(this.scratchRight, this.scratchFwd).normalize();

      const tanHalfY = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
      const tanHalfX = tanHalfY * aspect;
      let neededScale = 1.0;

      for (const c of castPositions) {
        const h = c.height ?? 0.95;
        for (const [py, padW] of [
          [c.y + h * 0.5, 0.34],
          [c.y + h * 0.98, 0.22],
          [c.y + 0.08, 0.28],
        ] as const) {
          this.scratchVec.set(c.x - camPos.x, py - camPos.y, c.z - camPos.z);
          const depth = this.scratchVec.dot(this.scratchFwd);
          const xProj = Math.abs(this.scratchVec.dot(this.scratchRight)) + padW;
          const yProj = Math.abs(this.scratchVec.dot(this.scratchUp)) + 0.14;
          const reqDepthX = xProj / Math.max(0.08, tanHalfX * effMargin);
          const reqDepthY = yProj / Math.max(0.08, tanHalfY * (effMargin + 0.04));
          const reqDepth = Math.max(reqDepthX, reqDepthY);
          if (depth < 0.8 || reqDepth > depth) {
            const ratio = reqDepth / Math.max(0.5, depth);
            neededScale = Math.max(neededScale, ratio);
          }
        }
      }

      if (neededScale > 1.005) {
        const wantedDist = dist * neededScale;
        if (wantedDist <= maxAllowedDist) {
          dist = wantedDist;
        } else {
          dist = maxAllowedDist;
          const overflow = wantedDist / Math.max(0.8, maxAllowedDist);
          const newTanY = tanHalfY * overflow;
          fov = THREE.MathUtils.clamp(
            THREE.MathUtils.radToDeg(Math.atan(newTanY)) * 2,
            baseFov,
            rawAspect < 0.75 ? 68 : 60,
          );
        }
      }
    }

    return { dist: Math.min(maxAllowedDist, Math.max(2.35, dist)), fov };
  }

  /** Frame the active song cast cleanly around `center` without blocking sightlines. */
  enterPerformanceFraming(
    center: THREE.Vector3,
    cameraDirFromStage: THREE.Vector3,
    castRadius: number,
    opts?: {
      maxCameraZ?: number;
      fov?: number;
      camHeight?: number;
      distance?: number;
      roomBounds?: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
      castPositions?: readonly { readonly x: number; readonly y: number; readonly z: number; readonly height?: number }[];
      occluderRoot?: THREE.Object3D;
      marginFraction?: number;
    },
  ): void {
    this.activePresetId = "perform";
    this.followEnabled = false;

    const dirX = cameraDirFromStage.x;
    const dirZ = cameraDirFromStage.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    const baseNx = dirX / len;
    const baseNz = dirZ / len;
    const baseAngle = Math.atan2(baseNz, baseNx);

    const isIndoor = Boolean(opts?.roomBounds);
    const isPortrait = (this.camera.aspect || 16 / 9) < 0.75;
    const baseFov = opts?.fov ?? (isIndoor ? 44 : 40);
    const maxDist = isIndoor ? 4.4 : isPortrait ? 9.6 : 8.4;
    const rawDist = opts?.distance ?? Math.max(2.7, Math.min(maxDist, 2.75 + castRadius * 1.25));
    const camHeight =
      opts?.camHeight ??
      Math.max(1.45, Math.min(isIndoor ? 2.05 : 2.55, 1.38 + castRadius * 0.25));

    this.startPos.copy(this.camera.position);
    this.startTarget.copy(this.controls.target);

    // Elevate slightly when taller performers are behind so back-row heads clear front-row heads cleanly.
    const tallest =
      opts?.castPositions && opts.castPositions.length > 0
        ? Math.max(...opts.castPositions.map((c) => c.height ?? 0.9))
        : 1.0;
    const lookY = Math.max(0.58, Math.min(this.followLookHeight + 0.18, tallest * 0.54));
    this.endTarget.set(center.x, center.y + lookY, center.z);

    // Search candidate azimuth angles (including +-90 deg corridor axis for narrow bridges like Z-10).
    const candidateAngles = opts?.roomBounds
      ? [0, 0.38, -0.38, 0.78, -0.78, 1.25, -1.25, Math.PI * 0.5, -Math.PI * 0.5, Math.PI]
      : opts?.occluderRoot
        ? [0, 0.38, -0.38, 0.72, -0.72, 1.15, -1.15]
        : [0];

    let bestPos = new THREE.Vector3();
    let bestFov = baseFov;
    let bestScore = Infinity;

    for (const offsetRad of candidateAngles) {
      const ang = baseAngle + offsetRad;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);

      let localMaxDist = maxDist;
      if (opts?.roomBounds) {
        const b = opts.roomBounds;
        const padX = Math.min(0.42, Math.max(0.18, (b.maxX - b.minX) * 0.1));
        const padZ = Math.min(0.42, Math.max(0.18, (b.maxZ - b.minZ) * 0.1));
        const tx = b.minX + padX;
        const tX = b.maxX - padX;
        const tz = b.minZ + padZ;
        const tZ = b.maxZ - padZ;
        if (Math.abs(nx) > 1e-4) {
          const boundX = nx > 0 ? (tX - center.x) / nx : (tx - center.x) / nx;
          if (boundX > 0) localMaxDist = Math.min(localMaxDist, boundX);
        }
        if (Math.abs(nz) > 1e-4) {
          const boundZ = nz > 0 ? (tZ - center.z) / nz : (tz - center.z) / nz;
          if (boundZ > 0) localMaxDist = Math.min(localMaxDist, boundZ);
        }
        if (opts.maxCameraZ !== undefined && nz > 1e-4) {
          const capZ = (opts.maxCameraZ - center.z) / nz;
          if (capZ > 0) localMaxDist = Math.min(localMaxDist, capZ);
        }
        localMaxDist = Math.max(2.1, localMaxDist);
      }

      const fitted = this.computeFitDistanceAndFov(
        this.scratchVec.set(nx, 0, nz),
        this.endTarget,
        camHeight,
        rawDist,
        baseFov,
        localMaxDist,
        opts?.castPositions ?? [],
        opts?.marginFraction ?? 0.84,
      );

      const cand = new THREE.Vector3(
        center.x + nx * fitted.dist,
        center.y + camHeight,
        center.z + nz * fitted.dist,
      );

      if (opts?.roomBounds) {
        const b = opts.roomBounds;
        const padX = Math.min(0.36, Math.max(0.15, (b.maxX - b.minX) * 0.08));
        const padZ = Math.min(0.36, Math.max(0.15, (b.maxZ - b.minZ) * 0.08));
        cand.x = THREE.MathUtils.clamp(cand.x, b.minX + padX, b.maxX - padX);
        cand.z = THREE.MathUtils.clamp(cand.z, b.minZ + padZ, b.maxZ - padZ);
      }
      if (opts?.maxCameraZ !== undefined && cand.z > opts.maxCameraZ) {
        cand.z = opts.maxCameraZ;
      }

      const actualHoriz = Math.hypot(cand.x - center.x, cand.z - center.z);
      // Enforce <= 22 deg downward pitch so tight rooms/bridges (Z-10) never tilt overhead top-down.
      const maxHeightAboveTarget = Math.max(0.18, actualHoriz * Math.tan(THREE.MathUtils.degToRad(22)));
      cand.y = Math.min(cand.y, this.endTarget.y + maxHeightAboveTarget);
      cand.y = Math.max(cand.y, center.y + 0.52);

      let blocked = 0;
      if (opts?.occluderRoot) {
        const ceilingY = this.findCeilingYAbove(cand.x, center.y + 0.35, cand.z, opts.occluderRoot);
        if (ceilingY !== null) {
          cand.y = Math.min(cand.y, ceilingY - 0.38);
        }
        blocked = this.countSightlineBlockages(
          cand,
          this.endTarget,
          opts.castPositions ?? [],
          opts.occluderRoot,
        );
      }

      const crampPenalty = Math.max(0, 2.2 - actualHoriz) * 24;
      const score =
        blocked * 100 +
        crampPenalty +
        Math.abs(offsetRad) * 2.5 +
        Math.max(0, fitted.fov - 46) * 0.4;
      if (score < bestScore) {
        bestScore = score;
        bestPos = cand;
        bestFov = fitted.fov;
        if (blocked === 0 && offsetRad === 0 && actualHoriz >= 2.2) break;
      }
    }

    this.endPos.copy(bestPos);
    this.startFov = this.camera.fov;
    this.endFov = bestFov;
    this.transitionElapsed = 0;
    this.transitioning = true;
    this.snapCollisionNextFrame = true;
  }

  applyPreset(spec: WorldCameraSpec, immediate = false): void {
    this.framingArrival = false;
    this.activePresetId = spec.id;
    this.followEnabled = false;
    this.endPos.set(spec.position[0], spec.position[1], spec.position[2]);
    this.endTarget.set(spec.target[0], spec.target[1], spec.target[2]);
    this.endFov = spec.fov;

    if (immediate) {
      this.transitioning = false;
      this.camera.position.copy(this.endPos);
      this.controls.target.copy(this.endTarget);
      if (Math.abs(this.camera.fov - this.endFov) > 0.01) {
        this.camera.fov = this.endFov;
        this.camera.updateProjectionMatrix();
      }
      this.flushControlsInstant();
      this.unoccludedPos.copy(this.camera.position);
      this.currentOcclusionDist = this.unoccludedPos.distanceTo(this.controls.target);
      return;
    }

    this.startPos.copy(this.camera.position);
    this.startTarget.copy(this.controls.target);
    this.startFov = this.camera.fov;
    this.transitionElapsed = 0;
    this.transitioning = true;
  }

  /** Programmatic orbit delta (used by Gamepad right stick inside single RAF loop). */
  orbitBy(deltaYawRad: number, deltaPitchRad: number): void {
    if (Math.abs(deltaYawRad) < 1e-6 && Math.abs(deltaPitchRad) < 1e-6) return;
    this.transitioning = false;
    this.orbitOffset.subVectors(this.unoccludedPos, this.controls.target);
    if (this.orbitOffset.lengthSq() < 1e-4) {
      this.orbitOffset.copy(this.defaultFollowOffset);
    }
    this.spherical.setFromVector3(this.orbitOffset);
    this.spherical.theta += deltaYawRad;
    this.spherical.phi = THREE.MathUtils.clamp(
      this.spherical.phi + deltaPitchRad,
      this.controls.minPolarAngle,
      this.controls.maxPolarAngle,
    );
    this.orbitOffset.setFromSpherical(this.spherical);
    this.unoccludedPos.copy(this.controls.target).add(this.orbitOffset);
    this.camera.position.copy(this.unoccludedPos);
  }

  update(dt: number, heroPos?: THREE.Vector3, occluderRoot?: THREE.Object3D): void {
    if (this.transitioning) {
      this.transitionElapsed += dt;
      const rawT = Math.min(1, this.transitionElapsed / this.transitionDuration);
      const t = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.startPos, this.endPos, t);
      this.controls.target.lerpVectors(this.startTarget, this.endTarget, t);
      const nextFov = THREE.MathUtils.lerp(this.startFov, this.endFov, t);
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      this.unoccludedPos.copy(this.camera.position);
      this.currentOcclusionDist = this.unoccludedPos.distanceTo(this.controls.target);
      if (rawT >= 1) {
        this.transitioning = false;
        this.flushControlsInstant();
      } else {
        this.controls.update();
      }
      this.unoccludedPos.copy(this.camera.position);
    } else {
      // Restore unoccluded orbit position BEFORE OrbitControls.update so wall clipping
      // never permanently shrinks the user's orbit radius.
      this.camera.position.copy(this.unoccludedPos);

      if (this.followEnabled && heroPos) {
        this.desiredTarget.set(heroPos.x, heroPos.y + this.followLookHeight, heroPos.z);
        const alpha = 1 - Math.exp(-dt * 7.5);
        this.deltaTarget.subVectors(this.desiredTarget, this.controls.target).multiplyScalar(alpha);
        this.controls.target.add(this.deltaTarget);
        this.camera.position.add(this.deltaTarget);
        // Retain the operator's yaw across the threshold. Resetting to the
        // room's default yaw would also turn the camera-relative WASD vector.
        if (this.framingArrival) {
          const offset = this.orbitOffset.subVectors(this.camera.position, this.controls.target);
          const xy = Math.hypot(offset.x, offset.z);
          const desired = Math.hypot(this.defaultFollowOffset.x, this.defaultFollowOffset.z);
          const alpha = 1 - Math.exp(-dt * 3.5);
          const ratio = THREE.MathUtils.lerp(xy, desired, alpha) / Math.max(.001, xy);
          offset.x *= ratio;
          offset.z *= ratio;
          offset.y = THREE.MathUtils.lerp(offset.y, this.defaultFollowOffset.y, alpha);
          this.camera.position.addVectors(this.controls.target, offset);
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.followFov, alpha);
          this.camera.updateProjectionMatrix();
          if (Math.abs(xy - desired) < .002 && Math.abs(this.camera.fov - this.followFov) < .02) {
            this.framingArrival = false;
          }
        }
      }

      this.controls.update();
      this.unoccludedPos.copy(this.camera.position);
    }

    if (occluderRoot) {
      this.applyWallOcclusion(dt, occluderRoot);
      this.reframeDelay -= dt;
      // If the camera is trapped between two shelving bays, look down the
      // open aisle. Preserve manual orbit and close zooms selected by the user.
      if (heroPos && this.followEnabled && !this.transitioning && !this.orbiting &&
          this.currentOcclusionDist < 1.45 && this.reframeDelay <= 0 &&
          this.unoccludedPos.distanceTo(this.controls.target) > 2.2) {
        this.reframeDelay = 0.7;
        const offset = this.orbitOffset.subVectors(this.unoccludedPos, this.controls.target);
        const open = this.findOpenFollowOffset(this.desiredTarget, offset, occluderRoot);
        if (open.distanceToSquared(offset) > 0.2) {
          this.controls.target.copy(this.desiredTarget);
          this.camera.position.copy(this.desiredTarget).add(open);
          this.flushControlsInstant();
          this.unoccludedPos.copy(this.camera.position);
          this.snapCollisionNextFrame = true;
          this.applyWallOcclusion(dt, occluderRoot);
        }
      }
    }
  }

  private applyWallOcclusion(dt: number, occluderRoot: THREE.Object3D): void {
    // Keep camera below any overhead room slab (e.g. Z-08 B1 ceiling at y=-1.01m under L1 floor).
    const ceilingAtCam = this.findCeilingYAbove(
      this.unoccludedPos.x,
      this.controls.target.y,
      this.unoccludedPos.z,
      occluderRoot,
    );
    const ceilingAtTarget = this.findCeilingYAbove(
      this.controls.target.x,
      this.controls.target.y,
      this.controls.target.z,
      occluderRoot,
    );
    const minCeiling =
      ceilingAtCam !== null && ceilingAtTarget !== null
        ? Math.min(ceilingAtCam, ceilingAtTarget)
        : ceilingAtCam ?? ceilingAtTarget;
    if (minCeiling !== null && this.unoccludedPos.y > minCeiling - 0.36) {
      this.unoccludedPos.y = Math.max(this.controls.target.y + 0.35, minCeiling - 0.36);
      this.camera.position.y = this.unoccludedPos.y;
    }

    this.rayOrigin.copy(this.controls.target);
    this.rayDir.subVectors(this.unoccludedPos, this.rayOrigin);
    const fullDist = this.rayDir.length();
    if (fullDist < 0.5) return;
    this.rayDir.divideScalar(fullDist);

    // Build orthonormal camera-space right/up axes for frustum feeler bundle
    // so open narrow doorways / edge baffles (Z-02, Z-08, Z-09) never clip edges.
    this.raySide.crossVectors(this.rayDir, this.camera.up);
    if (this.raySide.lengthSq() < 1e-4) {
      this.raySide.set(1, 0, 0);
    } else {
      this.raySide.normalize();
    }
    this.rayUp.crossVectors(this.raySide, this.rayDir).normalize();

    let minWallDist = fullDist;
    const minPullDist = 1.05;

    // [targetOffsetX, camOffsetX, camOffsetY] pairs covering center + wide peripheral frustum corners.
    const bundles: readonly [number, number, number][] = [
      [0, 0, 0],
      [-0.22, -0.68, 0.08],
      [0.22, 0.68, 0.08],
      [-0.32, -1.08, 0.04],
      [0.32, 1.08, 0.04],
      [0, -0.45, 0.06],
      [0, 0.45, 0.06],
      [0, 0, 0.42],
      [0, 0, -0.18],
    ];

    // Scale side probes to the current lens. Fixed 1.08 m offsets can cross a
    // shelving upright outside the view and push a two-shot into the actors.
    const halfWidth = fullDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
    const clearance = Math.min(1, Math.max(0.36, halfWidth * 0.36));
    for (const [tx, cx, cy] of bundles) {
      this.probeTarget.copy(this.rayOrigin).addScaledVector(this.raySide, tx);
      this.probeCam
        .copy(this.unoccludedPos)
        .addScaledVector(this.raySide, cx * clearance)
        .addScaledVector(this.rayUp, cy);

      this.probeDelta.subVectors(this.probeCam, this.probeTarget);
      const segLen = this.probeDelta.length();
      if (segLen < 0.4) continue;
      this.probeDelta.divideScalar(segLen);

      // 1. Outward ray: target -> near-frustum corner at camera distance.
      this.occluderRay.set(this.probeTarget, this.probeDelta);
      this.occluderRay.near = 0.28;
      this.occluderRay.far = segLen;
      const outHits = this.occluderRay.intersectObjects(occluderRoot.children, true);
      for (const hit of outHits) {
        if (!isOpaqueWallHit(hit)) continue;
        if (hit.distance < 0.42) continue;
        if (hit.point.y < this.rayOrigin.y - 0.3 && hit.face && Math.abs(hit.face.normal.y) > 0.75) {
          continue;
        }
        const frac = hit.distance / segLen;
        minWallDist = Math.min(minWallDist, frac * fullDist);
        break;
      }

      // 2. Inward ray: camera corner -> target (catches single-sided room interior walls).
      this.rayBackDir.copy(this.probeDelta).negate();
      this.occluderRay.set(this.probeCam, this.rayBackDir);
      this.occluderRay.near = 0.05;
      this.occluderRay.far = segLen;
      const inHits = this.occluderRay.intersectObjects(occluderRoot.children, true);
      for (const hit of inHits) {
        if (!isOpaqueWallHit(hit)) continue;
        const distOnProbe = segLen - hit.distance;
        if (distOnProbe < 0.42) continue;
        if (hit.point.y < this.rayOrigin.y - 0.3 && hit.face && Math.abs(hit.face.normal.y) > 0.75) {
          continue;
        }
        const frac = distOnProbe / segLen;
        minWallDist = Math.min(minWallDist, frac * fullDist);
      }
    }

    const desiredDist =
      minWallDist < fullDist - 0.02
        ? Math.max(minPullDist, minWallDist - 0.56)
        : fullDist;

    if (this.snapCollisionNextFrame) {
      this.currentOcclusionDist = desiredDist;
      this.snapCollisionNextFrame = false;
    } else if (desiredDist < this.currentOcclusionDist) {
      const pullAlpha = 1 - Math.exp(-dt * 24);
      this.currentOcclusionDist += (desiredDist - this.currentOcclusionDist) * pullAlpha;
    } else {
      const openAlpha = 1 - Math.exp(-dt * 7.5);
      this.currentOcclusionDist += (desiredDist - this.currentOcclusionDist) * openAlpha;
    }

    this.camera.position.copy(this.rayOrigin).addScaledVector(this.rayDir, this.currentOcclusionDist);

    // Extra side-jamb guard right at the lens: if a wall pillar grazes left/right of the pulled camera, nudge in cleanly.
    for (const sideMul of [-1, 1]) {
      this.probeCam.copy(this.camera.position).addScaledVector(this.raySide, sideMul * 0.42);
      this.rayBackDir.copy(this.probeCam).sub(this.camera.position).normalize();
      this.occluderRay.set(this.camera.position, this.rayBackDir);
      this.occluderRay.near = 0.04;
      this.occluderRay.far = 0.44;
      const sideHits = this.occluderRay.intersectObjects(occluderRoot.children, true);
      if (sideHits.some((h) => isOpaqueWallHit(h))) {
        this.currentOcclusionDist = Math.max(minPullDist, this.currentOcclusionDist - 0.25);
        this.camera.position.copy(this.rayOrigin).addScaledVector(this.rayDir, this.currentOcclusionDist);
        break;
      }
    }

    this.camera.updateMatrixWorld();
  }

  snapshot(): {
    fov: number;
    position: [number, number, number];
    target: [number, number, number];
  } {
    const p = this.camera.position;
    const t = this.controls.target;
    return {
      fov: Number(this.camera.fov.toFixed(1)),
      position: [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
      target: [Number(t.x.toFixed(3)), Number(t.y.toFixed(3)), Number(t.z.toFixed(3))],
    };
  }

  dispose(): void {
    this.controls.removeEventListener("start", this.onControlStart);
    this.controls.removeEventListener("end", this.onControlEnd);
    this.controls.dispose();
  }
}
