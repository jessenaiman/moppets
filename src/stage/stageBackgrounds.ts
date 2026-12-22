import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { createCardboardHorseBackdrop, type AnimatedBackdropHandle } from "./cardboardHorseBg.ts";
import { createFoundAtticBackdrop } from "./foundAtticBg.ts";
import {
  MOTE_POINTS_FRAG,
  MOTE_POINTS_VERT,
  SHARED_PLANE_VERT,
} from "./stageParticleShaders.ts";
import {
  AURORA_FRAG,
  CRT_WALL_FRAG,
  RAIN_BOKEH_FRAG,
  STARLIGHT_NEBULA_FRAG,
} from "./stageShaders.ts";

export type StageBackgroundId =
  | "velvet"
  | "sunset"
  | "aurora"
  | "crt-wall"
  | "rain"
  | "starlight"
  | "cardboard-horse"
  | "found-attic";

export interface StageBackgroundSpec {
  readonly id: StageBackgroundId;
  readonly label: string;
  readonly bgColor: string;
  readonly fogColor: string;
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly hemiIntensity: number;
  readonly rimColor: string;
  readonly rimIntensity: number;
  readonly shadowTint: string;
  readonly wingTint: string;
  readonly moteColor: string;
  readonly moteCount: number;
  readonly moteSpeed: number;
  readonly moteDriftY: number;
}

export const STAGE_BACKGROUNDS: readonly StageBackgroundSpec[] = [
  { id: "velvet", label: "Velvet", bgColor: "#1a120d", fogColor: "#1a120d", hemiSky: "#ffe6c2", hemiGround: "#422b1b", hemiIntensity: 0.68, rimColor: "#a8c0e8", rimIntensity: 0.56, shadowTint: "#28150b", wingTint: "#d9b4ae", moteColor: "#ffdca8", moteCount: 70, moteSpeed: 0.25, moteDriftY: 0.08 },
  { id: "sunset", label: "Sunset", bgColor: "#2c1b18", fogColor: "#462922", hemiSky: "#ffe7cc", hemiGround: "#7c5640", hemiIntensity: 1.05, rimColor: "#ffca90", rimIntensity: 0.96, shadowTint: "#2d1a26", wingTint: "#7c5244", moteColor: "#ffc985", moteCount: 65, moteSpeed: 0.32, moteDriftY: 0.1 },
  { id: "aurora", label: "Aurora", bgColor: "#07101c", fogColor: "#091826", hemiSky: "#a6e6d6", hemiGround: "#1e2024", hemiIntensity: 0.56, rimColor: "#5ef2c8", rimIntensity: 0.85, shadowTint: "#0b242c", wingTint: "#2c464a", moteColor: "#8ef7dc", moteCount: 80, moteSpeed: 0.2, moteDriftY: -0.1 },
  { id: "crt-wall", label: "CRT Wall", bgColor: "#07130f", fogColor: "#091611", hemiSky: "#c4ebd6", hemiGround: "#26211b", hemiIntensity: 0.55, rimColor: "#58e0a4", rimIntensity: 0.72, shadowTint: "#0d2218", wingTint: "#2f4038", moteColor: "#6bf2b8", moteCount: 55, moteSpeed: 0.38, moteDriftY: 0.14 },
  { id: "rain", label: "Rain", bgColor: "#0c151d", fogColor: "#0f1c26", hemiSky: "#a8cfdc", hemiGround: "#2c241d", hemiIntensity: 0.58, rimColor: "#62c6da", rimIntensity: 0.78, shadowTint: "#10222e", wingTint: "#30404c", moteColor: "#b8e4f0", moteCount: 95, moteSpeed: 0.16, moteDriftY: -0.45 },
  { id: "starlight", label: "Starlight", bgColor: "#080712", fogColor: "#0c0a18", hemiSky: "#c8c0ef", hemiGround: "#241d1c", hemiIntensity: 0.54, rimColor: "#b49aff", rimIntensity: 0.78, shadowTint: "#161430", wingTint: "#3a2e52", moteColor: "#ffe6ba", moteCount: 90, moteSpeed: 0.18, moteDriftY: 0.05 },
  { id: "cardboard-horse", label: "Cardboard Horse", bgColor: "#331e2c", fogColor: "#482834", hemiSky: "#ffe4c0", hemiGround: "#3b5842", hemiIntensity: 1.05, rimColor: "#ffcb88", rimIntensity: 0.72, shadowTint: "#2d1a14", wingTint: "#6e423e", moteColor: "#ffe09a", moteCount: 65, moteSpeed: 0.3, moteDriftY: 0.1 },
  { id: "found-attic", label: "Found Attic", bgColor: "#241913", fogColor: "#2b1e16", hemiSky: "#ffdfb4", hemiGround: "#4f3626", hemiIntensity: 0.88, rimColor: "#9eb4ea", rimIntensity: 0.68, shadowTint: "#281912", wingTint: "#6b4d3c", moteColor: "#ffdf9e", moteCount: 85, moteSpeed: 0.22, moteDriftY: 0.06 },
];

const TEX = "/stage-assets/textures";
const STORAGE_KEY = "studio404-stage-bg";

export function saveStageBackground(id: StageBackgroundId): void {
  try { window.localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
}

export function getBackgroundSpec(id: StageBackgroundId): StageBackgroundSpec {
  return STAGE_BACKGROUNDS.find((b) => b.id === id) ?? STAGE_BACKGROUNDS[0]!;
}

export type StageBackgroundHandle = AnimatedBackdropHandle;

function addOverlayPlane(
  group: THREE.Group, loader: THREE.TextureLoader, disposables: { dispose: () => void }[], url: string,
  opts: { w: number; h: number; y: number; z: number; repeatX: number; tint?: string },
): void {
  const tex = loader.load(url); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(opts.repeatX, 1);
  const geo = new THREE.PlaneGeometry(opts.w, opts.h);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: opts.tint ?? "#ffffff", transparent: true, alphaTest: 0.25 });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set(0, opts.y, opts.z);
  disposables.push(tex, geo, mat); group.add(mesh);
}

function buildPointsCloud(
  count: number, zMin: number, zSpan: number, sizeRange: readonly [number, number],
  spriteTex: THREE.Texture, colors: readonly string[], speed: number, driftY: number,
): { points: THREE.Points; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial } {
  const pos = new Float32Array(count * 3), phase = new Float32Array(count);
  const size = new Float32Array(count), col = new Float32Array(count * 3);
  const palette = colors.map((c) => new THREE.Color(c));
  for (let i = 0; i < count; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    pos[i * 3] = (h(12.9898) - 0.5) * 20; pos[i * 3 + 1] = 0.25 + h(78.233) * 3.1;
    pos[i * 3 + 2] = zMin + h(39.425) * zSpan; phase[i] = h(54.123);
    const tier = i % 3 === 0 ? 1 : i % 3 === 1 ? 0.6 : 0.35;
    size[i] = sizeRange[0] + tier * (sizeRange[1] - sizeRange[0]);
    const c = palette[i % palette.length]!;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    vertexShader: MOTE_POINTS_VERT, fragmentShader: MOTE_POINTS_FRAG,
    uniforms: { uTime: { value: 0 }, uRms: { value: 0 }, uSpeed: { value: speed }, uDriftY: { value: driftY }, uSprite: { value: spriteTex } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return { points: new THREE.Points(geo, mat), geo, mat };
}

function createSunsetSky(loader: THREE.TextureLoader): StageBackgroundHandle {
  const group = new THREE.Group(), disposables: { dispose: () => void }[] = [];
  const sky = new Sky(); sky.scale.setScalar(260);
  const u = sky.material.uniforms;
  // Note: Three r188 deprecates `turbidity`; tune `mieCoefficient` + `rayleigh` directly.
  u["rayleigh"]!.value = 2.2; u["mieCoefficient"]!.value = 0.011; u["mieDirectionalG"]!.value = 0.78;
  u["showSunDisc"]!.value = 0; u["cloudCoverage"]!.value = 0.46; u["cloudDensity"]!.value = 0.52;
  u["cloudElevation"]!.value = 0.46; u["cloudSpeed"]!.value = 0.00018;
  u["sunPosition"]!.value.copy(new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(87.4), THREE.MathUtils.degToRad(152)));
  group.add(sky);
  addOverlayPlane(group, loader, disposables, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.1, y: 1.05, z: -2.28, repeatX: 2.2, tint: "#7a5258" });
  return {
    group,
    update(elapsedSec, rms, ctx) {
      const pulse = ctx.active ? Math.pow(0.5 + 0.5 * Math.cos(ctx.beat * Math.PI * 2), 2) : 0;
      u["time"]!.value = elapsedSec;
      u["mieCoefficient"]!.value = 0.011 + rms * 0.006 + pulse * 0.004;
      u["rayleigh"]!.value = 2.2 + rms * 0.3;
    },
    dispose() { sky.dispose(); for (const d of disposables) d.dispose(); },
  };
}

function createShaderScene(
  frag: string,
  extra?: (group: THREE.Group, disposables: { dispose: () => void }[]) => ((t: number, rms: number) => void) | void,
): StageBackgroundHandle {
  const group = new THREE.Group(), disposables: { dispose: () => void }[] = [];
  const geo = new THREE.PlaneGeometry(38, 7.6);
  const mat = new THREE.ShaderMaterial({ vertexShader: SHARED_PLANE_VERT, fragmentShader: frag, uniforms: { uTime: { value: 0 }, uRms: { value: 0 }, uBeat: { value: 0 } }, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set(0, 3.2, -2.52);
  disposables.push(geo, mat); group.add(mesh);
  const extraTick = extra?.(group, disposables);
  return {
    group,
    update(elapsedSec, rms, ctx) {
      mat.uniforms["uTime"]!.value = elapsedSec;
      mat.uniforms["uRms"]!.value = rms;
      mat.uniforms["uBeat"]!.value = ctx.beat;
      extraTick?.(elapsedSec, rms);
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

function buildInnerBackground(loader: THREE.TextureLoader, grainTex: THREE.Texture, moteSprite: THREE.Texture, id: StageBackgroundId): StageBackgroundHandle | null {
  if (id === "velvet") return null;
  if (id === "cardboard-horse") return createCardboardHorseBackdrop(loader, grainTex);
  if (id === "found-attic") return createFoundAtticBackdrop(grainTex);
  if (id === "sunset") return createSunsetSky(loader);
  if (id === "aurora") return createShaderScene(AURORA_FRAG, (g, d) => { addOverlayPlane(g, loader, d, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.1, y: 1.0, z: -2.28, repeatX: 2.2, tint: "#3b566a" }); });
  if (id === "crt-wall") return createShaderScene(CRT_WALL_FRAG, (g, d) => {
    addOverlayPlane(g, loader, d, `${TEX}/crt-bezel-frame.png`, { w: 26, h: 2.6, y: 1.32, z: -2.3, repeatX: 5 });
  });
  if (id === "rain") return createShaderScene(RAIN_BOKEH_FRAG, (g, d) => {
    addOverlayPlane(g, loader, d, `${TEX}/skylight-mullion.png`, { w: 26.6, h: 3.1, y: 1.72, z: -2.26, repeatX: 8.5 });
    const sill = new THREE.Mesh(new THREE.BoxGeometry(28, 0.34, 0.16), new THREE.MeshStandardMaterial({ color: "#272d32", roughness: 0.92, metalness: 0 }));
    sill.position.set(0, 0.17, -2.22); d.push(sill.geometry, sill.material); g.add(sill);
  });
  return createShaderScene(STARLIGHT_NEBULA_FRAG, (g, d) => {
    addOverlayPlane(g, loader, d, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.0, y: 0.95, z: -2.28, repeatX: 2.2, tint: "#3c3258" });
    const stars = buildPointsCloud(260, -2.46, 0.1, [0.45, 1.55], moteSprite, ["#fff2d6", "#b8e4ff", "#ffd48c", "#d8c6ff"], 0.04, 0);
    d.push(stars.geo, stars.mat); g.add(stars.points);
    return (t, rms) => { stars.mat.uniforms["uTime"]!.value = t; stars.mat.uniforms["uRms"]!.value = rms; };
  });
}

export function mountStageBackground(
  scene: THREE.Scene, loader: THREE.TextureLoader, grainTex: THREE.Texture, moteSprite: THREE.Texture, id: StageBackgroundId,
): StageBackgroundHandle {
  const spec = getBackgroundSpec(id);
  const motes = buildPointsCloud(spec.moteCount, -1.8, 2.2, [0.9, 2.6], moteSprite, [spec.moteColor, "#ffffff"], spec.moteSpeed, spec.moteDriftY);
  const inner = buildInnerBackground(loader, grainTex, moteSprite, id);
  const group = new THREE.Group();
  if (inner) group.add(inner.group);
  group.add(motes.points); scene.add(group);
  return {
    group,
    riderMount: inner?.riderMount,
    getRiderPose: inner?.getRiderPose,
    getCameraCue: inner?.getCameraCue,
    update(elapsedSec, rms, ctx) {
      inner?.update(elapsedSec, rms, ctx);
      motes.mat.uniforms["uTime"]!.value = elapsedSec; motes.mat.uniforms["uRms"]!.value = rms;
    },
    dispose() { inner?.dispose(); motes.geo.dispose(); motes.mat.dispose(); },
  };
}
