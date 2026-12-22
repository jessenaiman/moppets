import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { createBakingCottageBackdrop } from "./bakingCottageBg.ts";
import { createBellPavilionBackdrop } from "./bellPavilionBg.ts";
import { createCardboardHorseBackdrop, type AnimatedBackdropHandle } from "./cardboardHorseBg.ts";
import { createClubWorkshopBackdrop } from "./clubWorkshopBg.ts";
import { createDuckPondBackdrop } from "./duckPondBg.ts";
import { createFarmhousePorchBackdrop } from "./farmhousePorchBg.ts";
import { createFarmSchoolBackdrop } from "./farmSchoolBg.ts";
import { createFoundAtticBackdrop } from "./foundAtticBg.ts";
import { createFrostyFieldsBackdrop } from "./frostyFieldsBg.ts";
import { createHorseCorralBackdrop } from "./horseCorralBg.ts";
import { createOakPastureBackdrop } from "./oakPastureBg.ts";
import { makePaperMat } from "./paperCraft.ts";
import { createPigPenBackdrop } from "./pigPenBg.ts";
import { addHingedOverlayPlane, getBackgroundSpec, STAGE_BACKGROUNDS, saveStageBackground, tickHinges, type HingedPlane, type StageBackgroundId } from "./stageBackdropSpecs.ts";
import { MOTE_POINTS_FRAG, MOTE_POINTS_VERT, SHARED_PLANE_VERT } from "./stageParticleShaders.ts";
import { AURORA_FRAG, CRT_WALL_FRAG, RAIN_BOKEH_FRAG, STARLIGHT_NEBULA_FRAG } from "./stageShaders.ts";
import { createWinterBarnBackdrop } from "./winterBarnBg.ts";

export { getBackgroundSpec, STAGE_BACKGROUNDS, saveStageBackground, type StageBackgroundId };

const TEX = "/stage-assets/textures";

export type StageBackgroundHandle = AnimatedBackdropHandle;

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
  if (id === "pig-pen") return createPigPenBackdrop(grainTex, moteSprite);
  if (id === "farm-school") return createFarmSchoolBackdrop(grainTex, moteSprite);
  if (id === "oak-pasture") return createOakPastureBackdrop(grainTex, moteSprite);
  if (id === "farmhouse-porch") return createFarmhousePorchBackdrop(grainTex, moteSprite);
  if (id === "bell-pavilion") return createBellPavilionBackdrop(grainTex, moteSprite);
  if (id === "horse-corral") return createHorseCorralBackdrop(grainTex, moteSprite);
  if (id === "frosty-fields") return createFrostyFieldsBackdrop(grainTex, moteSprite);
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
