import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { createBakingCottageBackdrop } from "./bakingCottageBg.ts";
import { createCardboardHorseBackdrop, type AnimatedBackdropHandle } from "./cardboardHorseBg.ts";
import { createClubWorkshopBackdrop } from "./clubWorkshopBg.ts";
import { createDuckPondBackdrop } from "./duckPondBg.ts";
import { createFoundAtticBackdrop } from "./foundAtticBg.ts";
import { clampDt, FlapSpring, makePaperMat } from "./paperCraft.ts";
import { MOTE_POINTS_FRAG, MOTE_POINTS_VERT, SHARED_PLANE_VERT } from "./stageParticleShaders.ts";
import { AURORA_FRAG, CRT_WALL_FRAG, RAIN_BOKEH_FRAG, STARLIGHT_NEBULA_FRAG } from "./stageShaders.ts";
import { createWinterBarnBackdrop } from "./winterBarnBg.ts";

export type StageBackgroundId =
  | "velvet" | "sunset" | "aurora" | "crt-wall" | "rain" | "starlight"
  | "cardboard-horse" | "found-attic" | "winter-barn" | "baking-cottage" | "club-workshop" | "duck-pond";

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
  readonly paperScraps?: readonly string[];
}

export const STAGE_BACKGROUNDS: readonly StageBackgroundSpec[] = [
  { id: "velvet", label: "Velvet", bgColor: "#1a120d", fogColor: "#1a120d", hemiSky: "#ffe6c2", hemiGround: "#422b1b", hemiIntensity: 0.68, rimColor: "#a8c0e8", rimIntensity: 0.56, shadowTint: "#28150b", wingTint: "#d9b4ae", moteColor: "#ffdca8", moteCount: 55, moteSpeed: 0.25, moteDriftY: 0.08, paperScraps: ["#e8c892", "#b85c4a", "#f2e2c4"] },
  { id: "sunset", label: "Sunset", bgColor: "#2c1b18", fogColor: "#462922", hemiSky: "#b9bcd8", hemiGround: "#5a3d34", hemiIntensity: 0.62, rimColor: "#ffca90", rimIntensity: 0.96, shadowTint: "#2d1a26", wingTint: "#7c5244", moteColor: "#ffc985", moteCount: 45, moteSpeed: 0.3, moteDriftY: 0.09, paperScraps: ["#f0b47a", "#c96e5a", "#f5dcc0"] },
  { id: "aurora", label: "Aurora", bgColor: "#07101c", fogColor: "#091826", hemiSky: "#a6e6d6", hemiGround: "#1e2024", hemiIntensity: 0.56, rimColor: "#5ef2c8", rimIntensity: 0.85, shadowTint: "#0b242c", wingTint: "#2c464a", moteColor: "#8ef7dc", moteCount: 80, moteSpeed: 0.2, moteDriftY: -0.1 },
  { id: "crt-wall", label: "CRT Wall", bgColor: "#07130f", fogColor: "#091611", hemiSky: "#c4ebd6", hemiGround: "#26211b", hemiIntensity: 0.55, rimColor: "#58e0a4", rimIntensity: 0.72, shadowTint: "#0d2218", wingTint: "#2f4038", moteColor: "#6bf2b8", moteCount: 55, moteSpeed: 0.38, moteDriftY: 0.14 },
  { id: "rain", label: "Rain", bgColor: "#0c151d", fogColor: "#0f1c26", hemiSky: "#a8cfdc", hemiGround: "#2c241d", hemiIntensity: 0.58, rimColor: "#62c6da", rimIntensity: 0.78, shadowTint: "#10222e", wingTint: "#30404c", moteColor: "#b8e4f0", moteCount: 95, moteSpeed: 0.16, moteDriftY: -0.45 },
  { id: "starlight", label: "Starlight", bgColor: "#080712", fogColor: "#0c0a18", hemiSky: "#c8c0ef", hemiGround: "#241d1c", hemiIntensity: 0.54, rimColor: "#b49aff", rimIntensity: 0.78, shadowTint: "#161430", wingTint: "#3a2e52", moteColor: "#ffe6ba", moteCount: 90, moteSpeed: 0.18, moteDriftY: 0.05 },
  { id: "cardboard-horse", label: "Cardboard Horse", bgColor: "#331e2c", fogColor: "#482834", hemiSky: "#ffe4c0", hemiGround: "#3b5842", hemiIntensity: 0.86, rimColor: "#ffcb88", rimIntensity: 0.72, shadowTint: "#2d1a14", wingTint: "#6e423e", moteColor: "#ffe09a", moteCount: 40, moteSpeed: 0.28, moteDriftY: 0.08, paperScraps: ["#f2d89c", "#d98462", "#f6ebd4"] },
  { id: "found-attic", label: "Found Attic", bgColor: "#241913", fogColor: "#2b1e16", hemiSky: "#ffdfb4", hemiGround: "#4f3626", hemiIntensity: 0.88, rimColor: "#9eb4ea", rimIntensity: 0.68, shadowTint: "#281912", wingTint: "#6b4d3c", moteColor: "#ffdf9e", moteCount: 70, moteSpeed: 0.22, moteDriftY: 0.06 },
  { id: "winter-barn", label: "Winter Barn", bgColor: "#1d2738", fogColor: "#2a354b", hemiSky: "#dce6ff", hemiGround: "#5d687d", hemiIntensity: 0.82, rimColor: "#ffd099", rimIntensity: 0.78, shadowTint: "#2b3454", wingTint: "#7b4338", moteColor: "#eef4ff", moteCount: 48, moteSpeed: 0.24, moteDriftY: -0.26, paperScraps: ["#f4efe4", "#dce6f4"] },
  { id: "baking-cottage", label: "Baking Cottage", bgColor: "#2b1b14", fogColor: "#382219", hemiSky: "#ffe7c4", hemiGround: "#5c3b28", hemiIntensity: 0.84, rimColor: "#ffbe7a", rimIntensity: 0.72, shadowTint: "#321a12", wingTint: "#8c5342", moteColor: "#ffe7c2", moteCount: 42, moteSpeed: 0.2, moteDriftY: 0.16, paperScraps: ["#f7e8cb", "#e49d72"] },
  { id: "club-workshop", label: "Club Workshop", bgColor: "#111618", fogColor: "#161d20", hemiSky: "#c4e4d6", hemiGround: "#2e241d", hemiIntensity: 0.68, rimColor: "#5ef2b6", rimIntensity: 0.82, shadowTint: "#101f22", wingTint: "#3c423f", moteColor: "#7ff2c2", moteCount: 58, moteSpeed: 0.26, moteDriftY: 0.08 },
  { id: "duck-pond", label: "Duck Pond", bgColor: "#14262c", fogColor: "#1b333a", hemiSky: "#cfe8ea", hemiGround: "#29403c", hemiIntensity: 0.78, rimColor: "#9ee2e8", rimIntensity: 0.74, shadowTint: "#122d34", wingTint: "#3b5652", moteColor: "#f0e8a8", moteCount: 50, moteSpeed: 0.2, moteDriftY: 0.04, paperScraps: ["#f6cad4", "#e8ecc8"] },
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

interface HingedPlane {
  readonly pivot: THREE.Group;
  readonly spring: FlapSpring;
  delay: number;
}

function addHingedOverlayPlane(
  group: THREE.Group, loader: THREE.TextureLoader, disposables: { dispose: () => void }[], hinges: HingedPlane[],
  url: string, opts: { w: number; h: number; y: number; z: number; repeatX: number; tint?: string; delay?: number },
): void {
  const tex = loader.load(url); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(opts.repeatX, 1);
  const geo = new THREE.PlaneGeometry(opts.w, opts.h);
  const mat = makePaperMat({ map: tex, color: opts.tint ?? "#eadfcc", alphaTest: 0.25, side: THREE.DoubleSide });
  const pivot = new THREE.Group();
  const baseY = Math.max(0, opts.y - opts.h / 2);
  pivot.position.set(0, baseY, opts.z);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, opts.y - baseY, 0); mesh.receiveShadow = true;
  pivot.add(mesh);
  pivot.rotation.x = -Math.PI / 2 + 0.01;
  const spring = new FlapSpring(0, 0.42, hinges.length * 0.35);
  hinges.push({ pivot, spring, delay: opts.delay ?? hinges.length * 0.08 });
  disposables.push(tex, geo, mat); group.add(pivot);
}

function tickHinges(hinges: readonly HingedPlane[], rawDt: number): void {
  const dt = clampDt(rawDt);
  for (const h of hinges) {
    if (h.delay > 0) { h.delay = Math.max(0, h.delay - dt); continue; }
    h.spring.set(1);
    const p = h.spring.step(dt);
    h.pivot.rotation.x = (-Math.PI / 2 + 0.01) * (1 - p);
  }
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
    size[i] = sizeRange[0] + (i % 3 === 0 ? 1 : i % 3 === 1 ? 0.6 : 0.35) * (sizeRange[1] - sizeRange[0]);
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

function buildPaperScraps(colors: readonly string[], disposables: { dispose: () => void }[]): { group: THREE.Group; tick: (t: number) => void } {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.11, 0.08);
  disposables.push(geo);
  const items: { mesh: THREE.Mesh; x0: number; y0: number; z0: number; ph: number; sp: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const mat = makePaperMat({ color: colors[i % colors.length]!, side: THREE.DoubleSide });
    disposables.push(mat);
    const h = (k: number) => Math.abs(Math.sin((i + 3) * k) * 43758.5453) % 1;
    const mesh = new THREE.Mesh(geo, mat);
    const x0 = (h(11.3) - 0.5) * 9.5, y0 = 0.7 + h(27.9) * 2.8, z0 = -1.5 + h(43.1) * 1.9;
    mesh.position.set(x0, y0, z0); group.add(mesh);
    items.push({ mesh, x0, y0, z0, ph: h(91.7) * Math.PI * 2, sp: 0.35 + h(17.1) * 0.4 });
  }
  return {
    group,
    tick(t) {
      for (const it of items) {
        const cy = ((it.y0 - t * 0.16 * it.sp) % 3.2 + 3.2) % 3.2 + 0.3;
        it.mesh.position.set(it.x0 + Math.sin(t * 0.7 + it.ph) * 0.35, cy, it.z0);
        it.mesh.rotation.set(t * 0.9 + it.ph, t * 0.65 + it.ph * 0.7, Math.sin(t * 1.2 + it.ph) * 0.8);
      }
    },
  };
}

function createSunsetSky(loader: THREE.TextureLoader): StageBackgroundHandle {
  const group = new THREE.Group(), disposables: { dispose: () => void }[] = [], hinges: HingedPlane[] = [];
  const sky = new Sky(); sky.scale.setScalar(260);
  const u = sky.material.uniforms;
  u["rayleigh"]!.value = 2.2; u["mieCoefficient"]!.value = 0.011; u["mieDirectionalG"]!.value = 0.78;
  u["showSunDisc"]!.value = 0; u["cloudCoverage"]!.value = 0.46; u["cloudDensity"]!.value = 0.52;
  u["cloudElevation"]!.value = 0.46; u["cloudSpeed"]!.value = 0.00018;
  u["sunPosition"]!.value.copy(new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(87.4), THREE.MathUtils.degToRad(152)));
  group.add(sky);
  addHingedOverlayPlane(group, loader, disposables, hinges, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.1, y: 1.05, z: -2.28, repeatX: 2.2, tint: "#8c5c64" });
  return {
    group,
    update(elapsedSec, rms, ctx) {
      tickHinges(hinges, ctx.dt);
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
  extra?: (group: THREE.Group, disposables: { dispose: () => void }[], hinges: HingedPlane[]) => ((t: number, rms: number) => void) | void,
): StageBackgroundHandle {
  const group = new THREE.Group(), disposables: { dispose: () => void }[] = [], hinges: HingedPlane[] = [];
  const geo = new THREE.PlaneGeometry(38, 7.6);
  const mat = new THREE.ShaderMaterial({ vertexShader: SHARED_PLANE_VERT, fragmentShader: frag, uniforms: { uTime: { value: 0 }, uRms: { value: 0 }, uBeat: { value: 0 } }, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set(0, 3.2, -2.52);
  disposables.push(geo, mat); group.add(mesh);
  const extraTick = extra?.(group, disposables, hinges);
  return {
    group,
    update(elapsedSec, rms, ctx) {
      tickHinges(hinges, ctx.dt);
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
  if (id === "found-attic") return createFoundAtticBackdrop(grainTex, moteSprite);
  if (id === "winter-barn") return createWinterBarnBackdrop(grainTex, moteSprite);
  if (id === "baking-cottage") return createBakingCottageBackdrop(grainTex, moteSprite);
  if (id === "club-workshop") return createClubWorkshopBackdrop(grainTex, moteSprite);
  if (id === "duck-pond") return createDuckPondBackdrop(grainTex, moteSprite);
  if (id === "sunset") return createSunsetSky(loader);
  if (id === "aurora") return createShaderScene(AURORA_FRAG, (g, d, h) => { addHingedOverlayPlane(g, loader, d, h, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.1, y: 1.0, z: -2.28, repeatX: 2.2, tint: "#4a6c82" }); });
  if (id === "crt-wall") return createShaderScene(CRT_WALL_FRAG, (g, d, h) => { addHingedOverlayPlane(g, loader, d, h, `${TEX}/crt-bezel-frame.png`, { w: 26, h: 2.6, y: 1.32, z: -2.3, repeatX: 5 }); });
  if (id === "rain") return createShaderScene(RAIN_BOKEH_FRAG, (g, d, h) => {
    addHingedOverlayPlane(g, loader, d, h, `${TEX}/skylight-mullion.png`, { w: 26.6, h: 3.1, y: 1.72, z: -2.26, repeatX: 8.5 });
    const sill = new THREE.Mesh(new THREE.BoxGeometry(28, 0.34, 0.16), makePaperMat({ color: "#272d32" }));
    sill.position.set(0, 0.17, -2.22); d.push(sill.geometry, sill.material); g.add(sill);
  });
  return createShaderScene(STARLIGHT_NEBULA_FRAG, (g, d, h) => {
    addHingedOverlayPlane(g, loader, d, h, `${TEX}/cut-ridge-layers.png`, { w: 28, h: 3.0, y: 0.95, z: -2.28, repeatX: 2.2, tint: "#4b406e" });
    const stars = buildPointsCloud(260, -2.46, 0.1, [0.45, 1.55], moteSprite, ["#fff2d6", "#b8e4ff", "#ffd48c", "#d8c6ff"], 0.04, 0);
    d.push(stars.geo, stars.mat); g.add(stars.points);
    return (t, rms) => { stars.mat.uniforms["uTime"]!.value = t; stars.mat.uniforms["uRms"]!.value = rms; };
  });
}

export function mountStageBackground(
  scene: THREE.Scene, loader: THREE.TextureLoader, grainTex: THREE.Texture, moteSprite: THREE.Texture, id: StageBackgroundId,
): StageBackgroundHandle {
  const spec = getBackgroundSpec(id);
  const disposables: { dispose: () => void }[] = [];
  const motes = buildPointsCloud(spec.moteCount, -1.8, 2.2, [0.9, 2.6], moteSprite, [spec.moteColor, "#ffffff"], spec.moteSpeed, spec.moteDriftY);
  const scraps = spec.paperScraps?.length ? buildPaperScraps(spec.paperScraps, disposables) : null;
  const inner = buildInnerBackground(loader, grainTex, moteSprite, id);
  const group = new THREE.Group();
  if (inner) group.add(inner.group);
  if (scraps) group.add(scraps.group);
  group.add(motes.points); scene.add(group);
  return {
    group,
    riderMount: inner?.riderMount,
    getRiderPose: inner?.getRiderPose,
    getCameraCue: inner?.getCameraCue,
    update(elapsedSec, rms, ctx) {
      inner?.update(elapsedSec, rms, ctx);
      scraps?.tick(elapsedSec);
      motes.mat.uniforms["uTime"]!.value = elapsedSec; motes.mat.uniforms["uRms"]!.value = rms;
    },
    dispose() { inner?.dispose(); motes.geo.dispose(); motes.mat.dispose(); for (const d of disposables) d.dispose(); },
  };
}
