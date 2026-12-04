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
import {
  getCastLandmarkRig,
  getInstrumentSpecForCast,
  type InstrumentCutoutSpec,
} from "./castCutoutSpecs.ts";
import { createComicPerformerTextures, type ComicPerformerTextures } from "./comicCutoutPainter.ts";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import {
  createLineArtGait,
  drawInstrumentPlayArms,
  INK_SEPIA,
  PAPER_CREAM_RIM,
  pendulum,
  solveInstrumentPlayPose,
  spring,
  wobble,
  type LineArtGait,
  type PendulumState,
  type SpringState,
  type Vec,
} from "./lineArtRig.ts";
import { PopupHinge } from "./popupMechanisms.ts";

let sharedExtruder: CutoutExtruder | null = null;
function getExtruder(): CutoutExtruder {
  sharedExtruder ??= new CutoutExtruder({ thickness: 0.046 });
  return sharedExtruder;
}

const instrumentTexCache = new Map<string, THREE.Texture>();
const instrumentTexLoader = typeof THREE !== "undefined" ? new THREE.TextureLoader() : null;

function getOrLoadInstrumentTexture(
  fileUrl: string,
  onReady: (tex: THREE.Texture) => void,
): THREE.Texture | null {
  const cached = instrumentTexCache.get(fileUrl);
  if (cached) {
    onReady(cached);
    return cached;
  }
  if (!instrumentTexLoader || typeof Image === "undefined") return null;
  const tex = instrumentTexLoader.load(fileUrl, (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.needsUpdate = true;
    onReady(loaded);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  instrumentTexCache.set(fileUrl, tex);
  return tex;
}

export class PapercraftPerformer3D implements StageActor3D {
  readonly group = new THREE.Group();
  private readonly yawGroup = new THREE.Group();
  private readonly hingePivot = new THREE.Group();
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly propPivot = new THREE.Group();

  private readonly castId: string;
  private readonly accentColor: string;
  private readonly comic: ComicPerformerTextures | null;
  private readonly bodyCard: ExtrudedCardGroup | null = null;
  private propCard: ExtrudedCardGroup | null = null;
  private instrumentCard: ExtrudedCardGroup | null = null;
  private instrumentSpec: InstrumentCutoutSpec | undefined;
  private resolvedInstrumentWorldId: string | undefined;
  private armOverlayCanvas: HTMLCanvasElement | null = null;
  private armOverlayCtx: CanvasRenderingContext2D | null = null;
  private armOverlayTex: THREE.CanvasTexture | null = null;
  private armOverlayMesh: THREE.Mesh | null = null;
  private lastArmKey = "";
  private readonly hinge: PopupHinge;

  private readonly walkGait: LineArtGait;
  private readonly walkGoSpring: SpringState;
  private readonly leanSpring: SpringState;
  private readonly secondarySpring: SpringState;
  private readonly instrumentImpulseSpring: SpringState;
  private readonly propPendulum: PendulumState;
  private wheelSpinRad = 0;

  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly floorRing: SingerFloorRing3D;
  private readonly headAnchorPos = new THREE.Vector3();

  private prevSinging = false;
  private lastBeatPulseIdx = -1;
  private lastSubBeatIdx = -1;
  private lastTimeSec = -1;
  private prevX = Number.NaN;
  private prevZ = Number.NaN;
  private localGaitPhase = 0;
  private staticFaceSynced = false;

  constructor(
    castId: string,
    displayName: string,
    accentColor: string,
    foldLayer = 0,
    fallbackHeroUrl?: string,
  ) {
    this.castId = castId;
    this.accentColor = accentColor;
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
    this.instrumentImpulseSpring = spring(55, 6.5, 0);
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

  private ensureInstrumentRig(worldId: string): void {
    if (this.resolvedInstrumentWorldId === worldId) return;
    this.resolvedInstrumentWorldId = worldId;
    const spec = getInstrumentSpecForCast(this.castId, worldId);
    this.instrumentSpec = spec;
    if (!spec || !this.comic) return;

    const extruder = getExtruder();
    // Dispose unused generic fallback propCard so Cast mode never pays extra draw calls
    if (this.propCard) {
      this.propPivot.remove(this.propCard);
      extruder.disposeCard(this.propCard);
      this.propCard = null;
    }
    if (this.instrumentCard) {
      this.propPivot.remove(this.instrumentCard);
      extruder.disposeCard(this.instrumentCard);
      this.instrumentCard = null;
    }

    getOrLoadInstrumentTexture(spec.file, (tex) => {
      if (this.resolvedInstrumentWorldId !== worldId) return;
      if (this.instrumentCard) {
        this.propPivot.remove(this.instrumentCard);
        extruder.disposeCard(this.instrumentCard);
      }
      this.instrumentCard = extruder.createCard({
        texture: tex,
        aspect: spec.aspect,
        height: spec.mount.heightScale,
        thickness: 0.026,
        anchor: "bottom",
        castShadow: false,
        receiveShadow: false,
      });
      this.instrumentCard.userData.frontMesh.userData.pickActorCastId = this.castId;
      this.propPivot.position.set(spec.mount.offsetX, spec.mount.offsetY, spec.mount.offsetZ);
      this.propPivot.rotation.z = spec.mount.tiltRad;
      this.propPivot.add(this.instrumentCard);
    });

    if (spec.showIkArmOverlay && !this.armOverlayMesh && typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const bodyW = Math.max(0.6, this.comic.bodyAspect * 1.25);
        const geo = new THREE.PlaneGeometry(bodyW, 1.0);
        geo.translate(0, 0.5, 0);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.05,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, 0, spec.mount.offsetZ + 0.022);
        mesh.renderOrder = 2;
        this.bodyScaleGroup.add(mesh);
        this.armOverlayCanvas = canvas;
        this.armOverlayCtx = ctx;
        this.armOverlayTex = tex;
        this.armOverlayMesh = mesh;
      }
    }
  }

  private syncInstrumentArms(
    beat: number,
    timeSec: number,
    impulse: number,
    performing: boolean,
    singing: boolean,
    gaitGo: number,
  ): { tiltOffsetRad: number; bounceY: number; swayX: number } {
    const spec = this.instrumentSpec;
    if (!spec || !this.comic) {
      return { tiltOffsetRad: 0, bounceY: 0, swayX: 0 };
    }
    const landmarks = getCastLandmarkRig(this.castId);
    const W = 256;
    const H = 256;
    const bodyW = Math.max(0.6, this.comic.bodyAspect * 1.25);
    const toCanvasX = (worldX: number) => ((worldX / bodyW) + 0.5) * W;
    const toCanvasY = (worldY: number) => (1 - worldY) * H;

    const shoulderY = landmarks.shoulderY * H;
    const halfSpan = landmarks.shoulderSpanX * 0.5 * W * (this.comic.bodyAspect / bodyW);
    const shoulderLeft: Vec = [W * 0.5 - halfSpan, shoulderY];
    const shoulderRight: Vec = [W * 0.5 + halfSpan, shoulderY];

    const instH = spec.mount.heightScale;
    const instW = instH * spec.aspect;
    const uvToWorld = (uv: readonly [number, number]): readonly [number, number] => {
      const lx = (uv[0] - 0.5) * instW;
      const ly = (1 - uv[1]) * instH;
      const c = Math.cos(spec.mount.tiltRad);
      const s = Math.sin(spec.mount.tiltRad);
      return [
        spec.mount.offsetX + lx * c - ly * s,
        spec.mount.offsetY + lx * s + ly * c,
      ];
    };
    const [wlx, wly] = uvToWorld(spec.mount.handLeftUv);
    const [wrx, wry] = uvToWorld(spec.mount.handRightUv);
    // Clamp IK targets at or below upper chest so arms NEVER cross character eyes/face
    const minChestY = shoulderY - H * 0.03;
    const targetLeft: Vec = [toCanvasX(wlx), Math.max(minChestY, toCanvasY(wly))];
    const targetRight: Vec = [toCanvasX(wrx), Math.max(minChestY, toCanvasY(wry))];

    const pose = solveInstrumentPlayPose({
      playStyle: spec.playStyle,
      shoulderLeft,
      shoulderRight,
      targetLeft,
      targetRight,
      armLength: W * 0.34,
      beat,
      timeSec,
      impulse,
      performing,
      singing,
      gaitGo,
    });

    if (spec.showIkArmOverlay && this.armOverlayCtx && this.armOverlayTex) {
      const q = (v: number) => Math.round(v * 2);
      const key = `${q(pose.leftElbow[0])}|${q(pose.leftElbow[1])}|${q(pose.leftWrist[0])}|${q(pose.leftWrist[1])}|${q(pose.rightElbow[0])}|${q(pose.rightElbow[1])}|${q(pose.rightWrist[0])}|${q(pose.rightWrist[1])}`;
      if (key !== this.lastArmKey) {
        this.lastArmKey = key;
        const ctx = this.armOverlayCtx;
        ctx.clearRect(0, 0, W, H);
        drawInstrumentPlayArms(ctx, pose, {
          width: 6.0,
          penWidth: 1.9,
          fillColor: "#f1e8d6",
          inkColor: INK_SEPIA,
          paperRim: false,
        });
        this.armOverlayTex.needsUpdate = true;
      }
    }

    const swayX = clamp((pose.rightWrist[0] - targetRight[0]) * 0.0018, -0.045, 0.045);
    return {
      tiltOffsetRad: pose.instrumentTiltOffsetRad,
      bounceY: pose.instrumentBounceY,
      swayX,
    };
  }

  update(inp: PerformerUpdateInput): void {
    this.ensureInstrumentRig(inp.worldId);
    if (typeof inp.foldLayer === "number" && Number.isFinite(inp.foldLayer)) {
      this.hinge.foldLayer = inp.foldLayer;
    }
    const baseFloorY = inp.floorY ?? 0;
    const rawHopY = Math.max(0, inp.y - baseFloorY);
    const h = Math.max(0.42, inp.worldHeight);
    const foldFlat = Boolean(inp.foldFlat);
    const wantUp = inp.popupActive !== false;

    if (inp.staticCutout) {
      this.hinge.foldLayer = inp.phaseIndex;
      this.hinge.setBaseY(0);
      this.hinge.setState(wantUp, foldFlat, true);
      if (!this.staticFaceSynced) {
        this.staticFaceSynced = true;
        this.comic?.syncFace({
          artic: undefined,
          singing: false,
          performing: false,
          beat: 0,
          level: 0,
          timeSec: 0,
          actionClip: null,
          gaitGo: 0,
          gaitPose: this.walkGait.pose(0, 0),
          wheelSpinRad: 0,
          secondaryDeflect: 0,
        });
      }
      this.group.position.set(inp.x, baseFloorY, inp.z);
      const clampedYaw = inp.allowFullYaw ? inp.rotY : clamp(inp.rotY, -0.48, 0.48);
      this.yawGroup.rotation.y = foldFlat ? 0 : clampedYaw;
      this.bodyScaleGroup.rotation.z = 0;
      this.bodyScaleGroup.scale.set(h, h, 1);
      this.propPivot.rotation.z = 0;

      const baseOrder = zRenderOrder(inp.z);
      const isStanding = this.hinge.isUp;
      const shadowR = clamp(h * (isStanding ? 0.28 : 0.36), 0.3, 0.8);
      this.shadowMesh.position.set(0, 0.002, isStanding ? 0 : -h * 0.38);
      this.shadowMesh.scale.set(shadowR * 2.0, shadowR * (isStanding ? 0.85 : 2.1), 1);
      this.shadowMesh.renderOrder = baseOrder - 30;
      this.shadowMat.opacity = isStanding ? 0.3 : 0.16;
      this.floorRing.group.visible = false;

      const crownY = isStanding ? baseFloorY + h * 0.98 : baseFloorY + 0.35;
      this.headAnchorPos.set(inp.x, crownY, inp.z);
      return;
    }
    this.staticFaceSynced = false;
    this.floorRing.group.visible = true;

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

    // Live MIDI / beat subdivision impulse for instrument-playing 2-bone IK arms (`S-50`, `S-51`)
    const clipName = (inp.actionClip ?? "").toLowerCase();
    const isCueOrGroove = Boolean(clipName && clipName !== "idle" && clipName !== "stand");
    const activePlay = inp.performing || inp.singing || isCueOrGroove || (gaitGo < 0.5 && inp.level > 0.08);
    const effectiveBeat = inp.beat > 0 ? inp.beat : inp.timeSec * 2.2;
    const subBeatIdx = Math.floor(effectiveBeat * 2);
    if (activePlay && !timeJump) {
      if (subBeatIdx !== this.lastSubBeatIdx && subBeatIdx >= 0) {
        this.lastSubBeatIdx = subBeatIdx;
        this.instrumentImpulseSpring.kick(inp.singing ? 4.2 + inp.level * 3.0 : isCueOrGroove ? 3.5 : 2.8);
      }
    }
    const instrumentImpulse = timeJump
      ? (this.instrumentImpulseSpring.reset(0), 0)
      : Math.max(0, this.instrumentImpulseSpring.step(0, dt));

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
    // + live 2-bone IK instrument-playing arms & motion (`S-50`, `S-51`)
    const propForce =
      -gaitPose.legSwingNorm * 3.4 * gaitGo +
      wobble(inp.timeSec * 0.9 + inp.phaseIndex, 1) * (inp.singing ? 1.4 : 0.45);
    const propAngle = this.propPendulum.step(propForce, dt);
    const armMotion = this.syncInstrumentArms(
      effectiveBeat,
      inp.timeSec,
      instrumentImpulse,
      activePlay,
      inp.singing,
      gaitGo,
    );
    if (this.armOverlayMesh) {
      this.armOverlayMesh.visible = this.hinge.isUp && !foldFlat && Boolean(this.instrumentSpec?.showIkArmOverlay);
    }
    if (this.instrumentSpec) {
      this.propPivot.rotation.z = this.hinge.isUp
        ? this.instrumentSpec.mount.tiltRad + armMotion.tiltOffsetRad + clamp(propAngle * 0.22, -0.18, 0.18)
        : 0;
      this.propPivot.position.x = this.instrumentSpec.mount.offsetX + armMotion.swayX;
      this.propPivot.position.y = this.instrumentSpec.mount.offsetY + armMotion.bounceY;
    } else if (!inp.performing || !inp.singing) {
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
    if (this.instrumentCard) extruder.disposeCard(this.instrumentCard);
    if (this.armOverlayMesh) {
      this.armOverlayMesh.geometry.dispose();
      (this.armOverlayMesh.material as THREE.Material).dispose();
      this.armOverlayTex?.dispose();
    }
    this.comic?.dispose();
    this.shadowMat.dispose();
    this.floorRing.dispose();
  }
}
