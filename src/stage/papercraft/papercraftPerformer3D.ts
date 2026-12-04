/**
 * 2.5D Canon VectorCraft + Line-Art Cardboard Pop-Up Performer (`PapercraftPerformer3D`).
 *
 * Implements `StageActor3D` combining:
 *  - `CutoutExtruder` (5-layer physical cardstock sandwich with `'YXZ'` hinge order & silhouette shadows),
 *  - CPU VectorCraft-flattened canon Studio 404 illustrations (`cardboard-cutout.webp`, `castCutoutSpecs.ts`),
 *  - `JDhruv14/line-art-animation` (`lineArtRig.ts`) foot-planted `gait()` solver (geometric leg-reach hip bob,
 *    heel-peel stride accents) + damped `spring()` & `pendulum()` secondary motion on props & body lean,
 *  - `PopupHinge` (`WaveHinge` + GSAP `back.out(1.85)`) so unintroduced ensemble members fold flat cleanly,
 *  - Live 60 fps CHIMERA vocal-tract mouth & blink sync (plus Neon independent twin-ring telemetry).
 */
import * as THREE from "three";
import { canonicalCastId } from "../../choir/castManifest.ts";
import {
  clamp,
  clamp01,
  createContactShadowMesh,
  SingerFloorRing3D,
  zRenderOrder,
  type PerformerUpdateInput,
  type StageActor3D,
} from "../actors/actorShared.ts";
import { createComicPerformerTextures, type ComicPerformerTextures } from "./comicCutoutPainter.ts";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import {
  createLineArtGait,
  pendulum,
  spring,
  wobble,
  type LineArtGait,
  type PendulumState,
  type SpringState,
} from "./lineArtRig.ts";
import { PopupHinge } from "./popupMechanisms.ts";

let sharedExtruder: CutoutExtruder | null = null;
function getExtruder(): CutoutExtruder {
  sharedExtruder ??= new CutoutExtruder({ thickness: 0.046 });
  return sharedExtruder;
}

export class PapercraftPerformer3D implements StageActor3D {
  readonly group = new THREE.Group();
  private readonly yawGroup = new THREE.Group();
  private readonly hingePivot = new THREE.Group();
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly propPivot = new THREE.Group();

  private readonly comic: ComicPerformerTextures | null;
  private readonly bodyCard: ExtrudedCardGroup | null = null;
  private readonly propCard: ExtrudedCardGroup | null = null;
  private readonly hinge: PopupHinge;

  private readonly walkGait: LineArtGait;
  private readonly walkGoSpring: SpringState;
  private readonly leanSpring: SpringState;
  private readonly secondarySpring: SpringState;
  private readonly propPendulum: PendulumState;
  private wheelSpinRad = 0;

  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly floorRing: SingerFloorRing3D;
  private readonly headAnchorPos = new THREE.Vector3();

  private prevSinging = false;
  private lastBeatPulseIdx = -1;
  private lastTimeSec = -1;
  private prevX = Number.NaN;
  private prevZ = Number.NaN;
  private localGaitPhase = 0;

  constructor(
    castId: string,
    displayName: string,
    accentColor: string,
    foldLayer = 0,
    fallbackHeroUrl?: string,
  ) {
    const canon = canonicalCastId(castId);
    this.group.name = `papercraft-actor:${castId}`;
    this.group.userData.pickActorCastId = castId;

    this.yawGroup.rotation.order = "YXZ";
    this.hingePivot.rotation.order = "YXZ";
    this.yawGroup.add(this.hingePivot);
    this.hingePivot.add(this.bodyScaleGroup);
    this.group.add(this.yawGroup);

    const gaitKind = canon === "tracker" || canon === "zap" || canon === "gruff" ? "shuffle" : "walk";
    this.walkGait = createLineArtGait({ kind: gaitKind });
    this.walkGoSpring = spring(26, 7.5, 0);
    this.leanSpring = spring(38, 7.0, 0);
    this.secondarySpring = spring(46, 5.2, 0);
    this.propPendulum = pendulum(16, 2.0, 0);

    this.comic = createComicPerformerTextures(castId, displayName, accentColor, fallbackHeroUrl);
    if (this.comic) {
      const extruder = getExtruder();
      this.bodyCard = extruder.createCard({
        texture: this.comic.bodyTexture,
        emissiveMap: this.comic.emissiveTexture,
        emissiveIntensity: 1.85,
        aspect: this.comic.bodyAspect,
        height: 1.0,
        thickness: 0.044,
        anchor: "bottom",
        castShadow: true,
        receiveShadow: true,
      });
      this.bodyCard.userData.frontMesh.userData.pickActorCastId = castId;
      this.bodyScaleGroup.add(this.bodyCard);

      const isInstrument = canon === "fuzz" || canon === "gruff";
      this.propCard = extruder.createCard({
        texture: this.comic.propTexture,
        aspect: this.comic.propAspect,
        height: isInstrument ? 0.42 : 0.27,
        thickness: 0.026,
        anchor: "bottom",
        castShadow: true,
        receiveShadow: true,
      });
      this.propCard.userData.frontMesh.userData.pickActorCastId = castId;
      // Place secondary prop card out near the performer's outer hand so canon body art stays 100% visible!
      const handOffsetX = this.comic.bodyAspect * (isInstrument ? 0.34 : 0.44);
      this.propPivot.position.set(handOffsetX, isInstrument ? 0.22 : 0.34, 0.028);
      this.propPivot.add(this.propCard);
      this.bodyScaleGroup.add(this.propPivot);
    }

    this.hinge = new PopupHinge(this.hingePivot, {
      foldLayer,
      baseY: 0,
      initiallyUp: true,
    });

    const shadow = createContactShadowMesh(0.34);
    this.shadowMesh = shadow.mesh;
    this.shadowMat = shadow.mat;
    this.group.add(this.shadowMesh);

    this.floorRing = new SingerFloorRing3D();
    this.group.add(this.floorRing.group);
  }

  triggerClickImpulse(): void {
    this.hinge.impulse(1.15, this.propPivot);
    this.propPendulum.kick(3.2);
    this.secondarySpring.kick(2.8);
  }

  /** Trigger a full Disney `back.out(1.85)` Pop-Up Hinge snap from folded-flat to standing! */
  triggerPopupTakePreview(): void {
    this.hinge.setState(false, false, true);
    this.hinge.setState(true, false, false);
    this.propPendulum.kick(3.6);
    this.secondarySpring.kick(3.2);
  }

  update(inp: PerformerUpdateInput): void {
    if (typeof inp.foldLayer === "number" && Number.isFinite(inp.foldLayer)) {
      this.hinge.foldLayer = inp.foldLayer;
    }
    const baseFloorY = inp.floorY ?? 0;
    const rawHopY = Math.max(0, inp.y - baseFloorY);
    const h = Math.max(0.42, inp.worldHeight);
    const foldFlat = Boolean(inp.foldFlat);
    const wantUp = inp.popupActive !== false;

    const rawDt = this.lastTimeSec >= 0 ? inp.timeSec - this.lastTimeSec : 1 / 60;
    const timeJump = this.lastTimeSec >= 0 && Math.abs(rawDt) > 0.9;
    const dt = timeJump || rawDt <= 0 ? 1 / 60 : Math.min(0.05, rawDt);
    this.lastTimeSec = inp.timeSec;

    // Measure real planar ground velocity for `line-art-animation` foot-planted gait!
    let planarSpeed = 0;
    if (!timeJump && Number.isFinite(this.prevX) && Number.isFinite(this.prevZ)) {
      const distMoved = Math.hypot(inp.x - this.prevX, inp.z - this.prevZ);
      planarSpeed = distMoved / Math.max(1e-3, dt);
    }
    this.prevX = inp.x;
    this.prevZ = inp.z;

    const isWalkingClip =
      Boolean(inp.entering) ||
      planarSpeed > 0.14 ||
      (inp.actionClip ?? "").toLowerCase().includes("walk");
    const targetGo = isWalkingClip ? clamp01(Math.max(0.35, planarSpeed / 2.2)) : 0;
    const gaitGo = timeJump
      ? (this.walkGoSpring.reset(targetGo), targetGo)
      : clamp01(this.walkGoSpring.step(targetGo, dt));

    if (typeof inp.clipProgress01 === "number" && Number.isFinite(inp.clipProgress01) && gaitGo > 0.05) {
      this.localGaitPhase = inp.clipProgress01;
    } else if (gaitGo > 0.02) {
      this.localGaitPhase = (this.localGaitPhase + (dt / this.walkGait.period) * Math.max(0.4, gaitGo)) % 1;
    }

    const gaitPose = this.walkGait.pose(this.localGaitPhase, gaitGo);
    // Geometric leg-reach hip height from `gait.ts` (positive `bob` = double-support dip; rise at mid-stance)
    const gaitLiftM = gaitGo > 0.02 ? clamp(-gaitPose.bob * 0.012 * h, -0.025, 0.045) : 0;
    const hopY = Math.max(0, rawHopY + gaitLiftM);

    this.hinge.foldLayer = inp.phaseIndex;
    this.hinge.setBaseY(hopY);
    this.hinge.setState(wantUp, foldFlat, timeJump);

    if (!timeJump && planarSpeed > 0.02) {
      // Real rolling caster wheel spin (`v * dt / r`, wheel radius ~0.045m)
      this.wheelSpinRad = (this.wheelSpinRad + (planarSpeed * dt) / 0.045) % (Math.PI * 2);
    }

    // Trigger GSAP Squash & Stretch + Pendulum/Spring kicks on vocal phrase entry & strong beats!
    if (inp.singing && !this.prevSinging && !timeJump) {
      this.hinge.impulse(0.95, this.propPivot);
      this.propPendulum.kick(2.6);
      this.secondarySpring.kick(2.4);
    }
    this.prevSinging = inp.singing;

    if (inp.performing && (inp.singing || inp.level > 0.2) && !timeJump) {
      const beatIdx = Math.floor(inp.beat);
      if (beatIdx !== this.lastBeatPulseIdx && beatIdx >= 0) {
        this.lastBeatPulseIdx = beatIdx;
        if (inp.singing || beatIdx % 2 === 0) {
          const strength = inp.singing ? 0.58 + inp.level * 0.45 : 0.35;
          this.hinge.impulse(strength, this.propPivot);
          this.propPendulum.kick((beatIdx % 2 === 0 ? 1 : -1) * strength * 1.8);
          this.secondarySpring.kick((beatIdx % 2 === 0 ? 1 : -1) * strength * 1.6);
        }
      }
    }

    const secTarget =
      gaitPose.legSwingNorm * 0.65 * gaitGo +
      (inp.singing ? Math.sin(inp.timeSec * 6.5 + inp.phaseIndex) * 0.28 : 0);
    const secondaryDeflect = timeJump
      ? (this.secondarySpring.reset(secTarget), secTarget)
      : clamp(this.secondarySpring.step(secTarget, dt), -1.2, 1.2);

    this.comic?.syncFace({
      artic: inp.artic,
      singing: inp.singing,
      performing: inp.performing,
      beat: inp.beat,
      level: inp.level,
      timeSec: inp.timeSec,
      actionClip: inp.actionClip,
      gaitGo,
      gaitPose,
      wheelSpinRad: this.wheelSpinRad,
      secondaryDeflect,
    });

    const { sx, sy } = this.hinge.squashStretch;
    const organicBreath = this.hinge.isUp ? wobble(inp.timeSec + inp.phaseIndex * 1.3, 0.75) * 0.009 : 0;
    const swayZ =
      inp.performing && this.hinge.isUp
        ? Math.sin(inp.beat * Math.PI + inp.phaseIndex * 0.6) * (inp.singing ? 0.038 : 0.016)
        : organicBreath;
    const targetLean = inp.leanRad + swayZ + gaitPose.legSwingNorm * 0.045 * gaitGo;
    const smoothedLean = timeJump
      ? (this.leanSpring.reset(targetLean), targetLean)
      : this.leanSpring.step(targetLean, dt);

    this.group.position.set(inp.x, baseFloorY, inp.z);
    // Keep cardboard cutouts facing the audience cleanly (`±28°` max yaw in fixed proscenium, or camera-clamped 360° yaw in `?play`)!
    const clampedYaw = inp.allowFullYaw ? inp.rotY : clamp(inp.rotY, -0.48, 0.48);
    this.yawGroup.rotation.y = foldFlat ? 0 : clampedYaw;
    this.bodyScaleGroup.rotation.z = foldFlat ? 0 : clamp(smoothedLean, -0.22, 0.22);
    this.bodyScaleGroup.scale.set(h * inp.squashX * sx, h * inp.stretchY * sy, 1);

    // Secondary prop pendulum driven by gait swing + organic breeze (`walker.ts` briefcase physics)
    const propForce =
      -gaitPose.legSwingNorm * 3.4 * gaitGo +
      wobble(inp.timeSec * 0.9 + inp.phaseIndex, 1) * (inp.singing ? 1.4 : 0.45);
    const propAngle = this.propPendulum.step(propForce, dt);
    if (!inp.performing || !inp.singing) {
      this.propPivot.rotation.z = this.hinge.isUp ? clamp(propAngle, -0.45, 0.45) : 0;
    }

    const baseOrder = zRenderOrder(inp.z);
    const isStanding = this.hinge.isUp;
    const shadowR = clamp(h * (isStanding ? 0.28 : 0.36), 0.3, 0.8);
    this.shadowMesh.position.set(0, 0.002, isStanding ? 0 : -h * 0.38);
    this.shadowMesh.scale.set(shadowR * 2.0, shadowR * (isStanding ? 0.85 : 2.1), 1);
    this.shadowMesh.renderOrder = baseOrder - 30;
    this.shadowMat.opacity = isStanding ? clamp(0.34 - hopY * 0.12, 0.08, 0.34) : 0.18;

    this.floorRing.update(inp, clamp(h * 0.31, 0.42, 0.84), baseOrder);

    const crownY = isStanding ? baseFloorY + hopY + h * 0.98 : baseFloorY + 0.35;
    this.headAnchorPos.set(inp.x, crownY, inp.z);
  }

  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.headAnchorPos);
  }

  dispose(): void {
    this.hinge.dispose();
    const extruder = getExtruder();
    if (this.bodyCard) extruder.disposeCard(this.bodyCard);
    if (this.propCard) extruder.disposeCard(this.propCard);
    this.comic?.dispose();
    this.shadowMat.dispose();
    this.floorRing.dispose();
  }
}
