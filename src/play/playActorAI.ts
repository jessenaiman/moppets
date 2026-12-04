/**
 * Autonomous On-Set Actor AI (`S-27` / `D-16` / `docs/world-bible.md`).
 *
 * Pure framework-free finite-state machine for Studio 404 stage/film actors:
 *  - States: `IdleOnSet`, `FollowDirector`, `WalkToMark`, `HoldMark`, `PerformScene`, `ReactCue`
 *  - Collision-free separation & obstacle avoidance (`resolveStageCollisions`, `resolveMapWalkPosition`)
 *  - Velocity-locked stride phase (zero foot-sliding / moonwalking when stationary)
 *  - Canonical Studio 404 cast personality traits:
 *      * Tracker & Hertz stay paired loosely as the AV unit
 *      * Clank moves with a slight relaxed beat lag
 *      * Cue snaps crisply onto blocking marks & checks camera/stage axes
 *      * Watt gravitates slightly toward rig/power props when trailing
 */
import { getMapLocation } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition, resolveStageCollisions } from "../stage/stageSurface.ts";
import type { PlayActorRuntimeState, PlayStudioState } from "./playStudioTypes.ts";

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const wrapAngle = (rad: number): number => {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const lerpAngle = (from: number, to: number, alpha: number): number =>
  wrapAngle(from + wrapAngle(to - from) * clamp(alpha, 0, 1));

const resolveActorTargetXZ = (
  state: PlayStudioState,
  actor: PlayActorRuntimeState,
  index: number,
): { readonly x: number; readonly z: number; readonly arrivalRadius: number; readonly desiredYaw: number | null } => {
  if (actor.assignedMark && (state.followMode === "marks" || state.activeStageId !== null)) {
    return {
      x: actor.assignedMark.x,
      z: actor.assignedMark.z,
      arrivalRadius: 0.06,
      desiredYaw: actor.assignedMark.facingYaw,
    };
  }

  if (state.followMode === "hold") {
    return {
      x: actor.x,
      z: actor.z,
      arrivalRadius: 0.04,
      desiredYaw: Math.atan2(state.leader.x - actor.x, state.leader.z - actor.z),
    };
  }

  // Canonical Studio 404 AV pair: Hertz stays loosely paired near Tracker when scouting
  if (actor.castId === "hertz") {
    const tracker = state.actors.find((a) => a.castId === "tracker");
    if (tracker) {
      return {
        x: tracker.x + 1.05,
        z: tracker.z - 0.25,
        arrivalRadius: 0.24,
        desiredYaw: null,
      };
    }
  }

  const row = Math.floor(index / 3);
  const col = (index % 3) - 1;
  const trailDist = 1.35 + row * 0.92 + (actor.castId === "clank" ? 0.36 : 0);
  const lateral = col * 0.96;
  const sinY = Math.sin(state.leader.facingYaw);
  const cosY = Math.cos(state.leader.facingYaw);
  let tx = state.leader.x - sinY * trailDist + cosY * lateral;
  let tz = state.leader.z - cosY * trailDist - sinY * lateral;

  // World Bible trait: Watt gravitates slightly toward the nearest power/rack rig prop
  if (actor.castId === "watt") {
    const loc = getMapLocation(state.locationId);
    const circleObs = loc.obstacles.find((o) => o.kind === "circle");
    if (circleObs && circleObs.kind === "circle") {
      const toRackX = circleObs.x - tx;
      const toRackZ = circleObs.z - tz;
      const rackDist = Math.hypot(toRackX, toRackZ);
      if (rackDist > circleObs.radius + 0.85 && rackDist < 5.5) {
        tx += (toRackX / rackDist) * 0.38;
        tz += (toRackZ / rackDist) * 0.38;
      }
    }
  }

  return {
    x: tx,
    z: tz,
    arrivalRadius: 0.32,
    desiredYaw: null,
  };
};

export const stepPlayActorsAI = (state: PlayStudioState, dt: number): void => {
  if (state.actors.length === 0) return;

  const cueFocus =
    state.simTimeSec < state.leader.cueUntilSec
      ? { x: state.leader.x, z: state.leader.z }
      : (() => {
          const voicing = state.actors.find((a) => state.simTimeSec < a.cueUntilSec);
          return voicing ? { x: voicing.x, z: voicing.z } : { x: state.leader.x, z: state.leader.z };
        })();

  const desiredPositions = state.actors.map((actor, idx) => {
    const target = resolveActorTargetXZ(state, actor, idx);
    const dx = target.x - actor.x;
    const dz = target.z - actor.z;
    const dist = Math.hypot(dx, dz);

    // Clank has relaxed beat lag; Cue snaps crisply onto blocking marks (`docs/world-bible.md`)
    const maxSpeed = actor.castId === "clank" ? 2.4 : actor.castId === "cue" ? 3.2 : 2.85;
    const accelRate = actor.castId === "clank" ? 6.0 : actor.castId === "cue" ? 11.8 : 9.5;

    let wishVx = 0;
    let wishVz = 0;
    if (dist > target.arrivalRadius) {
      const ramp = clamp((dist - target.arrivalRadius) / 0.85, 0.22, 1.0);
      wishVx = (dx / dist) * maxSpeed * ramp;
      wishVz = (dz / dist) * maxSpeed * ramp;
    }

    if (state.followMode === "hold") {
      actor.vx = 0;
      actor.vz = 0;
    } else {
      const blend = 1 - Math.exp(-accelRate * dt);
      actor.vx += (wishVx - actor.vx) * blend;
      actor.vz += (wishVz - actor.vz) * blend;
      if (dist <= target.arrivalRadius && Math.hypot(actor.vx, actor.vz) < 0.04) {
        actor.vx = 0;
        actor.vz = 0;
      }
    }

    return {
      x: actor.x + actor.vx * dt,
      z: actor.z + actor.vz * dt,
      onRiser: false,
      target,
    };
  });

  const separated = resolveStageCollisions(
    desiredPositions.map((p) => ({ x: p.x, z: p.z, onRiser: p.onRiser })),
    {
      worldId: state.locationId,
      showRiser: state.locationId === "theater" || state.locationId === "s404-crt-riser",
      riserWidth: 4.8,
      mapMode: true,
    },
  );

  for (let i = 0; i < state.actors.length; i++) {
    const actor = state.actors[i]!;
    const sep = separated[i]!;
    const meta = desiredPositions[i]!;
    const grounded = resolveMapWalkPosition(state.locationId, sep.x, sep.z);

    const stepDx = grounded.x - actor.x;
    const stepDz = grounded.z - actor.z;
    const stepDist = Math.hypot(stepDx, stepDz);

    actor.x = grounded.x;
    actor.y += (grounded.y - actor.y) * Math.min(1, dt * 15);
    actor.z = grounded.z;

    if (stepDist > 0.0005) {
      actor.speed = stepDist / dt;
      actor.stridePhase = (actor.stridePhase + stepDist * 2.95) % (Math.PI * 2);
    } else {
      actor.speed = 0;
    }

    if (state.simTimeSec < actor.cueUntilSec) {
      actor.actorState = "ReactCue";
      actor.mood = "performing";
    } else if (actor.assignedMark && (state.followMode === "marks" || state.activeStageId !== null)) {
      const markDist = Math.hypot(actor.assignedMark.x - actor.x, actor.assignedMark.z - actor.z);
      actor.actorState = markDist > 0.22 ? "WalkToMark" : state.phase === "Performing" ? "PerformScene" : "HoldMark";
      actor.mood =
        actor.actorState === "PerformScene"
          ? "performing"
          : actor.traitBias === "mark-snap" && actor.actorState === "HoldMark"
            ? "checking-mark"
            : "focused";
    } else if (state.followMode === "hold") {
      actor.actorState = "HoldMark";
      actor.mood = actor.traitBias === "mark-snap" ? "checking-mark" : "focused";
    } else {
      actor.actorState = stepDist > 0.003 ? "FollowDirector" : "IdleOnSet";
      actor.mood =
        actor.actorState === "IdleOnSet" && Math.sin(state.simTimeSec * 0.75 + i * 1.9) > 0.35
          ? "humming"
          : "focused";
    }

    if (stepDist > 0.003) {
      actor.facingYaw = lerpAngle(actor.facingYaw, Math.atan2(stepDx, stepDz), 1 - Math.exp(-10 * dt));
      actor.headLookYaw *= Math.max(0, 1 - dt * 8);
    } else if (meta.target.desiredYaw !== null) {
      actor.facingYaw = lerpAngle(actor.facingYaw, meta.target.desiredYaw, 1 - Math.exp(-9 * dt));
      const glanceBias = actor.castId === "cue" ? Math.sin(state.simTimeSec * 1.7) * 0.14 : 0;
      const toFocus = wrapAngle(Math.atan2(cueFocus.x - actor.x, cueFocus.z - actor.z) - actor.facingYaw);
      actor.headLookYaw += (clamp(toFocus * 0.32 + glanceBias, -0.4, 0.4) - actor.headLookYaw) * Math.min(1, dt * 6);
    } else {
      actor.facingYaw = lerpAngle(actor.facingYaw, Math.atan2(cueFocus.x - actor.x, cueFocus.z - actor.z), 1 - Math.exp(-5 * dt));
    }
  }
};
