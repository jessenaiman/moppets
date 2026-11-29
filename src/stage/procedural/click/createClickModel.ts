import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type ProceduralModelOptions = {
  wireframe?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  textureSize?: number;
  textureAnisotropy?: number;
  qualityPriority?: 'reference-fidelity' | 'balanced';
};

export type ProceduralModelRuntime = {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, unknown>;
  destructionGroups: Record<string, THREE.Object3D[]>;
};

type SculptMaterialSpec = Record<string, any>;

// bevelEnabled defaults to true on THREE.ExtrudeGeometry and rounds every
// corner — sharp/pointed profiles (blades, fork tines, spikes) need
// bevelEnabled: false plus lineTo()-only path segments near the tip, since a
// curve command cannot produce a true converging point.
function buildExtrudeShape(points: [number, number][], holes?: [number, number][][]): THREE.Shape {
  const shape = new THREE.Shape();
  if (points.length > 0) {
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      shape.lineTo(points[i][0], points[i][1]);
    }
  }
  // Cutouts (e.g. an oval wire-cutter hole) as THREE.Path added to shape.holes —
  // dep-free boolean subtraction via the tessellator, no CSG library needed.
  for (const loop of holes ?? []) {
    if (loop.length < 3) continue;
    const path = new THREE.Path();
    path.moveTo(loop[0][0], loop[0][1]);
    for (let i = 1; i < loop.length; i += 1) path.lineTo(loop[i][0], loop[i][1]);
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

// Build an N-gon oval loop (for hole authoring from a compact {cx,cy,rx,ry} descriptor).
function ovalLoop(cx: number, cy: number, rx: number, ry: number, seg = 24): [number, number][] {
  const loop: [number, number][] = [];
  for (let i = 0; i < seg; i += 1) {
    const a = (i / seg) * Math.PI * 2;
    loop.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return loop;
}

function buildExtrudeGeometry(profile: { points: [number, number][]; depth: number; holes?: [number, number][][]; ovalHoles?: { cx: number; cy: number; rx: number; ry: number }[] }): THREE.ExtrudeGeometry {
  const holes = [...(profile.holes ?? []), ...((profile.ovalHoles ?? []).map((o) => ovalLoop(o.cx, o.cy, o.rx, o.ry)))];
  const shape = buildExtrudeShape(profile.points, holes);
  return new THREE.ExtrudeGeometry(shape, {
    depth: profile.depth,
    bevelEnabled: false,
    steps: 1,
  });
}

function buildLatheGeometry(profile: { points: [number, number][]; segments?: number }): THREE.LatheGeometry {
  const points = profile.points.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y));
  return new THREE.LatheGeometry(points, profile.segments ?? 24);
}

// Plan 1.3 F.6 — sweep a thin 2D cross-section along a 3D spine so a curved
// form (hooked blade, handle) reads correctly from EVERY camera angle, not just
// the reference angle a flat extrude happens to match. Uses ExtrudeGeometry's
// native extrudePath; bevelEnabled: false keeps sharp tips (same rule as F.5).
function buildCurveSweepGeometry(
  sweep: { spine: [number, number, number][]; crossSection: { points: [number, number][] }; closed?: boolean },
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const cs = sweep.crossSection.points;
  if (cs.length > 0) {
    shape.moveTo(cs[0][0], cs[0][1]);
    for (let i = 1; i < cs.length; i += 1) shape.lineTo(cs[i][0], cs[i][1]);
    shape.closePath();
  }
  const spine = sweep.spine.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const path = new THREE.CatmullRomCurve3(spine, sweep.closed ?? false);
  return new THREE.ExtrudeGeometry(shape, {
    extrudePath: path,
    steps: Math.max(24, spine.length * 8),
    bevelEnabled: false,
  });
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function readLayerNumber(value: unknown, keys: string[], fallback: number): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of keys) {
      if (typeof record[key] === 'number') return record[key] as number;
    }
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = /^#[0-9a-f]{3}$/i.test(hex)
    ? '#' + hex.slice(1).split('').map((part) => part + part).join('')
    : hex;
  const value = /^#[0-9a-f]{6}$/i.test(normalized) ? Number.parseInt(normalized.slice(1), 16) : 0x8a7a5f;
  return [clampAlbedoChannel((value >> 16) & 255), clampAlbedoChannel((value >> 8) & 255), clampAlbedoChannel(value & 255)];
}

function materialPalette(spec: SculptMaterialSpec): string[] {
  const palette = spec.colorVariation?.palette;
  if (Array.isArray(palette) && palette.length > 0) return palette.filter((value) => typeof value === 'string');
  const secondary = spec.albedo?.secondary;
  const colors = [spec.baseColor ?? spec.color ?? spec.albedo?.dominant, ...(Array.isArray(secondary) ? secondary : [])];
  return colors.filter((value): value is string => typeof value === 'string' && value.startsWith('#'));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clampAlbedoChannel(value: number): number {
  return Math.max(30, Math.min(240, Math.round(value)));
}

function clampPbrF0(value: number): number {
  return Math.max(0.02, Math.min(1, value));
}

function clampPbrIor(value: number): number {
  return Math.max(1, Math.min(2.5, value));
}

function clampPbrMetalness(value: number): number {
  return value >= 0.5 ? 1 : 0;
}

function clampedAlbedoColor(spec: SculptMaterialSpec): THREE.Color {
  const source = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  // setStyle with an explicit SRGBColorSpace, NOT the numeric constructor.
  //
  // `new THREE.Color(r, g, b)` treats its arguments as LINEAR working-space components,
  // while an authored `baseColor` hex is sRGB. Feeding one to the other skipped the
  // transfer function and lifted every dark albedo: #2e2a28, authored as a near-black
  // vinyl, rendered at roughly sRGB 0.46 — a mid grey. The error is largest exactly where
  // it matters most, because the transfer curve is steepest near black.
  return new THREE.Color().setStyle(source, THREE.SRGBColorSpace);
}

function smoothCurve(value: number): number {
  return value * value * (3 - 2 * value);
}

function periodicHash(x: number, y: number, seed: number, periodX: number, periodY: number): number {
  const wrappedX = ((x % periodX) + periodX) % periodX;
  const wrappedY = ((y % periodY) + periodY) % periodY;
  let value = Math.imul(wrappedX + seed * 17, 374761393) ^ Math.imul(wrappedY + seed * 31, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(u: number, v: number, seed: number, periodX: number, periodY: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothCurve(x - x0);
  const ty = smoothCurve(y - y0);
  const a = periodicHash(x0, y0, seed, periodX, periodY);
  const b = periodicHash(x0 + 1, y0, seed, periodX, periodY);
  const c = periodicHash(x0, y0 + 1, seed, periodX, periodY);
  const d = periodicHash(x0 + 1, y0 + 1, seed, periodX, periodY);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, tx), THREE.MathUtils.lerp(c, d, tx), ty);
}

type SurfaceBand = {
  frequency: number;
  amplitude: number;
  stretchX: number;
  stretchY: number;
  ridge: boolean;
};

function surfaceBands(spec: SculptMaterialSpec): SurfaceBand[] {
  const source = Array.isArray(spec.surfaceFrequencyBands) ? spec.surfaceFrequencyBands : [];
  const parsed = source.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const band = item as Record<string, unknown>;
    const frequency = typeof band.frequency === 'number' ? band.frequency : 0;
    const amplitude = typeof band.amplitude === 'number' ? band.amplitude : 0;
    if (frequency <= 0 || amplitude <= 0) return [];
    const stretch = Array.isArray(band.stretch) ? band.stretch : [1, 1];
    const description = `${String(band.pattern ?? '')} ${String(band.role ?? '')}`.toLowerCase();
    return [{
      frequency,
      amplitude,
      stretchX: typeof stretch[0] === 'number' ? Math.max(0.1, stretch[0]) : 1,
      stretchY: typeof stretch[1] === 'number' ? Math.max(0.1, stretch[1]) : 1,
      ridge: /(ridge|groove|grain|fiber|striated|crack)/.test(description),
    }];
  });
  return parsed.length > 0 ? parsed : [
    { frequency: 2, amplitude: 0.42, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 12, amplitude: 0.22, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 56, amplitude: 0.08, stretchX: 1, stretchY: 1, ridge: false },
  ];
}

function sampleSurface(u: number, v: number, bands: SurfaceBand[], seed: number): number {
  let value = 0;
  let weight = 0;
  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index];
    const periodX = Math.max(1, Math.round(band.frequency * band.stretchX));
    const periodY = Math.max(1, Math.round(band.frequency * band.stretchY));
    let sample = periodicValueNoise(u, v, seed + index * 1013, periodX, periodY);
    if (band.ridge) sample = 1 - Math.abs(sample * 2 - 1);
    value += sample * band.amplitude;
    weight += band.amplitude;
  }
  return weight > 0 ? clamp01(value / weight) : 0.5;
}

function mixPalette(colors: [number, number, number][], value: number): [number, number, number] {
  if (colors.length === 1) return colors[0];
  const scaled = clamp01(value) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scaled));
  const mix = scaled - index;
  const a = colors[index];
  const b = colors[index + 1];
  return [
    Math.round(THREE.MathUtils.lerp(a[0], b[0], mix)),
    Math.round(THREE.MathUtils.lerp(a[1], b[1], mix)),
    Math.round(THREE.MathUtils.lerp(a[2], b[2], mix)),
  ];
}

type ColorGradientStop = { offset: number; color: string };
type ColorGradientSpec = {
  type: 'linear' | 'radial';
  axis: [number, number];
  stops: ColorGradientStop[];
};

function parseRgba(value: string): [number, number, number] {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (!match) return [138, 122, 95];
  return [clampAlbedoChannel(Number(match[1])), clampAlbedoChannel(Number(match[2])), clampAlbedoChannel(Number(match[3]))];
}

// Analytical per-pixel gradient sample. The extraction schema's colorGradient carries
// exact rgba(...) stop colors (see extract_part_color_recipe.py), so this samples the
// same trend directly in JS math rather than round-tripping through a Canvas 2D
// createLinearGradient/createRadialGradient object — same visual result, and it composes
// directly with the existing noise/height-correlated colorVariation blend below.
function sampleColorGradient(gradient: ColorGradientSpec, u: number, v: number): [number, number, number] {
  const stops = gradient.stops.length >= 2 ? gradient.stops : [{ offset: 0, color: 'rgba(138,122,95,1)' }, { offset: 1, color: 'rgba(138,122,95,1)' }];
  let t: number;
  if (gradient.type === 'radial') {
    const [cx, cy] = gradient.axis;
    const dx = u - cx;
    const dy = v - cy;
    const maxRadius = Math.max(0.001, Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)));
    t = clamp01(Math.hypot(dx, dy) / maxRadius);
  } else {
    const [ax, ay] = gradient.axis;
    const projection = (u - 0.5) * ax + (v - 0.5) * ay;
    const maxProjection = 0.5 * (Math.abs(ax) + Math.abs(ay)) || 0.5;
    t = clamp01(projection / maxProjection + 0.5);
  }
  const scaled = t * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
  const mix = scaled - index;
  const a = parseRgba(stops[index].color);
  const b = parseRgba(stops[index + 1].color);
  return [
    THREE.MathUtils.lerp(a[0], b[0], mix),
    THREE.MathUtils.lerp(a[1], b[1], mix),
    THREE.MathUtils.lerp(a[2], b[2], mix),
  ];
}

function writePixel(data: Uint8ClampedArray, offset: number, red: number, green: number, blue: number): void {
  data[offset] = Math.max(0, Math.min(255, Math.round(red)));
  data[offset + 1] = Math.max(0, Math.min(255, Math.round(green)));
  data[offset + 2] = Math.max(0, Math.min(255, Math.round(blue)));
  data[offset + 3] = 255;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createMapTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [2, 2];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 2,
    typeof repeat[1] === 'number' ? repeat[1] : 2,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

type ProceduralTextureSet = {
  albedo: THREE.Texture;
  roughness: THREE.Texture;
  height: THREE.Texture;
  normal: THREE.Texture;
  ao: THREE.Texture;
  source: 'reference-pixel-extraction' | 'procedural';
};

function referenceMapUrl(spec: SculptMaterialSpec, channel: string): string | null {
  const reference = spec.referencePbr;
  if (!reference || typeof reference !== 'object') return null;
  if (reference.usable === false) return null;
  const confidence = typeof reference.confidence === 'number'
    ? reference.confidence
    : (typeof reference.estimatedFidelity === 'number' ? reference.estimatedFidelity : 0);
  const threshold = typeof reference.targetThreshold === 'number' ? reference.targetThreshold : 0.7;
  if (confidence < threshold) return null;
  const maps = reference.maps;
  if (!maps || typeof maps !== 'object') return null;
  const map = (maps as Record<string, unknown>)[channel];
  if (!map || typeof map !== 'object') return null;
  const record = map as Record<string, unknown>;
  const url = typeof record.url === 'string' && record.url.trim() ? record.url : record.path;
  return typeof url === 'string' && url.trim() ? url : null;
}

function createLoadedMapTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [1, 1];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 1,
    typeof repeat[1] === 'number' ? repeat[1] : 1,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

function makeReferenceTextureSet(spec: SculptMaterialSpec, options: ProceduralModelOptions): ProceduralTextureSet | null {
  const albedo = referenceMapUrl(spec, 'albedo');
  const roughness = referenceMapUrl(spec, 'roughness');
  const height = referenceMapUrl(spec, 'height');
  const normal = referenceMapUrl(spec, 'normal');
  const ao = referenceMapUrl(spec, 'ao');
  if (!albedo || !roughness || !height || !normal || !ao) return null;
  return {
    albedo: createLoadedMapTexture(albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createLoadedMapTexture(roughness, THREE.NoColorSpace, spec, options),
    height: createLoadedMapTexture(height, THREE.NoColorSpace, spec, options),
    normal: createLoadedMapTexture(normal, THREE.NoColorSpace, spec, options),
    ao: createLoadedMapTexture(ao, THREE.NoColorSpace, spec, options),
    source: 'reference-pixel-extraction',
  };
}

function makeProceduralTextureSet(
  id: string,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): ProceduralTextureSet | null {
  if (typeof document === 'undefined') return null;
  const qualityFirst = (options.qualityPriority ?? 'reference-fidelity') === 'reference-fidelity';
  const requested = options.textureSize ?? spec.textureResolution;
  const requestedSize = typeof requested === 'number' && Number.isFinite(requested)
    ? requested
    : (qualityFirst ? 1024 : 512);
  const size = Math.max(256, Math.min(2048, 2 ** Math.round(Math.log2(requestedSize))));
  const canvases = {
    albedo: makeCanvas(size),
    roughness: makeCanvas(size),
    height: makeCanvas(size),
    normal: makeCanvas(size),
    ao: makeCanvas(size),
  };
  const contexts = {
    albedo: canvases.albedo.getContext('2d'),
    roughness: canvases.roughness.getContext('2d'),
    height: canvases.height.getContext('2d'),
    normal: canvases.normal.getContext('2d'),
    ao: canvases.ao.getContext('2d'),
  };
  if (!contexts.albedo || !contexts.roughness || !contexts.height || !contexts.normal || !contexts.ao) return null;
  const images = {
    albedo: contexts.albedo.createImageData(size, size),
    roughness: contexts.roughness.createImageData(size, size),
    height: contexts.height.createImageData(size, size),
    normal: contexts.normal.createImageData(size, size),
    ao: contexts.ao.createImageData(size, size),
  };
  const seed = hashString(id);
  const bands = surfaceBands(spec);
  const heightField = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);
  const palette = materialPalette(spec);
  const fallback = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  const colors = (palette.length >= 2 ? palette : [fallback, '#6E614B', '#A08F70']).map(hexToRgb);
  const baseRoughness = clamp01(readLayerNumber(spec.roughness, ['base'], 0.76));
  const roughnessVariation = clamp01(readLayerNumber(spec.roughness, ['variation'], 0.18));
  const colorAmplitude = clamp01(readLayerNumber(spec.colorVariation, ['amplitude', 'variation'], 0.18));
  const heightCorrelation = clamp01(readLayerNumber(spec.colorVariation, ['heightCorrelation'], 0.3));
  const colorGradient: ColorGradientSpec | undefined = spec.colorGradient;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = y * size + x;
      const height = sampleSurface(u, v, bands, seed + 101);
      const roughNoise = sampleSurface(u, v, bands, seed + 7001);
      const colorNoise = sampleSurface(u, v, bands, seed + 15013);
      heightField[index] = height;
      roughnessField[index] = clamp01(baseRoughness + (roughNoise - 0.5) * roughnessVariation * 2);
      let color: [number, number, number];
      if (colorGradient) {
        // Evidence-derived spatial gradient (Plan 1.3 Workstream C) takes priority
        // over the noise-based palette blend below — it is a measured trend, not a guess.
        color = sampleColorGradient(colorGradient, u, v);
      } else {
        const paletteValue = clamp01(
          0.5 + (colorNoise - 0.5) * colorAmplitude * 2 + (height - 0.5) * heightCorrelation
        );
        color = mixPalette(colors, paletteValue);
      }
      writePixel(images.albedo.data, index * 4, color[0], color[1], color[2]);
    }
  }
  const normalStrength = Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35));
  const aoStrength = clamp01(readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35));
  for (let y = 0; y < size; y += 1) {
    const up = ((y - 1 + size) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x += 1) {
      const left = (x - 1 + size) % size;
      const right = (x + 1) % size;
      const index = y * size + x;
      const center = heightField[index];
      const dx = (heightField[y * size + right] - heightField[y * size + left]) * normalStrength * 6;
      const dy = (heightField[down + x] - heightField[up + x]) * normalStrength * 6;
      const inverseLength = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const normalX = -dx * inverseLength;
      const normalY = -dy * inverseLength;
      const normalZ = inverseLength;
      const neighborAverage = (
        heightField[y * size + left] + heightField[y * size + right]
        + heightField[up + x] + heightField[down + x]
      ) * 0.25;
      const cavity = Math.max(0, neighborAverage - center);
      const ao = clamp01(1 - aoStrength * (cavity * 12 + (1 - center) * 0.16));
      const offset = index * 4;
      const heightByte = center * 255;
      const roughnessByte = roughnessField[index] * 255;
      writePixel(images.height.data, offset, heightByte, heightByte, heightByte);
      writePixel(images.roughness.data, offset, roughnessByte, roughnessByte, roughnessByte);
      writePixel(
        images.normal.data, offset,
        (normalX * 0.5 + 0.5) * 255,
        (normalY * 0.5 + 0.5) * 255,
        (normalZ * 0.5 + 0.5) * 255,
      );
      writePixel(images.ao.data, offset, ao * 255, ao * 255, ao * 255);
    }
  }
  contexts.albedo.putImageData(images.albedo, 0, 0);
  contexts.roughness.putImageData(images.roughness, 0, 0);
  contexts.height.putImageData(images.height, 0, 0);
  contexts.normal.putImageData(images.normal, 0, 0);
  contexts.ao.putImageData(images.ao, 0, 0);
  return {
    albedo: createMapTexture(canvases.albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createMapTexture(canvases.roughness, THREE.NoColorSpace, spec, options),
    height: createMapTexture(canvases.height, THREE.NoColorSpace, spec, options),
    normal: createMapTexture(canvases.normal, THREE.NoColorSpace, spec, options),
    ao: createMapTexture(canvases.ao, THREE.NoColorSpace, spec, options),
    source: 'procedural',
  };
}

function createSculptMaterial(id: string, spec: SculptMaterialSpec, options: ProceduralModelOptions, denseComponent = false): THREE.MeshPhysicalMaterial {
  // A material that declares -- with evidence -- that its subject carries no texture
  // detail gets NO texture set. Synthesising one anyway is not a harmless default: the
  // branch below then forces color to white and roughness to 1 and reads both from the
  // generated maps, so the authored albedo and the reference-derived roughness are both
  // discarded, and the model gains mottling the reference does not have. Measured on the
  // tuxedo cat, whose black fur rendered as speckled grey-and-white from a palette that
  // only ever described two flat regions.
  const textureless = (spec.textureless as { declared?: boolean } | undefined)?.declared === true;
  const textures = textureless
    ? null
    : makeReferenceTextureSet(spec, options) ?? makeProceduralTextureSet(id, spec, options);
  const material = new THREE.MeshPhysicalMaterial({
    color: textures ? 0xffffff : clampedAlbedoColor(spec),
    roughness: textures ? 1 : clamp01(readLayerNumber(spec.roughness, ['base'], 0.76)),
    metalness: clampPbrMetalness(readLayerNumber(spec.metalness, ['base'], 0.0)),
    clearcoat: clamp01(readLayerNumber(spec.clearcoat, ['base', 'amount'], 0)),
    clearcoatRoughness: clamp01(readLayerNumber(spec.clearcoatRoughness, ['base'], 0.25)),
    transmission: clamp01(readLayerNumber(spec.transmission, ['base', 'amount'], 0)),
    ior: clampPbrIor(readLayerNumber(spec.ior, ['base', 'value'], 1.5)),
    thickness: Math.max(0, readLayerNumber(spec.thickness, ['base', 'amount'], 0)),
    attenuationDistance: Math.max(0.001, readLayerNumber(spec.attenuationDistance, ['base', 'value'], Infinity)),
    attenuationColor: new THREE.Color(typeof spec.attenuationColor === 'string' ? spec.attenuationColor : '#ffffff'),
    sheen: clamp01(readLayerNumber(spec.sheen, ['base', 'amount'], 0)),
    sheenColor: new THREE.Color(typeof spec.sheenColor === 'string' ? spec.sheenColor : '#ffffff'),
    sheenRoughness: clamp01(readLayerNumber(spec.sheenRoughness, ['base'], 1.0)),
    iridescence: clamp01(readLayerNumber(spec.iridescence, ['base', 'amount'], 0)),
    iridescenceIOR: clampPbrIor(readLayerNumber(spec.iridescenceIOR, ['base', 'value'], 1.3)),
    anisotropy: clamp01(readLayerNumber(spec.anisotropy, ['base', 'amount'], 0)),
    anisotropyRotation: readLayerNumber(spec.anisotropy, ['rotation'], 0),
    specularIntensity: clampPbrF0(readLayerNumber(spec.specularF0 ?? spec.f0 ?? spec.specularIntensity, ['base', 'value'], 1.0)),
    specularColor: new THREE.Color(typeof spec.specularColor === 'string' ? spec.specularColor : '#ffffff'),
    emissive: new THREE.Color(typeof spec.emissive === 'string' ? spec.emissive : '#000000'),
    emissiveIntensity: Math.max(0, readLayerNumber(spec.emissiveIntensity, ['base'], 1.0)),
    opacity: clamp01(readLayerNumber(spec.opacity, ['base'], 1)),
    transparent: readLayerNumber(spec.transmission, ['base', 'amount'], 0) > 0 || readLayerNumber(spec.opacity, ['base'], 1) < 1,
    alphaTest: Math.max(0, readLayerNumber(spec.alpha, ['cutoff', 'alphaTest'], 0)),
    wireframe: options.wireframe ?? false,
    side: spec.doubleSided === true ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: spec.flatShading === true,
  });
  if (textures) {
    material.map = textures.albedo;
    material.roughnessMap = textures.roughness;
    material.normalMap = textures.normal;
    material.normalScale.setScalar(Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35)));
    material.aoMap = textures.ao;
    material.aoMap.channel = 0;
    material.aoMapIntensity = readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35);
    const denseMesh = denseComponent || spec.denseMesh === true || spec.geometryDensity === 'dense' || spec.topologyClass === 'dense';
    const bumpScale = Math.max(0, readLayerNumber(spec.bump, ['amplitude', 'strength'], 0));
    const effectiveBumpScale = denseMesh ? Math.max(0.05, bumpScale) : bumpScale;
    if (effectiveBumpScale > 0) {
      material.bumpMap = textures.height;
      material.bumpScale = effectiveBumpScale;
    }
    const displacementScale = Math.max(0, readLayerNumber(spec.displacement, ['amplitude', 'strength'], 0));
    const effectiveDisplacementScale = denseMesh ? Math.max(0.005, displacementScale) : displacementScale;
    if (effectiveDisplacementScale > 0) {
      material.displacementMap = textures.height;
      material.displacementScale = effectiveDisplacementScale;
      material.displacementBias = -effectiveDisplacementScale * 0.5;
    }
  }
  material.envMapIntensity = readLayerNumber(spec, ['envMapIntensity'], 0.8);
  material.userData.sculptMaterial = spec;
  material.userData.proceduralMapsIndependent = true;
  material.userData.pbrConstraints = { albedoRange: [30, 240], binaryMetalness: true, f0Range: [0.02, 1], iorRange: [1, 2.5] };
  material.userData.pbrTextureSource = textures?.source ?? 'flat-fallback';
  material.userData.referencePbr = spec.referencePbr ?? null;
  material.userData.referenceMaterialId = spec.referenceMaterialId ?? spec.materialReference?.profileId ?? null;
  material.userData.materialEvidence = spec.materialEvidence ?? null;
  material.userData.validationViews = spec.materialReference?.validationViews ?? [];
  material.needsUpdate = true;
  return material;
}

type AttachmentEndpoint = {
  start: THREE.Vector3;
  midpoint: THREE.Vector3;
  quaternion: THREE.Quaternion;
  length: number;
  baseRadius: number;
  endRadius: number;
};

function readVector3(value: unknown, fallback: [number, number, number]): THREE.Vector3 {
  if (Array.isArray(value) && value.length === 3 && value.every((item) => typeof item === 'number')) {
    return new THREE.Vector3(value[0], value[1], value[2]);
  }
  return new THREE.Vector3(fallback[0], fallback[1], fallback[2]);
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function makeAttachmentEndpoint(attachment: unknown): AttachmentEndpoint | null {
  if (!attachment || typeof attachment !== 'object') return null;
  const record = attachment as Record<string, unknown>;
  const start = readVector3(record.localStart, [0, 0, 0]);
  const end = readVector3(record.localEnd, [0, 1, 0]);
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length <= 0.0001) return null;
  const direction = delta.clone().normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const baseRadius = Math.max(0.005, readNumber(record.baseRadius, 0.06));
  const endRadius = Math.max(0.003, readNumber(record.endRadius, baseRadius * 0.55));
  return {
    start,
    midpoint: delta.multiplyScalar(0.5),
    quaternion,
    length,
    baseRadius,
    endRadius,
  };
}

// Generated from ObjectSculptSpec target: Click
// Sculpt build pass: blockout
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createClickModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Click";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {};
  root.userData.materialReferenceRegistry = null;

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["cabinet_enamel"] = createSculptMaterial(
    "cabinet_enamel",
    {"id": "cabinet_enamel", "name": "Weathered copper-brown enamel metal", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#632f19", "color": "#632f19", "albedo": {"dominant": "#632f19", "secondary": ["#5b2d1a", "#764228"], "samplingNotes": "Sampled from featureless crop cabinet_enamel.png"}, "colorVariation": {"palette": ["#5B2D1A", "#632F19", "#68351F", "#522817", "#764228"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.56, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.15}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.35}, {"id": "meso", "frequency": 9.0, "amplitude": 0.28}, {"id": "micro", "frequency": 36.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/cabinet_enamel.png", "maps": {"albedo": {"url": "/procedural/click/pbr/cabinet_enamel/cabinet-enamel_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/cabinet_enamel/cabinet-enamel_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/cabinet_enamel/cabinet-enamel_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/cabinet_enamel/cabinet-enamel_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/cabinet_enamel/cabinet-enamel_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/cabinet_enamel/cabinet-enamel_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/cabinet_enamel/cabinet-enamel_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/cabinet_enamel/cabinet-enamel_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/cabinet_enamel/cabinet-enamel_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/cabinet_enamel/cabinet-enamel_ao.png", "colorSpace": "linear"}}}, "localOverrides": [{"id": "cabinet-scuffs-wear", "region": "bevels and lower front panel", "effect": "abrasion wear & pale brass primer scuffs", "roughness": 0.38}], "clearcoat": 0.14, "clearcoatRoughness": 0.55},
    options
  );
  materialMap["brass"] = createSculptMaterial(
    "brass",
    {"id": "brass", "name": "Satin brushed vintage brass", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#9a754a", "color": "#9a754a", "albedo": {"dominant": "#9a754a", "secondary": ["#946e44", "#a88254"], "samplingNotes": "Sampled from featureless crop brass.png"}, "colorVariation": {"palette": ["#9A754A", "#946E44", "#9F7A4E", "#A88254", "#6E4E2C"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.34, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.86}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 3.0, "amplitude": 0.35}, {"id": "meso", "frequency": 14.0, "amplitude": 0.28}, {"id": "micro", "frequency": 48.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png", "maps": {"albedo": {"url": "/procedural/click/pbr/brass/brass_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/brass/brass_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/brass/brass_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/brass/brass_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/brass/brass_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/brass/brass_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/brass/brass_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/brass/brass_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/brass/brass_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/brass/brass_ao.png", "colorSpace": "linear"}}}, "localOverrides": [], "anisotropy": 0.45},
    options
  );
  materialMap["maroon_felt"] = createSculptMaterial(
    "maroon_felt",
    {"id": "maroon_felt", "name": "Matte maroon utility apron felt", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#5d222a", "color": "#5d222a", "albedo": {"dominant": "#5d222a", "secondary": ["#4d161e", "#642730"], "samplingNotes": "Sampled from featureless crop maroon_felt.png"}, "colorVariation": {"palette": ["#5D222A", "#541B22", "#581F27", "#642730", "#4D161E"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.9, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.35}, {"id": "meso", "frequency": 12.0, "amplitude": 0.28}, {"id": "micro", "frequency": 44.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/maroon_felt.png", "maps": {"albedo": {"url": "/procedural/click/pbr/maroon_felt/maroon-felt_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/maroon_felt/maroon-felt_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/maroon_felt/maroon-felt_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/maroon_felt/maroon-felt_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/maroon_felt/maroon-felt_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/maroon_felt/maroon-felt_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/maroon_felt/maroon-felt_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/maroon_felt/maroon-felt_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/maroon_felt/maroon-felt_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/maroon_felt/maroon-felt_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["black_rubber"] = createSculptMaterial(
    "black_rubber",
    {"id": "black_rubber", "name": "Charcoal black rubber and leatherette", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#1c1b18", "color": "#1c1b18", "albedo": {"dominant": "#1c1b18", "secondary": ["#151410", "#33312e"], "samplingNotes": "Sampled from featureless crop black_rubber.png"}, "colorVariation": {"palette": ["#100F0C", "#151410", "#0D0C09", "#33312E", "#1E1D19"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.68, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 3.0, "amplitude": 0.35}, {"id": "meso", "frequency": 16.0, "amplitude": 0.28}, {"id": "micro", "frequency": 52.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.774, "estimatedFidelity": 0.774, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png", "maps": {"albedo": {"url": "/procedural/click/pbr/black_rubber/black-rubber_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/black_rubber/black-rubber_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/black_rubber/black-rubber_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/black_rubber/black-rubber_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/black_rubber/black-rubber_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/black_rubber/black-rubber_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/black_rubber/black-rubber_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/black_rubber/black-rubber_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/black_rubber/black-rubber_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/black_rubber/black-rubber_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["earpad_foam"] = createSculptMaterial(
    "earpad_foam",
    {"id": "earpad_foam", "name": "Charcoal headphone acoustic foam cushion", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#42423e", "color": "#42423e", "albedo": {"dominant": "#42423e", "secondary": ["#2e2823", "#52524d"], "samplingNotes": "Sampled from featureless crop earpad_foam.png"}, "colorVariation": {"palette": ["#2E2823", "#261917", "#170A06", "#40372D", "#3B1B0E"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.86, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 4.0, "amplitude": 0.35}, {"id": "meso", "frequency": 18.0, "amplitude": 0.28}, {"id": "micro", "frequency": 64.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.778, "estimatedFidelity": 0.778, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/earpad_foam.png", "maps": {"albedo": {"url": "/procedural/click/pbr/earpad_foam/earpad-foam_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/earpad_foam/earpad-foam_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/earpad_foam/earpad-foam_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/earpad_foam/earpad-foam_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/earpad_foam/earpad-foam_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/earpad_foam/earpad-foam_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/earpad_foam/earpad-foam_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/earpad_foam/earpad-foam_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/earpad_foam/earpad-foam_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/earpad_foam/earpad-foam_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["boot_leather"] = createSculptMaterial(
    "boot_leather",
    {"id": "boot_leather", "name": "Worn dark brown work-boot leather", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#3f3730", "color": "#3f3730", "albedo": {"dominant": "#3f3730", "secondary": ["#2c261e", "#504740"], "samplingNotes": "Sampled from featureless crop boot_leather.png"}, "colorVariation": {"palette": ["#423932", "#383028", "#2C261E", "#504740", "#6E665F"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.72, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.5, "amplitude": 0.35}, {"id": "meso", "frequency": 11.0, "amplitude": 0.28}, {"id": "micro", "frequency": 42.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.754, "estimatedFidelity": 0.754, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png", "maps": {"albedo": {"url": "/procedural/click/pbr/boot_leather/boot-leather_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/boot_leather/boot-leather_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/boot_leather/boot-leather_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/boot_leather/boot-leather_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/boot_leather/boot-leather_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/boot_leather/boot-leather_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/boot_leather/boot-leather_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/boot_leather/boot-leather_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/boot_leather/boot-leather_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/boot_leather/boot-leather_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["wood"] = createSculptMaterial(
    "wood",
    {"id": "wood", "name": "Turned warm hardwood mallet shaft and head", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#947256", "color": "#947256", "albedo": {"dominant": "#947256", "secondary": ["#78553e", "#ab8a69"], "samplingNotes": "Sampled from featureless crop wood.png"}, "colorVariation": {"palette": ["#99785B", "#745E4A", "#B8926D", "#AB8A69", "#372C22"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.62, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.35}, {"id": "meso", "frequency": 10.0, "amplitude": 0.28}, {"id": "micro", "frequency": 38.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.8, "estimatedFidelity": 0.8, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png", "maps": {"albedo": {"url": "/procedural/click/pbr/wood/wood_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/wood/wood_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/wood/wood_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/wood/wood_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/wood/wood_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/wood/wood_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/wood/wood_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/wood/wood_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/wood/wood_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/wood/wood_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["apron_patch_canvas"] = createSculptMaterial(
    "apron_patch_canvas",
    {"id": "apron_patch_canvas", "name": "Tan woven canvas repair patch", "type": "standard", "shaderModel": "MeshPhysicalMaterial / calibrated PBR", "baseColor": "#9c7857", "color": "#9c7857", "albedo": {"dominant": "#9c7857", "secondary": ["#8e6c48", "#af8d6a"], "samplingNotes": "Sampled from featureless crop apron_patch_canvas.png"}, "colorVariation": {"palette": ["#9C7857", "#957350", "#A37F5E", "#8E6C48", "#AF8D6A"], "pattern": "layered-wear", "amplitude": 0.12, "heightCorrelation": 0.35}, "roughness": {"base": 0.9, "map": "procedural-roughness", "variation": 0.16}, "metalness": {"base": 0.0}, "normal": {"strength": 0.32}, "ambientOcclusion": {"cavityStrength": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "box", "repeat": [1, 1], "anisotropy": 8, "texelDensity": "1024px/unit"}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 3.0, "amplitude": 0.35}, {"id": "meso", "frequency": 16.0, "amplitude": 0.28}, {"id": "micro", "frequency": 56.0, "amplitude": 0.18}], "referencePbr": {"usable": true, "confidence": 0.751, "estimatedFidelity": 0.751, "targetThreshold": 0.7, "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/apron_patch_canvas.png", "maps": {"albedo": {"url": "/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_albedo.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_albedo.png", "colorSpace": "sRGB"}, "roughness": {"url": "/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_roughness.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_roughness.png", "colorSpace": "linear"}, "height": {"url": "/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_height.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_height.png", "colorSpace": "linear"}, "normal": {"url": "/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_normal.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_normal.png", "colorSpace": "linear"}, "ao": {"url": "/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_ao.png", "path": "/run/media/jesse/Speedy/Work/moppet-choir/public/procedural/click/pbr/apron_patch_canvas/apron-patch-canvas_ao.png", "colorSpace": "linear"}}}, "localOverrides": []},
    options
  );
  materialMap["silver_tape"] = createSculptMaterial(
    "silver_tape",
    {"id": "silver_tape", "name": "Satin silver duct tape strips", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#95999b", "color": "#95999b", "albedo": {"dominant": "#95999b", "secondary": ["#95999b"]}, "roughness": {"base": 0.44}, "metalness": {"base": 0.35}, "localOverrides": [{"id": "apron-silver-tape-decal", "region": "lower apron diagonal strip", "effect": "satin tape reflection on felt", "roughness": 0.42}], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars."},
    options
  );
  materialMap["chrome_steel"] = createSculptMaterial(
    "chrome_steel",
    {"id": "chrome_steel", "name": "Bright turned chrome-steel rod and jack", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#a2a39e", "color": "#a2a39e", "albedo": {"dominant": "#a2a39e", "secondary": ["#a2a39e"]}, "roughness": {"base": 0.2}, "metalness": {"base": 0.92}, "localOverrides": [{"id": "jack-plug-chrome-gloss", "region": "TRS plug sleeve and tip", "effect": "high specular metal finish", "roughness": 0.16}], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars."},
    options
  );
  materialMap["dark_bezel"] = createSculptMaterial(
    "dark_bezel",
    {"id": "dark_bezel", "name": "Dark matte instrument bezel and recess", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#24201c", "color": "#24201c", "albedo": {"dominant": "#24201c", "secondary": ["#24201c"]}, "roughness": {"base": 0.65}, "metalness": {"base": 0.0}, "localOverrides": [], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars."},
    options
  );
  materialMap["amber_lamp"] = createSculptMaterial(
    "amber_lamp",
    {"id": "amber_lamp", "name": "Glossy amber jewel lamp lens", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#c96810", "color": "#c96810", "albedo": {"dominant": "#c96810", "secondary": ["#c96810"]}, "roughness": {"base": 0.14}, "metalness": {"base": 0.0}, "localOverrides": [{"id": "lamp-eyes-gloss-domes", "region": "eye dome crowns", "effect": "tight wet clearcoat specular spot", "roughness": 0.1}], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars.", "clearcoat": 0.85, "clearcoatRoughness": 0.12, "emissive": "#963b04", "emissiveIntensity": 0.65},
    options
  );
  materialMap["emissive_yellow_led"] = createSculptMaterial(
    "emissive_yellow_led",
    {"id": "emissive_yellow_led", "name": "Glowing yellow tempo beat LED", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#f0e060", "color": "#f0e060", "albedo": {"dominant": "#f0e060", "secondary": ["#f0e060"]}, "roughness": {"base": 0.16}, "metalness": {"base": 0.0}, "localOverrides": [], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars.", "emissive": "#f2da38", "emissiveIntensity": 1.25},
    options
  );
  materialMap["emissive_red_led"] = createSculptMaterial(
    "emissive_red_led",
    {"id": "emissive_red_led", "name": "Dim crimson tempo beat LED", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#7c2313", "color": "#7c2313", "albedo": {"dominant": "#7c2313", "secondary": ["#7c2313"]}, "roughness": {"base": 0.22}, "metalness": {"base": 0.0}, "localOverrides": [], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars.", "emissive": "#4b1107", "emissiveIntensity": 0.45},
    options
  );
  materialMap["emissive_red_digit"] = createSculptMaterial(
    "emissive_red_digit",
    {"id": "emissive_red_digit", "name": "Glowing red 120 display segments", "qualityTier": "utility", "type": "standard", "shaderModel": "MeshPhysicalMaterial", "baseColor": "#dc5336", "color": "#dc5336", "albedo": {"dominant": "#dc5336", "secondary": ["#dc5336"]}, "roughness": {"base": 0.22}, "metalness": {"base": 0.0}, "localOverrides": [], "notes": "Tiny accent (<2% of 248px silhouette); isolated >=6x6 patch unavailable, using direct reference pixel sample with calibrated PBR scalars.", "emissive": "#d03a1c", "emissiveIntensity": 1.1},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_cabinet_body_0 = makeAttachmentEndpoint(null);
  const node_cabinet_body_0 = new THREE.Group();
  node_cabinet_body_0.name = "Metronome cabinet body__pivot";
  node_cabinet_body_0.scale.set(1, 1, 1);
  if (endpoint_cabinet_body_0) {
    node_cabinet_body_0.position.copy(endpoint_cabinet_body_0.start);
    node_cabinet_body_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_cabinet_body_0.position.set(0.0, 0.585, -0.08);
    node_cabinet_body_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_cabinet_body_0.userData.sculptComponent = {"id": "cabinet-body", "name": "Metronome cabinet body", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.85, "primitive": "extrude", "topologyClass": "assembled-solid", "topologyRationale": "Flat-faced rounded-corner rectangular metronome chassis extruded to real depth without pinch subdivision.", "geometryDescriptor": {"topologyIntent": "Rounded rectangle extrude for true cabinet silhouette", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.022, "segments": 2}, "profile2D": {"points": [[0.107, -0.218], [0.11542, -0.21633], [0.12256, -0.21156], [0.12733, -0.20442], [0.129, -0.196], [0.129, 0.196], [0.12733, 0.20442], [0.12256, 0.21156], [0.11542, 0.21633], [0.107, 0.218], [-0.107, 0.218], [-0.11542, 0.21633], [-0.12256, 0.21156], [-0.12733, 0.20442], [-0.129, 0.196], [-0.129, -0.196], [-0.12733, -0.20442], [-0.12256, -0.21156], [-0.11542, -0.21633], [-0.107, -0.218]], "depth": 0.16}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "smooth normals"}, "parent": null, "attachment": null, "transform": {"position": [0.0, 0.585, -0.08], "rotation": [0, 0, 0]}, "material": "cabinet_enamel", "materialLayers": ["cabinet_enamel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(99, 47, 26, 1.0)", "secondaryAlbedo": "rgba(87, 43, 25, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.85, "roughnessEstimate": 0.56, "metalnessEstimate": 0.15, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(99, 47, 26, 1.0)"}, {"offset": 1.0, "color": "rgba(87, 43, 25, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/cabinet_enamel.png"}, "localFeatures": [{"id": "cabinet-chamfer-bevel", "kind": "bevel", "description": "Rounded top and vertical side bevels"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "body", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_cabinet_body_0.userData.actionProfile = {"animationRole": "body", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}};
  (nodes["root"] ?? root).add(node_cabinet_body_0);
  nodes["cabinet-body"] = node_cabinet_body_0;
  const mesh_cabinet_body_0Geometry = endpoint_cabinet_body_0
    ? new THREE.CylinderGeometry(endpoint_cabinet_body_0.endRadius, endpoint_cabinet_body_0.baseRadius, endpoint_cabinet_body_0.length, 32, 12)
    : buildExtrudeGeometry({"points": [[0.107, -0.218], [0.11542, -0.21633], [0.12256, -0.21156], [0.12733, -0.20442], [0.129, -0.196], [0.129, 0.196], [0.12733, 0.20442], [0.12256, 0.21156], [0.11542, 0.21633], [0.107, 0.218], [-0.107, 0.218], [-0.11542, 0.21633], [-0.12256, 0.21156], [-0.12733, 0.20442], [-0.129, 0.196], [-0.129, -0.196], [-0.12733, -0.20442], [-0.12256, -0.21156], [-0.11542, -0.21633], [-0.107, -0.218]], "depth": 0.16});
  if (!endpoint_cabinet_body_0) {
    mesh_cabinet_body_0Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_cabinet_body_0 = new THREE.Mesh(
    mesh_cabinet_body_0Geometry,
    materialMap["cabinet_enamel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cabinet_body_0.name = "Metronome cabinet body";
  if (endpoint_cabinet_body_0) {
    mesh_cabinet_body_0.position.copy(endpoint_cabinet_body_0.midpoint);
    mesh_cabinet_body_0.quaternion.copy(endpoint_cabinet_body_0.quaternion);
  }
  mesh_cabinet_body_0.castShadow = options.castShadow ?? true;
  mesh_cabinet_body_0.receiveShadow = options.receiveShadow ?? true;
  mesh_cabinet_body_0.userData.sculptComponent = {"id": "cabinet-body", "name": "Metronome cabinet body", "level": "macro", "role": "body", "importance": 0.9, "confidence": 0.85, "primitive": "extrude", "topologyClass": "assembled-solid", "topologyRationale": "Flat-faced rounded-corner rectangular metronome chassis extruded to real depth without pinch subdivision.", "geometryDescriptor": {"topologyIntent": "Rounded rectangle extrude for true cabinet silhouette", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.022, "segments": 2}, "profile2D": {"points": [[0.107, -0.218], [0.11542, -0.21633], [0.12256, -0.21156], [0.12733, -0.20442], [0.129, -0.196], [0.129, 0.196], [0.12733, 0.20442], [0.12256, 0.21156], [0.11542, 0.21633], [0.107, 0.218], [-0.107, 0.218], [-0.11542, 0.21633], [-0.12256, 0.21156], [-0.12733, 0.20442], [-0.129, 0.196], [-0.129, -0.196], [-0.12733, -0.20442], [-0.12256, -0.21156], [-0.11542, -0.21633], [-0.107, -0.218]], "depth": 0.16}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "smooth normals"}, "parent": null, "attachment": null, "transform": {"position": [0.0, 0.585, -0.08], "rotation": [0, 0, 0]}, "material": "cabinet_enamel", "materialLayers": ["cabinet_enamel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(99, 47, 26, 1.0)", "secondaryAlbedo": "rgba(87, 43, 25, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.85, "roughnessEstimate": 0.56, "metalnessEstimate": 0.15, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(99, 47, 26, 1.0)"}, {"offset": 1.0, "color": "rgba(87, 43, 25, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/cabinet_enamel.png"}, "localFeatures": [{"id": "cabinet-chamfer-bevel", "kind": "bevel", "description": "Rounded top and vertical side bevels"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "body", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_cabinet_body_0.add(mesh_cabinet_body_0);
  meshes["cabinet-body"] = mesh_cabinet_body_0;
  colliders["cabinet-body"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_cabinet_body_0);

  const attachment_carry_handle_1 = {"parentId": "cabinet-body", "parentSocket": "top-deck", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_carry_handle_1 = makeAttachmentEndpoint(attachment_carry_handle_1);
  const node_carry_handle_1 = new THREE.Group();
  node_carry_handle_1.name = "Top carry handle arch__pivot";
  node_carry_handle_1.scale.set(1, 1, 1);
  if (endpoint_carry_handle_1) {
    node_carry_handle_1.position.copy(endpoint_carry_handle_1.start);
    node_carry_handle_1.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_carry_handle_1.position.set(0.0, 0.212, 0.08);
    node_carry_handle_1.rotation.set(0.0, 0.0, 0.0);
  }
  node_carry_handle_1.userData.sculptComponent = {"id": "carry-handle", "name": "Top carry handle arch", "level": "meso", "role": "handle", "importance": 0.7, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "assembled-solid", "topologyRationale": "Curved rectangular handle arch spanning cabinet top deck.", "geometryDescriptor": {"topologyIntent": "Arched top carry handle sweep", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.004, "segments": 2}, "curveSweep": {"spine": [[-0.095, -0.012, 0], [-0.092, 0.024, 0], [-0.05, 0.032, 0], [0, 0.033, 0], [0.05, 0.032, 0], [0.092, 0.024, 0], [0.095, -0.012, 0]], "crossSection": {"points": [[-0.009, -0.008], [0.009, -0.008], [0.009, 0.008], [-0.009, 0.008]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "top-deck", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.0, 0.212, 0.08], "rotation": [0, 0, 0]}, "material": "cabinet_enamel", "materialLayers": ["cabinet_enamel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(99, 47, 26, 1.0)", "secondaryAlbedo": "rgba(87, 43, 25, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.85, "roughnessEstimate": 0.56, "metalnessEstimate": 0.15, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(99, 47, 26, 1.0)"}, {"offset": 1.0, "color": "rgba(87, 43, 25, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/cabinet_enamel.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "handle", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}}};
  node_carry_handle_1.userData.actionProfile = {"animationRole": "handle", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}};
  (nodes["cabinet-body"] ?? root).add(node_carry_handle_1);
  nodes["carry-handle"] = node_carry_handle_1;
  const mesh_carry_handle_1Geometry = endpoint_carry_handle_1
    ? new THREE.CylinderGeometry(endpoint_carry_handle_1.endRadius, endpoint_carry_handle_1.baseRadius, endpoint_carry_handle_1.length, 32, 12)
    : buildCurveSweepGeometry({"spine": [[-0.095, -0.012, 0], [-0.092, 0.024, 0], [-0.05, 0.032, 0], [0, 0.033, 0], [0.05, 0.032, 0], [0.092, 0.024, 0], [0.095, -0.012, 0]], "crossSection": {"points": [[-0.009, -0.008], [0.009, -0.008], [0.009, 0.008], [-0.009, 0.008]]}});
  if (!endpoint_carry_handle_1) {
    mesh_carry_handle_1Geometry.scale(1, 1, 1);
  }
  const mesh_carry_handle_1 = new THREE.Mesh(
    mesh_carry_handle_1Geometry,
    materialMap["cabinet_enamel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_carry_handle_1.name = "Top carry handle arch";
  if (endpoint_carry_handle_1) {
    mesh_carry_handle_1.position.copy(endpoint_carry_handle_1.midpoint);
    mesh_carry_handle_1.quaternion.copy(endpoint_carry_handle_1.quaternion);
  }
  mesh_carry_handle_1.castShadow = options.castShadow ?? true;
  mesh_carry_handle_1.receiveShadow = options.receiveShadow ?? true;
  mesh_carry_handle_1.userData.sculptComponent = {"id": "carry-handle", "name": "Top carry handle arch", "level": "meso", "role": "handle", "importance": 0.7, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "assembled-solid", "topologyRationale": "Curved rectangular handle arch spanning cabinet top deck.", "geometryDescriptor": {"topologyIntent": "Arched top carry handle sweep", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.004, "segments": 2}, "curveSweep": {"spine": [[-0.095, -0.012, 0], [-0.092, 0.024, 0], [-0.05, 0.032, 0], [0, 0.033, 0], [0.05, 0.032, 0], [0.092, 0.024, 0], [0.095, -0.012, 0]], "crossSection": {"points": [[-0.009, -0.008], [0.009, -0.008], [0.009, 0.008], [-0.009, 0.008]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "top-deck", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.0, 0.212, 0.08], "rotation": [0, 0, 0]}, "material": "cabinet_enamel", "materialLayers": ["cabinet_enamel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(99, 47, 26, 1.0)", "secondaryAlbedo": "rgba(87, 43, 25, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.85, "roughnessEstimate": 0.56, "metalnessEstimate": 0.15, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(99, 47, 26, 1.0)"}, {"offset": 1.0, "color": "rgba(87, 43, 25, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/cabinet_enamel.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "handle", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cabinet_enamel"}}};
  node_carry_handle_1.add(mesh_carry_handle_1);
  meshes["carry-handle"] = mesh_carry_handle_1;
  colliders["carry-handle"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_carry_handle_1);

  const endpoint_pendulum_pivot_2 = makeAttachmentEndpoint(null);
  const node_pendulum_pivot_2 = new THREE.Group();
  node_pendulum_pivot_2.name = "Pendulum rear pivot post__pivot";
  node_pendulum_pivot_2.scale.set(1, 1, 1);
  if (endpoint_pendulum_pivot_2) {
    node_pendulum_pivot_2.position.copy(endpoint_pendulum_pivot_2.start);
    node_pendulum_pivot_2.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pendulum_pivot_2.position.set(0.015, 0.246, 0.05);
    node_pendulum_pivot_2.rotation.set(0.0, 0.0, 0.0);
  }
  node_pendulum_pivot_2.userData.sculptComponent = {"id": "pendulum-pivot", "name": "Pendulum rear pivot post", "level": "meso", "role": "hinge", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Brass pivot tab projecting behind carry handle on cabinet top.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for pendulum-pivot", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "top-rear", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.015, 0.246, 0.05], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "hinge", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.028, "height": 0.086, "depth": 0.02, "units": "relative", "confidence": 0.85}};
  node_pendulum_pivot_2.userData.actionProfile = {"animationRole": "hinge", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}};
  (nodes["cabinet-body"] ?? root).add(node_pendulum_pivot_2);
  nodes["pendulum-pivot"] = node_pendulum_pivot_2;
  const mesh_pendulum_pivot_2Geometry = endpoint_pendulum_pivot_2
    ? new THREE.CylinderGeometry(endpoint_pendulum_pivot_2.endRadius, endpoint_pendulum_pivot_2.baseRadius, endpoint_pendulum_pivot_2.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_pendulum_pivot_2) {
    mesh_pendulum_pivot_2Geometry.scale(0.028, 0.086, 0.02);
  }
  const mesh_pendulum_pivot_2 = new THREE.Mesh(
    mesh_pendulum_pivot_2Geometry,
    materialMap["brass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pendulum_pivot_2.name = "Pendulum rear pivot post";
  if (endpoint_pendulum_pivot_2) {
    mesh_pendulum_pivot_2.position.copy(endpoint_pendulum_pivot_2.midpoint);
    mesh_pendulum_pivot_2.quaternion.copy(endpoint_pendulum_pivot_2.quaternion);
  }
  mesh_pendulum_pivot_2.castShadow = options.castShadow ?? true;
  mesh_pendulum_pivot_2.receiveShadow = options.receiveShadow ?? true;
  mesh_pendulum_pivot_2.userData.sculptComponent = {"id": "pendulum-pivot", "name": "Pendulum rear pivot post", "level": "meso", "role": "hinge", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Brass pivot tab projecting behind carry handle on cabinet top.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for pendulum-pivot", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "top-rear", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.015, 0.246, 0.05], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "hinge", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.028, "height": 0.086, "depth": 0.02, "units": "relative", "confidence": 0.85}};
  node_pendulum_pivot_2.add(mesh_pendulum_pivot_2);
  meshes["pendulum-pivot"] = mesh_pendulum_pivot_2;
  colliders["pendulum-pivot"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_pendulum_pivot_2);

  const attachment_pendulum_rod_3 = {"parentId": "pendulum-pivot", "parentSocket": "pivot-pin", "contactType": "socket", "localStart": [-0.01, 0.005, 0.0], "localEnd": [0.195, 0.172, 0.0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.0055, "endRadius": 0.0055};
  const endpoint_pendulum_rod_3 = makeAttachmentEndpoint(attachment_pendulum_rod_3);
  const node_pendulum_rod_3 = new THREE.Group();
  node_pendulum_rod_3.name = "Metronome pendulum rod__pivot";
  node_pendulum_rod_3.scale.set(1, 1, 1);
  if (endpoint_pendulum_rod_3) {
    node_pendulum_rod_3.position.copy(endpoint_pendulum_rod_3.start);
    node_pendulum_rod_3.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pendulum_rod_3.position.set(0.0, 0.0, 0.0);
    node_pendulum_rod_3.rotation.set(0.0, 0.0, 0.0);
  }
  node_pendulum_rod_3.userData.sculptComponent = {"id": "pendulum-rod", "name": "Metronome pendulum rod", "level": "macro", "role": "attachment", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Straight chrome-steel metronome rod angled +39 deg toward character-left (+X) up to top apex.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for pendulum-rod", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "pendulum-pivot", "attachment": {"parentId": "pendulum-pivot", "parentSocket": "pivot-pin", "contactType": "socket", "localStart": [-0.01, 0.005, 0.0], "localEnd": [0.195, 0.172, 0.0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.0055, "endRadius": 0.0055}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "chrome_steel", "materialLayers": ["chrome_steel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(162, 163, 158, 1.0)", "secondaryAlbedo": "rgba(128, 130, 126, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.2, "metalnessEstimate": 0.92, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(162, 163, 158, 1.0)"}, {"offset": 1.0, "color": "rgba(128, 130, 126, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}}};
  node_pendulum_rod_3.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}};
  (nodes["pendulum-pivot"] ?? root).add(node_pendulum_rod_3);
  nodes["pendulum-rod"] = node_pendulum_rod_3;
  const mesh_pendulum_rod_3Geometry = endpoint_pendulum_rod_3
    ? new THREE.CylinderGeometry(endpoint_pendulum_rod_3.endRadius, endpoint_pendulum_rod_3.baseRadius, endpoint_pendulum_rod_3.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_pendulum_rod_3) {
    mesh_pendulum_rod_3Geometry.scale(1, 1, 1);
  }
  const mesh_pendulum_rod_3 = new THREE.Mesh(
    mesh_pendulum_rod_3Geometry,
    materialMap["chrome_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pendulum_rod_3.name = "Metronome pendulum rod";
  if (endpoint_pendulum_rod_3) {
    mesh_pendulum_rod_3.position.copy(endpoint_pendulum_rod_3.midpoint);
    mesh_pendulum_rod_3.quaternion.copy(endpoint_pendulum_rod_3.quaternion);
  }
  mesh_pendulum_rod_3.castShadow = options.castShadow ?? true;
  mesh_pendulum_rod_3.receiveShadow = options.receiveShadow ?? true;
  mesh_pendulum_rod_3.userData.sculptComponent = {"id": "pendulum-rod", "name": "Metronome pendulum rod", "level": "macro", "role": "attachment", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Straight chrome-steel metronome rod angled +39 deg toward character-left (+X) up to top apex.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for pendulum-rod", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "pendulum-pivot", "attachment": {"parentId": "pendulum-pivot", "parentSocket": "pivot-pin", "contactType": "socket", "localStart": [-0.01, 0.005, 0.0], "localEnd": [0.195, 0.172, 0.0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.0055, "endRadius": 0.0055}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "chrome_steel", "materialLayers": ["chrome_steel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(162, 163, 158, 1.0)", "secondaryAlbedo": "rgba(128, 130, 126, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.2, "metalnessEstimate": 0.92, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(162, 163, 158, 1.0)"}, {"offset": 1.0, "color": "rgba(128, 130, 126, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}}};
  node_pendulum_rod_3.add(mesh_pendulum_rod_3);
  meshes["pendulum-rod"] = mesh_pendulum_rod_3;
  colliders["pendulum-rod"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["pendulum-pivot"] ??= [];
  destructionGroups["pendulum-pivot"].push(node_pendulum_rod_3);

  const endpoint_pendulum_weight_4 = makeAttachmentEndpoint(null);
  const node_pendulum_weight_4 = new THREE.Group();
  node_pendulum_weight_4.name = "Pendulum brass counterweight__pivot";
  node_pendulum_weight_4.scale.set(1, 1, 1);
  if (endpoint_pendulum_weight_4) {
    node_pendulum_weight_4.position.copy(endpoint_pendulum_weight_4.start);
    node_pendulum_weight_4.rotation.set(0.0, 0.0, -0.78);
  } else {
    node_pendulum_weight_4.position.set(0.14, 0.125, -0.01);
    node_pendulum_weight_4.rotation.set(0.0, 0.0, -0.78);
  }
  node_pendulum_weight_4.userData.sculptComponent = {"id": "pendulum-weight", "name": "Pendulum brass counterweight", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "extrude", "topologyClass": "assembled-solid", "topologyRationale": "Trapezoidal chamfered brass weight riding on upper pendulum wand.", "geometryDescriptor": {"topologyIntent": "Trapezoidal brass counterweight prism", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.003, "segments": 2}, "profile2D": {"points": [[-0.016, -0.022], [0.016, -0.022], [0.024, 0.022], [-0.024, 0.022]], "depth": 0.02}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "weighted normals"}, "parent": "pendulum-pivot", "attachment": {"parentId": "pendulum-pivot", "parentSocket": "rod-collar", "contactType": "embed", "localStart": [0.14, 0.125, 0.0], "localEnd": [0.14, 0.125, 0.0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.14, 0.125, -0.01], "rotation": [0, 0, -0.78]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [{"id": "pendulum-counterweight-bevel", "kind": "bevel", "description": "Beveled brass weight perimeter"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_pendulum_weight_4.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}};
  (nodes["pendulum-pivot"] ?? root).add(node_pendulum_weight_4);
  nodes["pendulum-weight"] = node_pendulum_weight_4;
  const mesh_pendulum_weight_4Geometry = endpoint_pendulum_weight_4
    ? new THREE.CylinderGeometry(endpoint_pendulum_weight_4.endRadius, endpoint_pendulum_weight_4.baseRadius, endpoint_pendulum_weight_4.length, 32, 12)
    : buildExtrudeGeometry({"points": [[-0.016, -0.022], [0.016, -0.022], [0.024, 0.022], [-0.024, 0.022]], "depth": 0.02});
  if (!endpoint_pendulum_weight_4) {
    mesh_pendulum_weight_4Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_pendulum_weight_4 = new THREE.Mesh(
    mesh_pendulum_weight_4Geometry,
    materialMap["brass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pendulum_weight_4.name = "Pendulum brass counterweight";
  if (endpoint_pendulum_weight_4) {
    mesh_pendulum_weight_4.position.copy(endpoint_pendulum_weight_4.midpoint);
    mesh_pendulum_weight_4.quaternion.copy(endpoint_pendulum_weight_4.quaternion);
  }
  mesh_pendulum_weight_4.castShadow = options.castShadow ?? true;
  mesh_pendulum_weight_4.receiveShadow = options.receiveShadow ?? true;
  mesh_pendulum_weight_4.userData.sculptComponent = {"id": "pendulum-weight", "name": "Pendulum brass counterweight", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "extrude", "topologyClass": "assembled-solid", "topologyRationale": "Trapezoidal chamfered brass weight riding on upper pendulum wand.", "geometryDescriptor": {"topologyIntent": "Trapezoidal brass counterweight prism", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.003, "segments": 2}, "profile2D": {"points": [[-0.016, -0.022], [0.016, -0.022], [0.024, 0.022], [-0.024, 0.022]], "depth": 0.02}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "weighted normals"}, "parent": "pendulum-pivot", "attachment": {"parentId": "pendulum-pivot", "parentSocket": "rod-collar", "contactType": "embed", "localStart": [0.14, 0.125, 0.0], "localEnd": [0.14, 0.125, 0.0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.14, 0.125, -0.01], "rotation": [0, 0, -0.78]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [{"id": "pendulum-counterweight-bevel", "kind": "bevel", "description": "Beveled brass weight perimeter"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pendulum-pivot", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_pendulum_weight_4.add(mesh_pendulum_weight_4);
  meshes["pendulum-weight"] = mesh_pendulum_weight_4;
  colliders["pendulum-weight"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["pendulum-pivot"] ??= [];
  destructionGroups["pendulum-pivot"].push(node_pendulum_weight_4);

  const attachment_headphone_band_5 = {"parentId": "cabinet-body", "parentSocket": "sides", "contactType": "overlap", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_headphone_band_5 = makeAttachmentEndpoint(attachment_headphone_band_5);
  const node_headphone_band_5 = new THREE.Group();
  node_headphone_band_5.name = "Studio headphone arched headband__pivot";
  node_headphone_band_5.scale.set(1, 1, 1);
  if (endpoint_headphone_band_5) {
    node_headphone_band_5.position.copy(endpoint_headphone_band_5.start);
    node_headphone_band_5.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_headphone_band_5.position.set(0.0, 0.145, 0.075);
    node_headphone_band_5.rotation.set(0.0, 0.0, 0.0);
  }
  node_headphone_band_5.userData.sculptComponent = {"id": "headphone-band", "name": "Studio headphone arched headband", "level": "macro", "role": "trim", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "assembled-solid", "topologyRationale": "Thick curved black leatherette headband arching over carry handle to connect cleanly into earcups.", "geometryDescriptor": {"topologyIntent": "Arched elliptical headband sweep seated atop cups", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.004, "segments": 2}, "curveSweep": {"spine": [[-0.18, 0.0, 0.0], [-0.17654, 0.0398, 0.0], [-0.1663, 0.07807, 0.0], [-0.14966, 0.11334, 0.0], [-0.12728, 0.14425, 0.0], [-0.1, 0.16962, 0.0], [-0.06888, 0.18847, 0.0], [-0.03512, 0.20008, 0.0], [0.0, 0.204, 0.0], [0.03512, 0.20008, 0.0], [0.06888, 0.18847, 0.0], [0.1, 0.16962, 0.0], [0.12728, 0.14425, 0.0], [0.14966, 0.11334, 0.0], [0.1663, 0.07807, 0.0], [0.17654, 0.0398, 0.0], [0.18, 0.0, 0.0]], "crossSection": {"points": [[-0.011, -0.016], [0.011, -0.016], [0.011, 0.016], [-0.011, 0.016]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "sides", "contactType": "overlap", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.0, 0.145, 0.075], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "trim", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_headphone_band_5.userData.actionProfile = {"animationRole": "trim", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["cabinet-body"] ?? root).add(node_headphone_band_5);
  nodes["headphone-band"] = node_headphone_band_5;
  const mesh_headphone_band_5Geometry = endpoint_headphone_band_5
    ? new THREE.CylinderGeometry(endpoint_headphone_band_5.endRadius, endpoint_headphone_band_5.baseRadius, endpoint_headphone_band_5.length, 32, 12)
    : buildCurveSweepGeometry({"spine": [[-0.18, 0.0, 0.0], [-0.17654, 0.0398, 0.0], [-0.1663, 0.07807, 0.0], [-0.14966, 0.11334, 0.0], [-0.12728, 0.14425, 0.0], [-0.1, 0.16962, 0.0], [-0.06888, 0.18847, 0.0], [-0.03512, 0.20008, 0.0], [0.0, 0.204, 0.0], [0.03512, 0.20008, 0.0], [0.06888, 0.18847, 0.0], [0.1, 0.16962, 0.0], [0.12728, 0.14425, 0.0], [0.14966, 0.11334, 0.0], [0.1663, 0.07807, 0.0], [0.17654, 0.0398, 0.0], [0.18, 0.0, 0.0]], "crossSection": {"points": [[-0.011, -0.016], [0.011, -0.016], [0.011, 0.016], [-0.011, 0.016]]}});
  if (!endpoint_headphone_band_5) {
    mesh_headphone_band_5Geometry.scale(1, 1, 1);
  }
  const mesh_headphone_band_5 = new THREE.Mesh(
    mesh_headphone_band_5Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_headphone_band_5.name = "Studio headphone arched headband";
  if (endpoint_headphone_band_5) {
    mesh_headphone_band_5.position.copy(endpoint_headphone_band_5.midpoint);
    mesh_headphone_band_5.quaternion.copy(endpoint_headphone_band_5.quaternion);
  }
  mesh_headphone_band_5.castShadow = options.castShadow ?? true;
  mesh_headphone_band_5.receiveShadow = options.receiveShadow ?? true;
  mesh_headphone_band_5.userData.sculptComponent = {"id": "headphone-band", "name": "Studio headphone arched headband", "level": "macro", "role": "trim", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "assembled-solid", "topologyRationale": "Thick curved black leatherette headband arching over carry handle to connect cleanly into earcups.", "geometryDescriptor": {"topologyIntent": "Arched elliptical headband sweep seated atop cups", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.004, "segments": 2}, "curveSweep": {"spine": [[-0.18, 0.0, 0.0], [-0.17654, 0.0398, 0.0], [-0.1663, 0.07807, 0.0], [-0.14966, 0.11334, 0.0], [-0.12728, 0.14425, 0.0], [-0.1, 0.16962, 0.0], [-0.06888, 0.18847, 0.0], [-0.03512, 0.20008, 0.0], [0.0, 0.204, 0.0], [0.03512, 0.20008, 0.0], [0.06888, 0.18847, 0.0], [0.1, 0.16962, 0.0], [0.12728, 0.14425, 0.0], [0.14966, 0.11334, 0.0], [0.1663, 0.07807, 0.0], [0.17654, 0.0398, 0.0], [0.18, 0.0, 0.0]], "crossSection": {"points": [[-0.011, -0.016], [0.011, -0.016], [0.011, 0.016], [-0.011, 0.016]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "sides", "contactType": "overlap", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.0, 0.145, 0.075], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "trim", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_headphone_band_5.add(mesh_headphone_band_5);
  meshes["headphone-band"] = mesh_headphone_band_5;
  colliders["headphone-band"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_headphone_band_5);

  const attachment_headphone_cup_l_6 = {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_headphone_cup_l_6 = makeAttachmentEndpoint(attachment_headphone_cup_l_6);
  const node_headphone_cup_l_6 = new THREE.Group();
  node_headphone_cup_l_6.name = "Headphone earcup outer shell (left)__pivot";
  node_headphone_cup_l_6.scale.set(1, 1, 1);
  if (endpoint_headphone_cup_l_6) {
    node_headphone_cup_l_6.position.copy(endpoint_headphone_cup_l_6.start);
    node_headphone_cup_l_6.rotation.set(0.0, 0.0, 1.5707963267948966);
  } else {
    node_headphone_cup_l_6.position.set(0.174, 0.105, 0.075);
    node_headphone_cup_l_6.rotation.set(0.0, 0.0, 1.5707963267948966);
  }
  node_headphone_cup_l_6.userData.sculptComponent = {"id": "headphone-cup-l", "name": "Headphone earcup outer shell (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Molded outer earcup housing clamped on character-left (+X) cabinet flank.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-cup-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.174, 0.105, 0.075], "rotation": [0, 0, 1.5707963267948966]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}, "dimensions": {"width": 0.245, "height": 0.048, "depth": 0.18, "units": "relative", "confidence": 0.85}};
  node_headphone_cup_l_6.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["cabinet-body"] ?? root).add(node_headphone_cup_l_6);
  nodes["headphone-cup-l"] = node_headphone_cup_l_6;
  const mesh_headphone_cup_l_6Geometry = endpoint_headphone_cup_l_6
    ? new THREE.CylinderGeometry(endpoint_headphone_cup_l_6.endRadius, endpoint_headphone_cup_l_6.baseRadius, endpoint_headphone_cup_l_6.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_headphone_cup_l_6) {
    mesh_headphone_cup_l_6Geometry.scale(0.245, 0.048, 0.18);
  }
  const mesh_headphone_cup_l_6 = new THREE.Mesh(
    mesh_headphone_cup_l_6Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_headphone_cup_l_6.name = "Headphone earcup outer shell (left)";
  if (endpoint_headphone_cup_l_6) {
    mesh_headphone_cup_l_6.position.copy(endpoint_headphone_cup_l_6.midpoint);
    mesh_headphone_cup_l_6.quaternion.copy(endpoint_headphone_cup_l_6.quaternion);
  }
  mesh_headphone_cup_l_6.castShadow = options.castShadow ?? true;
  mesh_headphone_cup_l_6.receiveShadow = options.receiveShadow ?? true;
  mesh_headphone_cup_l_6.userData.sculptComponent = {"id": "headphone-cup-l", "name": "Headphone earcup outer shell (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Molded outer earcup housing clamped on character-left (+X) cabinet flank.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-cup-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.174, 0.105, 0.075], "rotation": [0, 0, 1.5707963267948966]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}, "dimensions": {"width": 0.245, "height": 0.048, "depth": 0.18, "units": "relative", "confidence": 0.85}};
  node_headphone_cup_l_6.add(mesh_headphone_cup_l_6);
  meshes["headphone-cup-l"] = mesh_headphone_cup_l_6;
  colliders["headphone-cup-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_headphone_cup_l_6);

  const attachment_headphone_cup_r_7 = {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_headphone_cup_r_7 = makeAttachmentEndpoint(attachment_headphone_cup_r_7);
  const node_headphone_cup_r_7 = new THREE.Group();
  node_headphone_cup_r_7.name = "Headphone earcup outer shell (right)__pivot";
  node_headphone_cup_r_7.scale.set(1, 1, 1);
  if (endpoint_headphone_cup_r_7) {
    node_headphone_cup_r_7.position.copy(endpoint_headphone_cup_r_7.start);
    node_headphone_cup_r_7.rotation.set(0.0, 0.0, -1.5707963267948966);
  } else {
    node_headphone_cup_r_7.position.set(-0.174, 0.105, 0.075);
    node_headphone_cup_r_7.rotation.set(0.0, 0.0, -1.5707963267948966);
  }
  node_headphone_cup_r_7.userData.sculptComponent = {"id": "headphone-cup-r", "name": "Headphone earcup outer shell (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Molded outer earcup housing clamped on character-right (-X) cabinet flank.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-cup-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.174, 0.105, 0.075], "rotation": [0, 0, -1.5707963267948966]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}, "dimensions": {"width": 0.245, "height": 0.048, "depth": 0.18, "units": "relative", "confidence": 0.85}};
  node_headphone_cup_r_7.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["cabinet-body"] ?? root).add(node_headphone_cup_r_7);
  nodes["headphone-cup-r"] = node_headphone_cup_r_7;
  const mesh_headphone_cup_r_7Geometry = endpoint_headphone_cup_r_7
    ? new THREE.CylinderGeometry(endpoint_headphone_cup_r_7.endRadius, endpoint_headphone_cup_r_7.baseRadius, endpoint_headphone_cup_r_7.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_headphone_cup_r_7) {
    mesh_headphone_cup_r_7Geometry.scale(0.245, 0.048, 0.18);
  }
  const mesh_headphone_cup_r_7 = new THREE.Mesh(
    mesh_headphone_cup_r_7Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_headphone_cup_r_7.name = "Headphone earcup outer shell (right)";
  if (endpoint_headphone_cup_r_7) {
    mesh_headphone_cup_r_7.position.copy(endpoint_headphone_cup_r_7.midpoint);
    mesh_headphone_cup_r_7.quaternion.copy(endpoint_headphone_cup_r_7.quaternion);
  }
  mesh_headphone_cup_r_7.castShadow = options.castShadow ?? true;
  mesh_headphone_cup_r_7.receiveShadow = options.receiveShadow ?? true;
  mesh_headphone_cup_r_7.userData.sculptComponent = {"id": "headphone-cup-r", "name": "Headphone earcup outer shell (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Molded outer earcup housing clamped on character-right (-X) cabinet flank.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-cup-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.174, 0.105, 0.075], "rotation": [0, 0, -1.5707963267948966]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}, "dimensions": {"width": 0.245, "height": 0.048, "depth": 0.18, "units": "relative", "confidence": 0.85}};
  node_headphone_cup_r_7.add(mesh_headphone_cup_r_7);
  meshes["headphone-cup-r"] = mesh_headphone_cup_r_7;
  colliders["headphone-cup-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_headphone_cup_r_7);

  const attachment_headphone_pad_l_8 = {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_headphone_pad_l_8 = makeAttachmentEndpoint(attachment_headphone_pad_l_8);
  const node_headphone_pad_l_8 = new THREE.Group();
  node_headphone_pad_l_8.name = "Headphone foam earpad (left)__pivot";
  node_headphone_pad_l_8.scale.set(1, 1, 1);
  if (endpoint_headphone_pad_l_8) {
    node_headphone_pad_l_8.position.copy(endpoint_headphone_pad_l_8.start);
    node_headphone_pad_l_8.rotation.set(0.0, 0.0, 1.5707963267948966);
  } else {
    node_headphone_pad_l_8.position.set(0.142, 0.105, 0.075);
    node_headphone_pad_l_8.rotation.set(0.0, 0.0, 1.5707963267948966);
  }
  node_headphone_pad_l_8.userData.sculptComponent = {"id": "headphone-pad-l", "name": "Headphone foam earpad (left)", "level": "meso", "role": "cushion", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Soft acoustic foam ear cushion pressed against character-left (+X) cabinet wall.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-pad-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.142, 0.105, 0.075], "rotation": [0, 0, 1.5707963267948966]}, "material": "earpad_foam", "materialLayers": ["earpad_foam"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(62, 62, 58, 1.0)", "secondaryAlbedo": "rgba(42, 40, 36, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.82, "roughnessEstimate": 0.86, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(62, 62, 58, 1.0)"}, {"offset": 1.0, "color": "rgba(42, 40, 36, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/earpad_foam.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}}, "dimensions": {"width": 0.23, "height": 0.036, "depth": 0.168, "units": "relative", "confidence": 0.85}};
  node_headphone_pad_l_8.userData.actionProfile = {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}};
  (nodes["cabinet-body"] ?? root).add(node_headphone_pad_l_8);
  nodes["headphone-pad-l"] = node_headphone_pad_l_8;
  const mesh_headphone_pad_l_8Geometry = endpoint_headphone_pad_l_8
    ? new THREE.CylinderGeometry(endpoint_headphone_pad_l_8.endRadius, endpoint_headphone_pad_l_8.baseRadius, endpoint_headphone_pad_l_8.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_headphone_pad_l_8) {
    mesh_headphone_pad_l_8Geometry.scale(0.23, 0.036, 0.168);
  }
  const mesh_headphone_pad_l_8 = new THREE.Mesh(
    mesh_headphone_pad_l_8Geometry,
    materialMap["earpad_foam"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_headphone_pad_l_8.name = "Headphone foam earpad (left)";
  if (endpoint_headphone_pad_l_8) {
    mesh_headphone_pad_l_8.position.copy(endpoint_headphone_pad_l_8.midpoint);
    mesh_headphone_pad_l_8.quaternion.copy(endpoint_headphone_pad_l_8.quaternion);
  }
  mesh_headphone_pad_l_8.castShadow = options.castShadow ?? true;
  mesh_headphone_pad_l_8.receiveShadow = options.receiveShadow ?? true;
  mesh_headphone_pad_l_8.userData.sculptComponent = {"id": "headphone-pad-l", "name": "Headphone foam earpad (left)", "level": "meso", "role": "cushion", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Soft acoustic foam ear cushion pressed against character-left (+X) cabinet wall.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-pad-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-left", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.142, 0.105, 0.075], "rotation": [0, 0, 1.5707963267948966]}, "material": "earpad_foam", "materialLayers": ["earpad_foam"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(62, 62, 58, 1.0)", "secondaryAlbedo": "rgba(42, 40, 36, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.82, "roughnessEstimate": 0.86, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(62, 62, 58, 1.0)"}, {"offset": 1.0, "color": "rgba(42, 40, 36, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/earpad_foam.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}}, "dimensions": {"width": 0.23, "height": 0.036, "depth": 0.168, "units": "relative", "confidence": 0.85}};
  node_headphone_pad_l_8.add(mesh_headphone_pad_l_8);
  meshes["headphone-pad-l"] = mesh_headphone_pad_l_8;
  colliders["headphone-pad-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_headphone_pad_l_8);

  const attachment_headphone_pad_r_9 = {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_headphone_pad_r_9 = makeAttachmentEndpoint(attachment_headphone_pad_r_9);
  const node_headphone_pad_r_9 = new THREE.Group();
  node_headphone_pad_r_9.name = "Headphone foam earpad (right)__pivot";
  node_headphone_pad_r_9.scale.set(1, 1, 1);
  if (endpoint_headphone_pad_r_9) {
    node_headphone_pad_r_9.position.copy(endpoint_headphone_pad_r_9.start);
    node_headphone_pad_r_9.rotation.set(0.0, 0.0, -1.5707963267948966);
  } else {
    node_headphone_pad_r_9.position.set(-0.142, 0.105, 0.075);
    node_headphone_pad_r_9.rotation.set(0.0, 0.0, -1.5707963267948966);
  }
  node_headphone_pad_r_9.userData.sculptComponent = {"id": "headphone-pad-r", "name": "Headphone foam earpad (right)", "level": "meso", "role": "cushion", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Soft acoustic foam ear cushion pressed against character-right (-X) cabinet wall.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-pad-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.142, 0.105, 0.075], "rotation": [0, 0, -1.5707963267948966]}, "material": "earpad_foam", "materialLayers": ["earpad_foam"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(62, 62, 58, 1.0)", "secondaryAlbedo": "rgba(42, 40, 36, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.82, "roughnessEstimate": 0.86, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(62, 62, 58, 1.0)"}, {"offset": 1.0, "color": "rgba(42, 40, 36, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/earpad_foam.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}}, "dimensions": {"width": 0.23, "height": 0.036, "depth": 0.168, "units": "relative", "confidence": 0.85}};
  node_headphone_pad_r_9.userData.actionProfile = {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}};
  (nodes["cabinet-body"] ?? root).add(node_headphone_pad_r_9);
  nodes["headphone-pad-r"] = node_headphone_pad_r_9;
  const mesh_headphone_pad_r_9Geometry = endpoint_headphone_pad_r_9
    ? new THREE.CylinderGeometry(endpoint_headphone_pad_r_9.endRadius, endpoint_headphone_pad_r_9.baseRadius, endpoint_headphone_pad_r_9.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_headphone_pad_r_9) {
    mesh_headphone_pad_r_9Geometry.scale(0.23, 0.036, 0.168);
  }
  const mesh_headphone_pad_r_9 = new THREE.Mesh(
    mesh_headphone_pad_r_9Geometry,
    materialMap["earpad_foam"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_headphone_pad_r_9.name = "Headphone foam earpad (right)";
  if (endpoint_headphone_pad_r_9) {
    mesh_headphone_pad_r_9.position.copy(endpoint_headphone_pad_r_9.midpoint);
    mesh_headphone_pad_r_9.quaternion.copy(endpoint_headphone_pad_r_9.quaternion);
  }
  mesh_headphone_pad_r_9.castShadow = options.castShadow ?? true;
  mesh_headphone_pad_r_9.receiveShadow = options.receiveShadow ?? true;
  mesh_headphone_pad_r_9.userData.sculptComponent = {"id": "headphone-pad-r", "name": "Headphone foam earpad (right)", "level": "meso", "role": "cushion", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Soft acoustic foam ear cushion pressed against character-right (-X) cabinet wall.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for headphone-pad-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "side-right", "contactType": "butt", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.142, 0.105, 0.075], "rotation": [0, 0, -1.5707963267948966]}, "material": "earpad_foam", "materialLayers": ["earpad_foam"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(62, 62, 58, 1.0)", "secondaryAlbedo": "rgba(42, 40, 36, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.82, "roughnessEstimate": 0.86, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(62, 62, 58, 1.0)"}, {"offset": 1.0, "color": "rgba(42, 40, 36, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/earpad_foam.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cushion", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "earpad_foam"}}, "dimensions": {"width": 0.23, "height": 0.036, "depth": 0.168, "units": "relative", "confidence": 0.85}};
  node_headphone_pad_r_9.add(mesh_headphone_pad_r_9);
  meshes["headphone-pad-r"] = mesh_headphone_pad_r_9;
  colliders["headphone-pad-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_headphone_pad_r_9);

  const attachment_arm_l_10 = {"parentId": "cabinet-body", "parentSocket": "arm-socket-l", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_arm_l_10 = makeAttachmentEndpoint(attachment_arm_l_10);
  const node_arm_l_10 = new THREE.Group();
  node_arm_l_10.name = "Corrugated rubber arm (left)__pivot";
  node_arm_l_10.scale.set(1, 1, 1);
  if (endpoint_arm_l_10) {
    node_arm_l_10.position.copy(endpoint_arm_l_10.start);
    node_arm_l_10.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_arm_l_10.position.set(0.125, -0.075, 0.08);
    node_arm_l_10.rotation.set(0.0, 0.0, 0.0);
  }
  node_arm_l_10.userData.sculptComponent = {"id": "arm-l", "name": "Corrugated rubber arm (left)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Flexible curved black ribbed hose arm extending from character-left (+X) cabinet flank to mallet clamp.", "geometryDescriptor": {"topologyIntent": "Curved tubular arm hose sweep", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[0.0, 0.0, 0.0], [0.045, -0.002, 0.012], [0.095, -0.022, 0.022], [0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "arm-socket-l", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.125, -0.075, 0.08], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_arm_l_10.userData.actionProfile = {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["cabinet-body"] ?? root).add(node_arm_l_10);
  nodes["arm-l"] = node_arm_l_10;
  const mesh_arm_l_10Geometry = endpoint_arm_l_10
    ? new THREE.CylinderGeometry(endpoint_arm_l_10.endRadius, endpoint_arm_l_10.baseRadius, endpoint_arm_l_10.length, 32, 12)
    : buildCurveSweepGeometry({"spine": [[0.0, 0.0, 0.0], [0.045, -0.002, 0.012], [0.095, -0.022, 0.022], [0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}});
  if (!endpoint_arm_l_10) {
    mesh_arm_l_10Geometry.scale(1, 1, 1);
  }
  const mesh_arm_l_10 = new THREE.Mesh(
    mesh_arm_l_10Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_arm_l_10.name = "Corrugated rubber arm (left)";
  if (endpoint_arm_l_10) {
    mesh_arm_l_10.position.copy(endpoint_arm_l_10.midpoint);
    mesh_arm_l_10.quaternion.copy(endpoint_arm_l_10.quaternion);
  }
  mesh_arm_l_10.castShadow = options.castShadow ?? true;
  mesh_arm_l_10.receiveShadow = options.receiveShadow ?? true;
  mesh_arm_l_10.userData.sculptComponent = {"id": "arm-l", "name": "Corrugated rubber arm (left)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Flexible curved black ribbed hose arm extending from character-left (+X) cabinet flank to mallet clamp.", "geometryDescriptor": {"topologyIntent": "Curved tubular arm hose sweep", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[0.0, 0.0, 0.0], [0.045, -0.002, 0.012], [0.095, -0.022, 0.022], [0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "arm-socket-l", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.125, -0.075, 0.08], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_arm_l_10.add(mesh_arm_l_10);
  meshes["arm-l"] = mesh_arm_l_10;
  colliders["arm-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_arm_l_10);

  const attachment_arm_r_11 = {"parentId": "cabinet-body", "parentSocket": "arm-socket-r", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_arm_r_11 = makeAttachmentEndpoint(attachment_arm_r_11);
  const node_arm_r_11 = new THREE.Group();
  node_arm_r_11.name = "Corrugated rubber arm (right)__pivot";
  node_arm_r_11.scale.set(1, 1, 1);
  if (endpoint_arm_r_11) {
    node_arm_r_11.position.copy(endpoint_arm_r_11.start);
    node_arm_r_11.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_arm_r_11.position.set(-0.125, -0.075, 0.08);
    node_arm_r_11.rotation.set(0.0, 0.0, 0.0);
  }
  node_arm_r_11.userData.sculptComponent = {"id": "arm-r", "name": "Corrugated rubber arm (right)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Flexible curved black ribbed hose arm extending from character-right (-X) cabinet flank to mallet clamp.", "geometryDescriptor": {"topologyIntent": "Curved tubular arm hose sweep", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[-0.0, 0.0, 0.0], [-0.045, -0.002, 0.012], [-0.095, -0.022, 0.022], [-0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "arm-socket-r", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.125, -0.075, 0.08], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_arm_r_11.userData.actionProfile = {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["cabinet-body"] ?? root).add(node_arm_r_11);
  nodes["arm-r"] = node_arm_r_11;
  const mesh_arm_r_11Geometry = endpoint_arm_r_11
    ? new THREE.CylinderGeometry(endpoint_arm_r_11.endRadius, endpoint_arm_r_11.baseRadius, endpoint_arm_r_11.length, 32, 12)
    : buildCurveSweepGeometry({"spine": [[-0.0, 0.0, 0.0], [-0.045, -0.002, 0.012], [-0.095, -0.022, 0.022], [-0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}});
  if (!endpoint_arm_r_11) {
    mesh_arm_r_11Geometry.scale(1, 1, 1);
  }
  const mesh_arm_r_11 = new THREE.Mesh(
    mesh_arm_r_11Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_arm_r_11.name = "Corrugated rubber arm (right)";
  if (endpoint_arm_r_11) {
    mesh_arm_r_11.position.copy(endpoint_arm_r_11.midpoint);
    mesh_arm_r_11.quaternion.copy(endpoint_arm_r_11.quaternion);
  }
  mesh_arm_r_11.castShadow = options.castShadow ?? true;
  mesh_arm_r_11.receiveShadow = options.receiveShadow ?? true;
  mesh_arm_r_11.userData.sculptComponent = {"id": "arm-r", "name": "Corrugated rubber arm (right)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Flexible curved black ribbed hose arm extending from character-right (-X) cabinet flank to mallet clamp.", "geometryDescriptor": {"topologyIntent": "Curved tubular arm hose sweep", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[-0.0, 0.0, 0.0], [-0.045, -0.002, 0.012], [-0.095, -0.022, 0.022], [-0.138, -0.074, 0.028]], "crossSection": {"points": [[0.019, 0.0], [0.01537, 0.01117], [0.00587, 0.01807], [-0.00587, 0.01807], [-0.01537, 0.01117], [-0.019, 0.0], [-0.01537, -0.01117], [-0.00587, -0.01807], [0.00587, -0.01807], [0.01537, -0.01117]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": "cabinet-body", "attachment": {"parentId": "cabinet-body", "parentSocket": "arm-socket-r", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.015, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.125, -0.075, 0.08], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cabinet-body", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_arm_r_11.add(mesh_arm_r_11);
  meshes["arm-r"] = mesh_arm_r_11;
  colliders["arm-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cabinet-body"] ??= [];
  destructionGroups["cabinet-body"].push(node_arm_r_11);

  const endpoint_clamp_hand_l_12 = makeAttachmentEndpoint(null);
  const node_clamp_hand_l_12 = new THREE.Group();
  node_clamp_hand_l_12.name = "Brass binder-clamp hand (left)__pivot";
  node_clamp_hand_l_12.scale.set(1, 1, 1);
  if (endpoint_clamp_hand_l_12) {
    node_clamp_hand_l_12.position.copy(endpoint_clamp_hand_l_12.start);
    node_clamp_hand_l_12.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_clamp_hand_l_12.position.set(0.14, -0.078, 0.028);
    node_clamp_hand_l_12.rotation.set(0.0, 0.0, 0.0);
  }
  node_clamp_hand_l_12.userData.sculptComponent = {"id": "clamp-hand-l", "name": "Brass binder-clamp hand (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Mechanical brass clip hand attached to end of character-left hose arm.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for clamp-hand-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "arm-l", "attachment": {"parentId": "arm-l", "parentSocket": "wrist-l", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.14, -0.078, 0.028], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.036, "height": 0.056, "depth": 0.032, "units": "relative", "confidence": 0.85}};
  node_clamp_hand_l_12.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}};
  (nodes["arm-l"] ?? root).add(node_clamp_hand_l_12);
  nodes["clamp-hand-l"] = node_clamp_hand_l_12;
  const mesh_clamp_hand_l_12Geometry = endpoint_clamp_hand_l_12
    ? new THREE.CylinderGeometry(endpoint_clamp_hand_l_12.endRadius, endpoint_clamp_hand_l_12.baseRadius, endpoint_clamp_hand_l_12.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_clamp_hand_l_12) {
    mesh_clamp_hand_l_12Geometry.scale(0.036, 0.056, 0.032);
  }
  const mesh_clamp_hand_l_12 = new THREE.Mesh(
    mesh_clamp_hand_l_12Geometry,
    materialMap["brass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_clamp_hand_l_12.name = "Brass binder-clamp hand (left)";
  if (endpoint_clamp_hand_l_12) {
    mesh_clamp_hand_l_12.position.copy(endpoint_clamp_hand_l_12.midpoint);
    mesh_clamp_hand_l_12.quaternion.copy(endpoint_clamp_hand_l_12.quaternion);
  }
  mesh_clamp_hand_l_12.castShadow = options.castShadow ?? true;
  mesh_clamp_hand_l_12.receiveShadow = options.receiveShadow ?? true;
  mesh_clamp_hand_l_12.userData.sculptComponent = {"id": "clamp-hand-l", "name": "Brass binder-clamp hand (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Mechanical brass clip hand attached to end of character-left hose arm.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for clamp-hand-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "arm-l", "attachment": {"parentId": "arm-l", "parentSocket": "wrist-l", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.14, -0.078, 0.028], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.036, "height": 0.056, "depth": 0.032, "units": "relative", "confidence": 0.85}};
  node_clamp_hand_l_12.add(mesh_clamp_hand_l_12);
  meshes["clamp-hand-l"] = mesh_clamp_hand_l_12;
  colliders["clamp-hand-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["arm-l"] ??= [];
  destructionGroups["arm-l"].push(node_clamp_hand_l_12);

  const endpoint_clamp_hand_r_13 = makeAttachmentEndpoint(null);
  const node_clamp_hand_r_13 = new THREE.Group();
  node_clamp_hand_r_13.name = "Brass binder-clamp hand (right)__pivot";
  node_clamp_hand_r_13.scale.set(1, 1, 1);
  if (endpoint_clamp_hand_r_13) {
    node_clamp_hand_r_13.position.copy(endpoint_clamp_hand_r_13.start);
    node_clamp_hand_r_13.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_clamp_hand_r_13.position.set(-0.14, -0.078, 0.028);
    node_clamp_hand_r_13.rotation.set(0.0, 0.0, 0.0);
  }
  node_clamp_hand_r_13.userData.sculptComponent = {"id": "clamp-hand-r", "name": "Brass binder-clamp hand (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Mechanical brass clip hand attached to end of character-right hose arm.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for clamp-hand-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "arm-r", "attachment": {"parentId": "arm-r", "parentSocket": "wrist-r", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.14, -0.078, 0.028], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.036, "height": 0.056, "depth": 0.032, "units": "relative", "confidence": 0.85}};
  node_clamp_hand_r_13.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}};
  (nodes["arm-r"] ?? root).add(node_clamp_hand_r_13);
  nodes["clamp-hand-r"] = node_clamp_hand_r_13;
  const mesh_clamp_hand_r_13Geometry = endpoint_clamp_hand_r_13
    ? new THREE.CylinderGeometry(endpoint_clamp_hand_r_13.endRadius, endpoint_clamp_hand_r_13.baseRadius, endpoint_clamp_hand_r_13.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_clamp_hand_r_13) {
    mesh_clamp_hand_r_13Geometry.scale(0.036, 0.056, 0.032);
  }
  const mesh_clamp_hand_r_13 = new THREE.Mesh(
    mesh_clamp_hand_r_13Geometry,
    materialMap["brass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_clamp_hand_r_13.name = "Brass binder-clamp hand (right)";
  if (endpoint_clamp_hand_r_13) {
    mesh_clamp_hand_r_13.position.copy(endpoint_clamp_hand_r_13.midpoint);
    mesh_clamp_hand_r_13.quaternion.copy(endpoint_clamp_hand_r_13.quaternion);
  }
  mesh_clamp_hand_r_13.castShadow = options.castShadow ?? true;
  mesh_clamp_hand_r_13.receiveShadow = options.receiveShadow ?? true;
  mesh_clamp_hand_r_13.userData.sculptComponent = {"id": "clamp-hand-r", "name": "Brass binder-clamp hand (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Mechanical brass clip hand attached to end of character-right hose arm.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for clamp-hand-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "arm-r", "attachment": {"parentId": "arm-r", "parentSocket": "wrist-r", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.14, -0.078, 0.028], "rotation": [0, 0, 0]}, "material": "brass", "materialLayers": ["brass"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(153, 115, 73, 1.0)", "secondaryAlbedo": "rgba(138, 102, 62, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.34, "metalnessEstimate": 0.85, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(153, 115, 73, 1.0)"}, {"offset": 1.0, "color": "rgba(138, 102, 62, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "brass"}}, "dimensions": {"width": 0.036, "height": 0.056, "depth": 0.032, "units": "relative", "confidence": 0.85}};
  node_clamp_hand_r_13.add(mesh_clamp_hand_r_13);
  meshes["clamp-hand-r"] = mesh_clamp_hand_r_13;
  colliders["clamp-hand-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["arm-r"] ??= [];
  destructionGroups["arm-r"].push(node_clamp_hand_r_13);

  const attachment_mallet_shaft_l_14 = {"parentId": "clamp-hand-l", "parentSocket": "grip-l", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_mallet_shaft_l_14 = makeAttachmentEndpoint(attachment_mallet_shaft_l_14);
  const node_mallet_shaft_l_14 = new THREE.Group();
  node_mallet_shaft_l_14.name = "Wooden mallet shaft (left)__pivot";
  node_mallet_shaft_l_14.scale.set(1, 1, 1);
  if (endpoint_mallet_shaft_l_14) {
    node_mallet_shaft_l_14.position.copy(endpoint_mallet_shaft_l_14.start);
    node_mallet_shaft_l_14.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_mallet_shaft_l_14.position.set(0.006, 0.0, 0.01);
    node_mallet_shaft_l_14.rotation.set(0.0, 0.0, 0.0);
  }
  node_mallet_shaft_l_14.userData.sculptComponent = {"id": "mallet-shaft-l", "name": "Wooden mallet shaft (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Turned hardwood drumstick shaft held upright by character-left clamp hand.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for mallet-shaft-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "clamp-hand-l", "attachment": {"parentId": "clamp-hand-l", "parentSocket": "grip-l", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.006, 0.0, 0.01], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.016, "height": 0.23, "depth": 0.016, "units": "relative", "confidence": 0.85}};
  node_mallet_shaft_l_14.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["clamp-hand-l"] ?? root).add(node_mallet_shaft_l_14);
  nodes["mallet-shaft-l"] = node_mallet_shaft_l_14;
  const mesh_mallet_shaft_l_14Geometry = endpoint_mallet_shaft_l_14
    ? new THREE.CylinderGeometry(endpoint_mallet_shaft_l_14.endRadius, endpoint_mallet_shaft_l_14.baseRadius, endpoint_mallet_shaft_l_14.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_mallet_shaft_l_14) {
    mesh_mallet_shaft_l_14Geometry.scale(0.016, 0.23, 0.016);
  }
  const mesh_mallet_shaft_l_14 = new THREE.Mesh(
    mesh_mallet_shaft_l_14Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mallet_shaft_l_14.name = "Wooden mallet shaft (left)";
  if (endpoint_mallet_shaft_l_14) {
    mesh_mallet_shaft_l_14.position.copy(endpoint_mallet_shaft_l_14.midpoint);
    mesh_mallet_shaft_l_14.quaternion.copy(endpoint_mallet_shaft_l_14.quaternion);
  }
  mesh_mallet_shaft_l_14.castShadow = options.castShadow ?? true;
  mesh_mallet_shaft_l_14.receiveShadow = options.receiveShadow ?? true;
  mesh_mallet_shaft_l_14.userData.sculptComponent = {"id": "mallet-shaft-l", "name": "Wooden mallet shaft (left)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Turned hardwood drumstick shaft held upright by character-left clamp hand.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for mallet-shaft-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "clamp-hand-l", "attachment": {"parentId": "clamp-hand-l", "parentSocket": "grip-l", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [0.006, 0.0, 0.01], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.016, "height": 0.23, "depth": 0.016, "units": "relative", "confidence": 0.85}};
  node_mallet_shaft_l_14.add(mesh_mallet_shaft_l_14);
  meshes["mallet-shaft-l"] = mesh_mallet_shaft_l_14;
  colliders["mallet-shaft-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["clamp-hand-l"] ??= [];
  destructionGroups["clamp-hand-l"].push(node_mallet_shaft_l_14);

  const attachment_mallet_shaft_r_15 = {"parentId": "clamp-hand-r", "parentSocket": "grip-r", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_mallet_shaft_r_15 = makeAttachmentEndpoint(attachment_mallet_shaft_r_15);
  const node_mallet_shaft_r_15 = new THREE.Group();
  node_mallet_shaft_r_15.name = "Wooden mallet shaft (right)__pivot";
  node_mallet_shaft_r_15.scale.set(1, 1, 1);
  if (endpoint_mallet_shaft_r_15) {
    node_mallet_shaft_r_15.position.copy(endpoint_mallet_shaft_r_15.start);
    node_mallet_shaft_r_15.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_mallet_shaft_r_15.position.set(-0.006, 0.0, 0.01);
    node_mallet_shaft_r_15.rotation.set(0.0, 0.0, 0.0);
  }
  node_mallet_shaft_r_15.userData.sculptComponent = {"id": "mallet-shaft-r", "name": "Wooden mallet shaft (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Turned hardwood drumstick shaft held upright by character-right clamp hand.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for mallet-shaft-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "clamp-hand-r", "attachment": {"parentId": "clamp-hand-r", "parentSocket": "grip-r", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.006, 0.0, 0.01], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.016, "height": 0.23, "depth": 0.016, "units": "relative", "confidence": 0.85}};
  node_mallet_shaft_r_15.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["clamp-hand-r"] ?? root).add(node_mallet_shaft_r_15);
  nodes["mallet-shaft-r"] = node_mallet_shaft_r_15;
  const mesh_mallet_shaft_r_15Geometry = endpoint_mallet_shaft_r_15
    ? new THREE.CylinderGeometry(endpoint_mallet_shaft_r_15.endRadius, endpoint_mallet_shaft_r_15.baseRadius, endpoint_mallet_shaft_r_15.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_mallet_shaft_r_15) {
    mesh_mallet_shaft_r_15Geometry.scale(0.016, 0.23, 0.016);
  }
  const mesh_mallet_shaft_r_15 = new THREE.Mesh(
    mesh_mallet_shaft_r_15Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mallet_shaft_r_15.name = "Wooden mallet shaft (right)";
  if (endpoint_mallet_shaft_r_15) {
    mesh_mallet_shaft_r_15.position.copy(endpoint_mallet_shaft_r_15.midpoint);
    mesh_mallet_shaft_r_15.quaternion.copy(endpoint_mallet_shaft_r_15.quaternion);
  }
  mesh_mallet_shaft_r_15.castShadow = options.castShadow ?? true;
  mesh_mallet_shaft_r_15.receiveShadow = options.receiveShadow ?? true;
  mesh_mallet_shaft_r_15.userData.sculptComponent = {"id": "mallet-shaft-r", "name": "Wooden mallet shaft (right)", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Turned hardwood drumstick shaft held upright by character-right clamp hand.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for mallet-shaft-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "clamp-hand-r", "attachment": {"parentId": "clamp-hand-r", "parentSocket": "grip-r", "contactType": "embed", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.012, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.006, 0.0, 0.01], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "clamp-hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.016, "height": 0.23, "depth": 0.016, "units": "relative", "confidence": 0.85}};
  node_mallet_shaft_r_15.add(mesh_mallet_shaft_r_15);
  meshes["mallet-shaft-r"] = mesh_mallet_shaft_r_15;
  colliders["mallet-shaft-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["clamp-hand-r"] ??= [];
  destructionGroups["clamp-hand-r"].push(node_mallet_shaft_r_15);

  const endpoint_mallet_head_l_16 = makeAttachmentEndpoint(null);
  const node_mallet_head_l_16 = new THREE.Group();
  node_mallet_head_l_16.name = "Bulbous wooden mallet tip (left)__pivot";
  node_mallet_head_l_16.scale.set(1, 1, 1);
  if (endpoint_mallet_head_l_16) {
    node_mallet_head_l_16.position.copy(endpoint_mallet_head_l_16.start);
    node_mallet_head_l_16.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_mallet_head_l_16.position.set(0.0, 0.12, 0.0);
    node_mallet_head_l_16.rotation.set(0.0, 0.0, 0.0);
  }
  node_mallet_head_l_16.userData.sculptComponent = {"id": "mallet-head-l", "name": "Bulbous wooden mallet tip (left)", "level": "meso", "role": "head", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded drum mallet beater tip mounted on top of character-left shaft.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for mallet-head-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "mallet-shaft-l", "attachment": null, "transform": {"position": [0.0, 0.12, 0.0], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.044, "height": 0.048, "depth": 0.044, "units": "relative", "confidence": 0.85}};
  node_mallet_head_l_16.userData.actionProfile = {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["mallet-shaft-l"] ?? root).add(node_mallet_head_l_16);
  nodes["mallet-head-l"] = node_mallet_head_l_16;
  const mesh_mallet_head_l_16Geometry = endpoint_mallet_head_l_16
    ? new THREE.CylinderGeometry(endpoint_mallet_head_l_16.endRadius, endpoint_mallet_head_l_16.baseRadius, endpoint_mallet_head_l_16.length, 32, 12)
    : new THREE.SphereGeometry(0.5, 64, 40);
  if (!endpoint_mallet_head_l_16) {
    mesh_mallet_head_l_16Geometry.scale(0.044, 0.048, 0.044);
  }
  const mesh_mallet_head_l_16 = new THREE.Mesh(
    mesh_mallet_head_l_16Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mallet_head_l_16.name = "Bulbous wooden mallet tip (left)";
  if (endpoint_mallet_head_l_16) {
    mesh_mallet_head_l_16.position.copy(endpoint_mallet_head_l_16.midpoint);
    mesh_mallet_head_l_16.quaternion.copy(endpoint_mallet_head_l_16.quaternion);
  }
  mesh_mallet_head_l_16.castShadow = options.castShadow ?? true;
  mesh_mallet_head_l_16.receiveShadow = options.receiveShadow ?? true;
  mesh_mallet_head_l_16.userData.sculptComponent = {"id": "mallet-head-l", "name": "Bulbous wooden mallet tip (left)", "level": "meso", "role": "head", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded drum mallet beater tip mounted on top of character-left shaft.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for mallet-head-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "mallet-shaft-l", "attachment": null, "transform": {"position": [0.0, 0.12, 0.0], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.044, "height": 0.048, "depth": 0.044, "units": "relative", "confidence": 0.85}};
  node_mallet_head_l_16.add(mesh_mallet_head_l_16);
  meshes["mallet-head-l"] = mesh_mallet_head_l_16;
  colliders["mallet-head-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["mallet-shaft-l"] ??= [];
  destructionGroups["mallet-shaft-l"].push(node_mallet_head_l_16);

  const endpoint_mallet_head_r_17 = makeAttachmentEndpoint(null);
  const node_mallet_head_r_17 = new THREE.Group();
  node_mallet_head_r_17.name = "Bulbous wooden mallet tip (right)__pivot";
  node_mallet_head_r_17.scale.set(1, 1, 1);
  if (endpoint_mallet_head_r_17) {
    node_mallet_head_r_17.position.copy(endpoint_mallet_head_r_17.start);
    node_mallet_head_r_17.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_mallet_head_r_17.position.set(0.0, 0.12, 0.0);
    node_mallet_head_r_17.rotation.set(0.0, 0.0, 0.0);
  }
  node_mallet_head_r_17.userData.sculptComponent = {"id": "mallet-head-r", "name": "Bulbous wooden mallet tip (right)", "level": "meso", "role": "head", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded drum mallet beater tip mounted on top of character-right shaft.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for mallet-head-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "mallet-shaft-r", "attachment": null, "transform": {"position": [0.0, 0.12, 0.0], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.044, "height": 0.048, "depth": 0.044, "units": "relative", "confidence": 0.85}};
  node_mallet_head_r_17.userData.actionProfile = {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}};
  (nodes["mallet-shaft-r"] ?? root).add(node_mallet_head_r_17);
  nodes["mallet-head-r"] = node_mallet_head_r_17;
  const mesh_mallet_head_r_17Geometry = endpoint_mallet_head_r_17
    ? new THREE.CylinderGeometry(endpoint_mallet_head_r_17.endRadius, endpoint_mallet_head_r_17.baseRadius, endpoint_mallet_head_r_17.length, 32, 12)
    : new THREE.SphereGeometry(0.5, 64, 40);
  if (!endpoint_mallet_head_r_17) {
    mesh_mallet_head_r_17Geometry.scale(0.044, 0.048, 0.044);
  }
  const mesh_mallet_head_r_17 = new THREE.Mesh(
    mesh_mallet_head_r_17Geometry,
    materialMap["wood"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_mallet_head_r_17.name = "Bulbous wooden mallet tip (right)";
  if (endpoint_mallet_head_r_17) {
    mesh_mallet_head_r_17.position.copy(endpoint_mallet_head_r_17.midpoint);
    mesh_mallet_head_r_17.quaternion.copy(endpoint_mallet_head_r_17.quaternion);
  }
  mesh_mallet_head_r_17.castShadow = options.castShadow ?? true;
  mesh_mallet_head_r_17.receiveShadow = options.receiveShadow ?? true;
  mesh_mallet_head_r_17.userData.sculptComponent = {"id": "mallet-head-r", "name": "Bulbous wooden mallet tip (right)", "level": "meso", "role": "head", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded drum mallet beater tip mounted on top of character-right shaft.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for mallet-head-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "mallet-shaft-r", "attachment": null, "transform": {"position": [0.0, 0.12, 0.0], "rotation": [0, 0, 0]}, "material": "wood", "materialLayers": ["wood"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(148, 114, 86, 1.0)", "secondaryAlbedo": "rgba(122, 92, 68, 1.0)", "materialClass": "wood", "materialClassConfidence": 0.84, "roughnessEstimate": 0.62, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(148, 114, 86, 1.0)"}, {"offset": 1.0, "color": "rgba(122, 92, 68, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/wood.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "mallet-shaft-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "wood"}}, "dimensions": {"width": 0.044, "height": 0.048, "depth": 0.044, "units": "relative", "confidence": 0.85}};
  node_mallet_head_r_17.add(mesh_mallet_head_r_17);
  meshes["mallet-head-r"] = mesh_mallet_head_r_17;
  colliders["mallet-head-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["mallet-shaft-r"] ??= [];
  destructionGroups["mallet-shaft-r"].push(node_mallet_head_r_17);

  const endpoint_apron_panel_18 = makeAttachmentEndpoint(null);
  const node_apron_panel_18 = new THREE.Group();
  node_apron_panel_18.name = "Maroon utility apron skirt__pivot";
  node_apron_panel_18.scale.set(1, 1, 1);
  if (endpoint_apron_panel_18) {
    node_apron_panel_18.position.copy(endpoint_apron_panel_18.start);
    node_apron_panel_18.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_apron_panel_18.position.set(0.0, 0.3, -0.09);
    node_apron_panel_18.rotation.set(0.0, 0.0, 0.0);
  }
  node_apron_panel_18.userData.sculptComponent = {"id": "apron-panel", "name": "Maroon utility apron skirt", "level": "macro", "role": "garment", "importance": 0.9, "confidence": 0.85, "primitive": "extrude", "topologyClass": "conforming-shell", "topologyRationale": "Rigid, slightly flared maroon felt utility apron wrapped around lower cabinet rim.", "geometryDescriptor": {"topologyIntent": "Rigid flared trapezoidal apron body overlapping cabinet bottom", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.008, "segments": 2}, "profile2D": {"points": [[-0.152, -0.087], [0.152, -0.087], [0.135, 0.087], [-0.135, 0.087]], "depth": 0.18}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "smooth normals"}, "parent": null, "attachment": null, "transform": {"position": [0.0, 0.3, -0.09], "rotation": [0, 0, 0]}, "material": "maroon_felt", "materialLayers": ["maroon_felt"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(94, 34, 43, 1.0)", "secondaryAlbedo": "rgba(77, 22, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.9, "roughnessEstimate": 0.88, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(94, 34, 43, 1.0)"}, {"offset": 1.0, "color": "rgba(77, 22, 30, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/maroon_felt.png"}, "localFeatures": [{"id": "apron-brass-corner-rivets", "kind": "fastener", "description": "Brass rivets securing upper apron corners"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "garment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "apron-panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "maroon_felt"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_apron_panel_18.userData.actionProfile = {"animationRole": "garment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "apron-panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "maroon_felt"}};
  (nodes["root"] ?? root).add(node_apron_panel_18);
  nodes["apron-panel"] = node_apron_panel_18;
  const mesh_apron_panel_18Geometry = endpoint_apron_panel_18
    ? new THREE.CylinderGeometry(endpoint_apron_panel_18.endRadius, endpoint_apron_panel_18.baseRadius, endpoint_apron_panel_18.length, 32, 12)
    : buildExtrudeGeometry({"points": [[-0.152, -0.087], [0.152, -0.087], [0.135, 0.087], [-0.135, 0.087]], "depth": 0.18});
  if (!endpoint_apron_panel_18) {
    mesh_apron_panel_18Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_apron_panel_18 = new THREE.Mesh(
    mesh_apron_panel_18Geometry,
    materialMap["maroon_felt"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_apron_panel_18.name = "Maroon utility apron skirt";
  if (endpoint_apron_panel_18) {
    mesh_apron_panel_18.position.copy(endpoint_apron_panel_18.midpoint);
    mesh_apron_panel_18.quaternion.copy(endpoint_apron_panel_18.quaternion);
  }
  mesh_apron_panel_18.castShadow = options.castShadow ?? true;
  mesh_apron_panel_18.receiveShadow = options.receiveShadow ?? true;
  mesh_apron_panel_18.userData.sculptComponent = {"id": "apron-panel", "name": "Maroon utility apron skirt", "level": "macro", "role": "garment", "importance": 0.9, "confidence": 0.85, "primitive": "extrude", "topologyClass": "conforming-shell", "topologyRationale": "Rigid, slightly flared maroon felt utility apron wrapped around lower cabinet rim.", "geometryDescriptor": {"topologyIntent": "Rigid flared trapezoidal apron body overlapping cabinet bottom", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.008, "segments": 2}, "profile2D": {"points": [[-0.152, -0.087], [0.152, -0.087], [0.135, 0.087], [-0.135, 0.087]], "depth": 0.18}, "deformationStack": [], "uvStrategy": "planar uv", "normalStrategy": "smooth normals"}, "parent": null, "attachment": null, "transform": {"position": [0.0, 0.3, -0.09], "rotation": [0, 0, 0]}, "material": "maroon_felt", "materialLayers": ["maroon_felt"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(94, 34, 43, 1.0)", "secondaryAlbedo": "rgba(77, 22, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.9, "roughnessEstimate": 0.88, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(94, 34, 43, 1.0)"}, {"offset": 1.0, "color": "rgba(77, 22, 30, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/maroon_felt.png"}, "localFeatures": [{"id": "apron-brass-corner-rivets", "kind": "fastener", "description": "Brass rivets securing upper apron corners"}], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "garment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "apron-panel", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "maroon_felt"}}, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.85}};
  node_apron_panel_18.add(mesh_apron_panel_18);
  meshes["apron-panel"] = mesh_apron_panel_18;
  colliders["apron-panel"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["apron-panel"] ??= [];
  destructionGroups["apron-panel"].push(node_apron_panel_18);

  const attachment_leg_l_19 = {"parentId": "apron-panel", "parentSocket": "leg-socket-l", "contactType": "socket", "localStart": [0.088, 0.24, 0.0], "localEnd": [0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019};
  const endpoint_leg_l_19 = makeAttachmentEndpoint(attachment_leg_l_19);
  const node_leg_l_19 = new THREE.Group();
  node_leg_l_19.name = "Tubular strut leg (left)__pivot";
  node_leg_l_19.scale.set(1, 1, 1);
  if (endpoint_leg_l_19) {
    node_leg_l_19.position.copy(endpoint_leg_l_19.start);
    node_leg_l_19.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_leg_l_19.position.set(0.0, 0.0, 0.0);
    node_leg_l_19.rotation.set(0.0, 0.0, 0.0);
  }
  node_leg_l_19.userData.sculptComponent = {"id": "leg-l", "name": "Tubular strut leg (left)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Dark tubular leg column connecting apron interior to character-left (+X) boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for leg-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": {"parentId": "apron-panel", "parentSocket": "leg-socket-l", "contactType": "socket", "localStart": [0.088, 0.24, 0.0], "localEnd": [0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_leg_l_19.userData.actionProfile = {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["root"] ?? root).add(node_leg_l_19);
  nodes["leg-l"] = node_leg_l_19;
  const mesh_leg_l_19Geometry = endpoint_leg_l_19
    ? new THREE.CylinderGeometry(endpoint_leg_l_19.endRadius, endpoint_leg_l_19.baseRadius, endpoint_leg_l_19.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_leg_l_19) {
    mesh_leg_l_19Geometry.scale(1, 1, 1);
  }
  const mesh_leg_l_19 = new THREE.Mesh(
    mesh_leg_l_19Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leg_l_19.name = "Tubular strut leg (left)";
  if (endpoint_leg_l_19) {
    mesh_leg_l_19.position.copy(endpoint_leg_l_19.midpoint);
    mesh_leg_l_19.quaternion.copy(endpoint_leg_l_19.quaternion);
  }
  mesh_leg_l_19.castShadow = options.castShadow ?? true;
  mesh_leg_l_19.receiveShadow = options.receiveShadow ?? true;
  mesh_leg_l_19.userData.sculptComponent = {"id": "leg-l", "name": "Tubular strut leg (left)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Dark tubular leg column connecting apron interior to character-left (+X) boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for leg-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": {"parentId": "apron-panel", "parentSocket": "leg-socket-l", "contactType": "socket", "localStart": [0.088, 0.24, 0.0], "localEnd": [0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_leg_l_19.add(mesh_leg_l_19);
  meshes["leg-l"] = mesh_leg_l_19;
  colliders["leg-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["leg-l"] ??= [];
  destructionGroups["leg-l"].push(node_leg_l_19);

  const attachment_leg_r_20 = {"parentId": "apron-panel", "parentSocket": "leg-socket-r", "contactType": "socket", "localStart": [-0.088, 0.24, 0.0], "localEnd": [-0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019};
  const endpoint_leg_r_20 = makeAttachmentEndpoint(attachment_leg_r_20);
  const node_leg_r_20 = new THREE.Group();
  node_leg_r_20.name = "Tubular strut leg (right)__pivot";
  node_leg_r_20.scale.set(1, 1, 1);
  if (endpoint_leg_r_20) {
    node_leg_r_20.position.copy(endpoint_leg_r_20.start);
    node_leg_r_20.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_leg_r_20.position.set(0.0, 0.0, 0.0);
    node_leg_r_20.rotation.set(0.0, 0.0, 0.0);
  }
  node_leg_r_20.userData.sculptComponent = {"id": "leg-r", "name": "Tubular strut leg (right)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Dark tubular leg column connecting apron interior to character-right (-X) boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for leg-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": {"parentId": "apron-panel", "parentSocket": "leg-socket-r", "contactType": "socket", "localStart": [-0.088, 0.24, 0.0], "localEnd": [-0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_leg_r_20.userData.actionProfile = {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["root"] ?? root).add(node_leg_r_20);
  nodes["leg-r"] = node_leg_r_20;
  const mesh_leg_r_20Geometry = endpoint_leg_r_20
    ? new THREE.CylinderGeometry(endpoint_leg_r_20.endRadius, endpoint_leg_r_20.baseRadius, endpoint_leg_r_20.length, 32, 12)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 48, 16);
  if (!endpoint_leg_r_20) {
    mesh_leg_r_20Geometry.scale(1, 1, 1);
  }
  const mesh_leg_r_20 = new THREE.Mesh(
    mesh_leg_r_20Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leg_r_20.name = "Tubular strut leg (right)";
  if (endpoint_leg_r_20) {
    mesh_leg_r_20.position.copy(endpoint_leg_r_20.midpoint);
    mesh_leg_r_20.quaternion.copy(endpoint_leg_r_20.quaternion);
  }
  mesh_leg_r_20.castShadow = options.castShadow ?? true;
  mesh_leg_r_20.receiveShadow = options.receiveShadow ?? true;
  mesh_leg_r_20.userData.sculptComponent = {"id": "leg-r", "name": "Tubular strut leg (right)", "level": "macro", "role": "limb", "importance": 0.9, "confidence": 0.85, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Dark tubular leg column connecting apron interior to character-right (-X) boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid cylinder for leg-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": {"parentId": "apron-panel", "parentSocket": "leg-socket-r", "contactType": "socket", "localStart": [-0.088, 0.24, 0.0], "localEnd": [-0.092, 0.078, 0.0], "embedDepth": 0.02, "gapTolerance": 0.005, "evidenceRefs": ["full-object"], "baseRadius": 0.02, "endRadius": 0.019}, "transform": {"position": [0.0, 0.0, 0.0], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "limb", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_leg_r_20.add(mesh_leg_r_20);
  meshes["leg-r"] = mesh_leg_r_20;
  colliders["leg-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["leg-r"] ??= [];
  destructionGroups["leg-r"].push(node_leg_r_20);

  const endpoint_boot_l_21 = makeAttachmentEndpoint(null);
  const node_boot_l_21 = new THREE.Group();
  node_boot_l_21.name = "Laced leather work boot (left)__pivot";
  node_boot_l_21.scale.set(1, 1, 1);
  if (endpoint_boot_l_21) {
    node_boot_l_21.position.copy(endpoint_boot_l_21.start);
    node_boot_l_21.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_l_21.position.set(0.092, 0.072, 0.0);
    node_boot_l_21.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_l_21.userData.sculptComponent = {"id": "boot-l", "name": "Laced leather work boot (left)", "level": "macro", "role": "foot", "importance": 0.9, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Blocky ankle work boot shaft without pinch subdivision, character-left (+X).", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [0.092, 0.072, 0.0], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.096, "height": 0.106, "depth": 0.118, "units": "relative", "confidence": 0.85}};
  node_boot_l_21.userData.actionProfile = {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}};
  (nodes["root"] ?? root).add(node_boot_l_21);
  nodes["boot-l"] = node_boot_l_21;
  const mesh_boot_l_21Geometry = endpoint_boot_l_21
    ? new THREE.CylinderGeometry(endpoint_boot_l_21.endRadius, endpoint_boot_l_21.baseRadius, endpoint_boot_l_21.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_boot_l_21) {
    mesh_boot_l_21Geometry.scale(0.096, 0.106, 0.118);
  }
  const mesh_boot_l_21 = new THREE.Mesh(
    mesh_boot_l_21Geometry,
    materialMap["boot_leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_l_21.name = "Laced leather work boot (left)";
  if (endpoint_boot_l_21) {
    mesh_boot_l_21.position.copy(endpoint_boot_l_21.midpoint);
    mesh_boot_l_21.quaternion.copy(endpoint_boot_l_21.quaternion);
  }
  mesh_boot_l_21.castShadow = options.castShadow ?? true;
  mesh_boot_l_21.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_l_21.userData.sculptComponent = {"id": "boot-l", "name": "Laced leather work boot (left)", "level": "macro", "role": "foot", "importance": 0.9, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Blocky ankle work boot shaft without pinch subdivision, character-left (+X).", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [0.092, 0.072, 0.0], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.096, "height": 0.106, "depth": 0.118, "units": "relative", "confidence": 0.85}};
  node_boot_l_21.add(mesh_boot_l_21);
  meshes["boot-l"] = mesh_boot_l_21;
  colliders["boot-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-l"] ??= [];
  destructionGroups["boot-l"].push(node_boot_l_21);

  const endpoint_boot_r_22 = makeAttachmentEndpoint(null);
  const node_boot_r_22 = new THREE.Group();
  node_boot_r_22.name = "Laced leather work boot (right)__pivot";
  node_boot_r_22.scale.set(1, 1, 1);
  if (endpoint_boot_r_22) {
    node_boot_r_22.position.copy(endpoint_boot_r_22.start);
    node_boot_r_22.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_r_22.position.set(-0.092, 0.072, 0.0);
    node_boot_r_22.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_r_22.userData.sculptComponent = {"id": "boot-r", "name": "Laced leather work boot (right)", "level": "macro", "role": "foot", "importance": 0.9, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Blocky ankle work boot shaft without pinch subdivision, character-right (-X).", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [-0.092, 0.072, 0.0], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.096, "height": 0.106, "depth": 0.118, "units": "relative", "confidence": 0.85}};
  node_boot_r_22.userData.actionProfile = {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}};
  (nodes["root"] ?? root).add(node_boot_r_22);
  nodes["boot-r"] = node_boot_r_22;
  const mesh_boot_r_22Geometry = endpoint_boot_r_22
    ? new THREE.CylinderGeometry(endpoint_boot_r_22.endRadius, endpoint_boot_r_22.baseRadius, endpoint_boot_r_22.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_boot_r_22) {
    mesh_boot_r_22Geometry.scale(0.096, 0.106, 0.118);
  }
  const mesh_boot_r_22 = new THREE.Mesh(
    mesh_boot_r_22Geometry,
    materialMap["boot_leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_r_22.name = "Laced leather work boot (right)";
  if (endpoint_boot_r_22) {
    mesh_boot_r_22.position.copy(endpoint_boot_r_22.midpoint);
    mesh_boot_r_22.quaternion.copy(endpoint_boot_r_22.quaternion);
  }
  mesh_boot_r_22.castShadow = options.castShadow ?? true;
  mesh_boot_r_22.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_r_22.userData.sculptComponent = {"id": "boot-r", "name": "Laced leather work boot (right)", "level": "macro", "role": "foot", "importance": 0.9, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Blocky ankle work boot shaft without pinch subdivision, character-right (-X).", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [-0.092, 0.072, 0.0], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.096, "height": 0.106, "depth": 0.118, "units": "relative", "confidence": 0.85}};
  node_boot_r_22.add(mesh_boot_r_22);
  meshes["boot-r"] = mesh_boot_r_22;
  colliders["boot-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-r"] ??= [];
  destructionGroups["boot-r"].push(node_boot_r_22);

  const endpoint_boot_toe_l_23 = makeAttachmentEndpoint(null);
  const node_boot_toe_l_23 = new THREE.Group();
  node_boot_toe_l_23.name = "Rounded leather boot toe cap (left)__pivot";
  node_boot_toe_l_23.scale.set(1, 1, 1);
  if (endpoint_boot_toe_l_23) {
    node_boot_toe_l_23.position.copy(endpoint_boot_toe_l_23.start);
    node_boot_toe_l_23.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_toe_l_23.position.set(0.0, -0.022, 0.05);
    node_boot_toe_l_23.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_toe_l_23.userData.sculptComponent = {"id": "boot-toe-l", "name": "Rounded leather boot toe cap (left)", "level": "meso", "role": "foot", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded protruding leather toe box on character-left (+X) boot.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for boot-toe-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "boot-l", "attachment": null, "transform": {"position": [0.0, -0.022, 0.05], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.102, "height": 0.064, "depth": 0.092, "units": "relative", "confidence": 0.85}};
  node_boot_toe_l_23.userData.actionProfile = {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}};
  (nodes["boot-l"] ?? root).add(node_boot_toe_l_23);
  nodes["boot-toe-l"] = node_boot_toe_l_23;
  const mesh_boot_toe_l_23Geometry = endpoint_boot_toe_l_23
    ? new THREE.CylinderGeometry(endpoint_boot_toe_l_23.endRadius, endpoint_boot_toe_l_23.baseRadius, endpoint_boot_toe_l_23.length, 32, 12)
    : new THREE.SphereGeometry(0.5, 64, 40);
  if (!endpoint_boot_toe_l_23) {
    mesh_boot_toe_l_23Geometry.scale(0.102, 0.064, 0.092);
  }
  const mesh_boot_toe_l_23 = new THREE.Mesh(
    mesh_boot_toe_l_23Geometry,
    materialMap["boot_leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_toe_l_23.name = "Rounded leather boot toe cap (left)";
  if (endpoint_boot_toe_l_23) {
    mesh_boot_toe_l_23.position.copy(endpoint_boot_toe_l_23.midpoint);
    mesh_boot_toe_l_23.quaternion.copy(endpoint_boot_toe_l_23.quaternion);
  }
  mesh_boot_toe_l_23.castShadow = options.castShadow ?? true;
  mesh_boot_toe_l_23.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_toe_l_23.userData.sculptComponent = {"id": "boot-toe-l", "name": "Rounded leather boot toe cap (left)", "level": "meso", "role": "foot", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded protruding leather toe box on character-left (+X) boot.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for boot-toe-l", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "boot-l", "attachment": null, "transform": {"position": [0.0, -0.022, 0.05], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.102, "height": 0.064, "depth": 0.092, "units": "relative", "confidence": 0.85}};
  node_boot_toe_l_23.add(mesh_boot_toe_l_23);
  meshes["boot-toe-l"] = mesh_boot_toe_l_23;
  colliders["boot-toe-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-l"] ??= [];
  destructionGroups["boot-l"].push(node_boot_toe_l_23);

  const endpoint_boot_toe_r_24 = makeAttachmentEndpoint(null);
  const node_boot_toe_r_24 = new THREE.Group();
  node_boot_toe_r_24.name = "Rounded leather boot toe cap (right)__pivot";
  node_boot_toe_r_24.scale.set(1, 1, 1);
  if (endpoint_boot_toe_r_24) {
    node_boot_toe_r_24.position.copy(endpoint_boot_toe_r_24.start);
    node_boot_toe_r_24.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_toe_r_24.position.set(0.0, -0.022, 0.05);
    node_boot_toe_r_24.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_toe_r_24.userData.sculptComponent = {"id": "boot-toe-r", "name": "Rounded leather boot toe cap (right)", "level": "meso", "role": "foot", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded protruding leather toe box on character-right (-X) boot.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for boot-toe-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "boot-r", "attachment": null, "transform": {"position": [0.0, -0.022, 0.05], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.102, "height": 0.064, "depth": 0.092, "units": "relative", "confidence": 0.85}};
  node_boot_toe_r_24.userData.actionProfile = {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}};
  (nodes["boot-r"] ?? root).add(node_boot_toe_r_24);
  nodes["boot-toe-r"] = node_boot_toe_r_24;
  const mesh_boot_toe_r_24Geometry = endpoint_boot_toe_r_24
    ? new THREE.CylinderGeometry(endpoint_boot_toe_r_24.endRadius, endpoint_boot_toe_r_24.baseRadius, endpoint_boot_toe_r_24.length, 32, 12)
    : new THREE.SphereGeometry(0.5, 64, 40);
  if (!endpoint_boot_toe_r_24) {
    mesh_boot_toe_r_24Geometry.scale(0.102, 0.064, 0.092);
  }
  const mesh_boot_toe_r_24 = new THREE.Mesh(
    mesh_boot_toe_r_24Geometry,
    materialMap["boot_leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_toe_r_24.name = "Rounded leather boot toe cap (right)";
  if (endpoint_boot_toe_r_24) {
    mesh_boot_toe_r_24.position.copy(endpoint_boot_toe_r_24.midpoint);
    mesh_boot_toe_r_24.quaternion.copy(endpoint_boot_toe_r_24.quaternion);
  }
  mesh_boot_toe_r_24.castShadow = options.castShadow ?? true;
  mesh_boot_toe_r_24.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_toe_r_24.userData.sculptComponent = {"id": "boot-toe-r", "name": "Rounded leather boot toe cap (right)", "level": "meso", "role": "foot", "importance": 0.7, "confidence": 0.85, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "Rounded protruding leather toe box on character-right (-X) boot.", "geometryDescriptor": {"topologyIntent": "continuous-sculpt sphere for boot-toe-r", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": "boot-r", "attachment": null, "transform": {"position": [0.0, -0.022, 0.05], "rotation": [0, 0, 0]}, "material": "boot_leather", "materialLayers": ["boot_leather"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(63, 55, 48, 1.0)", "secondaryAlbedo": "rgba(45, 39, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.85, "roughnessEstimate": 0.72, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(63, 55, 48, 1.0)"}, {"offset": 1.0, "color": "rgba(45, 39, 32, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/boot_leather.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "foot", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "boot_leather"}}, "dimensions": {"width": 0.102, "height": 0.064, "depth": 0.092, "units": "relative", "confidence": 0.85}};
  node_boot_toe_r_24.add(mesh_boot_toe_r_24);
  meshes["boot-toe-r"] = mesh_boot_toe_r_24;
  colliders["boot-toe-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-r"] ??= [];
  destructionGroups["boot-r"].push(node_boot_toe_r_24);

  const endpoint_boot_sole_l_25 = makeAttachmentEndpoint(null);
  const node_boot_sole_l_25 = new THREE.Group();
  node_boot_sole_l_25.name = "Lugged boot sole (left)__pivot";
  node_boot_sole_l_25.scale.set(1, 1, 1);
  if (endpoint_boot_sole_l_25) {
    node_boot_sole_l_25.position.copy(endpoint_boot_sole_l_25.start);
    node_boot_sole_l_25.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_sole_l_25.position.set(0.092, 0.01, 0.015);
    node_boot_sole_l_25.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_sole_l_25.userData.sculptComponent = {"id": "boot-sole-l", "name": "Lugged boot sole (left)", "level": "meso", "role": "sole", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Heavy treaded rubber sole sitting flush at ground y=0 under character-left boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-sole-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [0.092, 0.01, 0.015], "rotation": [0, 0, 0]}, "material": "dark_bezel", "materialLayers": ["dark_bezel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(36, 32, 28, 1.0)", "secondaryAlbedo": "rgba(28, 24, 20, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.85, "roughnessEstimate": 0.65, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(36, 32, 28, 1.0)"}, {"offset": 1.0, "color": "rgba(28, 24, 20, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}}, "dimensions": {"width": 0.114, "height": 0.02, "depth": 0.172, "units": "relative", "confidence": 0.85}};
  node_boot_sole_l_25.userData.actionProfile = {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}};
  (nodes["root"] ?? root).add(node_boot_sole_l_25);
  nodes["boot-sole-l"] = node_boot_sole_l_25;
  const mesh_boot_sole_l_25Geometry = endpoint_boot_sole_l_25
    ? new THREE.CylinderGeometry(endpoint_boot_sole_l_25.endRadius, endpoint_boot_sole_l_25.baseRadius, endpoint_boot_sole_l_25.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_boot_sole_l_25) {
    mesh_boot_sole_l_25Geometry.scale(0.114, 0.02, 0.172);
  }
  const mesh_boot_sole_l_25 = new THREE.Mesh(
    mesh_boot_sole_l_25Geometry,
    materialMap["dark_bezel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_sole_l_25.name = "Lugged boot sole (left)";
  if (endpoint_boot_sole_l_25) {
    mesh_boot_sole_l_25.position.copy(endpoint_boot_sole_l_25.midpoint);
    mesh_boot_sole_l_25.quaternion.copy(endpoint_boot_sole_l_25.quaternion);
  }
  mesh_boot_sole_l_25.castShadow = options.castShadow ?? true;
  mesh_boot_sole_l_25.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_sole_l_25.userData.sculptComponent = {"id": "boot-sole-l", "name": "Lugged boot sole (left)", "level": "meso", "role": "sole", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Heavy treaded rubber sole sitting flush at ground y=0 under character-left boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-sole-l", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [0.092, 0.01, 0.015], "rotation": [0, 0, 0]}, "material": "dark_bezel", "materialLayers": ["dark_bezel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(36, 32, 28, 1.0)", "secondaryAlbedo": "rgba(28, 24, 20, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.85, "roughnessEstimate": 0.65, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(36, 32, 28, 1.0)"}, {"offset": 1.0, "color": "rgba(28, 24, 20, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}}, "dimensions": {"width": 0.114, "height": 0.02, "depth": 0.172, "units": "relative", "confidence": 0.85}};
  node_boot_sole_l_25.add(mesh_boot_sole_l_25);
  meshes["boot-sole-l"] = mesh_boot_sole_l_25;
  colliders["boot-sole-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-sole-l"] ??= [];
  destructionGroups["boot-sole-l"].push(node_boot_sole_l_25);

  const endpoint_boot_sole_r_26 = makeAttachmentEndpoint(null);
  const node_boot_sole_r_26 = new THREE.Group();
  node_boot_sole_r_26.name = "Lugged boot sole (right)__pivot";
  node_boot_sole_r_26.scale.set(1, 1, 1);
  if (endpoint_boot_sole_r_26) {
    node_boot_sole_r_26.position.copy(endpoint_boot_sole_r_26.start);
    node_boot_sole_r_26.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_sole_r_26.position.set(-0.092, 0.01, 0.015);
    node_boot_sole_r_26.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_sole_r_26.userData.sculptComponent = {"id": "boot-sole-r", "name": "Lugged boot sole (right)", "level": "meso", "role": "sole", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Heavy treaded rubber sole sitting flush at ground y=0 under character-right boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-sole-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [-0.092, 0.01, 0.015], "rotation": [0, 0, 0]}, "material": "dark_bezel", "materialLayers": ["dark_bezel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(36, 32, 28, 1.0)", "secondaryAlbedo": "rgba(28, 24, 20, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.85, "roughnessEstimate": 0.65, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(36, 32, 28, 1.0)"}, {"offset": 1.0, "color": "rgba(28, 24, 20, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}}, "dimensions": {"width": 0.114, "height": 0.02, "depth": 0.172, "units": "relative", "confidence": 0.85}};
  node_boot_sole_r_26.userData.actionProfile = {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}};
  (nodes["root"] ?? root).add(node_boot_sole_r_26);
  nodes["boot-sole-r"] = node_boot_sole_r_26;
  const mesh_boot_sole_r_26Geometry = endpoint_boot_sole_r_26
    ? new THREE.CylinderGeometry(endpoint_boot_sole_r_26.endRadius, endpoint_boot_sole_r_26.baseRadius, endpoint_boot_sole_r_26.length, 32, 12)
    : new THREE.BoxGeometry(1, 1, 1, 12, 12, 12);
  if (!endpoint_boot_sole_r_26) {
    mesh_boot_sole_r_26Geometry.scale(0.114, 0.02, 0.172);
  }
  const mesh_boot_sole_r_26 = new THREE.Mesh(
    mesh_boot_sole_r_26Geometry,
    materialMap["dark_bezel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_sole_r_26.name = "Lugged boot sole (right)";
  if (endpoint_boot_sole_r_26) {
    mesh_boot_sole_r_26.position.copy(endpoint_boot_sole_r_26.midpoint);
    mesh_boot_sole_r_26.quaternion.copy(endpoint_boot_sole_r_26.quaternion);
  }
  mesh_boot_sole_r_26.castShadow = options.castShadow ?? true;
  mesh_boot_sole_r_26.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_sole_r_26.userData.sculptComponent = {"id": "boot-sole-r", "name": "Lugged boot sole (right)", "level": "meso", "role": "sole", "importance": 0.7, "confidence": 0.85, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Heavy treaded rubber sole sitting flush at ground y=0 under character-right boot.", "geometryDescriptor": {"topologyIntent": "assembled-solid box for boot-sole-r", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.012, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural uv", "normalStrategy": "smooth weighted normals"}, "parent": null, "attachment": null, "transform": {"position": [-0.092, 0.01, 0.015], "rotation": [0, 0, 0]}, "material": "dark_bezel", "materialLayers": ["dark_bezel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(36, 32, 28, 1.0)", "secondaryAlbedo": "rgba(28, 24, 20, 1.0)", "materialClass": "plastic", "materialClassConfidence": 0.85, "roughnessEstimate": 0.65, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(36, 32, 28, 1.0)"}, {"offset": 1.0, "color": "rgba(28, 24, 20, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "sole", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-sole-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "dark_bezel"}}, "dimensions": {"width": 0.114, "height": 0.02, "depth": 0.172, "units": "relative", "confidence": 0.85}};
  node_boot_sole_r_26.add(mesh_boot_sole_r_26);
  meshes["boot-sole-r"] = mesh_boot_sole_r_26;
  colliders["boot-sole-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["boot-sole-r"] ??= [];
  destructionGroups["boot-sole-r"].push(node_boot_sole_r_26);

  const attachment_audio_cable_27 = {"parentId": "headphone-cup-r", "parentSocket": "cord-grommet", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]};
  const endpoint_audio_cable_27 = makeAttachmentEndpoint(attachment_audio_cable_27);
  const node_audio_cable_27 = new THREE.Group();
  node_audio_cable_27.name = "Helical coiled audio cord__pivot";
  node_audio_cable_27.scale.set(1, 1, 1);
  if (endpoint_audio_cable_27) {
    node_audio_cable_27.position.copy(endpoint_audio_cable_27.start);
    node_audio_cable_27.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_audio_cable_27.position.set(-0.18, 0.655, -0.005);
    node_audio_cable_27.rotation.set(0.0, 0.0, 0.0);
  }
  node_audio_cable_27.userData.sculptComponent = {"id": "audio-cable", "name": "Helical coiled audio cord", "level": "macro", "role": "cable", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Multi-coil black rubber instrument cable descending from character-right (-X) earcup.", "geometryDescriptor": {"topologyIntent": "Helical coiled audio cable sweep connected to right earcup", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[0.0, 0.0, 0.008], [-0.00313, -0.00548, 0.008], [-0.00626, -0.01096, 0.008], [-0.00939, -0.01645, 0.008], [-0.01251, -0.02193, 0.008], [-0.01562, -0.02741, 0.008], [-0.01872, -0.03289, 0.008], [-0.00427, -0.03837, 0.01762], [-0.03127, -0.04386, 0.02695], [-0.0477, -0.04934, 0.00502], [-0.03149, -0.05482, -0.01199], [-0.01437, -0.0603, 0.00396], [-0.02953, -0.06578, 0.02658], [-0.05688, -0.07127, 0.01855], [-0.05619, -0.07675, -0.00688], [-0.03341, -0.08223, -0.00777], [-0.03089, -0.08771, 0.01734], [-0.05749, -0.09319, 0.02705], [-0.074, -0.09867, 0.00534], [-0.05778, -0.10416, -0.01198], [-0.0401, -0.10964, 0.00365], [-0.05458, -0.11512, 0.02646], [-0.08171, -0.1206, 0.01882], [-0.08106, -0.12608, -0.00666], [-0.05792, -0.13157, -0.00796], [-0.0546, -0.13705, 0.01706], [-0.08063, -0.14253, 0.02714], [-0.09705, -0.14801, 0.00565], [-0.08066, -0.15349, -0.01197], [-0.06227, -0.15898, 0.00334], [-0.07589, -0.16446, 0.02633], [-0.10265, -0.16994, 0.01909], [-0.10189, -0.17542, -0.00644], [-0.07824, -0.1809, -0.00815], [-0.07398, -0.18639, 0.01677], [-0.09929, -0.19187, 0.02723], [-0.11547, -0.19735, 0.00597], [-0.09878, -0.20283, -0.01194], [-0.07955, -0.20831, 0.00303], [-0.09219, -0.2138, 0.0262], [-0.11843, -0.21928, 0.01935], [-0.11744, -0.22476, -0.00622], [-0.09318, -0.23024, -0.00834], [-0.08786, -0.23572, 0.01649], [-0.11233, -0.2412, 0.02732], [-0.12817, -0.24669, 0.00629], [-0.11107, -0.25217, -0.01192], [-0.09091, -0.25765, 0.00272], [-0.10248, -0.26313, 0.02607], [-0.12811, -0.26861, 0.01961], [-0.12681, -0.2741, -0.00599], [-0.10185, -0.27958, -0.00852], [-0.0954, -0.28506, 0.0162], [-0.11895, -0.29054, 0.0274], [-0.15343, -0.29602, 0.00661], [-0.13659, -0.30151, -0.01189], [-0.11617, -0.30699, 0.00242], [-0.12734, -0.31247, 0.02593], [-0.15306, -0.31795, 0.01987], [-0.15217, -0.32343, -0.00576], [-0.12727, -0.32892, -0.0087], [-0.12045, -0.3344, 0.01591], [-0.14386, -0.33988, 0.02747], [-0.15967, -0.34536, 0.00692], [-0.14248, -0.35084, -0.01185], [-0.12118, -0.35633, 0.00211], [-0.13133, -0.36181, 0.02578], [-0.15651, -0.36729, 0.02013], [-0.15538, -0.37277, -0.00553], [-0.12989, -0.37825, -0.00887], [-0.14054, -0.38373, 0.008], [-0.14039, -0.38922, 0.008], [-0.14017, -0.3947, 0.008], [-0.13988, -0.40018, 0.008], [-0.13953, -0.40566, 0.008], [-0.13911, -0.41114, 0.008], [-0.13863, -0.41663, 0.008], [-0.13809, -0.42211, 0.008], [-0.13749, -0.42759, 0.008], [-0.13683, -0.43307, 0.008], [-0.13611, -0.43855, 0.008], [-0.13533, -0.44404, 0.008], [-0.1345, -0.44952, 0.008], [-0.13361, -0.455, 0.008]], "crossSection": {"points": [[0.007, 0.0], [0.00436, 0.00547], [-0.00156, 0.00682], [-0.00631, 0.00304], [-0.00631, -0.00304], [-0.00156, -0.00682], [0.00436, -0.00547]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": null, "attachment": {"parentId": "headphone-cup-r", "parentSocket": "cord-grommet", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.18, 0.655, -0.005], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cable", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "audio-cable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_audio_cable_27.userData.actionProfile = {"animationRole": "cable", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "audio-cable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}};
  (nodes["root"] ?? root).add(node_audio_cable_27);
  nodes["audio-cable"] = node_audio_cable_27;
  const mesh_audio_cable_27Geometry = endpoint_audio_cable_27
    ? new THREE.CylinderGeometry(endpoint_audio_cable_27.endRadius, endpoint_audio_cable_27.baseRadius, endpoint_audio_cable_27.length, 32, 12)
    : buildCurveSweepGeometry({"spine": [[0.0, 0.0, 0.008], [-0.00313, -0.00548, 0.008], [-0.00626, -0.01096, 0.008], [-0.00939, -0.01645, 0.008], [-0.01251, -0.02193, 0.008], [-0.01562, -0.02741, 0.008], [-0.01872, -0.03289, 0.008], [-0.00427, -0.03837, 0.01762], [-0.03127, -0.04386, 0.02695], [-0.0477, -0.04934, 0.00502], [-0.03149, -0.05482, -0.01199], [-0.01437, -0.0603, 0.00396], [-0.02953, -0.06578, 0.02658], [-0.05688, -0.07127, 0.01855], [-0.05619, -0.07675, -0.00688], [-0.03341, -0.08223, -0.00777], [-0.03089, -0.08771, 0.01734], [-0.05749, -0.09319, 0.02705], [-0.074, -0.09867, 0.00534], [-0.05778, -0.10416, -0.01198], [-0.0401, -0.10964, 0.00365], [-0.05458, -0.11512, 0.02646], [-0.08171, -0.1206, 0.01882], [-0.08106, -0.12608, -0.00666], [-0.05792, -0.13157, -0.00796], [-0.0546, -0.13705, 0.01706], [-0.08063, -0.14253, 0.02714], [-0.09705, -0.14801, 0.00565], [-0.08066, -0.15349, -0.01197], [-0.06227, -0.15898, 0.00334], [-0.07589, -0.16446, 0.02633], [-0.10265, -0.16994, 0.01909], [-0.10189, -0.17542, -0.00644], [-0.07824, -0.1809, -0.00815], [-0.07398, -0.18639, 0.01677], [-0.09929, -0.19187, 0.02723], [-0.11547, -0.19735, 0.00597], [-0.09878, -0.20283, -0.01194], [-0.07955, -0.20831, 0.00303], [-0.09219, -0.2138, 0.0262], [-0.11843, -0.21928, 0.01935], [-0.11744, -0.22476, -0.00622], [-0.09318, -0.23024, -0.00834], [-0.08786, -0.23572, 0.01649], [-0.11233, -0.2412, 0.02732], [-0.12817, -0.24669, 0.00629], [-0.11107, -0.25217, -0.01192], [-0.09091, -0.25765, 0.00272], [-0.10248, -0.26313, 0.02607], [-0.12811, -0.26861, 0.01961], [-0.12681, -0.2741, -0.00599], [-0.10185, -0.27958, -0.00852], [-0.0954, -0.28506, 0.0162], [-0.11895, -0.29054, 0.0274], [-0.15343, -0.29602, 0.00661], [-0.13659, -0.30151, -0.01189], [-0.11617, -0.30699, 0.00242], [-0.12734, -0.31247, 0.02593], [-0.15306, -0.31795, 0.01987], [-0.15217, -0.32343, -0.00576], [-0.12727, -0.32892, -0.0087], [-0.12045, -0.3344, 0.01591], [-0.14386, -0.33988, 0.02747], [-0.15967, -0.34536, 0.00692], [-0.14248, -0.35084, -0.01185], [-0.12118, -0.35633, 0.00211], [-0.13133, -0.36181, 0.02578], [-0.15651, -0.36729, 0.02013], [-0.15538, -0.37277, -0.00553], [-0.12989, -0.37825, -0.00887], [-0.14054, -0.38373, 0.008], [-0.14039, -0.38922, 0.008], [-0.14017, -0.3947, 0.008], [-0.13988, -0.40018, 0.008], [-0.13953, -0.40566, 0.008], [-0.13911, -0.41114, 0.008], [-0.13863, -0.41663, 0.008], [-0.13809, -0.42211, 0.008], [-0.13749, -0.42759, 0.008], [-0.13683, -0.43307, 0.008], [-0.13611, -0.43855, 0.008], [-0.13533, -0.44404, 0.008], [-0.1345, -0.44952, 0.008], [-0.13361, -0.455, 0.008]], "crossSection": {"points": [[0.007, 0.0], [0.00436, 0.00547], [-0.00156, 0.00682], [-0.00631, 0.00304], [-0.00631, -0.00304], [-0.00156, -0.00682], [0.00436, -0.00547]]}});
  if (!endpoint_audio_cable_27) {
    mesh_audio_cable_27Geometry.scale(1, 1, 1);
  }
  const mesh_audio_cable_27 = new THREE.Mesh(
    mesh_audio_cable_27Geometry,
    materialMap["black_rubber"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_audio_cable_27.name = "Helical coiled audio cord";
  if (endpoint_audio_cable_27) {
    mesh_audio_cable_27.position.copy(endpoint_audio_cable_27.midpoint);
    mesh_audio_cable_27.quaternion.copy(endpoint_audio_cable_27.quaternion);
  }
  mesh_audio_cable_27.castShadow = options.castShadow ?? true;
  mesh_audio_cable_27.receiveShadow = options.receiveShadow ?? true;
  mesh_audio_cable_27.userData.sculptComponent = {"id": "audio-cable", "name": "Helical coiled audio cord", "level": "macro", "role": "cable", "importance": 0.9, "confidence": 0.85, "primitive": "curve-sweep", "topologyClass": "fiber-strand", "topologyRationale": "Multi-coil black rubber instrument cable descending from character-right (-X) earcup.", "geometryDescriptor": {"topologyIntent": "Helical coiled audio cable sweep connected to right earcup", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "curveSweep": {"spine": [[0.0, 0.0, 0.008], [-0.00313, -0.00548, 0.008], [-0.00626, -0.01096, 0.008], [-0.00939, -0.01645, 0.008], [-0.01251, -0.02193, 0.008], [-0.01562, -0.02741, 0.008], [-0.01872, -0.03289, 0.008], [-0.00427, -0.03837, 0.01762], [-0.03127, -0.04386, 0.02695], [-0.0477, -0.04934, 0.00502], [-0.03149, -0.05482, -0.01199], [-0.01437, -0.0603, 0.00396], [-0.02953, -0.06578, 0.02658], [-0.05688, -0.07127, 0.01855], [-0.05619, -0.07675, -0.00688], [-0.03341, -0.08223, -0.00777], [-0.03089, -0.08771, 0.01734], [-0.05749, -0.09319, 0.02705], [-0.074, -0.09867, 0.00534], [-0.05778, -0.10416, -0.01198], [-0.0401, -0.10964, 0.00365], [-0.05458, -0.11512, 0.02646], [-0.08171, -0.1206, 0.01882], [-0.08106, -0.12608, -0.00666], [-0.05792, -0.13157, -0.00796], [-0.0546, -0.13705, 0.01706], [-0.08063, -0.14253, 0.02714], [-0.09705, -0.14801, 0.00565], [-0.08066, -0.15349, -0.01197], [-0.06227, -0.15898, 0.00334], [-0.07589, -0.16446, 0.02633], [-0.10265, -0.16994, 0.01909], [-0.10189, -0.17542, -0.00644], [-0.07824, -0.1809, -0.00815], [-0.07398, -0.18639, 0.01677], [-0.09929, -0.19187, 0.02723], [-0.11547, -0.19735, 0.00597], [-0.09878, -0.20283, -0.01194], [-0.07955, -0.20831, 0.00303], [-0.09219, -0.2138, 0.0262], [-0.11843, -0.21928, 0.01935], [-0.11744, -0.22476, -0.00622], [-0.09318, -0.23024, -0.00834], [-0.08786, -0.23572, 0.01649], [-0.11233, -0.2412, 0.02732], [-0.12817, -0.24669, 0.00629], [-0.11107, -0.25217, -0.01192], [-0.09091, -0.25765, 0.00272], [-0.10248, -0.26313, 0.02607], [-0.12811, -0.26861, 0.01961], [-0.12681, -0.2741, -0.00599], [-0.10185, -0.27958, -0.00852], [-0.0954, -0.28506, 0.0162], [-0.11895, -0.29054, 0.0274], [-0.15343, -0.29602, 0.00661], [-0.13659, -0.30151, -0.01189], [-0.11617, -0.30699, 0.00242], [-0.12734, -0.31247, 0.02593], [-0.15306, -0.31795, 0.01987], [-0.15217, -0.32343, -0.00576], [-0.12727, -0.32892, -0.0087], [-0.12045, -0.3344, 0.01591], [-0.14386, -0.33988, 0.02747], [-0.15967, -0.34536, 0.00692], [-0.14248, -0.35084, -0.01185], [-0.12118, -0.35633, 0.00211], [-0.13133, -0.36181, 0.02578], [-0.15651, -0.36729, 0.02013], [-0.15538, -0.37277, -0.00553], [-0.12989, -0.37825, -0.00887], [-0.14054, -0.38373, 0.008], [-0.14039, -0.38922, 0.008], [-0.14017, -0.3947, 0.008], [-0.13988, -0.40018, 0.008], [-0.13953, -0.40566, 0.008], [-0.13911, -0.41114, 0.008], [-0.13863, -0.41663, 0.008], [-0.13809, -0.42211, 0.008], [-0.13749, -0.42759, 0.008], [-0.13683, -0.43307, 0.008], [-0.13611, -0.43855, 0.008], [-0.13533, -0.44404, 0.008], [-0.1345, -0.44952, 0.008], [-0.13361, -0.455, 0.008]], "crossSection": {"points": [[0.007, 0.0], [0.00436, 0.00547], [-0.00156, 0.00682], [-0.00631, 0.00304], [-0.00631, -0.00304], [-0.00156, -0.00682], [0.00436, -0.00547]]}}, "deformationStack": [], "uvStrategy": "sweep uv", "normalStrategy": "smooth"}, "parent": null, "attachment": {"parentId": "headphone-cup-r", "parentSocket": "cord-grommet", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.18, 0.655, -0.005], "rotation": [0, 0, 0]}, "material": "black_rubber", "materialLayers": ["black_rubber"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(24, 23, 20, 1.0)", "secondaryAlbedo": "rgba(38, 36, 33, 1.0)", "materialClass": "rubber", "materialClassConfidence": 0.86, "roughnessEstimate": 0.68, "metalnessEstimate": 0.0, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(24, 23, 20, 1.0)"}, {"offset": 1.0, "color": "rgba(38, 36, 33, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/black_rubber.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "cable", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "audio-cable", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "black_rubber"}}};
  node_audio_cable_27.add(mesh_audio_cable_27);
  meshes["audio-cable"] = mesh_audio_cable_27;
  colliders["audio-cable"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["audio-cable"] ??= [];
  destructionGroups["audio-cable"].push(node_audio_cable_27);

  const endpoint_cable_jack_28 = makeAttachmentEndpoint(null);
  const node_cable_jack_28 = new THREE.Group();
  node_cable_jack_28.name = "Turned 1/4-inch TRS chrome jack__pivot";
  node_cable_jack_28.scale.set(1, 1, 1);
  if (endpoint_cable_jack_28) {
    node_cable_jack_28.position.copy(endpoint_cable_jack_28.start);
    node_cable_jack_28.rotation.set(0.0, 0.0, 2.75);
  } else {
    node_cable_jack_28.position.set(-0.31361, 0.2, 0.003);
    node_cable_jack_28.rotation.set(0.0, 0.0, 2.75);
  }
  node_cable_jack_28.userData.sculptComponent = {"id": "cable-jack", "name": "Turned 1/4-inch TRS chrome jack", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "lathe", "topologyClass": "assembled-solid", "topologyRationale": "Revolved bright chrome-steel 1/4-inch TRS audio plug suspended at end of coiled cable.", "geometryDescriptor": {"topologyIntent": "Revolved stepped barrel + sleeve + TRS tip", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "latheProfile": {"points": [[0.001, 0.0], [0.013, 0.002], [0.013, 0.056], [0.007, 0.059], [0.007, 0.112], [0.005, 0.118], [0.008, 0.126], [0.001, 0.132]], "segments": 18}, "deformationStack": [], "uvStrategy": "cylindrical uv", "normalStrategy": "smooth"}, "parent": null, "attachment": {"parentId": "audio-cable", "parentSocket": "cable-tail", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.31361, 0.2, 0.003], "rotation": [0, 0, 2.75]}, "material": "chrome_steel", "materialLayers": ["chrome_steel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(162, 163, 158, 1.0)", "secondaryAlbedo": "rgba(128, 130, 126, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.2, "metalnessEstimate": 0.92, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(162, 163, 158, 1.0)"}, {"offset": 1.0, "color": "rgba(128, 130, 126, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cable-jack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}}};
  node_cable_jack_28.userData.actionProfile = {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cable-jack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}};
  (nodes["root"] ?? root).add(node_cable_jack_28);
  nodes["cable-jack"] = node_cable_jack_28;
  const mesh_cable_jack_28Geometry = endpoint_cable_jack_28
    ? new THREE.CylinderGeometry(endpoint_cable_jack_28.endRadius, endpoint_cable_jack_28.baseRadius, endpoint_cable_jack_28.length, 32, 12)
    : buildLatheGeometry({"points": [[0.001, 0.0], [0.013, 0.002], [0.013, 0.056], [0.007, 0.059], [0.007, 0.112], [0.005, 0.118], [0.008, 0.126], [0.001, 0.132]], "segments": 18});
  if (!endpoint_cable_jack_28) {
    mesh_cable_jack_28Geometry.scale(1, 1, 1);
  }
  const mesh_cable_jack_28 = new THREE.Mesh(
    mesh_cable_jack_28Geometry,
    materialMap["chrome_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cable_jack_28.name = "Turned 1/4-inch TRS chrome jack";
  if (endpoint_cable_jack_28) {
    mesh_cable_jack_28.position.copy(endpoint_cable_jack_28.midpoint);
    mesh_cable_jack_28.quaternion.copy(endpoint_cable_jack_28.quaternion);
  }
  mesh_cable_jack_28.castShadow = options.castShadow ?? true;
  mesh_cable_jack_28.receiveShadow = options.receiveShadow ?? true;
  mesh_cable_jack_28.userData.sculptComponent = {"id": "cable-jack", "name": "Turned 1/4-inch TRS chrome jack", "level": "meso", "role": "attachment", "importance": 0.7, "confidence": 0.85, "primitive": "lathe", "topologyClass": "assembled-solid", "topologyRationale": "Revolved bright chrome-steel 1/4-inch TRS audio plug suspended at end of coiled cable.", "geometryDescriptor": {"topologyIntent": "Revolved stepped barrel + sleeve + TRS tip", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "latheProfile": {"points": [[0.001, 0.0], [0.013, 0.002], [0.013, 0.056], [0.007, 0.059], [0.007, 0.112], [0.005, 0.118], [0.008, 0.126], [0.001, 0.132]], "segments": 18}, "deformationStack": [], "uvStrategy": "cylindrical uv", "normalStrategy": "smooth"}, "parent": null, "attachment": {"parentId": "audio-cable", "parentSocket": "cable-tail", "contactType": "socket", "localStart": [0, 0, 0], "localEnd": [0, 0, 0], "embedDepth": 0.01, "gapTolerance": 0.005, "evidenceRefs": ["full-object"]}, "transform": {"position": [-0.31361, 0.2, 0.003], "rotation": [0, 0, 2.75]}, "material": "chrome_steel", "materialLayers": ["chrome_steel"], "colorMaterialRecipe": {"dominantAlbedo": "rgba(162, 163, 158, 1.0)", "secondaryAlbedo": "rgba(128, 130, 126, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.88, "roughnessEstimate": 0.2, "metalnessEstimate": 0.92, "colorGradient": {"type": "linear", "stops": [{"offset": 0.0, "color": "rgba(162, 163, 158, 1.0)"}, {"offset": 1.0, "color": "rgba(128, 130, 126, 1.0)"}]}, "sourceCropPath": "/run/media/jesse/Speedy/Work/moppet-choir/scratch/img2threejs/click/pbr-crops/brass.png"}, "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.45, "microRoughness": 0.65, "bumpAmplitude": 0.02, "normalPattern": "subtle surface wear", "displacementPattern": "none", "occlusionPattern": "cavity darkening", "edgeWearPattern": "brass rim highlights", "notes": ""}, "evidenceRefs": ["full-object"], "actionProfile": {"animationRole": "attachment", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.85}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cable-jack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "chrome_steel"}}};
  node_cable_jack_28.add(mesh_cable_jack_28);
  meshes["cable-jack"] = mesh_cable_jack_28;
  colliders["cable-jack"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false};
  destructionGroups["cable-jack"] ??= [];
  destructionGroups["cable-jack"].push(node_cable_jack_28);

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createClickLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Click look-dev lights";
  const hemi = new THREE.HemisphereLight(
    mode === 'reference' ? 0xfff0d6 : 0xf2f4ff,
    0x363b42,
    mode === 'grazing' ? 0.28 : mode === 'reference' ? 0.72 : 0.85,
  );
  lights.add(hemi);
  const key = new THREE.DirectionalLight(
    mode === 'reference' ? 0xffcf8a : 0xfff4e8,
    mode === 'grazing' ? 4.2 : mode === 'reference' ? 2.6 : 2.15,
  );
  if (mode === 'grazing') key.position.set(7.5, 1.1, 4.0);
  else if (mode === 'reference') key.position.set(-4.5, 7.5, 5.0);
  else key.position.set(-4.0, 6.0, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 7;
  key.shadow.blurSamples = 24;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.updateProjectionMatrix();
  lights.add(key);
  const fill = new THREE.DirectionalLight(0xa8c4ff, mode === 'grazing' ? 0.12 : 0.42);
  fill.position.set(4.0, 3.0, 3.5);
  lights.add(fill);
  const rim = new THREE.DirectionalLight(0xfff1c4, mode === 'grazing' ? 0.28 : 0.85);
  rim.position.set(0.5, 4.5, -6.0);
  lights.add(rim);
  lights.userData.reviewMode = mode;
  lights.userData.lightingFromPhoto = ["Primary key light warm overhead-right directional lighting modeling upper cabinet bevels and brushed brass dial highlights", "Cool-neutral soft hemisphere fill light lifting shadow crevices under apron hem and behind headphone pads", "Subtle rear rim light separating headphone headband, pendulum wand, and silhouette against neutral grey background", "ACESFilmic tone mapping enabled with exposure ~1.05 and soft floor contact shadow directly beneath boots at y=0"];
  lights.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  return lights;
}

// PBR materials (clearcoat/iridescence/transmission/anisotropy) need an environment
// map to visually behave as intended — call this once per renderer and assign the
// result to scene.environment before rendering. No external HDR asset required.
export function createClickEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return texture;
}

// Plan 1.3 §3.2 — auto-framing by bounding box. The Divine Eye can only compare a
// render to the reference if the object is FRAMED consistently (an object framed
// differently scores as wrong even when its shape is right). This positions the camera
// deterministically from the object's bounding box so it fills the frame at a stable
// margin, and sets near/far to the object scale. Call after adding the model to the
// scene, and again on resize (after updating camera.aspect).
export function frameClickCamera(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  options: { margin?: number; azimuthDeg?: number; elevationDeg?: number } = {},
): void {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const margin = options.margin ?? 1.15;
  const maxDim = Math.max(size.x, size.y, size.z) * margin;
  const fov = (camera.fov * Math.PI) / 180;
  // distance so the largest object dimension fits vertically in the frame
  const distance = (maxDim / 2) / Math.tan(fov / 2);
  const az = ((options.azimuthDeg ?? 0) * Math.PI) / 180;
  const el = ((options.elevationDeg ?? 0) * Math.PI) / 180;
  const dir = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.01, distance - maxDim);
  camera.far = distance + maxDim * 2;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

// Plan 1.3 §3.2c — PRESENTATION composer (DOF + bloom). CRITICAL (R-POSTFX): this is
// for the showcase/hero render ONLY. The Divine Eye's EVALUATION render MUST use a
// plain renderer with NO composer — bloom blows highlights and DOF blurs edges, which
// would corrupt the deterministic IoU/DCD/edge/blowout signals. Enable dof/bloom ONLY
// when the reference photo actually exhibits them (detect_reference_effects.py authorizes).
export function createClickPresentationComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: { dof?: boolean; bloom?: boolean; bloomStrength?: number; dofFocus?: number; dofAperture?: number } = {},
): EffectComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (options.dof) {
    composer.addPass(new BokehPass(scene, camera, {
      focus: options.dofFocus ?? 10.0,
      aperture: options.dofAperture ?? 0.0002,
      maxblur: 0.01,
    }));
  }
  if (options.bloom) {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    composer.addPass(new UnrealBloomPass(size, options.bloomStrength ?? 0.4, 0.4, 0.85));
  }
  return composer;
}

export function configureClickRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createClickInspectControls(
  camera: THREE.Camera,
  domElement: HTMLElement,
): OrbitControls {
  // View-dependent finishes only read correctly once the user orbits — their color
  // comes from the environment reflection, not albedo, so free rotation matters here.
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.0;
  controls.maxDistance = 8.0;
  controls.autoRotate = false;
  return controls;
}
