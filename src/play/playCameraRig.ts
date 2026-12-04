/**
 * Scale-Aware Follow Camera, Map Overview & Stage Shot Framing Rig (`S-26` / `S-28`).
 *
 * Follows `threejs-camera-direction`:
 *  - Smooth position damping + `Quaternion.slerp` orientation handoffs (never raw Euler lerp)
 *  - Ground & walkable-bound collision clamping so the follow camera never clips into walls/floors
 *  - Seamless transitions across Follow Camera, Map Overview (`M`), and Wide/Medium/Close Stage shots (`D-17`)
 *  - Smooth camera-facing yaw clamping (`±0.44 rad`) for simplified default cardstock tier (`D-11`)
 */
import * as THREE from "three";
import { getMapLocation, getShowWorldForStage } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { CinemaCameraRigMode } from "../stage/worlds/cinemaPostPipeline3D.ts";
import { duToMeters } from "../stage/worlds/studio404DuMap.ts";
import { getStudio404TourPose } from "../stage/worlds/studio404FullMap3D.ts";
import { resolveStageShotEnvelope } from "./playStagePresets.ts";
import type { PlayStudioState } from "./playStudioTypes.ts";

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const wrapAngle = (rad: number): number => {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/**
 * Clamps a performer's display yaw smoothly relative to the active camera yaw when rendering
 * on the simplified default 2.5D cardstock tier (`D-11`) so orbiting never turns cards edge-on.
 */
export const resolveDisplayYawForRigMode = (
  worldFacingYaw: number,
  cameraPos: THREE.Vector3,
  entityX: number,
  entityZ: number,
  simplifiedDefaultTier: boolean,
): number => {
  if (!simplifiedDefaultTier) return worldFacingYaw;
  const toCamYaw = Math.atan2(cameraPos.x - entityX, cameraPos.z - entityZ);
  const rel = wrapAngle(worldFacingYaw - toCamYaw);
  return wrapAngle(toCamYaw + clamp(rel, -0.44, 0.44));
};

export class PlayCameraRig {
  private readonly curPos = new THREE.Vector3(0, 2.8, 6.8);
  private readonly curQuat = new THREE.Quaternion();
  private readonly desiredPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly lookMatrix = new THREE.Matrix4();
  private readonly desiredQuat = new THREE.Quaternion();
  private lastFov = -1;
  private lastAspect = -1;
  private initialized = false;

  snapNextFrame(): void {
    this.initialized = false;
  }

  update(
    camera: THREE.PerspectiveCamera,
    state: PlayStudioState,
    dt: number,
    aspect: number,
    subjectWorldHeight = 1.0,
    rigMode: CinemaCameraRigMode = "director-follow",
    timeSec = 0,
    fullMapTourEnabled = false,
  ): void {
    const loc = getMapLocation(state.locationId);
    const subjH = clamp(subjectWorldHeight, 0.55, 2.4);
    let targetFov = 38;

    if (state.phase === "MapOverview") {
      const cx = (loc.walkBounds.minX + loc.walkBounds.maxX) * 0.5;
      const cz = (loc.walkBounds.minZ + loc.walkBounds.maxZ) * 0.5;
      const spanX = loc.walkBounds.maxX - loc.walkBounds.minX;
      const spanZ = loc.walkBounds.maxZ - loc.walkBounds.minZ;
      const span = Math.max(spanX / Math.max(0.6, aspect), spanZ);
      this.lookTarget.set(cx, 0.25, cz - 0.35);
      this.desiredPos.set(cx, Math.max(8.2, span * 0.88), cz + Math.max(4.6, span * 0.56));
      targetFov = 40;
    } else if (state.phase === "PlacePerformanceArea" && state.placementDraft) {
      const d = state.placementDraft;
      const env = resolveStageShotEnvelope(d.shotPreset, d.radius);
      const ground = resolveMapWalkPosition(state.locationId, d.centerX, d.centerZ);
      const sinF = Math.sin(d.facingYaw);
      const cosF = Math.cos(d.facingYaw);
      this.lookTarget.set(d.centerX, ground.y + env.lookOffsetY, d.centerZ);
      this.desiredPos.set(
        d.centerX + sinF * env.dist,
        ground.y + env.eyeOffsetY,
        d.centerZ + cosF * env.dist,
      );
      targetFov = env.fovDeg;
    } else if (state.phase === "Performing" && state.activeStageId) {
      const activeStage = state.savedStages.find((s) => s.id === state.activeStageId);
      if (activeStage) {
        const env = resolveStageShotEnvelope(activeStage.shotPreset, activeStage.radius);
        const yaw = activeStage.facingYaw + state.cameraOrbitYaw * 0.35;
        this.lookTarget.set(activeStage.centerX, activeStage.centerY + env.lookOffsetY, activeStage.centerZ);
        this.desiredPos.set(
          activeStage.centerX + Math.sin(yaw) * env.dist * state.cameraZoom,
          activeStage.centerY + env.eyeOffsetY,
          activeStage.centerZ + Math.cos(yaw) * env.dist * state.cameraZoom,
        );
        targetFov = env.fovDeg;
      }
    } else if (rigMode === "tabletop-overview") {
      // Elevated pop-up studio desk overview for arranging movable locations across the soundstage
      const cx = (loc.walkBounds.minX + loc.walkBounds.maxX) * 0.5;
      const cz = (loc.walkBounds.minZ + loc.walkBounds.maxZ) * 0.5;
      const orbitYaw = state.cameraOrbitYaw * 0.45;
      this.lookTarget.set(cx, 0.35, cz - 0.65);
      this.desiredPos.set(
        cx + Math.sin(orbitYaw) * 2.4 * state.cameraZoom,
        clamp(6.2 * state.cameraZoom, 3.8, 10.5),
        cz + Math.cos(orbitYaw) * 5.6 * state.cameraZoom,
      );
      targetFov = 38;
    } else if (rigMode === "cinema-dolly") {
      if (fullMapTourEnabled && getShowWorldForStage(state.locationId) === "studio-404") {
        // S-52 Full-Map Travelling Tour across LOC-06 -> LOC-05 -> ACT-02 -> LOC-01 -> LOC-02 -> ACT-03 -> LOC-10
        const tourPose = getStudio404TourPose((timeSec * 0.045) % 1);
        this.lookTarget.set(tourPose.lookAt[0], tourPose.lookAt[1], tourPose.lookAt[2]);
        this.desiredPos.set(tourPose.pos[0], tourPose.pos[1], tourPose.pos[2]);
        targetFov = 40;
      } else {
        // Low eye-level slow travelling dolly/crane shot through 2D cardboard backdrops & 3D models
        const dollyT = timeSec * 0.24;
        const dollyX = Math.sin(dollyT) * 3.1;
        const dollyZ = 2.65 + Math.cos(dollyT * 0.7) * 0.65;
        const dollyY = 0.92 + Math.sin(dollyT * 1.3) * 0.14;
        this.lookTarget.set(dollyX * 0.25, 1.05, -1.35);
        this.desiredPos.set(dollyX, dollyY, dollyZ);
        targetFov = 36;
      }
    } else if (rigMode === "moppet-eye") {
      // Proof_05_MoppetEye: 60 DU (6.0 inches) off timber planks, 50mm lens (~27 deg vertical FOV),
      // offset clear of the Director cutout so footlights, floor-pocket lids, and stage read cleanly.
      const camX = state.leader.x - 1.15 + Math.sin(state.cameraOrbitYaw * 0.35) * 0.25;
      const camZ = Math.max(duToMeters(520), state.leader.z + 1.25);
      this.lookTarget.set(0.05, duToMeters(110), duToMeters(-240));
      this.desiredPos.set(camX, duToMeters(60), camZ);
      targetFov = 27;
    } else {
      // Scale-aware third-person Follow Camera derived from subject height (`threejs-camera-direction`)
      // Pulled back slightly with wider cinema framing so CH 04, mic stand, and upper CRT monitors stay unclipped.
      const baseDist = Math.max(4.65, subjH * 5.45) * state.cameraZoom;
      const pitch = state.cameraOrbitPitch;
      const horizDist = Math.cos(pitch) * baseDist;
      const vertHeight = Math.sin(pitch) * baseDist + subjH * 0.96;
      const yaw = state.cameraOrbitYaw;

      const lagX = -state.leader.vx * 0.08;
      const lagZ = -state.leader.vz * 0.08;
      this.lookTarget.set(state.leader.x, state.leader.y + subjH * 0.92, state.leader.z);

      const rawCamX = state.leader.x + Math.sin(yaw) * horizDist + lagX;
      const rawCamZ = state.leader.z + Math.cos(yaw) * horizDist + lagZ;
      // Clamp camera inside padded room envelope & above ground so it never clips walls/floors
      const clampedCamX = clamp(rawCamX, loc.walkBounds.minX - 1.75, loc.walkBounds.maxX + 1.75);
      const clampedCamZ = clamp(rawCamZ, loc.walkBounds.minZ - 1.75, loc.walkBounds.maxZ + 3.4);
      const groundAtCam = resolveMapWalkPosition(state.locationId, clampedCamX, clampedCamZ);
      const minCamY = groundAtCam.y + 0.55;

      this.desiredPos.set(clampedCamX, Math.max(minCamY, state.leader.y + vertHeight), clampedCamZ);
      targetFov = 42;
    }

    this.lookMatrix.lookAt(this.desiredPos, this.lookTarget, THREE.Object3D.DEFAULT_UP);
    this.desiredQuat.setFromRotationMatrix(this.lookMatrix);

    if (!this.initialized) {
      this.curPos.copy(this.desiredPos);
      this.curQuat.copy(this.desiredQuat);
      camera.fov = targetFov;
      this.initialized = true;
    } else {
      const posBlend = 1 - Math.exp(-8.5 * dt);
      const rotBlend = 1 - Math.exp(-10.5 * dt);
      this.curPos.lerp(this.desiredPos, posBlend);
      this.curQuat.slerp(this.desiredQuat, rotBlend);
      camera.fov += (targetFov - camera.fov) * posBlend;
    }

    const safeAspect = Math.max(0.3, aspect);
    camera.position.copy(this.curPos);
    camera.quaternion.copy(this.curQuat);
    if (Math.abs(camera.fov - this.lastFov) > 1e-4 || Math.abs(safeAspect - this.lastAspect) > 1e-4) {
      camera.aspect = safeAspect;
      camera.updateProjectionMatrix();
      this.lastFov = camera.fov;
      this.lastAspect = safeAspect;
    }
    camera.updateMatrixWorld();
  }
}
