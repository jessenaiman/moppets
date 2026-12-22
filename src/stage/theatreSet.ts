import * as THREE from "three";
import {
  getBackgroundSpec,
  mountStageBackground,
  type StageBackgroundHandle,
  type StageBackgroundId,
} from "./stageBackgrounds.ts";
import type { RideContext } from "./cardboardHorseBg.ts";
import { makePaperMat, PAPER_LIGHT } from "./paperCraft.ts";
import { buildProsceniumMotion } from "./stagePropsMotion.ts";
import { type StageTextureRegistry } from "./stageTextures.ts";

export interface TheatreStageHandle {
  readonly tick: (elapsedSec: number, rms: number, ctx: RideContext) => void;
  readonly setBackground: (id: StageBackgroundId) => string;
  readonly getActiveBg: () => StageBackgroundHandle | null;
  readonly dispose: () => void;
}

interface CutoutOpts {
  x: number; y: number; z: number; width: number; height: number;
  rotX?: number; rotY?: number; rotZ?: number; alphaTest?: number;
  transparent?: boolean; depthWrite?: boolean; tint?: string;
  emissive?: string; emissiveIntensity?: number; receiveShadow?: boolean;
}

interface StageLights { readonly hemi: THREE.HemisphereLight; readonly rim: THREE.DirectionalLight; readonly frontFill: THREE.DirectionalLight; readonly footLights: readonly THREE.PointLight[] }

const WORLDS = "/worlds/studio-404";
const PBR = `${WORLDS}/pbr`;
const FULL_STAGE_BGS = new Set<StageBackgroundId>([
  "cardboard-horse", "found-attic", "winter-barn", "duck-pond", "baking-cottage", "club-workshop",
  "pig-pen", "farm-school", "oak-pasture", "farmhouse-porch", "bell-pavilion", "horse-corral", "frosty-fields",
]);
const TEX = "/stage-assets/textures";

function makePbrMat(reg: StageTextureRegistry, name: string, repeat: readonly [number, number], color: string, roughness: number, grainTex: THREE.Texture, normalStrength = 0.55, withRoughMap = true): THREE.MeshStandardMaterial {
  const roughProp = withRoughMap ? { roughnessMap: reg.loadData(`${PBR}/${name}_roughness_512.png`, repeat) } : {};
  return reg.track(
    new THREE.MeshStandardMaterial({
      map: reg.loadColor(`${PBR}/${name}_albedo_512.png`, undefined, repeat),
      normalMap: reg.loadData(`${PBR}/${name}_normal_512.png`, repeat),
      normalScale: new THREE.Vector2(normalStrength, normalStrength),
      bumpMap: grainTex,
      bumpScale: 0.012,
      ...roughProp,
      roughness,
      metalness: 0,
      color,
    }),
  );
}

function addCutoutProp(parent: THREE.Object3D, reg: StageTextureRegistry, url: string, opts: CutoutOpts): THREE.Mesh {
  const tex = reg.loadColor(url);
  const geo = reg.track(new THREE.PlaneGeometry(opts.width, opts.height));
  const mat = reg.track(
    makePaperMat({
      map: tex, color: opts.tint ?? "#eadfcc", alphaTest: opts.alphaTest ?? 0.34,
      transparent: opts.transparent ?? false, depthWrite: opts.depthWrite ?? true,
      emissive: opts.emissive, emissiveIntensity: opts.emissiveIntensity ?? 0, side: THREE.DoubleSide,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(opts.x, opts.y, opts.z);
  mesh.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0);
  mesh.castShadow = false;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  parent.add(mesh);
  return mesh;
}

function addShadowDecal(parent: THREE.Object3D, reg: StageTextureRegistry, shadowTex: THREE.Texture, x: number, z: number, scaleX: number, scaleZ: number, opacity = 0.48): THREE.MeshBasicMaterial {
  const geo = reg.track(new THREE.PlaneGeometry(scaleX, scaleZ));
  const mat = reg.track(new THREE.MeshBasicMaterial({ map: shadowTex, color: "#28150b", transparent: true, opacity, depthWrite: false }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.005, z); parent.add(mesh);
  return mat;
}

function setupLighting(scene: THREE.Scene): StageLights {
  // ~3:1 key-to-fill theatrical lighting so soft directional cast shadows read clearly on planks.
  const hemi = new THREE.HemisphereLight("#ffe6c2", "#422b1b", 0.68);
  const key = new THREE.DirectionalLight("#ffdfae", 2.95);
  key.position.set(4.5, 4.4, 3.8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 3.6, bottom: -2.6, near: 1.0, far: 15.0 });
  key.shadow.bias = -0.00018; key.shadow.normalBias = 0.025; key.shadow.radius = 2.8;

  const rim = new THREE.DirectionalLight("#a8c0e8", 0.56); rim.position.set(-5.2, 3.2, -3.4);
  const frontFill = new THREE.DirectionalLight("#ffe4c4", 0.38); frontFill.position.set(-0.6, 2.1, 5.2);
  const footL = new THREE.PointLight("#ffbd6e", 0.9, 8.0, 2); footL.position.set(-2.0, 0.34, 1.45);
  const footC = new THREE.PointLight("#ffc780", 1.05, 8.5, 2); footC.position.set(0, 0.36, 1.5);
  const footR = new THREE.PointLight("#ffbd6e", 0.9, 8.0, 2); footR.position.set(2.0, 0.34, 1.45);
  const fresnelL = new THREE.PointLight("#ffbe6b", 1.35, 9.5, 2); fresnelL.position.set(-3.8, 1.65, 0.15);
  const fresnelR = new THREE.PointLight("#ffbe6b", 1.35, 9.5, 2); fresnelR.position.set(3.8, 1.65, 0.15);

  scene.add(hemi, key, rim, frontFill, footL, footC, footR, fresnelL, fresnelR);
  return { hemi, rim, frontFill, footLights: [footL, footC, footR] };
}

function buildStageShell(
  proscenium: THREE.Group,
  velvetGroup: THREE.Group,
  reg: StageTextureRegistry,
  grainTex: THREE.Texture,
  wingX: number,
): THREE.MeshStandardMaterial {
  const floorMat = makePbrMat(reg, "scarred_hardwood_planks", [12, 3.2], "#d1b291", 0.94, grainTex, 0.52);
  const floor = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(36, 9.8)), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -0.1); floor.receiveShadow = true;
  const apron = new THREE.Mesh(reg.track(new THREE.BoxGeometry(38, 1.8, 0.16)), makePbrMat(reg, "booth_walnut_wainscot", [14, 1], "#62422c", 0.94, grainTex, 0.42, false));
  apron.position.set(0, -0.9, 1.44);
  const flyHeader = new THREE.Mesh(
    reg.track(new THREE.PlaneGeometry(38, 5.2)),
    makePbrMat(reg, "crimson_stage_velvet", [12, 1.4], "#6b3835", 0.97, grainTex, 0.52),
  );
  flyHeader.position.set(0, 5.95, -1.68);

  const backMat = makePbrMat(reg, "crimson_stage_velvet", [9.5, 1.5], "#dfbfb8", 0.97, grainTex, 0.72);
  const backWall = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(38, 7.2)), backMat);
  backWall.position.set(0, 3.55, -2.18); backWall.receiveShadow = true;

  const wainscotMat = makePbrMat(reg, "booth_walnut_wainscot", [16, 1], "#bf9670", 0.94, grainTex, 0.48, false);
  const wainscot = new THREE.Mesh(reg.track(new THREE.BoxGeometry(38, 0.52, 0.08)), wainscotMat);
  wainscot.position.set(0, 0.26, -2.14); wainscot.receiveShadow = true;
  velvetGroup.add(backWall, wainscot);

  const wingMat = makePbrMat(reg, "crimson_stage_velvet", [4.2, 1.3], "#d9b4ae", 0.97, grainTex, 0.65);
  const wingVelvetGeo = reg.track(new THREE.PlaneGeometry(15.0, 5.6));
  const outerL = new THREE.Mesh(wingVelvetGeo, wingMat); outerL.position.set(-(wingX + 7.7), 2.7, 0.42);
  const outerR = new THREE.Mesh(wingVelvetGeo, wingMat); outerR.position.set(wingX + 7.7, 2.7, 0.42);
  proscenium.add(floor, apron, flyHeader, outerL, outerR);
  return wingMat;
}

function buildDressing(
  scene: THREE.Object3D,
  velvetGroup: THREE.Group,
  reg: StageTextureRegistry,
  shadowTex: THREE.Texture,
  castCount: number,
): { shadowMats: THREE.MeshBasicMaterial[]; curtainMats: THREE.MeshLambertMaterial[] } {
  const wide = castCount >= 4;
  const wingX = wide ? 5.65 : 4.55, fresnelX = wide ? 4.6 : 3.35, wedgeX = wide ? 3.55 : 2.35;
  const caseX = wide ? -4.38 : -2.6, reelX = wide ? 4.35 : 2.6, standX = wide ? 3.85 : 1.75;

  const cL = addCutoutProp(scene, reg, `${WORLDS}/act01-curtain-left.webp`, { x: -wingX, y: 1.98, z: 0.48, width: 1.95, height: 3.96, tint: "#d9b4ae" });
  const cR = addCutoutProp(scene, reg, `${WORLDS}/act01-curtain-right.webp`, { x: wingX, y: 1.98, z: 0.48, width: 1.95, height: 3.96, tint: "#d9b4ae" });
  const shadowMats: THREE.MeshBasicMaterial[] = [];
  // Subtle low-key backstage wing props flanking the ~45% central proscenium opening across all backdrops.
  const propX = wingX + 1.85;
  const spk = addCutoutProp(scene, reg, `${TEX}/wing-speaker-stack.png`, { x: -propX, y: 1.05, z: 0.58, width: 1.4, height: 2.1, tint: "#c8bdb2" });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, -propX, 0.58, 1.55, 0.65, 0.52));
  const esl = addCutoutProp(scene, reg, `${TEX}/wing-cue-easel.png`, { x: propX, y: 1.05, z: 0.58, width: 1.4, height: 2.1, tint: "#c8bdb2" });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, propX, 0.58, 1.55, 0.65, 0.52));
  // Physical fly-rigged ON AIR truss box + taller continuous scallop valance bridging both wings on ALL backdrops.
  addCutoutProp(scene, reg, `${TEX}/on-air-rig.png`, { x: 0, y: 2.48, z: -1.72, width: 1.72, height: 0.86, alphaTest: 0.25, emissive: "#b82318", emissiveIntensity: 0.14 });
  const trimTex = reg.loadColor(`${TEX}/velvet-proscenium-trim.png`, undefined, [4.6, 1]);
  const trim = new THREE.Mesh(
    reg.track(new THREE.PlaneGeometry(25.8, 1.45)),
    reg.track(new THREE.MeshStandardMaterial({ map: trimTex, color: "#ead9c8", roughness: 0.96, metalness: 0, alphaTest: 0.28, side: THREE.DoubleSide })),
  );
  trim.position.set(0, 3.15, -1.62); scene.add(trim);
  for (const [gx, rotZ] of [[-1.78, 0.03], [1.78, -0.03]] as const) {
    addCutoutProp(velvetGroup, reg, `${WORLDS}/loc07-fairy-garland.webp`, { x: gx, y: 2.52, z: -1.86, width: 2.95, height: 0.56, rotZ, alphaTest: 0.06, transparent: true, depthWrite: false, emissive: "#ffb347", emissiveIntensity: 0.18 });
  }
  addCutoutProp(velvetGroup, reg, `${WORLDS}/loc07-road-cases.webp`, { x: caseX, y: 0.45, z: -1.48, width: 1.55, height: 0.9 });
  shadowMats.push(addShadowDecal(velvetGroup, reg, shadowTex, caseX, -1.45, 1.78, 0.68, 0.5));
  addCutoutProp(velvetGroup, reg, `${WORLDS}/loc02-reel-to-reel.webp`, { x: reelX, y: 0.42, z: -1.44, width: 0.85, height: 0.84 });
  shadowMats.push(addShadowDecal(velvetGroup, reg, shadowTex, reelX, -1.42, 0.95, 0.5, 0.48));
  addCutoutProp(velvetGroup, reg, `${WORLDS}/loc09-music-stand.webp`, { x: standX, y: 0.58, z: -0.78, width: 0.47, height: 1.16 });
  shadowMats.push(addShadowDecal(velvetGroup, reg, shadowTex, standX, -0.76, 0.48, 0.32, 0.42));
  addCutoutProp(scene, reg, `${WORLDS}/loc10-fresnel-left.webp`, { x: -fresnelX, y: 0.92, z: -0.35, width: 0.86, height: 1.84, rotY: 0.16, emissive: "#ffba5a", emissiveIntensity: 0.12 });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, -fresnelX, -0.34, 0.82, 0.42, 0.48));
  addCutoutProp(scene, reg, `${WORLDS}/loc10-fresnel-right.webp`, { x: fresnelX, y: 0.92, z: -0.35, width: 0.8, height: 1.86, rotY: -0.16, emissive: "#ffba5a", emissiveIntensity: 0.12 });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, fresnelX, -0.34, 0.82, 0.42, 0.48));
  for (const fx of [-2.0, 0, 2.0]) addCutoutProp(scene, reg, `${WORLDS}/act02-footlight-strip.webp`, { x: fx, y: 0.08, z: 1.24, width: 1.68, height: 0.2, rotX: -0.24, alphaTest: 0.22, emissive: "#ffae42", emissiveIntensity: 0.14 });
  addCutoutProp(scene, reg, `${WORLDS}/act02-wedge-left.webp`, { x: -wedgeX, y: 0.2, z: 0.92, width: 0.56, height: 0.44, rotX: -0.18 });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, -wedgeX, 0.94, 0.62, 0.36, 0.48));
  addCutoutProp(scene, reg, `${WORLDS}/act02-wedge-right.webp`, { x: wedgeX, y: 0.2, z: 0.92, width: 0.56, height: 0.44, rotX: -0.18 });
  shadowMats.push(addShadowDecal(scene, reg, shadowTex, wedgeX, 0.94, 0.62, 0.36, 0.48));
  return { shadowMats, curtainMats: [cL.material, cR.material, spk.material, esl.material] as THREE.MeshLambertMaterial[] };
}

export function buildTheatreStage(
  scene: THREE.Scene,
  loader: THREE.TextureLoader,
  reg: StageTextureRegistry,
  shadowTex: THREE.Texture,
  beamTex: THREE.Texture,
  castCount: number,
  initialBg: StageBackgroundId,
): TheatreStageHandle {
  const proscenium = new THREE.Group(), velvetGroup = new THREE.Group();
  proscenium.add(velvetGroup); scene.add(proscenium);
  const grainTex = reg.loadData(`${TEX}/paper-grain.png`, [13.7, 4.3]);
  const moteTex = reg.loadColor(`${TEX}/stage-dust-sprite.png`);
  const lights = setupLighting(scene);
  const wingMat = buildStageShell(proscenium, velvetGroup, reg, grainTex, castCount >= 4 ? 5.65 : 4.55);
  const { shadowMats, curtainMats } = buildDressing(proscenium, velvetGroup, reg, shadowTex, castCount);
  const propsMotion = buildProsceniumMotion(proscenium, velvetGroup, reg, beamTex, moteTex, castCount);
  const baseboardMat = reg.track(new THREE.MeshBasicMaterial({ map: shadowTex, color: "#28150b", transparent: true, opacity: 0.45, depthWrite: false }));
  const baseboard = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(18, 0.72)), baseboardMat);
  baseboard.rotation.x = -Math.PI / 2; baseboard.position.set(0, 0.008, -2.02); proscenium.add(baseboard);
  let activeBg: StageBackgroundHandle | null = null, currentId: StageBackgroundId | null = null;

  const clearBg = () => { if (!activeBg) return; scene.remove(activeBg.group); activeBg.dispose(); activeBg = null; };
  const setBackground = (id: StageBackgroundId): string => {
    const spec = getBackgroundSpec(id);
    if (currentId === id) return spec.shadowTint;
    currentId = id; clearBg();
    scene.background = new THREE.Color(spec.bgColor);
    scene.fog = new THREE.Fog(spec.fogColor, 18, 56);
    PAPER_LIGHT.leak.value.set(spec.shadowTint);
    lights.hemi.color.set(id === "sunset" ? "#b9bcd8" : spec.hemiSky); lights.hemi.groundColor.set(spec.hemiGround); lights.hemi.intensity = id === "sunset" ? 0.56 : spec.hemiIntensity;
    lights.rim.color.set(spec.rimColor); lights.rim.intensity = spec.rimIntensity;
    lights.frontFill.intensity = id === "sunset" ? 0.32 : id === "found-attic" ? 0.65 : 0.34;
    wingMat.color.set(spec.wingTint);
    for (const cm of curtainMats) cm.color.set(spec.wingTint);
    for (const sm of shadowMats) sm.color.set(spec.shadowTint);
    baseboardMat.color.set(spec.shadowTint);
    proscenium.visible = !FULL_STAGE_BGS.has(id);
    velvetGroup.visible = id === "velvet";
    activeBg = mountStageBackground(scene, loader, grainTex, moteTex, id);
    return spec.shadowTint;
  };
  setBackground(initialBg);

  return {
    tick(elapsedSec, rms, ctx) {
      lights.footLights.forEach((light, i) => {
        const wave = Math.sin(elapsedSec * 3.1 + i * 2.1) * 0.06 + Math.sin(elapsedSec * 7.3 + i) * 0.03;
        light.intensity = (i === 1 ? 1.05 : 0.9) + wave;
      });
      propsMotion.update(elapsedSec, ctx.dt, rms, ctx.beat, ctx.active);
      activeBg?.update(elapsedSec, rms, ctx);
    },
    setBackground,
    getActiveBg: () => activeBg,
    dispose() { clearBg(); scene.background = null; scene.fog = null; },
  };
}
