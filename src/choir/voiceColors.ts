/**
 * Single source of truth for per-singer visual identity colors across the entire app:
 *  - 3D stage floor spotlight rings & 3D-anchored rising musical notes
 *  - Connected 3D speech bubbles, curved singer stems & rainbow group borders
 *  - Sheet Music (`ChoirScore`), Scrolling MIDI Navigator & Cast Selector pills
 *
 * Every Studio 404 character gets a distinct, high-contrast vivid `stageColor` (for dark stages,
 * bubbles, MIDI bars, and dark score mode) plus an ink-safe `paperColor` (for ivory sheet music).
 * Pure & engine-free.
 */
const CAST_ID_ALIASES: Readonly<Record<string, string>> = {
  cass: "leadsinger",
  casanova: "leadsinger",
  lead: "leadsinger",
  leadsinger: "leadsinger",
  "lead-singer": "leadsinger",
};

export function canonicalCastId(id: string): string {
  const key = id.trim().toLowerCase();
  return CAST_ID_ALIASES[key] ?? key;
}

export interface VoiceColorPair {
  /** Vivid, luminous color for dark 3D stage, bubbles, stems, floor rings, MIDI bars & dark sheet music. */
  readonly stage: string;
  /** High-contrast darker ink variant for warm ivory paper sheet music (`#FAF5E8`). */
  readonly paper: string;
}

/**
 * Distinct signature colors for all 23 Studio 404 cast members — tuned so no two onstage cast
 * members collapse to muddy grey/beige or duplicate identical hexes.
 */
export const STUDIO_404_VOICE_COLORS: Record<string, VoiceColorPair> = {
  midge:      { stage: "#71E5D0", paper: "#146F6B" },
  leadsinger: { stage: "#EC4899", paper: "#9D174D" }, // Frontman Magenta (Cass)
  carbon:     { stage: "#E59A28", paper: "#8A5608" }, // Audit Amber
  splice:     { stage: "#E6CA32", paper: "#7D6B0B" }, // Gaffer Gold
  tabby:      { stage: "#2EE6B8", paper: "#0B7A5E" }, // Mint Cyan
  neon:       { stage: "#38CFFF", paper: "#0B6E99" }, // Electric Sky
  ozzi:       { stage: "#A77BFF", paper: "#5E39B3" }, // Violet Phosphor
  gruff:      { stage: "#FF9F43", paper: "#A8560F" }, // Warm Tangerine
  watt:       { stage: "#FF4D8D", paper: "#AD1D54" }, // Hot Magenta
  chip:       { stage: "#FFD43B", paper: "#8F6A00" }, // Bright Gold
  hertz:      { stage: "#6BF05A", paper: "#287A1E" }, // Phosphor Lime
  tally:      { stage: "#FF5E3A", paper: "#B23216" }, // On-Air Vermilion
  clank:      { stage: "#78B8FF", paper: "#255C99" }, // Steel Cobalt
  deck:       { stage: "#F472B6", paper: "#A12D6B" }, // Cassette Rose
  cue:        { stage: "#E8C547", paper: "#82680B" }, // Cue Brass
  folio:      { stage: "#F59E0B", paper: "#9A5B04" }, // Amber Ochre
  fuzz:       { stage: "#FB7185", paper: "#A82B41" }, // Tube Crimson
  moonbell:   { stage: "#67E8F9", paper: "#0E7490" }, // Moonlit Aqua
  tracker:    { stage: "#C084FC", paper: "#7337AD" }, // Tracking Orchid
  thrum:      { stage: "#2DD4BF", paper: "#0F766E" }, // Resonant Teal
  zap:        { stage: "#A3E635", paper: "#4D7C0F" }, // Volt Chartreuse
  click:      { stage: "#FBBF24", paper: "#925D07" }, // Click Marigold
  clacker:    { stage: "#4ADE80", paper: "#15803D" }, // Clapper Emerald
};

const FALLBACK_PAIRS: readonly VoiceColorPair[] = [
  { stage: "#2EE6B8", paper: "#0B7A5E" },
  { stage: "#FF6B5B", paper: "#B83728" },
  { stage: "#A77BFF", paper: "#5E39B3" },
  { stage: "#38CFFF", paper: "#0B6E99" },
  { stage: "#FFD43B", paper: "#8F6A00" },
  { stage: "#FF4D8D", paper: "#AD1D54" },
  { stage: "#6BF05A", paper: "#287A1E" },
  { stage: "#FF9F43", paper: "#A8560F" },
  { stage: "#F472B6", paper: "#A12D6B" },
  { stage: "#67E8F9", paper: "#0E7490" },
  { stage: "#A3E635", paper: "#4D7C0F" },
  { stage: "#C084FC", paper: "#7337AD" },
];

/** Canonical Studio 404 rainbow stops for group/chorus borders and multi-voice badges. */
export const RAINBOW_SPECTRUM: readonly string[] = [
  "#FF5B77",
  "#FF9F43",
  "#FFD43B",
  "#4ADE80",
  "#38CFFF",
  "#A77BFF",
  "#FF5B77",
];

/**
 * Resolve the unified `{ stage, paper }` color pair for a singer by cast/voice ID.
 * Falls back cleanly to a deterministic vivid palette entry if an unknown voice ID appears.
 */
export function resolveVoiceColorPair(
  id: string,
  fallbackIndex = 0,
  explicitFallback?: string,
): VoiceColorPair {
  const canon = canonicalCastId(id);
  const direct = STUDIO_404_VOICE_COLORS[canon] ?? STUDIO_404_VOICE_COLORS[id.toLowerCase()];
  if (direct) return direct;
  const pair = FALLBACK_PAIRS[Math.abs(fallbackIndex) % FALLBACK_PAIRS.length]!;
  if (explicitFallback && /^#[0-9a-f]{6}$/i.test(explicitFallback)) {
    return { stage: explicitFallback, paper: pair.paper };
  }
  return pair;
}

/** Convenience accessor for stage / bubble / dark-UI singer accent color. */
export function resolveStageVoiceColor(
  id: string,
  fallbackIndex = 0,
  explicitFallback?: string,
): string {
  return resolveVoiceColorPair(id, fallbackIndex, explicitFallback).stage;
}

/** Convenience accessor for ivory paper sheet-music ink color. */
export function resolvePaperVoiceColor(id: string, fallbackIndex = 0): string {
  return resolveVoiceColorPair(id, fallbackIndex).paper;
}
