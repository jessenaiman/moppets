/**
 * Pure 60 Hz continuous locomotion stepper (`stepPlayStudioSimulation`):
 * camera-relative XZ movement, continuous v8-rooms navmesh grounding, and NPC actor AI step.
 */
import { validateStagePlacementOnMap } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import { getStudio404V8RoomSpec } from "../stage/worlds/v8RoomRegistry.ts";
import { stepPlayActorsAI } from "./playActorAI.ts";
import { clamp, wrapAngle } from "./playStagePlacementCommands.ts";
import type { PlayStudioState } from "./playStudioTypes.ts";

const lerpAngle = (from: number, to: number, alpha: number): number =>
  wrapAngle(from + wrapAngle(to - from) * clamp(alpha, 0, 1));

export const stepPlayStudioSimulation = (state: PlayStudioState, rawDt: number): void => {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
  if (dt <= 0) return;

  state.simTimeSec += dt;
  state.portalCooldownSec = Math.max(0, state.portalCooldownSec - dt);

  const f = state.moveInput.forward;
  const r = state.moveInput.right;
  const inputMag = Math.hypot(f, r);
  const maxSpeed = state.moveInput.sprint ? 4.4 : 2.85;

  let wishX = 0;
  let wishZ = 0;
  const manualWalkActive = state.phase !== "MapOverview" && state.cameraRigMode !== "free-cam";

  if (inputMag > 0.02 && manualWalkActive) {
    const nf = f / Math.max(1, inputMag);
    const nr = r / Math.max(1, inputMag);
    const camYaw = state.cameraOrbitYaw;
    wishX = (-Math.sin(camYaw) * nf + Math.cos(camYaw) * nr) * maxSpeed;
    wishZ = (-Math.cos(camYaw) * nf - Math.sin(camYaw) * nr) * maxSpeed;
  } else if (state.leader.waypoint && manualWalkActive) {
    const dx = state.leader.waypoint.x - state.leader.x;
    const dz = state.leader.waypoint.z - state.leader.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.14) {
      state.leader.waypoint = null;
    } else {
      const slow = clamp(dist / 0.85, 0.28, 1);
      wishX = (dx / dist) * maxSpeed * slow;
      wishZ = (dz / dist) * maxSpeed * slow;
    }
  }

  const alpha = 1 - Math.exp(-11.5 * dt);
  state.leader.vx += (wishX - state.leader.vx) * alpha;
  state.leader.vz += (wishZ - state.leader.vz) * alpha;

  const prevX = state.leader.x;
  const prevZ = state.leader.z;
  const grounded = resolveMapWalkPosition(
    state.locationId,
    prevX + state.leader.vx * dt,
    prevZ + state.leader.vz * dt,
    { currentY: state.leader.y },
  );
  if (
    grounded.resolvedWorldId &&
    grounded.resolvedWorldId !== state.locationId &&
    getStudio404V8RoomSpec(state.locationId) &&
    getStudio404V8RoomSpec(grounded.resolvedWorldId)
  ) {
    state.locationId = grounded.resolvedWorldId;
  }

  const actualDx = grounded.x - prevX;
  const actualDz = grounded.z - prevZ;
  const planarDist = Math.hypot(actualDx, actualDz);
  state.leader.x = grounded.x;
  state.leader.y += (grounded.y - state.leader.y) * Math.min(1, dt * 16);
  state.leader.z = grounded.z;
  state.leader.speed = planarDist / dt;

  // Lock stride phase strictly to ground displacement (zero foot-sliding)
  if (planarDist > 0.0004) {
    state.leader.stridePhase = (state.leader.stridePhase + planarDist * 2.85) % (Math.PI * 2);
    const targetYaw = Math.atan2(actualDx, actualDz);
    const yawDiff = wrapAngle(targetYaw - state.leader.facingYaw);
    state.leader.facingYaw = lerpAngle(state.leader.facingYaw, targetYaw, 1 - Math.exp(-12 * dt));
    state.leader.bankRad += (clamp(-yawDiff * 0.16, -0.14, 0.14) - state.leader.bankRad) * Math.min(1, dt * 10);
  } else {
    state.leader.bankRad *= Math.max(0, 1 - dt * 10);
    if (state.phase === "Performing" && state.activeStageId && !state.leader.waypoint) {
      const activeStage = state.savedStages.find((s) => s.id === state.activeStageId);
      if (activeStage) {
        const inwardOffset = state.leader.x < activeStage.centerX ? 0.34 : -0.34;
        state.leader.facingYaw = lerpAngle(
          state.leader.facingYaw,
          wrapAngle(activeStage.facingYaw + inwardOffset),
          1 - Math.exp(-8 * dt),
        );
      }
    }
  }

  if (state.phase === "PlacePerformanceArea" && state.placementDraft && planarDist > 0.001) {
    state.placementDraft.centerX = state.leader.x + Math.sin(state.leader.facingYaw) * 2.15;
    state.placementDraft.centerZ = state.leader.z + Math.cos(state.leader.facingYaw) * 2.15;
    const check = validateStagePlacementOnMap(
      state.locationId,
      state.placementDraft.centerX,
      state.placementDraft.centerZ,
      state.placementDraft.radius,
    );
    state.placementDraft.valid = check.valid;
    state.placementDraft.invalidReason = check.reason;
  }

  stepPlayActorsAI(state, dt);
};
