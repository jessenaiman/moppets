import * as THREE from "three";
import { clampDt, FlapSpring, makePaperMat } from "./paperCraft.ts";

export type StageBackgroundId =
  | "velvet" | "sunset" | "aurora" | "crt-wall" | "rain" | "starlight"
  | "cardboard-horse" | "found-attic" | "winter-barn" | "baking-cottage" | "club-workshop" | "duck-pond"
  | "pig-pen" | "farm-school" | "oak-pasture" | "farmhouse-porch" | "bell-pavilion"
  | "horse-corral" | "frosty-fields";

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
  { id: "pig-pen", label: "Pig Pen", bgColor: "#2e241b", fogColor: "#403125", hemiSky: "#f4e6d0", hemiGround: "#594330", hemiIntensity: 0.86, rimColor: "#ffcf94", rimIntensity: 0.7, shadowTint: "#2f1e14", wingTint: "#72523a", moteColor: "#ffe4b2", moteCount: 38, moteSpeed: 0.22, moteDriftY: 0.05, paperScraps: ["#e6c87a", "#b5743b"] },
  { id: "farm-school", label: "Farm School", bgColor: "#24303a", fogColor: "#324452", hemiSky: "#e6f0fa", hemiGround: "#5c4d3a", hemiIntensity: 0.88, rimColor: "#ffd292", rimIntensity: 0.72, shadowTint: "#222e3c", wingTint: "#7d3e34", moteColor: "#ffebc2", moteCount: 40, moteSpeed: 0.2, moteDriftY: 0.06, paperScraps: ["#f7f2e8", "#9e3b2b", "#e8b83a"] },
  { id: "oak-pasture", label: "Oak Pasture", bgColor: "#22301f", fogColor: "#30422b", hemiSky: "#e8f2dc", hemiGround: "#52683a", hemiIntensity: 0.88, rimColor: "#ffdd9c", rimIntensity: 0.72, shadowTint: "#1e2e1a", wingTint: "#5a6e44", moteColor: "#fff0ba", moteCount: 42, moteSpeed: 0.22, moteDriftY: 0.06, paperScraps: ["#f6f2e8", "#88ab52"] },
  { id: "farmhouse-porch", label: "Farmhouse Porch", bgColor: "#281e16", fogColor: "#382a1e", hemiSky: "#e4eef6", hemiGround: "#5c4630", hemiIntensity: 0.86, rimColor: "#ffcb88", rimIntensity: 0.74, shadowTint: "#241a12", wingTint: "#7a5236", moteColor: "#ffe4b2", moteCount: 38, moteSpeed: 0.2, moteDriftY: 0.08, paperScraps: ["#f4efe6", "#b8362a"] },
  { id: "bell-pavilion", label: "Bell Pavilion", bgColor: "#1f2a36", fogColor: "#2c3a48", hemiSky: "#e8eff6", hemiGround: "#566842", hemiIntensity: 0.88, rimColor: "#ffd898", rimIntensity: 0.76, shadowTint: "#1e2634", wingTint: "#744438", moteColor: "#fff2cc", moteCount: 46, moteSpeed: 0.26, moteDriftY: 0.05, paperScraps: ["#f7f2e8", "#c99c4a"] },
  { id: "horse-corral", label: "Horse Corral", bgColor: "#28211a", fogColor: "#3a3024", hemiSky: "#e8f0f6", hemiGround: "#6e5a3e", hemiIntensity: 0.86, rimColor: "#ffd292", rimIntensity: 0.72, shadowTint: "#281e14", wingTint: "#7d4a36", moteColor: "#ffe4b2", moteCount: 38, moteSpeed: 0.2, moteDriftY: 0.05, paperScraps: ["#ccb080", "#9e3b2b"] },
  { id: "frosty-fields", label: "Frosty Fields", bgColor: "#1f2b3d", fogColor: "#2e3f56", hemiSky: "#e6eef8", hemiGround: "#68788a", hemiIntensity: 0.82, rimColor: "#ffd8aa", rimIntensity: 0.78, shadowTint: "#2c3858", wingTint: "#6e7a8c", moteColor: "#f0f6ff", moteCount: 54, moteSpeed: 0.26, moteDriftY: -0.24, paperScraps: ["#eef4fa", "#d8b454"] },
];

const STORAGE_KEY = "studio404-stage-bg";

export function saveStageBackground(id: StageBackgroundId): void {
  try { window.localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
}

export function getBackgroundSpec(id: StageBackgroundId): StageBackgroundSpec {
  return STAGE_BACKGROUNDS.find((b) => b.id === id) ?? STAGE_BACKGROUNDS[0]!;
}

export interface HingedPlane {
  readonly pivot: THREE.Group;
  readonly spring: FlapSpring;
  delay: number;
}

export function addHingedOverlayPlane(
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
  hinges.push({ pivot, spring: new FlapSpring(0, 0.42, hinges.length * 0.35), delay: opts.delay ?? hinges.length * 0.08 });
  disposables.push(tex, geo, mat); group.add(pivot);
}

export function tickHinges(hinges: readonly HingedPlane[], rawDt: number): void {
  const dt = clampDt(rawDt);
  for (const h of hinges) {
    if (h.delay > 0) { h.delay = Math.max(0, h.delay - dt); continue; }
    h.spring.set(1);
    const p = h.spring.step(dt);
    h.pivot.rotation.x = (-Math.PI / 2 + 0.01) * (1 - p);
  }
}
