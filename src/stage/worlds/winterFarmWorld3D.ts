/**
 * Canonical 16-Zone Old MacDonald Winter Farm 3D Diorama World (`winter-farm`).
 *
 * Every position, size, fence, gate, road, hill, pond, stream, bridge and forest band is read from
 * `public/worlds/winter-farm/farm-du-map.json` through `winterFarmWalkField.ts` (`1.00H = 100 DU = 1.8 m`):
 *  - 1.45H signboard mount, 1.35H doorway lintel, 1.15H cabin door, 0.55H fences/X-gates, 0.52H mailbox,
 *    0.48H picnic table, +0.45H arched bridge, +2.80H Bell Pavilion hill.
 *  - Zone 09 Farm School / Zone 04 Red Barn use a TRUE gambrel `ExtrudeGeometry` mass with conforming
 *    shingle + snow slabs: no box can poke through the roof.
 *  - Tier 1: hung matte `#9bc1e4` wool-felt sky cyclorama + 4 pinned cream wool clouds + ribbed felt hills.
 *  - Repeating painted craft sheets via `makeMatteCraftMaterial` (`roughness 1.0, metalness 0.0`, no ShaderMaterial).
 *  - Existing `.glb` landmarks mount over handcrafted fallbacks and replace them (fallback removed on load).
 */
import * as THREE from "three";
import { hasGltfFailed, loadCachedGltf } from "../actors/actorShared.ts";
import { createSoftGlowTexture } from "../stageTextures.ts";
import { makeMatteCraftMaterial } from "./craftSurfaceTextures.ts";
import {
  archedBridgeDeckHeight,
  BELL_HILL_CENTER_X,
  BELL_HILL_CENTER_Z,
  BELL_HILL_SUMMIT_Y,
  BRIDGE_CENTER_X,
  BRIDGE_CENTER_Z,
  BRIDGE_CROWN_Y,
  BRIDGE_HALF_SPAN_X,
  BRIDGE_HALF_WIDTH_Z,
  FARM_16_ZONES,
  FARM_DEFAULT_SPAWN,
  FARM_FENCE_RUNS,
  FARM_FOREST_BANDS,
  FARM_GATES,
  FARM_GROUND_CENTER_M,
  FARM_GROUND_SIZE_M,
  FARM_HEIGHTS_M,
  FARM_H_M,
  FARM_MAP,
  FARM_OBSTACLES,
  FARM_PATCHES,
  FARM_ROADS,
  FARM_STREAM_HALF_WIDTH,
  FARM_STREAM_POINTS,
  FARM_WALK_BOUNDS,
  isFarmBuildClear,
  isPointOnFrozenPondIce,
  POND_CENTER_X,
  POND_CENTER_Z,
  POND_FENCE_RX,
  POND_FENCE_RZ,
  POND_ICE_RX,
  POND_ICE_RZ,
  resolveFarmZoneAt,
  resolveWinterFarmWalkPosition,
  winterFarmSurface,
  winterFarmTerrainGroundHeight,
  winterFarmValleyHeight,
  type FarmObstacleCollider,
  type FarmSurfaceSample,
  type FarmWalkBounds,
  type FarmWalkResolution,
  type FarmZoneSummary,
} from "./winterFarmWalkField.ts";

export {
  FARM_16_ZONES,
  FARM_DEFAULT_SPAWN,
  FARM_FENCE_RUNS,
  FARM_GATES,
  FARM_HEIGHTS_M,
  FARM_H_M,
  FARM_OBSTACLES,
  FARM_WALK_BOUNDS,
  isPointOnFrozenPondIce,
  resolveFarmZoneAt,
  resolveWinterFarmWalkPosition,
  winterFarmSurface,
  winterFarmValleyHeight,
  type FarmObstacleCollider,
  type FarmSurfaceSample,
  type FarmWalkBounds,
  type FarmWalkResolution,
  type FarmZoneSummary,
};

export interface HeroLandmarkSpec {
  readonly id: string;
  readonly zoneNumber: number;
  readonly url: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetHeight: number;
  readonly rotY: number;
}

const lm = (
  id: string,
  zoneNumber: number,
  file: string,
  x: number,
  z: number,
  targetHeight: number,
  rotY = 0,
): HeroLandmarkSpec => ({
  id,
  zoneNumber,
  url: `/worlds/winter-farm/${file}`,
  x,
  y: winterFarmTerrainGroundHeight(x, z),
  z,
  targetHeight,
  rotY,
});

export const WINTER_FARM_LANDMARKS: readonly HeroLandmarkSpec[] = [
  lm("log-farmhouse", 1, "log_farmhouse.glb", -24.5, -14.5, 4.6),
  lm("main-red-barn-silo", 4, "main_red_barn_silo.glb", 0.2, -13.0, 7.4),
  lm("baking-cottage", 8, "gingerbread_cottage.glb", 30.8, -6.5, 4.2),
  lm("pig-shelter", 15, "pig_shelter.glb", 2.0, 13.8, 2.9),
  lm("horse-stable", 16, "garlanded_stable.glb", 22.5, 13.1, 3.9),
  lm("chubby-snowman", 1, "chubby_snowman.glb", -20.0, -8.4, 1.7, 0.5),
];

const GROUND_W = FARM_GROUND_SIZE_M[0];
const GROUND_D = FARM_GROUND_SIZE_M[1];
const GROUND_CX = FARM_GROUND_CENTER_M[0];
const GROUND_CZ = FARM_GROUND_CENTER_M[1];
const H = FARM_H_M;

function seededRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

// ── Procedural canvases (immediate fallbacks; painted sheets swap in when available) ──

function makeWoolSkyTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#8ab5de");
  grad.addColorStop(0.55, "#9bc1e4");
  grad.addColorStop(1, "#b4d2ec");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  const rand = seededRng(197901);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const len = 3 + rand() * 9;
    const ang = rand() * Math.PI;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.09)" : "rgba(92,132,175,0.08)";
    ctx.lineWidth = 0.8 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

function makeBirchBarkTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#f1ede4";
  ctx.fillRect(0, 0, 256, 512);
  const rand = seededRng(519404);
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(218, 210, 198, 0.35)" : "rgba(255, 253, 248, 0.32)";
    ctx.fillRect(rand() * 256, 0, 6 + rand() * 14, 512);
  }
  for (let i = 0; i < 150; i++) {
    const x = rand() * 230;
    const y = rand() * 504;
    ctx.fillStyle = i % 3 === 0 ? "rgba(56, 44, 36, 0.85)" : "rgba(78, 62, 50, 0.68)";
    ctx.beginPath();
    ctx.roundRect(x, y, 14 + rand() * 34, 2.2 + rand() * 3.8, 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeEtchedIceTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(256, 256, 22, 256, 256, 256);
  grad.addColorStop(0, "#b8daf2");
  grad.addColorStop(0.68, "#94c4e6");
  grad.addColorStop(1, "#d9ecfa");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
  ctx.lineWidth = 2.6;
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    ctx.ellipse(215 + k * 20, 245 + (k % 2) * 24, 96, 56, k * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Valley floor painted straight from the JSON (roads, patches, stream, pond): one seamless canvas. */
function makeValleyGroundTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 3072;
  const Hh = Math.round((W * GROUND_D) / GROUND_W);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = Hh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const sx = W / GROUND_W;
  const sz = Hh / GROUND_D;
  const toU = (x: number): number => (x - (GROUND_CX - GROUND_W / 2)) * sx;
  const toV = (z: number): number => (z - (GROUND_CZ - GROUND_D / 2)) * sz;

  ctx.fillStyle = "#f2f6fb";
  ctx.fillRect(0, 0, W, Hh);
  const rand = seededRng(40416);
  for (let i = 0; i < 26000; i++) {
    const r = 1.2 + rand() * 3.6;
    ctx.fillStyle = i % 3 === 0 ? "rgba(205, 219, 238, 0.22)" : "rgba(255, 253, 248, 0.34)";
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * Hh, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const poly = (pts: readonly (readonly [number, number])[], widthM: number, stroke: string): void => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = widthM * sx;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(toU(p[0]), toV(p[1]));
      else ctx.lineTo(toU(p[0]), toV(p[1]));
    });
    ctx.stroke();
    ctx.restore();
  };

  // Painted patches first (so roads cross them), then roads
  const drawPatch = (p: (typeof FARM_PATCHES)[number]): void => {
    ctx.save();
    ctx.translate(toU(p.center[0]), toV(p.center[1]));
    ctx.rotate(p.rot);
    ctx.fillStyle = p.fill;
    const w = p.w * sx;
    const d = p.d * sz;
    if (p.kind === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === "diamond") {
      const hh = (p.w / 2) * sx;
      ctx.beginPath();
      ctx.moveTo(0, -hh);
      ctx.lineTo(hh, 0);
      ctx.lineTo(0, hh);
      ctx.lineTo(-hh, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e8eff7";
      ctx.beginPath();
      ctx.moveTo(0, -hh * 0.66);
      ctx.lineTo(hh * 0.66, 0);
      ctx.lineTo(0, hh * 0.66);
      ctx.lineTo(-hh * 0.66, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -hh * 0.88);
      ctx.lineTo(hh * 0.88, 0);
      ctx.lineTo(0, hh * 0.88);
      ctx.lineTo(-hh * 0.88, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = "#cfb087";
      ctx.beginPath();
      ctx.arc(0, 0, 0.5 * sx, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect(-w / 2, -d / 2, w, d, 18);
      ctx.fill();
      if (p.id === "basketball-court") {
        ctx.strokeStyle = "#fffaf0";
        ctx.lineWidth = 5;
        ctx.strokeRect(-w / 2 + 12, -d / 2 + 12, w - 24, d - 24);
        ctx.strokeRect(-w / 2 + 12, -0.32 * d, 0.34 * w, 0.64 * d);
        ctx.beginPath();
        ctx.arc(-w / 2 + 12 + 0.34 * w, 0, 0.32 * d, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-w / 2 + 12, 0, 0.62 * d, -1.0, 1.0);
        ctx.stroke();
      } else if (p.id === "hayfield") {
        ctx.strokeStyle = "rgba(182, 134, 48, 0.45)";
        ctx.lineWidth = 3;
        for (let s = -w / 2 + 14; s < w / 2; s += 14) {
          ctx.beginPath();
          ctx.moveTo(s, -d / 2 + 8);
          ctx.lineTo(s, d / 2 - 8);
          ctx.stroke();
        }
      } else if (p.id === "furrows") {
        for (let row = -d / 2 + 14; row < d / 2 - 8; row += 0.42 * sz) {
          ctx.strokeStyle = "rgba(244, 248, 254, 0.72)";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(-w / 2 + 10, row);
          ctx.lineTo(w / 2 - 10, row);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };
  for (const p of FARM_PATCHES) {
    if (p.id === "pig-puddle") continue;
    drawPatch(p);
  }

  for (const r of FARM_ROADS) poly(r.points, r.widthM + 0.5, "rgba(222, 232, 245, 0.75)");
  for (const r of FARM_ROADS) poly(r.points, r.widthM, "#c99f6d");
  for (const r of FARM_ROADS) poly(r.points, r.widthM * 0.7, "#d7b282");
  for (let i = 0; i < 4200; i++) {
    const r = FARM_ROADS[i % FARM_ROADS.length]!;
    const k = Math.floor(rand() * (r.points.length - 1));
    const t = rand();
    const a = r.points[k]!;
    const b = r.points[k + 1]!;
    const wx = a[0] + (b[0] - a[0]) * t + (rand() - 0.5) * r.widthM * 0.9;
    const wz = a[1] + (b[1] - a[1]) * t + (rand() - 0.5) * r.widthM * 0.9;
    ctx.fillStyle = i % 2 === 0 ? "rgba(155, 110, 62, 0.3)" : "rgba(244, 224, 190, 0.34)";
    ctx.beginPath();
    ctx.arc(toU(wx), toV(wz), 1.4 + rand() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const puddle = FARM_PATCHES.find((p) => p.id === "pig-puddle");
  if (puddle) drawPatch(puddle);

  // Stream & pond basin
  poly(FARM_STREAM_POINTS, FARM_STREAM_HALF_WIDTH * 2 + 0.9, "#e6f0fa");
  poly(FARM_STREAM_POINTS, FARM_STREAM_HALF_WIDTH * 2, "#9cc9e8");
  poly(FARM_STREAM_POINTS, FARM_STREAM_HALF_WIDTH * 1.1, "#c5e2f5");
  ctx.fillStyle = "#e6f0fa";
  ctx.beginPath();
  ctx.ellipse(toU(POND_CENTER_X), toV(POND_CENTER_Z), (POND_ICE_RX + 0.5) * sx, (POND_ICE_RZ + 0.45) * sz, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9cc9e8";
  ctx.beginPath();
  ctx.ellipse(toU(POND_CENTER_X), toV(POND_CENTER_Z), POND_ICE_RX * sx, POND_ICE_RZ * sz, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

// ── Roof & hall builders (true extruded profiles; slabs conform to the exact slopes) ──

type Profile = readonly (readonly [number, number])[];

/** Gambrel eave->knee->ridge->knee->eave profile in (z, y), `D` deep, walls `wallH` high. */
export function gambrelProfile(D: number, wallH: number, kneeInset: number, kneeRise: number, ridgeRise: number): Profile {
  return [
    [-D / 2, wallH],
    [-D / 2 + kneeInset, wallH + kneeRise],
    [0, wallH + ridgeRise],
    [D / 2 - kneeInset, wallH + kneeRise],
    [D / 2, wallH],
  ];
}

export function gableProfile(D: number, wallH: number, rise: number): Profile {
  return [
    [-D / 2, wallH],
    [0, wallH + rise],
    [D / 2, wallH],
  ];
}

interface Mats {
  crimson: THREE.MeshStandardMaterial;
  crimsonRoof: THREE.MeshStandardMaterial;
  cedar: THREE.MeshStandardMaterial;
  cedarDark: THREE.MeshStandardMaterial;
  shingle: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  snow: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  pine: THREE.MeshStandardMaterial;
  pineDark: THREE.MeshStandardMaterial;
  oakA: THREE.MeshStandardMaterial;
  oakB: THREE.MeshStandardMaterial;
  oakC: THREE.MeshStandardMaterial;
  birch: THREE.MeshStandardMaterial;
  hay: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  ribbon: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshBasicMaterial;
  bulbGlow: THREE.MeshBasicMaterial;
}

/**
 * Build a roof shell: a solid extruded profile mass (gable-end colour) plus shingle slabs and snow slabs that
 * follow each profile segment exactly. The profile runs left eave -> ridge -> right eave in (z, y); the shell
 * extends along X for `W`.
 */
function buildRoofShell(profile: Profile, W: number, massMat: THREE.Material, shingleMat: THREE.Material, snowMat: THREE.Material, name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.userData.roofProfile = profile;

  const shape = new THREE.Shape();
  profile.forEach((p, i) => {
    if (i === 0) shape.moveTo(p[0], p[1]);
    else shape.lineTo(p[0], p[1]);
  });
  shape.closePath();
  const massGeo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, steps: 1 });
  massGeo.rotateY(-Math.PI / 2);
  massGeo.translate(W / 2, 0, 0);
  const mass = new THREE.Mesh(massGeo, massMat);
  mass.name = "GambrelMass";
  mass.castShadow = true;
  mass.receiveShadow = true;
  g.add(mass);

  const t = 0.16;
  const snowT = 0.2;
  const n = profile.length - 1;
  for (let i = 0; i < n; i++) {
    const a = profile[i]!;
    const b = profile[i + 1]!;
    let dz = b[0] - a[0];
    let dy = b[1] - a[1];
    const len = Math.hypot(dz, dy);
    dz /= len;
    dy /= len;
    const nz = -dy;
    const ny = dz;
    const overA = i === 0 ? 0.4 : 0.06;
    const overB = i === n - 1 ? 0.4 : 0.06;
    const az = a[0] - dz * overA;
    const ay = a[1] - dy * overA;
    const bz = b[0] + dz * overB;
    const by = b[1] + dy * overB;
    const slabLen = Math.hypot(bz - az, by - ay);
    const cz = (az + bz) / 2 + nz * (t / 2 + 0.015);
    const cy = (ay + by) / 2 + ny * (t / 2 + 0.015);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.7, t, slabLen), shingleMat);
    slab.name = "RoofSlab";
    slab.position.set(0, cy, cz);
    slab.rotation.x = Math.atan2(-dy, dz);
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    const insetA = i === 0 ? 0.32 : 0.0;
    const insetB = i === n - 1 ? 0.32 : 0.0;
    const sLen = len - insetA - insetB + (i === 0 ? 0 : 0.05) + (i === n - 1 ? 0 : 0.05);
    const mz = (a[0] + dz * insetA + b[0] - dz * insetB) / 2 + nz * (t + 0.03 + snowT / 2);
    const my = (a[1] + dy * insetA + b[1] - dy * insetB) / 2 + ny * (t + 0.03 + snowT / 2);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, snowT, Math.max(0.2, sLen)), snowMat);
    snow.name = "RoofSnow";
    snow.position.set(0, my, mz);
    snow.rotation.x = Math.atan2(-dy, dz);
    snow.receiveShadow = true;
    snow.castShadow = true;
    g.add(snow);
  }
  // Soft snow rolls along the ridge and knees
  for (let i = 1; i < profile.length - 1; i++) {
    const p = profile[i]!;
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, W + 0.5, 12), snowMat);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, p[1] + t + 0.12, p[0]);
    roll.castShadow = true;
    g.add(roll);
  }
  return g;
}

interface Hall {
  group: THREE.Group;
  ridgeY: number;
}

interface HallOpts {
  name: string;
  W: number;
  D: number;
  wallH: number;
  doorW: number;
  doorH: number;
  profile: Profile;
  wallMat: THREE.Material;
  openClassroom?: { floorMat: THREE.Material; backdrop: THREE.Material };
}

/** Walled hall: stone sill, four walls (front wall has a real 1.35H doorway), roof shell on top. */
function buildHall(o: HallOpts, m: Mats): Hall {
  const g = new THREE.Group();
  g.name = o.name;
  const t = 0.3;
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, nm?: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (nm) mesh.name = nm;
    g.add(mesh);
    return mesh;
  };
  add(o.W + 0.3, 0.12, o.D + 0.3, 0, 0.06, 0, m.stone, "StoneSill");
  add(t, o.wallH, o.D, -o.W / 2 + t / 2, o.wallH / 2, 0, o.wallMat, "SideWall");
  add(t, o.wallH, o.D, o.W / 2 - t / 2, o.wallH / 2, 0, o.wallMat, "SideWall");
  add(o.W - 2 * t, o.wallH, t, 0, o.wallH / 2, -o.D / 2 + t / 2, o.wallMat, "BackWall");
  const bayW = (o.W - 2 * t - o.doorW) / 2;
  const frontZ = o.D / 2 - t / 2;
  add(bayW, o.wallH, t, -o.doorW / 2 - bayW / 2, o.wallH / 2, frontZ, o.wallMat, "FrontBay");
  add(bayW, o.wallH, t, o.doorW / 2 + bayW / 2, o.wallH / 2, frontZ, o.wallMat, "FrontBay");
  const header = add(o.doorW, o.wallH - o.doorH, t, 0, o.doorH + (o.wallH - o.doorH) / 2, frontZ, o.wallMat, "DoorHeader");
  header.userData.lintelY = o.doorH;

  // Door casing
  for (const sx of [-1, 1]) add(0.12, o.doorH, 0.12, sx * (o.doorW / 2 + 0.06), o.doorH / 2, o.D / 2 + 0.04, m.trim, "DoorCasing");
  add(o.doorW + 0.3, 0.12, 0.14, 0, o.doorH + 0.06, o.D / 2 + 0.04, m.trim, "DoorCasing");

  // Interior floor + roof shell
  add(o.W - 2 * t, 0.06, o.D - 2 * t, 0, 0.15, 0, o.openClassroom ? o.openClassroom.floorMat : m.cedar, "InteriorFloor");
  const roof = buildRoofShell(o.profile, o.W, o.wallMat, m.shingle, m.snow, `${o.name}_RoofShell`);
  g.add(roof);
  const ridgeY = Math.max(...o.profile.map((p) => p[1]));
  return { group: g, ridgeY };
}

interface MatrixTransform {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly pitch?: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
}

function buildInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: readonly MatrixTransform[],
  castShadow = true,
  name?: string,
): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  inst.count = items.length;
  inst.castShadow = castShadow;
  inst.receiveShadow = true;
  if (name) inst.name = name;
  const d = new THREE.Object3D();
  items.forEach((t, i) => {
    d.position.set(t.x, t.y, t.z);
    d.rotation.set(0, t.rotY, t.pitch ?? 0);
    d.scale.set(t.sx, t.sy, t.sz);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.frustumCulled = false;
  return inst;
}

interface LandmarkEntry {
  readonly anchor: THREE.Group;
  readonly fallback: THREE.Group;
}

export class WinterFarmWorld3D {
  readonly group = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly landmarkEntries = new Map<string, LandmarkEntry>();
  private readonly mountedLandmarks = new Set<string>();
  private readonly warmLights: { readonly light: THREE.PointLight; readonly baseIntensity: number }[] = [];
  private readonly beatHaloMats: { readonly mat: THREE.MeshBasicMaterial; readonly baseOpacity: number; readonly parity: number }[] = [];
  private readonly smokePlumes: { readonly group: THREE.Group; readonly phase: number }[] = [];
  private weathervaneHub: THREE.Group | null = null;
  private pavilionBellPivot: THREE.Group | null = null;
  private schoolBellPivot: THREE.Group | null = null;
  private m!: Mats;
  private haloTex: THREE.Texture | null = null;
  private loader: THREE.TextureLoader | null = null;

  constructor() {
    this.group.name = "WinterFarmWorld3D";
    const canLoad = typeof window !== "undefined" && typeof document !== "undefined";
    this.loader = canLoad ? new THREE.TextureLoader() : null;

    const skyTex = makeWoolSkyTexture();
    const barkTex = makeBirchBarkTexture();
    const iceTex = makeEtchedIceTexture();
    const valleyTex = makeValleyGroundTexture();
    this.haloTex = createSoftGlowTexture("rgba(255, 240, 198, 0.9)", "rgba(255, 188, 92, 0.0)");
    for (const t of [skyTex, barkTex, iceTex, valleyTex, this.haloTex]) if (t) this.textures.push(t);

    const plain = (color: string, rough = 1.0): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0 });
    this.m = {
      crimson: makeMatteCraftMaterial("crimson-barn-planks", { repeatX: 2, repeatY: 1.5 }),
      crimsonRoof: plain("#a82d25"),
      cedar: makeMatteCraftMaterial("honey-cedar-wood", { repeatX: 1, repeatY: 1 }),
      cedarDark: makeMatteCraftMaterial("honey-cedar-wood", { tintHex: "#8b5a34" }),
      shingle: makeMatteCraftMaterial("scalloped-wood-shingles", { repeatX: 4, repeatY: 2 }),
      stone: makeMatteCraftMaterial("river-stone-masonry", { repeatX: 2, repeatY: 1 }),
      snow: makeMatteCraftMaterial("sculpted-cotton-snow", { repeatX: 2, repeatY: 1 }),
      cream: plain("#f7f4ec", 1.0),
      trim: plain("#f6efe2", 1.0),
      pine: plain("#2b563c"),
      pineDark: plain("#1f4030"),
      oakA: plain("#4d6b47"),
      oakB: plain("#587450"),
      oakC: plain("#365136"),
      birch: new THREE.MeshStandardMaterial({
        ...(barkTex ? { map: barkTex } : {}),
        color: barkTex ? "#ffffff" : "#ebe7df",
        roughness: 1.0,
        metalness: 0.0,
      }),
      hay: plain("#deb34d"),
      soil: plain("#523624"),
      iron: plain("#2e2b2d", 0.9),
      brass: plain("#d9a23b", 0.7),
      ribbon: plain("#c8252d"),
      windowGlow: new THREE.MeshBasicMaterial({ color: "#ffd682", toneMapped: false }),
      bulbGlow: new THREE.MeshBasicMaterial({ color: "#ffe7a3", toneMapped: false }),
    };
    // Painted foliage sheets (generated assets) swap onto the tree materials when they exist.
    this.applyAsyncMap(this.m.pine, "/worlds/winter-farm/tex/felt-pine-foliage.webp", 2, 2);
    this.applyAsyncMap(this.m.pineDark, "/worlds/winter-farm/tex/felt-pine-foliage.webp", 2, 2, "#9fb8a5");
    this.applyAsyncMap(this.m.oakA, "/worlds/winter-farm/tex/felt-oak-foliage.webp", 2, 2);
    this.applyAsyncMap(this.m.oakB, "/worlds/winter-farm/tex/felt-oak-foliage.webp", 2, 2, "#e6f0d6");
    this.applyAsyncMap(this.m.oakC, "/worlds/winter-farm/tex/felt-oak-foliage.webp", 2, 2, "#a9c2a0");
    this.applyAsyncMap(this.m.birch, "/worlds/winter-farm/tex/birch-bark-ticks.webp", 1, 2);

    this.buildTier1(skyTex);
    this.buildGround(valleyTex);
    this.buildZone01Cabin();
    this.buildLandmarkFallbacks();
    this.buildZone03Glade();
    this.buildZone04BarnFallbackExtras();
    this.buildZone05Oak();
    this.buildZone06Pavilion();
    this.buildZone07Fields();
    this.buildZone09School();
    this.buildZone10Playground();
    this.buildZone11Court();
    this.buildZone12Garden();
    this.buildZone13Coop();
    this.buildZone14PondAndBridge(iceTex);
    this.buildZone15PigPen(iceTex);
    this.buildFences();
    this.buildForest();
    this.syncHeroLandmarks();
  }

  // ── helpers ──
  private applyAsyncMap(mat: THREE.MeshStandardMaterial, url: string, rx: number, ry: number, tint = "#ffffff"): void {
    if (!this.loader) return;
    this.loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(rx, ry);
        tex.anisotropy = 4;
        this.textures.push(tex);
        mat.map = tex;
        mat.color.set(tint);
        mat.needsUpdate = true;
      },
      undefined,
      () => {
        /* painted sheet not present: keep the matte colour fallback */
      },
    );
  }

  private loadTex(url: string): THREE.Texture | null {
    if (!this.loader) return null;
    const t = this.loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(t);
    return t;
  }

  private mk(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    opts: { rx?: number; ry?: number; rz?: number; cast?: boolean; name?: string } = {},
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
    mesh.castShadow = opts.cast ?? true;
    mesh.receiveShadow = true;
    if (opts.name) mesh.name = opts.name;
    parent.add(mesh);
    return mesh;
  }

  private box(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, o: { rx?: number; ry?: number; rz?: number; name?: string } = {}): THREE.Mesh {
    return this.mk(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, o);
  }

  private halo(size: number, color: string, baseOpacity: number, parity: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      ...(this.haloTex ? { map: this.haloTex, alphaMap: this.haloTex } : {}),
      color,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.beatHaloMats.push({ mat, baseOpacity, parity });
    return new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  }

  private warmLight(parent: THREE.Object3D, x: number, y: number, z: number, intensity: number, dist: number): void {
    const pt = new THREE.PointLight("#ffb95e", intensity, dist, 1.5);
    pt.position.set(x, y, z);
    parent.add(pt);
    this.warmLights.push({ light: pt, baseIntensity: intensity });
  }

  private groundAt(x: number, z: number): number {
    return winterFarmTerrainGroundHeight(x, z);
  }

  private addSprite(url: string, w: number, h: number, x: number, z: number, yaw: number): void {
    if (!this.loader) return;
    const y = this.groundAt(x, z);
    this.loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.1, roughness: 1, metalness: 0, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(x, y + h / 2, z);
      mesh.rotation.y = yaw;
      mesh.castShadow = true;
      this.group.add(mesh);
    });
  }

  /** Soft sculpted curling wool smoke plume (one tapered tube; replaces the old stacked white balls). */
  private addSmokePlume(parent: THREE.Object3D, x: number, y: number, z: number, scale: number, phase: number): void {
    const pts: THREE.Vector3[] = [];
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push(new THREE.Vector3(Math.sin(t * 5.6 + phase) * 0.42 * t, t * 3.0, Math.cos(t * 4.4 + phase) * 0.26 * t));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubular = 48;
    const radial = 12;
    const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular;
      const c = curve.getPointAt(t);
      const r = 0.1 + 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)) * (0.55 + 0.6 * t);
      for (let j = 0; j <= radial; j++) {
        const idx = i * (radial + 1) + j;
        pos.setXYZ(
          idx,
          c.x + (pos.getX(idx) - c.x) * r,
          c.y + (pos.getY(idx) - c.y) * r,
          c.z + (pos.getZ(idx) - c.z) * r,
        );
      }
    }
    geo.computeVertexNormals();
    const plume = new THREE.Group();
    plume.name = "WoolSmokePlume";
    plume.position.set(x, y, z);
    plume.scale.setScalar(scale);
    const mesh = new THREE.Mesh(geo, this.m.cream);
    mesh.castShadow = false;
    plume.add(mesh);
    parent.add(plume);
    this.smokePlumes.push({ group: plume, phase });
  }

  // ── Tier 1: sky, clouds, hills ──
  private buildTier1(skyTex: THREE.Texture | null): void {
    const tier1 = new THREE.Group();
    tier1.name = "Tier1_WoolFeltSkyAndHills";
    const skyMat = new THREE.MeshBasicMaterial({
      ...(skyTex ? { map: skyTex } : {}),
      color: skyTex ? "#ffffff" : "#9bc1e4",
      side: THREE.BackSide,
      fog: false,
    });
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 48, 56, 1, true), skyMat);
    cyl.position.y = 16;
    tier1.add(cyl);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(70.4, 56), new THREE.MeshBasicMaterial({ color: "#8fb8df", side: THREE.BackSide, fog: false }));
    cap.rotation.x = Math.PI / 2;
    cap.position.y = 39.8;
    tier1.add(cap);
    // Outer snow disc so no void ever shows between the valley mesh and the cyclorama
    const disc = new THREE.Mesh(new THREE.CircleGeometry(72, 56), this.m.snow);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(GROUND_CX, -0.55, GROUND_CZ);
    disc.receiveShadow = true;
    tier1.add(disc);

    // 4 pinned dimensional cream wool clouds along the north backdrop (ZERO smiling sun!)
    const backMat = new THREE.MeshStandardMaterial({ color: "#e2eaf3", roughness: 1, metalness: 0 });
    const cloudConfigs: readonly [number, number, number, number][] = [
      [-24, 8.4, -34, 2.3],
      [-8, 9.9, -36, 2.0],
      [10, 8.0, -35, 2.5],
      [27, 10.1, -33, 2.1],
    ];
    for (const [cx, cy, cz, sc] of cloudConfigs) {
      const cloud = new THREE.Group();
      cloud.name = "Tier1_WoolFeltCloud";
      cloud.position.set(cx, cy, cz);
      cloud.scale.setScalar(sc);
      for (const [px, py, pz, r] of [
        [0, 0.3, 0, 0.96],
        [-0.88, 0.06, 0.08, 0.72],
        [0.9, 0.08, 0.06, 0.76],
        [-0.42, -0.18, 0.14, 0.58],
        [0.44, -0.16, 0.12, 0.62],
      ] as const) {
        const back = new THREE.Mesh(new THREE.SphereGeometry(r * 1.03, 14, 10), backMat);
        back.scale.set(1.2, 0.84, 0.35);
        back.position.set(px + 0.08, py - 0.1, pz - 0.18);
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), this.m.cream);
        puff.scale.set(1.18, 0.84, 0.46);
        puff.position.set(px, py, pz);
        cloud.add(back, puff);
      }
      tier1.add(cloud);
    }

    // Contoured ribbed snow-felt rolling hills (wool-felt-heathered craft sheet, tinted winter-blue / oat / snow)
    const feltTints = ["#eef4fb", "#efe6d8", "#dbe8f5"];
    const feltMats = feltTints.map((tint) => makeMatteCraftMaterial("wool-felt-heathered", { repeatX: 6, repeatY: 3, tintHex: tint }));
    const hills: readonly [number, number, number, number, number, number][] = [
      [-40, -38, 14, 7.5, 10, 0],
      [-20, -42, 13, 8.5, 9, 1],
      [2, -44, 15, 8.0, 10, 2],
      [24, -41, 13, 7.5, 9, 0],
      [44, -34, 13, 8.0, 12, 1],
      [-56, -10, 10, 6.5, 16, 1],
      [58, -6, 10, 7.0, 16, 2],
      [-56, 18, 10, 5.5, 14, 2],
      [58, 20, 10, 5.5, 14, 1],
      [-30, 46, 14, 5.0, 8, 0],
      [4, 50, 16, 5.5, 9, 1],
      [34, 47, 14, 5.0, 8, 2],
    ];
    for (const [hx, hz, rx, ry, rz, mi] of hills) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), feltMats[mi]!);
      hill.scale.set(rx, ry, rz);
      hill.position.set(hx, -ry * 0.55, hz);
      hill.receiveShadow = true;
      tier1.add(hill);
    }
    this.group.add(tier1);
  }

  // ── Valley ground ──
  private buildGround(valleyTex: THREE.Texture | null): void {
    const segX = 190;
    const segZ = Math.round((segX * GROUND_D) / GROUND_W);
    const geo = new THREE.PlaneGeometry(GROUND_W, GROUND_D, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, winterFarmTerrainGroundHeight(pos.getX(i) + GROUND_CX, pos.getZ(i) + GROUND_CZ));
    }
    geo.computeVertexNormals();
    const snowBump = makeMatteCraftMaterial("sculpted-cotton-snow", { repeatX: 26, repeatY: 20 });
    const mat = new THREE.MeshStandardMaterial({
      ...(valleyTex ? { map: valleyTex } : {}),
      color: valleyTex ? "#ffffff" : "#f2f6fb",
      bumpMap: snowBump.map,
      bumpScale: 0.25,
      roughness: 1.0,
      metalness: 0.0,
    });
    snowBump.dispose();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "CanonicalWinterFarmValleyGround";
    mesh.position.set(GROUND_CX, 0, GROUND_CZ);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // ── Zone 01 Log Farmhouse yard props ──
  private buildZone01Cabin(): void {
    const g = new THREE.Group();
    g.name = "Zone01_FarmhouseYard";
    const mb = FARM_OBSTACLES.find((o) => o.id === "farm01-mailbox");
    const lan = FARM_OBSTACLES.find((o) => o.id === "farm01-lantern");
    const mx = mb && mb.kind === "circle" ? mb.x : -15.4;
    const mz = mb && mb.kind === "circle" ? mb.z : -7.8;
    // 0.52H red post mailbox (total height = FARM_HEIGHTS_M.mailbox)
    const box = new THREE.Group();
    box.name = "Zone01_RedMailbox";
    box.userData.heightM = FARM_HEIGHTS_M.mailbox;
    box.position.set(mx, this.groundAt(mx, mz), mz);
    box.rotation.y = 0.35;
    const mh = FARM_HEIGHTS_M.mailbox;
    const postH = mh - 0.26;
    this.box(box, 0.1, postH, 0.1, this.m.cedarDark, 0, postH / 2, 0);
    this.box(box, 0.3, 0.16, 0.52, this.m.ribbon, 0, postH + 0.08, 0);
    const top = this.mk(box, new THREE.CylinderGeometry(0.15, 0.15, 0.52, 12, 1, false, 0, Math.PI), this.m.ribbon, 0, postH + 0.16, 0, { rz: 0, rx: Math.PI / 2 });
    top.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    top.position.y = postH + 0.14;
    this.box(box, 0.03, 0.22, 0.05, this.m.ribbon, 0.17, postH + 0.2, 0.1);
    g.add(box);
    // Brass post lantern (warm 2700K)
    const lx = lan && lan.kind === "circle" ? lan.x : -17.0;
    const lz = lan && lan.kind === "circle" ? lan.z : -5.6;
    const lantern = new THREE.Group();
    lantern.position.set(lx, this.groundAt(lx, lz), lz);
    this.box(lantern, 0.14, 1.5, 0.14, this.m.cedar, 0, 0.75, 0);
    this.mk(lantern, new THREE.SphereGeometry(0.17, 12, 10), this.m.bulbGlow, 0, 1.62, 0, { cast: false });
    this.mk(lantern, new THREE.ConeGeometry(0.22, 0.2, 8), this.m.iron, 0, 1.84, 0);
    const lh = this.halo(0.95, "#ffd584", 0.32, 1);
    lh.position.set(0, 1.62, 0.2);
    lantern.add(lh);
    this.warmLight(lantern, 0, 1.6, 0.2, 1.3, 9);
    g.add(lantern);
    this.group.add(g);
  }

  private buildZone03Glade(): void {
    const g = new THREE.Group();
    g.name = "Zone03_PicnicAndArtGlade";
    const px = -12.2;
    const pz = -10.8;
    const table = new THREE.Group();
    table.name = "Zone03_PicnicTable";
    table.userData.heightM = FARM_HEIGHTS_M.picnicTable;
    table.position.set(px, this.groundAt(px, pz), pz);
    const th = FARM_HEIGHTS_M.picnicTable;
    this.box(table, 1.5, 0.09, 0.78, this.m.cedar, 0, th - 0.045, 0);
    this.box(table, 1.42, 0.05, 0.72, this.m.snow, 0, th + 0.02, 0);
    for (const sz of [-0.62, 0.62]) this.box(table, 1.5, 0.08, 0.3, this.m.cedar, 0, th * 0.55, sz);
    for (const lx of [-0.55, 0.55]) {
      for (const s of [-1, 1]) this.box(table, 0.09, th * 1.05, 0.09, this.m.cedarDark, lx, th * 0.48, s * 0.28, { rx: s * 0.4 });
    }
    g.add(table);
    const ex = -9.6;
    const ez = -9.9;
    const easel = new THREE.Group();
    easel.position.set(ex, this.groundAt(ex, ez), ez);
    easel.rotation.y = -0.35;
    for (const lx of [-0.3, 0.3]) this.box(easel, 0.06, 1.7, 0.06, this.m.cedarDark, lx, 0.82, 0, { rz: lx > 0 ? 0.12 : -0.12 });
    this.box(easel, 0.06, 1.65, 0.06, this.m.cedarDark, 0, 0.78, -0.36, { rx: 0.3 });
    this.box(easel, 0.78, 0.92, 0.05, this.m.cream, 0, 1.2, 0.06, { rx: -0.12 });
    g.add(easel);
    this.group.add(g);
  }

  private buildZone04BarnFallbackExtras(): void {
    // Stave barrel beside the barn door + warm lantern; the barn itself is the GLB / fallback anchor
    const g = new THREE.Group();
    g.name = "Zone04_BarnyardProps";
    const bx = -6.4;
    const bz = -8.6;
    const barrel = new THREE.Group();
    barrel.position.set(bx, this.groundAt(bx, bz), bz);
    this.mk(barrel, new THREE.CylinderGeometry(0.46, 0.4, 0.95, 16), this.m.cedarDark, 0, 0.48, 0);
    for (const y of [0.2, 0.75]) {
      const band = this.mk(barrel, new THREE.TorusGeometry(0.44, 0.025, 6, 20), this.m.iron, 0, y, 0);
      band.rotation.x = Math.PI / 2;
    }
    g.add(barrel);
    this.group.add(g);
  }

  private buildZone05Oak(): void {
    const oak = new THREE.Group();
    oak.name = "Zone05_GiantSnowDustedOak";
    const ox = 14.0;
    const oz = -8.8;
    oak.position.set(ox, this.groundAt(ox, oz), oz);
    this.mk(oak, new THREE.CylinderGeometry(0.62, 1.15, 0.9, 10), this.m.cedarDark, 0, 0.4, 0);
    const trunk = this.mk(oak, new THREE.CylinderGeometry(0.5, 0.82, 4.0, 11), this.m.cedarDark, 0, 2.2, 0);
    trunk.receiveShadow = true;
    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2 + 0.35;
      const limb = this.mk(oak, new THREE.CylinderGeometry(0.16, 0.32, 2.4, 7), this.m.cedarDark, Math.cos(ang) * 0.9, 3.9 + (b % 2) * 0.2, Math.sin(ang) * 0.9);
      limb.rotation.z = -Math.cos(ang) * 0.7;
      limb.rotation.x = Math.sin(ang) * 0.7;
    }
    const lobeMats = [this.m.oakA, this.m.oakB, this.m.oakC];
    const clusters: readonly [number, number, number, number, number, number][] = [
      [0.0, 6.0, 0.0, 2.0, 1.4, 1.9],
      [-1.9, 4.9, 0.8, 1.7, 1.25, 1.6],
      [2.0, 5.0, -0.5, 1.8, 1.3, 1.7],
      [0.5, 4.9, 1.9, 1.6, 1.2, 1.5],
      [-0.7, 5.1, -1.9, 1.7, 1.3, 1.6],
      [-2.6, 4.2, -0.7, 1.3, 1.0, 1.3],
      [2.5, 4.3, 1.2, 1.4, 1.05, 1.3],
      [-0.9, 5.8, 1.1, 1.4, 1.1, 1.4],
      [1.1, 5.9, -1.0, 1.5, 1.15, 1.4],
      [0.1, 6.9, -0.3, 1.3, 1.0, 1.2],
      [-1.4, 4.3, 1.9, 1.2, 1.0, 1.2],
    ];
    clusters.forEach(([gx, gy, gz, rx, ry, rz], i) => {
      const tuft = this.mk(oak, new THREE.DodecahedronGeometry(1, 1), lobeMats[i % 3]!, gx, gy, gz);
      tuft.scale.set(rx, ry, rz);
      tuft.rotation.set(gx * 0.4, gz * 0.6, gy * 0.3);
      const cap = this.mk(oak, new THREE.DodecahedronGeometry(0.92, 1), this.m.snow, gx, gy + ry * 0.5, gz, { cast: false });
      cap.scale.set(rx * 0.9, ry * 0.48, rz * 0.88);
      cap.rotation.set(0.15, gz * 0.5, 0.1);
    });
    this.group.add(oak);
  }

  private buildZone06Pavilion(): void {
    const pav = new THREE.Group();
    pav.name = "Zone06_HilltopBellPavilion";
    pav.userData.elevationM = BELL_HILL_SUMMIT_Y;
    pav.position.set(BELL_HILL_CENTER_X, BELL_HILL_SUMMIT_Y, BELL_HILL_CENTER_Z);
    const deck = this.box(pav, 3.7, 0.2, 3.7, this.m.cedar, 0, -0.04, 0);
    deck.receiveShadow = true;
    const s = 1.35;
    for (const [px, pz] of [
      [-s, -s],
      [s, -s],
      [-s, s],
      [s, s],
    ] as const) {
      this.box(pav, 0.32, 3.3, 0.32, this.m.cedar, px, 1.7, pz);
    }
    for (const [bx, bz, w, d] of [
      [0, -s, 3.1, 0.22],
      [0, s, 3.1, 0.22],
      [-s, 0, 0.22, 3.1],
      [s, 0, 0.22, 3.1],
    ] as const) {
      this.box(pav, w, 0.26, d, this.m.cedarDark, bx, 3.2, bz);
    }
    for (const [rx, rz, w, d] of [
      [0, -s, 2.6, 0.1],
      [-s, 0, 0.1, 2.6],
      [s, 0, 0.1, 2.6],
    ] as const) {
      this.box(pav, w, 0.1, d, this.m.cedar, rx, 1.0, rz);
      this.box(pav, w, 0.09, d, this.m.cedar, rx, 0.5, rz);
    }
    const roof = this.mk(pav, new THREE.ConeGeometry(3.2, 1.7, 4), this.m.shingle, 0, 4.2, 0);
    roof.rotation.y = Math.PI * 0.25;
    const roofSnow = this.mk(pav, new THREE.ConeGeometry(3.28, 1.6, 4), this.m.snow, 0, 4.3, 0);
    roofSnow.rotation.y = Math.PI * 0.25;
    this.box(pav, 3.2, 0.16, 0.2, this.m.cedarDark, 0, 3.1, 0);
    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, 3.06, 0);
    this.mk(bellPivot, new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6), this.m.cedarDark, 0, -0.2, 0);
    this.mk(bellPivot, new THREE.SphereGeometry(0.22, 12, 10), this.m.brass, 0, -0.45, 0);
    this.mk(bellPivot, new THREE.CylinderGeometry(0.2, 0.42, 0.58, 18), this.m.brass, 0, -0.78, 0);
    this.mk(bellPivot, new THREE.SphereGeometry(0.09, 10, 8), this.m.cedarDark, 0, -1.08, 0);
    this.pavilionBellPivot = bellPivot;
    pav.add(bellPivot);
    this.group.add(pav);
  }

  private buildZone07Fields(): void {
    const g = new THREE.Group();
    g.name = "Zone07_HayfieldAndFurrows";
    const fur = FARM_PATCHES.find((p) => p.id === "furrows");
    if (fur) {
      const ridges: MatrixTransform[] = [];
      for (let z = -fur.d / 2 + 0.3; z < fur.d / 2 - 0.2; z += 0.42) {
        const wx = fur.center[0];
        const wz = fur.center[1] + z;
        ridges.push({ x: wx, y: this.groundAt(wx, wz) + 0.07, z: wz, rotY: -fur.rot, sx: 1, sy: 1, sz: 1 });
      }
      g.add(buildInstanced(new THREE.BoxGeometry(fur.w - 0.5, 0.16, 0.22), this.m.snow, ridges, false, "FurrowSnowRidges"));
    }
    this.group.add(g);
  }

  // ── Zone 09 Old MacDonald's Farm School: true gambrel extruded gable, 1.35H open double doors ──
  private buildZone09School(): void {
    const b = FARM_MAP.buildings.find((x) => x.id === "farm09-school")!;
    const W = b.maxX - b.minX;
    const D = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const wallH = 3.3;
    const doorW = 2.8;
    const doorH = FARM_HEIGHTS_M.doorLintel;
    const profile = gambrelProfile(D, wallH, 1.0, 1.6, 2.7);
    const classroomTex = this.loadTex("/cast/sets/winter-farm/classroom-interior.webp");
    const schoolSignTex = this.loadTex("/cast/sets/winter-farm/farm-school-sign.webp");
    const hall = buildHall(
      {
        name: "FarmSchoolHeroBarn",
        W,
        D,
        wallH,
        doorW,
        doorH,
        profile,
        wallMat: this.m.crimson,
        openClassroom: { floorMat: this.m.cedar, backdrop: this.m.cedar },
      },
      this.m,
    );
    const school = hall.group;
    school.position.set(cx, this.groundAt(cx, cz), cz);
    school.userData.doorLintelM = doorH;
    school.userData.signMountM = FARM_HEIGHTS_M.signboardMount;
    school.userData.wallH = wallH;
    school.userData.ridgeY = hall.ridgeY;
    const fz = D / 2;

    // Classroom interior: warm 2700K backdrop & light visible through the open doorway
    const room = new THREE.Mesh(
      new THREE.PlaneGeometry(doorW + 0.5, doorH + 0.1),
      new THREE.MeshBasicMaterial({ ...(classroomTex ? { map: classroomTex } : {}), color: classroomTex ? "#ffffff" : "#ffdc94", toneMapped: false }),
    );
    room.position.set(0, doorH / 2 + 0.15, -D / 2 + 0.9);
    school.add(room);
    this.warmLight(school, 0, 2.2, fz - 1.0, 2.4, 12);

    // Wide-open 1.35H hinged red & white X-braced double doors
    const addDoor = (side: -1 | 1): void => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (doorW / 2), doorH / 2, fz + 0.06);
      pivot.rotation.y = side * -1.15;
      const dw = doorW / 2;
      const slab = this.box(pivot, dw, doorH, 0.09, this.m.crimson, side * dw * 0.5, 0, 0);
      slab.castShadow = true;
      for (const ry of [doorH / 2 - 0.06, 0, -doorH / 2 + 0.06]) this.box(pivot, dw + 0.02, 0.11, 0.12, this.m.trim, side * dw * 0.5, ry, 0);
      for (const sx of [side * 0.06, side * (dw - 0.06)]) this.box(pivot, 0.11, doorH, 0.12, this.m.trim, sx, 0, 0);
      const halfH = doorH * 0.46;
      const dl = Math.hypot(dw - 0.2, halfH - 0.14);
      const da = Math.atan2(dw - 0.2, halfH - 0.14);
      for (const yh of [-doorH * 0.25, doorH * 0.25]) {
        for (const sg of [-1, 1]) this.box(pivot, 0.08, dl, 0.11, this.m.trim, side * dw * 0.5, yh, 0, { rz: sg * da });
      }
      for (const hy of [-0.9, 0.9]) this.box(pivot, 0.34, 0.06, 0.14, this.m.iron, side * 0.2, hy, 0);
      school.add(pivot);
    };
    addDoor(-1);
    addDoor(1);

    // 1.45H carved signboard (bottom mount at signboardMount) on the header wall
    const signH = wallH - FARM_HEIGHTS_M.signboardMount;
    const signY = FARM_HEIGHTS_M.signboardMount + signH / 2;
    const sign = new THREE.Group();
    sign.name = "FarmSchoolSignboard";
    sign.userData.bottomY = FARM_HEIGHTS_M.signboardMount;
    this.box(sign, 3.3, signH, 0.12, this.m.cedarDark, 0, signY, fz + 0.1);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(3.15, signH - 0.1),
      new THREE.MeshStandardMaterial({ ...(schoolSignTex ? { map: schoolSignTex } : {}), color: schoolSignTex ? "#ffffff" : "#8b5830", roughness: 1, metalness: 0 }),
    );
    face.position.set(0, signY, fz + 0.165);
    sign.add(face);
    school.add(sign);

    // Glowing paned windows with flower boxes
    for (const wx of [-(doorW / 2 + (W - 0.6 - doorW) / 4), doorW / 2 + (W - 0.6 - doorW) / 4]) {
      this.box(school, 1.1, 1.2, 0.1, this.m.trim, wx, 1.7, fz + 0.06);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.0), this.m.windowGlow);
      glass.position.set(wx, 1.7, fz + 0.125);
      school.add(glass);
      this.box(school, 0.06, 1.02, 0.04, this.m.trim, wx, 1.7, fz + 0.14);
      this.box(school, 0.92, 0.06, 0.04, this.m.trim, wx, 1.7, fz + 0.14);
      this.box(school, 1.2, 0.22, 0.34, this.m.cedarDark, wx, 1.0, fz + 0.2);
      this.box(school, 1.15, 0.08, 0.3, this.m.snow, wx, 1.17, fz + 0.2);
      const wh = this.halo(1.9, "#ffd07a", 0.22, wx < 0 ? 0 : 1);
      wh.position.set(wx, 1.7, fz + 0.4);
      school.add(wh);
    }
    for (const sx of [-W / 2, W / 2]) {
      for (const sz of [-1.2, 1.0]) {
        this.box(school, 0.08, 1.0, 1.0, this.m.trim, sx + (sx < 0 ? -0.04 : 0.04), 1.8, sz);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.8), this.m.windowGlow);
        gl.position.set(sx + (sx < 0 ? -0.09 : 0.09), 1.8, sz);
        gl.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
        school.add(gl);
      }
    }

    // Garland across the header, bows & warm fairy bulbs (below the signboard)
    const garland = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-doorW / 2 - 0.2, doorH - 0.1, fz + 0.2),
      new THREE.Vector3(-doorW / 4, doorH - 0.28, fz + 0.24),
      new THREE.Vector3(0, doorH - 0.22, fz + 0.26),
      new THREE.Vector3(doorW / 4, doorH - 0.28, fz + 0.24),
      new THREE.Vector3(doorW / 2 + 0.2, doorH - 0.1, fz + 0.2),
    ]);
    school.add(new THREE.Mesh(new THREE.TubeGeometry(garland, 36, 0.07, 8, false), this.m.pine));
    for (let i = 1; i < 14; i++) {
      const p = garland.getPointAt(i / 14);
      const bulb = this.mk(school, new THREE.SphereGeometry(0.035, 8, 6), this.m.bulbGlow, p.x, p.y - 0.06, p.z + 0.05, { cast: false });
      bulb.name = "FairyBulb";
    }
    this.mk(school, new THREE.TorusKnotGeometry(0.1, 0.034, 20, 6, 2, 3), this.m.ribbon, 0, doorH - 0.2, fz + 0.32);

    // Cupola, spinning rooster vane and bronze school bell on the ridge
    const ridgeY = hall.ridgeY;
    const cupola = new THREE.Group();
    cupola.name = "FarmSchoolCupola";
    cupola.userData.isCupola = true;
    cupola.position.set(0, ridgeY + 0.22, 0);
    for (const [px, pz] of [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ] as const) {
      this.box(cupola, 0.14, 0.9, 0.14, this.m.crimson, px, 0.42, pz);
    }
    this.box(cupola, 1.1, 0.12, 1.1, this.m.crimson, 0, 0.9, 0);
    const cRoof = this.mk(cupola, new THREE.ConeGeometry(0.88, 0.55, 4), this.m.snow, 0, 1.22, 0);
    cRoof.rotation.y = Math.PI * 0.25;
    const bellP = new THREE.Group();
    bellP.position.set(0, 0.86, 0);
    this.mk(bellP, new THREE.CylinderGeometry(0.1, 0.2, 0.3, 14), this.m.brass, 0, -0.18, 0);
    this.schoolBellPivot = bellP;
    cupola.add(bellP);
    const vane = new THREE.Group();
    vane.position.set(0, 1.55, 0);
    this.mk(vane, new THREE.CylinderGeometry(0.025, 0.03, 0.55, 8), this.m.brass, 0, 0.1, 0);
    this.box(vane, 0.62, 0.05, 0.03, this.m.brass, 0, 0.32, 0);
    const body = this.mk(vane, new THREE.SphereGeometry(0.11, 10, 8), this.m.iron, 0.04, 0.46, 0);
    body.scale.set(1.3, 0.9, 0.45);
    this.box(vane, 0.07, 0.06, 0.03, this.m.ribbon, 0.13, 0.56, 0);
    this.weathervaneHub = vane;
    cupola.add(vane);
    school.add(cupola);

    // Peg rail with 3 backpacks right of the door, colourful boots left of it
    this.box(school, 1.5, 0.06, 0.08, this.m.cedarDark, doorW / 2 + 1.2, 1.55, fz + 0.12);
    ["#e5b82e", "#3478b8", "#3d8e4b"].forEach((c, i) => {
      const pack = this.mk(school, new THREE.BoxGeometry(0.32, 0.42, 0.18), new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 }), doorW / 2 + 0.7 + i * 0.5, 1.28, fz + 0.2);
      pack.castShadow = true;
    });
    ["#e5b82e", "#d43d32", "#3478b8", "#3d8e4b", "#8a4fa8"].forEach((c, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 });
      for (const off of [-0.08, 0.08]) {
        const bx = -doorW / 2 - 0.45 - i * 0.34 + off;
        this.mk(school, new THREE.CylinderGeometry(0.06, 0.07, 0.34, 8), mat, bx, 0.3, fz + 0.65);
        this.box(school, 0.11, 0.09, 0.2, mat, bx, 0.14, fz + 0.72);
      }
    });
    this.group.add(school);

    // Chalkboard easel + 3 painted metal trikes parked on the schoolyard apron
    this.addSprite("/cast/sets/winter-farm/props/chalkboard-easel.webp", 1.0, 1.5, -21.2, 5.0, 0.3);
    const tc = FARM_MAP.circles.find((c) => c.id === "farm09-trikes")!;
    const trikeColors = ["#d63c32", "#2f78b8", "#3e924c"];
    trikeColors.forEach((color, i) => {
      const trike = new THREE.Group();
      const tx = tc.x + (i - 1) * 0.55;
      const tz = tc.z + (i % 2) * 0.35 - 0.2;
      trike.position.set(tx, this.groundAt(tx, tz), tz);
      trike.rotation.y = -0.4 + i * 0.35;
      const frame = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0 });
      const tire = new THREE.MeshStandardMaterial({ color: "#2b2a2d", roughness: 1, metalness: 0 });
      const fw = this.mk(trike, new THREE.TorusGeometry(0.2, 0.045, 8, 16), tire, 0, 0.22, 0.3);
      fw.rotation.y = Math.PI / 2;
      for (const rx of [-0.2, 0.2]) {
        const rw = this.mk(trike, new THREE.TorusGeometry(0.16, 0.04, 8, 14), tire, rx, 0.18, -0.26);
        rw.rotation.y = Math.PI / 2;
      }
      this.mk(trike, new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6), frame, 0, 0.34, 0, { rx: Math.PI / 2 });
      this.mk(trike, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), frame, 0, 0.5, 0.28);
      this.mk(trike, new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6), this.m.trim, 0, 0.74, 0.28, { rz: Math.PI / 2 });
      this.box(trike, 0.22, 0.06, 0.24, this.m.cedarDark, 0, 0.44, -0.16);
    });
  }

  // ── Landmark anchors + procedural fallbacks (removed the moment each GLB mounts) ──
  private buildLandmarkFallbacks(): void {
    for (const spec of WINTER_FARM_LANDMARKS) {
      const anchor = new THREE.Group();
      anchor.name = `landmark:${spec.id}`;
      anchor.position.set(spec.x, spec.y, spec.z);
      anchor.rotation.y = spec.rotY;
      const fallback = new THREE.Group();
      fallback.name = `fallback:${spec.id}`;
      this.buildFallbackFor(spec, anchor, fallback);
      anchor.add(fallback);
      this.landmarkEntries.set(spec.id, { anchor, fallback });
      this.group.add(anchor);
    }
  }

  private buildFallbackFor(spec: HeroLandmarkSpec, anchor: THREE.Group, fb: THREE.Group): void {
    const m = this.m;
    switch (spec.id) {
      case "log-farmhouse": {
        // Saddle-log cabin (6.4 x 5.2 m): stacked horizontal logs, 1.15H door, gable roof, stone chimney
        const W = 6.4;
        const D = 5.2;
        const wallH = 3.0;
        const rows = 12;
        for (let r = 0; r < rows; r++) {
          const y = 0.13 + r * ((wallH - 0.1) / rows);
          for (const sz of [-1, 1]) {
            const log = this.mk(fb, new THREE.CylinderGeometry(0.13, 0.13, W + 0.5, 8), m.cedar, 0, y, sz * (D / 2 - 0.12));
            log.rotation.z = Math.PI / 2;
          }
          for (const sx of [-1, 1]) {
            const log = this.mk(fb, new THREE.CylinderGeometry(0.13, 0.13, D + 0.5, 8), m.cedarDark, sx * (W / 2 - 0.12), y + 0.1, 0);
            log.rotation.x = Math.PI / 2;
          }
        }
        this.box(fb, W - 0.4, wallH, D - 0.4, m.cedarDark, 0, wallH / 2, 0);
        const roof = buildRoofShell(gableProfile(D, wallH, 1.9), W, m.cedarDark, m.shingle, m.snow, "CabinRoofShell");
        fb.add(roof);
        const doorH = FARM_HEIGHTS_M.cabinDoor;
        const door = this.box(fb, 1.0, doorH, 0.12, m.cedar, 0.4, doorH / 2, D / 2 + 0.1, { name: "CabinDoor" });
        door.userData.heightM = doorH;
        for (const wx of [-1.6, 2.1]) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), m.windowGlow);
          win.position.set(wx, 1.7, D / 2 + 0.16);
          fb.add(win);
        }
        this.box(fb, 0.8, 2.4, 0.8, m.stone, 1.9, wallH + 1.2, -1.0, { name: "Chimney" });
        this.warmLight(anchor, 0.4, 1.6, D / 2 + 1.2, 1.4, 9);
        this.addSmokePlume(anchor, 1.9, wallH + 2.45, -1.0, 1.0, 0.0);
        break;
      }
      case "main-red-barn-silo": {
        // Main red barn (8.4 x 6.6 m) with a true gambrel roof + closed 1.35H X-braced doors + stone silo
        const W = 8.4;
        const D = 6.6;
        const wallH = 3.6;
        const bx = -1.7;
        const barn = buildHall(
          {
            name: "MainRedBarnFallback",
            W,
            D,
            wallH,
            doorW: 3.0,
            doorH: FARM_HEIGHTS_M.doorLintel,
            profile: gambrelProfile(D, wallH, 1.1, 1.7, 2.9),
            wallMat: m.crimson,
          },
          this.m,
        );
        barn.group.position.set(bx, 0, 0);
        fb.add(barn.group);
        // closed doors with X braces filling the opening
        const dh = FARM_HEIGHTS_M.doorLintel;
        for (const sx of [-1, 1]) {
          this.box(barn.group, 1.5, dh, 0.1, m.crimson, sx * 0.75, dh / 2, D / 2 - 0.02);
          for (const sg of [-1, 1]) this.box(barn.group, 0.09, dh * 0.92, 0.12, m.trim, sx * 0.75, dh / 2, D / 2 + 0.05, { rz: sg * 0.62 });
          this.box(barn.group, 1.5, 0.12, 0.14, m.trim, sx * 0.75, dh - 0.06, D / 2 + 0.05);
        }
        const loft = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.0), m.windowGlow);
        loft.position.set(0, wallH + 0.9, D / 2 + 0.02);
        barn.group.add(loft);
        // River-stone silo with red dome & snow cap
        const sx = 4.6 - spec.x;
        const sz = -14.6 - spec.z;
        const silo = this.mk(fb, new THREE.CylinderGeometry(1.4, 1.5, 6.2, 22), m.stone, sx, 3.1, sz);
        silo.receiveShadow = true;
        this.mk(fb, new THREE.SphereGeometry(1.44, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), m.crimsonRoof, sx, 6.2, sz);
        this.mk(fb, new THREE.SphereGeometry(1.2, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.36), m.snow, sx, 6.5, sz, { cast: false });
        this.warmLight(anchor, bx, 2.0, D / 2 + 1.4, 1.6, 11);
        break;
      }
      case "baking-cottage": {
        const W = 4.6;
        const D = 4.0;
        const wallH = 2.5;
        const body = this.box(fb, W, wallH, D, m.stone, 0, wallH / 2, 0);
        body.name = "CottageBody";
        this.box(fb, W + 0.05, 0.9, D + 0.05, m.cedar, 0, wallH - 0.45, 0);
        fb.add(buildRoofShell(gableProfile(D, wallH, 1.8), W, m.cedarDark, m.shingle, m.snow, "CottageRoofShell"));
        this.box(fb, 0.9, 1.7, 0.12, m.cedarDark, 0, 0.85, D / 2 + 0.06);
        for (const wx of [-1.5, 1.5]) {
          const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.85), m.windowGlow);
          w.position.set(wx, 1.4, D / 2 + 0.06);
          fb.add(w);
        }
        this.box(fb, 0.7, 2.0, 0.7, m.stone, 1.4, wallH + 1.0, -0.8);
        this.addSmokePlume(anchor, 1.4, wallH + 2.05, -0.8, 0.9, 1.7);
        this.warmLight(anchor, 0, 1.4, D / 2 + 1.2, 1.3, 8);
        break;
      }
      case "pig-shelter": {
        const back = this.box(fb, 3.4, 2.1, 0.2, m.cedarDark, 0, 1.05, -1.1);
        back.castShadow = true;
        for (const sx of [-1.6, 1.6]) this.box(fb, 0.2, 2.2, 2.4, m.cedar, sx, 1.1, 0);
        const roof = this.box(fb, 3.9, 0.14, 3.0, m.crimsonRoof, 0, 2.4, 0.1, { rx: -0.2 });
        roof.castShadow = true;
        this.box(fb, 4.0, 0.16, 3.1, m.snow, 0, 2.52, 0.1, { rx: -0.2 });
        this.box(fb, 2.8, 0.3, 1.9, m.hay, 0, 0.15, 0.1);
        break;
      }
      case "horse-stable": {
        const W = 9.0;
        const D = 3.4;
        this.box(fb, W, 2.7, 0.22, m.crimson, 0, 1.35, -D / 2 + 0.11);
        for (let i = 0; i < 4; i++) this.box(fb, 0.22, 2.7, D, m.cedar, -W / 2 + 0.11 + (i * (W - 0.22)) / 3, 1.35, 0);
        for (let s = 0; s < 3; s++) {
          const sx = -W / 2 + 0.11 + ((s + 0.5) * (W - 0.22)) / 3;
          this.box(fb, 2.4, 1.2, 0.1, m.cedarDark, sx, 0.62, D / 2 - 0.1);
          const lamp = this.mk(fb, new THREE.SphereGeometry(0.15, 10, 8), m.bulbGlow, sx, 2.3, D / 2 + 0.05, { cast: false });
          lamp.name = "StallLantern";
        }
        const tilt = -0.28;
        this.box(fb, W + 0.8, 0.18, D + 0.9, m.crimsonRoof, 0, 3.0, 0, { rx: tilt });
        this.box(fb, W + 0.9, 0.2, D + 1.0, m.snow, 0, 3.17, 0, { rx: tilt });
        const garland = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-W / 2, 2.55, D / 2 + 0.2),
          new THREE.Vector3(-W / 4, 2.35, D / 2 + 0.24),
          new THREE.Vector3(0, 2.5, D / 2 + 0.24),
          new THREE.Vector3(W / 4, 2.35, D / 2 + 0.24),
          new THREE.Vector3(W / 2, 2.55, D / 2 + 0.2),
        ]);
        fb.add(new THREE.Mesh(new THREE.TubeGeometry(garland, 40, 0.09, 8, false), m.pine));
        this.warmLight(anchor, 0, 1.8, D / 2 + 1.0, 1.3, 9);
        break;
      }
      case "chubby-snowman": {
        const ball = (r: number, y: number): void => {
          const s = this.mk(fb, new THREE.SphereGeometry(r, 16, 12), m.snow, 0, y, 0);
          s.castShadow = true;
        };
        ball(0.62, 0.55);
        ball(0.46, 1.3);
        ball(0.34, 1.82);
        const scarf = this.mk(fb, new THREE.TorusGeometry(0.34, 0.08, 8, 16), m.ribbon, 0, 1.62, 0);
        scarf.rotation.x = Math.PI / 2;
        const nose = this.mk(fb, new THREE.ConeGeometry(0.06, 0.28, 8), new THREE.MeshStandardMaterial({ color: "#e5762a", roughness: 1, metalness: 0 }), 0, 1.84, 0.4);
        nose.rotation.x = Math.PI / 2;
        this.mk(fb, new THREE.CylinderGeometry(0.24, 0.3, 0.3, 12), m.pine, 0, 2.2, 0);
        break;
      }
      default:
        break;
    }
  }

  // ── Zone 10 Playground ──
  private buildZone10Playground(): void {
    const pg = new THREE.Group();
    pg.name = "Zone10_Playground";
    const m = this.m;
    const gy = (x: number, z: number): number => this.groundAt(x, z);

    const sw = new THREE.Group();
    sw.position.set(-8.8, gy(-8.8, -3.8), -3.8);
    const bar = this.mk(sw, new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8), m.cedar, 0, 2.2, 0, { rz: Math.PI / 2 });
    bar.castShadow = true;
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1, 1]) this.mk(sw, new THREE.CylinderGeometry(0.07, 0.08, 2.4, 8), m.cedarDark, sx, 1.1, sz * 0.55, { rx: sz * -0.28 });
    }
    for (const cx of [-0.55, 0.55]) {
      for (const ro of [-0.2, 0.2]) this.mk(sw, new THREE.CylinderGeometry(0.014, 0.014, 1.6, 5), m.trim, cx + ro, 1.4, 0);
      this.box(sw, 0.5, 0.06, 0.26, m.ribbon, cx, 0.62, 0);
    }
    pg.add(sw);

    const house = new THREE.Group();
    house.position.set(-3.5, gy(-3.5, -4.2), -4.2);
    for (const [px, pz] of [
      [-0.85, -0.85],
      [0.85, -0.85],
      [-0.85, 0.85],
      [0.85, 0.85],
    ] as const) {
      this.box(house, 0.14, 2.7, 0.14, m.cedarDark, px, 1.35, pz);
    }
    this.box(house, 1.9, 0.12, 1.9, m.cedar, 0, 1.3, 0);
    for (const sx of [-1, 1]) {
      this.box(house, 1.4, 0.1, 2.1, m.shingle, sx * 0.5, 2.95, 0, { rz: sx * -0.62 });
    }
    this.box(house, 2.0, 0.12, 2.1, m.snow, 0, 3.22, 0);
    this.box(house, 0.74, 0.08, 2.2, m.trim, 0.3, 0.7, 1.7, { rx: 0.78 });
    pg.add(house);

    const sand = new THREE.Group();
    sand.position.set(-3.4, gy(-3.4, -0.85), -0.85);
    this.box(sand, 2.0, 0.22, 1.7, m.cedar, 0, 0.1, 0);
    this.box(sand, 1.7, 0.1, 1.4, new THREE.MeshStandardMaterial({ color: "#e6cfa4", roughness: 1, metalness: 0 }), 0, 0.2, 0);
    pg.add(sand);

    const tr = new THREE.Group();
    tr.position.set(-6.9, gy(-6.9, -1.0), -1.0);
    tr.rotation.y = 0.8;
    this.box(tr, 0.6, 0.46, 1.0, m.oakA, 0, 0.5, 0);
    this.box(tr, 0.54, 0.46, 0.46, m.ribbon, 0, 0.92, -0.2);
    const wheel = new THREE.MeshStandardMaterial({ color: "#2d2c30", roughness: 1, metalness: 0 });
    for (const sx of [-0.36, 0.36]) {
      this.mk(tr, new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12), wheel, sx, 0.28, -0.3, { rz: Math.PI / 2 });
      this.mk(tr, new THREE.CylinderGeometry(0.17, 0.17, 0.12, 12), wheel, sx, 0.17, 0.36, { rz: Math.PI / 2 });
    }
    pg.add(tr);
    this.group.add(pg);
  }

  private buildZone11Court(): void {
    const g = new THREE.Group();
    g.name = "Zone11_DiamondAndCourt";
    const h = FARM_MAP.circles.find((c) => c.id === "farm11-hoop")!;
    const hoop = new THREE.Group();
    hoop.position.set(h.x, this.groundAt(h.x, h.z), h.z);
    hoop.rotation.y = Math.PI / 2;
    this.mk(hoop, new THREE.CylinderGeometry(0.07, 0.09, 2.7, 8), this.m.cedar, 0, 1.35, 0);
    this.box(hoop, 1.4, 0.95, 0.07, this.m.trim, 0, 2.55, 0.14);
    const rim = this.mk(hoop, new THREE.TorusGeometry(0.24, 0.03, 8, 16), this.m.ribbon, 0, 2.2, 0.46);
    rim.rotation.x = Math.PI / 2;
    g.add(hoop);
    const dia = FARM_PATCHES.find((p) => p.id === "baseball-diamond");
    if (dia) {
      const half = dia.w / 2 * 0.88;
      for (const [bx, bz] of [
        [0, -half],
        [half, 0],
        [0, half],
        [-half, 0],
      ] as const) {
        const wx = dia.center[0] + bx;
        const wz = dia.center[1] + bz;
        this.box(g, 0.4, 0.07, 0.4, this.m.trim, wx, this.groundAt(wx, wz) + 0.04, wz, { ry: Math.PI / 4 });
      }
    }
    this.group.add(g);
  }

  // ── Zone 12 Veggie Garden ──
  private buildZone12Garden(): void {
    const g = new THREE.Group();
    g.name = "Zone12_VeggieGarden";
    const m = this.m;
    const carrot = new THREE.MeshStandardMaterial({ color: "#e27b2c", roughness: 1, metalness: 0 });
    const eggplant = new THREE.MeshStandardMaterial({ color: "#5e3678", roughness: 1, metalness: 0 });
    FARM_MAP.buildings
      .filter((b) => b.id.startsWith("farm12-bed"))
      .forEach((b, kind) => {
        const bw = b.maxX - b.minX;
        const bd = b.maxZ - b.minZ;
        const bed = new THREE.Group();
        bed.position.set((b.minX + b.maxX) / 2, this.groundAt((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2), (b.minZ + b.maxZ) / 2);
        this.box(bed, bw, 0.46, bd, m.cedar, 0, 0.23, 0);
        this.box(bed, bw - 0.24, 0.1, bd - 0.24, m.soil, 0, 0.46, 0);
        for (let i = 0; i < 8; i++) {
          const vx = -bw / 2 + 0.45 + (i % 4) * ((bw - 0.9) / 3);
          const vz = i < 4 ? -bd * 0.2 : bd * 0.2;
          if (kind === 0) {
            this.mk(bed, new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), m.cedarDark, vx, 0.9, vz);
            this.mk(bed, new THREE.SphereGeometry(0.22, 8, 6), m.pine, vx, 0.7, vz);
            this.mk(bed, new THREE.SphereGeometry(0.09, 8, 6), m.ribbon, vx + 0.12, 0.82, vz + 0.1);
          } else if (kind === 1) {
            this.mk(bed, new THREE.SphereGeometry(0.22, 8, 6), m.oakA, vx, 0.68, vz);
            const e = this.mk(bed, new THREE.CapsuleGeometry(0.08, 0.16, 4, 6), eggplant, vx + 0.1, 0.66, vz + 0.1);
            e.rotation.z = 0.3;
          } else if (kind === 2) {
            const cab = this.mk(bed, new THREE.SphereGeometry(0.26, 10, 8), m.oakB, vx, 0.66, vz);
            cab.scale.set(1.1, 0.82, 1.1);
          } else {
            this.mk(bed, new THREE.ConeGeometry(0.14, 0.34, 6), m.pine, vx, 0.7, vz);
            this.mk(bed, new THREE.CylinderGeometry(0.07, 0.04, 0.16, 6), carrot, vx, 0.52, vz);
          }
        }
        g.add(bed);
      });
    const tr = FARM_MAP.buildings.find((b) => b.id === "farm12-trellis")!;
    const trellis = new THREE.Group();
    const tcx = (tr.minX + tr.maxX) / 2;
    const tcz = (tr.minZ + tr.maxZ) / 2;
    trellis.position.set(tcx, this.groundAt(tcx, tcz), tcz);
    for (let p = -4; p <= 4; p++) {
      this.mk(trellis, new THREE.CylinderGeometry(0.035, 0.04, 2.1, 6), m.cedarDark, p * 0.55, 1.05, 0);
      this.mk(trellis, new THREE.CylinderGeometry(0.12, 0.15, 1.6, 6), m.pine, p * 0.55, 0.95, 0.03);
    }
    this.box(trellis, 5.0, 0.1, 0.1, m.cedar, 0, 2.05, 0);
    g.add(trellis);
    const sh = FARM_MAP.buildings.find((b) => b.id === "farm12-shed")!;
    const shed = new THREE.Group();
    const scx = (sh.minX + sh.maxX) / 2;
    const scz = (sh.minZ + sh.maxZ) / 2;
    shed.position.set(scx, this.groundAt(scx, scz), scz);
    const sw = sh.maxX - sh.minX;
    const sd = sh.maxZ - sh.minZ;
    this.box(shed, sw, 1.8, sd, m.cedar, 0, 0.9, 0);
    this.box(shed, 0.7, 1.4, 0.08, m.cedarDark, 0, 0.7, sd / 2 + 0.04);
    const sr = this.mk(shed, new THREE.ConeGeometry(sw * 0.82, 0.9, 4), m.shingle, 0, 2.2, 0);
    sr.rotation.y = Math.PI / 4;
    const ss = this.mk(shed, new THREE.ConeGeometry(sw * 0.86, 0.8, 4), m.snow, 0, 2.3, 0);
    ss.rotation.y = Math.PI / 4;
    g.add(shed);
    this.group.add(g);
  }

  private buildZone13Coop(): void {
    const m = this.m;
    const b = FARM_MAP.buildings.find((x) => x.id === "farm13-coop")!;
    const coop = new THREE.Group();
    coop.name = "Zone13_ChickenCoop";
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    coop.position.set(cx, this.groundAt(cx, cz), cz);
    const W = b.maxX - b.minX;
    const D = b.maxZ - b.minZ;
    for (const [px, pz] of [
      [-W / 2 + 0.2, -D / 2 + 0.2],
      [W / 2 - 0.2, -D / 2 + 0.2],
      [-W / 2 + 0.2, D / 2 - 0.2],
      [W / 2 - 0.2, D / 2 - 0.2],
    ] as const) {
      this.box(coop, 0.18, 0.9, 0.18, m.cedarDark, px, 0.45, pz);
    }
    this.box(coop, W, 1.5, D, m.cedar, 0, 1.65, 0);
    this.box(coop, 0.7, 0.9, 0.08, m.cedarDark, 0, 1.4, D / 2 + 0.04);
    for (const s of [-1, 1] as const) {
      this.box(coop, W * 0.62, 0.12, D + 0.7, m.shingle, s * W * 0.27, 2.75, 0, { rz: s * -0.6 });
      this.box(coop, W * 0.64, 0.12, D + 0.74, m.snow, s * W * 0.27, 2.86, 0, { rz: s * -0.6 });
    }
    // Cleated ramp + nesting box
    const ramp = this.box(coop, 0.7, 0.08, 1.9, m.cedar, 0, 0.5, D / 2 + 0.9, { rx: 0.5 });
    ramp.castShadow = true;
    for (let c = 0; c < 5; c++) this.box(coop, 0.7, 0.05, 0.05, m.cedarDark, 0, 0.18 + c * 0.2, D / 2 + 0.35 + c * 0.38, { rx: 0.5 });
    this.box(coop, 0.8, 0.7, 0.7, m.cedar, W / 2 + 0.4, 1.6, 0);
    this.group.add(coop);
  }

  // ── Zone 14: pond (D-7), arched bridge, dock ──
  private buildZone14PondAndBridge(iceTex: THREE.Texture | null): void {
    const g = new THREE.Group();
    g.name = "Zone14_DuckPondAndArchedBridge";
    const m = this.m;
    const iceMat = new THREE.MeshStandardMaterial({ ...(iceTex ? { map: iceTex } : {}), color: "#cde6f8", roughness: 0.7, metalness: 0 });
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.05, 48), iceMat);
    pond.scale.set(POND_ICE_RX, 1, POND_ICE_RZ);
    pond.position.set(POND_CENTER_X, -0.16, POND_CENTER_Z);
    pond.receiveShadow = true;
    g.add(pond);

    // Icy stream ribbon following the JSON polyline, nestled in the depression
    const pts = FARM_STREAM_POINTS;
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const samples: { x: number; z: number; nx: number; nz: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      samples.push({ x: pts[i]![0], z: pts[i]![1], nx: -dz / l, nz: dx / l });
    }
    samples.forEach((s, i) => {
      for (const side of [-1, 1]) {
        const x = s.x + s.nx * side * FARM_STREAM_HALF_WIDTH * 0.96;
        const z = s.z + s.nz * side * FARM_STREAM_HALF_WIDTH * 0.96;
        verts.push(x, -0.13, z);
        uvs.push(side < 0 ? 0 : 1, i * 0.5);
      }
      if (i < samples.length - 1) {
        const o = i * 2;
        idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      }
    });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    sg.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    sg.setIndex(idx);
    sg.computeVertexNormals();
    const stream = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ ...(iceTex ? { map: iceTex } : {}), color: "#cde6f8", roughness: 0.7, metalness: 0, side: THREE.DoubleSide }));
    stream.name = "IcyStream";
    stream.receiveShadow = true;
    g.add(stream);

    // Dock inside the fenced pond edge
    const dock = new THREE.Group();
    dock.position.set(POND_CENTER_X + 4.3, 0.0, POND_CENTER_Z - 0.4);
    dock.rotation.y = 0.15;
    for (let p = 0; p < 8; p++) this.box(dock, 0.32, 0.09, 1.5, m.cedar, -1.3 + p * 0.37, 0.06, 0);
    this.box(dock, 2.9, 0.05, 1.4, m.snow, 0, 0.13, 0);
    for (const [px, pz] of [
      [-1.3, -0.65],
      [1.2, -0.65],
      [-1.3, 0.65],
      [1.2, 0.65],
    ] as const) {
      this.mk(dock, new THREE.CylinderGeometry(0.09, 0.1, 0.6, 8), m.cedarDark, px, -0.12, pz);
    }
    g.add(dock);

    // Law 9 open arched footbridge: planks follow archedBridgeDeckHeight 1:1
    const bridge = new THREE.Group();
    bridge.name = "Zone14_ArchedWoodenFootbridge";
    bridge.userData.crownM = BRIDGE_CROWN_Y;
    const plankCount = 26;
    const spanLen = BRIDGE_HALF_SPAN_X * 2;
    const deckW = BRIDGE_HALF_WIDTH_Z * 2;
    for (let i = 0; i < plankCount; i++) {
      const x = BRIDGE_CENTER_X - BRIDGE_HALF_SPAN_X + ((i + 0.5) / plankCount) * spanLen;
      const y = archedBridgeDeckHeight(x);
      const slope = Math.atan2(archedBridgeDeckHeight(x + 0.08) - archedBridgeDeckHeight(x - 0.08), 0.16);
      const plank = this.box(bridge, spanLen / plankCount - 0.02, 0.1, deckW, m.cedar, x, y - 0.05, BRIDGE_CENTER_Z, { rz: slope });
      plank.receiveShadow = true;
    }
    for (const side of [-1, 1] as const) {
      const zEdge = BRIDGE_CENTER_Z + side * (BRIDGE_HALF_WIDTH_Z + 0.06);
      const strP: THREE.Vector3[] = [];
      const topP: THREE.Vector3[] = [];
      const midP: THREE.Vector3[] = [];
      for (let i = 0; i <= 18; i++) {
        const x = BRIDGE_CENTER_X - BRIDGE_HALF_SPAN_X + (i / 18) * spanLen;
        const y = archedBridgeDeckHeight(x);
        strP.push(new THREE.Vector3(x, y - 0.16, zEdge));
        topP.push(new THREE.Vector3(x, y + 1.0, zEdge + side * 0.1));
        midP.push(new THREE.Vector3(x, y + 0.55, zEdge + side * 0.05));
      }
      bridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strP), 28, 0.1, 6, false), m.cedarDark));
      bridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topP), 28, 0.08, 6, false), m.cedar));
      bridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midP), 28, 0.06, 6, false), m.cedar));
      for (let p = 0; p <= 8; p++) {
        const x = BRIDGE_CENTER_X - BRIDGE_HALF_SPAN_X + (p / 8) * spanLen;
        const y = archedBridgeDeckHeight(x);
        const end = p === 0 || p === 8;
        const ph = end ? 1.2 : 1.05;
        const post = this.box(bridge, end ? 0.2 : 0.13, ph, end ? 0.2 : 0.13, end ? m.cedarDark : m.cedar, x, y + ph * 0.45, zEdge + side * 0.05, { rx: side * 0.1 });
        post.castShadow = true;
        if (end) {
          const cap = this.mk(bridge, new THREE.SphereGeometry(0.13, 8, 6), m.snow, x, y + ph * 0.95, zEdge + side * 0.08, { cast: false });
          cap.scale.set(1, 0.55, 1);
        }
      }
    }
    g.add(bridge);

    // Cattails on the safe shoreline
    const head = new THREE.MeshStandardMaterial({ color: "#5c3926", roughness: 1, metalness: 0 });
    for (const [rx, rz] of [
      [POND_CENTER_X - 7.6, POND_CENTER_Z - 1.5],
      [POND_CENTER_X - 7.5, POND_CENTER_Z + 1.4],
      [POND_CENTER_X + 7.4, POND_CENTER_Z + 1.2],
      [POND_CENTER_X + 1.2, POND_CENTER_Z + 5.0],
    ] as const) {
      for (let k = 0; k < 3; k++) {
        const wx = rx + (k - 1) * 0.16;
        const y = this.groundAt(wx, rz);
        this.mk(g, new THREE.CylinderGeometry(0.025, 0.035, 1.1 + k * 0.15, 6), m.pine, wx, y + 0.55, rz, { rz: (k - 1) * 0.12 });
        this.mk(g, new THREE.CapsuleGeometry(0.055, 0.2, 4, 6), head, wx + (k - 1) * 0.03, y + 1.1 + k * 0.12, rz);
      }
    }
    this.group.add(g);
  }

  private buildZone15PigPen(iceTex: THREE.Texture | null): void {
    const g = new THREE.Group();
    g.name = "Zone15_PigPenExtras";
    const m = this.m;
    const t = FARM_MAP.circles.find((c) => c.id === "farm15-trough")!;
    const trough = new THREE.Group();
    trough.position.set(t.x, this.groundAt(t.x, t.z), t.z);
    this.mk(trough, new THREE.CylinderGeometry(0.62, 0.56, 0.5, 18), m.cedarDark, 0, 0.25, 0);
    const band = this.mk(trough, new THREE.TorusGeometry(0.6, 0.025, 6, 20), m.iron, 0, 0.34, 0);
    band.rotation.x = Math.PI / 2;
    this.mk(trough, new THREE.CylinderGeometry(0.55, 0.55, 0.05, 18), new THREE.MeshStandardMaterial({ ...(iceTex ? { map: iceTex } : {}), color: "#76b4dc", roughness: 0.8, metalness: 0 }), 0, 0.46, 0);
    g.add(trough);
    // Galvanized tub by the shelter
    const tub = new THREE.Group();
    tub.position.set(-0.6, this.groundAt(-0.6, 17.4), 17.4);
    this.mk(tub, new THREE.CylinderGeometry(0.5, 0.42, 0.42, 16), new THREE.MeshStandardMaterial({ color: "#9aa3ab", roughness: 1, metalness: 0 }), 0, 0.21, 0);
    g.add(tub);
    this.group.add(g);
  }

  // ── Fences (0.55H) & hinged X-gates ──
  private buildFences(): void {
    const posts: MatrixTransform[] = [];
    const rails: MatrixTransform[] = [];
    const fh = FARM_HEIGHTS_M.fence;
    for (const run of FARM_FENCE_RUNS) {
      for (let i = 0; i < run.pts.length - 1; i++) {
        const a = run.pts[i]!;
        const b = run.pts[i + 1]!;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const yaw = Math.atan2(-dz, dx);
        const segs = Math.max(1, Math.round(len / 2.0));
        for (let s = 0; s < segs; s++) {
          const x0 = a[0] + (dx * s) / segs;
          const z0 = a[1] + (dz * s) / segs;
          const x1 = a[0] + (dx * (s + 1)) / segs;
          const z1 = a[1] + (dz * (s + 1)) / segs;
          const y0 = this.groundAt(x0, z0);
          const y1 = this.groundAt(x1, z1);
          const segLen = Math.hypot(x1 - x0, z1 - z0);
          posts.push({ x: x0, y: y0, z: z0, rotY: yaw, sx: 1, sy: 1, sz: 1 });
          if (i === run.pts.length - 2 && s === segs - 1) posts.push({ x: x1, y: y1, z: z1, rotY: yaw, sx: 1, sy: 1, sz: 1 });
          const pitch = Math.atan2(y1 - y0, segLen);
          for (const k of [0.47, 0.9]) {
            rails.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 + fh * k - 0.04, z: (z0 + z1) / 2, rotY: yaw, pitch, sx: segLen + 0.04, sy: 1, sz: 1 });
          }
        }
      }
    }
    const fenceGroup = new THREE.Group();
    fenceGroup.name = "InstancedHoneyCedarFences";
    fenceGroup.userData.heightM = fh;
    const postGeo = new THREE.BoxGeometry(0.18, fh + 0.06, 0.18);
    postGeo.translate(0, (fh + 0.06) / 2, 0);
    const capGeo = new THREE.SphereGeometry(0.13, 8, 6);
    capGeo.scale(1, 0.55, 1);
    capGeo.translate(0, fh + 0.08, 0);
    const railGeo = new THREE.BoxGeometry(1.0, 0.12, 0.07);
    fenceGroup.add(
      buildInstanced(postGeo, this.m.cedarDark, posts, true, "FencePosts"),
      buildInstanced(capGeo, this.m.snow, posts, false, "FencePostSnowCaps"),
      buildInstanced(railGeo, this.m.cedar, rails, true, "FenceRails"),
    );
    this.group.add(fenceGroup);

    // Hinged open X-braced honey-cedar gates (0.55H), matching AS-01A_HoneyCedar_Fence_Gate
    for (const gt of FARM_GATES) {
      const gate = new THREE.Group();
      gate.name = `Gate:${gt.fenceId}`;
      gate.userData.heightM = FARM_HEIGHTS_M.gate;
      gate.position.set(gt.x, this.groundAt(gt.x, gt.z), gt.z);
      gate.rotation.y = gt.yaw + gt.open;
      const gw = gt.width - 0.1;
      const gh = FARM_HEIGHTS_M.gate;
      const frame = this.m.cedar;
      this.box(gate, gw, 0.1, 0.07, frame, gw / 2, gh - 0.1, 0);
      this.box(gate, gw, 0.1, 0.07, frame, gw / 2, 0.22, 0);
      this.box(gate, 0.1, gh, 0.08, frame, 0.05, gh / 2, 0);
      this.box(gate, 0.1, gh, 0.08, frame, gw - 0.05, gh / 2, 0);
      const dl = Math.hypot(gw - 0.2, gh - 0.36);
      const da = Math.atan2(gh - 0.36, gw - 0.2);
      for (const sg of [-1, 1]) this.box(gate, dl, 0.08, 0.06, frame, gw / 2, gh / 2 + 0.05, 0, { rz: sg * da });
      for (const hy of [0.3, gh - 0.2]) this.box(gate, 0.26, 0.05, 0.1, this.m.iron, 0.14, hy, 0);
      this.group.add(gate);
    }
  }

  // ── Forest: seeded scatter that respects every building, fence, road and water body ──
  private buildForest(): void {
    const m = this.m;
    const rand = seededRng(70404);
    const pines: MatrixTransform[] = [];
    const birches: MatrixTransform[] = [];
    for (const band of FARM_FOREST_BANDS) {
      const placed: [number, number][] = [];
      const [x0, z0, x1, z1] = band.rect;
      const tryPlace = (count: number, kind: "pine" | "birch"): void => {
        let n = 0;
        let tries = 0;
        while (n < count && tries < count * 60) {
          tries++;
          const x = x0 + rand() * (x1 - x0);
          const z = z0 + rand() * (z1 - z0);
          if (!isFarmBuildClear(x, z, 1.3)) continue;
          if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < band.minSpacing)) continue;
          placed.push([x, z]);
          const y = this.groundAt(x, z);
          const s = kind === "pine" ? 0.95 + rand() * 0.55 : 0.9 + rand() * 0.4;
          const t: MatrixTransform = { x, y, z, rotY: rand() * Math.PI * 2, sx: s, sy: s * (0.92 + rand() * 0.2), sz: s };
          (kind === "pine" ? pines : birches).push(t);
          n++;
        }
      };
      tryPlace(band.pines, "pine");
      tryPlace(band.birches, "birch");
    }
    // Shrubs hugging clearings & road edges
    const shrubs: MatrixTransform[] = [];
    let tries = 0;
    while (shrubs.length < 46 && tries < 3000) {
      tries++;
      const wb = FARM_WALK_BOUNDS;
      const x = wb.minX + 1 + rand() * (wb.maxX - wb.minX - 2);
      const z = wb.minZ + 1 + rand() * (wb.maxZ - wb.minZ - 2);
      if (!isFarmBuildClear(x, z, 0.9)) continue;
      if (isFarmBuildClear(x, z, 3.2)) continue; // only near things (edges of roads, fences, buildings)
      const s = 0.75 + rand() * 0.6;
      shrubs.push({ x, y: this.groundAt(x, z), z, rotY: rand() * Math.PI * 2, sx: s * 1.2, sy: s * 0.85, sz: s * 1.1 });
    }

    const forest = new THREE.Group();
    forest.name = "InstancedSnowyForest";
    // Pines: trunk + 3 felt tiers + snow cap (instanced)
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 1.3, 7);
    trunk.translate(0, 0.65, 0);
    const tier = (r: number, h: number, y: number): THREE.BufferGeometry => {
      const c = new THREE.ConeGeometry(r, h, 10);
      c.translate(0, y + h / 2, 0);
      return c;
    };
    forest.add(
      buildInstanced(trunk, m.cedarDark, pines, true, "PineTrunks"),
      buildInstanced(tier(1.6, 2.1, 1.0), m.pine, pines, true, "PineTier1"),
      buildInstanced(tier(1.25, 1.8, 2.5), m.pineDark, pines, true, "PineTier2"),
      buildInstanced(tier(0.9, 1.6, 3.8), m.pine, pines, true, "PineTier3"),
      buildInstanced(tier(0.62, 1.1, 5.0), m.snow, pines, false, "PineSnowCaps"),
    );
    // Birches: bark trunk, forked limb, 4 organic felt lobes + snow caps
    const rot = (t: MatrixTransform, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): MatrixTransform => {
      const c = Math.cos(t.rotY);
      const s = Math.sin(t.rotY);
      return { x: t.x + (ox * c + oz * s) * t.sx, y: t.y + oy * t.sy, z: t.z + (-ox * s + oz * c) * t.sz, rotY: t.rotY + ox * 1.4, sx: t.sx * sx, sy: t.sy * sy, sz: t.sz * sz };
    };
    const bTrunk = new THREE.CylinderGeometry(0.11, 0.17, 3.6, 8);
    bTrunk.translate(0, 1.8, 0);
    const bFork = new THREE.CylinderGeometry(0.06, 0.1, 1.5, 7);
    bFork.rotateZ(-0.36);
    bFork.translate(0.3, 3.4, 0);
    const lobe = new THREE.DodecahedronGeometry(0.95, 1);
    const cap = new THREE.DodecahedronGeometry(0.88, 1);
    cap.scale(1, 0.5, 1);
    const lobeSets: readonly [number, number, number, number, number, number, THREE.Material][] = [
      [0, 4.5, 0, 1.15, 0.9, 1.05, m.oakA],
      [-0.8, 3.9, 0.4, 0.92, 0.76, 0.88, m.oakC],
      [0.85, 4.0, -0.3, 0.96, 0.78, 0.9, m.oakA],
      [0.1, 3.8, -0.8, 0.84, 0.72, 0.84, m.oakC],
    ];
    forest.add(buildInstanced(bTrunk, m.birch, birches, true, "BirchTrunks"), buildInstanced(bFork, m.birch, birches, true, "BirchForks"));
    for (const [ox, oy, oz, sx, sy, sz, mat] of lobeSets) {
      forest.add(buildInstanced(lobe, mat, birches.map((t) => rot(t, ox, oy, oz, sx, sy, sz)), true, "BirchLobes"));
    }
    for (const [ox, oy, oz, sx, sy, sz] of lobeSets.slice(0, 3)) {
      forest.add(buildInstanced(cap, m.snow, birches.map((t) => rot(t, ox, oy + sy * 0.55, oz, sx, sy, sz)), false, "BirchSnowCaps"));
    }
    // Shrubs
    const shrub = new THREE.DodecahedronGeometry(0.9, 1);
    shrub.translate(0, 0.45, 0);
    const shrubCap = new THREE.DodecahedronGeometry(0.85, 1);
    shrubCap.scale(1, 0.5, 1);
    shrubCap.translate(0, 0.85, 0);
    forest.add(buildInstanced(shrub, m.pineDark, shrubs, true, "Shrubs"), buildInstanced(shrubCap, m.snow, shrubs, false, "ShrubSnow"));
    this.group.add(forest);

    // Hay bales: round bales in the hayfield, rectangular bales by the barn & pig pen
    const hay = FARM_PATCHES.find((p) => p.id === "hayfield")!;
    const round: MatrixTransform[] = [];
    for (let i = 0; i < 6; i++) {
      const x = hay.center[0] + ((i % 3) - 1) * 1.15 + (i > 2 ? 0.45 : 0);
      const z = hay.center[1] + (i < 3 ? -1.4 : 1.2);
      round.push({ x, y: this.groundAt(x, z), z, rotY: 0.4 * i, sx: 1, sy: 1, sz: 1 });
    }
    const rGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.95, 16);
    rGeo.rotateZ(Math.PI / 2);
    rGeo.translate(0, 0.62, 0);
    const rCap = new THREE.BoxGeometry(0.9, 0.1, 0.85);
    rCap.translate(0, 1.26, 0);
    forest.add(buildInstanced(rGeo, m.hay, round, true, "RoundHayBales"), buildInstanced(rCap, m.snow, round, false, "RoundBaleSnow"));
    const bales = FARM_MAP.buildings.find((b) => b.id === "farm04-bales")!;
    const rect: MatrixTransform[] = [];
    for (let i = 0; i < 6; i++) {
      const col = i % 3;
      const layer = Math.floor(i / 3);
      const x = bales.minX + 0.55 + (col % 2) * 0.9 + layer * 0.3;
      const z = bales.minZ + 0.5 + Math.floor(col / 2) * 0.9;
      rect.push({ x, y: this.groundAt(x, z) + layer * 0.55, z, rotY: 0.1 * i, sx: 1, sy: 1, sz: 1 });
    }
    for (const [x, z] of [
      [-0.2, 12.9],
      [4.6, 14.2],
    ] as const) rect.push({ x, y: this.groundAt(x, z), z, rotY: 0.4, sx: 1, sy: 1, sz: 1 });
    const bGeo = new THREE.BoxGeometry(0.95, 0.55, 0.65);
    bGeo.translate(0, 0.28, 0);
    const bCap = new THREE.BoxGeometry(0.92, 0.07, 0.62);
    bCap.translate(0, 0.58, 0);
    forest.add(buildInstanced(bGeo, m.hay, rect, true, "RectHayBales"), buildInstanced(bCap, m.snow, rect, false, "RectBaleSnow"));
  }

  // ── GLB landmarks ──
  private syncHeroLandmarks(): void {
    if (typeof window === "undefined" || this.mountedLandmarks.size === WINTER_FARM_LANDMARKS.length) return;
    for (const spec of WINTER_FARM_LANDMARKS) {
      if (this.mountedLandmarks.has(spec.id) || hasGltfFailed(spec.url)) continue;
      const gltf = loadCachedGltf(spec.url, () => this.syncHeroLandmarks());
      if (!gltf) continue;
      const entry = this.landmarkEntries.get(spec.id);
      if (!entry) continue;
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
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        for (const mt of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          if (mt instanceof THREE.MeshStandardMaterial) {
            mt.roughness = Math.max(0.85, mt.roughness);
            mt.metalness = Math.min(0.05, mt.metalness);
          }
        }
      });
      // Remove the procedural fallback entirely so no stray fallback wall can linger
      entry.fallback.visible = false;
      entry.fallback.removeFromParent();
      entry.fallback.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      entry.anchor.add(clone);
      this.mountedLandmarks.add(spec.id);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  update(timeSec: number, voiceEnergy = 0, beat = 0): void {
    this.syncHeroLandmarks();
    const stepped = Math.floor(timeSec * 12) / 12;
    const b0 = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);
    const b1 = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2 + Math.PI);
    const flicker = 1 + 0.04 * Math.sin(stepped * 4.5) + voiceEnergy * 0.18 + b0 * 0.07;
    for (const w of this.warmLights) w.light.intensity = w.baseIntensity * flicker;
    for (const h of this.beatHaloMats) {
      const bp = h.parity === 0 ? b0 : b1;
      h.mat.opacity = Math.min(0.85, h.baseOpacity * (0.74 + bp * 0.52 + voiceEnergy * 0.65));
    }
    if (this.weathervaneHub) this.weathervaneHub.rotation.y = Math.sin(timeSec * 0.45) * 0.52;
    if (this.pavilionBellPivot) this.pavilionBellPivot.rotation.z = Math.sin(timeSec * 1.65) * (0.08 + voiceEnergy * 0.22);
    if (this.schoolBellPivot) this.schoolBellPivot.rotation.z = Math.sin(timeSec * 1.9 + 1) * (0.05 + voiceEnergy * 0.2);
    for (const p of this.smokePlumes) {
      p.group.rotation.y = Math.sin(timeSec * 0.3 + p.phase) * 0.35;
      p.group.rotation.z = Math.sin(timeSec * 0.5 + p.phase * 2) * 0.05;
    }
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometries.add(obj.geometry);
      for (const mt of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(mt);
    });
    this.group.removeFromParent();
    for (const g of geometries) g.dispose();
    for (const mt of materials) mt.dispose();
    for (const t of this.textures) t.dispose();
  }
}

export { FARM_STREAM_HALF_WIDTH, POND_FENCE_RX, POND_FENCE_RZ, BRIDGE_HALF_WIDTH_Z };
