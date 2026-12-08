/**
 * Unified Data-Driven Three.js Bible Atlas, World Maps, Log Farmhouse Porch,
 * Old MacDonald Farm Bible Stages, and Studio 404 Canon v3 Location Stages.
 *
 * Strictly honors Studio 404 Canon v3:
 *  - ZERO Persian rugs on Studio 404 floors (bare slate concrete / scarred hardwood + gaffer tape only)
 *  - LOC-06 (Golden Hall) is RETIRED (only LOC-01..05, LOC-07..11 exist)
 */
import * as THREE from "three";
import { hasGltfFailed, loadCachedGltf } from "../actors/actorShared.ts";
import type { SurfaceSample } from "../stageSurface.ts";
import { createSoftGlowTexture } from "../stageTextures.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { WorldMapDiorama3D } from "./worldMapDiorama3D.ts";

export type BibleWorldId =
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

type FloorStyle = "cedar-porch" | "winter-boardwalk" | "map-cedar" | "studio-concrete" | "studio-hardwood";

interface BibleWorldConfig {
  readonly id: BibleWorldId;
  readonly name: string;
  readonly plateUrl: string;
  /** Optional looping living multiplane backdrop video (`DynamiCrafter` / `AnimateDiff`, `S-37` Req 3). */
  readonly livingPlateVideoUrl?: string;
  readonly family: "map" | "farm" | "studio404";
  readonly floorStyle: FloorStyle;
  readonly snowFlurries: boolean;
  readonly spotColor: string;
  readonly accentColor: string;
  readonly mapBeacons?: readonly { readonly label: string; readonly u: number; readonly v: number; readonly color: string }[];
  readonly deckBounds?: { readonly halfW: number; readonly minZ: number; readonly maxZ: number; readonly stepMaxZ?: number };
  readonly hasRiser?: boolean;
  readonly feature:
    | "farm-map"
    | "s404-map"
    | "farmhouse-porch"
    | "hay-pasture"
    | "cow-pasture"
    | "bell-pavilion"
    | "baking-cottage"
    | "playground"
    | "pond-bridge"
    | "pig-pen"
    | "horse-stable"
    | "control-booth"
    | "crt-riser"
    | "workbench"
    | "auditorium"
    | "club-404"
    | "spark-pit"
    | "quiet-box"
    | "deep-stacks";
}

const FARM_MAP_BEACONS: readonly { label: string; u: number; v: number; color: string }[] = [
  { label: "01 Farmhouse Porch", u: -0.37, v: 0.25, color: "#ffcf78" },
  { label: "02 Barn Threshold", u: -0.04, v: 0.16, color: "#ff9b70" },
  { label: "03 Frosty Furrows", u: 0.34, v: 0.11, color: "#ffd98c" },
  { label: "04 Kitchen Hearth", u: -0.34, v: 0.22, color: "#ffae62" },
  { label: "05 Oak Cow Pasture", u: 0.13, v: 0.12, color: "#bfe89c" },
  { label: "06 Hilltop Bell", u: 0.25, v: 0.34, color: "#ffe880" },
  { label: "07 Hayfield", u: 0.22, v: 0.20, color: "#f2c86b" },
  { label: "08 Baking Cottage", u: 0.42, v: 0.14, color: "#ffba78" },
  { label: "09 Farm School", u: -0.33, v: -0.02, color: "#ff7d6b" },
  { label: "10 Playground", u: -0.17, v: -0.04, color: "#9ee6ff" },
  { label: "11 Sports Lawn", u: -0.06, v: -0.11, color: "#a4f0c4" },
  { label: "12 Veg Garden", u: 0.19, v: -0.10, color: "#96de7c" },
  { label: "13 Chicken Coop", u: 0.39, v: -0.07, color: "#ffdc88" },
  { label: "14 Duck Pond", u: -0.26, v: -0.34, color: "#80d4ff" },
  { label: "15 Pig Pen Yard", u: 0.01, v: -0.27, color: "#f5a7b8" },
  { label: "16 Horse Stable", u: 0.33, v: -0.29, color: "#ffb86c" },
];

/** Canon v3: 10 real Studio 404 locations (LOC-06 retired & omitted). */
const S404_MAP_BEACONS: readonly { label: string; u: number; v: number; color: string }[] = [
  { label: "LOC-01 Main Stage", u: 0.0, v: 0.04, color: "#ffcf7d" },
  { label: "LOC-02 Control Booth", u: -0.33, v: -0.08, color: "#ff7e66" },
  { label: "LOC-03 CRT Riser", u: 0.0, v: 0.24, color: "#68f0e4" },
  { label: "LOC-04 Workbench", u: 0.34, v: -0.24, color: "#ffbe6b" },
  { label: "LOC-05 Doors", u: 0.0, v: -0.36, color: "#ffd87a" },
  { label: "LOC-07 Club 404", u: 0.34, v: 0.15, color: "#ffab62" },
  { label: "LOC-08 Spark Pit", u: 0.36, v: -0.14, color: "#72f592" },
  { label: "LOC-09 Quiet Box", u: -0.33, v: 0.26, color: "#8cb4ff" },
  { label: "LOC-10 Makers Bridge", u: 0.33, v: 0.31, color: "#e5c27c" },
  { label: "LOC-11 Deep Stacks", u: -0.01, v: 0.34, color: "#b6d4e8" },
];

export const BIBLE_WORLD_CONFIGS: Readonly<Record<BibleWorldId, BibleWorldConfig>> = {
  "farm-world-map": {
    id: "farm-world-map",
    name: "Old MacDonald 3D Valley Map",
    plateUrl: "/cast/sets/bible-worlds/farm-world-map.webp",
    family: "map",
    floorStyle: "map-cedar",
    snowFlurries: true,
    spotColor: "#ffe6b3",
    accentColor: "#e6a84c",
    mapBeacons: FARM_MAP_BEACONS,
    feature: "farm-map",
  },
  "s404-habitat-map": {
    id: "s404-habitat-map",
    name: "Studio 404 Roofless Diorama Map",
    plateUrl: "/cast/sets/bible-worlds/s404-habitat-map.webp",
    family: "map",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#ffd28a",
    accentColor: "#e2b86d",
    mapBeacons: S404_MAP_BEACONS,
    feature: "s404-map",
  },
  "farmhouse-porch": {
    id: "farmhouse-porch",
    name: "Zone 01 · Log Farmhouse Front Porch",
    plateUrl: "/cast/sets/bible-worlds/farmhouse-porch.webp",
    family: "farm",
    floorStyle: "cedar-porch",
    snowFlurries: true,
    spotColor: "#ffdda0",
    accentColor: "#d97a41",
    deckBounds: { halfW: 3.9, minZ: -2.1, maxZ: 1.45, stepMaxZ: 1.85 },
    feature: "farmhouse-porch",
  },
  "frosty-fields": {
    id: "frosty-fields",
    name: "Zones 03/07 · Frosty Furrows & Hayfield",
    plateUrl: "/cast/sets/bible-worlds/frosty-fields.webp",
    family: "farm",
    floorStyle: "winter-boardwalk",
    snowFlurries: true,
    spotColor: "#ffe8bc",
    accentColor: "#dfb349",
    feature: "hay-pasture",
  },
  "oak-cow-pasture": {
    id: "oak-cow-pasture",
    name: "Zone 05 · Winter Oak Pasture",
    plateUrl: "/cast/sets/bible-worlds/oak-cow-pasture.webp",
    family: "farm",
    floorStyle: "winter-boardwalk",
    snowFlurries: true,
    spotColor: "#ffe4b2",
    accentColor: "#b88754",
    feature: "cow-pasture",
  },
  "hilltop-bell-pavilion": {
    id: "hilltop-bell-pavilion",
    name: "Zone 06 · Hilltop Bell Pavilion",
    plateUrl: "/cast/sets/bible-worlds/hilltop-bell-pavilion.webp",
    family: "farm",
    floorStyle: "cedar-porch",
    snowFlurries: true,
    spotColor: "#ffebb8",
    accentColor: "#e6b44c",
    deckBounds: { halfW: 3.55, minZ: -2.05, maxZ: 1.35, stepMaxZ: 1.72 },
    feature: "bell-pavilion",
  },
  "baking-cottage": {
    id: "baking-cottage",
    name: "Zone 08 · Gingerbread Baking Cottage Porch",
    plateUrl: "/cast/sets/bible-worlds/baking-cottage.webp",
    family: "farm",
    floorStyle: "cedar-porch",
    snowFlurries: true,
    spotColor: "#ffd994",
    accentColor: "#d67a44",
    deckBounds: { halfW: 3.7, minZ: -2.1, maxZ: 1.45, stepMaxZ: 1.82 },
    feature: "baking-cottage",
  },
  "school-playground": {
    id: "school-playground",
    name: "Zones 10–11 · Farm School Playground & Lawn",
    plateUrl: "/cast/sets/bible-worlds/school-playground.webp",
    family: "farm",
    floorStyle: "winter-boardwalk",
    snowFlurries: true,
    spotColor: "#ffe8ba",
    accentColor: "#d94e4e",
    feature: "playground",
  },
  "duck-pond-bridge": {
    id: "duck-pond-bridge",
    name: "Zone 14 · Duck Pond Bank & Arched Bridge",
    plateUrl: "/cast/sets/bible-worlds/duck-pond-bridge.webp",
    family: "farm",
    floorStyle: "cedar-porch",
    snowFlurries: true,
    spotColor: "#ffe4ad",
    accentColor: "#79b9e6",
    deckBounds: { halfW: 4.15, minZ: -2.1, maxZ: 1.55, stepMaxZ: 1.85 },
    feature: "pond-bridge",
  },
  "pig-pen-yard": {
    id: "pig-pen-yard",
    name: "Zone 15 · Sam's Shelter & Farm Road",
    plateUrl: "/cast/sets/bible-worlds/pig-pen-yard.webp",
    family: "farm",
    floorStyle: "winter-boardwalk",
    snowFlurries: true,
    spotColor: "#ffe0a8",
    accentColor: "#c9854c",
    feature: "pig-pen",
  },
  "horse-stable-corral": {
    id: "horse-stable-corral",
    name: "Zone 16 · Rusty's Timber Stable & Corral",
    plateUrl: "/cast/sets/bible-worlds/horse-stable-corral.webp",
    family: "farm",
    floorStyle: "winter-boardwalk",
    snowFlurries: true,
    spotColor: "#ffdda2",
    accentColor: "#b8463a",
    feature: "horse-stable",
  },
  "s404-control-booth": {
    id: "s404-control-booth",
    name: "LOC-02 · Control Booth & Patch Corner",
    plateUrl: "/cast/sets/bible-worlds/s404-control-booth.webp",
    family: "studio404",
    floorStyle: "studio-hardwood",
    snowFlurries: false,
    spotColor: "#ffca80",
    accentColor: "#e85d4a",
    feature: "control-booth",
  },
  "s404-crt-riser": {
    id: "s404-crt-riser",
    name: "LOC-03 · Rear CRT Wall & Click's Riser",
    plateUrl: "/cast/sets/bible-worlds/s404-crt-riser.webp",
    family: "studio404",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#ffd694",
    accentColor: "#5ce6d8",
    hasRiser: true,
    feature: "crt-riser",
  },
  "s404-workbench": {
    id: "s404-workbench",
    name: "LOC-04 · Caretaker Workbench & AV Cart",
    plateUrl: "/cast/sets/bible-worlds/s404-workbench.webp",
    family: "studio404",
    floorStyle: "studio-hardwood",
    snowFlurries: false,
    spotColor: "#ffc978",
    accentColor: "#d8a45e",
    feature: "workbench",
  },
  "s404-auditorium": {
    id: "s404-auditorium",
    name: "LOC-05 · Auditorium Doors & Golden Nightlight",
    plateUrl: "/cast/sets/bible-worlds/s404-auditorium.webp",
    family: "studio404",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#ffd480",
    accentColor: "#e6b45a",
    feature: "auditorium",
  },
  "s404-club": {
    id: "s404-club",
    name: "LOC-07 · Club 404 Road-Case Sanctuary",
    plateUrl: "/cast/sets/bible-worlds/s404-club.webp",
    family: "studio404",
    floorStyle: "studio-hardwood",
    snowFlurries: false,
    spotColor: "#ffce7a",
    accentColor: "#f0a84c",
    feature: "club-404",
  },
  "s404-spark-pit": {
    id: "s404-spark-pit",
    name: "LOC-08 · The Spark Pit Under-Bench Lab",
    plateUrl: "/cast/sets/bible-worlds/s404-spark-pit.webp",
    family: "studio404",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#a8f29e",
    accentColor: "#5ce67e",
    feature: "spark-pit",
  },
  "s404-quiet-box": {
    id: "s404-quiet-box",
    name: "LOC-09 · The Quiet Box Gobo Booth",
    plateUrl: "/cast/sets/bible-worlds/s404-quiet-box.webp",
    family: "studio404",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#ffe0a3",
    accentColor: "#6f8db8",
    feature: "quiet-box",
  },
  "s404-deep-stacks": {
    id: "s404-deep-stacks",
    name: "LOC-11 · Deep Archive Stacks & Pneumatic Tubes",
    plateUrl: "/cast/sets/bible-worlds/s404-deep-stacks.webp",
    family: "studio404",
    floorStyle: "studio-concrete",
    snowFlurries: false,
    spotColor: "#ffda96",
    accentColor: "#c99b56",
    feature: "deep-stacks",
  },
};

export function isBibleWorldId(id: StageWorldId): id is BibleWorldId {
  return Object.prototype.hasOwnProperty.call(BIBLE_WORLD_CONFIGS, id);
}

/** Calibrated grounder for every Bible Atlas stage so performers stand, walk, dance, and jump cleanly. */
export function bibleAtlasSurface(worldId: BibleWorldId, x: number, z: number): SurfaceSample {
  const cfg = BIBLE_WORLD_CONFIGS[worldId];
  if (cfg.hasRiser) {
    if (Math.abs(x) <= 2.75 && z >= -2.05 && z <= -0.72) {
      return { y: 0.28, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "riser" };
    }
    return { y: 0.0, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "floor" };
  }
  if (cfg.deckBounds) {
    const { halfW, minZ, maxZ, stepMaxZ } = cfg.deckBounds;
    if (Math.abs(x) <= halfW && z >= minZ && z <= maxZ) {
      return { y: 0.0, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "floor" };
    }
    if (stepMaxZ && Math.abs(x) <= halfW * 0.62 && z > maxZ && z <= stepMaxZ) {
      return { y: -0.06, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "floor" };
    }
    return { y: -0.12, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "floor" };
  }
  return { y: 0.0, normalX: 0, normalY: 1, normalZ: 0, surfaceId: "floor" };
}

function makePlankFloorTexture(baseHex: string, seamRgb: string, planks = 8, gafferMarks = false): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  const ph = 512 / planks;
  let seed = 40477;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    ctx.fillStyle = p % 2 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.04)";
    ctx.fillRect(0, y0 + 2, 512, ph - 4);
    ctx.strokeStyle = seamRgb;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(512, y0);
    ctx.stroke();

    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 1.2;
    for (let g = 0; g < 8; g++) {
      const gy = y0 + 6 + rand() * (ph - 12);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (rand() - 0.5) * 4, 340, gy + (rand() - 0.5) * 4, 512, gy);
      ctx.stroke();
    }
  }

  if (gafferMarks) {
    // Crisp yellow broadcast gaffer L-marks on bare Studio 404 stage floor (ZERO Persian rugs)
    ctx.fillStyle = "#e6c34c";
    for (const [mx, my] of [[128, 170], [384, 170], [256, 330]] as const) {
      ctx.fillRect(mx - 16, my - 3, 32, 6);
      ctx.fillRect(mx - 3, my - 14, 6, 28);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function makeConcreteStageTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#262a2f";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 19940;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.8 + rand() * 2.4;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(x, y, r, r);
  }
  ctx.strokeStyle = "rgba(18, 20, 24, 0.5)";
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 508, 508);

  // Subtle yellow gaffer spike tape
  ctx.fillStyle = "rgba(232, 195, 76, 0.88)";
  ctx.fillRect(110, 250, 28, 5);
  ctx.fillRect(374, 250, 28, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  return tex;
}

function makeWoolSnowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#f2f6fc";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 40499;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = i % 3 === 0 ? "rgba(206, 222, 240, 0.24)" : "rgba(255, 253, 250, 0.35)";
    ctx.beginPath();
    ctx.arc(rand() * 512, rand() * 512, 0.8 + rand() * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 8);
  return tex;
}

function makeLabelPlaqueTexture(title: string, subtitle: string, bgHex: string, fgHex: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = fgHex;
  ctx.font = "bold 38px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 256, 48);
  ctx.font = "600 22px sans-serif";
  ctx.globalAlpha = 0.85;
  ctx.fillText(subtitle, 256, 88);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface BibleLandmarkSpec {
  readonly id: string;
  readonly url: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetHeight: number;
  readonly rotY: number;
}

const BIBLE_WORLD_LANDMARKS: Partial<Record<BibleWorldId, readonly BibleLandmarkSpec[]>> = {
  "farmhouse-porch": [
    { id: "log-farmhouse", url: "/worlds/winter-farm/log_farmhouse.glb", x: -4.45, y: -0.12, z: -3.25, targetHeight: 3.35, rotY: 0.34 },
    { id: "chubby-snowman", url: "/worlds/winter-farm/chubby_snowman.glb", x: 4.15, y: -0.12, z: -0.65, targetHeight: 1.22, rotY: -0.45 },
  ],
  "school-playground": [
    { id: "farm-school-barn", url: "/worlds/winter-farm/farm_school_barn.glb", x: -4.5, y: -0.12, z: -3.35, targetHeight: 3.55, rotY: 0.32 },
  ],
  "oak-cow-pasture": [
    { id: "main-red-barn", url: "/worlds/winter-farm/main_red_barn_silo.glb", x: 4.55, y: -0.12, z: -3.45, targetHeight: 3.85, rotY: -0.34 },
  ],
  "frosty-fields": [
    { id: "main-red-barn", url: "/worlds/winter-farm/main_red_barn_silo.glb", x: -4.6, y: -0.12, z: -3.55, targetHeight: 3.65, rotY: 0.32 },
    { id: "chubby-snowman", url: "/worlds/winter-farm/chubby_snowman.glb", x: 3.95, y: -0.12, z: -0.75, targetHeight: 1.2, rotY: -0.4 },
  ],
  "baking-cottage": [
    { id: "gingerbread-cottage", url: "/worlds/winter-farm/gingerbread_cottage.glb", x: 4.35, y: -0.12, z: -3.15, targetHeight: 3.25, rotY: -0.34 },
  ],
  "horse-stable-corral": [
    { id: "garlanded-stable", url: "/worlds/winter-farm/garlanded_stable.glb", x: -4.45, y: -0.12, z: -3.25, targetHeight: 3.35, rotY: 0.34 },
  ],
  "pig-pen-yard": [
    { id: "pig-shelter", url: "/worlds/winter-farm/pig_shelter.glb", x: 4.2, y: -0.12, z: -2.95, targetHeight: 2.55, rotY: -0.36 },
  ],
  "s404-auditorium": [
    { id: "toasty-guest", url: "/cast/props/toasty-guest-3d.glb", x: 3.55, y: 0.0, z: -0.95, targetHeight: 0.85, rotY: -0.42 },
    { id: "broadcast-mic", url: "/cast/props/studio404-broadcast-mic.glb", x: -2.85, y: 0.0, z: 0.45, targetHeight: 1.35, rotY: 0.25 },
  ],
  "s404-club": [
    { id: "toasty-guest", url: "/cast/props/toasty-guest-3d.glb", x: 3.55, y: 0.0, z: -0.95, targetHeight: 0.85, rotY: -0.42 },
    { id: "broadcast-mic", url: "/cast/props/studio404-broadcast-mic.glb", x: -2.85, y: 0.0, z: 0.45, targetHeight: 1.35, rotY: 0.25 },
  ],
};

export function isFarmWorldId(worldId?: string): boolean {
  if (!worldId) return false;
  if (worldId === "winter-farm" || worldId === "farm-world-map") return true;
  const cfg = BIBLE_WORLD_CONFIGS[worldId as BibleWorldId];
  return Boolean(cfg && cfg.family === "farm");
}

export class BibleAtlasWorld3D {
  readonly group = new THREE.Group();
  private readonly cfg: BibleWorldConfig;
  private readonly textures: THREE.Texture[] = [];
  private readonly beatHalos: { readonly mat: THREE.MeshBasicMaterial; readonly baseOpacity: number; readonly phase: number }[] = [];
  private readonly beatLights: { readonly light: THREE.PointLight; readonly baseIntensity: number }[] = [];
  private readonly snowSeeds: { x: number; y: number; z: number; speed: number; phase: number }[] = [];
  private readonly landmarkSpecs: readonly BibleLandmarkSpec[];
  private readonly landmarkAnchors = new Map<string, THREE.Group>();
  private readonly mountedLandmarks = new Set<string>();
  private snowPoints: THREE.Points | null = null;
  private bellPivot: THREE.Group | null = null;
  private swingPivot: THREE.Group | null = null;
  private scopeWave: THREE.Mesh | null = null;
  private onAirMat: THREE.MeshBasicMaterial | null = null;
  private doorBeamMat: THREE.MeshBasicMaterial | null = null;
  private backdropMat: THREE.MeshBasicMaterial | null = null;
  private livingVideoEl: HTMLVideoElement | null = null;
  private mapDiorama: WorldMapDiorama3D | null = null;

  constructor(readonly worldId: BibleWorldId) {
    this.cfg = BIBLE_WORLD_CONFIGS[worldId];
    this.landmarkSpecs = BIBLE_WORLD_LANDMARKS[worldId] ?? [];
    this.group.name = `BibleAtlas:${this.cfg.name}`;

    const canLoadDomTex = typeof window !== "undefined" && typeof document !== "undefined";
    const loader = canLoadDomTex ? new THREE.TextureLoader() : null;
    const loadTex = (url: string): THREE.Texture | null => {
      if (!loader) return null;
      const t = loader.load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(t);
      return t;
    };

    const haloTex = createSoftGlowTexture("rgba(255, 242, 205, 0.92)", "rgba(255, 196, 108, 0.0)");
    if (haloTex) this.textures.push(haloTex);

    const addHalo = (size: number, color: string, baseOpacity: number, phase = 0): THREE.Mesh => {
      const mat = new THREE.MeshBasicMaterial({
        ...(haloTex ? { map: haloTex, alphaMap: haloTex } : {}),
        color,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      this.beatHalos.push({ mat, baseOpacity, phase });
      return new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    };

    if (this.cfg.family === "map") {
      this.buildInteractiveMapStage();
    } else {
      const plateTex = loadTex(this.cfg.plateUrl);
      this.buildLocationBackdrop(plateTex);
      this.buildFloorAndApron();
      this.buildFeatureProps(addHalo);
      for (const spec of this.landmarkSpecs) {
        const anchor = new THREE.Group();
        anchor.name = `bible-landmark:${spec.id}`;
        anchor.position.set(spec.x, spec.y, spec.z);
        anchor.rotation.y = spec.rotY;
        this.landmarkAnchors.set(spec.id, anchor);
        this.group.add(anchor);
      }
      this.syncLandmarks();
    }
    if (this.cfg.snowFlurries) {
      this.buildSnowFlurries();
    }
  }

  private buildLocationBackdrop(plateTex: THREE.Texture | null): void {
    // 16:9 stage backdrop plane calibrated for wide, two-shot, closeup & low-angle camera orbits
    const mat = new THREE.MeshBasicMaterial({
      ...(plateTex ? { map: plateTex } : {}),
      color: plateTex ? 0xffffff : this.cfg.family === "farm" ? 0xd9e8f5 : 0x262120,
      fog: false,
      toneMapped: false,
    });
    this.backdropMat = mat;
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(29.5, 16.59), mat);
    backdrop.position.set(0, 2.55, -10.8);
    this.group.add(backdrop);
    if (this.cfg.livingPlateVideoUrl) {
      this.mountLivingBackdropVideo(this.cfg.livingPlateVideoUrl);
    }
  }

  /** Optional runtime living multiplane backdrop loop (`S-37` Req 3 — zero core bundle bloat). */
  mountLivingBackdropVideo(videoUrl: string): void {
    if (!this.backdropMat || typeof document === "undefined") return;
    if (this.livingVideoEl) {
      this.livingVideoEl.pause();
      this.livingVideoEl.src = "";
      this.livingVideoEl = null;
    }
    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.src = videoUrl;
    v.oncanplay = () => {
      if (!this.backdropMat || this.livingVideoEl !== v) return;
      const vTex = new THREE.VideoTexture(v);
      vTex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(vTex);
      this.backdropMat.map = vTex;
      this.backdropMat.color.setHex(0xffffff);
      this.backdropMat.needsUpdate = true;
      void v.play().catch(() => {});
    };
    this.livingVideoEl = v;
  }

  private buildInteractiveMapStage(): void {
    const isFarm = this.cfg.feature === "farm-map";
    // Seamless 360-degree cyclorama drum so diagonal eye-level / dolly orbits never clip off a flat edge
    const surround = isFarm
      ? new THREE.Mesh(
          new THREE.PlaneGeometry(42, 24),
          new THREE.MeshBasicMaterial({ color: "#5b89b8", fog: false, toneMapped: false }),
        )
      : new THREE.Mesh(
          new THREE.CylinderGeometry(26, 26, 22, 36, 1, true),
          new THREE.MeshBasicMaterial({ color: "#0e0c0d", side: THREE.BackSide, fog: false, toneMapped: false }),
        );
    surround.position.set(0, isFarm ? 3.2 : 5.5, isFarm ? -14.5 : 0);
    this.group.add(surround);

    // Genuine horizontal 3D tabletop World Map Diorama (`MAP-404` / `MAP-FARM`, `S-40`)
    const diorama = new WorldMapDiorama3D(isFarm ? "farm-map" : "s404-map");
    this.mapDiorama = diorama;
    this.group.add(diorama.group);
  }

  private buildFloorAndApron(): void {
    const style = this.cfg.floorStyle;
    const snowDriftMat = new THREE.MeshStandardMaterial({ color: "#f6f9fe", roughness: 0.92, metalness: 0.0 });

    if (this.cfg.family === "farm" || style === "map-cedar") {
      const snowTex = makeWoolSnowTexture();
      if (snowTex) this.textures.push(snowTex);
      const groundMat = new THREE.MeshStandardMaterial({
        color: "#f3f7fc",
        ...(snowTex ? { map: snowTex, bumpMap: snowTex, bumpScale: 0.01 } : {}),
        roughness: 0.9,
      });
      const ground = new THREE.Mesh(new THREE.CircleGeometry(22, 48), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = this.cfg.deckBounds ? -0.14 : -0.005;
      ground.receiveShadow = true;
      this.group.add(ground);
    } else {
      // Studio 404 bare slate concrete / dark hardwood sub-floor (ZERO Persian rugs!)
      const concreteTex = makeConcreteStageTexture();
      if (concreteTex) this.textures.push(concreteTex);
      const studioFloorMat = new THREE.MeshStandardMaterial({
        color: "#2a2e33",
        ...(concreteTex ? { map: concreteTex, bumpMap: concreteTex, bumpScale: 0.008 } : {}),
        roughness: 0.84,
        metalness: 0.06,
      });
      const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 48), studioFloorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.004;
      floor.receiveShadow = true;
      this.group.add(floor);
    }

    if (style === "cedar-porch" || style === "map-cedar") {
      const cedarTex = makePlankFloorTexture("#b87c49", "rgba(92,52,24,0.55)", 8, false);
      if (cedarTex) this.textures.push(cedarTex);
      const deckMat = new THREE.MeshStandardMaterial({
        color: "#c58956",
        ...(cedarTex ? { map: cedarTex, bumpMap: cedarTex, bumpScale: 0.014 } : {}),
        roughness: 0.78,
        metalness: 0.02,
      });
      const trimMat = new THREE.MeshStandardMaterial({ color: "#7d4925", roughness: 0.82 });
      const b = this.cfg.deckBounds ?? { halfW: 4.6, minZ: -2.1, maxZ: 1.85 };
      const w = b.halfW * 2;
      const d = b.maxZ - b.minZ;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), deckMat);
      deck.position.set(0, -0.07, cz);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.group.add(deck);

      if (b.stepMaxZ) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.08, b.stepMaxZ - b.maxZ), trimMat);
        step.position.set(0, -0.1, (b.maxZ + b.stepMaxZ) * 0.5);
        step.castShadow = true;
        step.receiveShadow = true;
        this.group.add(step);

        for (const sx of [-b.halfW + 0.45, b.halfW - 0.45]) {
          const drift = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), snowDriftMat);
          drift.scale.set(1.0, 0.18, 0.55);
          drift.position.set(sx, -0.1, b.maxZ + 0.05);
          drift.receiveShadow = true;
          this.group.add(drift);
        }
      }
    } else if (style === "winter-boardwalk") {
      const cedarTex = makePlankFloorTexture("#b68152", "rgba(92,56,28,0.5)", 6, false);
      if (cedarTex) this.textures.push(cedarTex);
      const walkMat = new THREE.MeshStandardMaterial({
        color: "#c79464",
        ...(cedarTex ? { map: cedarTex } : {}),
        roughness: 0.82,
      });
      const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.04, 3.6), walkMat);
      boardwalk.position.set(0, -0.02, -0.15);
      boardwalk.receiveShadow = true;
      this.group.add(boardwalk);
    } else if (style === "studio-hardwood") {
      // Scarred dark broadcast hardwood deck with yellow gaffer marks (ZERO Persian rugs)
      const hwTex = makePlankFloorTexture("#4f3829", "rgba(24,16,10,0.65)", 10, true);
      if (hwTex) this.textures.push(hwTex);
      const hwMat = new THREE.MeshStandardMaterial({
        color: "#694a36",
        ...(hwTex ? { map: hwTex, bumpMap: hwTex, bumpScale: 0.01 } : {}),
        roughness: 0.74,
        metalness: 0.04,
      });
      const stageApron = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.04, 4.2), hwMat);
      stageApron.position.set(0, -0.02, -0.15);
      stageApron.receiveShadow = true;
      this.group.add(stageApron);
    }

    if (style === "map-cedar" || this.cfg.feature === "s404-map") {
      const isFarm = this.cfg.feature === "farm-map";
      const plaqueTex = makeLabelPlaqueTexture(
        isFarm ? "OLD MACDONALD WORLD" : "STUDIO 404 HABITAT",
        isFarm ? "16 CANONICAL WINTER ZONES" : "10 CANONICAL LOCATIONS · ZERO RUGS",
        isFarm ? "#5e361c" : "#1c1e22",
        isFarm ? "#ffdf9c" : "#e3bd7f",
      );
      if (plaqueTex) this.textures.push(plaqueTex);
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 0.52),
        new THREE.MeshStandardMaterial({
          ...(plaqueTex ? { map: plaqueTex } : {}),
          color: plaqueTex ? 0xffffff : 0x7d4925,
          roughness: 0.55,
        }),
      );
      plaque.position.set(0, 0.01, 1.56);
      plaque.rotation.x = -Math.PI / 2 + 0.16;
      this.group.add(plaque);
    }
  }

  private buildFeatureProps(
    addHalo: (size: number, color: string, baseOpacity: number, phase?: number) => THREE.Mesh,
  ): void {
    const cedarMat = new THREE.MeshStandardMaterial({ color: "#8a522b", roughness: 0.8 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: "#282b30", metalness: 0.65, roughness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: "#d6a44e", metalness: 0.78, roughness: 0.28 });
    const hayMat = new THREE.MeshStandardMaterial({ color: "#dfb349", roughness: 0.92 });
    const snowMat = new THREE.MeshStandardMaterial({ color: "#f6f9fe", roughness: 0.92 });

    const addLantern = (x: number, y: number, z: number, color = "#ffd07a", radius = 0.85, intensity = 1.45) => {
      const globe = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 10),
        new THREE.MeshBasicMaterial({ color, toneMapped: false }),
      );
      globe.position.set(x, y, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 8), darkSteelMat);
      cap.position.set(x, y + 0.11, z);
      const halo = addHalo(radius, color, 0.36, Math.abs(x));
      halo.position.set(x, y, z + 0.08);
      const pt = new THREE.PointLight(color, intensity, 6.2, 1.5);
      pt.position.set(x, y, z + 0.2);
      this.beatLights.push({ light: pt, baseIntensity: intensity });
      this.group.add(globe, cap, halo, pt);
    };

    const addFenceWing = (x: number, z: number, yaw: number) => {
      const f = new THREE.Group();
      f.position.set(x, 0, z);
      f.rotation.y = yaw;
      for (const px of [-0.62, 0.62]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.1), cedarMat);
        post.position.set(px, 0.39, 0);
        post.castShadow = true;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), snowMat);
        cap.scale.set(1, 0.52, 1);
        cap.position.set(px, 0.79, 0);
        f.add(post, cap);
      }
      for (const ry of [0.28, 0.56]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.07, 0.048), cedarMat);
        rail.position.set(0, ry, 0);
        rail.castShadow = true;
        f.add(rail);
      }
      this.group.add(f);
    };

    const addHayBale = (x: number, y: number, z: number, yaw: number) => {
      const bale = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.48), hayMat);
      bale.position.set(x, y + 0.21, z);
      bale.rotation.y = yaw;
      bale.castShadow = true;
      bale.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.46), snowMat);
      cap.position.set(x, y + 0.43, z);
      cap.rotation.y = yaw;
      this.group.add(bale, cap);
    };

    switch (this.cfg.feature) {
      case "farmhouse-porch": {
        // Carved log porch pillars framing outer wings + overhead porch beam + hanging warm lantern
        for (const px of [-3.55, 3.55]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.15, 12), cedarMat);
          post.position.set(px, 1.575, 1.15);
          post.castShadow = true;
          this.group.add(post);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 0.22), cedarMat);
        beam.position.set(0, 3.12, 1.15);
        beam.castShadow = true;
        const snowEave = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.12, 0.28), snowMat);
        snowEave.position.set(0, 3.26, 1.15);
        this.group.add(beam, snowEave);
        addLantern(-2.85, 2.74, 1.15, "#ffd07a", 1.1, 1.6);
        addLantern(2.85, 2.74, 1.15, "#ffd07a", 1.1, 1.6);
        // Red mailbox at far stage-right snow yard
        const mPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), cedarMat);
        mPost.position.set(4.15, 0.3, 0.8);
        const mBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.38), new THREE.MeshStandardMaterial({ color: "#c9322c", roughness: 0.5 }));
        mBox.position.set(4.15, 0.78, 0.8);
        mBox.castShadow = true;
        this.group.add(mPost, mBox);
        break;
      }
      case "bell-pavilion": {
        // Open timber cupola posts + overhead tie-beam + swinging beat-synced brass farm bell
        for (const [px, pz] of [[-3.25, -1.65], [3.25, -1.65], [-3.25, 1.15], [3.25, 1.15]] as const) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.1, 0.16), cedarMat);
          post.position.set(px, 1.55, pz);
          post.castShadow = true;
          this.group.add(post);
        }
        const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.18, 0.18), cedarMat);
        ridgeBeam.position.set(0, 3.12, -0.25);
        ridgeBeam.castShadow = true;
        this.group.add(ridgeBeam);

        const pivot = new THREE.Group();
        pivot.position.set(0, 3.04, -0.25);
        const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.32, 0.38, 18), brassMat);
        bellBody.position.y = -0.26;
        bellBody.castShadow = true;
        const bellLip = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.038, 10, 22), brassMat);
        bellLip.rotation.x = Math.PI / 2;
        bellLip.position.y = -0.45;
        const bellHalo = addHalo(1.35, "#ffe494", 0.34, 0);
        bellHalo.position.set(0, -0.28, 0.15);
        pivot.add(bellBody, bellLip, bellHalo);
        this.bellPivot = pivot;
        this.group.add(pivot);
        break;
      }
      case "baking-cottage": {
        const cinnamonMat = new THREE.MeshStandardMaterial({ color: "#8c4b28", roughness: 0.76 });
        for (const side of [-1, 1] as const) {
          for (const rz of [-1.6, 1.25]) {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.82, 10), cinnamonMat);
            p.position.set(side * 3.48, 0.41, rz);
            p.castShadow = true;
            this.group.add(p);
          }
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 2.95), cinnamonMat);
          rail.position.set(side * 3.48, 0.76, -0.18);
          this.group.add(rail);
        }
        addLantern(-2.95, 2.55, 0.75, "#ffcf78", 1.05, 1.65);
        addLantern(2.95, 2.55, 0.75, "#ffcf78", 1.05, 1.65);
        break;
      }
      case "playground": {
        addFenceWing(-3.85, -1.35, 0.25);
        addFenceWing(3.85, -1.35, -0.25);
        // Miniature A-frame swing set tucked neatly on far left wing
        const frame = new THREE.Group();
        frame.position.set(-4.05, 0, 0.15);
        frame.rotation.y = 0.35;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.45, 10), cedarMat);
        bar.rotation.z = Math.PI / 2;
        bar.position.y = 1.42;
        frame.add(bar);
        for (const lx of [-0.66, 0.66]) {
          for (const sgn of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.54, 8), cedarMat);
            leg.position.set(lx, 0.72, sgn * 0.28);
            leg.rotation.x = sgn * -0.34;
            leg.castShadow = true;
            frame.add(leg);
          }
        }
        const swing = new THREE.Group();
        swing.position.set(0, 1.42, 0);
        for (const sx of [-0.22, 0.22]) {
          const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.96, 6), brassMat);
          rope.position.set(sx, -0.48, 0);
          swing.add(rope);
        }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.045, 0.22), new THREE.MeshStandardMaterial({ color: "#d94e4e", roughness: 0.6 }));
        seat.position.set(0, -0.96, 0);
        swing.add(seat);
        frame.add(swing);
        this.swingPivot = swing;
        this.group.add(frame);
        break;
      }
      case "pond-bridge": {
        addFenceWing(-3.85, -1.45, 0.22);
        addFenceWing(3.85, -1.45, -0.22);
        addLantern(-3.45, 1.25, 0.75, "#ffd584", 0.95, 1.45);
        addLantern(3.45, 1.25, 0.75, "#ffd584", 0.95, 1.45);
        break;
      }
      case "hay-pasture":
      case "cow-pasture":
      case "pig-pen":
      case "horse-stable": {
        addFenceWing(-3.85, -1.35, 0.26);
        addFenceWing(3.85, -1.35, -0.26);
        addHayBale(-3.55, 0, 0.35, 0.24);
        addHayBale(3.55, 0, 0.35, -0.22);
        addLantern(-3.35, 1.38, -1.25, "#ffd280", 0.9, 1.35);
        if (this.cfg.feature === "horse-stable" || this.cfg.feature === "cow-pasture") {
          const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 0.18, 12), brassMat);
          bell.position.set(3.45, 0.92, -1.25);
          this.group.add(bell);
        }
        break;
      }
      case "control-booth": {
        // 3D Glowing ON AIR lightbox upstage + TRS cable milk-crate framing at far stage-left
        const boxFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.44, 0.22), darkSteelMat);
        boxFrame.position.set(0, 2.95, -2.15);
        this.onAirMat = new THREE.MeshBasicMaterial({ color: "#ff5c48", toneMapped: false });
        const face = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.3), this.onAirMat);
        face.position.set(0, 2.95, -2.03);
        const onAirHalo = addHalo(1.85, "#ff6850", 0.35, 0);
        onAirHalo.position.set(0, 2.95, -1.96);
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.46), new THREE.MeshStandardMaterial({ color: "#3b526b", roughness: 0.75 }));
        crate.position.set(-3.75, 0.22, -0.6);
        crate.castShadow = true;
        this.group.add(boxFrame, face, onAirHalo, crate);
        break;
      }
      case "crt-riser": {
        // Click's weathered wooden drum riser at z = -1.38, top y = 0.28 + glowing CRT phosphor halos upstage
        const oakMat = new THREE.MeshStandardMaterial({ color: "#805936", roughness: 0.78 });
        const riser = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.28, 1.34), oakMat);
        riser.position.set(0, 0.14, -1.38);
        riser.castShadow = true;
        riser.receiveShadow = true;
        this.group.add(riser);
        for (const [cx, col, ph] of [[-2.4, "#5ce6d8", 0], [0, "#ffd28a", 1], [2.4, "#5ce6d8", 2]] as const) {
          const halo = addHalo(1.65, col, 0.28, ph);
          halo.position.set(cx, 1.85, -3.2);
          this.group.add(halo);
        }
        break;
      }
      case "workbench": {
        // Warm 2700K gooseneck lamp pool + steel rolling AV cart corner framing at far stage-right
        const cart = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.18, 0.62), darkSteelMat);
        cart.position.set(3.85, 0.59, -0.65);
        cart.castShadow = true;
        const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.28, 16), brassMat);
        lampShade.position.set(-3.45, 2.15, -0.95);
        lampShade.rotation.z = -0.35;
        const lampHalo = addHalo(1.6, "#ffc972", 0.36, 0);
        lampHalo.position.set(-3.3, 1.95, -0.95);
        const lampPt = new THREE.PointLight("#ffc266", 1.75, 6.8, 1.5);
        lampPt.position.set(-3.3, 1.9, -0.7);
        this.beatLights.push({ light: lampPt, baseIntensity: 1.75 });
        this.group.add(cart, lampShade, lampHalo, lampPt);
        break;
      }
      case "auditorium": {
        // Razor-sharp 1-inch golden doorway light shaft slicing across the bare concrete floor
        this.doorBeamMat = new THREE.MeshBasicMaterial({
          color: "#ffd682",
          transparent: true,
          opacity: 0.46,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          side: THREE.DoubleSide,
        });
        const floorStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 5.4), this.doorBeamMat);
        floorStripe.rotation.x = -Math.PI / 2;
        floorStripe.rotation.z = 0.08;
        floorStripe.position.set(0.1, 0.008, -0.15);
        const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 4.2), this.doorBeamMat);
        shaft.position.set(0.02, 2.05, -2.55);
        const doorHalo = addHalo(2.2, "#ffd98a", 0.32, 0);
        doorHalo.position.set(0, 1.45, -2.6);
        this.group.add(floorStripe, shaft, doorHalo);
        break;
      }
      case "club-404": {
        // U-stacked black aluminum-edged flight cases on wings + beat-twinkling Edison string bulbs
        for (const sx of [-3.85, 3.85]) {
          const fc1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.62, 0.72), darkSteelMat);
          fc1.position.set(sx, 0.31, -0.55);
          fc1.castShadow = true;
          const trim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.75), brassMat);
          trim.position.set(sx, 0.62, -0.55);
          this.group.add(fc1, trim);
        }
        const cord = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-4.2, 3.25, -1.2),
          new THREE.Vector3(-1.4, 2.82, -1.6),
          new THREE.Vector3(1.4, 2.88, -1.55),
          new THREE.Vector3(4.2, 3.28, -1.2),
        ]);
        this.group.add(new THREE.Mesh(new THREE.TubeGeometry(cord, 36, 0.014, 6, false), darkSteelMat));
        const bulbGeo = new THREE.SphereGeometry(0.045, 10, 8);
        const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffe19c", toneMapped: false });
        for (let i = 1; i < 14; i++) {
          const pt = cord.getPointAt(i / 14);
          const bulb = new THREE.Mesh(bulbGeo, bulbMat);
          bulb.position.set(pt.x, pt.y - 0.06, pt.z);
          const halo = addHalo(0.42, "#ffd078", 0.32, i * 0.7);
          halo.position.set(pt.x, pt.y - 0.06, pt.z + 0.05);
          this.group.add(bulb, halo);
        }
        break;
      }
      case "spark-pit": {
        // Parted olive drop-cloth wings + beat-oscillating green Tektronix oscilloscope glow
        const oliveMat = new THREE.MeshStandardMaterial({ color: "#4e5c3e", roughness: 0.92 });
        for (const sx of [-3.75, 3.75]) {
          const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 3.2, 12), oliveMat);
          drape.position.set(sx, 1.6, -1.1);
          drape.castShadow = true;
          this.group.add(drape);
        }
        const scopeBox = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.44), darkSteelMat);
        scopeBox.position.set(3.4, 0.95, -1.25);
        const scopeGlow = addHalo(1.35, "#64ff96", 0.4, 0);
        scopeGlow.position.set(3.4, 0.95, -0.96);
        const wave = new THREE.Mesh(
          new THREE.PlaneGeometry(0.42, 0.045),
          new THREE.MeshBasicMaterial({ color: "#78ff9e", toneMapped: false }),
        );
        wave.position.set(3.4, 0.95, -1.01);
        this.scopeWave = wave;
        this.group.add(scopeBox, scopeGlow, wave);
        break;
      }
      case "quiet-box": {
        // Quilted navy moving-blanket & acoustic gobo wings + tiny clip lamp halo
        const navyGoboMat = new THREE.MeshStandardMaterial({ color: "#27374d", roughness: 0.95 });
        for (const sx of [-3.6, 3.6]) {
          const gobo = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 1.65), navyGoboMat);
          gobo.position.set(sx, 1.375, -0.75);
          gobo.rotation.y = sx < 0 ? 0.24 : -0.24;
          gobo.castShadow = true;
          this.group.add(gobo);
        }
        addLantern(-3.15, 2.15, -0.55, "#ffe4ad", 0.85, 1.25);
        break;
      }
      case "deep-stacks": {
        // Dark steel rolling archive racks & oxidized brass pneumatic dispatch tubes on wings
        for (const sx of [-3.75, 3.75]) {
          const rack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 2.9, 1.65), darkSteelMat);
          rack.position.set(sx, 1.45, -0.85);
          rack.castShadow = true;
          const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 3.2, 12), brassMat);
          tube.position.set(sx * 0.86, 1.6, -1.55);
          this.group.add(rack, tube);
        }
        addLantern(-3.15, 2.45, -1.35, "#ffd88e", 0.95, 1.35);
        addLantern(3.15, 2.45, -1.35, "#ffd88e", 0.95, 1.35);
        break;
      }
      default:
        break;
    }
  }

  private buildSnowFlurries(): void {
    const count = 140;
    let seed = 70713;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s = {
        x: (rand() - 0.5) * 16.0,
        y: rand() * 6.8 + 0.2,
        z: (rand() - 0.5) * 10.0 - 1.5,
        speed: 0.35 + rand() * 0.65,
        phase: rand() * Math.PI * 2,
      };
      this.snowSeeds.push(s);
      positions[i * 3] = s.x;
      positions[i * 3 + 1] = s.y;
      positions[i * 3 + 2] = s.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: "#ffffff",
      size: 0.068,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.renderOrder = 480;
    this.group.add(this.snowPoints);
  }

  private syncLandmarks(): void {
    if (typeof window === "undefined" || this.mountedLandmarks.size === this.landmarkSpecs.length) return;
    for (const spec of this.landmarkSpecs) {
      if (this.mountedLandmarks.has(spec.id) || hasGltfFailed(spec.url)) continue;
      const gltf = loadCachedGltf(spec.url);
      if (!gltf) continue;
      const anchor = this.landmarkAnchors.get(spec.id);
      if (!anchor) continue;

      const clone = gltf.scene.clone(true);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const s = spec.targetHeight / Math.max(0.05, size.y);
        clone.scale.multiplyScalar(s);
        clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      }
      clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      anchor.add(clone);
      this.mountedLandmarks.add(spec.id);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  update(timeSec: number, voiceEnergy = 0, beat = 0): void {
    this.mapDiorama?.update(timeSec, voiceEnergy, beat);
    this.syncLandmarks();
    const energy = Math.max(0, Math.min(1, voiceEnergy));
    const beatWave = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);

    for (const h of this.beatHalos) {
      const pulse = 0.8 + 0.28 * Math.sin(beat * Math.PI * 2 - h.phase) * (0.45 + energy * 0.55);
      h.mat.opacity = h.baseOpacity * pulse;
    }
    for (const b of this.beatLights) {
      b.light.intensity = b.baseIntensity * (0.88 + 0.22 * beatWave + energy * 0.25);
    }

    if (this.bellPivot) {
      this.bellPivot.rotation.z = Math.sin(beat * Math.PI) * (0.12 + energy * 0.14);
    }
    if (this.swingPivot) {
      this.swingPivot.rotation.x = Math.sin(timeSec * 1.45) * 0.11;
    }
    if (this.scopeWave) {
      this.scopeWave.scale.y = 0.75 + 1.4 * Math.abs(Math.sin(timeSec * 14.0 + beat * 3.14)) * (0.4 + energy);
    }
    if (this.onAirMat) {
      const glow = 0.78 + 0.22 * beatWave + energy * 0.18;
      this.onAirMat.color.setRGB(1.0 * glow, 0.32 * glow, 0.24 * glow);
    }
    if (this.doorBeamMat) {
      this.doorBeamMat.opacity = 0.38 + 0.14 * beatWave + energy * 0.12;
    }

    if (this.snowPoints) {
      const posAttr = this.snowPoints.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < this.snowSeeds.length; i++) {
        const s = this.snowSeeds[i]!;
        const dy = 7.0 - ((s.y + timeSec * s.speed) % 7.2);
        const dx = s.x + Math.cos(timeSec * 0.7 + s.phase) * 0.28;
        posAttr.setXYZ(i, dx, dy, s.z);
      }
      posAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.mapDiorama) {
      this.mapDiorama.dispose();
      this.mapDiorama = null;
    }
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        if (obj.geometry && !obj.geometry.userData?.sharedGeometry) {
          geometries.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) materials.add(m);
      }
    });
    if (this.livingVideoEl) {
      this.livingVideoEl.pause();
      this.livingVideoEl.src = "";
      this.livingVideoEl = null;
    }
    this.group.removeFromParent();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
