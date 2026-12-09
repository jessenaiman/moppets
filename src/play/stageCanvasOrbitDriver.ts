/**
 * Three.js OrbitControls + Free-Cam 3D flight + Q/E 360-degree turn + wall occlusion driver (`SRP`).
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { isStudio404V8Location } from "../stage/worlds/v8RoomRegistry.ts";
import { PlayCameraRig } from "./playCameraRig.ts";
import type { CinemaCameraRigMode, PlayStudioState } from "./playStudioTypes.ts";
import type { CadCameraPreset, StudioWorldRigWithCinema } from "./stageCanvasTypes.ts";

export interface ValidationCameraOverride {
  readonly eye: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export class StageCanvasOrbitDriver {
  readonly controls: OrbitControls;
  readonly cameraRig = new PlayCameraRig();
  private prevControlMode: CinemaCameraRigMode | null;
  private readonly followTargetPrev = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly freeCamRight = new THREE.Vector3();
  private readonly freeCamDelta = new THREE.Vector3();
  private readonly camWallRay = new THREE.Raycaster();
  private readonly camWallDir = new THREE.Vector3();
  private validationOverride: ValidationCameraOverride | null = null;
  private subPixelNudge = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
    initState: PlayStudioState,
  ) {
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.7;
    this.controls.maxDistance = 42;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.enablePan = false;

    this.followTargetPrev.set(initState.leader.x, initState.leader.y + 0.9, initState.leader.z);
    this.controls.target.copy(this.followTargetPrev);
    camera.position.set(
      initState.leader.x - Math.sin(initState.leader.facingYaw) * 3.5,
      initState.leader.y + 2.35,
      initState.leader.z - Math.cos(initState.leader.facingYaw) * 3.5,
    );
    this.controls.update();

    this.prevControlMode =
      initState.cameraRigMode === "director-follow" ||
      initState.cameraRigMode === "moppet-eye" ||
      initState.cameraRigMode === "free-cam"
        ? initState.cameraRigMode
        : null;
  }

  snapNextFrame(): void {
    this.cameraRig.snapNextFrame();
    this.prevControlMode = null;
  }

  getLookTarget(): { x: number; y: number; z: number } {
    return this.validationOverride
      ? {
          x: this.validationOverride.target[0],
          y: this.validationOverride.target[1],
          z: this.validationOverride.target[2],
        }
      : this.cameraRig.getLookTarget();
  }

  setValidationOverride(pose: ValidationCameraOverride | null): void {
    this.validationOverride = pose;
    if (!pose) this.subPixelNudge = { x: 0, y: 0, z: 0 };
  }

  nudgeCameraSubPixel(pixelsX: number, pixelsY: number): { dxWorld: number; dyWorld: number } {
    this.camera.getWorldDirection(this.camForward);
    this.freeCamRight.crossVectors(this.camForward, THREE.Object3D.DEFAULT_UP).normalize();
    const upVec = new THREE.Vector3().crossVectors(this.freeCamRight, this.camForward).normalize();
    const dist = this.validationOverride
      ? Math.hypot(
          this.camera.position.x - this.validationOverride.target[0],
          this.camera.position.y - this.validationOverride.target[1],
          this.camera.position.z - this.validationOverride.target[2],
        )
      : this.camera.position.distanceTo(this.controls.target);
    const viewHeightWorld = 2 * Math.max(0.5, dist) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const domEl = this.controls.domElement;
    const domH = Math.max(200, domEl ? domEl.clientHeight || 720 : 720);
    const pxToWorld = viewHeightWorld / domH;
    const dx = pixelsX * pxToWorld;
    const dy = pixelsY * pxToWorld;
    this.subPixelNudge = {
      x: this.freeCamRight.x * dx + upVec.x * dy,
      y: this.freeCamRight.y * dx + upVec.y * dy,
      z: this.freeCamRight.z * dx + upVec.z * dy,
    };
    return { dxWorld: dx, dyWorld: dy };
  }

  update(params: {
    readonly st: PlayStudioState;
    readonly dt: number;
    readonly aspect: number;
    readonly leaderWorldHeight: number;
    readonly cadShellActive: boolean;
    readonly cadCameraPreset: CadCameraPreset;
    readonly draggingModule: boolean;
    readonly pressed: ReadonlySet<string>;
    readonly worldRig: StudioWorldRigWithCinema;
  }): void {
    const { st, dt, aspect, leaderWorldHeight, cadShellActive, cadCameraPreset, draggingModule, pressed, worldRig } = params;
    if (Math.abs(this.camera.aspect - aspect) > 1e-4) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    if (this.validationOverride) {
      this.controls.enabled = false;
      this.camera.position.set(
        this.validationOverride.eye[0] + this.subPixelNudge.x,
        this.validationOverride.eye[1] + this.subPixelNudge.y,
        this.validationOverride.eye[2] + this.subPixelNudge.z,
      );
      this.camera.lookAt(
        this.validationOverride.target[0] + this.subPixelNudge.x,
        this.validationOverride.target[1] + this.subPixelNudge.y,
        this.validationOverride.target[2] + this.subPixelNudge.z,
      );
      this.camera.updateMatrixWorld();
      return;
    }

    const scriptDrivenCam =
      st.phase === "MapOverview" ||
      st.phase === "PlacePerformanceArea" ||
      st.cameraRigMode === "tabletop-overview" ||
      st.cameraRigMode === "cinema-dolly";

    if (cadShellActive && cadCameraPreset !== "free") {
      this.controls.enabled = false;
      if (cadCameraPreset === "proscenium") { this.camera.position.set(0.05, 0.92, 1.85); this.camera.lookAt(3.75, 0.2, 0.18); }
      else if (cadCameraPreset === "auditorium") { this.camera.position.set(-6.2, 2.45, 2.55); this.camera.lookAt(3.6, 0.75, 0); }
      else { this.camera.position.set(2.15, 0.36, 0.35); this.camera.lookAt(3.45, 0.22, -0.15); }
      return;
    }

    if (scriptDrivenCam) {
      this.controls.enabled = false;
      this.cameraRig.update(this.camera, st, dt, aspect, leaderWorldHeight, st.cameraRigMode, st.simTimeSec, st.fullMapTourEnabled);
      this.prevControlMode = st.cameraRigMode;
      return;
    }

    this.controls.enabled = !draggingModule;
    const isFreeCam = st.cameraRigMode === "free-cam";
    this.controls.enablePan = isFreeCam;
    const eyeY = st.cameraRigMode === "moppet-eye" ? leaderWorldHeight * 0.78 : leaderWorldHeight * 0.62;
    const curX = st.leader.x, curY = st.leader.y + eyeY, curZ = st.leader.z;

    if (this.prevControlMode !== st.cameraRigMode) {
      if (isFreeCam) {
        this.camera.getWorldDirection(this.camForward);
        this.controls.target.copy(this.camera.position).addScaledVector(this.camForward, 3.2);
        this.controls.minDistance = 0.2;
      } else {
        this.controls.minDistance = 0.7;
        this.controls.target.set(curX, curY, curZ);
        const dist = st.cameraRigMode === "moppet-eye" ? 2.2 : 3.5;
        const lift = st.cameraRigMode === "moppet-eye" ? 0.65 : 1.45;
        this.camera.position.set(
          curX - Math.sin(st.leader.facingYaw) * dist,
          curY + lift,
          curZ - Math.cos(st.leader.facingYaw) * dist,
        );
      }
      this.followTargetPrev.set(curX, curY, curZ);
      this.prevControlMode = st.cameraRigMode;
    } else if (isFreeCam) {
      const fwdIn = (pressed.has("FWD") ? 1 : 0) - (pressed.has("BACK") ? 1 : 0);
      const rightIn = (pressed.has("RIGHT") ? 1 : 0) - (pressed.has("LEFT") ? 1 : 0);
      if ((fwdIn !== 0 || rightIn !== 0) && dt > 0) {
        this.camera.getWorldDirection(this.camForward).normalize();
        this.freeCamRight.crossVectors(this.camForward, THREE.Object3D.DEFAULT_UP);
        if (this.freeCamRight.lengthSq() < 1e-4) this.freeCamRight.set(1, 0, 0);
        else this.freeCamRight.normalize();
        const mag = Math.max(1, Math.hypot(fwdIn, rightIn));
        const flySpeed = (pressed.has("SPRINT") ? 7.8 : 4.2) * dt;
        this.freeCamDelta
          .set(0, 0, 0)
          .addScaledVector(this.camForward, (fwdIn / mag) * flySpeed)
          .addScaledVector(this.freeCamRight, (rightIn / mag) * flySpeed);
        this.camera.position.add(this.freeCamDelta);
        this.controls.target.add(this.freeCamDelta);
      }
    } else {
      const dx = curX - this.followTargetPrev.x;
      const dy = curY - this.followTargetPrev.y;
      const dz = curZ - this.followTargetPrev.z;
      this.controls.target.x += dx; this.controls.target.y += dy; this.controls.target.z += dz;
      this.camera.position.x += dx; this.camera.position.y += dy; this.camera.position.z += dz;
      this.followTargetPrev.set(curX, curY, curZ);
    }

    const turnIn = (pressed.has("TURN_L") ? 1 : 0) - (pressed.has("TURN_R") ? 1 : 0);
    if (turnIn !== 0 && dt > 0) {
      const turnAngle = turnIn * dt * 2.15;
      if (isFreeCam) {
        this.freeCamDelta.subVectors(this.controls.target, this.camera.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turnAngle);
        this.controls.target.copy(this.camera.position).add(this.freeCamDelta);
      } else {
        this.freeCamDelta.subVectors(this.camera.position, this.controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turnAngle);
        this.camera.position.copy(this.controls.target).add(this.freeCamDelta);
      }
    }

    this.controls.update();
    if (!isFreeCam && isStudio404V8Location(st.locationId)) {
      this.camWallDir.subVectors(this.camera.position, this.controls.target);
      const rayDist = this.camWallDir.length();
      if (rayDist > 0.85) {
        this.camWallDir.divideScalar(rayDist);
        this.camWallRay.set(this.controls.target, this.camWallDir);
        this.camWallRay.far = rayDist;
        const hits = this.camWallRay.intersectObject(worldRig.v8RoomsStage.cardboardFrames.group, true);
        const blocker = hits.find((h) => h.distance > 0.45 && h.distance < rayDist - 0.15);
        if (blocker) {
          this.camera.position.copy(this.controls.target).addScaledVector(this.camWallDir, Math.max(0.75, blocker.distance - 0.25));
          this.controls.update();
        }
      }
    }
    this.camera.getWorldDirection(this.camForward);
    st.cameraOrbitYaw = Math.atan2(-this.camForward.x, -this.camForward.z);
  }

  dispose(): void {
    this.controls.dispose();
  }
}
