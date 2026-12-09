/**
 * Scale-Aware Multi-Floor Follow Camera, Map Overview & Stage Shot Framing Rig (`S-26` / `S-28` / `S-54`).
 *
 * Follows `threejs-camera-direction`:
 *  - Smooth position damping + `Quaternion.slerp` orientation handoffs (never raw Euler lerp)
 *  - Continuous multi-floor tracking across Studio 404 `B1` (`-0.86m`), `1F` (`0m`), Riser (`0.28m`),
 *    and `2F` (`3.48m`) without clipping into 2F catwalk beams, Control Booth roof, or rear kraft walls
 *  - Seamless transitions across Follow Camera, Map Overview (`M`), Full-Map Tour, and Wide/Medium/Close Stage shots
 *  - Tight camera-facing yaw clamping (`±0.36 rad`) for simplified default cardstock tier (`D-11`)
 */
import * as THREE from "three";
import { getMapLocation, getShowWorldForStage } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import type { CinemaCameraRigMode } from "../stage/worlds/cinemaPostPipeline3D.ts";
import { duToMeters } from "../stage/worlds/studio404DuMap.ts";
import { getStudio404TourPose } from "../stage/worlds/studio404FullMap3D.ts";
import { STUDIO_404_GEOM, studio404HeightAt } from "../stage/worlds/studio404WalkField.ts";
import { resolveStageShotEnvelope } from "./playStagePresets.ts";
import type { PlayStudioState } from "./playStudioTypes.ts";

interface V8RoomCameraEnvelope {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
  readonly distScale: number;
  readonly baseYawOffset: number;
  readonly minPitch?: number;
  readonly maxPitch?: number;
}

// Free 360° camera freedom across all connected Studio 404 rooms (zero room-box camera jail).
const V8_ROOM_CAMERA_ENVELOPES: Partial<Record<StageWorldId, V8RoomCameraEnvelope>> = {};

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
  return wrapAngle(toCamYaw + clamp(rel, -0.36, 0.36));
};

/**
 * Bi-hemisphere yaw clamp for double-sided 2K cardstock rigs (e.g. Tabby `hero_front` + `hero_back_2k`):
 *  - Front/Side hemisphere (`|rel| <= ~115°`): angles cleanly up to `±28°` (3/4 turn for Left `A` / Right `D`)
 *    so the flat cardstock NEVER turns 90° knife-edge-on (`papercraft/SKILL.md` Law 5).
 *  - Upstage/Rear hemisphere (`|rel| > ~115°`, walking `W` away from camera): flips to the rear `180° ± 24°`
 *    hemisphere so Tabby's bolted steel 180° backplate reads clearly without ever going edge-on.
 */
export const resolveDoubleSidedCardstockYaw = (
  worldFacingYaw: number,
  cameraPos: THREE.Vector3,
  entityX: number,
  entityZ: number,
): number => {
  const toCamYaw = Math.atan2(cameraPos.x - entityX, cameraPos.z - entityZ);
  const rel = wrapAngle(worldFacingYaw - toCamYaw);
  if (Math.abs(rel) > 2.0) {
    const rearCenter = wrapAngle(toCamYaw + Math.PI);
    const rearRel = wrapAngle(worldFacingYaw - rearCenter);
    return wrapAngle(rearCenter + clamp(rearRel, -0.42, 0.42));
  }
  return wrapAngle(toCamYaw + clamp(rel, -0.48, 0.48));
};

function isUnderStudio404CatwalkOrBoothRoof(x: number, z: number): boolean {
  const c = STUDIO_404_GEOM.catwalk2F;
  const b = STUDIO_404_GEOM.booth1F;
  const inRearCatwalk = x >= c.rear.minX - 0.35 && x <= c.rear.maxX + 0.35 && z >= c.rear.minZ - 0.35 && z <= c.rear.maxZ + 0.45;
  const inWestWing = x >= c.west.minX - 0.35 && x <= c.west.maxX + 0.35 && z >= c.west.minZ - 0.35 && z <= c.west.maxZ + 0.35;
  const inEastWing = x >= c.east.minX - 0.35 && x <= c.east.maxX + 0.35 && z >= c.east.minZ - 0.35 && z <= c.east.maxZ + 0.35;
  const inBoothRoof = x >= b.minX - 0.25 && x <= b.maxX + 0.25 && z >= b.minZ - 0.25 && z <= b.maxZ + 0.25;
  return inRearCatwalk || inWestWing || inEastWing || inBoothRoof;
}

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

  getLookTarget(): { readonly x: number; readonly y: number; readonly z: number } {
    return {
      x: this.lookTarget.x,
      y: this.lookTarget.y,
      z: this.lookTarget.z,
    };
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
    const isStudio404 = getShowWorldForStage(state.locationId) === "studio-404" && state.locationId === "theater";
    const v8Env = V8_ROOM_CAMERA_ENVELOPES[state.locationId];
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
      const groundY = isStudio404
        ? studio404HeightAt(d.centerX, d.centerZ, state.leader.y)
        : resolveMapWalkPosition(state.locationId, d.centerX, d.centerZ).y;
      const sinF = Math.sin(d.facingYaw);
      const cosF = Math.cos(d.facingYaw);
      this.lookTarget.set(d.centerX, groundY + env.lookOffsetY, d.centerZ);
      this.desiredPos.set(
        d.centerX + sinF * env.dist,
        groundY + env.eyeOffsetY,
        d.centerZ + cosF * env.dist,
      );
      targetFov = env.fovDeg;
    } else if (state.phase === "Performing" && state.activeStageId && state.rehearsingSong) {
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
    } else if (rigMode === "tabletop-overview" && state.locationId === "winter-farm") {
      // Old MacDonald's Winter Farm (`farm-du-map.json`, ~66m x 46m valley): frame the whole architectural valley
      const spanX = loc.walkBounds.maxX - loc.walkBounds.minX;
      const spanZ = loc.walkBounds.maxZ - loc.walkBounds.minZ;
      const span = Math.max(spanX / Math.max(0.6, aspect), spanZ);
      const cx = (loc.walkBounds.minX + loc.walkBounds.maxX) * 0.5;
      const cz = (loc.walkBounds.minZ + loc.walkBounds.maxZ) * 0.5;
      const orbitYaw = state.cameraOrbitYaw * 0.45;
      this.lookTarget.set(cx, 0.8, cz - 1.5);
      this.desiredPos.set(
        cx + Math.sin(orbitYaw) * span * 0.28 * state.cameraZoom,
        clamp(span * 0.66 * state.cameraZoom, 18, 56),
        cz + Math.cos(orbitYaw) * span * 0.58 * state.cameraZoom,
      );
      targetFov = 40;
    } else if (rigMode === "tabletop-overview") {
      const cx = (loc.walkBounds.minX + loc.walkBounds.maxX) * 0.5;
      const cz = (loc.walkBounds.minZ + loc.walkBounds.maxZ) * 0.5;
      const orbitYaw = state.cameraOrbitYaw * 0.45;
      const isMapHub = state.locationId === "s404-habitat-map";
      const isV8Theater = state.locationId === "theater";
      this.lookTarget.set(cx, isMapHub ? 0.25 : 0.35, cz - (isMapHub ? 0.45 : isV8Theater ? 0.3 : 0.65));
      this.desiredPos.set(
        cx + Math.sin(orbitYaw) * (isMapHub ? 2.6 : 2.4) * state.cameraZoom,
        clamp((isMapHub ? 7.6 : isV8Theater ? 6.4 : 6.2) * state.cameraZoom, 3.8, 12.0),
        cz + Math.cos(orbitYaw) * (isMapHub ? 7.2 : isV8Theater ? 6.4 : 5.6) * state.cameraZoom,
      );
      targetFov = isMapHub ? 36 : isV8Theater ? 46 : 38;
    } else if (rigMode === "cinema-dolly") {
      if (fullMapTourEnabled && state.locationId === "theater") {
        // S-52 / S-54 Full-Map 15-Space Travelling Tour across B1 / 1F / 2F (zero pillar clipping!)
        const tourPose = getStudio404TourPose((timeSec * 0.045) % 1);
        this.lookTarget.set(tourPose.lookAt[0], tourPose.lookAt[1], tourPose.lookAt[2]);
        this.desiredPos.set(tourPose.pos[0], tourPose.pos[1], tourPose.pos[2]);
        targetFov = 40;
      } else if (v8Env) {
        const dollySpeed = fullMapTourEnabled ? 0.38 : 0.24;
        const dollyT = timeSec * dollySpeed + state.cameraOrbitYaw * 0.5;
        const dollyAngle = v8Env.baseYawOffset + Math.sin(dollyT) * 0.48;
        const dollyDist = 2.45 * v8Env.distScale * state.cameraZoom;
        const rawX = state.leader.x + Math.sin(dollyAngle) * dollyDist;
        const rawZ = state.leader.z + Math.cos(dollyAngle) * dollyDist;
        const rawY = state.leader.y + 1.15 + Math.sin(dollyT * 1.3) * 0.12;
        this.lookTarget.set(state.leader.x, state.leader.y + 0.65, state.leader.z);
        this.desiredPos.set(
          clamp(rawX, v8Env.minX, v8Env.maxX),
          clamp(rawY, v8Env.minY, v8Env.maxY),
          clamp(rawZ, v8Env.minZ, v8Env.maxZ),
        );
        targetFov = aspect < 1 ? 50 : 38;
      } else {
        const dollySpeed = fullMapTourEnabled ? 0.38 : 0.24;
        const dollyT = timeSec * dollySpeed + state.cameraOrbitYaw * 0.5;
        const isMapHub = state.locationId === "s404-habitat-map";
        const dollyX = isMapHub ? Math.sin(dollyT) * 2.35 : Math.sin(dollyT) * 3.1;
        const dollyZ = (isMapHub ? Math.max(2.35, state.leader.z + 1.85) : 2.65) + Math.cos(dollyT * 0.7) * 0.45;
        const dollyY = (isMapHub ? 1.25 : 0.92) + Math.sin(dollyT * 1.3) * 0.14;
        this.lookTarget.set(
          isMapHub ? state.leader.x * 0.65 : dollyX * 0.22,
          isMapHub ? 1.05 : 1.05,
          isMapHub ? Math.min(0.65, state.leader.z * 0.55) : -1.35,
        );
        this.desiredPos.set(dollyX, dollyY, dollyZ);
        targetFov = aspect < 1 ? 50 : 36;
      }
    } else if (rigMode === "moppet-eye") {
      // Proof_05_MoppetEye: 60 DU (6.0 inches) off active floor deck, 50mm lens (~27 deg FOV)
      const eyeBaseY = Number.isFinite(state.leader.y) ? state.leader.y : 0;
      const inB1Moppet = isStudio404 && eyeBaseY < -0.35 && state.leader.z < 2.45;
      if (inB1Moppet) {
        // Sub-stage B1 cutaway clearance: keep camera above the y=0 stage deck looking into the open pit
        const camX = clamp(state.leader.x - 0.65 + Math.sin(state.cameraOrbitYaw * 0.35) * 0.25, -3.5, 4.8);
        const camZ = clamp(state.leader.z + 1.45, -2.5, 2.2);
        this.lookTarget.set(state.leader.x, eyeBaseY + 0.38, state.leader.z - 0.25);
        this.desiredPos.set(camX, Math.max(eyeBaseY + duToMeters(60), 0.45), camZ);
      } else if (state.locationId === "s404-habitat-map") {
        // Close-up Moppet eye-level framing inside stage apron (eyes at ~1.32m height, clear of South Doors at z=2.46)
        const camX = clamp(state.leader.x - 0.78 + Math.sin(state.cameraOrbitYaw * 0.45) * 0.4, -2.75, 2.75);
        const camZ = clamp(state.leader.z + 1.65 * state.cameraZoom, 0.2, 2.38);
        this.lookTarget.set(state.leader.x, eyeBaseY + 1.15, state.leader.z - 0.08);
        this.desiredPos.set(camX, eyeBaseY + 1.32, camZ);
        targetFov = aspect < 1 ? 56 : 42;
      } else if (v8Env) {
        const yaw = v8Env.baseYawOffset + state.cameraOrbitYaw * 0.35;
        const rawCamX = state.leader.x + Math.sin(yaw) * 1.45;
        const rawCamZ = state.leader.z + Math.cos(yaw) * 1.45;
        this.lookTarget.set(state.leader.x, eyeBaseY + duToMeters(95), state.leader.z);
        this.desiredPos.set(
          clamp(rawCamX, v8Env.minX, v8Env.maxX),
          clamp(eyeBaseY + duToMeters(60), v8Env.minY - 0.5, v8Env.maxY),
          clamp(rawCamZ, v8Env.minZ, v8Env.maxZ),
        );
      } else {
        const rawCamX = state.leader.x - 1.15 + Math.sin(state.cameraOrbitYaw * 0.35) * 0.25;
        const rawCamZ = Math.max(duToMeters(520), state.leader.z + 1.25);
        const camX = isStudio404 ? clamp(rawCamX, -5.95, 5.95) : rawCamX;
        const camZ = isStudio404 ? clamp(rawCamZ, -3.95, 13.0) : rawCamZ;
        this.lookTarget.set(0.05, eyeBaseY + duToMeters(110), duToMeters(-240));
        this.desiredPos.set(camX, eyeBaseY + duToMeters(60), camZ);
      }
      targetFov = state.locationId === "s404-habitat-map" ? 42 : 27;
    } else {
      // Multi-floor scale-aware Director follow camera (`B1 -0.86m`, `1F 0m`, Riser `0.28m`, `2F 3.48m`)
      const leaderY = Number.isFinite(state.leader.y) ? state.leader.y : 0;
      const inB1 = isStudio404 && leaderY < -0.35 && state.leader.z < 2.45;
      const on2F = isStudio404 && leaderY >= 1.85;

      const baseDistRaw = Math.max(4.65, subjH * 5.45) * state.cameraZoom;
      const baseDist = v8Env
        ? baseDistRaw * v8Env.distScale
        : inB1
          ? baseDistRaw * 0.64
          : on2F
            ? baseDistRaw * 0.88
            : baseDistRaw;
      const pitch = v8Env
        ? clamp(state.cameraOrbitPitch, v8Env.minPitch ?? 0.16, v8Env.maxPitch ?? 0.44)
        : inB1
          ? clamp(state.cameraOrbitPitch, 0.16, 0.34)
          : on2F
            ? clamp(state.cameraOrbitPitch, 0.18, 0.44)
            : state.cameraOrbitPitch;

      const horizDist = Math.cos(pitch) * baseDist;
      const vertHeight = Math.sin(pitch) * baseDist + subjH * (inB1 ? 0.62 : 0.96);
      const yaw = (v8Env?.baseYawOffset ?? 0) + state.cameraOrbitYaw;

      const lagX = -state.leader.vx * 0.08;
      const lagZ = -state.leader.vz * 0.08;
      this.lookTarget.set(state.leader.x, leaderY + subjH * (inB1 ? 0.68 : 0.92), state.leader.z);

      const rawCamX = state.leader.x + Math.sin(yaw) * horizDist + lagX;
      const rawCamZ = state.leader.z + Math.cos(yaw) * horizDist + lagZ;

      // Allow 360° camera rotation around corners and through open doorways across all Studio 404 rooms
      const clampedCamX = rawCamX;
      const clampedCamZ = rawCamZ;

      const groundYAtCam = isStudio404
        ? studio404HeightAt(clampedCamX, clampedCamZ, leaderY)
        : resolveMapWalkPosition(state.locationId, clampedCamX, clampedCamZ).y;
      const minCamY =
        isStudio404 && !inB1 ? Math.max(groundYAtCam, leaderY) + 0.45 : Math.min(groundYAtCam, leaderY) + 0.55;
      let camY = Math.max(minCamY, leaderY + vertHeight);

      if (on2F) {
        camY = clamp(camY, leaderY + 0.85, 6.4);
      } else if (inB1) {
        camY = clamp(leaderY + vertHeight, 0.45, 2.2);
      }

      this.desiredPos.set(clampedCamX, camY, clampedCamZ);
      targetFov = inB1 ? 44 : 42;
    }

    if (aspect < 0.85) {
      targetFov = clamp(targetFov * 1.25, targetFov, 60);
    }

    this.lookMatrix.lookAt(this.desiredPos, this.lookTarget, THREE.Object3D.DEFAULT_UP);
    this.desiredQuat.setFromRotationMatrix(this.lookMatrix);

    if (!this.initialized) {
      this.curPos.copy(this.desiredPos);
      this.curQuat.copy(this.desiredQuat);
      camera.fov = targetFov;
      this.initialized = true;
    } else {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
      const posBlend = 1 - Math.exp(-8.5 * safeDt);
      const rotBlend = 1 - Math.exp(-10.5 * safeDt);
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
