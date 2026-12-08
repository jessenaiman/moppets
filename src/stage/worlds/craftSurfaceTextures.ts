import * as THREE from "three";
import { getSlotActiveUrl, subscribeAssetSlot } from "../studio404AssetSlots.ts";

export type CraftTextureId =
  | "crimson-barn-planks"
  | "honey-cedar-wood"
  | "scalloped-wood-shingles"
  | "river-stone-masonry"
  | "sculpted-cotton-snow"
  | "wool-felt-heathered"
  | "natural-cork"
  | "studio-linen"
  | "indigo-denim"
  | "scarred-stage-timber"
  | "corrugated-kraft"
  | "navy-quilted-gobo";

type Pattern = "planks" | "shingles" | "masonry" | "fiber" | "quilt" | "corrugated";
interface Spec {
  base: number;
  pattern: Pattern;
  seam: number; // seam darkness 0..1
  grain: number; // grain strength 0..1
  cells?: number; // pattern subdivision
  fiber?: number; // fine fibre noise
}

const SPECS: Record<CraftTextureId, Spec> = {
  "crimson-barn-planks": { base: 0x9a2420, pattern: "planks", seam: 0.55, grain: 0.35, cells: 6 },
  "honey-cedar-wood": { base: 0xb07a4b, pattern: "planks", seam: 0.4, grain: 0.5, cells: 4 },
  "scalloped-wood-shingles": { base: 0x6b4431, pattern: "shingles", seam: 0.5, grain: 0.3, cells: 6 },
  "river-stone-masonry": { base: 0x7d7a75, pattern: "masonry", seam: 0.6, grain: 0.25, cells: 5 },
  "sculpted-cotton-snow": { base: 0xf4f7fc, pattern: "fiber", seam: 0, grain: 0.08, fiber: 0.06 },
  "wool-felt-heathered": { base: 0x8a8f86, pattern: "fiber", seam: 0, grain: 0.15, fiber: 0.14 },
  "natural-cork": { base: 0xb98a5a, pattern: "fiber", seam: 0, grain: 0.3, fiber: 0.25 },
  "studio-linen": { base: 0xd9d0bd, pattern: "fiber", seam: 0, grain: 0.1, fiber: 0.12 },
  "indigo-denim": { base: 0x2c3f66, pattern: "fiber", seam: 0, grain: 0.12, fiber: 0.2 },
  "scarred-stage-timber": { base: 0x594332, pattern: "planks", seam: 0.6, grain: 0.45, cells: 5 },
  "corrugated-kraft": { base: 0xb98b5e, pattern: "corrugated", seam: 0.3, grain: 0.2, cells: 10 },
  "navy-quilted-gobo": { base: 0x1f2d42, pattern: "quilt", seam: 0.55, grain: 0.1, cells: 4 },
};

const SIZE = 256;

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Periodic value noise so tiles wrap seamlessly. */
function noise(u: number, v: number, fx: number, fy: number, seed: number): number {
  const x = u * fx;
  const y = v * fy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const w = (n: number, m: number) => ((n % m) + m) % m;
  const a = hash(w(x0, fx), w(y0, fy), seed);
  const b = hash(w(x0 + 1, fx), w(y0, fy), seed);
  const c = hash(w(x0, fx), w(y0 + 1, fy), seed);
  const d = hash(w(x0 + 1, fx), w(y0 + 1, fy), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function buildPixels(id: CraftTextureId): Uint8ClampedArray {
  const spec = SPECS[id];
  const seed = id.length * 31 + id.charCodeAt(0);
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const br = (spec.base >> 16) & 255;
  const bg = (spec.base >> 8) & 255;
  const bb = spec.base & 255;
  const cells = spec.cells ?? 4;
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const u = px / SIZE;
      const v = py / SIZE;
      let shade = 1;
      let seam = 0;
      const coarse = noise(u, v, 4, 4, seed) - 0.5;
      shade += coarse * 0.18;
      switch (spec.pattern) {
        case "planks": {
          const col = Math.floor(u * cells);
          const fu = u * cells - col;
          seam = Math.max(seam, fu < 0.04 || fu > 0.97 ? 1 : 0);
          shade += (hash(col, 0, seed) - 0.5) * 0.25;
          // long vertical grain, warped
          const warp = noise(u, v, 3, 2, seed + 1) * 0.6;
          const g = noise(u + warp * 0.02, v, cells * 14, 3, seed + 2);
          shade += (g - 0.5) * spec.grain * 1.4;
          // butt joints
          const rows = 2;
          const rv = (v * rows + hash(col, 1, seed)) % 1;
          if (rv < 0.012) seam = Math.max(seam, 0.7);
          break;
        }
        case "shingles": {
          const rows = cells;
          const row = Math.floor(v * rows);
          const fv = v * rows - row;
          const off = row % 2 ? 0.5 : 0;
          const cols = cells;
          const cu = (u * cols + off) % cols;
          const col = Math.floor(cu);
          const fu = cu - col;
          const scallop = 0.78 + 0.22 * Math.cos((fu - 0.5) * Math.PI) * 0;
          const dist = Math.hypot(fu - 0.5, (fv - 0.15) * 0.9);
          if (fv > 0.78 && Math.hypot((fu - 0.5) * 1.0, (fv - 0.78) * 1.8) > 0.5 * scallop) seam = 0.9;
          if (fu < 0.04 || fu > 0.96) seam = Math.max(seam, 0.8);
          if (fv < 0.12) shade -= (0.12 - fv) * 1.2; // shadow under overlap
          shade += (hash(col, row, seed) - 0.5) * 0.35 + (dist < 0 ? 0 : 0);
          shade += (noise(u, v, 40, 8, seed + 3) - 0.5) * spec.grain;
          break;
        }
        case "masonry": {
          const rows = cells;
          const row = Math.floor(v * rows);
          const fv = v * rows - row;
          const off = hash(row, 5, seed) * 0.5;
          const cols = cells;
          const cu = (u * cols + off * cols * 0 + off) % cols;
          const col = Math.floor(cu);
          const fu = cu - col;
          const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
          const round = Math.min(1, edge / 0.14);
          seam = edge < 0.06 ? 1 : 0;
          shade += (hash(col, row, seed + 7) - 0.5) * 0.4 - (1 - round) * 0.12;
          shade += (noise(u, v, 30, 30, seed + 4) - 0.5) * spec.grain;
          break;
        }
        case "quilt": {
          const du = (u + v) * cells;
          const dv = (u - v + 1) * cells;
          const fu = du - Math.floor(du);
          const fv = dv - Math.floor(dv);
          const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
          seam = edge < 0.035 ? 1 : 0;
          shade += Math.min(0.2, edge * 0.5) - 0.06; // puffed centres
          shade += (noise(u, v, 96, 96, seed + 5) - 0.5) * 0.15;
          break;
        }
        case "corrugated": {
          const wave = Math.sin(u * cells * Math.PI * 2);
          shade += wave * 0.14;
          seam = 0;
          shade += (noise(u, v, 64, 8, seed + 6) - 0.5) * spec.grain;
          break;
        }
        case "fiber": {
          const f = spec.fiber ?? 0.1;
          shade += (noise(u, v, 128, 128, seed + 8) - 0.5) * f * 2;
          shade += (noise(u, v, 64, 8, seed + 9) - 0.5) * f;
          shade += (noise(u, v, 8, 64, seed + 10) - 0.5) * f;
          shade += (noise(u, v, 24, 24, seed + 11) - 0.5) * spec.grain;
          break;
        }
      }
      shade *= 1 - seam * spec.seam;
      const i = (py * SIZE + px) * 4;
      data[i] = br * shade;
      data[i + 1] = bg * shade;
      data[i + 2] = bb * shade;
      data[i + 3] = 255;
    }
  }
  return data;
}

const cache = new Map<string, THREE.Texture>();
const pixelCache = new Map<CraftTextureId, Uint8ClampedArray>();
const kraftTextures = new Set<THREE.Texture>();
let kraftSubscribed = false;
const craftTexLoader = typeof THREE !== "undefined" ? new THREE.TextureLoader() : null;

function loadCraftSurfaceImage(tex: THREE.Texture, url: string): void {
  if (!craftTexLoader || typeof window === "undefined" || typeof Image === "undefined") return;
  craftTexLoader.load(
    url,
    (loaded) => {
      tex.image = loaded.image;
      tex.flipY = true;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
    },
    undefined,
    () => {
      /* keep procedural fallback */
    },
  );
}

function makeProcedural(id: CraftTextureId): THREE.Texture {
  let px = pixelCache.get(id);
  if (!px) {
    px = buildPixels(id);
    pixelCache.set(id, px);
  }
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.putImageData(new ImageData(new Uint8ClampedArray(px), SIZE, SIZE), 0, 0);
      return new THREE.Texture(canvas);
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(px.buffer.slice(0)), SIZE, SIZE, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function getCraftSurfaceTexture(id: CraftTextureId, repeatX = 1, repeatY = 1): THREE.Texture {
  const key = `${id}|${repeatX}|${repeatY}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const tex = makeProcedural(id);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  cache.set(key, tex);
  if (id === "corrugated-kraft") {
    kraftTextures.add(tex);
    if (!kraftSubscribed) {
      kraftSubscribed = true;
      subscribeAssetSlot("craftSurface:corrugated-kraft", (_slotId, variant) => {
        for (const target of kraftTextures) {
          loadCraftSurfaceImage(target, variant.url);
        }
      });
    }
  }
  const url =
    id === "corrugated-kraft"
      ? getSlotActiveUrl("craftSurface:corrugated-kraft")
      : `/worlds/shared-materials/${id}.webp`;
  loadCraftSurfaceImage(tex, url);
  return tex;
}

export function makeMatteCraftMaterial(
  id: CraftTextureId,
  opts: {
    repeatX?: number;
    repeatY?: number;
    tintHex?: number | string;
    side?: THREE.Side;
    polygonOffset?: boolean;
  } = {},
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: getCraftSurfaceTexture(id, opts.repeatX ?? 1, opts.repeatY ?? 1),
    color: new THREE.Color(opts.tintHex ?? 0xffffff),
    roughness: 1.0,
    metalness: 0.0,
    side: opts.side ?? THREE.FrontSide,
  });
  if (opts.polygonOffset) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -1;
  }
  return mat;
}
