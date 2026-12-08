/**
 * Shared Papercraft Cut-Edge & Warm Ink-Line Utilities (`moppet-choir-v6e.2`).
 *
 * Implements the mixed-medium contract from `papercraft/references/look.md` and
 * `line-art-animation/references/style.md`:
 *  - Strips baked cream/white sticker halos down to crisp dark-brown cut edges +
 *    subtle directional top-left lit lip ONLY (zero pale sticker halos).
 *  - Starts async cutout textures transparent so unloaded meshes never flash black rectangles.
 *  - Attaches crisp `#1c1c1c` warm ink contours onto 3D cardstock & timber geometry.
 */
import * as THREE from "three";

export const INK_CHARCOAL_HEX = "#1c1c1c";
export const INK_CHARCOAL_NUM = 0x1c1c1c;
export const INK_SEPIA_CUT_HEX = "#221712";
export const KRAFT_CORE_MULTIPLY = 0x5c412d;

const processedCanvasCache = new Map<string, HTMLCanvasElement>();

export interface StickerStripOptions {
  /** Maximum inward breadth-first peel radius from transparent exterior (default 22px). */
  readonly maxPeelPx?: number;
  /** Minimum pixel luminance considered pale sticker margin (0..255, default 162). */
  readonly lumaMin?: number;
  /** Maximum chroma spread `max(r,g,b)-min(r,g,b)` for sticker margin (default 58). */
  readonly chromaMax?: number;
  /** Stamp crisp ~1.8px dark-sepia cut outline + subtle lit top-left lip (default true). */
  readonly addCutEdge?: boolean;
}

/**
 * Removes pale cream/white scissor-cut sticker margins from a cutout image or canvas
 * using a bounded BFS from transparent exterior pixels, stopping cleanly at the dark
 * ink contour or saturated artwork, then stamps a thin dark-brown cut edge + directional
 * top-left paper lip (`look.md` Law 3).
 */
export function stripStickerHaloToInkEdge(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas?: HTMLCanvasElement,
  options: StickerStripOptions = {},
): HTMLCanvasElement {
  const w = source instanceof HTMLImageElement ? Math.max(1, source.naturalWidth || source.width) : Math.max(1, source.width);
  const h = source instanceof HTMLImageElement ? Math.max(1, source.naturalHeight || source.height) : Math.max(1, source.height);
  const out = targetCanvas ?? document.createElement("canvas");
  if (out.width !== w) out.width = w;
  if (out.height !== h) out.height = h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return out;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const n = w * h;

  const maxPeel = Math.max(4, options.maxPeelPx ?? 24);
  const lumaMin = options.lumaMin ?? 162;
  const chromaMax = options.chromaMax ?? 58;
  const addCutEdge = options.addCutEdge !== false;

  const dist = new Int16Array(n);
  dist.fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  // Seed BFS at every transparent exterior pixel and canvas edge pixel
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = d[idx * 4 + 3]!;
      const isEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (a < 36) {
        dist[idx] = 0;
        queue[tail++] = idx;
      } else if (isEdge) {
        const off = idx * 4;
        const r = d[off]!;
        const g = d[off + 1]!;
        const b = d[off + 2]!;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum >= lumaMin && chroma <= chromaMax) {
          d[off + 3] = 0;
          dist[idx] = 0;
          queue[tail++] = idx;
        }
      }
    }
  }

  const dx4 = [-1, 1, 0, 0];
  const dy4 = [0, 0, -1, 1];
  while (head < tail) {
    const cur = queue[head++]!;
    const cd = dist[cur]!;
    if (cd >= maxPeel) continue;
    const cx = cur % w;
    const cy = (cur / w) | 0;

    for (let k = 0; k < 4; k++) {
      const nx = cx + dx4[k]!;
      const ny = cy + dy4[k]!;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (dist[nIdx] !== -1) continue;
      const off = nIdx * 4;
      const a = d[off + 3]!;
      if (a < 36) {
        d[off + 3] = 0;
        dist[nIdx] = cd + 1;
        queue[tail++] = nIdx;
        continue;
      }
      const r = d[off]!;
      const g = d[off + 1]!;
      const b = d[off + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // Peel pale cream/white outer halo pixels while preserving interior artwork & dark ink lines
      if (lum >= lumaMin && chroma <= chromaMax) {
        d[off + 3] = 0;
        dist[nIdx] = cd + 1;
        queue[tail++] = nIdx;
      } else {
        // Reached solid artwork/ink contour — mark distance so we don't revisit
        dist[nIdx] = -2;
      }
    }
  }

  // Soft-alpha cleanup + dark sepia cut rim & directional lit top-left highlight (`look.md` Law 3)
  if (addCutEdge) {
    const boundaryMask = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const a = d[idx * 4 + 3]!;
        if (a < 96) {
          d[idx * 4 + 3] = 0;
          continue;
        }
        const up = d[((y - 1) * w + x) * 4 + 3]! < 96;
        const dn = d[((y + 1) * w + x) * 4 + 3]! < 96;
        const lf = d[(y * w + x - 1) * 4 + 3]! < 96;
        const rt = d[(y * w + x + 1) * 4 + 3]! < 96;
        if (up || dn || lf || rt) {
          boundaryMask[idx] = up || lf ? 2 : 1; // 2 = top/left lit edge, 1 = shadow/cut edge
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const m = boundaryMask[i]!;
      if (m === 0) continue;
      const off = i * 4;
      const r = d[off]!;
      const g = d[off + 1]!;
      const b = d[off + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Darken exposed boundary cleanly to crisp `#221712` sepia cut edge; subtly warm-lip top/left if light
      if (m === 2 && lum < 120) {
        // Keep dark ink crisp, nudge inner top-left rim 16% toward warm paper edge `#d6c1a2`
        d[off] = Math.round(r * 0.72 + 214 * 0.28);
        d[off + 1] = Math.round(g * 0.72 + 193 * 0.28);
        d[off + 2] = Math.round(b * 0.72 + 162 * 0.28);
      } else {
        // Rich dark sepia ink cut contour (`#221712`)
        d[off] = Math.round(r * 0.3 + 34 * 0.7);
        d[off + 1] = Math.round(g * 0.3 + 23 * 0.7);
        d[off + 2] = Math.round(b * 0.3 + 18 * 0.7);
      }
      d[off + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

function loadRawImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Creates a clean transparent placeholder texture and asynchronously loads, strips
 * any cream/white sticker margins, masks emissive cutouts, and delivers brand-new
 * full-resolution `CanvasTexture`s (avoiding WebGL/WebGPU GPU storage bugs from
 * resizing an existing uploaded CanvasTexture).
 */
export function loadProcessedCutoutTexturesAsync(
  diffuseUrl: string,
  emissiveUrl: string | null | undefined,
  onReady: (textures: {
    readonly diffuse: THREE.CanvasTexture;
    readonly emissive: THREE.CanvasTexture | null;
  }) => void,
  stripOptions?: StickerStripOptions,
): THREE.CanvasTexture {
  const placeholderCanvas = document.createElement("canvas");
  placeholderCanvas.width = 4;
  placeholderCanvas.height = 4;
  const placeholderTex = new THREE.CanvasTexture(placeholderCanvas);
  placeholderTex.colorSpace = THREE.SRGBColorSpace;
  placeholderTex.needsUpdate = true;

  const cacheKey = `${diffuseUrl}|${stripOptions?.maxPeelPx ?? 24}`;
  void Promise.all([
    processedCanvasCache.has(cacheKey)
      ? Promise.resolve(null)
      : loadRawImage(diffuseUrl),
    emissiveUrl ? loadRawImage(emissiveUrl) : Promise.resolve(null),
  ]).then(([diffImg, emisImg]) => {
    let processed = processedCanvasCache.get(cacheKey);
    if (!processed && diffImg) {
      processed = stripStickerHaloToInkEdge(diffImg, undefined, stripOptions);
      processedCanvasCache.set(cacheKey, processed);
    }
    if (!processed) return;

    const finalDiffCanvas = document.createElement("canvas");
    finalDiffCanvas.width = processed.width;
    finalDiffCanvas.height = processed.height;
    finalDiffCanvas.getContext("2d")?.drawImage(processed, 0, 0);
    const diffTex = new THREE.CanvasTexture(finalDiffCanvas);
    diffTex.colorSpace = THREE.SRGBColorSpace;
    diffTex.anisotropy = 4;
    diffTex.needsUpdate = true;

    let emisTex: THREE.CanvasTexture | null = null;
    if (emisImg) {
      const emisCanvas = document.createElement("canvas");
      emisCanvas.width = processed.width;
      emisCanvas.height = processed.height;
      const ectx = emisCanvas.getContext("2d");
      if (ectx) {
        ectx.drawImage(emisImg, 0, 0, emisCanvas.width, emisCanvas.height);
        ectx.globalCompositeOperation = "destination-in";
        ectx.drawImage(processed, 0, 0);
        ectx.globalCompositeOperation = "source-over";
      }
      emisTex = new THREE.CanvasTexture(emisCanvas);
      emisTex.colorSpace = THREE.SRGBColorSpace;
      emisTex.needsUpdate = true;
    }

    onReady({ diffuse: diffTex, emissive: emisTex });
  });

  return placeholderTex;
}

/**
 * Attaches crisp warm `#1c1c1c` `EdgesGeometry` ink contours onto 3D geometry meshes
 * so procedural cardstock & timber pieces align seamlessly with 2.5D ink-outlined cutouts.
 */
export function attachInkEdges(
  mesh: THREE.Mesh,
  options: {
    readonly color?: number;
    readonly thresholdAngle?: number;
    readonly opacity?: number;
    readonly polygonOffsetFactor?: number;
  } = {},
): THREE.LineSegments | null {
  if (mesh.userData.inkContourAttached) return null;
  const threshold = options.thresholdAngle ?? 24;
  const edgeGeo = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const edgeMat = new THREE.LineBasicMaterial({
    color: options.color ?? INK_CHARCOAL_NUM,
    transparent: (options.opacity ?? 0.78) < 1,
    opacity: options.opacity ?? 0.78,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(edgeGeo, edgeMat);
  lines.name = `${mesh.name || "Mesh"}:InkEdges`;
  lines.scale.setScalar(1.0015);
  lines.raycast = () => {};
  mesh.add(lines);
  mesh.userData.inkContourAttached = true;
  return lines;
}
