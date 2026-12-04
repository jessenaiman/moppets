/**
 * S-48: Canonical Typed `studio-404-du-map/v1` Specification (`100 DU = 0.254 m`).
 *
 * Embedded directly as typed TypeScript data so the browser runtime has zero external
 * filesystem dependencies while keeping 1:1 millimeter parity with
 * `Studio 404 World/reference-pack/studio-404-du-map.json`.
 */

/** Locked CAD scale constant: `1 DU = 2.54 mm = 0.00254 m` (`120 DU = 1'-0" = 304.8 mm`). */
export const DU_TO_METERS = 0.00254 as const;
export const DU_TO_MILLIMETERS = 2.54 as const;
export const DU_PER_FOOT = 120 as const;

/**
 * Explicit Three.js stage-world visual scale multiplier (`100 DU = 1.65 m` on stage vs `0.254 m` true CAD).
 * Keeps Studio 404 characters readable on the full-size soundstage deck instead of shrinking into ants.
 */
export const STAGE_WORLD_VISUAL_SCALE_MULTIPLIER = 1.65 / (100 * DU_TO_METERS);

export const STUDIO_404_DU_SCALE = {
  duPerUnit: 100,
  duToMeters: DU_TO_METERS,
  mmPer100DU: 254,
  metersPer100DU: 0.254,
  duPerMeter: 393.700787,
  visualScaleMultiplier: STAGE_WORLD_VISUAL_SCALE_MULTIPLIER,
  floorPlaneY: 0,
} as const;

/** Convert `DU` (`1 DU = 2.54 mm = 0.00254 m`) to true CAD meters. */
export function duToMeters(du: number): number {
  return du * DU_TO_METERS;
}

/** Convert `DU` to Three.js stage-world visual meters using the explicit stage-world multiplier. */
export function duToStageWorldMeters(du: number, multiplier = STAGE_WORLD_VISUAL_SCALE_MULTIPLIER): number {
  return du * DU_TO_METERS * multiplier;
}

export function duVec3ToMeters(v: readonly [number, number, number]): readonly [number, number, number] {
  return [duToMeters(v[0]), duToMeters(v[1]), duToMeters(v[2])] as const;
}

export interface Studio404CastScaleAnchor {
  readonly du: number;
  readonly mm: number;
  readonly m: number;
  readonly crouchDU?: number;
  readonly canonNote?: string;
}

export interface Studio404DuZoneSpec {
  readonly id: string;
  readonly name: string;
  readonly level: string;
  readonly centerDU: readonly [number, number, number];
  readonly sizeDU: readonly [number, number, number];
  readonly sizeM: readonly [number, number, number];
  readonly floorMaterial?: string;
  readonly riserDU?: {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
    readonly center: readonly [number, number, number];
  };
  readonly benchDU?: {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
  };
  readonly doorsDU?: {
    readonly width: number;
    readonly height: number;
    readonly center: readonly [number, number, number];
  };
  readonly catwalkWalkwayWidthDU?: number;
  readonly pulleyLiftCrateDU?: readonly [number, number, number];
}

export interface Studio404DuActionSpaceSpec {
  readonly id: string;
  readonly name: string;
  readonly centerDU: readonly [number, number, number];
  readonly sizeDU: readonly [number, number, number];
  readonly sizeM: readonly [number, number, number];
  readonly anchors: readonly string[];
}

export interface Studio404DuCameraProof {
  readonly id: string;
  readonly lensMm: number;
  readonly fStop: number;
  readonly posDU: readonly [number, number, number];
  readonly lookAtDU: readonly [number, number, number];
  readonly note?: string;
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

export const STUDIO_404_DU_ZONES: readonly Studio404DuZoneSpec[] = [
  {
    id: "LOC-01",
    name: "Open Soundstage Deck",
    level: "1F",
    centerDU: [0, 0, 0],
    sizeDU: [1200, 1400, 900],
    sizeM: [3.05, 3.56, 2.29],
    floorMaterial: "Bare dark-slate concrete (#5D5750) + scarred timber planks (#594332), yellow gaffer spikes, zero rugs",
  },
  {
    id: "LOC-02",
    name: "Stage-Left Control Booth & D-140 Patch Corner",
    level: "1F",
    centerDU: [-760, 0, -80],
    sizeDU: [320, 620, 520],
    sizeM: [0.81, 1.57, 1.32],
    floorMaterial: "Wood-paneled booth wall, slanted observation glass, ON AIR box, 64 DU D-140 patch bay",
  },
  {
    id: "LOC-03",
    name: "Centered Wooden Drum Riser & 4-Bay 1990s CRT Wall",
    level: "1F",
    centerDU: [0, 0, -340],
    sizeDU: [620, 760, 220],
    sizeM: [1.57, 1.93, 0.56],
    riserDU: { width: 260, height: 24, depth: 150, center: [0, 0, -250] },
  },
  {
    id: "LOC-04",
    name: "Stage-Right Caretaker Workbench & AV Cart Wing",
    level: "1F",
    centerDU: [760, 0, -100],
    sizeDU: [320, 620, 480],
    sizeM: [0.81, 1.57, 1.22],
    benchDU: { width: 300, height: 300, depth: 110 },
  },
  {
    id: "LOC-05",
    name: "Auditorium Seating (404-Seat Fan) & Twin Stairwell Doors",
    level: "1F",
    centerDU: [0, 0, 1150],
    sizeDU: [1600, 1400, 1200],
    sizeM: [4.06, 3.56, 3.05],
    doorsDU: { width: 420, height: 1200, center: [0, 0, 1740] },
  },
  {
    id: "LOC-06",
    name: "Outer 1920s Art-Deco Grand Theatre Lobby (Porch Tab)",
    level: "1F",
    centerDU: [0, 0, 2050],
    sizeDU: [1200, 1400, 600],
    sizeM: [3.05, 3.56, 1.52],
  },
  {
    id: "LOC-07",
    name: "Club 404 Road-Case Sanctuary",
    level: "2F / Rear-Right",
    centerDU: [620, 640, -480],
    sizeDU: [520, 420, 360],
    sizeM: [1.32, 1.07, 0.91],
  },
  {
    id: "LOC-08",
    name: "The Spark Pit (Sub-Stage Trap-Room Lab)",
    level: "B1",
    centerDU: [520, -340, -80],
    sizeDU: [680, 320, 480],
    sizeM: [1.73, 0.81, 1.22],
  },
  {
    id: "LOC-09",
    name: "The Quiet Box (4-Gobo Moving-Blanket Woodshed)",
    level: "1F Rear-Left",
    centerDU: [-780, 0, -460],
    sizeDU: [280, 360, 260],
    sizeM: [0.71, 0.91, 0.66],
  },
  {
    id: "LOC-10",
    name: "2F Riveted Steel Catwalk Ring, Spool Desks & Milk-Crate Lift",
    level: "2F",
    centerDU: [0, 640, -180],
    sizeDU: [1520, 460, 960],
    sizeM: [3.86, 1.17, 2.44],
    catwalkWalkwayWidthDU: 160,
    pulleyLiftCrateDU: [48, 48, 48],
  },
  {
    id: "LOC-11",
    name: "The Deep Stacks & Twin Brass Pneumatic Tubes",
    level: "B1 / Rear",
    centerDU: [-140, -340, -680],
    sizeDU: [960, 340, 360],
    sizeM: [2.44, 0.86, 0.91],
  },
];

export const STUDIO_404_DU_ACTION_SPACES: readonly Studio404DuActionSpaceSpec[] = [
  {
    id: "ACT-01",
    name: "Curtain Wings & Launchpad Alley",
    centerDU: [-560, 0, 240],
    sizeDU: [220, 480, 320],
    sizeM: [0.56, 1.22, 0.81],
    anchors: [
      "Parted crimson drapes",
      "Waist-high STANDBY/GO cue strip (55 DU)",
      "Cracked chrome reel-flange mirror (90 DU)",
      "Rolling prop rack",
    ],
  },
  {
    id: "ACT-02",
    name: "Front Apron, Footlight Trench & Camera-1 Dolly Track",
    centerDU: [0, 0, 430],
    sizeDU: [1160, 120, 180],
    sizeM: [2.95, 0.30, 0.46],
    anchors: [
      "2700K glass footlights (45 DU height)",
      "Angled floor wedge monitors (52 DU)",
      "Steel Camera-1 dolly track (X: -540..+540 DU, Z: +460 DU)",
      "Spark Pit front trapdoor (90 x 90 DU at X: +220, Z: +360)",
    ],
  },
  {
    id: "ACT-03",
    name: "Scene Dock & Rolling Flat-Wagon Bay",
    centerDU: [820, 0, 240],
    sizeDU: [340, 620, 380],
    sizeM: [0.86, 1.57, 0.97],
    anchors: [
      "Slotted timber flat-storage rack",
      "Wheeled A-frame caster wagons (180 x 360 DU)",
      "Track B corrugated cardboard flats w/ brass paper-brad hinges",
    ],
  },
  {
    id: "ACT-04",
    name: "Floor-Pocket Cable Subway (Under-Deck XLR/TRS Trench)",
    centerDU: [0, -75, 110],
    sizeDU: [1320, 75, 110],
    sizeM: [3.35, 0.19, 0.28],
    anchors: [
      "Recessed XLR/TRS tunnel linking LOC-02 Booth (-620 DU) to LOC-04 Bench (+620 DU)",
      "3 hinged brass floor-pocket lids (56 x 56 DU) at X = -340, 0, +340 DU",
    ],
  },
];

export const STUDIO_404_DU_CAMERA_PROOFS: readonly Studio404DuCameraProof[] = [
  { id: "Proof_01", lensMm: 28, fStop: 5.6, posDU: [0, 180, 720], lookAtDU: [0, 160, -260] },
  { id: "Proof_02", lensMm: 35, fStop: 4.0, posDU: [160, 140, 420], lookAtDU: [-700, 140, -60] },
  { id: "Proof_03", lensMm: 35, fStop: 4.0, posDU: [-160, 140, 420], lookAtDU: [740, 140, 40] },
  { id: "Proof_04", lensMm: 24, fStop: 5.6, posDU: [0, 160, -180], lookAtDU: [0, 180, 1300] },
  {
    id: "Proof_05_MoppetEye",
    lensMm: 50,
    fStop: 2.8,
    posDU: [-80, 60, 390],
    lookAtDU: [40, 85, -240],
    note: "60 DU = 6.0 inches off timber planks (true 100 DU Tabby eye-height)",
  },
];

export interface Studio404CastStationAnchor {
  readonly id: string;
  readonly zoneId: string;
  readonly locId: string;
  readonly heightDu: number;
  readonly cadPosMeters: readonly [number, number, number];
  readonly cadRotY: number;
}

/**
 * Authoritative Studio 404 cast station anchors (`25` Studio 404 cast + Caretaker, zero `Pip`),
 * reconciled with `cast-station-anchors.json` (`1 DU = 2.54 mm = 0.00254 m`).
 */
export const STUDIO_404_CAST_STATION_ANCHORS: readonly Studio404CastStationAnchor[] = [
  { id: "moonbell", zoneId: "Z-10", locId: "LOC-10", heightDu: 70, cadPosMeters: [6.7056, 4.2748, 5.3645], cadRotY: -1.57 },
  { id: "tracker", zoneId: "Z-04", locId: "LOC-04", heightDu: 75, cadPosMeters: [5.2426, 0.0, 12.5578], cadRotY: -2.6 },
  { id: "click", zoneId: "Z-03", locId: "LOC-03", heightDu: 82, cadPosMeters: [8.7173, 0.3048, 0.0], cadRotY: -1.57 },
  { id: "chip", zoneId: "Z-08", locId: "LOC-08", heightDu: 84, cadPosMeters: [2.8042, -3.048, 12.4968], cadRotY: 0.4 },
  { id: "latch", zoneId: "Z-09", locId: "LOC-09", heightDu: 84, cadPosMeters: [6.4618, 0.0, -6.6446], cadRotY: 1.57 },
  { id: "splice", zoneId: "Z-10", locId: "LOC-10", heightDu: 88, cadPosMeters: [4.7549, 4.2748, -5.2426], cadRotY: 0.0 },
  { id: "zap", zoneId: "Z-08", locId: "LOC-08", heightDu: 92, cadPosMeters: [2.3774, -3.048, 11.9482], cadRotY: -0.35 },
  { id: "fuzz", zoneId: "Z-01", locId: "LOC-01", heightDu: 94, cadPosMeters: [3.81, 0.0, 1.8898], cadRotY: -1.82 },
  { id: "watt", zoneId: "Z-08", locId: "LOC-08", heightDu: 95, cadPosMeters: [4.511, -3.048, 12.0396], cadRotY: -0.45 },
  { id: "cue", zoneId: "Z-10", locId: "LOC-10", heightDu: 96, cadPosMeters: [2.9261, 4.2748, -5.2426], cadRotY: 0.15 },
  { id: "duplex", zoneId: "Z-01", locId: "LOC-01", heightDu: 96, cadPosMeters: [6.7056, 0.0, -3.109], cadRotY: -1.1 },
  { id: "folio", zoneId: "Z-11", locId: "LOC-11", heightDu: 96, cadPosMeters: [13.4112, 0.0, -1.1582], cadRotY: -1.57 },
  { id: "kerning", zoneId: "Z-02", locId: "LOC-02", heightDu: 96, cadPosMeters: [3.7033, 0.2804, -6.1265], cadRotY: 0.0 },
  { id: "clacker", zoneId: "Z-01", locId: "LOC-01", heightDu: 98, cadPosMeters: [5.0292, 0.0, 2.8956], cadRotY: -2.15 },
  { id: "deck", zoneId: "Z-11", locId: "LOC-11", heightDu: 98, cadPosMeters: [17.0078, 0.0, 3.2004], cadRotY: 2.4 },
  { id: "tabby", zoneId: "Z-01", locId: "LOC-01", heightDu: 100, cadPosMeters: [1.8898, 0.2795, 0.6706], cadRotY: -1.57 },
  { id: "leadsinger", zoneId: "Z-01", locId: "LOC-01", heightDu: 102, cadPosMeters: [2.1946, 0.0, -0.7315], cadRotY: -1.52 },
  { id: "thrum", zoneId: "Z-01", locId: "LOC-01", heightDu: 106, cadPosMeters: [7.1628, 0.0, -2.0726], cadRotY: -1.35 },
  { id: "clank", zoneId: "Z-07", locId: "LOC-07", heightDu: 108, cadPosMeters: [7.7724, 4.2672, 7.7724], cadRotY: -2.2 },
  { id: "ozzi", zoneId: "Z-08", locId: "LOC-08", heightDu: 108, cadPosMeters: [3.5966, -3.048, 12.253], cadRotY: 0.0 },
  { id: "neon", zoneId: "Z-07", locId: "LOC-07", heightDu: 112, cadPosMeters: [6.5532, 4.2672, 9.6012], cadRotY: 0.65 },
  { id: "tally", zoneId: "Z-03", locId: "LOC-03", heightDu: 112, cadPosMeters: [10.1803, 3.1364, -1.0668], cadRotY: -1.57 },
  { id: "carbon", zoneId: "Z-11", locId: "LOC-11", heightDu: 124, cadPosMeters: [15.3924, 0.0, 0.5486], cadRotY: 1.57 },
  { id: "hertz", zoneId: "Z-04", locId: "LOC-04", heightDu: 150, cadPosMeters: [6.035, 0.0, 12.3749], cadRotY: -2.5 },
  { id: "gruff", zoneId: "Z-01", locId: "LOC-01", heightDu: 200, cadPosMeters: [4.2062, 0.0, -1.8898], cadRotY: -1.4 },
  { id: "caretaker", zoneId: "Z-04", locId: "LOC-04", heightDu: 220, cadPosMeters: [2.987, 0.0, 12.131], cadRotY: 0.0 },
];

export interface Studio404SocketSpec {
  readonly id: string;
  readonly zoneId: string;
  readonly label: string;
  readonly cadPosMeters: readonly [number, number, number];
  readonly sizeMeters: readonly [number, number];
  readonly normal: readonly [number, number, number];
  readonly defaultEmissiveHex: string;
}

/** Emissive sockets from `sockets.json` in `1 DU = 2.54 mm` CAD meters relative to L1 Soundstage 0 DU deck. */
export const STUDIO_404_SOCKETS: readonly Studio404SocketSpec[] = [
  { id: "socket-crt-scope", zoneId: "Z-08", label: "Tektronix Green Lissajous / Sine Scope Face", cadPosMeters: [3.4138, -2.4689, 12.7345], sizeMeters: [0.28, 0.22], normal: [0, 0, -1], defaultEmissiveHex: "#34D399" },
  { id: "socket-crt-bars", zoneId: "Z-03", label: "Rear Rack 1990s Broadcast SMPTE Bars CRT Screen", cadPosMeters: [9.8999, 1.3411, -2.7432], sizeMeters: [0.4, 0.3], normal: [-1, 0, 0], defaultEmissiveHex: "#38BDF8" },
  { id: "socket-on-air", zoneId: "Z-02", label: "Control Booth Exterior ON AIR Metal Lightbox", cadPosMeters: [3.81, 2.4536, -6.224], sizeMeters: [0.48, 0.16], normal: [0, 0, 1], defaultEmissiveHex: "#EF4444" },
  { id: "socket-vu-404", zoneId: "Z-02", label: "24-Ch Mixing Console 404 VU Meter Bridge", cadPosMeters: [3.81, 0.8778, -6.7818], sizeMeters: [1.42, 0.18], normal: [0, 0.42, 0.91], defaultEmissiveHex: "#F59E0B" },
  { id: "socket-standby-go", zoneId: "Z-02", label: "Stage-Manager STANDBY / GO Cue Light Box", cadPosMeters: [2.2098, 1.7069, -6.3033], sizeMeters: [0.22, 0.34], normal: [0, 0, 1], defaultEmissiveHex: "#10B981" },
  { id: "socket-footlights", zoneId: "Z-01", label: "Downstage Apron Hooded Brass Footlight Trough", cadPosMeters: [0.2591, 0.0427, 0.0], sizeMeters: [5.8, 0.14], normal: [0.89, 0.45, 0], defaultEmissiveHex: "#FBBF24" },
];

export const STUDIO_404_DU_MAP = {
  schema: "studio-404-du-map/v1",
  scale: STUDIO_404_DU_SCALE,
  castScaleAnchorsDU: STUDIO_404_CAST_SCALE_ANCHORS_DU,
  castStationAnchors: STUDIO_404_CAST_STATION_ANCHORS,
  sockets: STUDIO_404_SOCKETS,
  zones: STUDIO_404_DU_ZONES,
  actionSpaces: STUDIO_404_DU_ACTION_SPACES,
  cameraProofs: STUDIO_404_DU_CAMERA_PROOFS,
} as const;
