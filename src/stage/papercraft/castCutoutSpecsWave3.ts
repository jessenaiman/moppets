/**
 * Wave 3A VectorCraft cardstock cutout specs for `leadsinger`, `carbon`, `splice`, and `latch` (`<120 LOC`).
 * Merged into `castCutoutSpecs.ts` (`CAST_CUTOUT_SPECS`, `CAST_LANDMARK_OVERRIDES`, `CAST_MASK_POINTS`).
 */
import type { CastCutoutSpec, CastLandmarkRig, CastMaskPoints } from "./castCutoutSpecs.ts";

export const WAVE3_CAST_LANDMARK_OVERRIDES: Record<string, Partial<CastLandmarkRig>> = {
  leadsinger: {
    shoulderY: 0.29,
    shoulderSpanX: 0.34,
    hipY: 0.54,
    hipSpanX: 0.24,
    leftLegKind: "boot",
    rightLegKind: "boot",
    secondaryKind: "cable",
  },
  carbon: {
    shoulderY: 0.4,
    shoulderSpanX: 0.5,
    hipY: 0.72,
    hipSpanX: 0.24,
    leftLegKind: "boot",
    rightLegKind: "boot",
    secondaryKind: "none",
  },
  splice: {
    shoulderY: 0.38,
    shoulderSpanX: 0.58,
    hipY: 0.74,
    hipSpanX: 0.34,
    leftLegKind: "boot",
    rightLegKind: "boot",
    secondaryKind: "cable",
  },
  latch: {
    shoulderY: 0.49,
    shoulderSpanX: 0.54,
    hipY: 0.76,
    hipSpanX: 0.28,
    leftLegKind: "boot",
    rightLegKind: "boot",
    secondaryKind: "cable",
  },
};

export const WAVE3_CAST_CUTOUT_SPECS: Record<string, CastCutoutSpec> = {
  leadsinger: {
    cutoutUrl: "/cast/leadsinger/cardboard-cutout.webp",
    width: 563,
    height: 745,
    aspect: 563 / 745,
    mouthCenter: [0.47, 0.195],
    eyeLineY: 0.142,
    eyeSpanX: 0.14,
    faceOverlayStyle: "subtle-mouth",
    propKind: "mic",
  },
  carbon: {
    cutoutUrl: "/cast/carbon/cardboard-cutout.webp",
    width: 870,
    height: 864,
    aspect: 870 / 864,
    mouthCenter: [0.47, 0.37],
    eyeLineY: 0.23,
    eyeSpanX: 0.22,
    faceOverlayStyle: "subtle-mouth",
    propKind: "stick",
  },
  splice: {
    cutoutUrl: "/cast/splice/cardboard-cutout.webp",
    width: 736,
    height: 960,
    aspect: 736 / 960,
    mouthCenter: [0.5, 0.48],
    eyeLineY: 0.36,
    eyeSpanX: 0.24,
    faceOverlayStyle: "subtle-mouth",
    propKind: "clapper",
  },
  latch: {
    cutoutUrl: "/cast/latch/cardboard-cutout.webp",
    width: 499,
    height: 874,
    aspect: 499 / 874,
    mouthCenter: [0.45, 0.365],
    eyeLineY: 0.195,
    eyeSpanX: 0.3,
    faceOverlayStyle: "subtle-mouth",
    propKind: "cable",
  },
};

export const WAVE3_CAST_MASK_POINTS: Record<string, Partial<CastMaskPoints>> = {
  leadsinger: {
    leftCuffUv: [0.22, 0.36],
    rightCuffUv: [0.76, 0.44],
    lightPoints: [
      { id: "eq-visor", uv: [0.47, 0.142], colorHex: "#FFB84D", radiusNorm: 0.045, trigger: "singing" },
      { id: "cassette-window", uv: [0.46, 0.39], colorHex: "#FF4560", radiusNorm: 0.024, trigger: "beat" },
    ],
  },
  carbon: {
    leftCuffUv: [0.14, 0.48],
    rightCuffUv: [0.82, 0.48],
    lightPoints: [
      { id: "amber-eye-l", uv: [0.36, 0.23], colorHex: "#FFB84D", radiusNorm: 0.03, trigger: "always-subtle" },
      { id: "amber-eye-r", uv: [0.58, 0.23], colorHex: "#FFB84D", radiusNorm: 0.03, trigger: "always-subtle" },
      { id: "amber-mouth", uv: [0.47, 0.37], colorHex: "#FFB84D", radiusNorm: 0.032, trigger: "singing" },
    ],
  },
  splice: {
    leftCuffUv: [0.16, 0.54],
    rightCuffUv: [0.84, 0.54],
    lightPoints: [
      { id: "counter-404", uv: [0.5, 0.29], colorHex: "#E5E7EB", radiusNorm: 0.024, trigger: "beat" },
    ],
  },
  latch: {
    leftCuffUv: [0.14, 0.53],
    rightCuffUv: [0.76, 0.53],
    lightPoints: [
      { id: "talkback-led-l", uv: [0.3, 0.195], colorHex: "#FFB84D", radiusNorm: 0.026, trigger: "singing" },
      { id: "talkback-led-r", uv: [0.6, 0.195], colorHex: "#FFB84D", radiusNorm: 0.026, trigger: "singing" },
    ],
  },
};
