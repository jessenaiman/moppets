/**
 * Pillar 3: Cinema Lighting, Practical Fixtures, Texel-Snapped Dynamic Shadows & Contact Grounding (`S-45`).
 *
 * Built for hardware WebGL2 (`forceWebGL: true`) on `three@0.187.0` — zero WebGPU-only nodes.
 * Honors `threejs-lighting-and-gi`, `threejs-shadow-systems`, and contact-grounding principles:
 *  - Single authoritative sun / studio-fresnel directional key rig with tight, texel-snapped shadow frustum
 *    and world-texel-scaled `normalBias` (zero peter-panning, zero shadow swimming on moving sets).
 *  - Four physically calibrated cinematic presets (`daylight`, `golden-hour`, `blue-hour`, `night-stage`)
 *    with balanced diffuse-to-direct fill and `scene.environmentIntensity` calibration.
 *  - Practical light fixtures (footlights, fresnel lamps, booth sconces, barn lanterns, glowing windows)
 *    attached to location & moving stage groups so illumination travels with the set.
 *  - Subtle WebGL2-safe contact grounding / floor AO decals under 2D cardboard cutouts & 3D prop bases.
 *  - Four live debug modes (`normal`, `clay-shadows`, `practical-only`, `shadow-frustum`) + telemetry.
 */
import * as THREE from "three";
import { getMapLocation, type MapLocationFamily } from "../mapLocations.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { disposeObject3DHierarchy } from "../webgpu/gpuTelemetry.ts";

export type CinemaLightingPresetId =
  | "daylight"
  | "golden-hour"
  | "blue-hour"
  | "night-stage"
  | "blackout-hold";
export type CinemaDebugMode = "normal" | "clay-shadows" | "practical-only" | "shadow-frustum";

export const CINEMA_LIGHTING_PRESET_IDS: readonly CinemaLightingPresetId[] = [
  "daylight",
  "golden-hour",
  "blue-hour",
  "night-stage",
  "blackout-hold",
] as const;

export const CINEMA_DEBUG_MODES: readonly CinemaDebugMode[] = [
  "normal",
  "clay-shadows",
  "practical-only",
  "shadow-frustum",
] as const;

export interface CinemaLightingTelemetry {
  readonly preset: CinemaLightingPresetId;
  readonly debugMode: CinemaDebugMode;
  readonly worldId: StageWorldId;
  readonly shadowFrustumSize: number;
  readonly shadowMapSize: number;
  readonly shadowTexelWorldSize: number;
  readonly shadowBias: number;
  readonly shadowNormalBias: number;
  readonly shadowNear: number;
  readonly shadowFar: number;
  readonly keyDirection: { readonly x: number; readonly y: number; readonly z: number };
  readonly keyIntensity: number;
  readonly hemiIntensity: number;
  readonly envIntensity: number;
  readonly activePracticalCount: number;
  readonly contactGroundingCount: number;
}

export interface CinemaStageAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw?: number;
  readonly radius?: number;
}

export interface CinemaLightingRigController {
  getPreset(): CinemaLightingPresetId;
  setPreset(preset: CinemaLightingPresetId): void;
  getDebugMode(): CinemaDebugMode;
  setDebugMode(mode: CinemaDebugMode): void;
  setForceSingleSidedClay?(enabled: boolean): void;
  getTelemetry(): CinemaLightingTelemetry;
  setStageAnchor(anchor: CinemaStageAnchor | null): void;
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
}

export interface CinemaPresetConfig {
  readonly id: CinemaLightingPresetId;
  readonly label: string;
  /** Sun / fresnel elevation angle above horizon in degrees. */
  readonly keyElevationDeg: number;
  /** Azimuth angle in degrees (0 = +Z front, negative = stage left, positive = stage right). */
  readonly keyAzimuthDeg: number;
  readonly keyHex: string;
  readonly keyIntensity: number;
  readonly hemiSkyHex: string;
  readonly hemiGroundHex: string;
  readonly hemiIntensity: number;
  readonly rimLeftHex: string;
  readonly rimLeftIntensity: number;
  readonly rimRightHex: string;
  readonly rimRightIntensity: number;
  /** Calibrated PMREM fill intensity so HDRI never washes out cast shadows (`threejs-lighting-and-gi`). */
  readonly envIntensity: number;
  /** Multiplier applied to practical fixture `PointLight` intensities in this preset. */
  readonly practicalScale: number;
  /** Contact-grounding floor AO opacity multiplier (modulates indirect contact only). */
  readonly contactAoOpacity: number;
  readonly bgHexStudio: string;
  readonly bgHexExterior: string;
  readonly fogDensity: number;
}

export const CINEMA_LIGHTING_PRESETS: Readonly<Record<CinemaLightingPresetId, CinemaPresetConfig>> = {
  daylight: {
    id: "daylight",
    label: "Daylight Diorama",
    keyElevationDeg: 48,
    keyAzimuthDeg: -48,
    keyHex: "#fff3dc",
    keyIntensity: 3.35,
    hemiSkyHex: "#ffeac8",
    hemiGroundHex: "#9e4d20",
    hemiIntensity: 0.62,
    rimLeftHex: "#ffdca8",
    rimLeftIntensity: 0.45,
    rimRightHex: "#ffcf96",
    rimRightIntensity: 0.28,
    envIntensity: 0.38,
    practicalScale: 0.45,
    contactAoOpacity: 0.78,
    bgHexStudio: "#c29d74",
    bgHexExterior: "#9bc1e4",
    fogDensity: 0.0,
  },
  "golden-hour": {
    id: "golden-hour",
    label: "Golden Hour",
    keyElevationDeg: 18,
    keyAzimuthDeg: -56,
    keyHex: "#ffb454",
    keyIntensity: 2.45,
    hemiSkyHex: "#7fa0dc",
    hemiGroundHex: "#6e3f20",
    hemiIntensity: 0.36,
    rimLeftHex: "#ff9e3d",
    rimLeftIntensity: 0.85,
    rimRightHex: "#6b90cc",
    rimRightIntensity: 0.42,
    envIntensity: 0.28,
    practicalScale: 0.9,
    contactAoOpacity: 0.48,
    bgHexStudio: "#24130b",
    bgHexExterior: "#b97552",
    fogDensity: 0.0085,
  },
  "blue-hour": {
    id: "blue-hour",
    label: "Blue Hour",
    keyElevationDeg: 24,
    keyAzimuthDeg: 42,
    keyHex: "#78a4ff",
    keyIntensity: 0.85,
    hemiSkyHex: "#36528f",
    hemiGroundHex: "#12172a",
    hemiIntensity: 0.24,
    rimLeftHex: "#5d8fff",
    rimLeftIntensity: 0.62,
    rimRightHex: "#ffa45c",
    rimRightIntensity: 0.38,
    envIntensity: 0.14,
    practicalScale: 1.65,
    contactAoOpacity: 0.38,
    bgHexStudio: "#080f24",
    bgHexExterior: "#132040",
    fogDensity: 0.012,
  },
  "night-stage": {
    id: "night-stage",
    label: "Night Stage",
    keyElevationDeg: 34,
    keyAzimuthDeg: -30,
    keyHex: "#ffcb82",
    keyIntensity: 0.42,
    hemiSkyHex: "#1f182c",
    hemiGroundHex: "#0d0809",
    hemiIntensity: 0.11,
    rimLeftHex: "#ffb35c",
    rimLeftIntensity: 0.52,
    rimRightHex: "#54dfd2",
    rimRightIntensity: 0.45,
    envIntensity: 0.07,
    practicalScale: 2.45,
    contactAoOpacity: 0.36,
    bgHexStudio: "#060306",
    bgHexExterior: "#050712",
    fogDensity: 0.016,
  },
  "blackout-hold": {
    id: "blackout-hold",
    label: "Blackout Hold",
    keyElevationDeg: 34,
    keyAzimuthDeg: -30,
    keyHex: "#1c2a24",
    keyIntensity: 0.0,
    hemiSkyHex: "#101a16",
    hemiGroundHex: "#080506",
    hemiIntensity: 0.05,
    rimLeftHex: "#ef4444",
    rimLeftIntensity: 0.14,
    rimRightHex: "#34d399",
    rimRightIntensity: 0.16,
    envIntensity: 0.03,
    practicalScale: 2.8,
    contactAoOpacity: 0.25,
    bgHexStudio: "#040305",
    bgHexExterior: "#04050c",
    fogDensity: 0.018,
  },
};

export type PracticalFixtureKind =
  | "footlight"
  | "fresnel-lamp"
  | "booth-lamp"
  | "barn-lantern"
  | "porch-lamp"
  | "glowing-window";

export interface PracticalFixtureSpec {
  readonly id: string;
  readonly kind: PracticalFixtureKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly colorHex: string;
  readonly intensity: number;
  readonly distance: number;
  readonly decay?: number;
  readonly flickerAmp?: number;
  readonly flickerHz?: number;
  readonly housingScale?: number;
}

export interface ContactGroundingSpec {
  readonly id: string;
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly yaw?: number;
  readonly strength?: number;
}

export interface TexelSnappedShadowResult {
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly lightX: number;
  readonly lightY: number;
  readonly lightZ: number;
  readonly halfExtent: number;
  readonly frustumSize: number;
  readonly texelWorldSize: number;
  readonly near: number;
  readonly far: number;
  readonly bias: number;
  readonly normalBias: number;
}

/**
 * Derive a single authoritative unit sun/key vector pointing FROM stage target TO the light source.
 */
export function computeKeyDirectionVector(
  elevationDeg: number,
  azimuthDeg: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const elev = THREE.MathUtils.degToRad(Math.max(6, Math.min(82, elevationDeg)));
  const azim = THREE.MathUtils.degToRad(azimuthDeg);
  const cosE = Math.cos(elev);
  return out
    .set(Math.sin(azim) * cosE, Math.sin(elev), Math.cos(azim) * cosE)
    .normalize();
}

const _snapForward = new THREE.Vector3();
const _snapRight = new THREE.Vector3();
const _snapUp = new THREE.Vector3();
const _snapFocus = new THREE.Vector3();
const _snapTarget = new THREE.Vector3();

/**
 * Pure texel-snapped directional shadow frustum solver (`threejs-shadow-systems`).
 * Snaps the orthographic light-space projection center to exact world-space shadow texel increments
 * and computes a tight depth range + world-texel-scaled `normalBias` to eliminate swimming & peter-panning.
 */
export function computeTexelSnappedShadowState(params: {
  readonly keyDirection: THREE.Vector3;
  readonly focusX: number;
  readonly focusY: number;
  readonly focusZ: number;
  readonly halfExtent: number;
  readonly mapSize: number;
  readonly keyDistance?: number;
}): TexelSnappedShadowResult {
  const halfExtent = Math.max(2.5, params.halfExtent);
  const mapSize = Math.max(256, params.mapSize);
  const frustumSize = halfExtent * 2;
  const texelWorldSize = frustumSize / mapSize;
  const keyDistance = Math.max(10, params.keyDistance ?? halfExtent * 2.05);

  _snapForward.copy(params.keyDirection).negate().normalize();
  if (Math.abs(_snapForward.y) > 0.99) {
    _snapRight.set(1, 0, 0);
  } else {
    _snapRight.crossVectors(_snapForward, THREE.Object3D.DEFAULT_UP).normalize();
  }
  _snapUp.crossVectors(_snapRight, _snapForward).normalize();

  _snapFocus.set(params.focusX, params.focusY, params.focusZ);
  const snappedU = Math.round(_snapFocus.dot(_snapRight) / texelWorldSize) * texelWorldSize;
  const snappedV = Math.round(_snapFocus.dot(_snapUp) / texelWorldSize) * texelWorldSize;
  const snappedW = Math.round(_snapFocus.dot(_snapForward) / texelWorldSize) * texelWorldSize;

  _snapTarget
    .set(0, 0, 0)
    .addScaledVector(_snapRight, snappedU)
    .addScaledVector(_snapUp, snappedV)
    .addScaledVector(_snapForward, snappedW);

  const lightX = _snapTarget.x + params.keyDirection.x * keyDistance;
  const lightY = _snapTarget.y + params.keyDirection.y * keyDistance;
  const lightZ = _snapTarget.z + params.keyDirection.z * keyDistance;

  const near = Math.max(0.5, keyDistance - halfExtent * 1.65);
  const far = keyDistance + halfExtent * 1.95;

  // Start depth bias near zero; scale normalBias with world texel width for crisp cardboard & prop contacts.
  const bias = -0.00015;
  const normalBias = Math.max(0.01, Math.min(0.036, texelWorldSize * 1.55));

  return {
    targetX: _snapTarget.x,
    targetY: _snapTarget.y,
    targetZ: _snapTarget.z,
    lightX,
    lightY,
    lightZ,
    halfExtent,
    frustumSize,
    texelWorldSize,
    near,
    far,
    bias,
    normalBias,
  };
}

/**
 * Pick a sensible default cinematic preset for a given location when no explicit user preset is forced.
 */
export function resolveDefaultCinemaPreset(worldId: StageWorldId): CinemaLightingPresetId {
  const loc = getMapLocation(worldId);
  if (worldId === "cosmic" || worldId === "s404-quiet-box" || worldId === "s404-deep-stacks") {
    return "blue-hour";
  }
  if (loc.family === "farm") {
    if (
      worldId === "farmhouse-porch" ||
      worldId === "baking-cottage" ||
      worldId === "hilltop-bell-pavilion" ||
      worldId === "horse-stable-corral"
    ) {
      return "golden-hour";
    }
    return "daylight";
  }
  if (loc.family === "map-hub") {
    return worldId === "farm-world-map" ? "daylight" : "golden-hour";
  }
  if (worldId === "caravan" || worldId === "playroom") {
    return "golden-hour";
  }
  return "night-stage";
}

// ---------------------------------------------------------------------------
// Shared Procedural Contact Grounding (Floor AO) Texture & Decal Factory
// ---------------------------------------------------------------------------

let sharedContactAoTexture: THREE.CanvasTexture | null = null;

/**
 * Generates a smooth, radial-Gaussian warm charcoal floor contact-AO texture (100% WebGL2 safe).
 */
export function getSharedContactAoTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (sharedContactAoTexture) return sharedContactAoTexture;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, "rgba(18, 12, 10, 0.92)");
  grad.addColorStop(0.32, "rgba(20, 14, 11, 0.68)");
  grad.addColorStop(0.65, "rgba(22, 16, 13, 0.24)");
  grad.addColorStop(1.0, "rgba(22, 16, 13, 0.0)");

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;
  sharedContactAoTexture = tex;
  return tex;
}

const sharedDecalUnitPlane = new THREE.PlaneGeometry(1, 1);
sharedDecalUnitPlane.rotateX(-Math.PI * 0.5);
sharedDecalUnitPlane.userData.sharedGeometry = true;

/**
 * Derive subtle floor contact-AO grounding decals from a location's registered obstacles,
 * standing cardboard flats, and architectural setpieces so 3D props & 2D cutouts never look floating.
 */
export function planLocationContactGroundings(worldId: StageWorldId): readonly ContactGroundingSpec[] {
  const loc = getMapLocation(worldId);
  const specs: ContactGroundingSpec[] = [];
  for (const obs of loc.obstacles) {
    if (obs.kind === "circle") {
      const diameter = Math.max(0.45, obs.radius * 2.25);
      specs.push({
        id: `${worldId}-obs-${obs.id}`,
        x: obs.x,
        z: obs.z,
        width: diameter,
        depth: diameter,
        strength: 0.46,
      });
    } else {
      const w = Math.max(0.5, (obs.maxX - obs.minX) * 1.18);
      const d = Math.max(0.35, (obs.maxZ - obs.minZ) * 1.18);
      specs.push({
        id: `${worldId}-obs-${obs.id}`,
        x: (obs.minX + obs.maxX) * 0.5,
        z: (obs.minZ + obs.maxZ) * 0.5,
        width: w,
        depth: d,
        strength: 0.44,
      });
    }
  }

  // Canonical standing cutout & hero prop groundings for Studio 404 Main Stage & Winter Farm
  if (worldId === "theater") {
    specs.push(
      { id: "theater-riser-ao", x: 0, z: -1.45, width: 5.2, depth: 2.15, strength: 0.48 },
      { id: "theater-control-booth-ao", x: -4.15, z: -0.9, width: 2.4, depth: 0.95, yaw: 0.25, strength: 0.46 },
      { id: "theater-workbench-ao", x: 4.15, z: -0.85, width: 2.35, depth: 0.95, yaw: -0.25, strength: 0.46 },
      { id: "theater-mic-stand-ao", x: 0, z: 0.72, width: 0.68, depth: 0.68, strength: 0.44 },
      { id: "theater-wing-left-ao", x: -3.2, z: -2.4, width: 1.9, depth: 0.65, strength: 0.44 },
      { id: "theater-wing-right-ao", x: 3.2, z: -2.4, width: 1.9, depth: 0.65, strength: 0.44 },
    );
  } else if (worldId === "winter-farm") {
    specs.push(
      { id: "farm-barn-threshold-ao", x: 0, z: -2.05, width: 4.8, depth: 1.15, strength: 0.48 },
      { id: "farm-porch-left-ao", x: -3.2, z: 1.15, width: 1.1, depth: 0.9, strength: 0.45 },
      { id: "farm-porch-right-ao", x: 3.2, z: 1.15, width: 1.1, depth: 0.9, strength: 0.45 },
      { id: "farm-snowman-ao", x: -4.25, y: -0.12, z: -0.55, width: 1.25, depth: 1.25, strength: 0.46 },
      { id: "farm-hay-left-ao", x: -2.35, z: -1.25, width: 1.35, depth: 0.95, strength: 0.44 },
      { id: "farm-hay-right-ao", x: 2.45, z: -1.15, width: 1.35, depth: 0.95, strength: 0.44 },
      { id: "farm-blocks-ao", x: 1.45, z: 0.65, width: 0.95, depth: 0.75, strength: 0.42 },
    );
  } else if (specs.length < 3) {
    // Ensure every remaining Studio 404 wing, Farm zone, or Map hub has grounded floor AO under its main props
    const { minX, maxX, minZ } = loc.walkBounds;
    const spanX = Math.max(2.6, (maxX - minX) * 0.36);
    const backZ = Math.max(minZ + 0.55, -2.1);
    specs.push(
      { id: `${worldId}-set-center-ao`, x: 0, z: backZ, width: 3.4, depth: 1.1, strength: 0.44 },
      { id: `${worldId}-set-left-ao`, x: -spanX, z: backZ * 0.65, width: 1.6, depth: 0.85, strength: 0.42 },
      { id: `${worldId}-set-right-ao`, x: spanX, z: backZ * 0.65, width: 1.6, depth: 0.85, strength: 0.42 },
    );
  }

  return specs;
}

/**
 * Create a lightweight floor contact-AO decal mesh that can be parented directly under any
 * 2D cardboard cutout or 3D prop base so grounding moves and rotates with the asset.
 */
export function createContactGroundingDecal(spec: ContactGroundingSpec): THREE.Mesh {
  const tex = getSharedContactAoTexture();
  const baseStrength = Math.max(0.1, Math.min(0.85, spec.strength ?? 0.44));
  const mat = new THREE.MeshBasicMaterial({
    color: "#16100d",
    map: tex,
    transparent: true,
    opacity: baseStrength,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(sharedDecalUnitPlane, mat);
  mesh.name = `ContactAO:${spec.id}`;
  mesh.position.set(spec.x, (spec.y ?? 0) + 0.008, spec.z);
  mesh.rotation.y = spec.yaw ?? 0;
  mesh.scale.set(Math.max(0.2, spec.width), 1, Math.max(0.14, spec.depth));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  mesh.userData.contactAoBaseStrength = baseStrength;
  mesh.userData.isContactGroundingDecal = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Practical Fixture Visual + PointLight Builder (WebGL2-Safe)
// ---------------------------------------------------------------------------

interface BuiltPracticalFixture {
  readonly spec: PracticalFixtureSpec;
  readonly group: THREE.Group;
  readonly light: THREE.PointLight;
  readonly bulbMat: THREE.MeshBasicMaterial;
  readonly phase: number;
}

function createPracticalFixtureInstance(spec: PracticalFixtureSpec, phaseIndex: number): BuiltPracticalFixture {
  const group = new THREE.Group();
  group.name = `PracticalFixture:${spec.id}`;
  group.position.set(spec.x, spec.y, spec.z);

  const scale = spec.housingScale ?? 1.0;
  const metalMat = new THREE.MeshStandardMaterial({
    color: spec.kind === "barn-lantern" || spec.kind === "porch-lamp" ? "#3b2c22" : "#262326",
    roughness: 0.52,
    metalness: 0.62,
  });
  const bulbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(spec.colorHex),
    toneMapped: false,
  });

  const hideTheaterDuplicateMesh = spec.id.startsWith("theater-");

  if (!hideTheaterDuplicateMesh) {
    if (spec.kind === "footlight") {
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.1 * scale, 0.14 * scale), metalMat);
      scoop.position.y = 0.05 * scale;
      scoop.castShadow = false;
      scoop.receiveShadow = true;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.048 * scale, 10, 8), bulbMat);
      bulb.position.set(0, 0.07 * scale, -0.02 * scale);
      group.add(scoop, bulb);
    } else if (spec.kind === "barn-lantern" || spec.kind === "porch-lamp") {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.09 * scale, 8), metalMat);
      cap.position.y = 0.14 * scale;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085 * scale, 0.095 * scale, 0.05 * scale, 8), metalMat);
      base.position.y = -0.1 * scale;
      const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.068 * scale, 0.068 * scale, 0.18 * scale, 10), bulbMat);
      globe.position.y = 0.02 * scale;
      group.add(cap, base, globe);
    } else if (spec.kind === "glowing-window") {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.68 * scale, 0.52 * scale, 0.06 * scale), metalMat);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.56 * scale, 0.4 * scale), bulbMat);
      pane.position.z = 0.036 * scale;
      group.add(frame, pane);
    } else {
      // fresnel-lamp or booth-lamp
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * scale, 0.11 * scale, 0.2 * scale, 10), metalMat);
      housing.rotation.x = Math.PI * 0.35;
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.062 * scale, 10, 8), bulbMat);
      lens.position.set(0, -0.05 * scale, 0.06 * scale);
      group.add(housing, lens);
    }
  }

  // Real physical PointLight (castShadow = false: single key owns shadows, practicals fill nearby cutouts/actors)
  const light = new THREE.PointLight(
    new THREE.Color(spec.colorHex),
    spec.intensity,
    spec.distance,
    spec.decay ?? 2.0,
  );
  light.castShadow = false;
  light.position.set(0, spec.kind === "footlight" ? 0.16 : 0.0, spec.kind === "glowing-window" ? 0.25 : 0);
  group.add(light);

  return {
    spec,
    group,
    light,
    bulbMat,
    phase: phaseIndex * 1.73 + 0.4,
  };
}

/**
 * Plan location-appropriate practical light fixtures (max 4 PointLights per set for WebGL2 performance).
 */
export function planLocationPracticalFixtures(worldId: StageWorldId): readonly PracticalFixtureSpec[] {
  const loc = getMapLocation(worldId);
  const { minX, maxX, minZ, maxZ } = loc.walkBounds;
  const spanX = Math.max(3.6, (maxX - minX) * 0.38);
  const frontZ = Math.min(maxZ - 0.35, 2.4);
  const backZ = Math.max(minZ + 0.45, -2.8);
  const family: MapLocationFamily = loc.family;

  if (family === "farm" || worldId === "farm-world-map") {
    return [
      {
        id: `${worldId}-lantern-left`,
        kind: "barn-lantern",
        x: -spanX * 0.82,
        y: 1.45,
        z: backZ * 0.65,
        colorHex: "#ffb963",
        intensity: 3.1,
        distance: 7.2,
        flickerAmp: 0.08,
        flickerHz: 4.2,
      },
      {
        id: `${worldId}-lantern-right`,
        kind: "porch-lamp",
        x: spanX * 0.82,
        y: 1.55,
        z: backZ * 0.55,
        colorHex: "#ffca78",
        intensity: 2.9,
        distance: 7.0,
        flickerAmp: 0.06,
        flickerHz: 3.5,
      },
      {
        id: `${worldId}-window-hearth`,
        kind: "glowing-window",
        x: 0,
        y: 1.75,
        z: backZ - 0.15,
        colorHex: "#ffd38a",
        intensity: 2.4,
        distance: 6.8,
        flickerAmp: 0.03,
        flickerHz: 2.1,
      },
    ];
  }

  if (worldId === "s404-control-booth" || worldId === "s404-workbench" || worldId === "s404-spark-pit") {
    return [
      {
        id: `${worldId}-booth-amber`,
        kind: "booth-lamp",
        x: -spanX * 0.72,
        y: 1.85,
        z: backZ * 0.5,
        colorHex: "#ffae5c",
        intensity: 3.0,
        distance: 6.8,
        flickerAmp: 0.03,
      },
      {
        id: `${worldId}-crt-cyan`,
        kind: "fresnel-lamp",
        x: spanX * 0.68,
        y: 1.65,
        z: backZ * 0.45,
        colorHex: "#6cf2e4",
        intensity: 2.4,
        distance: 6.4,
        flickerAmp: 0.04,
        flickerHz: 5.0,
      },
      {
        id: `${worldId}-apron-foot`,
        kind: "footlight",
        x: 0,
        y: 0.02,
        z: frontZ * 0.65,
        colorHex: "#ffd28a",
        intensity: 2.2,
        distance: 6.2,
        flickerAmp: 0.02,
      },
    ];
  }

  // Studio 404 main stage, wings, map hub, and showcase stages: warm footlights + side practicals
  return [
    {
      id: `${worldId}-foot-left`,
      kind: "footlight",
      x: -Math.min(2.1, spanX * 0.55),
      y: 0.02,
      z: frontZ * 0.72,
      colorHex: "#ffcb7d",
      intensity: 2.5,
      distance: 6.4,
      flickerAmp: 0.025,
    },
    {
      id: `${worldId}-foot-right`,
      kind: "footlight",
      x: Math.min(2.1, spanX * 0.55),
      y: 0.02,
      z: frontZ * 0.72,
      colorHex: "#ffd694",
      intensity: 2.5,
      distance: 6.4,
      flickerAmp: 0.025,
    },
    {
      id: `${worldId}-wing-practical`,
      kind: "fresnel-lamp",
      x: -spanX * 0.85,
      y: 2.15,
      z: backZ * 0.4,
      colorHex: "#ffba6b",
      intensity: 2.8,
      distance: 7.4,
      flickerAmp: 0.03,
    },
    {
      id: `${worldId}-booth-accent`,
      kind: "booth-lamp",
      x: spanX * 0.85,
      y: 2.05,
      z: backZ * 0.45,
      colorHex: "#7be8dc",
      intensity: 2.1,
      distance: 6.8,
      flickerAmp: 0.03,
    },
  ];
}

// ---------------------------------------------------------------------------
// Main Pillar 3 Cinema Lighting Rig Controller
// ---------------------------------------------------------------------------

export interface CinemaLightingApplyParams {
  readonly worldId: StageWorldId;
  readonly timeSec: number;
  readonly lightingEnabled: boolean;
  readonly focusX: number;
  readonly focusY: number;
  readonly focusZ: number;
  readonly mapScouting: boolean;
  readonly keyLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly rimLeftLight: THREE.DirectionalLight;
  readonly rimRightLight: THREE.DirectionalLight;
  readonly actorSpot: THREE.PointLight;
  readonly bgColor: THREE.Color;
  readonly fog: THREE.FogExp2;
  /** Optional preset override passed per-frame from params. */
  readonly presetOverride?: CinemaLightingPresetId;
  /** Optional debug mode override passed per-frame from params. */
  readonly debugModeOverride?: CinemaDebugMode;
  /** Optional moving/placed stage anchor. */
  readonly stageAnchorOverride?: CinemaStageAnchor | null;
}

export class CinemaLightingRig3D implements CinemaLightingRigController {
  readonly group = new THREE.Group();
  private readonly locationPracticalsGroup = new THREE.Group();
  private readonly stagePracticalsGroup = new THREE.Group();
  private readonly contactGroundingGroup = new THREE.Group();

  private preset: CinemaLightingPresetId = "night-stage";
  private userLockedPreset = false;
  private debugMode: CinemaDebugMode = "normal";
  private enabled = true;
  private activeWorldId: StageWorldId = "theater";
  private stageAnchor: CinemaStageAnchor | null = null;

  private readonly locationPracticalsCache = new Map<StageWorldId, BuiltPracticalFixture[]>();
  private readonly stagePracticals: BuiltPracticalFixture[] = [];
  private readonly externalPracticalLights = new Set<BuiltPracticalFixture>();
  private readonly contactDecals: THREE.Mesh[] = [];

  private readonly keyDirVec = new THREE.Vector3(-0.42, 0.64, 0.64).normalize();
  private readonly clayMaterial: THREE.MeshStandardMaterial;
  private readonly clayMaterialDouble: THREE.MeshStandardMaterial;
  private readonly claySavedState = new Map<
    THREE.Object3D,
    { readonly visible: boolean; readonly material?: THREE.Material | THREE.Material[] }
  >();
  private readonly clayAlphaMaskCache = new WeakMap<THREE.Texture, THREE.CanvasTexture>();
  private readonly clayCutoutMatCache = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
  private readonly createdClayCutoutMats: THREE.MeshStandardMaterial[] = [];
  private readonly createdClayAlphaTextures: THREE.CanvasTexture[] = [];
  private clayActive = false;
  private forceSingleSidedClay = false;

  private shadowFrustumHelper: THREE.CameraHelper | null = null;
  private shadowFootprintGroup: THREE.Group | null = null;
  private footprintOuterFrame: THREE.Group | null = null;
  private footprintRayBeam: THREE.Mesh | null = null;
  private footprintSunOrb: THREE.Mesh | null = null;
  private trackedKeyLight: THREE.DirectionalLight | null = null;

  private telemetry: CinemaLightingTelemetry = {
    preset: "night-stage",
    debugMode: "normal",
    worldId: "theater",
    shadowFrustumSize: 12.4,
    shadowMapSize: 2048,
    shadowTexelWorldSize: 12.4 / 2048,
    shadowBias: -0.00015,
    shadowNormalBias: 0.02,
    shadowNear: 1,
    shadowFar: 28,
    keyDirection: { x: -0.42, y: 0.64, z: 0.64 },
    keyIntensity: 0.42,
    hemiIntensity: 0.11,
    envIntensity: 0.07,
    activePracticalCount: 0,
    contactGroundingCount: 0,
  };

  constructor(private readonly scene: THREE.Scene, parentRoot: THREE.Group) {
    this.group.name = "CinemaLightingRig3D";
    this.locationPracticalsGroup.name = "CinemaLocationPracticals";
    this.stagePracticalsGroup.name = "CinemaMovingStagePracticals";
    this.contactGroundingGroup.name = "CinemaContactGroundingAO";
    this.group.add(this.locationPracticalsGroup, this.stagePracticalsGroup, this.contactGroundingGroup);
    parentRoot.add(this.group);

    // Calibrated studio mid-clay materials for `clay-shadows` debug audit (`threejs-lighting-and-gi`)
    this.clayMaterial = new THREE.MeshStandardMaterial({
      color: "#c8c4bc",
      roughness: 0.92,
      metalness: 0.0,
    });
    this.clayMaterialDouble = new THREE.MeshStandardMaterial({
      color: "#c8c4bc",
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // Build reusable pair of moving-stage apron footlights attached to `stagePracticalsGroup`
    const stageFootSpecs: readonly PracticalFixtureSpec[] = [
      {
        id: "moving-stage-foot-l",
        kind: "footlight",
        x: -1.35,
        y: 0.02,
        z: 1.45,
        colorHex: "#ffcf82",
        intensity: 2.6,
        distance: 5.8,
        flickerAmp: 0.02,
      },
      {
        id: "moving-stage-foot-r",
        kind: "footlight",
        x: 1.35,
        y: 0.02,
        z: 1.45,
        colorHex: "#ffd99c",
        intensity: 2.6,
        distance: 5.8,
        flickerAmp: 0.02,
      },
    ];
    stageFootSpecs.forEach((spec, idx) => {
      const built = createPracticalFixtureInstance(spec, idx + 10);
      this.stagePracticals.push(built);
      this.stagePracticalsGroup.add(built.group);
    });
    this.stagePracticalsGroup.visible = false;
  }

  getPreset(): CinemaLightingPresetId {
    return this.preset;
  }

  setPreset(preset: CinemaLightingPresetId): void {
    this.preset = preset;
    this.userLockedPreset = true;
  }

  getDebugMode(): CinemaDebugMode {
    return this.debugMode;
  }

  setDebugMode(mode: CinemaDebugMode): void {
    if (this.debugMode === mode) return;
    this.debugMode = mode;
    if (mode !== "clay-shadows") {
      this.restoreClayShadowsMode();
    }
    if (mode !== "shadow-frustum") {
      if (this.shadowFrustumHelper) this.shadowFrustumHelper.visible = false;
      if (this.shadowFootprintGroup) this.shadowFootprintGroup.visible = false;
    }
  }

  setForceSingleSidedClay(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.forceSingleSidedClay === next) return;
    this.forceSingleSidedClay = next;
    if (this.clayActive) {
      this.restoreClayShadowsMode();
      this.applyClayShadowsMode();
    }
  }

  setStageAnchor(anchor: CinemaStageAnchor | null): void {
    this.stageAnchor = anchor;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
    if (!enabled) {
      this.restoreClayShadowsMode();
      if (this.shadowFrustumHelper) this.shadowFrustumHelper.visible = false;
      if (this.shadowFootprintGroup) this.shadowFootprintGroup.visible = false;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getTelemetry(): CinemaLightingTelemetry {
    return this.telemetry;
  }

  /**
   * Attach practical fixtures directly onto an external moving location or stage group so
   * lighting travels seamlessly with that group's transform.
   */
  attachPracticalsToGroup(
    targetGroup: THREE.Object3D,
    specs: readonly PracticalFixtureSpec[],
  ): { dispose: () => void } {
    const builtList: BuiltPracticalFixture[] = [];
    specs.forEach((spec, idx) => {
      const built = createPracticalFixtureInstance(spec, idx + 20);
      targetGroup.add(built.group);
      this.externalPracticalLights.add(built);
      builtList.push(built);
    });
    return {
      dispose: () => {
        for (const b of builtList) {
          this.externalPracticalLights.delete(b);
          targetGroup.remove(b.group);
          disposeObject3DHierarchy(b.group);
        }
      },
    };
  }

  /**
   * Register contact-grounding floor AO decals under 2D cardboard cutouts & 3D prop bases
   * for the current location.
   */
  syncLocationContactGroundings(specs: readonly ContactGroundingSpec[]): void {
    for (const m of this.contactDecals) {
      this.contactGroundingGroup.remove(m);
      (m.material as THREE.Material).dispose();
    }
    this.contactDecals.length = 0;

    for (const spec of specs) {
      const decal = createContactGroundingDecal(spec);
      this.contactGroundingGroup.add(decal);
      this.contactDecals.push(decal);
    }
  }

  private getOrBuildLocationPracticals(worldId: StageWorldId): BuiltPracticalFixture[] {
    const existing = this.locationPracticalsCache.get(worldId);
    if (existing) return existing;

    const specs = planLocationPracticalFixtures(worldId);
    const builtList = specs.map((spec, idx) => {
      const built = createPracticalFixtureInstance(spec, idx);
      this.locationPracticalsGroup.add(built.group);
      return built;
    });
    this.locationPracticalsCache.set(worldId, builtList);
    return builtList;
  }

  private extractAlphaMaskTexture(srcTex: THREE.Texture): THREE.CanvasTexture | null {
    const cached = this.clayAlphaMaskCache.get(srcTex);
    if (cached) return cached;
    if (typeof document === "undefined") return null;

    const img = srcTex.image as
      | (CanvasImageSource & { readonly width?: number; readonly height?: number })
      | undefined;
    if (!img || !img.width || !img.height) return null;

    const w = Math.min(256, Math.max(16, img.width));
    const h = Math.min(256, Math.max(16, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    try {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3]!;
        d[i] = a;
        d[i + 1] = a;
        d[i + 2] = a;
        d[i + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {
      return null;
    }

    const maskTex = new THREE.CanvasTexture(canvas);
    maskTex.flipY = srcTex.flipY;
    maskTex.wrapS = srcTex.wrapS;
    maskTex.wrapT = srcTex.wrapT;
    maskTex.repeat.copy(srcTex.repeat);
    maskTex.offset.copy(srcTex.offset);
    maskTex.needsUpdate = true;
    this.clayAlphaMaskCache.set(srcTex, maskTex);
    this.createdClayAlphaTextures.push(maskTex);
    return maskTex;
  }

  private getClayCutoutMaterial(origMat: THREE.Material): THREE.MeshStandardMaterial {
    const cached = this.clayCutoutMatCache.get(origMat);
    if (cached) return cached;

    const std = origMat as THREE.MeshStandardMaterial;
    const alphaMap = std.alphaMap ?? (std.map ? this.extractAlphaMaskTexture(std.map) : null);
    const mat = new THREE.MeshStandardMaterial({
      color: "#c8c4bc",
      roughness: 0.92,
      metalness: 0.0,
      side: origMat.side,
      ...(alphaMap ? { alphaMap } : {}),
      alphaTest: Math.max(0.28, std.alphaTest || 0.35),
    });
    // Only cache permanently if alphaMap resolved (otherwise retry once image finishes loading)
    if (alphaMap || !std.map) {
      this.clayCutoutMatCache.set(origMat, mat);
    }
    this.createdClayCutoutMats.push(mat);
    return mat;
  }

  private isRigOwnedDebugNode(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (
        cur === this.contactGroundingGroup ||
        cur === this.shadowFrustumHelper ||
        cur === this.shadowFootprintGroup ||
        cur.userData?.isContactGroundingDecal === true
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  }

  /**
   * Smart per-mesh Clay + Shadows audit mode:
   * - Hides sky domes (`BackSide`), additive/shader volumetric beams, `Points`/`Sprite` particles,
   *   and non-cutout transparent overlays (like foreground framing planes) so the camera is never blocked.
   * - Preserves alpha cutout silhouettes on 2D cardboard flats & characters.
   * - Applies matte studio clay to all opaque 3D stage/prop geometry.
   */
  private applyClayShadowsMode(): void {
    this.clayActive = true;
    this.scene.traverse((obj) => {
      if (this.claySavedState.has(obj)) return;
      if (this.isRigOwnedDebugNode(obj)) return;

      if (obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
        this.claySavedState.set(obj, { visible: obj.visible });
        obj.visible = false;
        return;
      }

      if (!(obj instanceof THREE.Mesh)) return;
      const origMat = obj.material;
      const primary = Array.isArray(origMat) ? origMat[0] : origMat;
      if (!primary) return;

      const matAny = primary as THREE.MeshStandardMaterial;
      const isBackSideShell = primary.side === THREE.BackSide;
      const isAdditiveOrShader =
        primary.blending === THREE.AdditiveBlending || primary instanceof THREE.ShaderMaterial;
      const isTransparentOverlay =
        primary.transparent === true && primary.depthWrite === false && !(primary.alphaTest > 0);

      if (isBackSideShell || isAdditiveOrShader || isTransparentOverlay) {
        this.claySavedState.set(obj, { visible: obj.visible, material: origMat });
        obj.visible = false;
        return;
      }

      const isAlphaCutout = primary.alphaTest > 0 || Boolean(matAny.alphaMap);
      this.claySavedState.set(obj, { visible: obj.visible, material: origMat });
      if (isAlphaCutout) {
        obj.material = this.getClayCutoutMaterial(primary);
      } else {
        obj.material =
          primary.side === THREE.DoubleSide && !this.forceSingleSidedClay
            ? this.clayMaterialDouble
            : this.clayMaterial;
      }
    });
  }

  private restoreClayShadowsMode(): void {
    if (!this.clayActive && this.claySavedState.size === 0) return;
    for (const [obj, saved] of this.claySavedState) {
      obj.visible = saved.visible;
      if (saved.material !== undefined && obj instanceof THREE.Mesh) {
        obj.material = saved.material;
      }
    }
    this.claySavedState.clear();
    this.clayActive = false;
  }

  private ensureShadowFrustumHelpers(keyLight: THREE.DirectionalLight): void {
    if (!this.shadowFrustumHelper || this.trackedKeyLight !== keyLight) {
      if (this.shadowFrustumHelper) {
        this.scene.remove(this.shadowFrustumHelper);
        this.shadowFrustumHelper.dispose();
      }
      this.trackedKeyLight = keyLight;
      this.shadowFrustumHelper = new THREE.CameraHelper(keyLight.shadow.camera);
      this.shadowFrustumHelper.name = "CinemaShadowFrustumHelper";
      this.shadowFrustumHelper.visible = false;
      this.scene.add(this.shadowFrustumHelper);
    }

    if (!this.shadowFootprintGroup) {
      const grp = new THREE.Group();
      grp.name = "CinemaShadowFootprintOverlay";
      grp.visible = false;

      // Outer shadow frustum coverage frame (unit square scaled to `frustumSize`)
      const outerFrame = new THREE.Group();
      const outerMat = new THREE.MeshBasicMaterial({
        color: "#ffd04d",
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const edgeThick = 0.012;
      const north = new THREE.Mesh(new THREE.PlaneGeometry(1, edgeThick), outerMat);
      north.rotation.x = -Math.PI * 0.5;
      north.position.set(0, 0.055, -0.5);
      const south = new THREE.Mesh(new THREE.PlaneGeometry(1, edgeThick), outerMat);
      south.rotation.x = -Math.PI * 0.5;
      south.position.set(0, 0.055, 0.5);
      const east = new THREE.Mesh(new THREE.PlaneGeometry(edgeThick, 1), outerMat);
      east.rotation.x = -Math.PI * 0.5;
      east.position.set(0.5, 0.055, 0);
      const west = new THREE.Mesh(new THREE.PlaneGeometry(edgeThick, 1), outerMat);
      west.rotation.x = -Math.PI * 0.5;
      west.position.set(-0.5, 0.055, 0);
      outerFrame.add(north, south, east, west);

      // Inner hero-stage reference ring + snapped-target crosshair right in camera view
      const innerMat = new THREE.MeshBasicMaterial({
        color: "#4ef0ff",
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.65, 2.74, 48), innerMat);
      innerRing.rotation.x = -Math.PI * 0.5;
      innerRing.position.y = 0.06;
      const crossX = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.055), innerMat);
      crossX.rotation.x = -Math.PI * 0.5;
      crossX.position.y = 0.065;
      const crossZ = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 1.1), innerMat);
      crossZ.rotation.x = -Math.PI * 0.5;
      crossZ.position.y = 0.065;

      // Bold golden key-direction ray beam + glowing sun indicator sphere
      const rayMat = new THREE.MeshBasicMaterial({
        color: "#ffd65c",
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
      });
      const rayBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 8), rayMat);
      rayBeam.renderOrder = 900;
      const sunOrb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), rayMat);
      sunOrb.renderOrder = 901;

      grp.add(outerFrame, innerRing, crossX, crossZ, rayBeam, sunOrb);
      this.scene.add(grp);
      this.shadowFootprintGroup = grp;
      this.footprintOuterFrame = outerFrame;
      this.footprintRayBeam = rayBeam;
      this.footprintSunOrb = sunOrb;
    }
  }

  apply(params: CinemaLightingApplyParams): void {
    if (params.presetOverride !== undefined) {
      this.preset = params.presetOverride;
      this.userLockedPreset = true;
    } else if (!this.userLockedPreset && this.activeWorldId !== params.worldId) {
      this.preset = resolveDefaultCinemaPreset(params.worldId);
    }
    if (params.debugModeOverride !== undefined) {
      this.setDebugMode(params.debugModeOverride);
    }
    if (params.stageAnchorOverride !== undefined) {
      this.stageAnchor = params.stageAnchorOverride;
    }

    this.activeWorldId = params.worldId;
    if (!this.enabled) return;

    const cfg = CINEMA_LIGHTING_PRESETS[this.preset];
    const loc = getMapLocation(params.worldId);
    const isPracticalOnly = this.debugMode === "practical-only";
    const isClayShadows = this.debugMode === "clay-shadows";
    const isShadowFrustum = this.debugMode === "shadow-frustum";

    // 1. Single authoritative key direction vector (rotates gently if a moving stage is anchored with yaw)
    const anchor = this.stageAnchor;
    const effectiveAzimuth = cfg.keyAzimuthDeg + (anchor?.yaw ? THREE.MathUtils.radToDeg(anchor.yaw) * 0.25 : 0);
    computeKeyDirectionVector(cfg.keyElevationDeg, effectiveAzimuth, this.keyDirVec);

    // 2. Fit tight shadow frustum to active stage or scouting region & snap to shadow texels
    const focusX = anchor ? anchor.x : params.focusX;
    const focusY = anchor ? anchor.y : 0;
    const focusZ = anchor ? anchor.z : params.focusZ;
    const halfExtent = anchor
      ? Math.max(4.8, Math.min(9.5, (anchor.radius ?? 2.8) + 3.4))
      : params.mapScouting
        ? 8.4
        : 6.2;
    const mapSize = Math.max(512, params.keyLight.shadow.mapSize.x || 2048);

    const shadowState = computeTexelSnappedShadowState({
      keyDirection: this.keyDirVec,
      focusX,
      focusY,
      focusZ,
      halfExtent,
      mapSize,
    });

    const shCam = params.keyLight.shadow.camera;
    const projDirty =
      Math.abs(shCam.left - -shadowState.halfExtent) > 0.001 ||
      Math.abs(shCam.right - shadowState.halfExtent) > 0.001 ||
      Math.abs(shCam.top - shadowState.halfExtent) > 0.001 ||
      Math.abs(shCam.bottom - -shadowState.halfExtent) > 0.001 ||
      Math.abs(shCam.near - shadowState.near) > 0.01 ||
      Math.abs(shCam.far - shadowState.far) > 0.01;

    if (projDirty) {
      shCam.left = -shadowState.halfExtent;
      shCam.right = shadowState.halfExtent;
      shCam.top = shadowState.halfExtent;
      shCam.bottom = -shadowState.halfExtent;
      shCam.near = shadowState.near;
      shCam.far = shadowState.far;
      shCam.updateProjectionMatrix();
    }

    params.keyLight.shadow.bias = shadowState.bias;
    params.keyLight.shadow.normalBias = shadowState.normalBias;
    params.keyLight.shadow.radius = this.preset === "daylight" ? 1.8 : 2.4;
    params.keyLight.target.position.set(shadowState.targetX, shadowState.targetY, shadowState.targetZ);
    params.keyLight.position.set(shadowState.lightX, shadowState.lightY, shadowState.lightZ);
    params.keyLight.target.updateMatrixWorld();

    // 3. Apply calibrated preset direct + fill + PMREM environment balance
    const enabledScale = params.lightingEnabled ? 1.0 : 0.45;
    const keyInt = isPracticalOnly ? 0.03 : cfg.keyIntensity * enabledScale;
    const hemiInt = isPracticalOnly ? 0.04 : cfg.hemiIntensity * enabledScale;
    const rimLInt = isPracticalOnly ? 0.0 : cfg.rimLeftIntensity * enabledScale;
    const rimRInt = isPracticalOnly ? 0.0 : cfg.rimRightIntensity * enabledScale;
    const envInt = isPracticalOnly ? 0.03 : cfg.envIntensity * enabledScale;

    params.keyLight.color.set(isClayShadows ? "#fff7ea" : cfg.keyHex);
    params.keyLight.intensity = isClayShadows ? Math.max(1.8, keyInt) : keyInt;
    params.hemiLight.color.set(isClayShadows ? "#d9e4f5" : cfg.hemiSkyHex);
    params.hemiLight.groundColor.set(isClayShadows ? "#524c46" : cfg.hemiGroundHex);
    params.hemiLight.intensity = isClayShadows ? 0.36 : hemiInt;
    params.rimLeftLight.color.set(cfg.rimLeftHex);
    params.rimLeftLight.intensity = isClayShadows ? 0.22 : rimLInt;
    params.rimRightLight.color.set(cfg.rimRightHex);
    params.rimRightLight.intensity = isClayShadows ? 0.18 : rimRInt;
    params.actorSpot.intensity = isPracticalOnly
      ? 0.0
      : isClayShadows
        ? 0.0
        : this.preset === "night-stage"
          ? params.actorSpot.intensity * 0.55
          : this.preset === "blue-hour"
            ? params.actorSpot.intensity * 0.18
            : 0.0;

    this.scene.environmentIntensity = isClayShadows ? 0.16 : envInt;

    const bgHex = isPracticalOnly
      ? "#050406"
      : isClayShadows
        ? "#2a2826"
        : loc.exteriorSky
          ? cfg.bgHexExterior
          : cfg.bgHexStudio;
    params.bgColor.set(bgHex);
    if (this.scene.background !== params.bgColor) this.scene.background = params.bgColor;
    params.fog.color.copy(params.bgColor);
    params.fog.density = isClayShadows ? 0.0 : cfg.fogDensity;
    this.scene.fog = params.fog;

    // 4. Update location practical fixtures & moving-stage practicals
    const activeLocPracticals = this.getOrBuildLocationPracticals(params.worldId);
    for (const [id, list] of this.locationPracticalsCache) {
      const visible = id === params.worldId;
      for (const item of list) {
        item.group.visible = visible;
      }
    }

    const practicalMult = isClayShadows
      ? 0.0
      : isPracticalOnly
        ? 1.85
        : cfg.practicalScale * enabledScale;

    let activePracticalCount = 0;
    const updatePractical = (item: BuiltPracticalFixture, visible: boolean) => {
      item.group.visible = visible;
      if (!visible) return;
      const amp = item.spec.flickerAmp ?? 0.03;
      const hz = item.spec.flickerHz ?? 3.1;
      const flicker =
        1.0 +
        Math.sin(params.timeSec * hz * Math.PI * 2 + item.phase) * amp +
        Math.sin(params.timeSec * (hz * 1.73) * Math.PI * 2 + item.phase * 1.9) * (amp * 0.45);
      const finalInt = item.spec.intensity * practicalMult * flicker;
      item.light.intensity = finalInt;
      if (finalInt > 0.05) activePracticalCount++;
    };

    for (const item of activeLocPracticals) {
      updatePractical(item, true);
    }

    // Moving stage anchor practicals follow the placed/moving stage position + yaw!
    const hasStageAnchor = anchor !== null;
    this.stagePracticalsGroup.visible = hasStageAnchor;
    if (anchor) {
      const r = Math.max(1.2, anchor.radius ?? 2.2);
      this.stagePracticalsGroup.position.set(anchor.x, anchor.y, anchor.z);
      this.stagePracticalsGroup.rotation.set(0, anchor.yaw ?? 0, 0);
      if (this.stagePracticals.length >= 2) {
        this.stagePracticals[0]!.group.position.set(-r * 0.55, 0.02, r * 0.68);
        this.stagePracticals[1]!.group.position.set(r * 0.55, 0.02, r * 0.68);
      }
    }
    for (const item of this.stagePracticals) {
      updatePractical(item, hasStageAnchor);
    }
    for (const item of this.externalPracticalLights) {
      updatePractical(item, item.group.visible);
    }

    // 5. Contact grounding / floor AO modulation (indirect-only contact grounding)
    const aoMult = isPracticalOnly ? 0.18 : isClayShadows ? 0.5 : cfg.contactAoOpacity;
    let contactGroundingCount = 0;
    for (const decal of this.contactDecals) {
      const mat = decal.material as THREE.MeshBasicMaterial;
      const base = (decal.userData.contactAoBaseStrength as number | undefined) ?? 0.44;
      mat.opacity = Math.min(0.8, base * (aoMult / 0.44));
      decal.visible = aoMult > 0.05;
      if (decal.visible) contactGroundingCount++;
    }

    // 6. Debug mode overlays (`clay-shadows` & `shadow-frustum`)
    if (isClayShadows) {
      this.applyClayShadowsMode();
    } else if (this.clayActive) {
      this.restoreClayShadowsMode();
    }

    if (isShadowFrustum) {
      this.ensureShadowFrustumHelpers(params.keyLight);
      params.keyLight.updateMatrixWorld(true);
      shCam.updateMatrixWorld(true);
      if (this.shadowFrustumHelper) {
        this.shadowFrustumHelper.visible = true;
        this.shadowFrustumHelper.update();
      }
      if (this.shadowFootprintGroup && this.footprintOuterFrame && this.footprintRayBeam && this.footprintSunOrb) {
        this.shadowFootprintGroup.visible = true;
        this.shadowFootprintGroup.position.set(shadowState.targetX, shadowState.targetY, shadowState.targetZ);
        this.footprintOuterFrame.scale.set(shadowState.frustumSize, 1, shadowState.frustumSize);

        // Position directional key-ray beam from snapped target toward key light (4.2m visible length)
        const rayLen = 4.2;
        this.footprintRayBeam.scale.set(1, rayLen, 1);
        this.footprintRayBeam.position.set(
          this.keyDirVec.x * rayLen * 0.5,
          this.keyDirVec.y * rayLen * 0.5 + 0.08,
          this.keyDirVec.z * rayLen * 0.5,
        );
        this.footprintRayBeam.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.keyDirVec);
        this.footprintSunOrb.position.set(
          this.keyDirVec.x * rayLen,
          this.keyDirVec.y * rayLen + 0.08,
          this.keyDirVec.z * rayLen,
        );
      }
    } else {
      if (this.shadowFrustumHelper) this.shadowFrustumHelper.visible = false;
      if (this.shadowFootprintGroup) this.shadowFootprintGroup.visible = false;
    }

    // 7. Update live telemetry snapshot
    this.telemetry = {
      preset: this.preset,
      debugMode: this.debugMode,
      worldId: params.worldId,
      shadowFrustumSize: Number(shadowState.frustumSize.toFixed(2)),
      shadowMapSize: mapSize,
      shadowTexelWorldSize: Number(shadowState.texelWorldSize.toFixed(5)),
      shadowBias: shadowState.bias,
      shadowNormalBias: Number(shadowState.normalBias.toFixed(4)),
      shadowNear: Number(shadowState.near.toFixed(2)),
      shadowFar: Number(shadowState.far.toFixed(2)),
      keyDirection: {
        x: Number(this.keyDirVec.x.toFixed(3)),
        y: Number(this.keyDirVec.y.toFixed(3)),
        z: Number(this.keyDirVec.z.toFixed(3)),
      },
      keyIntensity: Number(keyInt.toFixed(2)),
      hemiIntensity: Number(hemiInt.toFixed(2)),
      envIntensity: Number(envInt.toFixed(2)),
      activePracticalCount,
      contactGroundingCount,
    };
  }

  dispose(): void {
    this.restoreClayShadowsMode();
    this.clayMaterial.dispose();
    this.clayMaterialDouble.dispose();
    for (const m of this.createdClayCutoutMats) m.dispose();
    this.createdClayCutoutMats.length = 0;
    for (const t of this.createdClayAlphaTextures) t.dispose();
    this.createdClayAlphaTextures.length = 0;
    if (this.shadowFrustumHelper) {
      this.scene.remove(this.shadowFrustumHelper);
      this.shadowFrustumHelper.dispose();
      this.shadowFrustumHelper = null;
    }
    if (this.shadowFootprintGroup) {
      this.scene.remove(this.shadowFootprintGroup);
      disposeObject3DHierarchy(this.shadowFootprintGroup);
      this.shadowFootprintGroup = null;
      this.footprintOuterFrame = null;
      this.footprintRayBeam = null;
      this.footprintSunOrb = null;
    }
    for (const list of this.locationPracticalsCache.values()) {
      for (const item of list) {
        this.locationPracticalsGroup.remove(item.group);
        disposeObject3DHierarchy(item.group);
      }
    }
    this.locationPracticalsCache.clear();
    for (const item of this.stagePracticals) {
      this.stagePracticalsGroup.remove(item.group);
      disposeObject3DHierarchy(item.group);
    }
    this.stagePracticals.length = 0;
    for (const m of this.contactDecals) {
      this.contactGroundingGroup.remove(m);
      (m.material as THREE.Material).dispose();
    }
    this.contactDecals.length = 0;
    this.group.parent?.remove(this.group);
  }
}
