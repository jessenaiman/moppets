import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

const Z_AXIS = new THREE.Vector3(0, 0, 1);

function makeWinterSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#2d3c66"); g.addColorStop(0.45, "#687ba8");
  g.addColorStop(0.78, "#c2b6ca"); g.addColorStop(1, "#efd8c5");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "rgba(255,244,222,0.55)";
  for (let i = 0; i < 42; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    ctx.beginPath(); ctx.arc(h(12.3) * 512, h(34.7) * 140, 0.8 + h(7.1) * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarnFrontTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 384;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 384);
  ctx.fillStyle = "#9d362c";
  ctx.beginPath(); ctx.moveTo(24, 384); ctx.lineTo(24, 146); ctx.lineTo(256, 24); ctx.lineTo(488, 146); ctx.lineTo(488, 384); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(58,18,16,0.34)"; ctx.lineWidth = 3;
  for (let x = 44; x < 488; x += 28) { ctx.beginPath(); ctx.moveTo(x, 140 - Math.max(0, 116 - Math.abs(x - 256) * 0.5)); ctx.lineTo(x, 384); ctx.stroke(); }
  ctx.strokeStyle = "#f2e7cf"; ctx.lineWidth = 10;
  ctx.strokeRect(184, 214, 144, 166);
  ctx.beginPath(); ctx.moveTo(184, 214); ctx.lineTo(328, 380); ctx.moveTo(328, 214); ctx.lineTo(184, 380); ctx.stroke();
  ctx.fillStyle = "#483540"; ctx.beginPath(); ctx.moveTo(6, 156); ctx.lineTo(256, 12); ctx.lineTo(506, 156); ctx.lineTo(492, 174); ctx.lineTo(256, 38); ctx.lineTo(20, 174); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#eef2f8"; ctx.beginPath(); ctx.moveTo(6, 156); ctx.lineTo(256, 12); ctx.lineTo(506, 156); ctx.lineTo(500, 140); ctx.lineTo(256, 0); ctx.lineTo(12, 140); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#e6b85e"; ctx.fillRect(216, 118, 80, 62);
  ctx.strokeStyle = "#f2e7cf"; ctx.lineWidth = 6; ctx.strokeRect(216, 118, 80, 62);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpruceTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 384;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 256, 384);
  ctx.fillStyle = "#5c3f2e"; ctx.fillRect(110, 310, 36, 74);
  const tiers = [[128, 16, 56, 118], [128, 76, 84, 198], [128, 146, 110, 278], [128, 210, 120, 326]] as const;
  for (const [cx, top, hw, bot] of tiers) {
    ctx.fillStyle = "#2d5648"; ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx + hw, bot); ctx.lineTo(cx - hw, bot); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e8eef6"; ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx + hw * 0.56, top + (bot - top) * 0.44); ctx.quadraticCurveTo(cx, top + (bot - top) * 0.32, cx - hw * 0.56, top + (bot - top) * 0.44); ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSnowDriftTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = "#ebf0f8"; ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(0, 68);
  ctx.quadraticCurveTo(110, 18, 220, 62); ctx.quadraticCurveTo(350, 10, 450, 54); ctx.lineTo(512, 42); ctx.lineTo(512, 128); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#c8d4e6"; ctx.lineWidth = 4; ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSlottedSpruce(reg: StageTextureRegistry, tex: THREE.Texture, w: number, h: number): THREE.Group {
  const pivot = new THREE.Group();
  for (const ry of [0, Math.PI / 2]) {
    const card = makeLayeredSlab(reg, tex, { width: w, height: h, color: "#edf2f7", alphaTest: 0.3, depth: 0.024 });
    card.position.y = h / 2; card.rotation.y = ry;
    pivot.add(card);
  }
  return pivot;
}

interface HingeItem { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; readonly swayX?: number; readonly swayZ?: number }

function buildBarnAndProps(
  g: THREE.Group, reg: StageTextureRegistry, grainTex: THREE.Texture, moteTex: THREE.Texture,
): { hinges: HingeItem[]; loftGlowMat: THREE.MeshBasicMaterial; lanternPivot: THREE.Group; lanternGlowMat: THREE.MeshBasicMaterial } {
  const hinges: HingeItem[] = [];
  const barnPivot = new THREE.Group(); barnPivot.position.set(0, 0, -2.55);
  const barnSlab = makeLayeredSlab(reg, reg.track(makeBarnFrontTex()), { width: 5.8, height: 4.35, color: "#f2e7d8", alphaTest: 0.25, depth: 0.05 });
  barnSlab.position.y = 2.17;
  const loftGlowMat = reg.track(new THREE.MeshBasicMaterial({ color: "#ffd078", transparent: true, opacity: 0.38, map: moteTex, blending: THREE.AdditiveBlending, depthWrite: false }));
  const loftGlow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.75, 1.35)), loftGlowMat);
  loftGlow.position.set(0, 2.66, 0.06);
  const cupola = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.66, 0.56, 0.44)), reg.track(makePaperMat({ color: "#e8b454", map: grainTex })));
  cupola.position.set(0, 4.18, 0.02);
  const cap = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.56, 0.38, 4)), reg.track(makePaperMat({ color: "#483540" })));
  cap.position.set(0, 4.62, 0.02); cap.rotation.y = Math.PI / 4;
  barnPivot.add(barnSlab, loftGlow, cupola, cap); g.add(barnPivot);
  hinges.push({ pivot: barnPivot, spring: new FlapSpring(0, 0.72, 0), delay: 0.06 });

  const driftTex = reg.track(makeSnowDriftTex());
  for (const [z, w, h, dly, col] of [[-2.95, 13.5, 1.45, 0.02, "#dce5f2"], [-1.78, 12.2, 0.78, 0.14, "#eff4fa"]] as const) {
    const p = new THREE.Group(); p.position.set(0, 0, z);
    const slab = makeLayeredSlab(reg, driftTex, { width: w, height: h, color: col, alphaTest: 0.25, depth: 0.028 });
    slab.position.y = h * 0.42; p.add(slab); g.add(p);
    hinges.push({ pivot: p, spring: new FlapSpring(0, 0.58, z), delay: dly });
  }
  const spruceTex = reg.track(makeSpruceTex());
  for (const [sx, sz, sw, sh, dly] of [[-4.1, -2.15, 1.75, 2.9, 0.1], [-5.4, -2.6, 2.1, 3.55, 0.16], [4.1, -2.15, 1.85, 3.05, 0.12], [5.45, -2.55, 2.1, 3.5, 0.18]] as const) {
    const t = buildSlottedSpruce(reg, spruceTex, sw, sh); t.position.set(sx, 0, sz); g.add(t);
    hinges.push({ pivot: t, spring: new FlapSpring(0, 0.62, sx * 0.1), delay: dly, swayX: sx, swayZ: sz });
  }
  // Stacked golden hay bales + split-rail fence.
  const hayMat = reg.track(makePaperMat({ color: "#d8a445", map: grainTex }));
  const fenceMat = reg.track(makePaperMat({ color: edgeColorFor("#8b5a34") }));
  for (const bx of [-3.35, 3.35]) {
    const bale = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.86, 0.46, 0.5)), hayMat);
    bale.position.set(bx, 0.23, -1.62); bale.castShadow = true; bale.receiveShadow = true; g.add(bale);
  }
  const fencePivot = new THREE.Group(); fencePivot.position.set(0, 0, -1.92);
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.1, 0.72, 0.08)), fenceMat);
      post.position.set(side * (2.9 + i * 1.15), 0.36, 0); fencePivot.add(post);
    }
    const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(2.6, 0.07, 0.05)), fenceMat);
    rail.position.set(side * 4.05, 0.52, 0); fencePivot.add(rail);
  }
  g.add(fencePivot); hinges.push({ pivot: fencePivot, spring: new FlapSpring(0, 0.5, 0.2), delay: 0.2 });

  const lanternPivot = new THREE.Group(); lanternPivot.position.set(0, 3.51, -1.65);
  lanternPivot.add(new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.014, 0.014, 0.44, 6)), fenceMat));
  const lanternGlowMat = reg.track(new THREE.MeshBasicMaterial({ color: "#ffd884", map: moteTex, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  const cage = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.16, 0.24, 0.16)), reg.track(makePaperMat({ color: "#3d3336" })));
  cage.position.y = -0.26;
  const glow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(0.85, 0.85)), lanternGlowMat);
  glow.position.set(0, -0.26, 0.1);
  lanternPivot.add(cage, glow); g.add(lanternPivot);
  return { hinges, loftGlowMat, lanternPivot, lanternGlowMat };
}

function buildPaperSnow(g: THREE.Group, reg: StageTextureRegistry): { meshes: THREE.Mesh[]; seeds: number[] } {
  const geo = reg.track(new THREE.CircleGeometry(0.058, 6));
  const mat = reg.track(makePaperMat({ color: "#f6f8fc", side: THREE.DoubleSide }));
  const meshes: THREE.Mesh[] = []; const seeds: number[] = [];
  for (let i = 0; i < 28; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    const m = new THREE.Mesh(geo, mat);
    m.position.set((h(12.7) - 0.5) * 11, 0.4 + h(45.3) * 3.8, -1.5 + h(78.9) * 2.2);
    m.scale.setScalar(0.55 + h(9.1) * 0.65); g.add(m); meshes.push(m); seeds.push(h(23.1));
  }
  return { meshes, seeds };
}

function winterCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.48 };
}

/** Bespoke Winter Barn papercraft backdrop with slotted-cross spruces, lantern sway, and non-additive paper snow. */
export function createWinterBarnBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeWinterSkyTex()) })));
  sky.position.set(0, 3.3, -4.2);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#dce4f0", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);
  const { hinges, loftGlowMat, lanternPivot, lanternGlowMat } = buildBarnAndProps(group, reg, grainTex, moteTex);
  const snow = buildPaperSnow(group, reg);
  const swayQuat = new THREE.Quaternion();
  let age = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, h.swayZ ?? 0, 1.2, h.swayX * 0.3);
      }
      const pulse = ctx.active ? Math.pow(0.5 + 0.5 * Math.cos(ctx.beat * Math.PI * 2), 3) : 0.2;
      loftGlowMat.opacity = 0.28 + rms * 0.26 + pulse * 0.14;
      lanternGlowMat.opacity = 0.55 + rms * 0.28 + pulse * 0.12;
      swayQuat.setFromAxisAngle(Z_AXIS, windSway(elapsedSec, 0, -1.65, 3.4, 0.4));
      lanternPivot.quaternion.copy(swayQuat);
      snow.meshes.forEach((m, i) => {
        const s = snow.seeds[i]!;
        m.position.y = 4.2 - (((elapsedSec * (0.28 + s * 0.22) + s * 4.2) % 4.1));
        m.position.x += Math.sin(elapsedSec * 1.1 + s * 9) * dt * 0.18;
        m.rotation.z = elapsedSec * (0.7 + s * 0.9);
      });
    },
    getCameraCue: winterCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
