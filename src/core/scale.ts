/**
 * Canonical Studio 404 scale constants (`1 DU = 2.54 mm`) and deterministic PRNG.
 * Supports dual scale: `1x` (`100 DU = 0.254 m`) and `2.5x` (`100 DU = 0.635 m`).
 */
export type CastScaleMode = "2.5x" | "1x";

export const DU_TO_METERS = 0.00254 as const;
export const STAGE_WORLD_VISUAL_SCALE_MULTIPLIER = 1.65 / (100 * DU_TO_METERS);
export const CARETAKER_HEIGHT_METERS = 1.7526 as const;

export function duToMeters(du: number): number {
  return du * DU_TO_METERS;
}

export function duToStageWorldMeters(du: number, multiplier = STAGE_WORLD_VISUAL_SCALE_MULTIPLIER): number {
  return du * DU_TO_METERS * multiplier;
}

/** Canonical Studio 404 v8-rooms character height (`100 DU = 0.635 m @ 2.5x` or `0.254 m @ 1x`). */
export function duToCanonMeters(du: number, scaleMode: CastScaleMode = "2.5x"): number {
  const mult = scaleMode === "1x" ? 1.0 : 2.5;
  return du * DU_TO_METERS * mult;
}

/** Uniform Caretaker-to-Moppet prop scale (`0.3623 @ 2.5x`, `0.1449 @ 1x`). */
export function caretakerToMoppetPropScale(scaleMode: CastScaleMode = "2.5x"): number {
  return duToCanonMeters(100, scaleMode) / CARETAKER_HEIGHT_METERS;
}

export interface Studio404CastScaleAnchor {
  readonly du: number;
  readonly mm: number;
  readonly m: number;
  readonly crouchDU?: number;
  readonly canonNote?: string;
}

export const STUDIO_404_CAST_SCALE_ANCHORS_DU: Readonly<Record<string, Studio404CastScaleAnchor>> = {
  moonbell: { du: 70, mm: 178, m: 0.178 },
  tracker: { du: 75, mm: 191, m: 0.191 },
  click: { du: 82, mm: 208, m: 0.208 },
  chip: { du: 84, mm: 213, m: 0.213 },
  latch: { du: 84, mm: 213, m: 0.213 },
  splice: { du: 88, mm: 224, m: 0.224 },
  zap: { du: 92, mm: 234, m: 0.234 },
  margin: { du: 92, mm: 234, m: 0.234 },
  fuzz: { du: 94, mm: 239, m: 0.239, canonNote: "LCD screen mounted at BOTTOM of amp head" },
  watt: { du: 95, mm: 241, m: 0.241 },
  cue: { du: 96, mm: 244, m: 0.244 },
  duplex: { du: 96, mm: 244, m: 0.244 },
  folio: { du: 96, mm: 244, m: 0.244 },
  kerning: { du: 96, mm: 244, m: 0.244 },
  clacker: { du: 98, mm: 249, m: 0.249 },
  deck: { du: 98, mm: 249, m: 0.249 },
  tabby: { du: 100, mm: 254, m: 0.254, crouchDU: 76 },
  leadsinger: { du: 102, mm: 259, m: 0.259 },
  thrum: { du: 106, mm: 269, m: 0.269 },
  clank: { du: 108, mm: 274, m: 0.274 },
  ozzi: { du: 108, mm: 274, m: 0.274 },
  neon: { du: 112, mm: 284, m: 0.284 },
  tally: { du: 112, mm: 284, m: 0.284 },
  carbon: { du: 124, mm: 315, m: 0.315 },
  hertz: { du: 150, mm: 381, m: 0.381 },
  gruff: { du: 200, mm: 508, m: 0.508 },
  caretaker: { du: 220, mm: 558.8, m: 0.5588 },
  caretakerDoorway: { du: 1200, mm: 3048, m: 3.048 },
};

/** Deterministic mulberry32 PRNG for procedural textures and placement. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
