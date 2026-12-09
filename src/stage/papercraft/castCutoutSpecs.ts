/**
 * Canonical VectorCraft die-cut cardstock cutout specifications for all 19 Studio 404 Moppets.
 *
 * Generated and verified against `public/cast/<id>/cardboard-cutout.webp` via
 * `tools/flatten-cast-vectorcraft.mjs --check`.
 *
 * Coordinate convention:
 * - `mouthCenter: readonly [cx, cy]` in normalized `[0..1, 0..1]` top-left-origin texture coordinates
 *   (`px = cx * width`, `py = cy * height`) on `cardboard-cutout.webp`.
 * - `eyeLineY`: normalized `[0..1]` vertical position from top (`py = eyeLineY * height`) for blink,
 *   twin-ring (`neon`), VFD (`tracker`), or phosphor overlays.
 * - `eyeSpanX`: normalized `[0..1]` center-to-center horizontal distance between left and right eyes
 *   (`(rightEyeX - leftEyeX) / width`, so eyes sit near `mouthCenter[0] ± eyeSpanX * 0.5`).
 */
import { canonicalCastId } from "../../choir/castManifest.ts";
import { getSlotActiveAspect, getSlotActiveUrl } from "../studio404AssetSlots.ts";
import {
  DU_TO_METERS,
  STAGE_WORLD_VISUAL_SCALE_MULTIPLIER,
  STUDIO_404_CAST_SCALE_ANCHORS_DU,
  duToMeters,
  duToStageWorldMeters,
} from "../worlds/studio404DuMap.ts";
import {
  WAVE3_CAST_CUTOUT_SPECS,
  WAVE3_CAST_LANDMARK_OVERRIDES,
  WAVE3_CAST_MASK_POINTS,
} from "./castCutoutSpecsWave3.ts";

export { DU_TO_METERS, STAGE_WORLD_VISUAL_SCALE_MULTIPLIER, duToMeters, duToStageWorldMeters };

/** Return canonical DU height for a Studio 404 cutout/rig (`1 DU = 2.54 mm`). */
export function getCastCutoutHeightDu(castId: string): number {
  const direct = castId.toLowerCase();
  const canon = canonicalCastId(castId);
  return (
    CAST_RIG_CONTRACTS[direct]?.duHeight ??
    CAST_RIG_CONTRACTS[canon]?.duHeight ??
    STUDIO_404_CAST_SCALE_ANCHORS_DU[direct]?.du ??
    STUDIO_404_CAST_SCALE_ANCHORS_DU[canon]?.du ??
    100
  );
}

/** Return true CAD height in meters (`du * 0.00254`) for a Studio 404 cutout/rig. */
export function getCastCutoutCadMeters(castId: string): number {
  return duToMeters(getCastCutoutHeightDu(castId));
}

export type FaceOverlayStyle =
  | "neon-rings"
  | "tracker-vfd"
  | "ozzi-wave"
  | "beak"
  | "subtle-mouth";

export type CutoutPropKind =
  | "mic"
  | "guitar"
  | "bass"
  | "stick"
  | "wand"
  | "cable"
  | "pen"
  | "clapper"
  | "mallet"
  | "wave";

export type CutoutLegKind = "boot" | "caster" | "wood" | "tentacles";

export type SecondaryMotionKind =
  | "ears"
  | "aerials"
  | "crest"
  | "cable"
  | "tentacles"
  | "sticks"
  | "none";

export interface CastLandmarkRig {
  /** Normalized `[0..1]` shoulder line from top (`img2threejs` `extract_landmarks.py --style-heads 3`). */
  readonly shoulderY: number;
  readonly shoulderSpanX: number;
  /** Normalized `[0..1]` hip / coat-hem pivot line from top. */
  readonly hipY: number;
  readonly hipSpanX: number;
  /** Viewer-left (`idx = 0`) and viewer-right (`idx = 1`) canon leg construction. */
  readonly leftLegKind: CutoutLegKind;
  readonly rightLegKind: CutoutLegKind;
  /** Damped `spring()` / `pendulum()` secondary feature (`S-34`). */
  readonly secondaryKind: SecondaryMotionKind;
}

export interface CastCutoutSpec {
  readonly cutoutUrl: string;
  readonly width: number;
  readonly height: number;
  readonly aspect: number;
  readonly mouthCenter: readonly [number, number];
  readonly eyeLineY: number;
  readonly eyeSpanX: number;
  readonly faceOverlayStyle: FaceOverlayStyle;
  readonly propKind: CutoutPropKind;
}

const CAST_LANDMARK_OVERRIDES: Record<string, Partial<CastLandmarkRig>> = {
  neon: {
    shoulderY: 0.4,
    shoulderSpanX: 0.32,
    hipY: 0.74,
    hipSpanX: 0.26,
    leftLegKind: "boot",
    rightLegKind: "caster",
    secondaryKind: "cable",
  },
  tabby: {
    shoulderY: 0.46,
    shoulderSpanX: 0.32,
    hipY: 0.69,
    hipSpanX: 0.24,
    secondaryKind: "ears",
  },
  cue: {
    shoulderY: 0.41,
    shoulderSpanX: 0.34,
    hipY: 0.72,
    hipSpanX: 0.22,
    leftLegKind: "boot",
    rightLegKind: "wood",
    secondaryKind: "cable",
  },
  folio: {
    shoulderY: 0.42,
    shoulderSpanX: 0.32,
    hipY: 0.7,
    hipSpanX: 0.24,
    leftLegKind: "caster",
    rightLegKind: "wood",
    secondaryKind: "cable",
  },
  moonbell: {
    shoulderY: 0.48,
    shoulderSpanX: 0.3,
    hipY: 0.66,
    hipSpanX: 0.34,
    leftLegKind: "tentacles",
    rightLegKind: "tentacles",
    secondaryKind: "tentacles",
  },
  chip: {
    shoulderY: 0.46,
    shoulderSpanX: 0.3,
    hipY: 0.72,
    hipSpanX: 0.2,
    secondaryKind: "crest",
  },
  hertz: {
    shoulderY: 0.46,
    shoulderSpanX: 0.34,
    hipY: 0.74,
    hipSpanX: 0.24,
    secondaryKind: "aerials",
  },
  tally: {
    shoulderY: 0.5,
    shoulderSpanX: 0.32,
    hipY: 0.76,
    hipSpanX: 0.2,
    secondaryKind: "aerials",
  },
  watt: {
    shoulderY: 0.52,
    shoulderSpanX: 0.32,
    hipY: 0.76,
    hipSpanX: 0.22,
    secondaryKind: "cable",
  },
  click: {
    shoulderY: 0.45,
    shoulderSpanX: 0.3,
    hipY: 0.74,
    hipSpanX: 0.22,
    secondaryKind: "sticks",
  },
  ...WAVE3_CAST_LANDMARK_OVERRIDES,
};

export function getCastLandmarkRig(castId: string): CastLandmarkRig {
  const ov = CAST_LANDMARK_OVERRIDES[castId.toLowerCase()] ?? CAST_LANDMARK_OVERRIDES[canonicalCastId(castId)];
  return {
    shoulderY: ov?.shoulderY ?? 0.44,
    shoulderSpanX: ov?.shoulderSpanX ?? 0.32,
    hipY: ov?.hipY ?? 0.73,
    hipSpanX: ov?.hipSpanX ?? 0.24,
    leftLegKind: ov?.leftLegKind ?? "boot",
    rightLegKind: ov?.rightLegKind ?? "boot",
    secondaryKind: ov?.secondaryKind ?? "none",
  };
}

export const CAST_CUTOUT_SPECS: Record<string, CastCutoutSpec> = {
  chip: {
    cutoutUrl: "/cast/chip/cardboard-cutout.webp",
    width: 388,
    height: 576,
    aspect: 388 / 576,
    mouthCenter: [0.5, 0.348],
    eyeLineY: 0.296,
    eyeSpanX: 0.19,
    faceOverlayStyle: "beak",
    propKind: "wave",
  },
  clacker: {
    cutoutUrl: "/cast/clacker/cardboard-cutout.webp",
    width: 400,
    height: 576,
    aspect: 400 / 576,
    mouthCenter: [0.5, 0.188],
    eyeLineY: 0.15,
    eyeSpanX: 0.125,
    faceOverlayStyle: "subtle-mouth",
    propKind: "wave",
  },
  clank: {
    cutoutUrl: "/cast/clank/cardboard-cutout.webp",
    width: 348,
    height: 576,
    aspect: 348 / 576,
    mouthCenter: [0.52, 0.212],
    eyeLineY: 0.165,
    eyeSpanX: 0.15,
    faceOverlayStyle: "subtle-mouth",
    propKind: "wave",
  },
  click: {
    cutoutUrl: "/cast/click/cardboard-cutout.webp",
    width: 344,
    height: 576,
    aspect: 344 / 576,
    mouthCenter: [0.498, 0.36],
    eyeLineY: 0.332,
    eyeSpanX: 0.122,
    faceOverlayStyle: "subtle-mouth",
    propKind: "stick",
  },
  cue: {
    cutoutUrl: "/cast/cue/cardboard-cutout.webp",
    width: 428,
    height: 576,
    aspect: 428 / 576,
    mouthCenter: [0.5, 0.288],
    eyeLineY: 0.246,
    eyeSpanX: 0.145,
    faceOverlayStyle: "subtle-mouth",
    propKind: "clapper",
  },
  deck: {
    cutoutUrl: "/cast/deck/cardboard-cutout.webp",
    width: 424,
    height: 576,
    aspect: 424 / 576,
    mouthCenter: [0.5, 0.312],
    eyeLineY: 0.215,
    eyeSpanX: 0.25,
    faceOverlayStyle: "subtle-mouth",
    propKind: "cable",
  },
  folio: {
    cutoutUrl: "/cast/folio/cardboard-cutout.webp",
    width: 440,
    height: 576,
    aspect: 440 / 576,
    mouthCenter: [0.478, 0.3],
    eyeLineY: 0.262,
    eyeSpanX: 0.165,
    faceOverlayStyle: "subtle-mouth",
    propKind: "pen",
  },
  fuzz: {
    cutoutUrl: "/cast/fuzz/cardboard-cutout.webp",
    width: 356,
    height: 576,
    aspect: 356 / 576,
    mouthCenter: [0.53, 0.312],
    eyeLineY: 0.198,
    eyeSpanX: 0.225,
    faceOverlayStyle: "subtle-mouth",
    propKind: "guitar",
  },
  gruff: {
    cutoutUrl: "/cast/gruff/cardboard-cutout.webp",
    width: 492,
    height: 576,
    aspect: 492 / 576,
    mouthCenter: [0.495, 0.275],
    eyeLineY: 0.22,
    eyeSpanX: 0.15,
    faceOverlayStyle: "subtle-mouth",
    propKind: "bass",
  },
  hertz: {
    cutoutUrl: "/cast/hertz/cardboard-cutout.webp",
    width: 400,
    height: 576,
    aspect: 400 / 576,
    mouthCenter: [0.445, 0.358],
    eyeLineY: 0.31,
    eyeSpanX: 0.15,
    faceOverlayStyle: "subtle-mouth",
    propKind: "cable",
  },
  moonbell: {
    cutoutUrl: "/cast/moonbell/cardboard-cutout.webp",
    width: 476,
    height: 576,
    aspect: 476 / 576,
    mouthCenter: [0.5, 0.376],
    eyeLineY: 0.34,
    eyeSpanX: 0.195,
    faceOverlayStyle: "subtle-mouth",
    propKind: "mallet",
  },
  neon: {
    cutoutUrl: "/cast/neon/cardboard-cutout.webp",
    width: 356,
    height: 576,
    aspect: 356 / 576,
    mouthCenter: [0.495, 0.285],
    eyeLineY: 0.236,
    eyeSpanX: 0.222,
    faceOverlayStyle: "neon-rings",
    propKind: "cable",
  },
  ozzi: {
    cutoutUrl: "/cast/ozzi/cardboard-cutout.webp",
    width: 580,
    height: 576,
    aspect: 580 / 576,
    mouthCenter: [0.5, 0.435],
    eyeLineY: 0.345,
    eyeSpanX: 0.145,
    faceOverlayStyle: "ozzi-wave",
    propKind: "wave",
  },
  tabby: {
    cutoutUrl: "/cast/tabby/cardboard-cutout.webp",
    width: 308,
    height: 576,
    aspect: 308 / 576,
    mouthCenter: [0.508, 0.355],
    eyeLineY: 0.282,
    eyeSpanX: 0.205,
    faceOverlayStyle: "subtle-mouth",
    propKind: "mic",
  },
  tally: {
    cutoutUrl: "/cast/tally/cardboard-cutout.webp",
    width: 440,
    height: 576,
    aspect: 440 / 576,
    mouthCenter: [0.478, 0.445],
    eyeLineY: 0.362,
    eyeSpanX: 0.185,
    faceOverlayStyle: "beak",
    propKind: "clapper",
  },
  thrum: {
    cutoutUrl: "/cast/thrum/cardboard-cutout.webp",
    width: 436,
    height: 576,
    aspect: 436 / 576,
    mouthCenter: [0.492, 0.238],
    eyeLineY: 0.172,
    eyeSpanX: 0.115,
    faceOverlayStyle: "subtle-mouth",
    propKind: "cable",
  },
  tracker: {
    cutoutUrl: "/cast/tracker/cardboard-cutout.webp",
    width: 524,
    height: 576,
    aspect: 524 / 576,
    mouthCenter: [0.5, 0.228],
    eyeLineY: 0.158,
    eyeSpanX: 0.27,
    faceOverlayStyle: "tracker-vfd",
    propKind: "cable",
  },
  watt: {
    cutoutUrl: "/cast/watt/cardboard-cutout.webp",
    width: 380,
    height: 576,
    aspect: 380 / 576,
    mouthCenter: [0.338, 0.388],
    eyeLineY: 0.278,
    eyeSpanX: 0.195,
    faceOverlayStyle: "subtle-mouth",
    propKind: "cable",
  },
  zap: {
    cutoutUrl: "/cast/zap/cardboard-cutout.webp",
    width: 628,
    height: 576,
    aspect: 628 / 576,
    mouthCenter: [0.5, 0.198],
    eyeLineY: 0.175,
    eyeSpanX: 0.068,
    faceOverlayStyle: "subtle-mouth",
    propKind: "wand",
  },
  ...WAVE3_CAST_CUTOUT_SPECS,
};

export interface MaskLightPoint {
  readonly id: string;
  /** Normalized `[0..1, 0..1]` top-left-origin texture coordinates (`px = u * W`, `py = v * H`). */
  readonly uv: readonly [number, number];
  readonly colorHex: string;
  readonly radiusNorm: number;
  readonly trigger: "singing" | "beat" | "always-subtle";
}

export interface CastMaskPoints {
  /** Optional dark screen/bezel backdrop rect `[cx, cy, wNorm, hNorm]` masked behind live eyes/mouth. */
  readonly screenMaskRect?: readonly [number, number, number, number];
  readonly screenFillHex?: string;
  /** Normalized `[u, v]` sleeve/cuff masking pivots where articulated hands & props attach. */
  readonly leftCuffUv: readonly [number, number];
  readonly rightCuffUv: readonly [number, number];
  /** Diegetic electronic LEDs, tally lamps, rocker switches, and tube hotspots (`docs/world-bible.md`). */
  readonly lightPoints: readonly MaskLightPoint[];
}

export interface CardboardCelMeta {
  readonly cel: number;
  readonly airborne: boolean;
  readonly bottomY: number;
  readonly mouthCenter: readonly [number, number];
  readonly eyeLineY: number;
  readonly eyeSpanX: number;
  readonly svgUrl: string;
}

export interface CardboardSheetAtlasSpec {
  readonly atlasUrl: string;
  readonly metaUrl: string;
  readonly fps: number;
}

const CAST_MASK_POINTS: Record<string, Partial<CastMaskPoints>> = {
  chip: {
    leftCuffUv: [0.22, 0.56],
    rightCuffUv: [0.78, 0.56],
    lightPoints: [
      { id: "pcb-led-left", uv: [0.37, 0.21], colorHex: "#FF66C4", radiusNorm: 0.024, trigger: "beat" },
      { id: "pcb-led-mid", uv: [0.5, 0.17], colorHex: "#5CFF8A", radiusNorm: 0.028, trigger: "singing" },
      { id: "pcb-led-right", uv: [0.62, 0.21], colorHex: "#5CFF8A", radiusNorm: 0.024, trigger: "beat" },
    ],
  },
  neon: {
    screenMaskRect: [0.495, 0.242, 0.39, 0.118],
    screenFillHex: "#170E0E",
    leftCuffUv: [0.24, 0.56],
    rightCuffUv: [0.76, 0.56],
    lightPoints: [
      { id: "side-pilot-lamp", uv: [0.28, 0.25], colorHex: "#FF4FA3", radiusNorm: 0.028, trigger: "beat" },
    ],
  },
  clank: {
    screenMaskRect: [0.52, 0.185, 0.33, 0.108],
    screenFillHex: "#102019",
    leftCuffUv: [0.22, 0.58],
    rightCuffUv: [0.78, 0.58],
    lightPoints: [
      { id: "tower-hdd-led", uv: [0.58, 0.52], colorHex: "#FFB84D", radiusNorm: 0.024, trigger: "beat" },
    ],
  },
  watt: {
    leftCuffUv: [0.2, 0.62],
    rightCuffUv: [0.8, 0.62],
    lightPoints: [
      // Canon (`docs/world-bible.md`): "a red rocker switch that glows when he's happy"
      { id: "rocker-switch", uv: [0.5, 0.55], colorHex: "#FF3B30", radiusNorm: 0.045, trigger: "beat" },
    ],
  },
  tally: {
    leftCuffUv: [0.24, 0.58],
    rightCuffUv: [0.76, 0.58],
    lightPoints: [
      // Red broadcast camera tally lamp on crown
      { id: "tally-dome", uv: [0.48, 0.19], colorHex: "#FF2E3B", radiusNorm: 0.038, trigger: "beat" },
    ],
  },
  tracker: {
    leftCuffUv: [0.2, 0.58],
    rightCuffUv: [0.8, 0.58],
    lightPoints: [
      { id: "vcr-rec-led", uv: [0.72, 0.16], colorHex: "#FF3B30", radiusNorm: 0.024, trigger: "beat" },
    ],
  },
  zap: {
    screenMaskRect: [0.5, 0.185, 0.17, 0.068],
    screenFillHex: "#0C2214",
    leftCuffUv: [0.22, 0.6],
    rightCuffUv: [0.78, 0.6],
    lightPoints: [
      { id: "ir-emitter", uv: [0.5, 0.11], colorHex: "#FF4560", radiusNorm: 0.028, trigger: "beat" },
      { id: "lcd-backlight", uv: [0.5, 0.185], colorHex: "#5CFF8A", radiusNorm: 0.038, trigger: "singing" },
    ],
  },
  hertz: {
    screenMaskRect: [0.445, 0.33, 0.33, 0.145],
    screenFillHex: "#102422",
    leftCuffUv: [0.2, 0.6],
    rightCuffUv: [0.8, 0.6],
    lightPoints: [
      { id: "crt-phosphor", uv: [0.445, 0.33], colorHex: "#62F7E8", radiusNorm: 0.055, trigger: "beat" },
    ],
  },
  cue: {
    leftCuffUv: [0.24, 0.56],
    rightCuffUv: [0.76, 0.56],
    lightPoints: [
      { id: "chest-script-crt", uv: [0.54, 0.43], colorHex: "#5CFF8A", radiusNorm: 0.055, trigger: "beat" },
    ],
  },
  tabby: {
    screenMaskRect: [0.515, 0.268, 0.37, 0.09],
    screenFillHex: "#13191C",
    leftCuffUv: [0.24, 0.62],
    rightCuffUv: [0.76, 0.62],
    lightPoints: [
      { id: "ear-antenna-tip", uv: [0.78, 0.11], colorHex: "#5CF2E6", radiusNorm: 0.022, trigger: "beat" },
    ],
  },
  ...WAVE3_CAST_MASK_POINTS,
};

export const CARDBOARD_SHEET_ATLAS_SPECS: Record<string, CardboardSheetAtlasSpec> = {
  chip: {
    atlasUrl: "/cast/chip/cardboard-acting-4x2.webp",
    metaUrl: "/cast/chip/cardboard-acting-4x2.json",
    fps: 12,
  },
};

export function getCastMaskPoints(castId: string): CastMaskPoints {
  const ov = CAST_MASK_POINTS[castId.toLowerCase()] ?? CAST_MASK_POINTS[canonicalCastId(castId)];
  return {
    ...(ov?.screenMaskRect ? { screenMaskRect: ov.screenMaskRect } : {}),
    ...(ov?.screenFillHex ? { screenFillHex: ov.screenFillHex } : {}),
    leftCuffUv: ov?.leftCuffUv ?? [0.24, 0.58],
    rightCuffUv: ov?.rightCuffUv ?? [0.76, 0.58],
    lightPoints: ov?.lightPoints ?? [],
  };
}

export function getCardboardSheetAtlasSpec(castId: string): CardboardSheetAtlasSpec | undefined {
  return CARDBOARD_SHEET_ATLAS_SPECS[canonicalCastId(castId)];
}

export function getCastCutoutSpec(castId: string): CastCutoutSpec | undefined {
  return CAST_CUTOUT_SPECS[castId.toLowerCase()] ?? CAST_CUTOUT_SPECS[canonicalCastId(castId)];
}

export interface CastRigContract {
  readonly rigJsonUrl?: string;
  readonly armsBaked: boolean;
  readonly duHeight?: number;
  readonly heroFrontUrl?: string;
  readonly tCardFrontUrl?: string;
  readonly tCardProfileUrl?: string;
  readonly tCardBackUrl?: string;
  readonly glowMaskUrl?: string;
  readonly zeroHalo: boolean;
  readonly tCardCrossed: boolean;
  readonly stepLength: number;
  readonly legLength: number;
  readonly stringlessGuitarUrl?: string;
}

export const CAST_RIG_CONTRACTS: Record<string, CastRigContract> = {
  fuzz: {
    rigJsonUrl: "/cast/fuzz/rig.json",
    armsBaked: false,
    duHeight: 94,
    heroFrontUrl: "/cast/fuzz/layers/hero_front.png",
    tCardFrontUrl: "/cast/fuzz/layers/tcard_front.png",
    tCardProfileUrl: "/cast/fuzz/layers/tcard_profile.png",
    tCardBackUrl: "/cast/fuzz/layers/tcard_back.png",
    glowMaskUrl: "/cast/fuzz/layers/glow_mask.png",
    zeroHalo: true,
    tCardCrossed: true,
    stepLength: 0.58,
    legLength: 0.36,
    stringlessGuitarUrl: "/cast/fuzz/layers/guitar_stringless.png",
  },
  tally: {
    rigJsonUrl: "/cast/tally/rig.json",
    armsBaked: false,
    duHeight: 112,
    heroFrontUrl: "/cast/tally/layers/tcard_front.png",
    tCardFrontUrl: "/cast/tally/layers/tcard_front.png",
    tCardProfileUrl: "/cast/tally/layers/tcard_profile.png",
    tCardBackUrl: "/cast/tally/layers/tcard_back.png",
    glowMaskUrl: "/cast/tally/layers/glow_mask.png",
    zeroHalo: true,
    tCardCrossed: true,
    stepLength: 0.62,
    legLength: 0.4,
  },
  tabby: {
    rigJsonUrl: "/cast/tabby/rig.json",
    armsBaked: true,
    duHeight: 100,
    heroFrontUrl: "/cast/tabby/layers/hero_front_2k.png",
    tCardFrontUrl: "/cast/tabby/layers/hero_front_2k.png",
    tCardBackUrl: "/cast/tabby/layers/hero_back_2k.png",
    glowMaskUrl: "/cast/tabby/layers/glow_mask_2k.png",
    zeroHalo: true,
    tCardCrossed: false,
    stepLength: 0.56,
    legLength: 0.35,
  },
};

export function getCastRigContract(castId: string): CastRigContract {
  const canon = canonicalCastId(castId);
  return (
    CAST_RIG_CONTRACTS[canon] ?? {
      armsBaked: true,
      zeroHalo: false,
      tCardCrossed: true,
      stepLength: 0.58,
      legLength: 0.36,
    }
  );
}

// ---------------------------------------------------------------------------
// Handcrafted RGBA Instrument Cutouts (`public/cast/instruments/manifest.json`)
// Strictly separated by D-46 world bucket (`studio404` vs `farm`).
// ---------------------------------------------------------------------------

export type InstrumentBucket = "studio404" | "farm";
export type InstrumentPlayStyle =
  | "guitar"
  | "bass"
  | "keys"
  | "drums"
  | "mic"
  | "fiddle"
  | "sticks"
  | "handbell";

export interface InstrumentMountSpec {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly offsetZ: number;
  readonly heightScale: number;
  readonly tiltRad: number;
  /** Normalized `[0..1, 0..1]` left-hand grip/fret/key target on the instrument cutout. */
  readonly handLeftUv: readonly [number, number];
  /** Normalized `[0..1, 0..1]` right-hand strum/pick/bow/stick target on the instrument cutout. */
  readonly handRightUv: readonly [number, number];
}

export interface InstrumentCutoutSpec {
  readonly id: string;
  readonly bucket: InstrumentBucket;
  readonly file: string;
  readonly aspect: number;
  readonly characters: readonly string[];
  readonly playStyle: InstrumentPlayStyle;
  readonly mount: InstrumentMountSpec;
  /** Enable 2-bone IK arm overlay only for modular/armless torso cutouts (default false for painted full-body sprites). */
  readonly showIkArmOverlay?: boolean;
}

export const INSTRUMENT_CUTOUT_SPECS: readonly InstrumentCutoutSpec[] = [
  // Studio 404 Bucket (D-46 General Band ONLY)
  {
    id: "s404-overdrive-guitar",
    bucket: "studio404",
    file: "/cast/instruments/s404-overdrive-guitar.webp",
    aspect: 235 / 512,
    characters: ["fuzz"],
    playStyle: "guitar",
    mount: { offsetX: 0.04, offsetY: 0.22, offsetZ: 0.044, heightScale: 0.58, tiltRad: 0.58, handLeftUv: [0.46, 0.22], handRightUv: [0.54, 0.68] },
  },
  {
    id: "s404-upright-synth-bass",
    bucket: "studio404",
    file: "/cast/instruments/s404-upright-synth-bass.webp",
    aspect: 187 / 512,
    characters: ["gruff"],
    playStyle: "bass",
    mount: { offsetX: 0.28, offsetY: 0.0, offsetZ: 0.044, heightScale: 0.90, tiltRad: -0.06, handLeftUv: [0.58, 0.26], handRightUv: [0.42, 0.48] },
  },
  {
    id: "s404-retro-polysynth-keys",
    bucket: "studio404",
    file: "/cast/instruments/s404-retro-polysynth-keys.webp",
    aspect: 512 / 365,
    characters: ["clacker"],
    playStyle: "keys",
    mount: { offsetX: 0.0, offsetY: 0.0, offsetZ: 0.055, heightScale: 0.56, tiltRad: 0.0, handLeftUv: [0.34, 0.42], handRightUv: [0.68, 0.42] },
  },
  {
    id: "s404-drum-kit-sticks",
    bucket: "studio404",
    file: "/cast/instruments/s404-drum-kit-sticks.webp",
    aspect: 512 / 478,
    characters: ["click"],
    playStyle: "drums",
    mount: { offsetX: 0.0, offsetY: 0.0, offsetZ: 0.052, heightScale: 0.62, tiltRad: 0.0, handLeftUv: [0.36, 0.36], handRightUv: [0.62, 0.30] },
  },
  {
    id: "s404-vintage-mic-stand",
    bucket: "studio404",
    file: "/cast/instruments/s404-vintage-mic-stand.webp",
    aspect: 128 / 512,
    characters: ["tabby", "neon", "leadsinger"],
    playStyle: "mic",
    mount: { offsetX: 0.22, offsetY: 0.0, offsetZ: 0.048, heightScale: 0.84, tiltRad: -0.05, handLeftUv: [0.30, 0.62], handRightUv: [0.54, 0.42] },
  },
  // Old MacDonald Farm Bucket (D-46 Children ONLY)
  {
    id: "farm-acoustic-guitar",
    bucket: "farm",
    file: "/cast/instruments/farm-acoustic-guitar.webp",
    aspect: 277 / 512,
    characters: ["old-macdonald"],
    playStyle: "guitar",
    mount: { offsetX: 0.03, offsetY: 0.23, offsetZ: 0.044, heightScale: 0.58, tiltRad: 0.62, handLeftUv: [0.48, 0.24], handRightUv: [0.52, 0.66] },
  },
  {
    id: "farm-dulcimer-fiddle",
    bucket: "farm",
    file: "/cast/instruments/farm-dulcimer-fiddle.webp",
    aspect: 300 / 512,
    characters: ["miss-hayley", "rusty", "mr-rusty"],
    playStyle: "fiddle",
    mount: { offsetX: 0.14, offsetY: 0.36, offsetZ: 0.044, heightScale: 0.46, tiltRad: 0.32, handLeftUv: [0.32, 0.22], handRightUv: [0.68, 0.58] },
  },
  {
    id: "farm-rhythm-sticks",
    bucket: "farm",
    file: "/cast/instruments/farm-rhythm-sticks.webp",
    aspect: 512 / 434,
    characters: ["sam", "sam-pig"],
    playStyle: "sticks",
    mount: { offsetX: 0.16, offsetY: 0.34, offsetZ: 0.044, heightScale: 0.34, tiltRad: 0.08, handLeftUv: [0.28, 0.72], handRightUv: [0.72, 0.72] },
  },
  {
    id: "farm-brass-handbell",
    bucket: "farm",
    file: "/cast/instruments/farm-brass-handbell.webp",
    aspect: 438 / 512,
    characters: ["woolly", "woolly-sheep"],
    playStyle: "handbell",
    mount: { offsetX: 0.24, offsetY: 0.38, offsetZ: 0.044, heightScale: 0.28, tiltRad: 0.12, handLeftUv: [0.5, 0.16], handRightUv: [0.5, 0.16] },
  },
];

/**
 * Resolve the canonical RGBA instrument cutout for `castId` within `worldId`.
 * Strictly enforces D-46 bucket separation (`macdonald-farm` vs `studio404`).
 */
export function getInstrumentSpecForCast(
  castId: string,
  worldId?: string,
): InstrumentCutoutSpec | undefined {
  const canon = canonicalCastId(castId);
  const bucket: InstrumentBucket = worldId === "macdonald-farm" ? "farm" : "studio404";
  const spec = INSTRUMENT_CUTOUT_SPECS.find(
    (entry) => entry.bucket === bucket && entry.characters.includes(canon),
  );
  if (!spec) return undefined;
  if (spec.id === "s404-overdrive-guitar" || spec.id === "s404-upright-synth-bass") {
    const slotId = `instrument:${spec.id}` as const;
    return {
      ...spec,
      file: getSlotActiveUrl(slotId),
      aspect: getSlotActiveAspect(slotId, spec.aspect),
    };
  }
  return spec;
}
