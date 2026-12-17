/**
 * 1979 Moody 35mm Kodak Vision3 500T Lookdev Rig (`moppet-choir-e9b.55`, `.69`).
 * Official Three.js WebGLRenderer ONLY (`AgXToneMapping`, `PCFShadowMap`, `PMREMGenerator`
 * dark-theatre IBL, twin 2900K SpotLight Fresnels, zone-adaptive stage bounce, `EffectComposer` +
 * `RenderPass` + `ContactAoPass` + `EyeAdaptationMeterPass` + `UnrealBloomPass` + `OutputPass`,
 * volumetric dust beams, pooled dust motes, and Z-08 B1 Spark Pit pool). ZERO WebGPU or TSL.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type {
  LightingPresetId,
  Vec3Tuple,
  WorldFresnelSpec,
  WorldLightingConfig,
  WorldLightingPresetOverride,
} from "../../core/WorldData.ts";
import { disposeObject3D } from "../../utils/dispose.ts";
import { PAPER_LIGHT } from "../../vendor/papercraft/paperkit-3d.js";
import { ContactAoPass } from "../vfx/ContactAoPass.ts";
import { EyeAdaptationMeterPass } from "../vfx/EyeAdaptationMeter.ts";
import { SparkPitPool } from "../vfx/SparkPitPool.ts";
import { SpotlightBeams } from "../vfx/SpotlightBeams.ts";
import { StageDustMotes } from "../vfx/StageDustMotes.ts";
import {
  disposeSharedStudioMaterialAssets,
  setStudioMaterialTime,
  StudioLampHalos,
  syncStudioRoomMaterials,
} from "../vfx/StudioMaterials.ts";

interface ResolvedPreset {
  readonly background: string;
  readonly exposure: number;
  readonly environmentIntensity: number;
  readonly fresnelColor: string;
  readonly fresnelIntensity: number;
  readonly fillColor: string;
  readonly fillIntensity: number;
  readonly hemiSkyColor: string;
  readonly hemiGroundColor: string;
  readonly hemiIntensity: number;
  readonly practicalScale: number;
  readonly bloomStrength: number;
  readonly bloomThreshold: number;
  readonly bloomRadius: number;
  readonly fresnelLensEmissive: number;
  readonly socketEmissiveScale: number;
  readonly paperShadowLeak: string;
  readonly paperWrap: number;
  readonly aoTint: string;
  readonly aoIntensity: number;
}

const DEFAULT_PRESETS: Readonly<Record<LightingPresetId, ResolvedPreset>> = {
  arena_2900k: {
    background: "#0b0d11",
    exposure: 1.04,
    environmentIntensity: 0.28,
    fresnelColor: "#ffb36b",
    fresnelIntensity: 48,
    fillColor: "#7ca6d2",
    fillIntensity: 0.34,
    hemiSkyColor: "#58799c",
    hemiGroundColor: "#241911",
    hemiIntensity: 0.28,
    practicalScale: 1.0,
    bloomStrength: 0.25,
    bloomThreshold: 1.12,
    bloomRadius: 0.44,
    fresnelLensEmissive: 3.4,
    socketEmissiveScale: 1.0,
    paperShadowLeak: "#6e4426",
    paperWrap: 0.3,
    aoTint: "#4a2814",
    aoIntensity: 0.72,
  },
  standby_5600k: {
    background: "#0c1118",
    exposure: 0.98,
    environmentIntensity: 0.3,
    fresnelColor: "#9fc6eb",
    fresnelIntensity: 0,
    fillColor: "#93bce6",
    fillIntensity: 0.64,
    hemiSkyColor: "#789ec4",
    hemiGroundColor: "#1d242c",
    hemiIntensity: 0.46,
    practicalScale: 1.35,
    bloomStrength: 0.18,
    bloomThreshold: 1.16,
    bloomRadius: 0.38,
    fresnelLensEmissive: 0.0,
    socketEmissiveScale: 0.9,
    paperShadowLeak: "#2d4359",
    paperWrap: 0.38,
    aoTint: "#1c2c3d",
    aoIntensity: 0.52,
  },
  blackout_0: {
    background: "#05070a",
    exposure: 0.92,
    environmentIntensity: 0.1,
    fresnelColor: "#ffb36b",
    fresnelIntensity: 0,
    fillColor: "#334d66",
    fillIntensity: 0.14,
    hemiSkyColor: "#26384a",
    hemiGroundColor: "#090b0f",
    hemiIntensity: 0.11,
    practicalScale: 0.4,
    bloomStrength: 0.34,
    bloomThreshold: 1.06,
    bloomRadius: 0.5,
    fresnelLensEmissive: 0.0,
    socketEmissiveScale: 1.2,
    paperShadowLeak: "#17202b",
    paperWrap: 0.42,
    aoTint: "#101824",
    aoIntensity: 0.48,
  },
  lobby_2800k: {
    background: "#130d09",
    exposure: 1.06,
    environmentIntensity: 0.28,
    fresnelColor: "#ffc27a",
    fresnelIntensity: 18,
    fillColor: "#ffc488",
    fillIntensity: 0.44,
    hemiSkyColor: "#be8f62",
    hemiGroundColor: "#2b1b11",
    hemiIntensity: 0.4,
    practicalScale: 1.4,
    bloomStrength: 0.22,
    bloomThreshold: 1.12,
    bloomRadius: 0.42,
    fresnelLensEmissive: 1.6,
    socketEmissiveScale: 0.95,
    paperShadowLeak: "#7d4c28",
    paperWrap: 0.34,
    aoTint: "#4d2b16",
    aoIntensity: 0.55,
  },
};

function mergePreset(
  base: ResolvedPreset,
  ov?: WorldLightingPresetOverride,
): ResolvedPreset {
  if (!ov) return base;
  return {
    background: ov.background ?? base.background,
    exposure: ov.exposure ?? base.exposure,
    environmentIntensity: ov.environmentIntensity ?? base.environmentIntensity,
    fresnelColor: ov.fresnelColor ?? base.fresnelColor,
    fresnelIntensity: ov.fresnelIntensity ?? base.fresnelIntensity,
    fillColor: ov.fillColor ?? base.fillColor,
    fillIntensity: ov.fillIntensity ?? base.fillIntensity,
    hemiSkyColor: ov.hemiSkyColor ?? base.hemiSkyColor,
    hemiGroundColor: ov.hemiGroundColor ?? base.hemiGroundColor,
    hemiIntensity: ov.hemiIntensity ?? base.hemiIntensity,
    practicalScale: ov.practicalScale ?? base.practicalScale,
    bloomStrength: ov.bloomStrength ?? base.bloomStrength,
    bloomThreshold: Math.max(1.05, ov.bloomThreshold ?? base.bloomThreshold),
    bloomRadius: ov.bloomRadius ?? base.bloomRadius,
    fresnelLensEmissive: ov.fresnelLensEmissive ?? base.fresnelLensEmissive,
    socketEmissiveScale: ov.socketEmissiveScale ?? base.socketEmissiveScale,
    paperShadowLeak: ov.paperShadowLeak ?? base.paperShadowLeak,
    paperWrap: ov.paperWrap ?? base.paperWrap,
    aoTint: ov.aoTint ?? base.aoTint,
    aoIntensity: ov.aoIntensity ?? base.aoIntensity,
  };
}

/**
 * Bake a dark 1979 theatre IBL cubemap with deep slate rafters, warm timber stage bounce,
 * proscenium fill strips, and twin 2900K specular Fresnel panels (zero white RoomEnvironment wash).
 */
export function buildDarkTheatreEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  const shellGeo = new THREE.BoxGeometry(24, 16, 24);
  const shellMat = new THREE.MeshBasicMaterial({ color: 0x0f141c, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(shellGeo, shellMat));

  // Cool 5600K high catwalk / skylight bounce panels
  const skyPanelGeo = new THREE.PlaneGeometry(16, 12);
  const skyPanelMat = new THREE.MeshBasicMaterial({ color: 0x2c475f, side: THREE.DoubleSide });
  const skyPanel = new THREE.Mesh(skyPanelGeo, skyPanelMat);
  skyPanel.position.set(0, 7.6, 0);
  skyPanel.rotation.x = Math.PI / 2;
  envScene.add(skyPanel);

  // Warm scarred hardwood floor bounce panel
  const floorPanelGeo = new THREE.PlaneGeometry(20, 20);
  const floorPanelMat = new THREE.MeshBasicMaterial({ color: 0x291b12, side: THREE.DoubleSide });
  const floorPanel = new THREE.Mesh(floorPanelGeo, floorPanelMat);
  floorPanel.position.set(0, -7.6, 0);
  floorPanel.rotation.x = Math.PI / 2;
  envScene.add(floorPanel);

  // Warm tungsten proscenium side bounce panels so dark wings & metallic racks stay legible
  const prosceniumBounceGeo = new THREE.PlaneGeometry(7.0, 3.2);
  const prosceniumBounceMat = new THREE.MeshBasicMaterial({ color: 0x452b18, side: THREE.DoubleSide });
  const frontBounce = new THREE.Mesh(prosceniumBounceGeo, prosceniumBounceMat);
  frontBounce.position.set(0, 1.2, 8.2);
  frontBounce.lookAt(0, 0, 0);
  envScene.add(frontBounce);

  // Twin small 2900K specular highlight cards for realistic metal/chrome/glass Fresnel glints
  const warmCardGeo = new THREE.PlaneGeometry(2.8, 2.2);
  const warmCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xffb46b).multiplyScalar(2.4),
    side: THREE.DoubleSide,
  });
  for (const sx of [-3.4, 3.4]) {
    const card = new THREE.Mesh(warmCardGeo, warmCardMat);
    card.position.set(sx, 5.2, 2.0);
    card.lookAt(0, 0, 0);
    envScene.add(card);
  }

  // Subtle cool wing fill strips
  const coolWingGeo = new THREE.PlaneGeometry(4.5, 2.8);
  const coolWingMat = new THREE.MeshBasicMaterial({ color: 0x223f52, side: THREE.DoubleSide });
  for (const sx of [-8.0, 8.0]) {
    const coolWing = new THREE.Mesh(coolWingGeo, coolWingMat);
    coolWing.position.set(sx, 1.8, -2.5);
    coolWing.lookAt(0, 0, 0);
    envScene.add(coolWing);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  disposeObject3D(envScene);
  return envRT;
}

interface ActivePractical {
  readonly id: string;
  readonly light: THREE.PointLight;
  readonly baseIntensity: number;
}

type ZoneLightingMode =
  | "stage"
  | "archive"
  | "crt_riser"
  | "auditorium"
  | "lobby_atrium"
  | "bridge_west"
  | "mezzanine_east"
  | "south_workbench"
  | "spark_pit"
  | "wing_booth"
  | "quiet_box";

function classifyZoneMode(roomCenter: Vec3Tuple, isHubSightline: boolean): ZoneLightingMode {
  const [x, y, z] = roomCenter;
  if (z < -9) return "archive";
  if (y < -1.5) return "spark_pit";
  if (z > 21.0) return "lobby_atrium";
  if (z > 4.5 && z < 21.0) return "auditorium";
  if (y > 2.8 && x < -4.0) return "bridge_west";
  if (y > 2.8 && x > 4.0) return "mezzanine_east";
  if (x > 4.5 && Math.abs(y) < 1.5) return "south_workbench";
  if (x < -4.5 && Math.abs(y) < 1.5) return z < -1.5 ? "quiet_box" : "wing_booth";
  if (Math.abs(x) < 4.5 && z < -1.5 && z > -8.5) return "crt_riser";
  return isHubSightline ? "stage" : "stage";
}

export class StageLookdev {
  readonly envRT: THREE.WebGLRenderTarget;
  readonly composer: EffectComposer;
  readonly renderPass: RenderPass;
  readonly contactAoPass: ContactAoPass;
  readonly eyeMeterPass: EyeAdaptationMeterPass;
  readonly bloomPass: UnrealBloomPass;
  readonly outputPass: OutputPass;

  readonly fresnels: readonly [THREE.SpotLight, THREE.SpotLight];
  readonly fillLight = new THREE.DirectionalLight(0x7ca6d2, 0.34);
  readonly hemiLight = new THREE.HemisphereLight(0x58799c, 0x241911, 0.28);

  // Constant-count pre-allocated zone bounce/rim lights (intensity toggled only; zero shader recompiles).
  private readonly zoneBounceSpot = new THREE.SpotLight(0xffbe7a, 0, 26, 0.92, 0.85, 1.35);
  private readonly zoneRimLight = new THREE.PointLight(0xffb870, 0, 18, 1.45);
  private readonly northBayBenchLight = new THREE.PointLight(0xffb672, 0, 11.5, 1.5);

  private readonly beams = new SpotlightBeams(3);
  private readonly dustMotes: StageDustMotes;
  private readonly sparkPool = new SparkPitPool();
  private readonly lampHalos = new StudioLampHalos();

  private readonly composerRT: THREE.WebGLRenderTarget;
  private readonly practicalGroup = new THREE.Group();
  private readonly practicals: ActivePractical[] = [];
  private readonly baseFresnelSpecs: [
    { pos: Vec3Tuple; target: Vec3Tuple; angle: number },
    { pos: Vec3Tuple; target: Vec3Tuple; angle: number },
  ] = [
    { pos: [-2.2, 5.55, 0.75], target: [0.4, 0.0, 0.15], angle: 0.68 },
    { pos: [2.2, 5.55, 0.75], target: [-0.4, 0.0, 0.15], angle: 0.68 },
  ];

  private worldLighting: WorldLightingConfig | null = null;
  private presetId: LightingPresetId = "arena_2900k";
  private resolved: ResolvedPreset = DEFAULT_PRESETS.arena_2900k;
  private activeRoomCenter: Vec3Tuple = [0, 0, 0];
  private activeHubSightline = true;
  private activeZoneMode: ZoneLightingMode = "stage";
  private activeZoneHemiBoost = 0;
  private activeKey?: WorldFresnelSpec;
  private archZ?: number;
  private roomWeight = 1;
  private readonly focusPoint = new THREE.Vector3();

  private lastRenderMs = 0;
  private elapsedSec = 0;
  private updatedThisFrame = false;
  private sparkZoneMounted = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    dpr: number,
  ) {
    this.envRT = buildDarkTheatreEnvironment(renderer);
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = this.resolved.environmentIntensity;
    scene.background = new THREE.Color(this.resolved.background);

    const makeFresnel = (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
      const spot = new THREE.SpotLight(0xffb36b, 48, 24, 0.68, 0.72, 1.5);
      spot.position.set(px, py, pz);
      spot.target.position.set(tx, ty, tz);
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 1.2;
      spot.shadow.camera.far = 22;
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.022;
      spot.shadow.radius = 2.6;
      scene.add(spot, spot.target);
      return spot;
    };

    this.fresnels = [
      makeFresnel(-2.2, 5.55, 0.75, 0.4, 0, 0.15),
      makeFresnel(2.2, 5.55, 0.75, -0.4, 0, 0.15),
    ];

    this.fillLight.castShadow = false;
    this.fillLight.position.set(-3.5, 6.2, -7.0);

    this.zoneBounceSpot.castShadow = false;
    this.zoneRimLight.castShadow = false;
    this.northBayBenchLight.castShadow = false;
    this.northBayBenchLight.position.set(8.4, 2.35, -4.85);

    this.dustMotes = new StageDustMotes(height, dpr);

    scene.add(
      this.fillLight,
      this.hemiLight,
      this.zoneBounceSpot,
      this.zoneBounceSpot.target,
      this.zoneRimLight,
      this.northBayBenchLight,
      this.sparkPool.light,
      this.practicalGroup,
      this.beams.root,
      this.dustMotes.points,
      this.sparkPool.mesh,
      this.lampHalos.mesh,
    );

    const rtW = Math.max(1, Math.floor(width * dpr));
    const rtH = Math.max(1, Math.floor(height * dpr));
    this.composerRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composerRT.texture.name = "StageLookdev.MSAA_HDR";

    this.composer = new EffectComposer(renderer, this.composerRT);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.contactAoPass = new ContactAoPass(scene, camera, width, height, dpr);
    this.eyeMeterPass = new EyeAdaptationMeterPass(renderer, this.resolved.exposure);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.resolved.bloomStrength,
      this.resolved.bloomRadius,
      this.resolved.bloomThreshold,
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.contactAoPass);
    this.composer.addPass(this.eyeMeterPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // Initialize full baseline rig before frame 1 so cold page load never flashes unlit/dark.
    this.setPreset("arena_2900k");
    this.syncVolumetricRig();
  }

  configureFromWorld(lighting: WorldLightingConfig): void {
    this.worldLighting = lighting;
    this.fillLight.position.set(
      lighting.fill.position[0],
      lighting.fill.position[1],
      lighting.fill.position[2],
    );

    if (lighting.fresnels && lighting.fresnels.length >= 2) {
      for (let i = 0; i < 2; i++) {
        const spec = lighting.fresnels[i]!;
        const spot = this.fresnels[i]!;
        const angle = spec.angle ?? 0.68;
        this.baseFresnelSpecs[i] = { pos: spec.position, target: spec.target, angle };
        spot.position.set(spec.position[0], spec.position[1], spec.position[2]);
        spot.target.position.set(spec.target[0], spec.target[1], spec.target[2]);
        spot.target.updateMatrixWorld();
        spot.angle = angle;
        if (spec.penumbra !== undefined) spot.penumbra = spec.penumbra;
        if (spec.distance !== undefined) spot.distance = spec.distance;
        if (spec.decay !== undefined) spot.decay = spec.decay;
      }
    }

    while (this.practicalGroup.children.length > 0) {
      const child = this.practicalGroup.children[0]!;
      this.practicalGroup.remove(child);
    }
    this.practicals.length = 0;
    this.archZ = lighting.practicals?.find(p => p.id === "z03-archive-arch")?.position[2];

    for (const p of lighting.practicals ?? []) {
      const isSparkLipLight = p.id === "z08-spark-cool";
      const intensity = isSparkLipLight ? p.intensity * 0.6 : p.intensity;
      const pt = new THREE.PointLight(
        new THREE.Color(p.color),
        intensity,
        p.distance,
        p.decay ?? 2.0,
      );
      pt.name = `Practical_${p.id}`;
      // Lower z08-spark-cool slightly into the B1 stairwell chamber to avoid harsh rim glare in Z-04.
      pt.position.set(
        isSparkLipLight ? 7.95 : p.position[0],
        isSparkLipLight ? -1.78 : p.position[1],
        p.position[2],
      );
      pt.castShadow = false;
      this.practicalGroup.add(pt);
      this.practicals.push({ id: p.id, light: pt, baseIntensity: intensity });
    }

    this.setPreset(lighting.defaultPreset ?? this.presetId);
    this.applyZoneFillLights();
    this.syncVolumetricRig();
  }

  getPresetId(): LightingPresetId {
    return this.presetId;
  }

  getSocketEmissiveScale(): number {
    return this.resolved.socketEmissiveScale;
  }

  getFresnelLensEmissive(): number {
    return this.resolved.fresnelLensEmissive;
  }

  setPreset(id: LightingPresetId): void {
    const base = DEFAULT_PRESETS[id] ?? DEFAULT_PRESETS.arena_2900k;
    const override = this.worldLighting?.presets?.[id];
    this.presetId = id;
    this.resolved = mergePreset(base, override);

    this.scene.background = new THREE.Color(this.resolved.background);
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.eyeMeterPass.seedBaseline(this.resolved.exposure, true);
    this.scene.environmentIntensity = this.resolved.environmentIntensity;

    for (const spot of this.fresnels) {
      spot.color.set(this.resolved.fresnelColor);
      spot.intensity = this.resolved.fresnelIntensity;
    }

    this.fillLight.color.set(this.resolved.fillColor);
    this.fillLight.intensity = this.resolved.fillIntensity;

    this.hemiLight.color.set(this.resolved.hemiSkyColor);
    this.hemiLight.groundColor.set(this.resolved.hemiGroundColor);

    for (const p of this.practicals) {
      p.light.intensity = p.baseIntensity * this.resolved.practicalScale;
    }

    this.bloomPass.strength = this.resolved.bloomStrength;
    this.bloomPass.radius = this.resolved.bloomRadius;
    this.bloomPass.threshold = Math.max(1.05, this.resolved.bloomThreshold);

    this.contactAoPass.setTint(this.resolved.aoTint, this.resolved.aoIntensity);

    PAPER_LIGHT.leak.value.set(this.resolved.paperShadowLeak);
    PAPER_LIGHT.wrap.value = this.resolved.paperWrap;

    this.applyZoneFillLights();
    this.syncVolumetricRig();
  }

  private applyZoneFillLights(): void {
    const scale = this.presetId === "blackout_0" ? 0.16 : this.presetId === "standby_5600k" ? 0.65 : 1.0;
    const warmBounce = this.presetId === "standby_5600k" ? 0x9fc4e8 : 0xffbd78;

    this.zoneBounceSpot.intensity = 0;
    this.zoneRimLight.intensity = 0;
    this.northBayBenchLight.intensity = 0;
    this.activeZoneHemiBoost = 0;

    if (this.activeZoneMode === "archive") {
      this.zoneBounceSpot.color.setHex(0xb8defd);
      this.zoneBounceSpot.position.set(-0.6, 3.65, -17.7);
      this.zoneBounceSpot.target.position.set(0.2, 0, -15.2);
      this.zoneBounceSpot.angle = 0.83;
      this.zoneBounceSpot.intensity = 12 * scale;
      this.zoneRimLight.color.setHex(0x94bdda);
      this.zoneRimLight.position.set(1.3, 2.3, -16.6);
      this.zoneRimLight.intensity = 5 * scale;
      this.northBayBenchLight.color.setHex(0xffb35f);
      this.northBayBenchLight.position.set(0.55, 1.10, -17.94);
      this.northBayBenchLight.intensity = 0.52 * scale;
      this.activeZoneHemiBoost = 0.025 * scale;
    } else if (this.activeZoneMode === "stage") {
      // Lift Z-01/Z-03 rear rack wall & proscenium shadow bounce so rear walls never fall into #030305 void.
      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(0.0, 3.05, -5.05);
      this.zoneRimLight.intensity = 4.6 * scale;
      this.activeZoneHemiBoost = 0.04 * scale;
    } else if (this.activeZoneMode === "crt_riser") {
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.angle = 0.96;
      this.zoneBounceSpot.position.set(0.0, 3.85, -1.65);
      this.zoneBounceSpot.target.position.set(0.0, 1.35, -6.35);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 24 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(0.0, 2.9, -4.85);
      this.zoneRimLight.intensity = 8.8 * scale;
      this.activeZoneHemiBoost = 0.22 * scale;
    } else if (this.activeZoneMode === "auditorium") {
      // Z-05 Auditorium: proscenium spill & balcony grazing bounce over crimson velvet seating + apron speakers.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.angle = 1.05;
      this.zoneBounceSpot.position.set(0.0, 5.2, 18.4);
      this.zoneBounceSpot.target.position.set(0.0, -0.35, 11.0);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 42 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(0.0, 3.8, 17.8);
      this.zoneRimLight.intensity = 8.5 * scale;

      this.northBayBenchLight.color.setHex(warmBounce);
      this.northBayBenchLight.position.set(0.0, 2.5, 7.6);
      this.northBayBenchLight.intensity = 6.5 * scale;
      this.activeZoneHemiBoost = 0.34 * scale;
    } else if (this.activeZoneMode === "lobby_atrium") {
      // Z-06 Lobby Atrium: warm chandelier/poster bounce without blowing out brass threshold plate.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.position.set(0.0, 4.35, 24.3);
      this.zoneBounceSpot.target.position.set(0.0, 0.4, 27.6);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 20 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(0.0, 2.8, 25.2);
      this.zoneRimLight.intensity = 3.6 * scale;
      this.activeZoneHemiBoost = 0.09 * scale;
    } else if (this.activeZoneMode === "bridge_west") {
      // Z-10 Makers' Bridge: warm stage side-spill onto cable spools + catwalk rim fill.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.position.set(-4.35, 6.25, 0.85);
      this.zoneBounceSpot.target.position.set(-8.6, 4.3, 0.85);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 30 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(-8.9, 6.25, -2.55);
      this.zoneRimLight.intensity = 8.2 * scale;
      this.activeZoneHemiBoost = 0.28 * scale;
    } else if (this.activeZoneMode === "mezzanine_east") {
      // Z-07 Club 404 Mezzanine: warm stage side-spill across lounge deck & sofa.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.position.set(4.35, 6.25, 0.85);
      this.zoneBounceSpot.target.position.set(8.2, 4.3, 0.85);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 24 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(8.8, 6.1, -2.4);
      this.zoneRimLight.intensity = 6.2 * scale;
      this.activeZoneHemiBoost = 0.22 * scale;
    } else if (this.activeZoneMode === "south_workbench") {
      // Z-04 South Wing Workbench: warm bounce onto the south oak workbench (z=2.4..4.8) & floor beside Hertz's cart.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.angle = 0.92;
      this.zoneBounceSpot.position.set(7.2, 3.45, 2.55);
      this.zoneBounceSpot.target.position.set(10.05, 0.85, 3.55);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 22 * scale;

      this.northBayBenchLight.color.setHex(warmBounce);
      this.northBayBenchLight.position.set(8.35, 2.35, -4.9);
      this.northBayBenchLight.intensity = 7.4 * scale;

      this.zoneRimLight.color.setHex(0xd8c3a5);
      this.zoneRimLight.position.set(8.85, 2.25, 0.35);
      this.zoneRimLight.intensity = 4.6 * scale;
      this.activeZoneHemiBoost = 0.14 * scale;
    } else if (this.activeZoneMode === "spark_pit") {
      // Z-08 B1 Spark Pit: readable cool slate vault fill + warm stair landing spill.
      this.zoneRimLight.color.setHex(0x94d2ce);
      this.zoneRimLight.position.set(8.2, -1.05, 1.35);
      this.zoneRimLight.intensity = 5.4 * scale;
      this.activeZoneHemiBoost = 0.16 * scale;
    } else if (this.activeZoneMode === "quiet_box") {
      // Z-09 Quiet Box: lift quilted rear acoustic wall & door frame contrast cleanly.
      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(-8.5, 2.3, -3.5);
      this.zoneRimLight.intensity = 7.6 * scale;
      this.activeZoneHemiBoost = 0.2 * scale;
    } else if (this.activeZoneMode === "wing_booth") {
      // Z-02 Control Booth: warm console & back-wall tape-rack fill so dark steel racks stay legible.
      this.zoneBounceSpot.color.setHex(warmBounce);
      this.zoneBounceSpot.angle = 0.95;
      this.zoneBounceSpot.position.set(-7.3, 3.15, 2.35);
      this.zoneBounceSpot.target.position.set(-9.4, 1.05, 1.45);
      this.zoneBounceSpot.target.updateMatrixWorld();
      this.zoneBounceSpot.intensity = 16 * scale;

      this.zoneRimLight.color.setHex(warmBounce);
      this.zoneRimLight.position.set(
        this.activeRoomCenter[0] - 0.55,
        2.35,
        this.activeRoomCenter[2] - 1.15,
      );
      this.zoneRimLight.intensity = 5.4 * scale;
      this.activeZoneHemiBoost = 0.16 * scale;
    }

    // At the archive doorway the shared practical provides the continuous
    // light. The movable instruments change aim only while faded out.
    this.zoneBounceSpot.intensity *= this.roomWeight;
    this.zoneRimLight.intensity *= this.roomWeight;
    this.northBayBenchLight.intensity *= this.roomWeight;
    this.hemiLight.intensity = this.resolved.hemiIntensity + this.activeZoneHemiBoost * this.roomWeight;
    this.fresnels[1].intensity = this.resolved.fresnelIntensity * this.roomWeight;
    if (this.activeKey) {
      const key = this.fresnels[1];
      key.position.fromArray(this.activeKey.position);
      key.target.position.fromArray(this.activeKey.target);
      key.target.updateMatrixWorld();
      key.angle = this.activeKey.angle ?? 0.59;
      key.penumbra = this.activeKey.penumbra ?? 0.65;
    }
  }

  private syncVolumetricRig(): void {
    const beamScale = this.presetId === "arena_2900k" ? 0.85 : this.presetId === "lobby_2800k" ? 0.55 : 0.0;
    this.beams.syncSpot(0, this.fresnels[0], beamScale, 6.2);
    this.beams.syncSpot(1, this.fresnels[1], beamScale * this.roomWeight, 6.2);
    this.beams.syncSpot(2, this.zoneBounceSpot, beamScale * 0.4 * this.roomWeight, 7.2);

    this.dustMotes.setAnchor(
      this.activeRoomCenter[0],
      this.activeRoomCenter[1],
      this.activeRoomCenter[2],
    );

    const b0Ok = this.beams.getBeamEndpoints(0, this.dustMotes.beam0Start, this.dustMotes.beam0End);
    const b1Ok = this.beams.getBeamEndpoints(1, this.dustMotes.beam1Start, this.dustMotes.beam1End);
    if (!b0Ok) {
      this.dustMotes.beam0Start.set(0, 5.5, 0);
      this.dustMotes.beam0End.set(0, 0, 0);
    }
    if (!b1Ok) {
      this.dustMotes.beam1Start.copy(this.dustMotes.beam0Start);
      this.dustMotes.beam1End.copy(this.dustMotes.beam0End);
    }
    this.dustMotes.setBeamStyle(
      this.fresnels[0].color,
      b0Ok || b1Ok ? 1.0 : 0.0,
      this.presetId === "blackout_0" ? 0.08 : 0.24,
    );
  }

  /**
   * Keep Z-01 warmly lit when viewed across portals while aiming one shadow-casting Fresnel
   * onto the active wing/vault room when exploring outside the main soundstage.
   */
  trackActiveRoom(roomCenter: Vec3Tuple, isHubSightlineRoom: boolean, key?: WorldFresnelSpec): void {
    this.activeKey = key;
    this.activeRoomCenter = roomCenter;
    this.activeHubSightline = isHubSightlineRoom;
    this.activeZoneMode = classifyZoneMode(roomCenter, isHubSightlineRoom);

    const [b0, b1] = this.baseFresnelSpecs;
    this.fresnels[0].position.set(b0.pos[0], b0.pos[1], b0.pos[2]);
    this.fresnels[0].target.position.set(b0.target[0], b0.target[1], b0.target[2]);
    this.fresnels[0].angle = b0.angle;
    this.fresnels[0].target.updateMatrixWorld();

    if (isHubSightlineRoom) {
      this.fresnels[1].position.set(b1.pos[0], b1.pos[1], b1.pos[2]);
      this.fresnels[1].target.position.set(b1.target[0], b1.target[1], b1.target[2]);
      this.fresnels[1].angle = b1.angle;
    } else {
      const elevated = roomCenter[1] > 2.8;
      this.fresnels[1].position.set(
        roomCenter[0] + (roomCenter[0] < 0 ? 1.35 : 1.05),
        roomCenter[1] + (elevated ? 3.2 : 2.55),
        roomCenter[2] + 1.45,
      );
      this.fresnels[1].target.position.set(roomCenter[0], roomCenter[1], roomCenter[2]);
      this.fresnels[1].angle = elevated ? 0.86 : 0.74;
    }
    this.fresnels[1].target.updateMatrixWorld();

    this.applyZoneFillLights();
    this.syncVolumetricRig();
  }

  focusOn(position?: THREE.Vector3): void {
    const atArch = this.activeZoneMode === "archive" || this.activeZoneMode === "crt_riser";
    const weight = atArch && this.archZ !== undefined && position
      ? THREE.MathUtils.smoothstep(Math.abs(position.z - this.archZ), .20, 2.05)
      : 1;
    if (this.roomWeight !== weight) {
      this.roomWeight = weight;
      this.applyZoneFillLights();
      this.syncVolumetricRig();
    }
    const blur = this.worldLighting?.backgroundBlur ?? 0;
    if (!position || !blur) {
      this.contactAoPass.setFocus(0, 0);
      return;
    }
    const camera = this.renderPass.camera;
    camera.updateMatrixWorld();
    this.focusPoint.copy(position);
    this.focusPoint.y += 0.52;
    this.focusPoint.applyMatrix4(camera.matrixWorldInverse);
    this.contactAoPass.setFocus(Math.max(0.35, -this.focusPoint.z), blur);
  }

  /** Upgrade streamed room materials, fix Z-06 threshold/Z-02 glass/Z-04 deck/bulbs, and gate Z-08 sparks. */
  syncRoomEmissives(roomRoot: THREE.Object3D): void {
    const lensTarget = this.resolved.fresnelLensEmissive;
    const sockScale = this.resolved.socketEmissiveScale;

    syncStudioRoomMaterials(roomRoot, lensTarget, sockScale, this.lampHalos);

    let hasMountedRooms = false;
    let sparkAreaVisible = this.activeZoneMode === "spark_pit" || this.activeZoneMode === "south_workbench";
    roomRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) hasMountedRooms = true;
      if (
        obj.name.includes("Z08_B1_SparkPit") ||
        obj.name.includes("Z04_Z07_South_Wing")
      ) {
        sparkAreaVisible = true;
      }
    });

    this.sparkZoneMounted = sparkAreaVisible;
    this.sparkPool.setEnabled(this.sparkZoneMounted);
    this.eyeMeterPass.setMeteringActive(hasMountedRooms);
  }

  resize(width: number, height: number, dpr: number): void {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.dustMotes.setViewport(height, dpr);
  }

  update(dt: number, elapsedSec: number): void {
    this.elapsedSec = elapsedSec;
    this.updatedThisFrame = true;

    setStudioMaterialTime(elapsedSec);
    this.eyeMeterPass.stepAdaptation(dt);
    this.beams.update(elapsedSec);
    this.dustMotes.update(elapsedSec);
    if (this.sparkZoneMounted) {
      this.sparkPool.update(dt, elapsedSec, this.resolved.practicalScale);
    }
  }

  render(): void {
    if (!this.updatedThisFrame) {
      const now = performance.now();
      const dt = this.lastRenderMs > 0 ? Math.min(0.05, Math.max(0, (now - this.lastRenderMs) / 1000)) : 0;
      this.lastRenderMs = now;
      this.update(dt, this.elapsedSec + dt);
    }
    this.updatedThisFrame = false;
    this.composer.render();
  }

  dispose(): void {
    this.lampHalos.dispose();
    this.sparkPool.dispose();
    this.dustMotes.dispose();
    this.beams.dispose();
    disposeSharedStudioMaterialAssets();

    this.outputPass.dispose();
    this.bloomPass.dispose();
    this.eyeMeterPass.dispose();
    this.contactAoPass.dispose();
    this.renderPass.dispose();
    this.composer.dispose();
    this.composerRT.dispose();
    this.envRT.dispose();
  }
}
