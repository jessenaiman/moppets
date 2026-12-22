import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makeFrostSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#3d5e8a"); g.addColorStop(0.55, "#7ea2c8"); g.addColorStop(1, "#f2ddc6");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[92, 68, 22], [118, 56, 26], [148, 68, 18], [360, 60, 22], [386, 48, 28], [414, 60, 19]] as const) {
    ctx.fillStyle = "#f4f6fa"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSnowHillsTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 176;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 176);
  ctx.fillStyle = "#e8eff6"; ctx.beginPath(); ctx.moveTo(0, 176); ctx.lineTo(0, 96);
  ctx.quadraticCurveTo(130, 18, 256, 78); ctx.quadraticCurveTo(382, 22, 512, 86); ctx.lineTo(512, 176); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#b8cce0"; ctx.setLineDash([12, 8]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 108); ctx.quadraticCurveTo(130, 30, 256, 90); ctx.quadraticCurveTo(382, 34, 512, 98); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFurrowsAndBales(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const soil = reg.track(makePaperMat({ color: "#5e4634", map: grainTex }));
  const frost = reg.track(makePaperMat({ color: "#e8eff6" }));
  const hay = reg.track(makePaperMat({ color: "#d8b454", map: grainTex }));
  for (let i = 0; i < 6; i++) {
    const x = 0.55 + i * 0.72;
    const fg = new THREE.Group(); fg.position.set(x, 0.08, -2.05); fg.rotation.y = -0.22;
    const ridge = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.22, 0.22, 1.75, 10)), soil);
    ridge.rotation.x = Math.PI / 2;
    const cap = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.17, 0.17, 1.68, 10)), frost);
    cap.rotation.x = Math.PI / 2; cap.scale.set(1, 1, 0.32); cap.position.y = 0.21;
    fg.add(ridge, cap); g.add(fg);
  }
  for (const [bx, bz, ry] of [[-3.35, -2.15, 0.35], [-1.95, -2.45, -0.25], [-2.7, -1.55, 0.12]] as const) {
    const bg = new THREE.Group(); bg.position.set(bx, 0.44, bz); bg.rotation.y = ry;
    const bale = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.46, 0.46, 0.62, 12)), hay);
    bale.rotation.z = Math.PI / 2;
    const snowCap = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.38, 12, 8)), frost);
    snowCap.scale.set(0.95, 0.28, 1.0); snowCap.position.y = 0.41;
    bg.add(bale, snowCap); g.add(bg);
  }
  return g;
}

function buildFrostFence(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const edge = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  const snow = reg.track(makePaperMat({ color: "#f2f6fa" }));
  for (let i = 0; i < 9; i++) {
    const px = -4.8 + i * 1.2;
    const pz = -2.55 + Math.sin(i * 0.45) * 0.3;
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.14, 0.96, 0.14)), cedar); post.position.set(px, 0.48, pz);
    const cap = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.1, 8, 6)), snow); cap.position.set(px, 1.0, pz);
    g.add(post, cap);
    if (i < 8) {
      const nx = -4.8 + (i + 1) * 1.2; const nz = -2.55 + Math.sin((i + 1) * 0.45) * 0.3;
      const len = Math.hypot(nx - px, nz - pz) + 0.06; const yaw = -Math.atan2(nz - pz, nx - px);
      for (const ry of [0.34, 0.72]) {
        const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(len, 0.1, 0.08)), edge);
        rail.position.set((px + nx) / 2, ry, (pz + nz) / 2); rail.rotation.y = yaw; g.add(rail);
      }
    }
  }
  return g;
}

function frostCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.48 };
}

/** Bespoke FARM-07 Frosty Fields & Furrows papercraft backdrop (frosted round hay bales, diagonal furrows & 96 cm snow-capped fence). */
export function createFrostyFieldsBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeFrostSkyTex()) })));
  sky.position.set(0, 3.3, -4.4);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#dbe6f0", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: { pivot: THREE.Group; spring: FlapSpring; delay: number; swayX?: number }[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.55);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeSnowHillsTex()), { width: 15.8, height: 2.9, color: "#f8fafc", alphaTest: 0.25, depth: 0.05 });
  hillSlab.position.y = 1.3; hillP.add(hillSlab); group.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const fence = buildFrostFence(reg, grainTex); group.add(fence);
  hinges.push({ pivot: fence, spring: new FlapSpring(0, 0.72, 0.1), delay: 0.08 });
  const field = buildFurrowsAndBales(reg, grainTex); group.add(field);
  hinges.push({ pivot: field, spring: new FlapSpring(0, 0.68, 0.16), delay: 0.12 });

  const glints: THREE.MeshBasicMaterial[] = [];
  const gGeo = reg.track(new THREE.PlaneGeometry(0.18, 0.18));
  for (let i = 0; i < 14; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 2) * k) * 43758.5453) % 1;
    const mat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#eef6ff", transparent: true, opacity: 0.45, depthWrite: false }));
    const m = new THREE.Mesh(gGeo, mat);
    m.position.set((h(14.1) - 0.5) * 9.5, 0.4 + h(27.3) * 2.6, -1.8 + h(61.9) * 1.8);
    group.add(m); glints.push(mat);
  }
  let age = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, -1.5, 1.5, h.swayX * 0.2);
      }
      glints.forEach((mat, i) => { mat.opacity = 0.25 + 0.4 * (0.5 + 0.5 * Math.sin(elapsedSec * (1.8 + i * 0.13) + i)) + rms * 0.12; });
    },
    getCameraCue: frostCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
