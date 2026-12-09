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

function buildLatheGeometry(profile: { points: [number, number][]; segments?: number }): THREE.LatheGeometry {
  const points = profile.points.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y));
  return new THREE.LatheGeometry(points, profile.segments ?? 24);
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
  // Keep a real HTMLCanvasElement backing the CanvasTexture at all times so WebGPURenderer never sees null `texture.image`
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorSpace === THREE.SRGBColorSpace ? (spec.baseColor ?? '#808080') : '#8080ff';
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  new THREE.ImageLoader().load(url, (loadedImg) => {
    if (ctx) {
      ctx.drawImage(loadedImg, 0, 0, 256, 256);
      texture.needsUpdate = true;
    }
  });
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

// Generated from ObjectSculptSpec target: ClickSuitcaseDrumKit
// Sculpt build pass: blockout
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createClickSuitcaseDrumKitModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "ClickSuitcaseDrumKit";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": true, "fovDegrees": 28.0, "aspect": 0.84, "orientation": {"yaw": 0.0, "pitch": -3.0, "roll": 0.0}, "positionHint": [0.0, 0.44, 2.25], "note": "Orthographic-telephoto 3-view studio sheet (Front / Side / Back) on #808080 backdrop."}, "approximationNotes": []};
  root.userData.materialPipeline = {};
  root.userData.materialReferenceRegistry = null;

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["leather_suitcase"] = createSculptMaterial(
    "leather_suitcase",
    {"id": "leather_suitcase", "name": "Weathered Brown Suitcase Leather", "type": "standard", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#774832", "color": "#774832", "albedo": {"dominant": "#744730", "secondary": ["#5E3E2E", "#86543A", "#3E2A1F"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#744730", "#5E3E2E", "#86543A", "#3E2A1F", "#B67C57"], "pattern": "reference-derived pixel palette", "amplitude": 0.081, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.347, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.88, "variation": 0.129, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.42, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.08, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "front-left-gouge", "region": "front-left lower panel", "kind": "stain", "dirtAmount": 0.68, "cavityBias": 0.8, "color": "#261d18", "roughnessDelta": 0.14, "evidenceRef": "front-suitcase"}, {"id": "corner-burnish-scuffs", "region": "suitcase corners and strap edges", "kind": "scratch", "fadedMask": 0.35, "color": "#a6764c", "roughnessDelta": -0.12, "evidenceRef": "front-suitcase"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Weathered Brown Suitcase Leather.", "finishClass": "candy-coat", "texturePalette": ["#573B2D", "#79543E", "#7A4C33", "#7B4B33", "#5D4336"], "proceduralTexture": "gradient-smoke", "clearcoat": {"base": 0.0}, "clearcoatRoughness": {"base": 0.15, "variation": 0.0}, "transmission": {"base": 0.0, "variation": 0.0}, "ior": {"base": 1.5, "value": 1.5}, "envMapIntensity": 0.7, "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_leather.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.759, "estimatedFidelity": 0.759, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-suitcase_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 468, "sourceHeight": 368, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 468, "height": 368}, "mask": {"backgroundColor": "#574134", "backgroundNoise": 29.479, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9997}, "mapStats": {"valueRange": 0.1925, "heightP90Gradient": 0.22504, "roughnessBase": 0.88, "roughnessVariation": 0.129, "normalStrength": 0.42, "blurRadius": 5}, "palette": ["#744730", "#5E3E2E", "#86543A", "#3E2A1F", "#B67C57"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "low value range weakens height/roughness inference"]}, "materialEvidence": {"confidence": 0.759, "verdict": "pass", "palette": ["#72452F", "#835239", "#5C3E2F", "#412C21", "#B37A56"]}},
    options
  );
  materialMap["leather_strap"] = createSculptMaterial(
    "leather_strap",
    {"id": "leather_strap", "name": "Dark Buckled Strap Leather", "type": "standard", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#5e3e2c", "color": "#5e3e2c", "albedo": {"dominant": "#634535", "secondary": ["#52392B", "#7C553F", "#3E291E"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#634535", "#52392B", "#7C553F", "#3E291E", "#AF7853"], "pattern": "reference-derived pixel palette", "amplitude": 0.135, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.393, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.841, "variation": 0.153, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.365, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.08, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "strap-crease-wear", "region": "vertical strap bends", "kind": "scratch", "fadedMask": 0.25, "color": "#8e6244", "roughnessDelta": -0.08, "evidenceRef": "front-suitcase"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Dark Buckled Strap Leather.", "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_strap.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.79, "estimatedFidelity": 0.79, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/leather-strap_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/leather-strap_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 75, "sourceHeight": 369, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 75, "height": 369}, "mask": {"backgroundColor": "#664631", "backgroundNoise": 44.486, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.3223, "heightP90Gradient": 0.17827, "roughnessBase": 0.841, "roughnessVariation": 0.153, "normalStrength": 0.365, "blurRadius": 5}, "palette": ["#634535", "#52392B", "#7C553F", "#3E291E", "#AF7853"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak"]}},
    options
  );
  materialMap["aluminum_canister"] = createSculptMaterial(
    "aluminum_canister",
    {"id": "aluminum_canister", "name": "Ribbed 35mm Film Canister Aluminum", "type": "physical", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#a69b8e", "color": "#a69b8e", "albedo": {"dominant": "#675A4C", "secondary": ["#867665", "#4A4035", "#AF9E8C"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#675A4C", "#867665", "#4A4035", "#AF9E8C", "#1C160F"], "pattern": "reference-derived pixel palette", "amplitude": 0.225, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.467, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.824, "variation": 0.2, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.404, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.08, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "rib-valley-oxidation", "region": "circumferential canister grooves", "kind": "stain", "dirtAmount": 0.48, "cavityBias": 0.85, "patinaColor": "#4f4840", "evidenceRef": "front-snare-tom"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Ribbed 35mm Film Canister Aluminum.", "anisotropy": {"base": 0.45, "rotation": 0.0}, "finishClass": "gem-metal", "texturePalette": ["#7F7B75", "#887968", "#CAC2BA", "#6F6458", "#45413A"], "proceduralTexture": "gradient-smoke", "clearcoat": {"base": 0.0}, "clearcoatRoughness": {"base": 0.06, "variation": 0.0}, "transmission": {"base": 0.0, "variation": 0.0}, "ior": {"base": 1.5, "value": 1.5}, "envMapIntensity": 1.3, "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_aluminum.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.909, "estimatedFidelity": 0.909, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/aluminum-canister_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 248, "sourceHeight": 169, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 248, "height": 169}, "mask": {"backgroundColor": "#818280", "backgroundNoise": 110.431, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.603}, "mapStats": {"valueRange": 0.5349, "heightP90Gradient": 0.21126, "roughnessBase": 0.824, "roughnessVariation": 0.2, "normalStrength": 0.404, "blurRadius": 5}, "palette": ["#675A4C", "#867665", "#4A4035", "#AF9E8C", "#1C160F"]}, "warnings": []}, "materialEvidence": {"confidence": 0.86, "verdict": "pass", "palette": ["#64584A", "#837463", "#463D32", "#1C150E", "#AC9B89"]}},
    options
  );
  materialMap["celluloid_filmstrip"] = createSculptMaterial(
    "celluloid_filmstrip",
    {"id": "celluloid_filmstrip", "name": "Perforated Black 35mm Celluloid Filmstrip", "type": "standard", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#24211e", "color": "#24211e", "albedo": {"dominant": "#2B251E", "secondary": ["#0B0A06", "#807163", "#504439"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#2B251E", "#0B0A06", "#807163", "#504439", "#B6A596"], "pattern": "reference-derived pixel palette", "amplitude": 0.261, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.498, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.767, "variation": 0.189, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.301, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.055, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "sprocket-track-band", "region": "upper and lower filmstrip margins", "kind": "decal", "color": "#9b9286", "roughnessDelta": 0.15, "evidenceRef": "front-snare-tom"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Perforated Black 35mm Celluloid Filmstrip.", "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_filmstrip.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.829, "estimatedFidelity": 0.829, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/celluloid-filmstrip_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 221, "sourceHeight": 46, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 221, "height": 46}, "mask": {"backgroundColor": "#0D0F08", "backgroundNoise": 20.809, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9502}, "mapStats": {"valueRange": 0.622, "heightP90Gradient": 0.12327, "roughnessBase": 0.767, "roughnessVariation": 0.189, "normalStrength": 0.301, "blurRadius": 5}, "palette": ["#2B251E", "#0B0A06", "#807163", "#504439", "#B6A596"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak"]}},
    options
  );
  materialMap["tarnished_brass"] = createSculptMaterial(
    "tarnished_brass",
    {"id": "tarnished_brass", "name": "Spun Tarnished Brass Cymbal", "type": "physical", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#a68b5b", "color": "#a68b5b", "albedo": {"dominant": "#8D7A68", "secondary": ["#816A53", "#AC947A", "#5D4A36"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#8D7A68", "#816A53", "#AC947A", "#5D4A36", "#E6C59F"], "pattern": "reference-derived pixel palette", "amplitude": 0.119, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.379, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.75, "variation": 0.179, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.277, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.046, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "cymbal-patina-rings", "region": "concentric bow zones", "kind": "gloss", "roughness": 0.18, "patinaColor": "#6e5938", "evidenceRef": "front-cymbal"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Spun Tarnished Brass Cymbal.", "anisotropy": {"base": 0.65, "rotation": 0.0}, "finishClass": "painted-metal", "texturePalette": ["#888077", "#958575", "#AB8E6E", "#877664", "#7F766C"], "proceduralTexture": "flat-clearcoat", "clearcoat": {"base": 0.0}, "clearcoatRoughness": {"base": 0.05, "variation": 0.0}, "transmission": {"base": 0.0, "variation": 0.0}, "ior": {"base": 1.5, "value": 1.5}, "envMapIntensity": 1.0, "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_brass.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/tarnished-brass_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 303, "sourceHeight": 153, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 5, "width": 303, "height": 148}, "mask": {"backgroundColor": "#838381", "backgroundNoise": 2.0, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.7693}, "mapStats": {"valueRange": 0.2827, "heightP90Gradient": 0.10266, "roughnessBase": 0.75, "roughnessVariation": 0.179, "normalStrength": 0.277, "blurRadius": 5}, "palette": ["#8D7A68", "#816A53", "#AC947A", "#5D4A36", "#E6C59F"]}, "warnings": []}, "materialEvidence": {"confidence": 0.86, "verdict": "pass", "palette": ["#836D55", "#8E7F6F", "#AE8A62", "#C1A98E", "#634F39"]}},
    options
  );
  materialMap["galvanized_steel"] = createSculptMaterial(
    "galvanized_steel",
    {"id": "galvanized_steel", "name": "Galvanized Steel Stand & Brackets", "type": "standard", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#787570", "color": "#787570", "albedo": {"dominant": "#2E2116", "secondary": ["#1C150D", "#0E0A06", "#403429"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#2E2116", "#1C150D", "#0E0A06", "#403429", "#5F5043"], "pattern": "reference-derived pixel palette", "amplitude": 0.118, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.379, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.68, "variation": 0.195, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 1.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.297, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.054, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "clamp-grease-grime", "region": "collar joints and bolts", "kind": "stain", "dirtAmount": 0.4, "cavityBias": 0.8, "color": "#33302c", "evidenceRef": "back-mounts"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Galvanized Steel Stand & Brackets.", "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_steel.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.859, "estimatedFidelity": 0.859, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/galvanized-steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 83, "sourceHeight": 368, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 76, "height": 368}, "mask": {"backgroundColor": "#80807E", "backgroundNoise": 68.739, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.2748}, "mapStats": {"valueRange": 0.2815, "heightP90Gradient": 0.12014, "roughnessBase": 0.68, "roughnessVariation": 0.195, "normalStrength": 0.297, "blurRadius": 5}, "palette": ["#2E2116", "#1C150D", "#0E0A06", "#403429", "#5F5043"]}, "warnings": []}},
    options
  );
  materialMap["hickory_wood"] = createSculptMaterial(
    "hickory_wood",
    {"id": "hickory_wood", "name": "Turned Hickory Drumsticks", "type": "standard", "shaderModel": "MeshPhysicalMaterial PBR", "baseColor": "#c69868", "color": "#c69868", "albedo": {"dominant": "#D2A472", "secondary": ["#C19365", "#A57D57", "#DFB384"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#D2A472", "#C19365", "#A57D57", "#DFB384", "#7F6245"], "pattern": "reference-derived pixel palette", "amplitude": 0.154, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Object-scale texel density without stretching."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.409, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.35, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.14, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.786, "variation": 0.218, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.0}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.315, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.061, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.28, "scratches": ["handling scuffs along corners and drum strike zones"], "chips": []}, "dirt": {"amount": 0.22, "cavityBias": 0.65, "color": "#2b211a"}, "localOverrides": [{"id": "tip-strike-wear", "region": "acorn tips", "kind": "stain", "dirtAmount": 0.22, "cavityBias": 0.3, "color": "#9e7348", "evidenceRef": "front-cymbal"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Independent procedural albedo, roughness, height, normal, and AO maps at 1024px.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Reference-sampled PBR material for Turned Hickory Drumsticks.", "referencePbr": {"version": "1.0", "sourceImage": "/run/media/jesse/Speedy/Work/moppet-choir/.img2threejs/click-suitcase-drumkit/crop_stick.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.881, "estimatedFidelity": 0.881, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_albedo.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_roughness.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_normal.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "/run/media/jesse/Speedy/Work/moppet-choir/public/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_ao.png", "url": "/worlds/studio-404/props/click-drumkit-pbr/hickory-wood_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 468, "sourceHeight": 46, "mapSize": 256, "cropBBoxPixels": {"x": 0, "y": 0, "width": 468, "height": 46}, "mask": {"backgroundColor": "#786B6A", "backgroundNoise": 39.56, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.6988}, "mapStats": {"valueRange": 0.3676, "heightP90Gradient": 0.13536, "roughnessBase": 0.786, "roughnessVariation": 0.218, "normalStrength": 0.315, "blurRadius": 5}, "palette": ["#D2A472", "#C19365", "#A57D57", "#DFB384", "#7F6245"]}, "warnings": []}},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_suitcase_kick_0 = makeAttachmentEndpoint(null);
  const node_suitcase_kick_0 = new THREE.Group();
  node_suitcase_kick_0.name = "SuitcaseKickBody__pivot";
  node_suitcase_kick_0.scale.set(1, 1, 1);
  if (endpoint_suitcase_kick_0) {
    node_suitcase_kick_0.position.copy(endpoint_suitcase_kick_0.start);
    node_suitcase_kick_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_suitcase_kick_0.position.set(0.0, 0.198, 0.0);
    node_suitcase_kick_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_suitcase_kick_0.userData.sculptComponent = {"id": "suitcase-kick", "name": "SuitcaseKickBody", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Rigid cuboid leather suitcase body with chamfered edges forming the bass drum shell.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.02, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "subdivision": {"iterations": 1}}, "parent": null, "attachment": null, "dimensions": {"width": 0.56, "height": 0.396, "depth": 0.19, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.0, 0.198, 0.0], "rotation": [0, 0, 0], "scale": [0.56, 0.396, 0.19]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "top-handle-socket", "position": [0.0, 0.19, 0.0]}, {"id": "floortom-side-socket", "position": [-0.28, 0.12, 0.0]}, {"id": "rear-snare-socket", "position": [0.16, 0.08, -0.095]}, {"id": "rear-racktom-socket", "position": [0.06, 0.06, -0.095]}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "suitcase-kick", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_suitcase"}}, "material": "leather_suitcase", "materialLayers": ["leather_suitcase"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "corner-caps-chamfer", "kind": "bevel", "placement": "8 corners", "size": 0.04, "orientation": "corner-aligned", "materialEffect": "scuffed tan edge highlight", "geometryEffect": "subdivided chamfered box corners", "confidence": 0.95}], "surfaceDetail": {"macroRoughness": 0.72, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-suitcase", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(119, 72, 50, 1)", "secondaryAlbedo": "rgba(92, 53, 34, 1)", "materialClass": "fabric", "materialClassConfidence": 0.92}};
  node_suitcase_kick_0.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "top-handle-socket", "position": [0.0, 0.19, 0.0]}, {"id": "floortom-side-socket", "position": [-0.28, 0.12, 0.0]}, {"id": "rear-snare-socket", "position": [0.16, 0.08, -0.095]}, {"id": "rear-racktom-socket", "position": [0.06, 0.06, -0.095]}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "suitcase-kick", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_suitcase"}};
  (nodes["root"] ?? root).add(node_suitcase_kick_0);
  nodes["suitcase-kick"] = node_suitcase_kick_0;
  const mesh_suitcase_kick_0Geometry = endpoint_suitcase_kick_0
    ? new THREE.CylinderGeometry(endpoint_suitcase_kick_0.endRadius, endpoint_suitcase_kick_0.baseRadius, endpoint_suitcase_kick_0.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_suitcase_kick_0) {
    mesh_suitcase_kick_0Geometry.scale(0.56, 0.396, 0.19);
  }
  const mesh_suitcase_kick_0 = new THREE.Mesh(
    mesh_suitcase_kick_0Geometry,
    materialMap["leather_suitcase"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_suitcase_kick_0.name = "SuitcaseKickBody";
  if (endpoint_suitcase_kick_0) {
    mesh_suitcase_kick_0.position.copy(endpoint_suitcase_kick_0.midpoint);
    mesh_suitcase_kick_0.quaternion.copy(endpoint_suitcase_kick_0.quaternion);
  }
  mesh_suitcase_kick_0.castShadow = options.castShadow ?? true;
  mesh_suitcase_kick_0.receiveShadow = options.receiveShadow ?? true;
  mesh_suitcase_kick_0.userData.sculptComponent = {"id": "suitcase-kick", "name": "SuitcaseKickBody", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "Rigid cuboid leather suitcase body with chamfered edges forming the bass drum shell.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "chamfer", "bevelRadius": 0.02, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "subdivision": {"iterations": 1}}, "parent": null, "attachment": null, "dimensions": {"width": 0.56, "height": 0.396, "depth": 0.19, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.0, 0.198, 0.0], "rotation": [0, 0, 0], "scale": [0.56, 0.396, 0.19]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "top-handle-socket", "position": [0.0, 0.19, 0.0]}, {"id": "floortom-side-socket", "position": [-0.28, 0.12, 0.0]}, {"id": "rear-snare-socket", "position": [0.16, 0.08, -0.095]}, {"id": "rear-racktom-socket", "position": [0.06, 0.06, -0.095]}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "suitcase-kick", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_suitcase"}}, "material": "leather_suitcase", "materialLayers": ["leather_suitcase"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "corner-caps-chamfer", "kind": "bevel", "placement": "8 corners", "size": 0.04, "orientation": "corner-aligned", "materialEffect": "scuffed tan edge highlight", "geometryEffect": "subdivided chamfered box corners", "confidence": 0.95}], "surfaceDetail": {"macroRoughness": 0.72, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-suitcase", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(119, 72, 50, 1)", "secondaryAlbedo": "rgba(92, 53, 34, 1)", "materialClass": "fabric", "materialClassConfidence": 0.92}};
  node_suitcase_kick_0.add(mesh_suitcase_kick_0);
  meshes["suitcase-kick"] = mesh_suitcase_kick_0;
  colliders["suitcase-kick"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["suitcase-kick"] ??= [];
  destructionGroups["suitcase-kick"].push(node_suitcase_kick_0);
  const socket_suitcase_kick_top_handle_socket_0 = new THREE.Object3D();
  socket_suitcase_kick_top_handle_socket_0.name = "top-handle-socket";
  socket_suitcase_kick_top_handle_socket_0.position.set(0.0, 0.19, 0.0);
  socket_suitcase_kick_top_handle_socket_0.rotation.set(0, 0, 0);
  socket_suitcase_kick_top_handle_socket_0.userData.socket = {"id": "top-handle-socket", "position": [0.0, 0.19, 0.0]};
  node_suitcase_kick_0.add(socket_suitcase_kick_top_handle_socket_0);
  sockets["suitcase-kick:top-handle-socket"] = socket_suitcase_kick_top_handle_socket_0;
  const socket_suitcase_kick_floortom_side_socket_1 = new THREE.Object3D();
  socket_suitcase_kick_floortom_side_socket_1.name = "floortom-side-socket";
  socket_suitcase_kick_floortom_side_socket_1.position.set(-0.28, 0.12, 0.0);
  socket_suitcase_kick_floortom_side_socket_1.rotation.set(0, 0, 0);
  socket_suitcase_kick_floortom_side_socket_1.userData.socket = {"id": "floortom-side-socket", "position": [-0.28, 0.12, 0.0]};
  node_suitcase_kick_0.add(socket_suitcase_kick_floortom_side_socket_1);
  sockets["suitcase-kick:floortom-side-socket"] = socket_suitcase_kick_floortom_side_socket_1;
  const socket_suitcase_kick_rear_snare_socket_2 = new THREE.Object3D();
  socket_suitcase_kick_rear_snare_socket_2.name = "rear-snare-socket";
  socket_suitcase_kick_rear_snare_socket_2.position.set(0.16, 0.08, -0.095);
  socket_suitcase_kick_rear_snare_socket_2.rotation.set(0, 0, 0);
  socket_suitcase_kick_rear_snare_socket_2.userData.socket = {"id": "rear-snare-socket", "position": [0.16, 0.08, -0.095]};
  node_suitcase_kick_0.add(socket_suitcase_kick_rear_snare_socket_2);
  sockets["suitcase-kick:rear-snare-socket"] = socket_suitcase_kick_rear_snare_socket_2;
  const socket_suitcase_kick_rear_racktom_socket_3 = new THREE.Object3D();
  socket_suitcase_kick_rear_racktom_socket_3.name = "rear-racktom-socket";
  socket_suitcase_kick_rear_racktom_socket_3.position.set(0.06, 0.06, -0.095);
  socket_suitcase_kick_rear_racktom_socket_3.rotation.set(0, 0, 0);
  socket_suitcase_kick_rear_racktom_socket_3.userData.socket = {"id": "rear-racktom-socket", "position": [0.06, 0.06, -0.095]};
  node_suitcase_kick_0.add(socket_suitcase_kick_rear_racktom_socket_3);
  sockets["suitcase-kick:rear-racktom-socket"] = socket_suitcase_kick_rear_racktom_socket_3;

  const endpoint_floor_tom_stack_1 = makeAttachmentEndpoint(null);
  const node_floor_tom_stack_1 = new THREE.Group();
  node_floor_tom_stack_1.name = "FloorTomCanisterStack__pivot";
  node_floor_tom_stack_1.scale.set(1, 1, 1);
  if (endpoint_floor_tom_stack_1) {
    node_floor_tom_stack_1.position.copy(endpoint_floor_tom_stack_1.start);
    node_floor_tom_stack_1.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_floor_tom_stack_1.position.set(-0.188, 0.265, -0.065);
    node_floor_tom_stack_1.rotation.set(0.0, 0.0, 0.0);
  }
  node_floor_tom_stack_1.userData.sculptComponent = {"id": "floor-tom-stack", "name": "FloorTomCanisterStack", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved stack of 5 ribbed 35mm aluminum film canisters forming a continuous corrugated cylindrical profile.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.1325], [0.1142, -0.1325], [0.1154, -0.1272], [0.122, -0.1219], [0.1148, -0.1155], [0.1148, -0.0965], [0.1226, -0.0901], [0.113, -0.0837], [0.1154, -0.0742], [0.122, -0.0689], [0.1148, -0.0625], [0.1148, -0.0435], [0.1226, -0.0371], [0.113, -0.0307], [0.1154, -0.0212], [0.122, -0.0159], [0.1148, -0.0095], [0.1148, 0.0095], [0.1226, 0.0159], [0.113, 0.0223], [0.1154, 0.0318], [0.122, 0.0371], [0.1148, 0.0435], [0.1148, 0.0625], [0.1226, 0.0689], [0.113, 0.0753], [0.1154, 0.0848], [0.122, 0.0901], [0.1148, 0.0965], [0.1148, 0.1155], [0.1226, 0.1219], [0.113, 0.1283], [0.113, 0.1325], [0.001, 0.1325]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [-0.188, 0.265, -0.065], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "rolled-canister-beads", "kind": "ridge", "placement": "5 circumferential canister seams", "size": 0.008, "orientation": "horizontal rings", "materialEffect": "cavity AO in rib valleys", "geometryEffect": "lathe profile radial ridges", "confidence": 0.97}], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-floortom", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_floor_tom_stack_1.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}};
  (nodes["suitcase-kick"] ?? root).add(node_floor_tom_stack_1);
  nodes["floor-tom-stack"] = node_floor_tom_stack_1;
  const mesh_floor_tom_stack_1Geometry = endpoint_floor_tom_stack_1
    ? new THREE.CylinderGeometry(endpoint_floor_tom_stack_1.endRadius, endpoint_floor_tom_stack_1.baseRadius, endpoint_floor_tom_stack_1.length, 16, 6)
    : buildLatheGeometry({"points": [[0.001, -0.1325], [0.1142, -0.1325], [0.1154, -0.1272], [0.122, -0.1219], [0.1148, -0.1155], [0.1148, -0.0965], [0.1226, -0.0901], [0.113, -0.0837], [0.1154, -0.0742], [0.122, -0.0689], [0.1148, -0.0625], [0.1148, -0.0435], [0.1226, -0.0371], [0.113, -0.0307], [0.1154, -0.0212], [0.122, -0.0159], [0.1148, -0.0095], [0.1148, 0.0095], [0.1226, 0.0159], [0.113, 0.0223], [0.1154, 0.0318], [0.122, 0.0371], [0.1148, 0.0435], [0.1148, 0.0625], [0.1226, 0.0689], [0.113, 0.0753], [0.1154, 0.0848], [0.122, 0.0901], [0.1148, 0.0965], [0.1148, 0.1155], [0.1226, 0.1219], [0.113, 0.1283], [0.113, 0.1325], [0.001, 0.1325]], "segments": 36});
  if (!endpoint_floor_tom_stack_1) {
    mesh_floor_tom_stack_1Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_floor_tom_stack_1 = new THREE.Mesh(
    mesh_floor_tom_stack_1Geometry,
    materialMap["aluminum_canister"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_floor_tom_stack_1.name = "FloorTomCanisterStack";
  if (endpoint_floor_tom_stack_1) {
    mesh_floor_tom_stack_1.position.copy(endpoint_floor_tom_stack_1.midpoint);
    mesh_floor_tom_stack_1.quaternion.copy(endpoint_floor_tom_stack_1.quaternion);
  }
  mesh_floor_tom_stack_1.castShadow = options.castShadow ?? true;
  mesh_floor_tom_stack_1.receiveShadow = options.receiveShadow ?? true;
  mesh_floor_tom_stack_1.userData.sculptComponent = {"id": "floor-tom-stack", "name": "FloorTomCanisterStack", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved stack of 5 ribbed 35mm aluminum film canisters forming a continuous corrugated cylindrical profile.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.1325], [0.1142, -0.1325], [0.1154, -0.1272], [0.122, -0.1219], [0.1148, -0.1155], [0.1148, -0.0965], [0.1226, -0.0901], [0.113, -0.0837], [0.1154, -0.0742], [0.122, -0.0689], [0.1148, -0.0625], [0.1148, -0.0435], [0.1226, -0.0371], [0.113, -0.0307], [0.1154, -0.0212], [0.122, -0.0159], [0.1148, -0.0095], [0.1148, 0.0095], [0.1226, 0.0159], [0.113, 0.0223], [0.1154, 0.0318], [0.122, 0.0371], [0.1148, 0.0435], [0.1148, 0.0625], [0.1226, 0.0689], [0.113, 0.0753], [0.1154, 0.0848], [0.122, 0.0901], [0.1148, 0.0965], [0.1148, 0.1155], [0.1226, 0.1219], [0.113, 0.1283], [0.113, 0.1325], [0.001, 0.1325]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [-0.188, 0.265, -0.065], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floor-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "rolled-canister-beads", "kind": "ridge", "placement": "5 circumferential canister seams", "size": 0.008, "orientation": "horizontal rings", "materialEffect": "cavity AO in rib valleys", "geometryEffect": "lathe profile radial ridges", "confidence": 0.97}], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-floortom", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_floor_tom_stack_1.add(mesh_floor_tom_stack_1);
  meshes["floor-tom-stack"] = mesh_floor_tom_stack_1;
  colliders["floor-tom-stack"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["floor-tom-stack"] ??= [];
  destructionGroups["floor-tom-stack"].push(node_floor_tom_stack_1);

  const endpoint_snare_canister_2 = makeAttachmentEndpoint(null);
  const node_snare_canister_2 = new THREE.Group();
  node_snare_canister_2.name = "SnareFilmCanister__pivot";
  node_snare_canister_2.scale.set(1, 1, 1);
  if (endpoint_snare_canister_2) {
    node_snare_canister_2.position.copy(endpoint_snare_canister_2.start);
    node_snare_canister_2.rotation.set(0.04, 0.0, 0.0);
  } else {
    node_snare_canister_2.position.set(0.178, 0.325, -0.005);
    node_snare_canister_2.rotation.set(0.04, 0.0, 0.0);
  }
  node_snare_canister_2.userData.sculptComponent = {"id": "snare-canister", "name": "SnareFilmCanister", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved shallow dual-ribbed 35mm aluminum film canister serving as the snare drum.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.044], [0.1133, -0.044], [0.1145, -0.0396], [0.1209, -0.0352], [0.1139, -0.0299], [0.1139, -0.0141], [0.1215, -0.0088], [0.1121, -0.0035], [0.1145, 0.0044], [0.1209, 0.0088], [0.1139, 0.0141], [0.1139, 0.0299], [0.1215, 0.0352], [0.1121, 0.0405], [0.1121, 0.044], [0.001, 0.044]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.178, 0.325, -0.005], "rotation": [0.04, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "snare-canister", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-snare-tom", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_snare_canister_2.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "snare-canister", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}};
  (nodes["suitcase-kick"] ?? root).add(node_snare_canister_2);
  nodes["snare-canister"] = node_snare_canister_2;
  const mesh_snare_canister_2Geometry = endpoint_snare_canister_2
    ? new THREE.CylinderGeometry(endpoint_snare_canister_2.endRadius, endpoint_snare_canister_2.baseRadius, endpoint_snare_canister_2.length, 16, 6)
    : buildLatheGeometry({"points": [[0.001, -0.044], [0.1133, -0.044], [0.1145, -0.0396], [0.1209, -0.0352], [0.1139, -0.0299], [0.1139, -0.0141], [0.1215, -0.0088], [0.1121, -0.0035], [0.1145, 0.0044], [0.1209, 0.0088], [0.1139, 0.0141], [0.1139, 0.0299], [0.1215, 0.0352], [0.1121, 0.0405], [0.1121, 0.044], [0.001, 0.044]], "segments": 36});
  if (!endpoint_snare_canister_2) {
    mesh_snare_canister_2Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_snare_canister_2 = new THREE.Mesh(
    mesh_snare_canister_2Geometry,
    materialMap["aluminum_canister"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_snare_canister_2.name = "SnareFilmCanister";
  if (endpoint_snare_canister_2) {
    mesh_snare_canister_2.position.copy(endpoint_snare_canister_2.midpoint);
    mesh_snare_canister_2.quaternion.copy(endpoint_snare_canister_2.quaternion);
  }
  mesh_snare_canister_2.castShadow = options.castShadow ?? true;
  mesh_snare_canister_2.receiveShadow = options.receiveShadow ?? true;
  mesh_snare_canister_2.userData.sculptComponent = {"id": "snare-canister", "name": "SnareFilmCanister", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved shallow dual-ribbed 35mm aluminum film canister serving as the snare drum.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.044], [0.1133, -0.044], [0.1145, -0.0396], [0.1209, -0.0352], [0.1139, -0.0299], [0.1139, -0.0141], [0.1215, -0.0088], [0.1121, -0.0035], [0.1145, 0.0044], [0.1209, 0.0088], [0.1139, 0.0141], [0.1139, 0.0299], [0.1215, 0.0352], [0.1121, 0.0405], [0.1121, 0.044], [0.001, 0.044]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.178, 0.325, -0.005], "rotation": [0.04, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "snare-canister", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-snare-tom", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_snare_canister_2.add(mesh_snare_canister_2);
  meshes["snare-canister"] = mesh_snare_canister_2;
  colliders["snare-canister"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["snare-canister"] ??= [];
  destructionGroups["snare-canister"].push(node_snare_canister_2);

  const endpoint_rack_tom_stack_3 = makeAttachmentEndpoint(null);
  const node_rack_tom_stack_3 = new THREE.Group();
  node_rack_tom_stack_3.name = "RackTomCanisterStack__pivot";
  node_rack_tom_stack_3.scale.set(1, 1, 1);
  if (endpoint_rack_tom_stack_3) {
    node_rack_tom_stack_3.position.copy(endpoint_rack_tom_stack_3.start);
    node_rack_tom_stack_3.rotation.set(-0.15, 0.0, -0.08);
  } else {
    node_rack_tom_stack_3.position.set(0.106, 0.44, -0.015);
    node_rack_tom_stack_3.rotation.set(-0.15, 0.0, -0.08);
  }
  node_rack_tom_stack_3.userData.sculptComponent = {"id": "rack-tom-stack", "name": "RackTomCanisterStack", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved 3-canister ribbed 35mm aluminum rack tom tilted toward drummer (-Z).", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.076], [0.0912, -0.076], [0.0921, -0.0709], [0.0974, -0.0659], [0.0917, -0.0598], [0.0917, -0.0415], [0.0979, -0.0355], [0.0902, -0.0294], [0.0921, -0.0203], [0.0974, -0.0152], [0.0917, -0.0091], [0.0917, 0.0091], [0.0979, 0.0152], [0.0902, 0.0213], [0.0921, 0.0304], [0.0974, 0.0355], [0.0917, 0.0415], [0.0917, 0.0598], [0.0979, 0.0659], [0.0902, 0.0719], [0.0902, 0.076], [0.001, 0.076]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.106, 0.44, -0.015], "rotation": [-0.15, 0.0, -0.08], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rack-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-snare-tom", "side-profile", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_rack_tom_stack_3.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rack-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}};
  (nodes["suitcase-kick"] ?? root).add(node_rack_tom_stack_3);
  nodes["rack-tom-stack"] = node_rack_tom_stack_3;
  const mesh_rack_tom_stack_3Geometry = endpoint_rack_tom_stack_3
    ? new THREE.CylinderGeometry(endpoint_rack_tom_stack_3.endRadius, endpoint_rack_tom_stack_3.baseRadius, endpoint_rack_tom_stack_3.length, 16, 6)
    : buildLatheGeometry({"points": [[0.001, -0.076], [0.0912, -0.076], [0.0921, -0.0709], [0.0974, -0.0659], [0.0917, -0.0598], [0.0917, -0.0415], [0.0979, -0.0355], [0.0902, -0.0294], [0.0921, -0.0203], [0.0974, -0.0152], [0.0917, -0.0091], [0.0917, 0.0091], [0.0979, 0.0152], [0.0902, 0.0213], [0.0921, 0.0304], [0.0974, 0.0355], [0.0917, 0.0415], [0.0917, 0.0598], [0.0979, 0.0659], [0.0902, 0.0719], [0.0902, 0.076], [0.001, 0.076]], "segments": 36});
  if (!endpoint_rack_tom_stack_3) {
    mesh_rack_tom_stack_3Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_rack_tom_stack_3 = new THREE.Mesh(
    mesh_rack_tom_stack_3Geometry,
    materialMap["aluminum_canister"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_rack_tom_stack_3.name = "RackTomCanisterStack";
  if (endpoint_rack_tom_stack_3) {
    mesh_rack_tom_stack_3.position.copy(endpoint_rack_tom_stack_3.midpoint);
    mesh_rack_tom_stack_3.quaternion.copy(endpoint_rack_tom_stack_3.quaternion);
  }
  mesh_rack_tom_stack_3.castShadow = options.castShadow ?? true;
  mesh_rack_tom_stack_3.receiveShadow = options.receiveShadow ?? true;
  mesh_rack_tom_stack_3.userData.sculptComponent = {"id": "rack-tom-stack", "name": "RackTomCanisterStack", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Revolved 3-canister ribbed 35mm aluminum rack tom tilted toward drummer (-Z).", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.001, -0.076], [0.0912, -0.076], [0.0921, -0.0709], [0.0974, -0.0659], [0.0917, -0.0598], [0.0917, -0.0415], [0.0979, -0.0355], [0.0902, -0.0294], [0.0921, -0.0203], [0.0974, -0.0152], [0.0917, -0.0091], [0.0917, 0.0091], [0.0979, 0.0152], [0.0902, 0.0213], [0.0921, 0.0304], [0.0974, 0.0355], [0.0917, 0.0415], [0.0917, 0.0598], [0.0979, 0.0659], [0.0902, 0.0719], [0.0902, 0.076], [0.001, 0.076]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.106, 0.44, -0.015], "rotation": [-0.15, 0.0, -0.08], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "rack-tom-stack", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "aluminum_canister"}}, "material": "aluminum_canister", "materialLayers": ["aluminum_canister"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-snare-tom", "side-profile", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 155, 142, 1)", "secondaryAlbedo": "rgba(125, 117, 107, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_rack_tom_stack_3.add(mesh_rack_tom_stack_3);
  meshes["rack-tom-stack"] = mesh_rack_tom_stack_3;
  colliders["rack-tom-stack"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["rack-tom-stack"] ??= [];
  destructionGroups["rack-tom-stack"].push(node_rack_tom_stack_3);

  const endpoint_cymbal_disc_4 = makeAttachmentEndpoint(null);
  const node_cymbal_disc_4 = new THREE.Group();
  node_cymbal_disc_4.name = "TarnishedBrassCymbal__pivot";
  node_cymbal_disc_4.scale.set(1, 1, 1);
  if (endpoint_cymbal_disc_4) {
    node_cymbal_disc_4.position.copy(endpoint_cymbal_disc_4.start);
    node_cymbal_disc_4.rotation.set(0.15, 0.0, 0.07);
  } else {
    node_cymbal_disc_4.position.set(0.258, 0.612, 0.01);
    node_cymbal_disc_4.rotation.set(0.15, 0.0, 0.07);
  }
  node_cymbal_disc_4.userData.sculptComponent = {"id": "cymbal-disc", "name": "TarnishedBrassCymbal", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Spun brass cymbal with central raised bell dome and flared bow revolved as a continuous lathe profile.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.005, 0.024], [0.02, 0.023], [0.035, 0.013], [0.066, 0.006], [0.104, -0.001], [0.126, -0.009], [0.132, -0.013], [0.131, -0.016], [0.102, -0.004], [0.034, 0.01], [0.005, 0.02]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.258, 0.612, 0.01], "rotation": [0.15, 0.0, 0.07], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-disc", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tarnished_brass"}}, "material": "tarnished_brass", "materialLayers": ["tarnished_brass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 139, 91, 1)", "secondaryAlbedo": "rgba(117, 96, 61, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_cymbal_disc_4.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-disc", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tarnished_brass"}};
  (nodes["suitcase-kick"] ?? root).add(node_cymbal_disc_4);
  nodes["cymbal-disc"] = node_cymbal_disc_4;
  const mesh_cymbal_disc_4Geometry = endpoint_cymbal_disc_4
    ? new THREE.CylinderGeometry(endpoint_cymbal_disc_4.endRadius, endpoint_cymbal_disc_4.baseRadius, endpoint_cymbal_disc_4.length, 16, 6)
    : buildLatheGeometry({"points": [[0.005, 0.024], [0.02, 0.023], [0.035, 0.013], [0.066, 0.006], [0.104, -0.001], [0.126, -0.009], [0.132, -0.013], [0.131, -0.016], [0.102, -0.004], [0.034, 0.01], [0.005, 0.02]], "segments": 36});
  if (!endpoint_cymbal_disc_4) {
    mesh_cymbal_disc_4Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_cymbal_disc_4 = new THREE.Mesh(
    mesh_cymbal_disc_4Geometry,
    materialMap["tarnished_brass"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cymbal_disc_4.name = "TarnishedBrassCymbal";
  if (endpoint_cymbal_disc_4) {
    mesh_cymbal_disc_4.position.copy(endpoint_cymbal_disc_4.midpoint);
    mesh_cymbal_disc_4.quaternion.copy(endpoint_cymbal_disc_4.quaternion);
  }
  mesh_cymbal_disc_4.castShadow = options.castShadow ?? true;
  mesh_cymbal_disc_4.receiveShadow = options.receiveShadow ?? true;
  mesh_cymbal_disc_4.userData.sculptComponent = {"id": "cymbal-disc", "name": "TarnishedBrassCymbal", "level": "macro", "role": "body", "importance": 1.0, "confidence": 0.95, "primitive": "lathe", "topologyClass": "continuous-sculpt", "topologyRationale": "Spun brass cymbal with central raised bell dome and flared bow revolved as a continuous lathe profile.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "latheProfile": {"points": [[0.005, 0.024], [0.02, 0.023], [0.035, 0.013], [0.066, 0.006], [0.104, -0.001], [0.126, -0.009], [0.132, -0.013], [0.131, -0.016], [0.102, -0.004], [0.034, 0.01], [0.005, 0.02]], "segments": 36}}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 1.0, "height": 1.0, "depth": 1.0, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.258, 0.612, 0.01], "rotation": [0.15, 0.0, 0.07], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-disc", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "tarnished_brass"}}, "material": "tarnished_brass", "materialLayers": ["tarnished_brass"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(166, 139, 91, 1)", "secondaryAlbedo": "rgba(117, 96, 61, 1)", "materialClass": "metal", "materialClassConfidence": 0.96}};
  node_cymbal_disc_4.add(mesh_cymbal_disc_4);
  meshes["cymbal-disc"] = mesh_cymbal_disc_4;
  colliders["cymbal-disc"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["cymbal-disc"] ??= [];
  destructionGroups["cymbal-disc"].push(node_cymbal_disc_4);

  const endpoint_carry_handle_arch_5 = makeAttachmentEndpoint(null);
  const node_carry_handle_arch_5 = new THREE.Group();
  node_carry_handle_arch_5.name = "TopLeatherCarryHandle__pivot";
  node_carry_handle_arch_5.scale.set(1, 1, 1);
  if (endpoint_carry_handle_arch_5) {
    node_carry_handle_arch_5.position.copy(endpoint_carry_handle_arch_5.start);
    node_carry_handle_arch_5.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_carry_handle_arch_5.position.set(0.0, 0.205, 0.0);
    node_carry_handle_arch_5.rotation.set(0.0, 0.0, 0.0);
  }
  node_carry_handle_arch_5.userData.sculptComponent = {"id": "carry-handle-arch", "name": "TopLeatherCarryHandle", "level": "macro", "role": "trim", "importance": 1.0, "confidence": 0.95, "primitive": "torus", "topologyClass": "assembled-solid", "topologyRationale": "Arched leather top carry handle embedded 0.025 units into the suitcase top face.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "torusTubeRatio": 0.24}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 0.145, "height": 0.095, "depth": 0.045, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.0, 0.205, 0.0], "rotation": [0, 0, 0], "scale": [0.145, 0.095, 0.045]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carry-handle-arch", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_strap"}}, "material": "leather_strap", "materialLayers": ["leather_strap"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.72, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-suitcase", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(94, 62, 44, 1)", "secondaryAlbedo": "rgba(71, 45, 31, 1)", "materialClass": "fabric", "materialClassConfidence": 0.91}};
  node_carry_handle_arch_5.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carry-handle-arch", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_strap"}};
  (nodes["suitcase-kick"] ?? root).add(node_carry_handle_arch_5);
  nodes["carry-handle-arch"] = node_carry_handle_arch_5;
  const mesh_carry_handle_arch_5Geometry = endpoint_carry_handle_arch_5
    ? new THREE.CylinderGeometry(endpoint_carry_handle_arch_5.endRadius, endpoint_carry_handle_arch_5.baseRadius, endpoint_carry_handle_arch_5.length, 16, 6)
    : new THREE.TorusGeometry(0.45, 0.108, 12, 48);
  if (!endpoint_carry_handle_arch_5) {
    mesh_carry_handle_arch_5Geometry.scale(0.145, 0.095, 0.045);
  }
  const mesh_carry_handle_arch_5 = new THREE.Mesh(
    mesh_carry_handle_arch_5Geometry,
    materialMap["leather_strap"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_carry_handle_arch_5.name = "TopLeatherCarryHandle";
  if (endpoint_carry_handle_arch_5) {
    mesh_carry_handle_arch_5.position.copy(endpoint_carry_handle_arch_5.midpoint);
    mesh_carry_handle_arch_5.quaternion.copy(endpoint_carry_handle_arch_5.quaternion);
  }
  mesh_carry_handle_arch_5.castShadow = options.castShadow ?? true;
  mesh_carry_handle_arch_5.receiveShadow = options.receiveShadow ?? true;
  mesh_carry_handle_arch_5.userData.sculptComponent = {"id": "carry-handle-arch", "name": "TopLeatherCarryHandle", "level": "macro", "role": "trim", "importance": 1.0, "confidence": 0.95, "primitive": "torus", "topologyClass": "assembled-solid", "topologyRationale": "Arched leather top carry handle embedded 0.025 units into the suitcase top face.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry", "torusTubeRatio": 0.24}, "parent": "suitcase-kick", "attachment": null, "dimensions": {"width": 0.145, "height": 0.095, "depth": 0.045, "units": "relative", "confidence": 0.95}, "transform": {"position": [0.0, 0.205, 0.0], "rotation": [0, 0, 0], "scale": [0.145, 0.095, 0.045]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "carry-handle-arch", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather_strap"}}, "material": "leather_strap", "materialLayers": ["leather_strap"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.72, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-suitcase", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(94, 62, 44, 1)", "secondaryAlbedo": "rgba(71, 45, 31, 1)", "materialClass": "fabric", "materialClassConfidence": 0.91}};
  node_carry_handle_arch_5.add(mesh_carry_handle_arch_5);
  meshes["carry-handle-arch"] = mesh_carry_handle_arch_5;
  colliders["carry-handle-arch"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["carry-handle-arch"] ??= [];
  destructionGroups["carry-handle-arch"].push(node_carry_handle_arch_5);

  const attachment_cymbal_stand_mast_6 = {"parentId": "suitcase-kick", "parentSocket": "outboard-stand-floor", "localStart": [0.302, -0.07800000000000001, -0.01], "localEnd": [0.302, 0.49, -0.01], "baseRadius": 0.01, "endRadius": 0.0085, "embedDepth": 0.03, "overlap": 0.03, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]};
  const endpoint_cymbal_stand_mast_6 = makeAttachmentEndpoint(attachment_cymbal_stand_mast_6);
  const node_cymbal_stand_mast_6 = new THREE.Group();
  node_cymbal_stand_mast_6.name = "CymbalStandLowerMast__pivot";
  node_cymbal_stand_mast_6.scale.set(1, 1, 1);
  if (endpoint_cymbal_stand_mast_6) {
    node_cymbal_stand_mast_6.position.copy(endpoint_cymbal_stand_mast_6.start);
    node_cymbal_stand_mast_6.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_cymbal_stand_mast_6.position.set(0.0, 0.0, 0.0);
    node_cymbal_stand_mast_6.rotation.set(0.0, 0.0, 0.0);
  }
  node_cymbal_stand_mast_6.userData.sculptComponent = {"id": "cymbal-stand-mast", "name": "CymbalStandLowerMast", "level": "macro", "role": "support", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Vertical tubular steel cymbal stand mast rising from tripod collar hub to gooseneck boom joint.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "outboard-stand-floor", "localStart": [0.302, -0.07800000000000001, -0.01], "localEnd": [0.302, 0.49, -0.01], "baseRadius": 0.01, "endRadius": 0.0085, "embedDepth": 0.03, "overlap": 0.03, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-stand-mast", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_cymbal_stand_mast_6.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-stand-mast", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}};
  (nodes["suitcase-kick"] ?? root).add(node_cymbal_stand_mast_6);
  nodes["cymbal-stand-mast"] = node_cymbal_stand_mast_6;
  const mesh_cymbal_stand_mast_6Geometry = endpoint_cymbal_stand_mast_6
    ? new THREE.CylinderGeometry(endpoint_cymbal_stand_mast_6.endRadius, endpoint_cymbal_stand_mast_6.baseRadius, endpoint_cymbal_stand_mast_6.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_cymbal_stand_mast_6) {
    mesh_cymbal_stand_mast_6Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_cymbal_stand_mast_6 = new THREE.Mesh(
    mesh_cymbal_stand_mast_6Geometry,
    materialMap["galvanized_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cymbal_stand_mast_6.name = "CymbalStandLowerMast";
  if (endpoint_cymbal_stand_mast_6) {
    mesh_cymbal_stand_mast_6.position.copy(endpoint_cymbal_stand_mast_6.midpoint);
    mesh_cymbal_stand_mast_6.quaternion.copy(endpoint_cymbal_stand_mast_6.quaternion);
  }
  mesh_cymbal_stand_mast_6.castShadow = options.castShadow ?? true;
  mesh_cymbal_stand_mast_6.receiveShadow = options.receiveShadow ?? true;
  mesh_cymbal_stand_mast_6.userData.sculptComponent = {"id": "cymbal-stand-mast", "name": "CymbalStandLowerMast", "level": "macro", "role": "support", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Vertical tubular steel cymbal stand mast rising from tripod collar hub to gooseneck boom joint.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "outboard-stand-floor", "localStart": [0.302, -0.07800000000000001, -0.01], "localEnd": [0.302, 0.49, -0.01], "baseRadius": 0.01, "endRadius": 0.0085, "embedDepth": 0.03, "overlap": 0.03, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-stand-mast", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_cymbal_stand_mast_6.add(mesh_cymbal_stand_mast_6);
  meshes["cymbal-stand-mast"] = mesh_cymbal_stand_mast_6;
  colliders["cymbal-stand-mast"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["cymbal-stand-mast"] ??= [];
  destructionGroups["cymbal-stand-mast"].push(node_cymbal_stand_mast_6);

  const attachment_cymbal_gooseneck_boom_7 = {"parentId": "suitcase-kick", "parentSocket": "cymbal-mast-top", "localStart": [0.302, 0.47, -0.01], "localEnd": [0.258, 0.625, 0.01], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]};
  const endpoint_cymbal_gooseneck_boom_7 = makeAttachmentEndpoint(attachment_cymbal_gooseneck_boom_7);
  const node_cymbal_gooseneck_boom_7 = new THREE.Group();
  node_cymbal_gooseneck_boom_7.name = "CymbalStandGooseneckBoom__pivot";
  node_cymbal_gooseneck_boom_7.scale.set(1, 1, 1);
  if (endpoint_cymbal_gooseneck_boom_7) {
    node_cymbal_gooseneck_boom_7.position.copy(endpoint_cymbal_gooseneck_boom_7.start);
    node_cymbal_gooseneck_boom_7.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_cymbal_gooseneck_boom_7.position.set(0.0, 0.0, 0.0);
    node_cymbal_gooseneck_boom_7.rotation.set(0.0, 0.0, 0.0);
  }
  node_cymbal_gooseneck_boom_7.userData.sculptComponent = {"id": "cymbal-gooseneck-boom", "name": "CymbalStandGooseneckBoom", "level": "macro", "role": "support", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Angled tubular steel gooseneck boom segment connecting stand mast to cymbal bell socket.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "cymbal-mast-top", "localStart": [0.302, 0.47, -0.01], "localEnd": [0.258, 0.625, 0.01], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-gooseneck-boom", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_cymbal_gooseneck_boom_7.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-gooseneck-boom", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}};
  (nodes["suitcase-kick"] ?? root).add(node_cymbal_gooseneck_boom_7);
  nodes["cymbal-gooseneck-boom"] = node_cymbal_gooseneck_boom_7;
  const mesh_cymbal_gooseneck_boom_7Geometry = endpoint_cymbal_gooseneck_boom_7
    ? new THREE.CylinderGeometry(endpoint_cymbal_gooseneck_boom_7.endRadius, endpoint_cymbal_gooseneck_boom_7.baseRadius, endpoint_cymbal_gooseneck_boom_7.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_cymbal_gooseneck_boom_7) {
    mesh_cymbal_gooseneck_boom_7Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_cymbal_gooseneck_boom_7 = new THREE.Mesh(
    mesh_cymbal_gooseneck_boom_7Geometry,
    materialMap["galvanized_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cymbal_gooseneck_boom_7.name = "CymbalStandGooseneckBoom";
  if (endpoint_cymbal_gooseneck_boom_7) {
    mesh_cymbal_gooseneck_boom_7.position.copy(endpoint_cymbal_gooseneck_boom_7.midpoint);
    mesh_cymbal_gooseneck_boom_7.quaternion.copy(endpoint_cymbal_gooseneck_boom_7.quaternion);
  }
  mesh_cymbal_gooseneck_boom_7.castShadow = options.castShadow ?? true;
  mesh_cymbal_gooseneck_boom_7.receiveShadow = options.receiveShadow ?? true;
  mesh_cymbal_gooseneck_boom_7.userData.sculptComponent = {"id": "cymbal-gooseneck-boom", "name": "CymbalStandGooseneckBoom", "level": "macro", "role": "support", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Angled tubular steel gooseneck boom segment connecting stand mast to cymbal bell socket.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "cymbal-mast-top", "localStart": [0.302, 0.47, -0.01], "localEnd": [0.258, 0.625, 0.01], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal", "back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cymbal-gooseneck-boom", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal", "side-profile"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_cymbal_gooseneck_boom_7.add(mesh_cymbal_gooseneck_boom_7);
  meshes["cymbal-gooseneck-boom"] = mesh_cymbal_gooseneck_boom_7;
  colliders["cymbal-gooseneck-boom"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["cymbal-gooseneck-boom"] ??= [];
  destructionGroups["cymbal-gooseneck-boom"].push(node_cymbal_gooseneck_boom_7);

  const attachment_tripod_leg_front_8 = {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.368, -0.198, 0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal"]};
  const endpoint_tripod_leg_front_8 = makeAttachmentEndpoint(attachment_tripod_leg_front_8);
  const node_tripod_leg_front_8 = new THREE.Group();
  node_tripod_leg_front_8.name = "CymbalTripodLegFront__pivot";
  node_tripod_leg_front_8.scale.set(1, 1, 1);
  if (endpoint_tripod_leg_front_8) {
    node_tripod_leg_front_8.position.copy(endpoint_tripod_leg_front_8.start);
    node_tripod_leg_front_8.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tripod_leg_front_8.position.set(0.0, 0.0, 0.0);
    node_tripod_leg_front_8.rotation.set(0.0, 0.0, 0.0);
  }
  node_tripod_leg_front_8.userData.sculptComponent = {"id": "tripod-leg-front", "name": "CymbalTripodLegFront", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Front-splayed tubular steel tripod leg grounded at Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.368, -0.198, 0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_tripod_leg_front_8.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}};
  (nodes["suitcase-kick"] ?? root).add(node_tripod_leg_front_8);
  nodes["tripod-leg-front"] = node_tripod_leg_front_8;
  const mesh_tripod_leg_front_8Geometry = endpoint_tripod_leg_front_8
    ? new THREE.CylinderGeometry(endpoint_tripod_leg_front_8.endRadius, endpoint_tripod_leg_front_8.baseRadius, endpoint_tripod_leg_front_8.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tripod_leg_front_8) {
    mesh_tripod_leg_front_8Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_tripod_leg_front_8 = new THREE.Mesh(
    mesh_tripod_leg_front_8Geometry,
    materialMap["galvanized_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tripod_leg_front_8.name = "CymbalTripodLegFront";
  if (endpoint_tripod_leg_front_8) {
    mesh_tripod_leg_front_8.position.copy(endpoint_tripod_leg_front_8.midpoint);
    mesh_tripod_leg_front_8.quaternion.copy(endpoint_tripod_leg_front_8.quaternion);
  }
  mesh_tripod_leg_front_8.castShadow = options.castShadow ?? true;
  mesh_tripod_leg_front_8.receiveShadow = options.receiveShadow ?? true;
  mesh_tripod_leg_front_8.userData.sculptComponent = {"id": "tripod-leg-front", "name": "CymbalTripodLegFront", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Front-splayed tubular steel tripod leg grounded at Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.368, -0.198, 0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-cymbal"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-front", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-cymbal"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_tripod_leg_front_8.add(mesh_tripod_leg_front_8);
  meshes["tripod-leg-front"] = mesh_tripod_leg_front_8;
  colliders["tripod-leg-front"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["tripod-leg-front"] ??= [];
  destructionGroups["tripod-leg-front"].push(node_tripod_leg_front_8);

  const attachment_tripod_leg_back_9 = {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.382, -0.198, -0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["back-mounts"]};
  const endpoint_tripod_leg_back_9 = makeAttachmentEndpoint(attachment_tripod_leg_back_9);
  const node_tripod_leg_back_9 = new THREE.Group();
  node_tripod_leg_back_9.name = "CymbalTripodLegBack__pivot";
  node_tripod_leg_back_9.scale.set(1, 1, 1);
  if (endpoint_tripod_leg_back_9) {
    node_tripod_leg_back_9.position.copy(endpoint_tripod_leg_back_9.start);
    node_tripod_leg_back_9.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_tripod_leg_back_9.position.set(0.0, 0.0, 0.0);
    node_tripod_leg_back_9.rotation.set(0.0, 0.0, 0.0);
  }
  node_tripod_leg_back_9.userData.sculptComponent = {"id": "tripod-leg-back", "name": "CymbalTripodLegBack", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Rear-splayed tubular steel tripod leg grounded at Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.382, -0.198, -0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_tripod_leg_back_9.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}};
  (nodes["suitcase-kick"] ?? root).add(node_tripod_leg_back_9);
  nodes["tripod-leg-back"] = node_tripod_leg_back_9;
  const mesh_tripod_leg_back_9Geometry = endpoint_tripod_leg_back_9
    ? new THREE.CylinderGeometry(endpoint_tripod_leg_back_9.endRadius, endpoint_tripod_leg_back_9.baseRadius, endpoint_tripod_leg_back_9.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_tripod_leg_back_9) {
    mesh_tripod_leg_back_9Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_tripod_leg_back_9 = new THREE.Mesh(
    mesh_tripod_leg_back_9Geometry,
    materialMap["galvanized_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_tripod_leg_back_9.name = "CymbalTripodLegBack";
  if (endpoint_tripod_leg_back_9) {
    mesh_tripod_leg_back_9.position.copy(endpoint_tripod_leg_back_9.midpoint);
    mesh_tripod_leg_back_9.quaternion.copy(endpoint_tripod_leg_back_9.quaternion);
  }
  mesh_tripod_leg_back_9.castShadow = options.castShadow ?? true;
  mesh_tripod_leg_back_9.receiveShadow = options.receiveShadow ?? true;
  mesh_tripod_leg_back_9.userData.sculptComponent = {"id": "tripod-leg-back", "name": "CymbalTripodLegBack", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Rear-splayed tubular steel tripod leg grounded at Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "tripod-hub", "localStart": [0.302, -0.068, -0.01], "localEnd": [0.382, -0.198, -0.1], "baseRadius": 0.008, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["back-mounts"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "tripod-leg-back", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["back-mounts"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_tripod_leg_back_9.add(mesh_tripod_leg_back_9);
  meshes["tripod-leg-back"] = mesh_tripod_leg_back_9;
  colliders["tripod-leg-back"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["tripod-leg-back"] ??= [];
  destructionGroups["tripod-leg-back"].push(node_tripod_leg_back_9);

  const attachment_floortom_outboard_leg_10 = {"parentId": "suitcase-kick", "parentSocket": "floortom-side-socket", "localStart": [-0.305, 0.18, -0.05], "localEnd": [-0.395, -0.198, 0.02], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-floortom"]};
  const endpoint_floortom_outboard_leg_10 = makeAttachmentEndpoint(attachment_floortom_outboard_leg_10);
  const node_floortom_outboard_leg_10 = new THREE.Group();
  node_floortom_outboard_leg_10.name = "FloorTomOutboardSpurLeg__pivot";
  node_floortom_outboard_leg_10.scale.set(1, 1, 1);
  if (endpoint_floortom_outboard_leg_10) {
    node_floortom_outboard_leg_10.position.copy(endpoint_floortom_outboard_leg_10.start);
    node_floortom_outboard_leg_10.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_floortom_outboard_leg_10.position.set(0.0, 0.0, 0.0);
    node_floortom_outboard_leg_10.rotation.set(0.0, 0.0, 0.0);
  }
  node_floortom_outboard_leg_10.userData.sculptComponent = {"id": "floortom-outboard-leg", "name": "FloorTomOutboardSpurLeg", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Outboard bent steel floor-tom support leg extending from canister clamp down to ground Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "floortom-side-socket", "localStart": [-0.305, 0.18, -0.05], "localEnd": [-0.395, -0.198, 0.02], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-floortom"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floortom-outboard-leg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-floortom"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_floortom_outboard_leg_10.userData.actionProfile = {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floortom-outboard-leg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}};
  (nodes["suitcase-kick"] ?? root).add(node_floortom_outboard_leg_10);
  nodes["floortom-outboard-leg"] = node_floortom_outboard_leg_10;
  const mesh_floortom_outboard_leg_10Geometry = endpoint_floortom_outboard_leg_10
    ? new THREE.CylinderGeometry(endpoint_floortom_outboard_leg_10.endRadius, endpoint_floortom_outboard_leg_10.baseRadius, endpoint_floortom_outboard_leg_10.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_floortom_outboard_leg_10) {
    mesh_floortom_outboard_leg_10Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_floortom_outboard_leg_10 = new THREE.Mesh(
    mesh_floortom_outboard_leg_10Geometry,
    materialMap["galvanized_steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_floortom_outboard_leg_10.name = "FloorTomOutboardSpurLeg";
  if (endpoint_floortom_outboard_leg_10) {
    mesh_floortom_outboard_leg_10.position.copy(endpoint_floortom_outboard_leg_10.midpoint);
    mesh_floortom_outboard_leg_10.quaternion.copy(endpoint_floortom_outboard_leg_10.quaternion);
  }
  mesh_floortom_outboard_leg_10.castShadow = options.castShadow ?? true;
  mesh_floortom_outboard_leg_10.receiveShadow = options.receiveShadow ?? true;
  mesh_floortom_outboard_leg_10.userData.sculptComponent = {"id": "floortom-outboard-leg", "name": "FloorTomOutboardSpurLeg", "level": "macro", "role": "leg", "importance": 1.0, "confidence": 0.95, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "Outboard bent steel floor-tom support leg extending from canister clamp down to ground Y=0.", "geometryDescriptor": {"topologyIntent": "watertight procedural 3D solid with clean shading normals", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 2}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "suitcase-kick", "attachment": {"parentId": "suitcase-kick", "parentSocket": "floortom-side-socket", "localStart": [-0.305, 0.18, -0.05], "localEnd": [-0.395, -0.198, 0.02], "baseRadius": 0.0085, "endRadius": 0.007, "embedDepth": 0.025, "overlap": 0.025, "contactType": "socket", "gapTolerance": 0.005, "evidenceRefs": ["front-floortom"]}, "dimensions": {"width": 1, "height": 1, "depth": 1, "units": "relative", "confidence": 0.95}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static-part", "pivot": {"mode": "base", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.92}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "floortom-outboard-leg", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "galvanized_steel"}}, "material": "galvanized_steel", "materialLayers": ["galvanized_steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.42, "microRoughness": 0.14, "bumpAmplitude": 0.015, "normalPattern": "procedural height-derived tangent normal", "displacementPattern": "none", "occlusionPattern": "crevice darkening", "edgeWearPattern": "burnished corners and rim highlights", "notes": "Driven by material layer frequency bands."}, "evidenceRefs": ["front-floortom"], "details": [], "fidelityTier": "macro", "colorMaterialRecipe": {"dominantAlbedo": "rgba(120, 117, 112, 1)", "secondaryAlbedo": "rgba(86, 83, 79, 1)", "materialClass": "metal", "materialClassConfidence": 0.95}};
  node_floortom_outboard_leg_10.add(mesh_floortom_outboard_leg_10);
  meshes["floortom-outboard-leg"] = mesh_floortom_outboard_leg_10;
  colliders["floortom-outboard-leg"] = {"type": "cylinder", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "Simplified rigid prop proxy."};
  destructionGroups["floortom-outboard-leg"] ??= [];
  destructionGroups["floortom-outboard-leg"].push(node_floortom_outboard_leg_10);
  // repetition system "suitcase-strap-pair" describes 2 parts that are already built individually; not instanced.
  // repetition system "cymbal-tripod-legs" describes 3 parts that are already built individually; not instanced.

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createClickSuitcaseDrumKitLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "ClickSuitcaseDrumKit look-dev lights";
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
  lights.userData.lightingFromPhoto = [{"role": "key light", "direction": [-0.45, 0.78, 0.55], "color": "#fff5e8", "intensity": 2.2, "notes": "Soft upper-left studio softbox creating gentle highlight on handle, canisters, and brass cymbal with soft contact shadow on #808080 ground."}, {"role": "fill light", "direction": [0.65, 0.35, 0.5], "color": "#e6ebf2", "intensity": 0.95, "notes": "Neutral studio fill with exposure 1.0 and filmic/ACES/AgX tone mapping preserving dark leather straps and aluminum specular highlights."}, {"role": "rim light", "direction": [0.15, 0.65, -0.75], "color": "#fff8ee", "intensity": 0.85, "notes": "Grazing rim separating canister ribs and cymbal edge with ambient occlusion in joint crevices."}];
  lights.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  return lights;
}

// PBR materials (clearcoat/iridescence/transmission/anisotropy) need an environment
// map to visually behave as intended — call this once per renderer and assign the
// result to scene.environment before rendering. No external HDR asset required.
export function createClickSuitcaseDrumKitEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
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
export function frameClickSuitcaseDrumKitCamera(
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
export function createClickSuitcaseDrumKitPresentationComposer(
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

export function configureClickSuitcaseDrumKitRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createClickSuitcaseDrumKitInspectControls(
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
