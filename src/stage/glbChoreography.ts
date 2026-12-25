import * as THREE from "three";
import type { RideContext, RiderPose } from "./cardboardHorseBg.ts";
import { resolveAutoClip } from "./clipAliases.ts";
import type { GlbActorInstance } from "./glbCastLoader.ts";
import { getMotionProfile } from "./motionProfiles.ts";
import { clampDt, expLerp, FlapSpring } from "./paperCraft.ts";
import type { StandeeSharedTextures } from "./performerStandee.ts";
import type { BlockingSample } from "./stageBlocking.ts";
import type { StageTextureRegistry } from "./stageTextures.ts";
import { computeWagonRiderTarget, WAGON_MAX_YAW } from "./wagonBlocking.ts";

export interface GlbPerformerHandle {
  readonly id: string;
  readonly group: THREE.Group;
  readonly clipNames: readonly string[];
  readonly step: (
    timeSec: number, dt: number, rms: number, singing: boolean, ctx: RideContext,
    directive?: string, override?: string, ride?: RiderPose, focusX?: number, blocking?: BlockingSample,
  ) => void;
  readonly getPoseState?: () => { readonly yaw: number; readonly clip: string };
  readonly resetPose?: () => void;
  readonly setShadowTint: (hex: string) => void;
  readonly setRiding: (riding: boolean) => void;
  readonly dispose: () => void;
}

const STEP_HZ = 12; // 24 fps twos (stop-motion cadence from wattAnimations.ts)
const STEP_DT = 1 / STEP_HZ;
const FADE_SEC = 0.18;

function addGlbFloorRings(
  group: THREE.Group,
  reg: StageTextureRegistry,
  shared: StandeeSharedTextures,
  accent: string,
): { shadow: THREE.Mesh; spot: THREE.Mesh; beam: THREE.Mesh; shadowMat: THREE.MeshBasicMaterial; spotMat: THREE.MeshBasicMaterial; beamMat: THREE.MeshBasicMaterial } {
  const shadowMat = reg.track(new THREE.MeshBasicMaterial({ map: shared.contactShadow, color: "#28150b", transparent: true, opacity: 0.68, depthWrite: false }));
  const shadow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.12, 0.72)), shadowMat);
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.008, 0);
  const spotMat = reg.track(new THREE.MeshBasicMaterial({ map: shared.floorSpotlight, color: accent, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false }));
  const spot = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.38, 1.0)), spotMat);
  spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.012, 0.02);
  const beamMat = reg.track(new THREE.MeshBasicMaterial({ map: shared.lightBeam, color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const beam = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.18, 0.72, 3.6, 24, 1, true)), beamMat);
  beam.position.set(0, 1.82, -0.04);
  group.add(shadow, spot, beam);
  return { shadow, spot, beam, shadowMat, spotMat, beamMat };
}

function createClipSwitcher(actor: GlbActorInstance, castIndex: number): {
  switchTo: (name: string | null, snapPose: boolean) => void;
  getActiveClip: () => string;
  reset: () => void;
} {
  let activeClip: string | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  return {
    getActiveClip: () => activeClip ?? "",
    reset: () => { activeAction?.stop(); activeAction = null; activeClip = null; },
    switchTo(name, snapPose) {
      if (!name || name === activeClip) return;
      const clip = actor.clips.get(name);
      if (!clip) return;
      const next = actor.mixer.clipAction(clip);
      const clipDur = Math.max(STEP_DT, clip.duration);
      const first = !activeAction;
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
      if (clipDur > 0.25) next.time = (castIndex * STEP_DT) % clipDur;
      if (first || snapPose) {
        if (activeAction && activeAction !== next) activeAction.stop();
        next.play();
        actor.mixer.update(snapPose ? Math.min(0.18, clipDur * 0.25) : 0);
      } else {
        next.fadeIn(FADE_SEC).play();
        activeAction?.fadeOut(FADE_SEC);
      }
      activeAction = next;
      activeClip = name;
    },
  };
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _yawQ = new THREE.Quaternion();
const _spinQ = new THREE.Quaternion();
const _pitchQ = new THREE.Quaternion();
const _rollQ = new THREE.Quaternion();

interface FloorRings {
  readonly shadow: THREE.Mesh;
  readonly spot: THREE.Mesh;
  readonly beam: THREE.Mesh;
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly spotMat: THREE.MeshBasicMaterial;
  readonly beamMat: THREE.MeshBasicMaterial;
}

function applyActorPose(
  group: THREE.Group, actorGroup: THREE.Group, rings: FloorRings,
  pos: { x: number; y: number; z: number; jumpLift: number; scale: number },
  rot: { lookYaw: number; spinYaw: number; nodPitch: number; sway: number },
  rms: number, singing: boolean, isRiding: boolean,
): void {
  const lift = Math.max(0, pos.jumpLift);
  group.position.set(pos.x, pos.y, pos.z);
  group.scale.setScalar(pos.scale);
  // Keep contact shadow, spotlight, and overhead beam pinned to whichever deck the actor stands on (floor, wagon, or step-crate).
  rings.shadow.position.y = 0.008 - lift;
  rings.shadow.scale.setScalar((isRiding ? 0.78 : 1.0) / (1 + lift * 1.15));
  rings.shadowMat.opacity = (isRiding ? 0.56 : 0.68) * (1 / (1 + lift * 0.9));
  rings.spot.position.y = 0.012 - lift;
  rings.spot.scale.setScalar(isRiding ? 0.74 : 1.0);
  rings.beam.position.y = 1.82 - lift;
  rings.spotMat.opacity = singing ? 0.34 + Math.min(0.36, rms * 0.42) : (isRiding ? 0.08 : 0.12);
  rings.beamMat.opacity = singing ? 0.08 + Math.min(0.12, rms * 0.14) : 0;

  // Derive alignment yaw frame first, then compose independent spin, pitch, and roll quaternions.
  _yawQ.setFromAxisAngle(Y_AXIS, rot.lookYaw);
  _spinQ.setFromAxisAngle(Y_AXIS, rot.spinYaw);
  _pitchQ.setFromAxisAngle(X_AXIS, rot.nodPitch);
  _rollQ.setFromAxisAngle(Z_AXIS, rot.sway);
  actorGroup.quaternion.copy(_yawQ).multiply(_spinQ).multiply(_pitchQ).multiply(_rollQ).normalize();
}

interface PerformerState {
  stepAccum: number; steppedBeat: number; steppedTime: number; lookYaw: number;
  stepZ: number; accentSpring: FlapSpring; prevAccentKey: string; accentDir: number;
  prevX: number; prevZ: number; prevBeat: number; hasPrev: boolean;
}

function advancePerformerState(
  st: PerformerState, actor: GlbActorInstance, profile: ReturnType<typeof getMotionProfile>,
  rawDt: number, timeSec: number, singing: boolean,
  ctx: RideContext, targetYaw: number, moving: boolean,
): number {
  const dt = clampDt(rawDt);
  const isPausedScrub = ctx.active && rawDt <= 0.0005;
  if (isPausedScrub) {
    st.lookYaw = targetYaw; st.steppedBeat = ctx.beat; st.steppedTime = timeSec;
  } else {
    st.stepAccum += dt;
    if (st.stepAccum >= STEP_DT) {
      const stepDt = Math.floor(st.stepAccum * STEP_HZ) * STEP_DT;
      st.stepAccum -= stepDt;
      actor.mixer.update(stepDt);
      st.steppedBeat = ctx.beat; st.steppedTime = timeSec;
      st.lookYaw += (targetYaw - st.lookYaw) * expLerp(moving ? 10.5 : 6.5, stepDt);
    }
  }
  const hit = ctx.active && singing && (Boolean(ctx.noteOnset) || ctx.beatAccent === "snare");
  const key = `${Math.floor(ctx.beat * 4)}:${ctx.noteOnset ? 1 : 0}:${ctx.beatAccent ?? ""}`;
  if (hit && key !== st.prevAccentKey) {
    st.prevAccentKey = key;
    st.accentDir = st.accentDir === 1 ? -1 : 1;
    st.accentSpring.reset(0.86).set(1);
  }
  st.stepZ += ((singing ? profile.stepZ * 0.45 : 0) - st.stepZ) * expLerp(8.5, dt);
  return 1 - st.accentSpring.step(dt);
}

function resolveMotionTarget(
  st: PerformerState, mark: { baseX: number; baseZ: number }, rawDt: number, ctx: RideContext,
  singing: boolean, ride?: RiderPose, focusX?: number, blocking?: BlockingSample,
) {
  const rideTarget = ride
    ? (ride.reachHorn !== undefined
      ? { x: ride.x, z: ride.z, reachHorn: ride.reachHorn, hornYaw: ride.hornYaw ?? 0 }
      : computeWagonRiderTarget(ride, blocking, mark, singing, undefined, undefined, ctx))
    : null;
  const x = rideTarget ? rideTarget.x : blocking ? blocking.x : mark.baseX;
  const z = rideTarget ? rideTarget.z : blocking ? blocking.z : mark.baseZ;
  const jumped = !st.hasPrev || Math.abs(ctx.beat - st.prevBeat) > 1.5;
  const dx = jumped ? 0 : x - st.prevX;
  const dz = jumped ? 0 : z - st.prevZ;
  const dt = clampDt(rawDt);
  const moved = !jumped && dt > 0.0005 && Math.hypot(dx, dz) / dt > 0.08;
  st.prevX = x; st.prevZ = z; st.prevBeat = ctx.beat; st.hasPrev = true;
  const actuallyMoving = ride ? Boolean(blocking?.moving && moved) : Boolean(blocking?.moving);
  const isFinale = /finale|curtain|bow/i.test(ctx.sectionName);
  const rawGazeYaw = !isFinale && focusX !== undefined ? THREE.MathUtils.clamp((focusX - x) * 0.22, -0.45, 0.45) : 0;
  const gazeYaw = ride ? THREE.MathUtils.clamp(rawGazeYaw, -WAGON_MAX_YAW, WAGON_MAX_YAW) : rawGazeYaw;
  const moveYaw = ride ? THREE.MathUtils.clamp(Math.atan2(dx, dz + 0.38), -WAGON_MAX_YAW, WAGON_MAX_YAW) : (blocking?.travelYaw ?? 0);
  const targetYaw = actuallyMoving ? moveYaw : rideTarget?.reachHorn ? THREE.MathUtils.clamp(rideTarget.hornYaw, -WAGON_MAX_YAW, WAGON_MAX_YAW) : gazeYaw;
  return { x, z, actuallyMoving, targetYaw };
}

export function createGlbPerformer(
  actor: GlbActorInstance,
  accent: string,
  mark: { baseX: number; baseZ: number },
  castIndex: number,
  reg: StageTextureRegistry,
  shared: StandeeSharedTextures,
): GlbPerformerHandle {
  const group = new THREE.Group();
  group.position.set(mark.baseX, 0, mark.baseZ);
  group.add(actor.group);
  const rings = addGlbFloorRings(group, reg, shared, accent);
  const profile = getMotionProfile(actor.id);
  const animatedClipNames = actor.clipNames.filter((n) => actor.clips.get(n)?.tracks.some((tr) => tr.times.length > 2));
  const autoClipNames = animatedClipNames.length > 0 ? animatedClipNames : actor.clipNames;
  const clips = createClipSwitcher(actor, castIndex);
  let isRiding = false;
  // Non-zero fractional 1/12s phase stagger so rigs step on staggered twos instead of lockstep.
  const initSt = (): PerformerState => ({
    stepAccum: (castIndex * 0.029) % STEP_DT,
    steppedBeat: 0, steppedTime: 0, lookYaw: 0, stepZ: 0,
    accentSpring: new FlapSpring(1, 0.36, castIndex * 0.25), prevAccentKey: "", accentDir: 1,
    prevX: mark.baseX, prevZ: mark.baseZ, prevBeat: -1, hasPrev: false,
  });
  let st = initSt();

  return {
    id: actor.id, group, clipNames: actor.clipNames,
    getPoseState: () => ({ yaw: Math.round(st.lookYaw * 1000) / 1000, clip: clips.getActiveClip() }),
    resetPose() { st = initSt(); clips.reset(); },
    step(timeSec, rawDt, rms, singing, ctx, directive, override, ride, focusX, blocking) {
      const motion = resolveMotionTarget(st, mark, rawDt, ctx, singing, ride, focusX, blocking);
      const effDirective = directive === "walk" && !motion.actuallyMoving ? undefined : directive;
      const target = override && override !== "auto" && actor.clips.has(override)
        ? override
        : resolveAutoClip(autoClipNames, singing, ctx.sectionName.toLowerCase(), effDirective, motion.actuallyMoving);
      clips.switchTo(target, ctx.active && rawDt <= 0.0005);
      const accent = advancePerformerState(st, actor, profile, rawDt, timeSec, singing, ctx, motion.targetYaw, motion.actuallyMoving);
      // FlapSpring-only hinge impulse (`<= 0.045 rad` on noteOnset/snare, `< 0.008 rad` whisper at rest).
      const nodPitch = Math.max(-0.045, Math.min(0.045, accent * 0.32));
      const sway = Math.max(-0.045, Math.min(0.045, st.accentDir * accent * 0.24)) + (ride ? ride.extraTilt * 0.35 : 0);
      const maxJump = actor.id === "gruff" ? 0.08 : ride ? 0.34 : Infinity;
      const clampedJumpY = Math.min(maxJump, blocking?.jumpY ?? 0);
      const y = (ride ? ride.extraY : 0) + clampedJumpY;
      const pos = ride
        ? { x: motion.x, y, z: motion.z, jumpLift: clampedJumpY, scale: ride.scale }
        : { x: motion.x, y: Math.max(0, y), z: motion.z + st.stepZ * (blocking ? 0.35 : 1), jumpLift: clampedJumpY, scale: 1 };
      applyActorPose(group, actor.group, rings, pos, { lookYaw: st.lookYaw, spinYaw: blocking?.spinYaw ?? 0, nodPitch, sway }, rms, singing, Boolean(ride) || isRiding);
    },
    setShadowTint(hex) { rings.shadowMat.color.set(hex); },
    setRiding(riding) { isRiding = riding; rings.beam.visible = !riding; rings.spot.visible = true; rings.shadow.visible = true; },
    dispose() { actor.dispose(); group.removeFromParent(); },
  };
}
