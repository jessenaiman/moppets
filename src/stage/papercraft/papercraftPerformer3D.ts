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
  getSlotActiveAspect,
  getSlotActiveUrl,
  subscribeAssetSlot,
  type AssetSlotId,
} from "../studio404AssetSlots.ts";
import {
  getCastLandmarkRig,
  getCastRigContract,
  getInstrumentSpecForCast,
  type CastRigContract,
  type InstrumentCutoutSpec,
} from "./castCutoutSpecs.ts";
import { createComicPerformerTextures, type ComicPerformerTextures } from "./comicCutoutPainter.ts";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import {
  FlowFilmstripPlayer,
  loadCastRigJson,
  normalizeRigAssetUrl,
  type DistanceGaitPose,
  type FuzzHandPoseKey,
  type FuzzHeadStateKey,
  type FuzzVisemeKey,
  type RigJsonSchema,
  type SevenVisemeKey,
} from "./flowFilmstripPlayer.ts";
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
import { TabbyPuppetMesh3D } from "./tabbyPuppetMesh3D.ts";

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

interface ModularRigPart {
  readonly name: string;
  readonly pivot: THREE.Group;
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshStandardMaterial;
  readonly width: number;
  readonly height: number;
  readonly thickness: number;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly isProfile?: boolean;
}

interface ModularRigAssembly {
  readonly schemaId: string;
  readonly root: THREE.Group;
  readonly parts: Map<string, ModularRigPart>;
  readonly visemeTex: Partial<Record<SevenVisemeKey, THREE.Texture>>;
  readonly headStateTex: Partial<Record<FuzzHeadStateKey, THREE.Texture>>;
  readonly handTex: Partial<Record<FuzzHandPoseKey, THREE.Texture>>;
  readonly visemeOverlay?: {
    readonly mesh: THREE.Mesh;
    readonly mat: THREE.MeshStandardMaterial;
  };
  readonly setGlow: (v: number) => void;
}

const RIG_CARD_THICKNESS = 0.008;

function createZeroHaloRigPlane(
  name: string,
  width: number,
  height: number,
  pivotNorm: readonly [number, number],
  options: {
    color?: number;
    emissiveColor?: number;
    emissiveIntensity?: number;
    mirrored?: boolean;
  } = {},
): { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial } {
  const geo = new THREE.PlaneGeometry(width, height);
  // Anchor geometry at normalized top-left pivot [px, py] so rotation happens at the joint.
  const dx = (0.5 - pivotNorm[0]) * width;
  const dy = (pivotNorm[1] - 0.5) * height;
  geo.translate(dx, dy, 0);

  const mat = new THREE.MeshStandardMaterial({
    color: options.color ?? 0xffffff,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.FrontSide,
    emissive: new THREE.Color(options.emissiveColor ?? 0x000000),
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (options.mirrored) {
    mesh.scale.x = -1;
    mat.side = THREE.DoubleSide;
  }
  return { mesh, mat };
}

export class PapercraftPerformer3D implements StageActor3D {
  readonly group = new THREE.Group();
  private readonly yawGroup = new THREE.Group();
  private readonly hingePivot = new THREE.Group();
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly propPivot = new THREE.Group();

  private readonly castId: string;
  private readonly accentColor: string;
  private readonly rigContract: CastRigContract;
  private readonly flowPlayer: FlowFilmstripPlayer;
  private readonly comic: ComicPerformerTextures | null;
  private readonly bodyCard: ExtrudedCardGroup | null = null;
  private tCrossProfileMesh: THREE.Mesh | null = null;
  private tCrossBackMesh: THREE.Mesh | null = null;
  private modularRig: ModularRigAssembly | null = null;
  private modularRigLoaded = false;
  private rigSchema: RigJsonSchema | null = null;
  private cordsLagAngle = 0;
  private lastHeadStateKey: FuzzHeadStateKey = "neutral_404";
  private lastVisemeKey: SevenVisemeKey = "closed";
  private lastHandLeftKey: FuzzHandPoseKey = "neutral";
  private lastHandRightKey: FuzzHandPoseKey = "pick";
  private propCard: ExtrudedCardGroup | null = null;
  private instrumentCard: ExtrudedCardGroup | null = null;
  private instrumentSpec: InstrumentCutoutSpec | undefined;
  private resolvedInstrumentWorldId: string | undefined;
  private armOverlayCanvas: HTMLCanvasElement | null = null;
  private armOverlayCtx: CanvasRenderingContext2D | null = null;
  private armOverlayTex: THREE.CanvasTexture | null = null;
  private armOverlayMesh: THREE.Mesh | null = null;
  private lastArmKey = "";
  private subscribedInstrumentSlot: AssetSlotId | null = null;
  private readonly slotUnsubs: Array<() => void> = [];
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
  private tabbyPuppet: TabbyPuppetMesh3D | null = null;
  private pawShadowL: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } | null = null;
  private pawShadowR: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } | null = null;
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
    this.rigContract = getCastRigContract(canon);
    this.flowPlayer = new FlowFilmstripPlayer({
      stepLength: this.rigContract.stepLength,
      legLength: this.rigContract.legLength,
    });
    this.group.name = `papercraft-actor:${castId}`;
    this.group.userData.pickActorCastId = castId;
    this.group.userData.clips = () => this.clips();
    this.group.userData.setGlow = (v: number) => this.setGlow(v);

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
      this.bodyCard.userData.frontMesh.name = `${canon}:front`;
      this.bodyCard.userData.frontMesh.userData.setGlow = (v: number) => this.setGlow(v);
      this.bodyScaleGroup.add(this.bodyCard);

      // Tier-1 papercraft T-crossed card rendering (mechanisms.md Sec 12):
      // mirrored back + 90° profile card wholly behind frontal card (zero white sticker rim).
      if (this.rigContract.tCardCrossed) {
        const cardW = this.comic.bodyAspect;
        const cardH = 1.0;
        const backGeo = new THREE.PlaneGeometry(cardW, cardH);
        backGeo.translate(0, cardH * 0.5, 0);
        const backMat = new THREE.MeshStandardMaterial({
          map: this.comic.bodyTexture,
          color: new THREE.Color(0xe2d4be),
          alphaTest: 0.4,
          roughness: 0.96,
          metalness: 0.0,
          side: THREE.FrontSide,
        });
        const backMesh = new THREE.Mesh(backGeo, backMat);
        backMesh.name = `${canon}:back`;
        backMesh.position.set(0, 0, -0.012);
        backMesh.rotation.y = Math.PI;
        backMesh.castShadow = true;
        backMesh.receiveShadow = true;
        this.bodyCard.add(backMesh);
        this.tCrossBackMesh = backMesh;

        if (this.rigContract.tCardBackUrl) {
          getOrLoadInstrumentTexture(this.rigContract.tCardBackUrl, (tex) => {
            backMat.map = tex;
            backMat.needsUpdate = true;
          });
        }
        if (this.rigContract.glowMaskUrl && this.bodyCard.userData.frontMat) {
          const frontMat = this.bodyCard.userData.frontMat as THREE.MeshStandardMaterial;
          getOrLoadInstrumentTexture(this.rigContract.glowMaskUrl, (tex) => {
            frontMat.emissiveMap = tex;
            frontMat.needsUpdate = true;
          });
        }

        const profileDepth = Math.max(0.18, cardW * 0.42);
        const profileH = 0.88; // Strictly below frontal card top so profile never pokes above crown
        const profileGeo = new THREE.PlaneGeometry(profileDepth, profileH);
        profileGeo.translate(0, profileH * 0.5, 0);
        const profileMat = new THREE.MeshStandardMaterial({
          map: this.comic.bodyTexture,
          color: new THREE.Color(0xd2c2a8),
          alphaTest: 0.4,
          roughness: 0.98,
          metalness: 0.0,
          side: THREE.DoubleSide,
        });
        const profileMesh = new THREE.Mesh(profileGeo, profileMat);
        profileMesh.name = `${canon}:profile`;
        profileMesh.rotation.y = Math.PI / 2;
        // Wholly behind frontal + back cards (`front edge` at `-0.024`, never crossing face/body)
        profileMesh.position.set(0, 0, -(0.024 + profileDepth * 0.5));
        profileMesh.castShadow = true;
        profileMesh.receiveShadow = true;
        this.bodyCard.add(profileMesh);
        this.tCrossProfileMesh = profileMesh;

        if (this.rigContract.tCardProfileUrl) {
          getOrLoadInstrumentTexture(this.rigContract.tCardProfileUrl, (tex) => {
            profileMat.map = tex;
            profileMat.needsUpdate = true;
          });
        }
      }

      if (!this.rigContract.armsBaked && this.rigContract.rigJsonUrl) {
        void this.initModularRigFromJson(this.rigContract.rigJsonUrl);
      }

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

    if (canon === "tabby") {
      if (this.bodyCard) this.bodyCard.visible = false;
      if (this.propCard) this.propCard.visible = false;
      this.tabbyPuppet = new TabbyPuppetMesh3D(castId, () => {
        if (this.bodyCard) this.bodyCard.visible = false;
        if (this.propCard) this.propCard.visible = false;
      });
      this.bodyScaleGroup.add(this.tabbyPuppet.root);
      this.pawShadowL = createContactShadowMesh(0.46);
      this.pawShadowR = createContactShadowMesh(0.46);
      this.yawGroup.add(this.pawShadowL.mesh, this.pawShadowR.mesh);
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

  private async initModularRigFromJson(rigUrl: string): Promise<void> {
    if (this.modularRigLoaded) return;
    this.modularRigLoaded = true;
    const schema = await loadCastRigJson(rigUrl);
    if (!schema || schema.armsBaked) return;
    this.rigSchema = schema;

    const root = new THREE.Group();
    root.name = `${schema.id}:modular-rig`;
    const parts = new Map<string, ModularRigPart>();
    const visemeTex: Partial<Record<SevenVisemeKey, THREE.Texture>> = {};
    const headStateTex: Partial<Record<FuzzHeadStateKey, THREE.Texture>> = {};
    const handTex: Partial<Record<FuzzHandPoseKey, THREE.Texture>> = {};

    const defaultPartLayout: Record<
      string,
      { w: number; h: number; x: number; y: number; z: number; rotZ?: number }
    > = {
      pelvis: { w: 0.16, h: 0.09, x: 0, y: 0.34, z: 0.0 },
      leg_l: { w: 0.12, h: 0.34, x: -0.075, y: 0.34, z: -0.01 },
      leg_r: { w: 0.12, h: 0.34, x: 0.075, y: 0.34, z: 0.01 },
      torso: { w: 0.3, h: 0.38, x: 0, y: 0.34, z: 0.02 },
      head: { w: 0.32, h: 0.3, x: 0, y: 0.68, z: 0.032 },
      cords: { w: 0.44, h: 0.22, x: -0.01, y: 0.8, z: -0.022 },
      upper_arm_l: { w: 0.13, h: 0.2, x: -0.105, y: 0.58, z: 0.008 },
      forearm_l: { w: 0.064, h: 0.21, x: -0.141, y: 0.462, z: 0.044 },
      hand_l: { w: 0.105, h: 0.08, x: -0.141, y: 0.292, z: 0.032, rotZ: -Math.PI / 2 },
      upper_arm_r: { w: 0.13, h: 0.2, x: 0.105, y: 0.58, z: 0.008 },
      forearm_r: { w: 0.064, h: 0.21, x: 0.141, y: 0.462, z: 0.092 },
      hand_r: { w: 0.11, h: 0.075, x: 0.141, y: 0.292, z: 0.08, rotZ: -Math.PI / 2 - 0.25 },
      guitar_stringless: { w: 0.22, h: 0.58, x: 0.02, y: 0.44, z: 0.068, rotZ: 0.52 },
    };

    const tallyPartLayout: Record<
      string,
      { w: number; h: number; x: number; y: number; z: number; rotZ?: number }
    > = {
      leg_l: { w: 0.095, h: 0.26, x: -0.062, y: 0.24, z: 0.0 },
      leg_r: { w: 0.095, h: 0.26, x: 0.062, y: 0.24, z: 0.01 },
      torso_ribcage: { w: 0.3, h: 0.4, x: 0, y: 0.262, z: 0.02 },
      wing_l: { w: 0.275, h: 0.16, x: -0.118, y: 0.515, z: 0.03 },
      wing_r: { w: 0.275, h: 0.16, x: 0.118, y: 0.515, z: 0.04 },
      cloak_closed: { w: 0.49, h: 0.366, x: 0, y: 0.54, z: 0.05 },
      antenna_stub: { w: 0.095, h: 0.018, x: 0.072, y: 0.778, z: 0.052, rotZ: -1.95 },
      antenna_long: { w: 0.23, h: 0.027, x: -0.14, y: 0.766, z: 0.062, rotZ: -0.82 },
      clothespin_c47: { w: 0.115, h: 0.038, x: 0.115, y: 0.764, z: 0.062, rotZ: 0.88 },
      ticker_strip: { w: 0.34, h: 0.046, x: 0.138, y: 0.61, z: 0.062 },
      head: { w: 0.31, h: 0.225, x: 0, y: 0.578, z: 0.072 },
      dome_red: { w: 0.08, h: 0.098, x: -0.005, y: 0.786, z: 0.082 },
    };

    const tabbyPartLayout: Record<
      string,
      { w: number; h: number; x: number; y: number; z: number; rotZ?: number }
    > = {
      pelvis: { w: 0.16, h: 0.09, x: 0, y: 0.34, z: 0.0 },
      leg_l: { w: 0.1, h: 0.34, x: -0.055, y: 0.34, z: -0.01 },
      leg_r: { w: 0.1, h: 0.34, x: 0.055, y: 0.34, z: 0.01 },
      torso: { w: 0.26, h: 0.36, x: 0, y: 0.34, z: 0.02 },
      head: { w: 0.3, h: 0.28, x: 0, y: 0.67, z: 0.032 },
      upper_arm_l: { w: 0.11, h: 0.19, x: -0.115, y: 0.61, z: 0.044 },
      forearm_l: { w: 0.08, h: 0.2, x: -0.135, y: 0.46, z: 0.056 },
      upper_arm_r: { w: 0.11, h: 0.19, x: 0.115, y: 0.61, z: 0.044 },
      forearm_r: { w: 0.08, h: 0.2, x: 0.135, y: 0.46, z: 0.056 },
    };

    const partLayout =
      schema.id === "tally"
        ? tallyPartLayout
        : schema.id === "tabby"
          ? tabbyPartLayout
          : defaultPartLayout;

    const loadTex = (src: string, onReady: (tex: THREE.Texture) => void): void => {
      const url = normalizeRigAssetUrl(src);
      getOrLoadInstrumentTexture(url, onReady);
    };

    for (const [name, layer] of Object.entries(schema.layers)) {
      const layout = partLayout[name];
      if (!layout) continue;
      const pivot = new THREE.Group();
      pivot.name = `${schema.id}:${name}:pivot`;
      pivot.position.set(layout.x, layout.y, layout.z);
      if (layout.rotZ !== undefined) pivot.rotation.z = layout.rotZ;
      const isHeadGlow = name === "head" && schema.id === "fuzz";
      const isDome = name === "dome_red";
      const { mesh, mat } = createZeroHaloRigPlane(
        `${schema.id}:${name}`,
        layout.w,
        layout.h,
        layer.pivot,
        {
          emissiveColor: isDome ? 0xdc2626 : isHeadGlow ? 0xf59e0b : 0x000000,
          emissiveIntensity: isDome ? 0.55 : isHeadGlow ? 0.35 : 0,
        },
      );
      mesh.userData.pickActorCastId = this.castId;
      pivot.add(mesh);
      root.add(pivot);

      parts.set(name, {
        name,
        pivot,
        mesh,
        mat,
        width: layout.w,
        height: layout.h,
        thickness: RIG_CARD_THICKNESS,
        baseX: layout.x,
        baseY: layout.y,
        baseZ: layout.z,
      });

      loadTex(layer.src, (tex) => {
        mat.map = tex;
        if (isHeadGlow || isDome) mat.emissiveMap = tex;
        mat.needsUpdate = true;
      });

      if (layer.visemes) {
        for (const [vk, vSrc] of Object.entries(layer.visemes)) {
          loadTex(vSrc, (tex) => {
            visemeTex[vk as SevenVisemeKey] = tex;
          });
        }
      }
      if (layer.states) {
        for (const [sk, sSrc] of Object.entries(layer.states)) {
          loadTex(sSrc, (tex) => {
            headStateTex[sk as FuzzHeadStateKey] = tex;
          });
        }
      }
      if (layer.replacements) {
        for (const [hk, hSrc] of Object.entries(layer.replacements)) {
          loadTex(hSrc, (tex) => {
            handTex[hk as FuzzHandPoseKey] = tex;
          });
        }
      }
    }

    const guitarSpec = schema.props?.guitar_stringless;
    if (guitarSpec) {
      const gl = partLayout.guitar_stringless;
      const pivot = new THREE.Group();
      pivot.name = `${schema.id}:guitar_stringless:pivot`;
      pivot.position.set(gl.x, gl.y, gl.z);
      pivot.rotation.z = gl.rotZ ?? 0.52;
      const { mesh, mat } = createZeroHaloRigPlane(
        `${schema.id}:guitar_stringless`,
        gl.w,
        gl.h,
        guitarSpec.pivot,
      );
      mesh.userData.pickActorCastId = this.castId;
      pivot.add(mesh);
      root.add(pivot);
      parts.set("guitar_stringless", {
        name: "guitar_stringless",
        pivot,
        mesh,
        mat,
        width: gl.w,
        height: gl.h,
        thickness: RIG_CARD_THICKNESS,
        baseX: gl.x,
        baseY: gl.y,
        baseZ: gl.z,
      });
      const baseGuitarAspect = gl.w / gl.h;
      const applyGuitarVariant = (url: string, aspect?: number): void => {
        loadTex(url, (tex) => {
          mat.map = tex;
          mat.needsUpdate = true;
          mesh.scale.x = (aspect ?? baseGuitarAspect) / baseGuitarAspect;
        });
      };
      applyGuitarVariant(
        getSlotActiveUrl("instrument:s404-overdrive-guitar"),
        getSlotActiveAspect("instrument:s404-overdrive-guitar", baseGuitarAspect),
      );
      this.slotUnsubs.push(
        subscribeAssetSlot("instrument:s404-overdrive-guitar", (_slotId, variant) => {
          applyGuitarVariant(variant.url, variant.aspect);
        }),
      );
    }

    // Attach hierarchical rig chains while preserving world base coordinates on each ModularRigPart for `clips()`.
    const parentChainsByCast: Record<string, ReadonlyArray<readonly [string, string]>> = {
      fuzz: [
        ["head", "torso"],
        ["cords", "head"],
        ["upper_arm_l", "torso"],
        ["forearm_l", "upper_arm_l"],
        ["hand_l", "forearm_l"],
        ["upper_arm_r", "torso"],
        ["forearm_r", "upper_arm_r"],
        ["hand_r", "forearm_r"],
        ["guitar_stringless", "torso"],
      ],
      tally: [
        ["cloak_closed", "torso_ribcage"],
        ["wing_l", "torso_ribcage"],
        ["wing_r", "torso_ribcage"],
        ["head", "torso_ribcage"],
        ["dome_red", "head"],
        ["antenna_long", "head"],
        ["antenna_stub", "head"],
        ["clothespin_c47", "head"],
        ["ticker_strip", "head"],
      ],
    };
    const parentChain = parentChainsByCast[schema.id];
    if (parentChain) {
      for (const [childName, parentName] of parentChain) {
        const child = parts.get(childName);
        const parent = parts.get(parentName);
        if (!child || !parent) continue;
        child.pivot.position.set(
          child.baseX - parent.baseX,
          child.baseY - parent.baseY,
          child.baseZ - parent.baseZ,
        );
        parent.pivot.add(child.pivot);
      }
    }

    // Tier-1 T-crossed profile card wholly behind modular rig (`z <= -0.03`)
    if (this.rigContract.tCardCrossed) {
      const profDepth = schema.id === "tally" ? 0.3 : 0.22;
      const profH = schema.id === "tally" ? 0.84 : 0.86;
      const pivot = new THREE.Group();
      pivot.name = `${schema.id}:profile:pivot`;
      pivot.position.set(0, 0, -(0.03 + profDepth * 0.5));
      pivot.rotation.y = Math.PI / 2;
      const { mesh, mat } = createZeroHaloRigPlane(
        `${schema.id}:profile`,
        profDepth,
        profH,
        [0.5, 1.0],
        { color: 0xd2c2a8 },
      );
      mat.side = THREE.DoubleSide;
      if (this.comic) {
        mat.map = this.comic.bodyTexture;
        mat.needsUpdate = true;
      }
      if (this.rigContract.tCardProfileUrl) {
        loadTex(this.rigContract.tCardProfileUrl, (tex) => {
          mat.map = tex;
          mat.needsUpdate = true;
        });
      }
      pivot.add(mesh);
      root.add(pivot);
      parts.set("profile", {
        name: "profile",
        pivot,
        mesh,
        mat,
        width: profDepth,
        height: profH,
        thickness: RIG_CARD_THICKNESS,
        baseX: 0,
        baseY: 0,
        baseZ: -(0.03 + profDepth * 0.5),
        isProfile: true,
      });
    }

    const headPart = parts.get("head");
    const domePart = parts.get("dome_red");

    let visemeOverlay: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial } | undefined;
    if (headPart && (schema.id === "tally" || schema.id === "tabby")) {
      const headLayer = schema.layers.head;
      const headCenterX = headLayer ? (0.5 - headLayer.pivot[0]) * headPart.width : 0;
      const headCenterY = headLayer ? (headLayer.pivot[1] - 0.5) * headPart.height : 0;
      const patch =
        schema.id === "tally"
          ? { w: 0.088, h: 0.076, x: 0.0, y: -0.061 }
          : { w: 0.14, h: 0.062, x: 0.0, y: -0.085 };
      const { mesh: vMesh, mat: vMat } = createZeroHaloRigPlane(
        `${schema.id}:viseme-overlay`,
        patch.w,
        patch.h,
        [0.5, 0.5],
      );
      vMesh.position.set(headCenterX + patch.x, headCenterY + patch.y, 0.004);
      vMesh.castShadow = false;
      vMesh.receiveShadow = false;
      headPart.pivot.add(vMesh);
      visemeOverlay = { mesh: vMesh, mat: vMat };
      const closedSrc = headLayer?.visemes?.closed;
      if (closedSrc) {
        loadTex(closedSrc, (tex) => {
          vMat.map = tex;
          vMat.needsUpdate = true;
        });
      }
    }

    const setGlow = (v: number): void => {
      const clamped = Math.max(0, v);
      if (headPart && schema.id === "fuzz") {
        headPart.mat.emissiveIntensity = clamped;
      }
      if (domePart) {
        domePart.mat.emissiveIntensity = 0.4 + clamped * 0.95;
      }
    };
    if (headPart && schema.id === "fuzz") {
      headPart.mesh.userData.setGlow = setGlow;
    }

    this.modularRig = {
      schemaId: schema.id,
      root,
      parts,
      visemeTex,
      headStateTex,
      handTex,
      visemeOverlay,
      setGlow,
    };
    this.bodyScaleGroup.add(root);

    // Hide fallback single-card & legacy prop/IK overlay so there are zero double-arms or double-guitars
    if (this.bodyCard) this.bodyCard.visible = false;
    if (this.propCard) this.propCard.visible = false;
    if (this.instrumentCard) this.instrumentCard.visible = false;
    if (this.armOverlayMesh) this.armOverlayMesh.visible = false;
  }

  /** Modulate emissive glow mask intensity across T-crossed card & modular rig sockets. */
  setGlow(v: number): void {
    const clamped = Math.max(0, v);
    if (this.bodyCard) {
      this.bodyCard.userData.frontMat.emissiveIntensity = clamped;
    }
    this.modularRig?.setGlow(clamped);
    this.tabbyPuppet?.setGlow(clamped);
  }

  private syncTabbyPawShadows(h: number, baseOrder: number, isStanding: boolean, foldFlat: boolean): void {
    if (!this.pawShadowL || !this.pawShadowR) return;
    const visible = isStanding && !foldFlat;
    this.pawShadowL.mesh.visible = visible;
    this.pawShadowR.mesh.visible = visible;
    if (!visible) return;
    const w = h * 0.22;
    const d = h * 0.14;
    this.pawShadowL.mesh.position.set(-h * 0.106, 0.002, 0.004);
    this.pawShadowL.mesh.scale.set(w, d, 1);
    this.pawShadowL.mesh.renderOrder = baseOrder - 29;
    this.pawShadowR.mesh.position.set(h * 0.09, 0.002, 0.004);
    this.pawShadowR.mesh.scale.set(w, d, 1);
    this.pawShadowR.mesh.renderOrder = baseOrder - 29;
  }

  /**
   * Check card-to-card interpenetration at standing + across two stride cycles (`mechanisms.md` Sec 12).
   * Returns count of clipping card pairs (`0` when clean).
   */
  clips(): number {
    const testPhases = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5].map((k) => k * Math.PI);
    const clipPairs = new Set<string>();

    if (this.modularRig) {
      const entries = Array.from(this.modularRig.parts.values());
      for (const ph of testPhases) {
        const gait = ph === 0 ? 0 : 1;
        const s = Math.sin(ph);
        const legSwing = gait * 0.42 * s;
        const armSwing = gait * 0.24 * Math.cos(ph);

        const boxes = entries.map((p) => {
          let rotZ = p.pivot.rotation.z;
          if (p.name === "leg_l") rotZ = legSwing;
          else if (p.name === "leg_r") rotZ = -legSwing;
          else if (p.name === "upper_arm_l") rotZ = armSwing;
          else if (p.name === "upper_arm_r") rotZ = -armSwing;

          const cos = Math.abs(Math.cos(rotZ));
          const sin = Math.abs(Math.sin(rotZ));
          const halfW = p.isProfile ? p.thickness * 0.5 : (p.width * cos + p.height * sin) * 0.5;
          const halfH = (p.width * sin + p.height * cos) * 0.5;
          const halfZ = p.isProfile ? p.width * 0.5 : p.thickness * 0.5;
          const cy = p.baseY + (p.isProfile ? p.height * 0.5 : 0);
          return {
            name: p.name,
            minX: p.baseX - halfW,
            maxX: p.baseX + halfW,
            minY: cy - halfH,
            maxY: cy + halfH,
            minZ: p.baseZ - halfZ,
            maxZ: p.baseZ + halfZ,
          };
        });

        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
            const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
            const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
            if (ox > 0.002 && oy > 0.002 && oz > 0.001) {
              clipPairs.add(`${a.name}/${b.name}`);
            }
          }
        }
      }
      return clipPairs.size;
    }

    // Fallback check for T-crossed single card: verify profile card stays wholly behind front & back cards.
    if (this.bodyCard && this.tCrossProfileMesh && this.tCrossBackMesh) {
      const profileDepth = (this.tCrossProfileMesh.geometry as THREE.PlaneGeometry).parameters.width;
      const profileFrontZ = this.tCrossProfileMesh.position.z + profileDepth * 0.5;
      const backZ = this.tCrossBackMesh.position.z;
      if (profileFrontZ >= backZ - 0.002) {
        return 1;
      }
    }
    return 0;
  }

  private syncModularRigPose(
    inp: PerformerUpdateInput,
    gaitPose: DistanceGaitPose,
    dt: number,
  ): void {
    const rig = this.modularRig;
    if (!rig) return;

    const legL = rig.parts.get("leg_l");
    const legR = rig.parts.get("leg_r");
    if (legL) {
      legL.pivot.rotation.z = gaitPose.legLAngle * 0.55;
      legL.pivot.position.y = legL.baseY + gaitPose.legLLift;
    }
    if (legR) {
      legR.pivot.rotation.z = gaitPose.legRAngle * 0.55;
      legR.pivot.position.y = legR.baseY + gaitPose.legRLift;
    }

    const torso = rig.parts.get("torso");
    if (torso) {
      torso.pivot.rotation.z = gaitPose.torsoLagRad;
    }

    const singGroove = inp.singing
      ? Math.sin(inp.beat * Math.PI * 2) * clamp(inp.level, 0.25, 1) * 0.045
      : 0;
    const gestureClip = (inp.actionClip ?? "").toLowerCase();
    const isGestureActive = Boolean(gestureClip && gestureClip !== "idle" && gestureClip !== "stand");
    const gestureHeadTilt = isGestureActive ? Math.sin(inp.timeSec * 5.2) * 0.08 : 0;

    const head = rig.parts.get("head");
    if (head) {
      head.pivot.rotation.z =
        gaitPose.headNodRad +
        (inp.headRoll ?? 0) * 0.5 +
        (rig.schemaId === "tally" ? singGroove * 0.9 + gestureHeadTilt : 0);
      head.pivot.rotation.y = (inp.headYaw ?? 0) * 0.4;

      const headState = this.flowPlayer.resolveHeadState(
        inp.singing,
        inp.gagActive,
        inp.level,
        inp.actionClip,
      );
      const useSevenVisemes = Object.keys(rig.visemeTex).length > 4;
      const viseme: SevenVisemeKey = useSevenVisemes
        ? this.flowPlayer.resolveSevenViseme(
            inp.artic,
            inp.singing,
            inp.mouthOpen,
            inp.level,
          )
        : this.flowPlayer.resolveViseme(
            inp.artic,
            inp.singing,
            inp.mouthOpen,
            inp.level,
          );
      if (viseme !== this.lastVisemeKey || headState !== this.lastHeadStateKey) {
        this.lastVisemeKey = viseme;
        this.lastHeadStateKey = headState;
        if (rig.visemeOverlay) {
          // Tally & Tabby use compact mouth/grille patch sprites on a child plane over head.
          const patchTex = rig.visemeTex[viseme] ?? rig.visemeTex.closed;
          if (patchTex && rig.visemeOverlay.mat.map !== patchTex) {
            rig.visemeOverlay.mat.map = patchTex;
            rig.visemeOverlay.mat.needsUpdate = true;
          }
        } else {
          const nextTex =
            (viseme !== "closed" ? rig.visemeTex[viseme] : undefined) ??
            rig.headStateTex[headState] ??
            rig.visemeTex.closed;
          if (nextTex && head.mat.map !== nextTex) {
            head.mat.map = nextTex;
            head.mat.emissiveMap = nextTex;
            head.mat.needsUpdate = true;
          }
        }
      }
      const dome = rig.parts.get("dome_red");
      if (dome) {
        dome.mat.emissiveIntensity = inp.singing
          ? 0.85 + 0.75 * clamp(inp.level, 0, 1)
          : 0.35 + 0.2 * Math.sin(inp.timeSec * 3.2);
      }
      const glowTarget = headState === "no_net_overdrive" ? 1.85 : inp.singing ? 1.15 : 0.35;
      rig.setGlow(glowTarget);
    }

    const cloakClosed = rig.parts.get("cloak_closed");
    const torsoRibcage = rig.parts.get("torso_ribcage");
    const wingL = rig.parts.get("wing_l");
    const wingR = rig.parts.get("wing_r");
    const wingsSpread = inp.singing && inp.level >= 0.35;
    if (torsoRibcage) {
      // Keep torso_ribcage pivot always visible so child head/cloak/wings stay mounted;
      // keep mesh visible too so steel neck post & lower cable loops connect head to legs at rest & spread.
      torsoRibcage.pivot.visible = true;
      torsoRibcage.mesh.visible = true;
      torsoRibcage.pivot.rotation.z = gaitPose.torsoLagRad + singGroove * 0.55;
    }
    if (cloakClosed) {
      // Show closed cloak at rest; swap to spread wings over ribcage when singing loudly.
      cloakClosed.pivot.visible = !wingsSpread;
      cloakClosed.pivot.rotation.z = -gaitPose.torsoLagRad * 0.15;
    }
    const flapAngle = wingsSpread ? 0.3 + Math.sin(inp.beat * Math.PI * 2) * 0.16 : 0;
    if (wingL) {
      wingL.pivot.visible = wingsSpread;
      wingL.pivot.rotation.z = -flapAngle;
    }
    if (wingR) {
      wingR.pivot.visible = wingsSpread;
      wingR.pivot.rotation.z = flapAngle;
    }

    const antennaLong = rig.parts.get("antenna_long");
    if (antennaLong) {
      antennaLong.pivot.rotation.z =
        -0.82 - gaitPose.headNodRad * 0.6 + wobble(inp.timeSec * 2.1, 0.7) * 0.08;
    }
    const clothespin = rig.parts.get("clothespin_c47");
    if (clothespin) {
      clothespin.pivot.rotation.z = 0.88 + gaitPose.headNodRad * 0.45 + singGroove * 0.8;
    }
    const tickerStrip = rig.parts.get("ticker_strip");
    if (tickerStrip) {
      tickerStrip.pivot.rotation.z =
        -gaitPose.torsoLagRad * 0.6 +
        (inp.singing || isGestureActive ? Math.sin(inp.beat * Math.PI * 2) * 0.14 : 0);
    }

    // 3-frame follow-through lag on Fuzz's head cords (`followThroughLagFrames: 3`)
    const cords = rig.parts.get("cords");
    if (cords) {
      const targetCord = -gaitPose.torsoLagRad * 1.8 - gaitPose.rollRad * 1.4;
      const lagBlend = 1 - Math.exp(-12 * Math.max(1 / 120, dt));
      this.cordsLagAngle += (targetCord - this.cordsLagAngle) * lagBlend;
      cords.pivot.rotation.z = clamp(this.cordsLagAngle, (-12 * Math.PI) / 180, (12 * Math.PI) / 180);
    }

    const strum = inp.performing || inp.singing ? Math.sin(inp.beat * Math.PI * 2) * 0.24 : 0;
    const upperL = rig.parts.get("upper_arm_l");
    const forearmL = rig.parts.get("forearm_l");
    const handL = rig.parts.get("hand_l");
    const upperR = rig.parts.get("upper_arm_r");
    const forearmR = rig.parts.get("forearm_r");
    const handR = rig.parts.get("hand_r");

    const hasGuitar = Boolean(rig.parts.get("guitar_stringless"));
    if (hasGuitar) {
      if (upperL) upperL.pivot.rotation.z = gaitPose.armLAngle - 0.04;
      if (forearmL) forearmL.pivot.rotation.z = 0.55 + strum * 0.18;
      if (upperR) upperR.pivot.rotation.z = gaitPose.armRAngle + 0.04;
      if (forearmR) forearmR.pivot.rotation.z = -0.82 - strum * 0.55;
    } else {
      if (upperL) upperL.pivot.rotation.z = gaitPose.armLAngle + 0.12;
      if (forearmL) forearmL.pivot.rotation.z = -0.35 + strum * 0.25;
      if (upperR) upperR.pivot.rotation.z = gaitPose.armRAngle - 0.12;
      if (forearmR) forearmR.pivot.rotation.z = 0.42 + strum * 0.7;
    }

    const handPoses = this.flowPlayer.resolveHandPoses(
      inp.performing,
      inp.singing,
      Boolean(rig.parts.get("guitar_stringless")),
      inp.actionClip,
    );
    if (handL && handPoses.left !== this.lastHandLeftKey) {
      this.lastHandLeftKey = handPoses.left;
      const tex = rig.handTex[handPoses.left];
      if (tex) {
        handL.mat.map = tex;
        handL.mat.needsUpdate = true;
      }
    }
    if (handR && handPoses.right !== this.lastHandRightKey) {
      this.lastHandRightKey = handPoses.right;
      const tex = rig.handTex[handPoses.right];
      if (tex) {
        handR.mat.map = tex;
        handR.mat.needsUpdate = true;
      }
    }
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

  private mountInstrumentCard(spec: InstrumentCutoutSpec, worldId: string): void {
    const extruder = getExtruder();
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
  }

  private ensureInstrumentRig(worldId: string): void {
    if (this.resolvedInstrumentWorldId === worldId) return;
    this.resolvedInstrumentWorldId = worldId;
    if (!this.rigContract.armsBaked && this.rigContract.rigJsonUrl) {
      // Modular rig (`rig.json`) owns its aligned stringless prop & articulated elbow-split arms.
      return;
    }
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

    this.mountInstrumentCard(spec, worldId);

    if (
      (spec.id === "s404-overdrive-guitar" || spec.id === "s404-upright-synth-bass") &&
      !this.subscribedInstrumentSlot
    ) {
      const slotId: AssetSlotId = `instrument:${spec.id}`;
      this.subscribedInstrumentSlot = slotId;
      this.slotUnsubs.push(
        subscribeAssetSlot(slotId, () => {
          const updated = getInstrumentSpecForCast(this.castId, this.resolvedInstrumentWorldId);
          if (updated && this.resolvedInstrumentWorldId) {
            this.instrumentSpec = updated;
            this.mountInstrumentCard(updated, this.resolvedInstrumentWorldId);
          }
        }),
      );
    }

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
    const h = this.tabbyPuppet ? Math.max(0.05, inp.worldHeight) : Math.max(0.42, inp.worldHeight);
    const foldFlat = Boolean(inp.foldFlat);
    const wantUp = inp.popupActive !== false;

    if (inp.staticCutout) {
      this.hinge.foldLayer = inp.phaseIndex;
      this.hinge.setBaseY(0);
      this.hinge.setState(wantUp, foldFlat, false);
      if (this.tabbyPuppet) {
        if (this.bodyCard) this.bodyCard.visible = false;
        if (this.propCard) this.propCard.visible = false;
        this.tabbyPuppet.root.visible = true;
        this.tabbyPuppet.update({
          inp: { ...inp, singing: false, performing: false, level: 0, mouthOpen: false },
          gaitGo: 0,
          gaitPhase: 0,
          dt: 1 / 60,
        });
      } else if (this.modularRig) {
        this.modularRig.root.visible = this.hinge.isUp && !foldFlat;
        if (this.bodyCard) {
          this.bodyCard.visible = !this.hinge.isUp || foldFlat;
        }
        this.syncModularRigPose(
          {
            ...inp,
            singing: false,
            performing: false,
            level: 0,
            mouthOpen: false,
            gagActive: false,
            actionClip: null,
            headYaw: 0,
            headRoll: 0,
            artic: undefined,
          },
          {
            phase: 0,
            gait: 0,
            hopY: 0,
            rollRad: 0,
            yawRad: 0,
            legLAngle: 0,
            legLLift: 0,
            legRAngle: 0,
            legRLift: 0,
            armLAngle: 0,
            armRAngle: 0,
            torsoLagRad: 0,
            headNodRad: 0,
            footfallCrossed: false,
          },
          1 / 60,
        );
      }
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
      this.bodyScaleGroup.scale.set(h, h, this.tabbyPuppet ? h : 1);
      this.propPivot.rotation.z = 0;

      const baseOrder = zRenderOrder(inp.z);
      const isStanding = this.hinge.isUp;
      const shadowR = clamp(h * (isStanding ? 0.28 : 0.36), this.tabbyPuppet ? 0.07 : 0.3, 0.8);
      this.shadowMesh.position.set(0, 0.002, isStanding ? 0 : -h * 0.38);
      this.shadowMesh.scale.set(shadowR * 2.0, shadowR * (isStanding ? 0.85 : 2.1), 1);
      this.shadowMesh.renderOrder = baseOrder - 30;
      this.shadowMat.opacity = this.tabbyPuppet ? (isStanding ? 0.16 : 0.12) : isStanding ? 0.3 : 0.16;
      this.syncTabbyPawShadows(h, baseOrder, isStanding, foldFlat);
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

    // Measure real planar distance moved for distance-driven gait (`moved / stepLength * Math.PI`, never time)
    let distMoved = 0;
    let planarSpeed = 0;
    if (!timeJump && Number.isFinite(this.prevX) && Number.isFinite(this.prevZ)) {
      distMoved = Math.hypot(inp.x - this.prevX, inp.z - this.prevZ);
      planarSpeed = distMoved / Math.max(1e-3, dt);
    }
    this.prevX = inp.x;
    this.prevZ = inp.z;

    if (timeJump) {
      this.flowPlayer.reset();
    }
    const hasInstrument = Boolean(this.instrumentSpec || this.modularRig);
    const distancePose = this.flowPlayer.stepDistanceGait(distMoved, dt, planarSpeed, 1.9, hasInstrument);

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
    } else {
      this.localGaitPhase = (((distancePose.phase / (Math.PI * 2)) % 1) + 1) % 1;
    }

    const gaitPose = this.walkGait.pose(this.localGaitPhase, gaitGo);
    // Geometric leg-reach hip height from distance gait (`motion.md` Sec 8); Tabby's SkinnedMesh lifts each swing paw directly while keeping the stance paw planted on Y=0!
    const gaitLiftM = distancePose.hopY * h;
    const hopY = this.tabbyPuppet ? 0 : Math.max(0, rawHopY + gaitLiftM);

    this.hinge.foldLayer = inp.phaseIndex;
    this.hinge.setBaseY(hopY);
    this.hinge.setState(wantUp, foldFlat, timeJump);

    if (!timeJump && planarSpeed > 0.02) {
      // Real rolling caster wheel spin (`v * dt / r`, wheel radius ~0.045m)
      this.wheelSpinRad = (this.wheelSpinRad + (planarSpeed * dt) / 0.045) % (Math.PI * 2);
    }

    // Trigger GSAP Squash & Stretch + Pendulum/Spring kicks on vocal phrase entry & strong beats (skipped for Tabby's grounded SkinnedMesh)
    if (!this.tabbyPuppet && inp.singing && !this.prevSinging && !timeJump) {
      this.hinge.impulse(0.95, this.propPivot);
      this.propPendulum.kick(2.6);
      this.secondarySpring.kick(2.4);
    }
    this.prevSinging = inp.singing;

    if (!this.tabbyPuppet && inp.performing && (inp.singing || inp.level > 0.2) && !timeJump) {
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
    if (this.tabbyPuppet) {
      this.bodyScaleGroup.rotation.z = 0;
      this.bodyScaleGroup.scale.set(h, h, h);
    } else {
      this.bodyScaleGroup.rotation.z = foldFlat ? 0 : clamp(smoothedLean, -0.22, 0.22);
      this.bodyScaleGroup.scale.set(h * inp.squashX * sx, h * inp.stretchY * sy, 1);
    }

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
      this.armOverlayMesh.visible =
        !this.rigContract.armsBaked &&
        !this.modularRig &&
        this.hinge.isUp &&
        !foldFlat &&
        Boolean(this.instrumentSpec?.showIkArmOverlay);
    }
    if (this.tabbyPuppet) {
      if (this.bodyCard) this.bodyCard.visible = false;
      if (this.propCard) this.propCard.visible = false;
      if (this.instrumentCard) {
        // Stationary floor mic stand stays at Tabby's vocal mark — never slides across the floor glued to her shoes while walking!
        this.instrumentCard.visible = gaitGo <= 0.04 && !foldFlat && this.hinge.isUp && (inp.performing || inp.singing);
      }
      this.tabbyPuppet.root.visible = true;
      this.tabbyPuppet.update({
        inp,
        gaitGo,
        gaitPhase: this.localGaitPhase * Math.PI * 2,
        dt,
      });
    } else {
      this.syncModularRigPose(inp, distancePose, dt);
      if (this.modularRig) {
        this.modularRig.root.visible = this.hinge.isUp && !foldFlat;
        if (this.bodyCard) {
          this.bodyCard.visible = !this.hinge.isUp || foldFlat;
        }
      }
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
    const shadowR = clamp(h * (isStanding ? 0.28 : 0.36), this.tabbyPuppet ? 0.07 : 0.3, 0.8);
    this.shadowMesh.position.set(0, 0.002, isStanding ? 0 : -h * 0.38);
    this.shadowMesh.scale.set(shadowR * 2.0, shadowR * (isStanding ? 0.85 : 2.1), 1);
    this.shadowMesh.renderOrder = baseOrder - 30;
    this.shadowMat.opacity = this.tabbyPuppet
      ? (isStanding ? 0.16 : 0.12)
      : isStanding
        ? clamp(0.34 - hopY * 0.12, 0.08, 0.34)
        : 0.18;
    this.syncTabbyPawShadows(h, baseOrder, isStanding, foldFlat);

    this.floorRing.update(
      inp,
      this.tabbyPuppet ? clamp(h * 0.46, 0.12, 0.84) : clamp(h * 0.31, 0.42, 0.84),
      baseOrder,
    );

    const crownY = isStanding ? baseFloorY + hopY + h * 0.98 : baseFloorY + 0.35;
    this.headAnchorPos.set(inp.x, crownY, inp.z);
  }

  getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.headAnchorPos);
  }

  dispose(): void {
    for (const unsub of this.slotUnsubs) unsub();
    this.slotUnsubs.length = 0;
    this.hinge.dispose();
    const extruder = getExtruder();
    if (this.tCrossBackMesh) {
      this.tCrossBackMesh.geometry.dispose();
      (this.tCrossBackMesh.material as THREE.Material).dispose();
    }
    if (this.tCrossProfileMesh) {
      this.tCrossProfileMesh.geometry.dispose();
      (this.tCrossProfileMesh.material as THREE.Material).dispose();
    }
    if (this.modularRig) {
      for (const part of this.modularRig.parts.values()) {
        part.mesh.geometry.dispose();
        part.mat.dispose();
      }
    }
    if (this.bodyCard) extruder.disposeCard(this.bodyCard);
    if (this.propCard) extruder.disposeCard(this.propCard);
    if (this.instrumentCard) extruder.disposeCard(this.instrumentCard);
    if (this.armOverlayMesh) {
      this.armOverlayMesh.geometry.dispose();
      (this.armOverlayMesh.material as THREE.Material).dispose();
      this.armOverlayTex?.dispose();
    }
    this.comic?.dispose();
    this.tabbyPuppet?.dispose();
    this.pawShadowL?.mat.dispose();
    this.pawShadowR?.mat.dispose();
    this.shadowMat.dispose();
    this.floorRing.dispose();
  }
}
