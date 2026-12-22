import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makeCorralSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#4f84b6"); g.addColorStop(0.56, "#74a8d6"); g.addColorStop(1, "#f0dfc4");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[86, 62, 22], [112, 50, 26], [140, 62, 18], [386, 64, 22], [412, 52, 26]] as const) {
    ctx.fillStyle = "#f7f2e8"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePineTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 140; c.height = 220;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 140, 220);
  ctx.fillStyle = "#5c3d28"; ctx.fillRect(58, 168, 24, 52);
  for (const [y, hw, col] of [[180, 60, "#2c5036"], [132, 48, "#366242"], [86, 36, "#42744e"]] as const) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(70, y - 78); ctx.lineTo(70 - hw, y); ctx.lineTo(70 + hw, y); ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildThreeStallStable(reg: StageTextureRegistry, grainTex: THREE.Texture, moteTex: THREE.Texture): { group: THREE.Group; lanterns: THREE.MeshBasicMaterial[] } {
  const g = new THREE.Group(); g.position.set(1.15, 0, -2.65); g.rotation.y = -0.14;
  const red = reg.track(makePaperMat({ color: "#9e3b2b", map: grainTex }));
  const roof = reg.track(makePaperMat({ color: "#6b4431", map: grainTex }));
  const dark = reg.track(makePaperMat({ color: "#342014" }));
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const back = new THREE.Mesh(reg.track(new THREE.BoxGeometry(5.2, 2.35, 0.22)), red); back.position.set(0, 1.175, -0.78);
  const cavity = new THREE.Mesh(reg.track(new THREE.BoxGeometry(4.9, 2.15, 0.14)), dark); cavity.position.set(0, 1.075, -0.62);
  const rSlope = new THREE.Mesh(reg.track(new THREE.BoxGeometry(5.75, 0.2, 1.85)), roof); rSlope.position.set(0, 2.58, 0.08); rSlope.rotation.x = 0.24;
  g.add(back, cavity, rSlope);

  const lanterns: THREE.MeshBasicMaterial[] = [];
  for (const sx of [-2.48, -0.82, 0.82, 2.48]) {
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.16, 2.35, 0.16)), cedar); post.position.set(sx, 1.175, 0.72);
    const side = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.14, 2.1, 1.4)), cedar); side.position.set(sx, 1.05, 0);
    g.add(post, side);
    if (sx < 2.0) {
      const gate = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.48, 0.92, 0.09)), cedar);
      gate.position.set(sx + 0.82, 0.46, 0.72); g.add(gate);
      const lMat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffd284", transparent: true, opacity: 0.42, depthWrite: false }));
      const bulb = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.18, 0.24, 0.18)), reg.track(new THREE.MeshBasicMaterial({ color: "#e9ac4e" })));
      bulb.position.set(sx + 0.82, 1.98, 0.78);
      const halo = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.1, 1.0)), lMat);
      halo.position.set(sx + 0.82, 1.95, 0.88);
      g.add(bulb, halo); lanterns.push(lMat);
    }
  }
  return { group: g, lanterns };
}

function buildCorralArc(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const edge = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = -0.85 * Math.PI + (i / (n - 1)) * (0.48 * Math.PI);
    const x = -0.6 + Math.cos(a) * 5.2, z = -1.6 + Math.sin(a) * 1.4;
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.15, 0.96, 0.15)), cedar); post.position.set(x, 0.48, z); g.add(post);
    if (i < n - 1) {
      const a2 = -0.85 * Math.PI + ((i + 1) / (n - 1)) * (0.48 * Math.PI);
      const x2 = -0.6 + Math.cos(a2) * 5.2, z2 = -1.6 + Math.sin(a2) * 1.4;
      const len = Math.hypot(x2 - x, z2 - z) + 0.06;
      const yaw = -Math.atan2(z2 - z, x2 - x);
      for (const ry of [0.34, 0.72]) {
        const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(len, 0.1, 0.08)), edge);
        rail.position.set((x + x2) / 2, ry, (z + z2) / 2); rail.rotation.y = yaw; g.add(rail);
      }
    }
  }
  return g;
}

function corralCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.48 };
}

/** Bespoke FARM-16 Horse Stable & Circular Sandy Corral papercraft backdrop (3-stall stable, warm stall lanterns & 96 cm fence). */
export function createHorseCorralBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeCorralSkyTex()) })));
  sky.position.set(0, 3.3, -4.4);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#ccb080", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: { pivot: THREE.Group; spring: FlapSpring; delay: number; swayX?: number }[] = [];
  const pineTex = reg.track(makePineTex());
  for (const [tx, tz, th, dly] of [[-4.7, -3.2, 3.2, 0.06], [4.9, -3.1, 3.4, 0.08]] as const) {
    const tp = new THREE.Group(); tp.position.set(tx, 0, tz);
    const slab = makeLayeredSlab(reg, pineTex, { width: th * 0.65, height: th, color: "#dce8da", alphaTest: 0.3, depth: 0.04 });
    slab.position.y = th / 2; tp.add(slab); group.add(tp);
    hinges.push({ pivot: tp, spring: new FlapSpring(0, 0.65, 0.1), delay: dly, swayX: tx });
  }
  const stable = buildThreeStallStable(reg, grainTex, moteTex); group.add(stable.group);
  hinges.push({ pivot: stable.group, spring: new FlapSpring(0, 0.72, 0.12), delay: 0.08 });
  const fence = buildCorralArc(reg, grainTex); group.add(fence);
  hinges.push({ pivot: fence, spring: new FlapSpring(0, 0.68, 0.18), delay: 0.14 });
  let age = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, -1.2, 1.2, h.swayX * 0.2);
      }
      stable.lanterns.forEach((m, i) => { m.opacity = 0.32 + Math.sin(elapsedSec * 2.8 + i * 1.4) * 0.08 + rms * 0.14; });
    },
    getCameraCue: corralCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
