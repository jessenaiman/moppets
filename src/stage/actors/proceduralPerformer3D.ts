/**
 * Stage actor adapter for authored procedural 3D characters (`src/stage/procedural/*`),
 * normalizing crown height, grounding soles at `floorY`, driving smoothstep-blended
 * `AnimationMixer` clips, contact shadow, and voice-colored floor spotlight rings.
 */
import * as THREE from "three";
import {
  clamp,
  clamp01,
  createContactShadowMesh,
  resolve3DClipName,
  SingerFloorRing3D,
  zRenderOrder,
  type PerformerUpdateInput,
  type StageActor3D,
} from "./actorShared.ts";
import {
  applyLegacyWalkStride,
  createProceduralVocalWalkState,
  driveProceduralVocalAndEmissives,
  stepProceduralWalkState,
} from "./proceduralVocalAndWalk.ts";

const PROCEDURAL_CLIP_ALIASES: Readonly<Record<string, string>> = {
  "box-drums": "box-drums",
  drums: "box-drums",
  "playing-drums": "box-drums",
  boxes: "box-drums",
  "count-in": "count-in",
  count: "count-in",
  clap: "count-in",
  clapping: "count-in",
  applaud: "count-in",
  performance: "count-in",
  cheer: "count-in",
  cheering: "count-in",
  toast: "count-in",
  stamp: "count-in",
  jump: "count-in",
  bounce: "count-in",
  "battery-hatch": "battery-hatch",
  "spark-surge": "spark-surge",
  "cd-tray-pop": "cd-tray-pop",
  "late answer": "late answer",
  "late-answer": "late answer",
  gasp: "battery-hatch",
  shock: "battery-hatch",
  surprise: "battery-hatch",
  shrug: "battery-hatch",
  dunno: "battery-hatch",
  tilt: "battery-hatch",
  curious: "battery-hatch",
  think: "battery-hatch",
  sing: "sing",
  croon: "sing",
  ballad: "sing",
  belt: "sing",
  "acting-sheet": "sing",
};

function resolveProceduralClipKey(
  actionClip: string | null | undefined,
  singing: boolean,
  actions: ReadonlyMap<string, THREE.AnimationAction>,
): string {
  const raw = (actionClip ?? "").trim().toLowerCase();
  if (raw) {
    if (actions.has(raw)) return raw;
    const mapped = PROCEDURAL_CLIP_ALIASES[raw];
    if (mapped && actions.has(mapped)) return mapped;
    if (mapped === "battery-hatch" && actions.has("cd-tray-pop")) return "cd-tray-pop";
    if (mapped === "battery-hatch" && actions.has("spark-surge")) return "spark-surge";
    const generic = resolve3DClipName(raw, singing, actions);
    if (actions.has(generic)) return generic;
  }
  if (singing && actions.has("sing")) return "sing";
  if (actions.has("idle")) return "idle";
  return actions.keys().next().value ?? "idle";
}

function disposeTextureIfPresent(tex: unknown): void {
  if (tex && typeof (tex as THREE.Texture).dispose === "function") {
    (tex as THREE.Texture).dispose();
  }
}

function disposeMaterialResources(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  disposeTextureIfPresent(std.map);
  disposeTextureIfPresent(std.normalMap);
  disposeTextureIfPresent(std.roughnessMap);
  disposeTextureIfPresent(std.metalnessMap);
  disposeTextureIfPresent(std.bumpMap);
  disposeTextureIfPresent(std.emissiveMap);
  disposeTextureIfPresent(std.alphaMap);
  mat.dispose();
}

export class ProceduralPerformer3D implements StageActor3D {
  readonly group = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly root: THREE.Group;
  private readonly lookBone: THREE.Object3D | null;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly bindRootX: number;
  private readonly bindRootY: number;
  private readonly bindRootZ: number;
  private readonly yawOffsetRad: number;
  private lastHeadYaw = 0;
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly floorRing: SingerFloorRing3D;
  private readonly headAnchorPos = new THREE.Vector3();
  private readonly vocalWalk = createProceduralVocalWalkState();

  private blend = {
    currentClip: null as string | null,
    prevClip: null as string | null,
    switchTimeSec: 0,
    prevLocalTime: 0,
    lastLocalTime: 0,
    lastTimeSec: -1,
  };

  constructor(model: THREE.Group, castId: string) {
    this.root = model;
    this.root.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // Prefer HeadTopBone (cabinet/head crown) when present so slender top needles/pendulums
    // extend naturally above the character's true body height instead of shrinking the figure.
    const headTop = this.root.getObjectByName("HeadTopBone");
    let refMaxY = box.max.y;
    if (headTop) {
      const crownPos = new THREE.Vector3();
      headTop.getWorldPosition(crownPos);
      if (crownPos.y > box.min.y + 0.2 && crownPos.y <= box.max.y) {
        refMaxY = crownPos.y;
      }
    }
    const normHeight = Math.max(0.001, refMaxY - box.min.y || size.y);
    const normScale = 1 / normHeight;
    this.yawOffsetRad = 0;

    this.bindRootX = -center.x * normScale;
    this.bindRootY = -box.min.y * normScale;
    this.bindRootZ = -center.z * normScale;

    this.root.scale.setScalar(normScale);
    this.root.position.set(this.bindRootX, this.bindRootY, this.bindRootZ);

    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    this.lookBone =
      this.root.getObjectByName("CabinetBone") ??
      this.root.getObjectByName("HeadBone") ??
      this.root.getObjectByName("head") ??
      null;

    this.bodyGroup.add(this.root);
    this.group.add(this.bodyGroup);

    const shadow = createContactShadowMesh(0.36);
    this.shadowMesh = shadow.mesh;
    this.shadowMat = shadow.mat;
    this.group.add(this.shadowMesh);

    this.floorRing = new SingerFloorRing3D();
    this.group.add(this.floorRing.group);

    this.mixer = new THREE.AnimationMixer(this.root);
    for (const clip of this.root.animations) {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      this.actions.set(clip.name.trim().toLowerCase(), action);
    }

    const initialAction =
      this.actions.get("idle") ?? this.actions.get("sing") ?? this.actions.values().next().value;
    if (initialAction) {
      initialAction.play();
      initialAction.setEffectiveWeight(1);
      this.mixer.update(0);
    }

    this.group.name = `procedural-actor:${castId}`;
  }

  update(inp: PerformerUpdateInput): void {
    if (this.lastHeadYaw && this.lookBone) {
      this.lookBone.rotateY(-this.lastHeadYaw);
    }
    this.lastHeadYaw = 0;

    const baseClipKey = resolveProceduralClipKey(inp.actionClip, inp.singing, this.actions);
    const isInteractive =
      baseClipKey === "count-in" ||
      baseClipKey === "box-drums" ||
      baseClipKey === "battery-hatch" ||
      baseClipKey === "spark-surge";
    const walkStep = stepProceduralWalkState(
      this.vocalWalk,
      this.root,
      inp,
      this.actions.has("walk"),
      isInteractive,
    );
    const clipKey = walkStep.walking && this.actions.has("walk") ? "walk" : baseClipKey;
    const chosen = this.actions.get(clipKey);

    if (chosen) {
      const dur = Math.max(0.05, chosen.getClip().duration || 1);
      const sampleSec =
        isInteractive && inp.actionElapsedSec !== undefined
          ? inp.actionElapsedSec
          : inp.timeSec + inp.phaseIndex * 0.43;
      const t =
        clipKey === "walk"
          ? ((walkStep.walkTimeSec % dur) + dur) % dur
          : inp.clipProgress01 !== undefined && Number.isFinite(inp.clipProgress01)
            ? clamp01(inp.clipProgress01) * (dur - 0.001)
            : ((sampleSec % dur) + dur) % dur;

      const bs = this.blend;
      const dt = bs.lastTimeSec >= 0 ? inp.timeSec - bs.lastTimeSec : 0;
      if (!bs.currentClip || dt < -0.02 || dt > 0.6) {
        bs.currentClip = clipKey;
        bs.prevClip = null;
        bs.switchTimeSec = inp.timeSec;
      } else if (clipKey !== bs.currentClip) {
        bs.prevClip = bs.currentClip;
        bs.currentClip = clipKey;
        bs.switchTimeSec = inp.timeSec;
        bs.prevLocalTime = bs.lastLocalTime;
      }

      const rawBlend = bs.prevClip ? clamp01((inp.timeSec - bs.switchTimeSec) / 0.22) : 1;
      const alpha = rawBlend * rawBlend * (3 - 2 * rawBlend);
      const prevAction = bs.prevClip && alpha < 0.995 ? this.actions.get(bs.prevClip) : undefined;

      for (const a of this.actions.values()) {
        if (a !== chosen && a !== prevAction) {
          a.setEffectiveWeight(0);
          a.stop();
        }
      }
      if (prevAction && prevAction !== chosen) {
        const pDur = Math.max(0.05, prevAction.getClip().duration || 1);
        const pT = (((bs.prevLocalTime + Math.max(0, inp.timeSec - bs.switchTimeSec)) % pDur) + pDur) % pDur;
        if (!prevAction.isRunning()) prevAction.play();
        prevAction.enabled = true;
        prevAction.paused = false;
        prevAction.setEffectiveWeight(1 - alpha);
        prevAction.time = pT;
      } else {
        bs.prevClip = null;
      }

      if (!chosen.isRunning()) chosen.play();
      chosen.enabled = true;
      chosen.paused = false;
      chosen.setEffectiveWeight(prevAction ? alpha : 1);
      chosen.time = t;

      this.mixer.update(0);
      applyLegacyWalkStride(this.vocalWalk, this.root, walkStep.walkTimeSec, walkStep.useLegacyStride);
      driveProceduralVocalAndEmissives(this.vocalWalk, this.root, inp);
      this.lastHeadYaw = inp.headYaw ?? 0;
      if (this.lastHeadYaw && this.lookBone) {
        this.lookBone.rotateY(this.lastHeadYaw);
      }

      bs.lastTimeSec = inp.timeSec;
      bs.lastLocalTime = t;
    }

    const h = Math.max(0.35, inp.worldHeight);
    const baseFloorY = inp.floorY ?? 0;
    const hopY = Math.max(0, inp.y - baseFloorY);
    const beatPhase = inp.beat * Math.PI * 2 + inp.phaseIndex * 0.7;
    const applySinGroove = inp.performing && !inp.poseDrivenGroove;
    const grooveAmt = applySinGroove
      ? (0.5 - 0.5 * Math.cos(beatPhase)) * (inp.singing ? 0.024 : 0.014)
      : 0;
    const grooveSy = 1 - grooveAmt;
    const grooveSx = 1 / Math.sqrt(grooveSy);
    const grooveSway = applySinGroove ? Math.sin(beatPhase * 0.5) * (inp.singing ? 0.045 : 0.024) : 0;
    const breath = inp.poseDrivenGroove ? 1 : 1 + Math.sin(inp.timeSec * 2.1 + inp.phaseIndex) * 0.008;
    const yawRad = this.yawOffsetRad + inp.rotY + (inp.facing < 0 ? -0.35 : 0);

    const bodySy = Math.max(0.2, h * inp.stretchY * breath * grooveSy);
    this.group.position.set(inp.x, baseFloorY, inp.z);
    this.bodyGroup.position.set(0, hopY, 0);
    this.bodyGroup.rotation.set(0, yawRad, inp.leanRad + grooveSway);
    this.bodyGroup.scale.set(h * inp.squashX * grooveSx, bodySy, h * grooveSx);
    this.root.position.set(this.bindRootX, this.bindRootY, this.bindRootZ);
    this.group.updateMatrixWorld(true);

    const baseOrder = zRenderOrder(inp.z);
    this.shadowMesh.position.set(0, 0.002, 0);
    this.shadowMesh.renderOrder = baseOrder - 30;
    const shadowR = clamp(h * 0.28 * (1 - hopY * 0.2), 0.32, 0.76);
    this.shadowMesh.scale.set(shadowR * 2.15, shadowR * 1.4, 1);
    this.shadowMat.opacity = clamp(0.36 - hopY * 0.12, 0.08, 0.36);
    this.floorRing.update(inp, clamp(inp.worldHeight * 0.32, 0.44, 0.86), baseOrder);

    this.headAnchorPos.set(inp.x, baseFloorY + hopY + inp.worldHeight * 0.96, inp.z);
  }

  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.headAnchorPos);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) disposeMaterialResources(m);
        }
      }
    });
    this.shadowMat.dispose();
    this.floorRing.dispose();
  }
}
