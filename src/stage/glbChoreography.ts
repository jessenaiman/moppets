import * as THREE from "three";
import type { RideContext, RiderPose } from "./cardboardHorseBg.ts";
import type { GlbActorInstance } from "./glbCastLoader.ts";
import { getMotionProfile, sampleProfileSway } from "./motionProfiles.ts";
import { clampDt, expLerp, stepSubSpring } from "./paperCraft.ts";
import type { StandeeSharedTextures } from "./performerStandee.ts";
import type { StageTextureRegistry } from "./stageTextures.ts";

export interface GlbPerformerHandle {
  readonly id: string;
  readonly group: THREE.Group;
  readonly clipNames: readonly string[];
  readonly step: (
    timeSec: number,
    dt: number,
    rms: number,
    singing: boolean,
    ctx: RideContext,
    directive?: string,
    override?: string,
    ride?: RiderPose,
    focusX?: number,
  ) => void;
  readonly setShadowTint: (hex: string) => void;
  readonly setRiding: (riding: boolean) => void;
  readonly dispose: () => void;
}

const STEP_HZ = 12; // 24 fps twos (stop-motion cadence from wattAnimations.ts)
const STEP_DT = 1 / STEP_HZ;
const FADE_SEC = 0.18;

const DIRECTIVE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "crt-answer": ["sing-visemes", "Speech shapes", "nod", "sing", "point-and-pinch", "show"],
  "confused-double-take": ["Confused double take", "Double take", "gasp", "shrug", "tilt", "Doubtful", "spark-surge"],
  "excited-discovery": ["Excited discovery", "cheer", "Delighted", "jump", "spark-surge", "laugh"],
  "ticker-cue": ["conduct", "clap", "count-in", "nod", "dance", "sing"],
  "happy-idle": ["cheer", "Delighted", "Paw wave", "wave", "laugh", "idle", "Stand"],
  laugh: ["laugh", "Delighted", "Excited discovery", "cheer", "spark-surge"],
  bow: ["Curtain bow", "bow", "Proud introduction", "wave"],
  gasp: ["Double take", "gasp", "Confused double take", "panic", "spark-surge"],
  shrug: ["shrug", "Doubtful", "Confused double take", "tilt"],
  nod: ["nod", "Stand", "Listen", "Watching the lights"],
  tilt: ["tilt", "Ear flick", "Double take", "Confused double take"],
  cheer: ["cheer", "Delighted", "Excited discovery", "jump", "spark-surge"],
  wave: ["Paw wave", "wave", "Arms out", "Proud introduction"],
  clap: ["clap", "count-in", "cheer", "dance"],
  jump: ["jump", "spark-surge", "Excited discovery", "dance"],
  dance: ["dance", "Delighted", "strut", "Excited discovery", "headbang"],
  spin: ["spin", "dance", "Tail swish", "spark-surge"],
  walk: ["Stage walk", "Walk in place", "walk-cycle", "walk", "strut"],
  sing: ["sing", "Speech shapes", "sing-visemes", "Arms out", "Proud introduction", "croon"],
};

function pickClip(names: readonly string[], prefs: readonly string[]): string | null {
  for (const pref of prefs) {
    const exact = names.find((n) => n === pref);
    if (exact) return exact;
    const lower = pref.toLowerCase();
    const ci = names.find((n) => n.toLowerCase() === lower || n.toLowerCase().includes(lower));
    if (ci) return ci;
  }
  return null;
}

function resolveAutoClip(names: readonly string[], singing: boolean, sec: string, directive?: string): string | null {
  if (!names.length) return null;
  if (names.length === 1) return names[0]!;
  if (directive) {
    const key = directive.toLowerCase();
    for (const [k, aliases] of Object.entries(DIRECTIVE_ALIASES)) {
      if (key.includes(k)) {
        const hit = pickClip(names, aliases);
        if (hit) return hit;
      }
    }
  }
  if (sec.includes("horn") || sec.includes("break") || sec.includes("bridge")) {
    const hit = pickClip(names, ["Double take", "gasp", "Confused double take", "spark-surge", "Excited discovery", "shrug"]);
    if (hit) return hit;
  }
  if (sec.includes("curtain") || sec.includes("finale") || sec.includes("bow") || sec.includes("outro")) {
    const hit = pickClip(names, ["Curtain bow", "bow", "Proud introduction", "wave", "clap"]);
    if (hit) return hit;
  }
  if (sec.includes("trot") || sec.includes("chorus") || sec.includes("reprise")) {
    const hit = pickClip(names, singing
      ? ["dance", "Delighted", "Paw wave", "cheer", "Excited discovery", "sing-visemes", "Speech shapes", "sing"]
      : ["Tail swish", "wave", "dance", "Delighted", "point-and-pinch", "Watching the lights", "idle"]);
    if (hit) return hit;
  }
  if (sec.includes("saddle") || sec.includes("intro")) {
    const hit = pickClip(names, singing
      ? ["Arms out", "count-in", "sing-visemes", "Speech shapes", "Proud introduction", "sing"]
      : ["Listen", "Arms out", "count-in", "Watching the lights", "Stand", "idle"]);
    if (hit) return hit;
  }
  return singing
    ? pickClip(names, ["sing", "croon", "Speech shapes", "sing-visemes", "Arms out", "Proud introduction", "Washtub bass", "conduct", "show"]) ?? names[0]!
    : pickClip(names, ["idle", "Stand", "Listen", "Watching the lights", "Washtub bass", "nod", "tilt", "croon"]) ?? names[0]!;
}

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

function createClipSwitcher(actor: GlbActorInstance, castIndex: number): (name: string | null) => void {
  let activeClip: string | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  return (name) => {
    if (!name || name === activeClip) return;
    const clip = actor.clips.get(name);
    if (!clip) return;
    const next = actor.mixer.clipAction(clip);
    const clipDur = Math.max(STEP_DT, clip.duration);
    const first = !activeAction;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    if (clipDur > 0.25) next.time = (castIndex * STEP_DT) % clipDur;
    if (first) { next.play(); actor.mixer.update(0); }
    else { next.fadeIn(FADE_SEC).play(); activeAction?.fadeOut(FADE_SEC); }
    activeAction = next; activeClip = name;
  };
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _yawQ = new THREE.Quaternion();
const _pitchQ = new THREE.Quaternion();
const _rollQ = new THREE.Quaternion();

function applyActorPose(
  group: THREE.Group,
  actorGroup: THREE.Group,
  mark: { baseX: number; baseZ: number },
  bobY: number,
  stepZ: number,
  nodPitch: number,
  lookYaw: number,
  sway: number,
  singing: boolean,
  ride?: RiderPose,
): void {
  // Derive alignment yaw frame first, then compose local pitch/roll as separate quaternions.
  _yawQ.setFromAxisAngle(Y_AXIS, lookYaw);
  if (ride) {
    group.position.set(ride.x, ride.extraY + Math.max(0, bobY), ride.z + (singing ? 0.1 : 0));
    group.scale.setScalar(ride.scale);
    _pitchQ.setFromAxisAngle(X_AXIS, nodPitch * 0.65);
    _rollQ.setFromAxisAngle(Z_AXIS, sway + ride.extraTilt * 0.45);
  } else {
    group.position.set(mark.baseX, Math.max(0, bobY), mark.baseZ + stepZ);
    group.scale.setScalar(1);
    _pitchQ.setFromAxisAngle(X_AXIS, nodPitch);
    _rollQ.setFromAxisAngle(Z_AXIS, sway);
  }
  actorGroup.quaternion.copy(_yawQ).multiply(_pitchQ).multiply(_rollQ);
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
  const { shadow, spot, beam, shadowMat, spotMat, beamMat } = addGlbFloorRings(group, reg, shared, accent);
  const profile = getMotionProfile(actor.id);
  const animatedClipNames = actor.clipNames.filter((n) => actor.clips.get(n)?.tracks.some((tr) => tr.times.length > 2));
  const autoClipNames = animatedClipNames.length > 0 ? animatedClipNames : actor.clipNames;
  const hasRichClips = autoClipNames.length > 1;
  const switchClip = createClipSwitcher(actor, castIndex);
  // Non-zero fractional 1/12s phase stagger so rigs step on staggered twos instead of lockstep.
  let stepAccum = (castIndex * 0.029) % STEP_DT;
  let steppedBeat = 0, steppedTime = 0, lookYaw = 0;
  let stepZ = 0, bobY = 0, bobVel = 0;

  return {
    id: actor.id, group, clipNames: actor.clipNames,
    step(timeSec, rawDt, rms, singing, ctx, directive, override, ride, focusX) {
      const dt = clampDt(rawDt);
      const target = override && override !== "auto" && actor.clips.has(override)
        ? override
        : resolveAutoClip(autoClipNames, singing, ctx.sectionName.toLowerCase(), directive);
      switchClip(target);
      // 12 Hz stepped stop-motion twos cadence inside native AnimationMixer + crew nod/sway/look.
      stepAccum += dt;
      if (stepAccum >= STEP_DT) {
        const stepDt = Math.floor(stepAccum * STEP_HZ) * STEP_DT;
        stepAccum -= stepDt;
        actor.mixer.update(stepDt);
        steppedBeat = ctx.beat;
        steppedTime = timeSec;
        const curX = ride ? ride.x : mark.baseX;
        const rawYaw = !singing && focusX !== undefined ? THREE.MathUtils.clamp((focusX - curX) * 0.14, -0.28, 0.28) : 0;
        lookYaw += (rawYaw - lookYaw) * expLerp(6.5, stepDt);
      }
      const bounceAmp = hasRichClips ? 0.025 : 0.05;
      const targetY = singing ? profile.hopFloor + rms * bounceAmp : 0;
      [bobY, bobVel] = stepSubSpring(bobY, bobVel, targetY, profile.stiffness, profile.damping, dt);
      stepZ += ((singing ? profile.stepZ * 0.65 : 0) - stepZ) * expLerp(8.5, dt);
      const grooveT = ctx.active ? steppedBeat * Math.PI : steppedTime * 1.45;
      const nodPitch = Math.sin(grooveT * 2 + castIndex * 0.85) * (singing ? 0.028 : 0.044);
      const sway = sampleProfileSway(profile, steppedTime, mark.baseX, singing) * (hasRichClips ? 0.35 : 0.7)
        + Math.sin(grooveT + castIndex * 1.15) * (singing ? 0.018 : 0.036);
      applyActorPose(group, actor.group, mark, bobY, stepZ, nodPitch, lookYaw, sway, singing, ride);
      spotMat.opacity = singing ? 0.34 + Math.min(0.36, rms * 0.42) : 0.12;
      beamMat.opacity = singing ? 0.08 + Math.min(0.12, rms * 0.14) : 0;
    },
    setShadowTint(hex) { shadowMat.color.set(hex); },
    setRiding(riding) { beam.visible = !riding; spot.visible = !riding; shadow.visible = !riding; },
    dispose() { actor.dispose(); group.removeFromParent(); },
  };
}
