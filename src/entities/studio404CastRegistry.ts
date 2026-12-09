/**
 * Canonical Studio 404 GLB Cast (20 models) & Band-Kit Props (6 models) Registry.
 * Uses verified `v8-rooms` Z-01/Z-03 station coordinates, canonical DU heights (Gruff = 200 DU),
 * `+Z` downstage facing for Cass (`leadsinger`), and Caretaker-ratio prop scaling.
 */
import { STUDIO_404_CAST_SCALE_ANCHORS_DU } from "../core/scale.ts";

export interface Studio404CastSpec {
  readonly id: string;
  readonly displayName: string;
  readonly url: string;
  readonly heightDu: number;
  readonly houseBand: boolean;
  readonly pos25x: readonly [number, number, number];
  readonly pos1x: readonly [number, number, number];
  readonly defaultYaw: number;
  readonly playClip: string;
  readonly phase: number;
}

export interface Studio404PropSpec {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly scaleByCaretakerRatio: boolean;
  readonly height25x?: number;
  readonly pos25x: readonly [number, number, number];
  readonly pos1x: readonly [number, number, number];
  readonly yaw: number;
}

export const STUDIO_404_GLB_CAST: readonly Studio404CastSpec[] = [
  // 7-Piece House Band
  {
    id: "tabby",
    displayName: "Tabby",
    url: "/cast/tabby/tabby-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.tabby.du,
    houseBand: true,
    pos25x: [0.18, 0.0, 2.05],
    pos1x: [0.67, 0.322, 3.74],
    defaultYaw: -0.1,
    playClip: "sing",
    phase: 0.0,
  },
  {
    id: "leadsinger",
    displayName: "Cass",
    url: "/cast/leadsinger/leadsinger-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.leadsinger.du,
    houseBand: true,
    pos25x: [-0.88, 0.0, 2.05],
    pos1x: [-0.95, 0.0, 3.62],
    defaultYaw: 0.12,
    playClip: "sing",
    phase: 0.9,
  },
  {
    id: "click",
    displayName: "Click",
    url: "/cast/click/click-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.click.du,
    houseBand: true,
    pos25x: [0.0, 0.297, -3.55],
    pos1x: [-0.88, 0.297, -3.28],
    defaultYaw: 0.0,
    playClip: "drums",
    phase: 1.7,
  },
  {
    id: "gruff",
    displayName: "Gruff",
    url: "/cast/gruff/gruff-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.gruff.du,
    houseBand: true,
    pos25x: [-2.15, 0.0, -1.25],
    pos1x: [-3.35, 0.0, 0.52],
    defaultYaw: 0.38,
    playClip: "guitar",
    phase: 2.5,
  },
  {
    id: "clacker",
    displayName: "Clacker",
    url: "/cast/clacker/clacker-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.clacker.du,
    houseBand: true,
    pos25x: [-2.05, 0.0, 1.15],
    pos1x: [3.1, 0.0, 2.38],
    defaultYaw: 0.55,
    playClip: "piano",
    phase: 3.3,
  },
  {
    id: "fuzz",
    displayName: "Fuzz",
    url: "/cast/fuzz/fuzz-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.fuzz.du,
    houseBand: true,
    pos25x: [1.95, 0.0, 1.25],
    pos1x: [2.25, 0.0, 2.1],
    defaultYaw: -0.42,
    playClip: "guitar",
    phase: 4.1,
  },
  {
    id: "thrum",
    displayName: "Thrum",
    url: "/cast/thrum/thrum-3d.glb",
    heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.thrum.du,
    houseBand: true,
    pos25x: [2.05, 0.0, -1.25],
    pos1x: [-2.35, 0.0, -0.85],
    defaultYaw: -0.35,
    playClip: "guitar",
    phase: 4.9,
  },

  // 13 Backstage / Studio 404 Crew
  { id: "watt", displayName: "Watt", url: "/cast/watt/watt-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.watt.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 0.3 },
  { id: "zap", displayName: "Zap", url: "/cast/zap/zap-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.zap.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 0.7 },
  { id: "tally", displayName: "Tally", url: "/cast/tally/tally-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.tally.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 1.1 },
  { id: "neon", displayName: "Neon", url: "/cast/neon/neon-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.neon.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 1.5 },
  { id: "clank", displayName: "Clank", url: "/cast/clank/clank-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.clank.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 1.9 },
  { id: "ozzi", displayName: "Ozzi", url: "/cast/ozzi/ozzi-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.ozzi.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 2.3 },
  { id: "hertz", displayName: "Hertz", url: "/cast/hertz/hertz-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.hertz.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 2.7 },
  { id: "tracker", displayName: "Tracker", url: "/cast/tracker/tracker-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.tracker.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 3.1 },
  { id: "cue", displayName: "Cue", url: "/cast/cue/cue-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.cue.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 3.5 },
  { id: "folio", displayName: "Folio", url: "/cast/folio/folio-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.folio.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 3.9 },
  { id: "deck", displayName: "Deck", url: "/cast/deck/deck-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.deck.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 4.3 },
  { id: "chip", displayName: "Chip", url: "/cast/chip/chip-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.chip.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 4.7 },
  { id: "moonbell", displayName: "Moonbell", url: "/cast/moonbell/moonbell-3d.glb", heightDu: STUDIO_404_CAST_SCALE_ANCHORS_DU.moonbell.du, houseBand: false, pos25x: [0.0, 0.0, 0.9], pos1x: [0.0, 0.0, 1.4], defaultYaw: 0, playClip: "sing", phase: 5.1 },
];

export const STUDIO_404_CAST_BY_ID: ReadonlyMap<string, Studio404CastSpec> = new Map(
  STUDIO_404_GLB_CAST.map((c) => [c.id, c]),
);

export const HOUSE_BAND_IDS: readonly string[] = STUDIO_404_GLB_CAST.filter((c) => c.houseBand).map(
  (c) => c.id,
);

export const STUDIO_404_GLB_PROPS: readonly Studio404PropSpec[] = [
  {
    id: "broadcast-mic",
    label: "Broadcast Mic",
    url: "/cast/props/studio404-broadcast-mic.glb",
    scaleByCaretakerRatio: false,
    height25x: 0.68,
    pos25x: [-0.75, 0.0, 2.35],
    pos1x: [-0.75, 0.0, 3.85],
    yaw: 0,
  },
  {
    id: "click-drumkit",
    label: "Click Drum Kit",
    url: "/worlds/studio-404/props/band-kit/click-suitcase-drumkit.glb",
    scaleByCaretakerRatio: true,
    pos25x: [0.0, 0.297, -3.12],
    pos1x: [-0.88, 0.297, -2.96],
    yaw: 0,
  },
  {
    id: "clacker-clavinet",
    label: "Clacker Clavinet",
    url: "/worlds/studio-404/props/band-kit/clacker-bench-clavinet.glb",
    scaleByCaretakerRatio: true,
    pos25x: [-2.12, 0.0, 2.15],
    pos1x: [2.8, 0.0, 2.38],
    yaw: 3.79,
  },
  {
    id: "fuzz-amp",
    label: "Fuzz Tube Amp",
    url: "/worlds/studio-404/props/band-kit/fuzz-tube-amp.glb",
    scaleByCaretakerRatio: true,
    pos25x: [2.72, 0.0, 1.35],
    pos1x: [2.6, 0.0, 1.9],
    yaw: -0.45,
  },
  {
    id: "fuzz-guitar",
    label: "Fuzz Yardstick Guitar",
    url: "/worlds/studio-404/props/band-kit/fuzz-yardstick-guitar.glb",
    scaleByCaretakerRatio: true,
    pos25x: [2.52, 0.0, 1.85],
    pos1x: [2.45, 0.0, 2.2],
    yaw: -0.35,
  },
  {
    id: "milk-crate",
    label: "Smashed Milk Crate",
    url: "/worlds/studio-404/props/band-kit/milk-crate-smashed.glb",
    scaleByCaretakerRatio: true,
    pos25x: [1.15, 0.0, 2.05],
    pos1x: [0.95, 0.0, 3.6],
    yaw: 0.3,
  },
];
