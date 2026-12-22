import * as THREE from "three";
import type { StageTextureRegistry } from "./stageTextures.ts";

/** Clamp real-time frame delta to `[0, 0.05]s` so tab switches never destabilize springs. */
export const clampDt = (dt: number): number => Math.min(0.05, Math.max(0, dt));

/** Frame-rate-independent exponential smoothing weight. */
export const expLerp = (rate: number, dt: number): number => 1 - Math.exp(-rate * clampDt(dt));

/** Substepped damped harmonic spring step with clamped `dt` so stiff profiles stay stable. */
export function stepSubSpring(val: number, vel: number, target: number, stiffness: number, damping: number, rawDt: number): [number, number] {
  const dt = clampDt(rawDt);
  const subN = Math.max(1, Math.ceil(dt * 120));
  const h = dt / subN;
  let y = val, v = vel;
  for (let i = 0; i < subN; i++) {
    v += ((target - y) * stiffness - v * damping) * h;
    y += v * h;
  }
  return [y, v];
}

/** Shared runtime uniforms for dead-matte wrap-Lambert papercraft shading with world-tinted shadows. */
export const PAPER_LIGHT = {
  wrap: { value: 0.3 },
  leak: { value: new THREE.Color("#28150b") },
  trans: { value: 0.18 },
  transTint: { value: new THREE.Color("#ffc88a") },
};

const LAMBERT_PAPER = /* glsl */ `
varying vec3 vViewPosition;
uniform float uPaperWrap;
uniform vec3 uPaperLeak;
uniform float uPaperTrans;
uniform vec3 uPaperTransTint;
float gPaperShadow = 1.0;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction );
  float front = saturate( ( nl + uPaperWrap ) / ( 1.0 + uPaperWrap ) );
  vec3 irradiance = front * directLight.color * mix( uPaperLeak, vec3( 1.0 ), gPaperShadow );
  float back = saturate( ( -nl + 0.1 ) / 1.1 );
  irradiance += back * uPaperTrans * uPaperTransTint * directLight.color * gPaperShadow;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  gPaperShadow = 1.0;
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

let lightsChunkCache: string | null = null;
function paperLightsChunk(): string {
  if (lightsChunkCache !== null) return lightsChunkCache;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const key = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]";
  const at = src.indexOf(key);
  if (at < 0) {
    lightsChunkCache = src;
    return src;
  }
  const end = src.indexOf(";", at) + 1;
  const call = src.slice(at + "directLight.color *= ".length, end);
  lightsChunkCache = `${src.slice(0, at)}gPaperShadow = ${call}\n${src.slice(end)}`;
  return lightsChunkCache;
}

export interface PaperMaterialOpts {
  color?: string;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  side?: THREE.Side;
  alphaTest?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
}

/** Dead-matte cardstock material: wrap-Lambert terminator, world-tinted shadow leak, zero plastic GGX sheen. */
export function makePaperMat(opts: PaperMaterialOpts = {}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: opts.color ?? "#ffffff",
    map: opts.map ?? null,
    normalMap: opts.normalMap ?? null,
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    depthWrite: opts.depthWrite ?? true,
    ...(opts.alphaTest ? { alphaTest: opts.alphaTest } : {}),
  });
  if (opts.normalMap) mat.normalScale.set(opts.normalScale ?? 0.4, opts.normalScale ?? 0.4);
  if (opts.emissive) {
    mat.emissive.set(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity ?? 0;
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uPaperWrap"] = PAPER_LIGHT.wrap;
    shader.uniforms["uPaperLeak"] = PAPER_LIGHT.leak;
    shader.uniforms["uPaperTrans"] = PAPER_LIGHT.trans;
    shader.uniforms["uPaperTransTint"] = PAPER_LIGHT.transTint;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <lights_lambert_pars_fragment>", LAMBERT_PAPER)
      .replace("#include <lights_fragment_begin>", paperLightsChunk());
  };
  mat.customProgramCacheKey = () => (opts.alphaTest ? "studio404-paper-cut" : "studio404-paper");
  return mat;
}

/** Blend a print hex with warm kraft cardstock to produce a natural cut-edge/backer tone (zero sticker halo). */
export function edgeColorFor(hex: string): string {
  const c = new THREE.Color(hex).lerp(new THREE.Color("#e8d3ac"), 0.45).multiplyScalar(0.56);
  return `#${c.getHexString()}`;
}

export interface SlabOpts {
  width: number;
  height: number;
  color?: string;
  alphaTest?: number;
  depth?: number;
  receiveShadow?: boolean;
  castShadow?: boolean;
}

/** Two-layer cardstock slab (front print + recessed kraft backer) so cutouts read as physical card stock. */
export function makeLayeredSlab(reg: StageTextureRegistry, tex: THREE.Texture, opts: SlabOpts): THREE.Group {
  const g = new THREE.Group();
  const geo = reg.track(new THREE.PlaneGeometry(opts.width, opts.height));
  const frontMat = reg.track(makePaperMat({
    map: tex,
    color: opts.color ?? "#f2e7d6",
    alphaTest: opts.alphaTest ?? 0.25,
    side: THREE.DoubleSide,
  }));
  const backMat = reg.track(makePaperMat({
    map: tex,
    color: edgeColorFor(opts.color ?? "#b89c78"),
    alphaTest: opts.alphaTest ?? 0.28,
    side: THREE.DoubleSide,
  }));
  const front = new THREE.Mesh(geo, frontMat);
  front.receiveShadow = opts.receiveShadow ?? true;
  front.castShadow = opts.castShadow ?? false;
  const back = new THREE.Mesh(geo, backMat);
  back.position.z = -(opts.depth ?? 0.032);
  g.add(back, front);
  return g;
}

/** Damped pop-up crease hinge spring with 8–15% overshoot, 4.5 Hz quiver, and exact terminal rest lock. */
export class FlapSpring {
  p: number;
  private v = 0;
  private target: number;
  private locked: boolean;
  atRest = true;
  private readonly kUp: number;
  private readonly cUp: number;
  private readonly wL: number;
  private readonly zL: number;
  private readonly dragL: number;
  private readonly fricL: number;

  constructor(initial = 0, size = 0.45, jitter = 0) {
    const t = Math.min(1, Math.max(0, (size - 0.12) / 0.58));
    const fs = (1.14 + (0.88 - 1.14) * t) * (1 + jitter * 0.03);
    const wob = 1 + t;
    this.p = initial;
    this.target = initial;
    this.locked = initial >= 1;
    this.kUp = 62 * fs * fs;
    this.cUp = 5 * fs * (1 - 0.5 * t);
    this.wL = Math.PI * 9 * (1 + jitter * 0.03);
    this.zL = 0.04 / Math.sqrt(wob);
    this.dragL = 3.5 / Math.sqrt(wob);
    this.fricL = 2.2 * fs * (1 + 0.8 * t);
  }

  reset(p = 0): this {
    this.p = p;
    this.v = 0;
    this.target = p;
    this.locked = p >= 1;
    this.atRest = true;
    return this;
  }

  set(target: number): void {
    if (target === this.target) return;
    this.target = target;
    this.atRest = false;
  }

  step(rawDt: number): number {
    const dt = clampDt(rawDt);
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n && !this.atRest; i++) {
      if (!this.locked && this.p >= 1) this.locked = true;
      const a = this.locked
        ? -this.wL * this.wL * (this.p - 1) - (2 * this.zL * this.wL + this.dragL * Math.abs(this.v) + this.fricL / (Math.abs(this.v) + 0.05)) * this.v
        : this.kUp * (1 - this.p) - this.cUp * this.v;
      this.v += a * h;
      this.p += this.v * h;
      if (Math.abs(this.p - 1) < 0.002 && Math.abs(this.v) < 0.024) {
        this.p = 1;
        this.v = 0;
        this.atRest = true;
      }
    }
    return this.p;
  }
}

/** Subtle deterministic gust sway angle in radians for standing cardstock flats/tufts. */
export function windSway(t: number, x: number, z: number, ampDeg = 1.1, phase = 0): number {
  const a = (x * 0.85 + z * 0.52) * 0.45 - t * 0.7 + phase;
  const b = (x * 0.31 - z * 0.95) * 0.78 - t * 1.18 + phase * 0.6;
  const gust = 0.5 + 0.32 * Math.sin(a) + 0.18 * Math.sin(b);
  return THREE.MathUtils.degToRad(ampDeg) * (0.28 + 0.72 * gust) * Math.sin(t * 2.1 + x * 0.9 + phase);
}
