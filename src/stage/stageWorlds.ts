/**
 * Live 3D Stage Worlds for Studio 404 (`S-54` / `S-61`):
 *  - `theater`: Studio 404 Broadcast Soundstage (bare concrete/hardwood, oak riser, CRT racks, 3D Fresnel shafts)
 *  - `caravan`: Meadow Caravan 3D (corrugated kraft wagon, rocking cardstock horse, sunset dome, scrolling hills)
 *  - `storybook`: Pop-Up Storybook 3D (curved open hardcover, vertex-curled page turns, folded cardstock gatehouse)
 *  - `cosmic`: Cosmic Observatory / Starlight Drift (spherical nebula dome, stepped obsidian terrace, astrolabe)
 *  - `playroom`: Toybox Soundstage / Kinetic Arcade (3D corner pegboard room, sunlit window beams, birch riser)
 *
 * Pure and engine-free so UI, Three.js stage, and Web Audio acoustics share one source of truth.
 */

export type StageWorldId =
  | "theater"
  | "caravan"
  | "storybook"
  | "cosmic"
  | "playroom"
  | "canopy"
  | "makers-bridge"
  | "winter-farm"
  | "farm-world-map"
  | "s404-habitat-map"
  | "farmhouse-porch"
  | "frosty-fields"
  | "oak-cow-pasture"
  | "hilltop-bell-pavilion"
  | "baking-cottage"
  | "school-playground"
  | "duck-pond-bridge"
  | "pig-pen-yard"
  | "horse-stable-corral"
  | "s404-control-booth"
  | "s404-crt-riser"
  | "s404-workbench"
  | "s404-auditorium"
  | "s404-club"
  | "s404-spark-pit"
  | "s404-quiet-box"
  | "s404-deep-stacks";

export interface StageLightingProfile {
  readonly keyColor: readonly [number, number, number];
  readonly keyStrength: number;
  readonly shadowTint: readonly [number, number, number];
  readonly shadowStrength: number;
  readonly rimLeftColor: readonly [number, number, number];
  readonly rimRightColor: readonly [number, number, number];
  readonly rimStrength: number;
  readonly ambientBounce: readonly [number, number, number];
  readonly crtGlowBoost: number;
  readonly spotColorHex: string;
  readonly accentColorHex: string;
  readonly backgroundHex: string;
}

export interface StagePhysicsProfile {
  /** World gravity (stage world units/sec^2; negative = down). */
  readonly gravity: number;
  /** Default jump launch impulse (units/sec). */
  readonly jumpVelocity: number;
  /** Prop bounce restitution (0..1). */
  readonly bounceRestitution: number;
  /** Horizontal prop damping per second. */
  readonly propDrag: number;
  /** Prop ambient float lift (cosmic zero-G drift). */
  readonly propFloatStrength: number;
}

export interface StageAcousticProfile {
  readonly label: string;
  readonly rt60Sec: number;
  readonly wetMix: number;
  readonly preDelayMs: number;
  readonly dampHz: number;
  readonly warmthDb: number;
  readonly airDb: number;
  readonly slapbackMs: number;
  readonly slapbackGain: number;
  readonly stereoSpread: number;
}

export interface StageWorldSpec {
  readonly id: StageWorldId;
  readonly label: string;
  readonly shortLabel: string;
  readonly tagline: string;
  readonly acousticBadge: string;
  readonly lighting: StageLightingProfile;
  readonly physics: StagePhysicsProfile;
  readonly acoustics: StageAcousticProfile;
}

export const STAGE_WORLDS: Readonly<Record<StageWorldId, StageWorldSpec>> = {
  "makers-bridge": {
    id: "makers-bridge", label: "The Makers’ Bridge · LOC-10", shortLabel: "Makers’ Bridge",
    tagline: "Cue’s zine press on a cable-spool table in the Studio 404 catwalk loft.",
    acousticBadge: "Catwalk Loft · 0.72s",
    lighting: {
      keyColor: [1.07,0.95,0.80], keyStrength: 0.72, shadowTint: [0.24,0.23,0.25], shadowStrength: 0.32,
      rimLeftColor: [1,0.78,0.45], rimRightColor: [0.75,0.86,1], rimStrength: 0.78,
      ambientBounce: [0.22,0.16,0.13], crtGlowBoost: 1, spotColorHex: "#ffce87", accentColorHex: "#d8ac6c", backgroundHex: "#242827",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.68, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Studio catwalk loft", rt60Sec: 0.72, wetMix: 0.14, preDelayMs: 15, dampHz: 4200,
      warmthDb: 1, airDb: 0.4, slapbackMs: 29, slapbackGain: 0.08, stereoSpread: 0.72 },
  },
  canopy: {
    id: "canopy", label: "Moonlit Canopy", shortLabel: "Canopy",
    tagline: "A timber lookout above the pines, with twin songbird perches and fireflies.",
    acousticBadge: "Open Forest · 0.42s",
    lighting: {
      keyColor: [0.80, 0.89, 1], keyStrength: 0.78, shadowTint: [0.08, 0.18, 0.25],
      shadowStrength: 0.30, rimLeftColor: [0.62, 0.83, 1], rimRightColor: [1, 0.72, 0.39],
      rimStrength: 0.78, ambientBounce: [0.12, 0.22, 0.20], crtGlowBoost: 0,
      spotColorHex: "#ffce83", accentColorHex: "#9ccfd1", backgroundHex: "#182c43",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.65, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Open Forest", rt60Sec: 0.42, wetMix: 0.12, preDelayMs: 22, dampHz: 3500,
      warmthDb: 0.4, airDb: 0.8, slapbackMs: 68, slapbackGain: 0.05, stereoSpread: 0.8 },
  },
  theater: {
    id: "theater",
    label: "Studio 404 Theater",
    shortLabel: "Theater",
    tagline: "Warm tungsten fresnels, velvet drapes, glowing floor beat pads & timber hall acoustics.",
    acousticBadge: "Hall Reverb · 1.15s",
    lighting: {
      keyColor: [1.08, 0.95, 0.80],
      keyStrength: 0.72,
      shadowTint: [0.36, 0.19, 0.24],
      shadowStrength: 0.34,
      rimLeftColor: [1.0, 0.78, 0.44],
      rimRightColor: [1.0, 0.73, 0.38],
      rimStrength: 0.82,
      ambientBounce: [0.22, 0.13, 0.10],
      crtGlowBoost: 1.0,
      spotColorHex: "#ffcf86",
      accentColorHex: "#e3bd7f",
      backgroundHex: "#140a0e",
    },
    physics: {
      gravity: -16.5,
      jumpVelocity: 5.6,
      bounceRestitution: 0.68,
      propDrag: 0.92,
      propFloatStrength: 0.0,
    },
    acoustics: {
      label: "Warm Velvet Theater Hall",
      rt60Sec: 1.15,
      wetMix: 0.24,
      preDelayMs: 18,
      dampHz: 4600,
      warmthDb: 1.4,
      airDb: 0.5,
      slapbackMs: 34,
      slapbackGain: 0.12,
      stereoSpread: 0.78,
    },
  },
  caravan: {
    id: "caravan",
    label: "Meadow Caravan 3D",
    shortLabel: "Caravan",
    tagline: "Corrugated kraft parade wagon, rocking cardstock horse, sunset dome & scrolling hills.",
    acousticBadge: "Open Meadow · 0.65s",
    lighting: {
      keyColor: [1.14, 0.96, 0.72],
      keyStrength: 0.76,
      shadowTint: [0.38, 0.22, 0.28],
      shadowStrength: 0.28,
      rimLeftColor: [1.0, 0.80, 0.42],
      rimRightColor: [0.98, 0.56, 0.42],
      rimStrength: 0.85,
      ambientBounce: [0.24, 0.16, 0.10],
      crtGlowBoost: 0.92,
      spotColorHex: "#ffd98a",
      accentColorHex: "#f4b95a",
      backgroundHex: "#1e1218",
    },
    physics: {
      gravity: -17.2,
      jumpVelocity: 5.8,
      bounceRestitution: 0.72,
      propDrag: 0.93,
      propFloatStrength: 0.0,
    },
    acoustics: {
      label: "Golden-Hour Open Meadow",
      rt60Sec: 0.65,
      wetMix: 0.18,
      preDelayMs: 12,
      dampHz: 5800,
      warmthDb: 1.0,
      airDb: 1.5,
      slapbackMs: 42,
      slapbackGain: 0.14,
      stereoSpread: 0.88,
    },
  },
  storybook: {
    id: "storybook",
    label: "Pop-Up Storybook 3D",
    shortLabel: "Storybook",
    tagline: "Open crimson hardcover, curved rag pages, vertex-curled page turns & folded cardstock gatehouse.",
    acousticBadge: "Study Table · 0.55s",
    lighting: {
      keyColor: [1.08, 1.00, 0.86],
      keyStrength: 0.74,
      shadowTint: [0.30, 0.26, 0.28],
      shadowStrength: 0.24,
      rimLeftColor: [0.96, 0.84, 0.54],
      rimRightColor: [0.44, 0.90, 0.94],
      rimStrength: 0.78,
      ambientBounce: [0.24, 0.20, 0.14],
      crtGlowBoost: 1.08,
      spotColorHex: "#ffe6a6",
      accentColorHex: "#5cebf7",
      backgroundHex: "#201712",
    },
    physics: {
      gravity: -16.8,
      jumpVelocity: 5.5,
      bounceRestitution: 0.65,
      propDrag: 0.94,
      propFloatStrength: 0.0,
    },
    acoustics: {
      label: "Warm Walnut Study Room",
      rt60Sec: 0.55,
      wetMix: 0.16,
      preDelayMs: 10,
      dampHz: 5400,
      warmthDb: 1.2,
      airDb: 1.0,
      slapbackMs: 28,
      slapbackGain: 0.12,
      stereoSpread: 0.72,
    },
  },
  cosmic: {
    id: "cosmic",
    label: "Cosmic Observatory",
    shortLabel: "Cosmic",
    tagline: "Starlight nebula dome, orbiting sound orbs, low-gravity leaps & wide space shimmer.",
    acousticBadge: "Space Reverb · 3.1s",
    lighting: {
      keyColor: [0.84, 0.96, 1.12],
      keyStrength: 0.68,
      shadowTint: [0.16, 0.14, 0.38],
      shadowStrength: 0.44,
      rimLeftColor: [0.38, 0.94, 1.0],
      rimRightColor: [0.84, 0.48, 1.0],
      rimStrength: 1.05,
      ambientBounce: [0.10, 0.18, 0.32],
      crtGlowBoost: 1.38,
      spotColorHex: "#7ee7ff",
      accentColorHex: "#9b7cff",
      backgroundHex: "#060816",
    },
    physics: {
      gravity: -8.6,
      jumpVelocity: 4.9,
      bounceRestitution: 0.88,
      propDrag: 0.985,
      propFloatStrength: 1.0,
    },
    acoustics: {
      label: "Deep Space Shimmer",
      rt60Sec: 3.1,
      wetMix: 0.36,
      preDelayMs: 36,
      dampHz: 7800,
      warmthDb: -0.6,
      airDb: 2.2,
      slapbackMs: 92,
      slapbackGain: 0.16,
      stereoSpread: 1.0,
    },
  },
  playroom: {
    id: "playroom",
    label: "Toybox Soundstage",
    shortLabel: "Playroom",
    tagline: "Sunlit birch workshop, springy xylophone tiles, bouncy felt ball & punchy close room.",
    acousticBadge: "Punchy Room · 0.45s",
    lighting: {
      keyColor: [1.05, 1.02, 0.94],
      keyStrength: 0.78,
      shadowTint: [0.32, 0.28, 0.34],
      shadowStrength: 0.22,
      rimLeftColor: [1.0, 0.86, 0.56],
      rimRightColor: [0.46, 0.92, 0.84],
      rimStrength: 0.68,
      ambientBounce: [0.24, 0.20, 0.15],
      crtGlowBoost: 0.86,
      spotColorHex: "#ffe6a8",
      accentColorHex: "#ff7e67",
      backgroundHex: "#241914",
    },
    physics: {
      gravity: -19.0,
      jumpVelocity: 6.3,
      bounceRestitution: 0.82,
      propDrag: 0.94,
      propFloatStrength: 0.0,
    },
    acoustics: {
      label: "Bright Playful Toybox Room",
      rt60Sec: 0.45,
      wetMix: 0.16,
      preDelayMs: 9,
      dampHz: 6400,
      warmthDb: 0.6,
      airDb: 1.4,
      slapbackMs: 26,
      slapbackGain: 0.18,
      stereoSpread: 0.62,
    },
  },
  "winter-farm": {
    id: "winter-farm",
    label: "Winter Farm School",
    shortLabel: "Winter Farm",
    tagline: "Needle-felted Christmas morning valley: Farm School barn, fenced skating pond, loop road & 3-layer snow.",
    acousticBadge: "Snowy Valley · 0.48s",
    lighting: {
      keyColor: [1.08, 0.99, 0.90],
      keyStrength: 0.80,
      shadowTint: [0.34, 0.46, 0.66],
      shadowStrength: 0.26,
      rimLeftColor: [1.0, 0.80, 0.46],
      rimRightColor: [0.76, 0.89, 1.0],
      rimStrength: 0.76,
      ambientBounce: [0.30, 0.34, 0.42],
      crtGlowBoost: 0.88,
      spotColorHex: "#ffe6b3",
      accentColorHex: "#d94e4e",
      backgroundHex: "#9bc1e4",
    },
    physics: {
      gravity: -16.8,
      jumpVelocity: 5.7,
      bounceRestitution: 0.58,
      propDrag: 0.91,
      propFloatStrength: 0.0,
    },
    acoustics: {
      label: "Crisp Snow-Muffled Valley",
      rt60Sec: 0.48,
      wetMix: 0.14,
      preDelayMs: 14,
      dampHz: 4800,
      warmthDb: 0.9,
      airDb: 1.2,
      slapbackMs: 46,
      slapbackGain: 0.08,
      stereoSpread: 0.84,
    },
  },
  "farm-world-map": {
    id: "farm-world-map",
    label: "Old MacDonald 3D Valley Map",
    shortLabel: "Farm Map",
    tagline: "Interactive 3D needle-felted valley relief map with 16 beat-pulsing zone beacons & cedar map apron.",
    acousticBadge: "Valley Atlas · 0.56s",
    lighting: {
      keyColor: [1.08, 1.0, 0.9], keyStrength: 0.82, shadowTint: [0.34, 0.44, 0.62], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.82, 0.5], rimRightColor: [0.74, 0.89, 1.0], rimStrength: 0.78,
      ambientBounce: [0.28, 0.31, 0.38], crtGlowBoost: 0.92, spotColorHex: "#ffe6b3", accentColorHex: "#e6a84c", backgroundHex: "#87b4dc",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.62, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Valley Map Table", rt60Sec: 0.56, wetMix: 0.16, preDelayMs: 14, dampHz: 5100, warmthDb: 1.0, airDb: 1.1, slapbackMs: 42, slapbackGain: 0.08, stereoSpread: 0.86 },
  },
  "s404-habitat-map": {
    id: "s404-habitat-map",
    label: "Studio 404 Diorama Map",
    shortLabel: "404 Map",
    tagline: "Subterranean roofless Studio 404 habitat diorama with 10 glowing LOC beacons & bare gaffer-taped apron.",
    acousticBadge: "Habitat Vault · 0.78s",
    lighting: {
      keyColor: [1.06, 0.95, 0.82], keyStrength: 0.74, shadowTint: [0.26, 0.22, 0.24], shadowStrength: 0.34,
      rimLeftColor: [1.0, 0.78, 0.45], rimRightColor: [0.56, 0.88, 0.92], rimStrength: 0.82,
      ambientBounce: [0.20, 0.15, 0.12], crtGlowBoost: 1.12, spotColorHex: "#ffd28a", accentColorHex: "#e2b86d", backgroundHex: "#151214",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Subterranean Diorama", rt60Sec: 0.78, wetMix: 0.18, preDelayMs: 16, dampHz: 4400, warmthDb: 1.1, airDb: 0.6, slapbackMs: 32, slapbackGain: 0.1, stereoSpread: 0.78 },
  },
  "farmhouse-porch": {
    id: "farmhouse-porch",
    label: "Zone 01 · Farmhouse Front Porch",
    shortLabel: "Porch",
    tagline: "Wide cedar front porch stoop, carved log posts, rocking chair wing, glowing cabin windows & frosted birches.",
    acousticBadge: "Cedar Porch · 0.44s",
    lighting: {
      keyColor: [1.1, 0.98, 0.86], keyStrength: 0.82, shadowTint: [0.32, 0.40, 0.58], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.78, 0.44], rimRightColor: [0.78, 0.9, 1.0], rimStrength: 0.78,
      ambientBounce: [0.30, 0.28, 0.30], crtGlowBoost: 0.9, spotColorHex: "#ffdda0", accentColorHex: "#d97a41", backgroundHex: "#8fb8de",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.62, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Timber Farmhouse Porch", rt60Sec: 0.44, wetMix: 0.14, preDelayMs: 12, dampHz: 4900, warmthDb: 1.3, airDb: 0.9, slapbackMs: 36, slapbackGain: 0.08, stereoSpread: 0.8 },
  },
  "frosty-fields": {
    id: "frosty-fields",
    label: "Zones 03/07 · Frosty Furrows",
    shortLabel: "Furrows",
    tagline: "Needle-felted winter plowed furrows, golden hay bales, split-rail border & crisp valley air.",
    acousticBadge: "Open Fields · 0.46s",
    lighting: {
      keyColor: [1.08, 1.0, 0.92], keyStrength: 0.82, shadowTint: [0.34, 0.46, 0.66], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.82, 0.5], rimRightColor: [0.76, 0.9, 1.0], rimStrength: 0.76,
      ambientBounce: [0.3, 0.34, 0.42], crtGlowBoost: 0.86, spotColorHex: "#ffe8bc", accentColorHex: "#dfb349", backgroundHex: "#9ac2e6",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.58, propDrag: 0.91, propFloatStrength: 0 },
    acoustics: { label: "Open Frosty Furrows", rt60Sec: 0.46, wetMix: 0.13, preDelayMs: 15, dampHz: 5000, warmthDb: 0.8, airDb: 1.2, slapbackMs: 48, slapbackGain: 0.07, stereoSpread: 0.86 },
  },
  "oak-cow-pasture": {
    id: "oak-cow-pasture",
    label: "Zone 05 · Winter Oak Pasture",
    shortLabel: "Oak Pasture",
    tagline: "Snow-dusted oak tree meadow, split-rail cow pasture fence, wooden trough & warm morning sun.",
    acousticBadge: "Oak Meadow · 0.48s",
    lighting: {
      keyColor: [1.08, 0.99, 0.9], keyStrength: 0.8, shadowTint: [0.34, 0.46, 0.64], shadowStrength: 0.25,
      rimLeftColor: [1.0, 0.8, 0.48], rimRightColor: [0.78, 0.9, 1.0], rimStrength: 0.75,
      ambientBounce: [0.29, 0.33, 0.4], crtGlowBoost: 0.88, spotColorHex: "#ffe4b2", accentColorHex: "#b88754", backgroundHex: "#96bee2",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.6, propDrag: 0.91, propFloatStrength: 0 },
    acoustics: { label: "Winter Oak Pasture", rt60Sec: 0.48, wetMix: 0.14, preDelayMs: 14, dampHz: 4800, warmthDb: 0.9, airDb: 1.1, slapbackMs: 44, slapbackGain: 0.08, stereoSpread: 0.84 },
  },
  "hilltop-bell-pavilion": {
    id: "hilltop-bell-pavilion",
    label: "Zone 06 · Hilltop Bell Pavilion",
    shortLabel: "Bell Pavilion",
    tagline: "Open timber ridge cupola above the valley with a beat-swinging brass farm bell & snowy pine panorama.",
    acousticBadge: "Hilltop Cupola · 0.56s",
    lighting: {
      keyColor: [1.1, 1.01, 0.91], keyStrength: 0.84, shadowTint: [0.32, 0.45, 0.66], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.84, 0.52], rimRightColor: [0.76, 0.91, 1.0], rimStrength: 0.82,
      ambientBounce: [0.3, 0.35, 0.44], crtGlowBoost: 0.94, spotColorHex: "#ffebb8", accentColorHex: "#e6b44c", backgroundHex: "#8cb9e2",
    },
    physics: { gravity: -16.6, jumpVelocity: 5.8, bounceRestitution: 0.64, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Hilltop Timber Cupola", rt60Sec: 0.56, wetMix: 0.16, preDelayMs: 16, dampHz: 5400, warmthDb: 0.8, airDb: 1.4, slapbackMs: 52, slapbackGain: 0.09, stereoSpread: 0.9 },
  },
  "baking-cottage": {
    id: "baking-cottage",
    label: "Zone 08 · Baking Cottage Porch",
    shortLabel: "Bakery Porch",
    tagline: "Spiced-timber gingerbread porch, glowing bakery window, flour-dusted eaves & cinnamon-stick rails.",
    acousticBadge: "Cozy Bakery · 0.42s",
    lighting: {
      keyColor: [1.12, 0.97, 0.82], keyStrength: 0.82, shadowTint: [0.34, 0.38, 0.54], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.78, 0.42], rimRightColor: [0.8, 0.88, 1.0], rimStrength: 0.8,
      ambientBounce: [0.32, 0.26, 0.24], crtGlowBoost: 0.92, spotColorHex: "#ffd994", accentColorHex: "#d67a44", backgroundHex: "#93b9de",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.62, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Gingerbread Cottage Porch", rt60Sec: 0.42, wetMix: 0.14, preDelayMs: 11, dampHz: 4700, warmthDb: 1.4, airDb: 0.8, slapbackMs: 34, slapbackGain: 0.08, stereoSpread: 0.76 },
  },
  "school-playground": {
    id: "school-playground",
    label: "Zones 10–11 · Playground & Lawn",
    shortLabel: "Playground",
    tagline: "Timber boardwalk & packed snow glade with wooden swings, art easel & schoolhouse vista.",
    acousticBadge: "School Glade · 0.44s",
    lighting: {
      keyColor: [1.08, 1.01, 0.92], keyStrength: 0.82, shadowTint: [0.34, 0.46, 0.66], shadowStrength: 0.24,
      rimLeftColor: [1.0, 0.82, 0.5], rimRightColor: [0.76, 0.9, 1.0], rimStrength: 0.76,
      ambientBounce: [0.3, 0.35, 0.42], crtGlowBoost: 0.88, spotColorHex: "#ffe8ba", accentColorHex: "#d94e4e", backgroundHex: "#9cc3e6",
    },
    physics: { gravity: -17.0, jumpVelocity: 5.8, bounceRestitution: 0.64, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Snowy Playground Glade", rt60Sec: 0.44, wetMix: 0.13, preDelayMs: 13, dampHz: 5100, warmthDb: 0.8, airDb: 1.2, slapbackMs: 42, slapbackGain: 0.07, stereoSpread: 0.84 },
  },
  "duck-pond-bridge": {
    id: "duck-pond-bridge",
    label: "Zone 14 · Duck Pond & Bridge",
    shortLabel: "Duck Pond",
    tagline: "Fenced pond bank & timber dock boardwalk beside etched skate-ice, cattails & brass dock lantern.",
    acousticBadge: "Frozen Pond · 0.50s",
    lighting: {
      keyColor: [1.06, 1.0, 0.94], keyStrength: 0.8, shadowTint: [0.32, 0.46, 0.68], shadowStrength: 0.26,
      rimLeftColor: [1.0, 0.82, 0.5], rimRightColor: [0.72, 0.9, 1.0], rimStrength: 0.8,
      ambientBounce: [0.28, 0.36, 0.46], crtGlowBoost: 0.9, spotColorHex: "#ffe4ad", accentColorHex: "#79b9e6", backgroundHex: "#91bce4",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.62, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Fenced Pond Bank", rt60Sec: 0.5, wetMix: 0.15, preDelayMs: 15, dampHz: 5200, warmthDb: 0.7, airDb: 1.3, slapbackMs: 48, slapbackGain: 0.09, stereoSpread: 0.86 },
  },
  "pig-pen-yard": {
    id: "pig-pen-yard",
    label: "Zone 15 · Pig Pen & Farm Road",
    shortLabel: "Pig Pen",
    tagline: "Sam's timber-fenced shelter yard & winter farm road with golden hay bales & warm eave lantern.",
    acousticBadge: "Shelter Yard · 0.43s",
    lighting: {
      keyColor: [1.08, 0.98, 0.88], keyStrength: 0.8, shadowTint: [0.34, 0.44, 0.62], shadowStrength: 0.26,
      rimLeftColor: [1.0, 0.78, 0.46], rimRightColor: [0.78, 0.88, 1.0], rimStrength: 0.75,
      ambientBounce: [0.28, 0.3, 0.36], crtGlowBoost: 0.86, spotColorHex: "#ffe0a8", accentColorHex: "#c9854c", backgroundHex: "#95bde2",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.58, propDrag: 0.91, propFloatStrength: 0 },
    acoustics: { label: "Timber Shelter Yard", rt60Sec: 0.43, wetMix: 0.13, preDelayMs: 12, dampHz: 4700, warmthDb: 1.1, airDb: 0.9, slapbackMs: 38, slapbackGain: 0.08, stereoSpread: 0.8 },
  },
  "horse-stable-corral": {
    id: "horse-stable-corral",
    label: "Zone 16 · Horse Stable & Corral",
    shortLabel: "Horse Stable",
    tagline: "Rusty's swept timber stable porch, split-rail winter corral, hanging horseshoe & brass stable lantern.",
    acousticBadge: "Timber Stable · 0.54s",
    lighting: {
      keyColor: [1.09, 0.98, 0.86], keyStrength: 0.8, shadowTint: [0.34, 0.42, 0.6], shadowStrength: 0.26,
      rimLeftColor: [1.0, 0.78, 0.44], rimRightColor: [0.76, 0.89, 1.0], rimStrength: 0.78,
      ambientBounce: [0.28, 0.28, 0.34], crtGlowBoost: 0.88, spotColorHex: "#ffdda2", accentColorHex: "#b8463a", backgroundHex: "#92badf",
    },
    physics: { gravity: -16.8, jumpVelocity: 5.7, bounceRestitution: 0.6, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Timber Stable & Corral", rt60Sec: 0.54, wetMix: 0.15, preDelayMs: 14, dampHz: 4600, warmthDb: 1.2, airDb: 0.8, slapbackMs: 40, slapbackGain: 0.09, stereoSpread: 0.82 },
  },
  "s404-control-booth": {
    id: "s404-control-booth",
    label: "Control Booth & Patch · LOC-02",
    shortLabel: "LOC-02 Booth",
    tagline: "Bare hardwood & concrete floor with yellow spike marks, glowing ON AIR box & TRS patch-bay corner.",
    acousticBadge: "Control Booth · 0.38s",
    lighting: {
      keyColor: [1.05, 0.93, 0.78], keyStrength: 0.72, shadowTint: [0.24, 0.2, 0.24], shadowStrength: 0.34,
      rimLeftColor: [1.0, 0.72, 0.38], rimRightColor: [0.46, 0.88, 0.9], rimStrength: 0.82,
      ambientBounce: [0.18, 0.14, 0.12], crtGlowBoost: 1.1, spotColorHex: "#ffca80", accentColorHex: "#e85d4a", backgroundHex: "#141112",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Studio Control Booth", rt60Sec: 0.38, wetMix: 0.11, preDelayMs: 10, dampHz: 4500, warmthDb: 1.1, airDb: 0.4, slapbackMs: 22, slapbackGain: 0.06, stereoSpread: 0.68 },
  },
  "s404-crt-riser": {
    id: "s404-crt-riser",
    label: "CRT Wall & Riser · LOC-03",
    shortLabel: "LOC-03 Riser",
    tagline: "Bare concrete floor, Click's weathered wooden drum riser & beat-pulsing rear CRT phosphor racks.",
    acousticBadge: "CRT Stage · 0.85s",
    lighting: {
      keyColor: [1.04, 0.95, 0.84], keyStrength: 0.72, shadowTint: [0.2, 0.22, 0.28], shadowStrength: 0.34,
      rimLeftColor: [1.0, 0.78, 0.44], rimRightColor: [0.44, 0.92, 0.88], rimStrength: 0.88,
      ambientBounce: [0.16, 0.16, 0.18], crtGlowBoost: 1.32, spotColorHex: "#ffd694", accentColorHex: "#5ce6d8", backgroundHex: "#101316",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.68, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "CRT Wall Soundstage", rt60Sec: 0.85, wetMix: 0.19, preDelayMs: 16, dampHz: 4800, warmthDb: 1.0, airDb: 0.7, slapbackMs: 32, slapbackGain: 0.1, stereoSpread: 0.78 },
  },
  "s404-workbench": {
    id: "s404-workbench",
    label: "Caretaker Workbench · LOC-04",
    shortLabel: "LOC-04 Bench",
    tagline: "Bare scarred wing floor under a warm 2700K gooseneck soldering pool & rolling steel AV cart.",
    acousticBadge: "Bench Wing · 0.52s",
    lighting: {
      keyColor: [1.1, 0.94, 0.76], keyStrength: 0.74, shadowTint: [0.24, 0.2, 0.22], shadowStrength: 0.32,
      rimLeftColor: [1.0, 0.76, 0.4], rimRightColor: [0.68, 0.84, 0.98], rimStrength: 0.78,
      ambientBounce: [0.22, 0.16, 0.12], crtGlowBoost: 1.02, spotColorHex: "#ffc978", accentColorHex: "#d8a45e", backgroundHex: "#181310",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Workbench Wing", rt60Sec: 0.52, wetMix: 0.14, preDelayMs: 12, dampHz: 4300, warmthDb: 1.2, airDb: 0.5, slapbackMs: 26, slapbackGain: 0.07, stereoSpread: 0.7 },
  },
  "s404-auditorium": {
    id: "s404-auditorium",
    label: "Auditorium Doors · LOC-05",
    shortLabel: "LOC-05 Doors",
    tagline: "Bare dark concrete behind dusty burgundy rows, sliced by a razor-sharp 1-inch golden doorway beam.",
    acousticBadge: "Hushed Doors · 0.96s",
    lighting: {
      keyColor: [1.08, 0.92, 0.74], keyStrength: 0.66, shadowTint: [0.22, 0.14, 0.18], shadowStrength: 0.4,
      rimLeftColor: [1.0, 0.78, 0.42], rimRightColor: [0.85, 0.64, 0.4], rimStrength: 0.84,
      ambientBounce: [0.16, 0.11, 0.1], crtGlowBoost: 0.88, spotColorHex: "#ffd480", accentColorHex: "#e6b45a", backgroundHex: "#120a0d",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Auditorium Threshold", rt60Sec: 0.96, wetMix: 0.22, preDelayMs: 19, dampHz: 4100, warmthDb: 1.3, airDb: 0.4, slapbackMs: 36, slapbackGain: 0.11, stereoSpread: 0.78 },
  },
  "s404-club": {
    id: "s404-club",
    label: "Club 404 Sanctuary · LOC-07",
    shortLabel: "LOC-07 Club",
    tagline: "U-stacked black flight cases, bare scarred hardwood floor & beat-twinkling Edison string bulbs.",
    acousticBadge: "Club 404 · 0.64s",
    lighting: {
      keyColor: [1.12, 0.93, 0.74], keyStrength: 0.74, shadowTint: [0.28, 0.16, 0.2], shadowStrength: 0.34,
      rimLeftColor: [1.0, 0.74, 0.38], rimRightColor: [0.96, 0.62, 0.42], rimStrength: 0.86,
      ambientBounce: [0.22, 0.14, 0.1], crtGlowBoost: 0.96, spotColorHex: "#ffce7a", accentColorHex: "#f0a84c", backgroundHex: "#160d0b",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.68, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Club 404 Sanctuary", rt60Sec: 0.64, wetMix: 0.17, preDelayMs: 14, dampHz: 4400, warmthDb: 1.4, airDb: 0.6, slapbackMs: 28, slapbackGain: 0.09, stereoSpread: 0.76 },
  },
  "s404-spark-pit": {
    id: "s404-spark-pit",
    label: "The Spark Pit · LOC-08",
    shortLabel: "LOC-08 Spark Pit",
    tagline: "Under-bench circuit hideout framed by parted olive drop-cloth & green Tektronix phosphor glow.",
    acousticBadge: "Circuit Nook · 0.34s",
    lighting: {
      keyColor: [0.96, 1.04, 0.88], keyStrength: 0.7, shadowTint: [0.14, 0.24, 0.2], shadowStrength: 0.36,
      rimLeftColor: [1.0, 0.78, 0.42], rimRightColor: [0.42, 0.98, 0.64], rimStrength: 0.92,
      ambientBounce: [0.14, 0.2, 0.15], crtGlowBoost: 1.36, spotColorHex: "#a8f29e", accentColorHex: "#5ce67e", backgroundHex: "#0d1611",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Under-Bench Circuit Lab", rt60Sec: 0.34, wetMix: 0.09, preDelayMs: 8, dampHz: 4200, warmthDb: 1.0, airDb: 0.5, slapbackMs: 18, slapbackGain: 0.05, stereoSpread: 0.62 },
  },
  "s404-quiet-box": {
    id: "s404-quiet-box",
    label: "The Quiet Box · LOC-09",
    shortLabel: "LOC-09 Quiet Box",
    tagline: "Dead-dry rehearsal booth built from quilted navy gobos, cardboard egg-crate foam & bare floor.",
    acousticBadge: "Dead-Dry · 0.24s",
    lighting: {
      keyColor: [1.04, 0.96, 0.84], keyStrength: 0.7, shadowTint: [0.18, 0.2, 0.28], shadowStrength: 0.32,
      rimLeftColor: [1.0, 0.82, 0.52], rimRightColor: [0.58, 0.78, 1.0], rimStrength: 0.74,
      ambientBounce: [0.15, 0.16, 0.2], crtGlowBoost: 0.9, spotColorHex: "#ffe0a3", accentColorHex: "#6f8db8", backgroundHex: "#11151d",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.62, propDrag: 0.93, propFloatStrength: 0 },
    acoustics: { label: "Egg-Crate Gobo Booth", rt60Sec: 0.24, wetMix: 0.06, preDelayMs: 6, dampHz: 3600, warmthDb: 0.8, airDb: 0.2, slapbackMs: 14, slapbackGain: 0.02, stereoSpread: 0.54 },
  },
  "s404-deep-stacks": {
    id: "s404-deep-stacks",
    label: "Deep Archive Stacks · LOC-11",
    shortLabel: "LOC-11 Stacks",
    tagline: "Municipal rolling archive shelves, bare concrete aisle & oxidized brass pneumatic dispatch tubes.",
    acousticBadge: "Archive Aisle · 1.45s",
    lighting: {
      keyColor: [0.98, 0.96, 0.9], keyStrength: 0.68, shadowTint: [0.18, 0.22, 0.28], shadowStrength: 0.38,
      rimLeftColor: [1.0, 0.8, 0.48], rimRightColor: [0.64, 0.84, 0.96], rimStrength: 0.82,
      ambientBounce: [0.16, 0.18, 0.22], crtGlowBoost: 0.96, spotColorHex: "#ffda96", accentColorHex: "#c99b56", backgroundHex: "#101418",
    },
    physics: { gravity: -16.5, jumpVelocity: 5.6, bounceRestitution: 0.66, propDrag: 0.92, propFloatStrength: 0 },
    acoustics: { label: "Deep Archive Stacks", rt60Sec: 1.45, wetMix: 0.28, preDelayMs: 24, dampHz: 5200, warmthDb: 0.6, airDb: 1.1, slapbackMs: 46, slapbackGain: 0.14, stereoSpread: 0.84 },
  },
};

export const STAGE_WORLD_LIST: readonly StageWorldSpec[] = [
  STAGE_WORLDS.theater,
  STAGE_WORLDS.caravan,
  STAGE_WORLDS.storybook,
  STAGE_WORLDS.cosmic,
  STAGE_WORLDS.playroom,
  STAGE_WORLDS.canopy,
  STAGE_WORLDS["makers-bridge"],
  STAGE_WORLDS["winter-farm"],
  STAGE_WORLDS["farm-world-map"],
  STAGE_WORLDS["s404-habitat-map"],
  STAGE_WORLDS["farmhouse-porch"],
  STAGE_WORLDS["frosty-fields"],
  STAGE_WORLDS["oak-cow-pasture"],
  STAGE_WORLDS["hilltop-bell-pavilion"],
  STAGE_WORLDS["baking-cottage"],
  STAGE_WORLDS["school-playground"],
  STAGE_WORLDS["duck-pond-bridge"],
  STAGE_WORLDS["pig-pen-yard"],
  STAGE_WORLDS["horse-stable-corral"],
  STAGE_WORLDS["s404-control-booth"],
  STAGE_WORLDS["s404-crt-riser"],
  STAGE_WORLDS["s404-workbench"],
  STAGE_WORLDS["s404-auditorium"],
  STAGE_WORLDS["s404-club"],
  STAGE_WORLDS["s404-spark-pit"],
  STAGE_WORLDS["s404-quiet-box"],
  STAGE_WORLDS["s404-deep-stacks"],
];

export function isStageWorldId(id?: string | null): id is StageWorldId {
  return Boolean(id && Object.prototype.hasOwnProperty.call(STAGE_WORLDS, id));
}

export const REAL_SETPIECE_GLBS: Readonly<Record<string, { readonly label: string; readonly url: string }>> = {
  "world-log-farmhouse": { label: "Log Farmhouse (Zone 01)", url: "/worlds/winter-farm/log_farmhouse.glb" },
  "world-school-barn": { label: "Farm School Barn (Zone 09)", url: "/worlds/winter-farm/farm_school_barn.glb" },
  "world-main-barn": { label: "Main Red Barn & Silo (Zone 02)", url: "/worlds/winter-farm/main_red_barn_silo.glb" },
  "world-baking-cottage": { label: "Gingerbread Baking Cottage (Zone 08)", url: "/worlds/winter-farm/gingerbread_cottage.glb" },
  "world-horse-stable": { label: "Garlanded Horse Stable (Zone 16)", url: "/worlds/winter-farm/garlanded_stable.glb" },
  "world-pig-shelter": { label: "Pig Pen Shelter (Zone 15)", url: "/worlds/winter-farm/pig_shelter.glb" },
  "world-snowman": { label: "Chubby Little Snowman", url: "/worlds/winter-farm/chubby_snowman.glb" },
  "prop-s404-stage": { label: "Studio 404 Stage v3", url: "/cast/props/studio404-stage-v3.glb" },
  "prop-s404-mic": { label: "Studio 404 Broadcast Mic", url: "/cast/props/studio404-broadcast-mic.glb" },
};

export function resolveStageWorld(id?: string | null): StageWorldSpec {
  if (isStageWorldId(id)) {
    return STAGE_WORLDS[id];
  }
  return STAGE_WORLDS.theater;
}
