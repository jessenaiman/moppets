import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makeFeltSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5b8fbe"); g.addColorStop(0.58, "#74a8d6"); g.addColorStop(1, "#cfe1ee");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[88, 62, 22], [112, 54, 26], [138, 64, 19], [362, 56, 20], [386, 48, 28], [412, 58, 22]] as const) {
    ctx.fillStyle = "#f4efe4"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHillsTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 176;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 176);
  ctx.fillStyle = "#7a9e4e"; ctx.beginPath(); ctx.moveTo(0, 176); ctx.lineTo(0, 92);
  ctx.quadraticCurveTo(120, 18, 256, 76); ctx.quadraticCurveTo(392, 14, 512, 82); ctx.lineTo(512, 176); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#5c7a38"; ctx.setLineDash([10, 7]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 102); ctx.quadraticCurveTo(120, 28, 256, 86); ctx.quadraticCurveTo(392, 24, 512, 92); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGrassTuftTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = "#5e8640";
  for (const [bx, h, lean] of [[32, 84, -18], [58, 108, -4], [80, 96, 10], [100, 78, 22]] as const) {
    ctx.beginPath(); ctx.moveTo(bx - 11, 128); ctx.quadraticCurveTo(bx + lean * 0.5, 128 - h * 0.6, bx + lean, 128 - h);
    ctx.quadraticCurveTo(bx + lean * 0.5 + 11, 128 - h * 0.55, bx + 11, 128); ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildArcFence(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const edge = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  const postCount = 9;
  const radius = 5.4;
  for (let i = 0; i < postCount; i++) {
    const a = -0.82 * Math.PI + (i / (postCount - 1)) * (0.64 * Math.PI);
    const x = Math.cos(a) * radius, z = -2.2 + Math.sin(a) * 1.15;
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.16, 1.05, 0.16)), cedar);
    post.position.set(x, 0.525, z); g.add(post);
    if (i < postCount - 1) {
      const a2 = -0.82 * Math.PI + ((i + 1) / (postCount - 1)) * (0.64 * Math.PI);
      const x2 = Math.cos(a2) * radius, z2 = -2.2 + Math.sin(a2) * 1.15;
      const len = Math.hypot(x2 - x, z2 - z) + 0.08;
      const yaw = -Math.atan2(z2 - z, x2 - x);
      for (const ry of [0.38, 0.78]) {
        const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(len, 0.11, 0.08)), edge);
        rail.position.set((x + x2) / 2, ry, (z + z2) / 2); rail.rotation.y = yaw; g.add(rail);
      }
    }
  }
  return g;
}

function buildShelter(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group(); g.position.set(-2.95, 0, -2.15); g.rotation.y = 0.22;
  const cedar = reg.track(makePaperMat({ color: "#a46a3a", map: grainTex }));
  const roofMat = reg.track(makePaperMat({ color: "#9e3b2b", map: grainTex }));
  const darkMat = reg.track(makePaperMat({ color: "#3d2619" }));
  const hayMat = reg.track(makePaperMat({ color: "#d9b44a", map: grainTex }));
  const back = new THREE.Mesh(reg.track(new THREE.BoxGeometry(2.7, 1.65, 0.18)), cedar);
  back.position.set(0, 0.825, -0.58);
  const inner = new THREE.Mesh(reg.track(new THREE.BoxGeometry(2.5, 1.5, 0.12)), darkMat);
  inner.position.set(0, 0.75, -0.46);
  const sideL = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.18, 1.65, 1.25)), cedar);
  sideL.position.set(-1.26, 0.825, 0);
  const sideR = sideL.clone(); sideR.position.x = 1.26;
  const roof = new THREE.Mesh(reg.track(new THREE.BoxGeometry(3.15, 0.18, 1.68)), roofMat);
  roof.position.set(0, 1.88, 0.08); roof.rotation.x = 0.18;
  const hay = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.15, 0.56, 0.65)), hayMat);
  hay.position.set(-0.42, 0.28, -0.1);
  g.add(back, inner, sideL, sideR, roof, hay);
  return g;
}

function buildWaterTrough(reg: StageTextureRegistry, grainTex: THREE.Texture): { group: THREE.Group; waterMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group(); g.position.set(3.25, 0, -1.78);
  const wood = reg.track(makePaperMat({ color: "#8c5c36", map: grainTex }));
  const rim = reg.track(makePaperMat({ color: "#5e4128" }));
  const tub = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.68, 0.56, 0.52, 16)), wood);
  tub.position.y = 0.26;
  const band = new THREE.Mesh(reg.track(new THREE.TorusGeometry(0.63, 0.035, 6, 18)), rim);
  band.rotation.x = Math.PI / 2; band.position.y = 0.34;
  const waterMat = reg.track(new THREE.MeshStandardMaterial({ color: "#4aa6c9", roughness: 0.18, metalness: 0.06, emissive: "#1c546e", emissiveIntensity: 0.22 }));
  const water = new THREE.Mesh(reg.track(new THREE.CircleGeometry(0.66, 18)), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = 0.525;
  const collar = new THREE.Mesh(reg.track(new THREE.TorusGeometry(0.68, 0.045, 6, 18)), rim);
  collar.rotation.x = Math.PI / 2; collar.position.y = 0.52;
  g.rotation.x = 0.1;
  g.add(tub, band, collar, water);
  return { group: g, waterMat };
}

function buildMudWallow(reg: StageTextureRegistry): { group: THREE.Group; ripple: THREE.Mesh } {
  const g = new THREE.Group(); g.position.set(0.35, 0.02, -1.42);
  const mudRim = new THREE.Mesh(reg.track(new THREE.CircleGeometry(1.65, 18)), reg.track(makePaperMat({ color: "#6a472f", side: THREE.DoubleSide })));
  mudRim.rotation.x = -Math.PI / 2; mudRim.scale.set(1.45, 0.62, 1);
  const mudPool = new THREE.Mesh(reg.track(new THREE.CircleGeometry(1.32, 18)), reg.track(new THREE.MeshStandardMaterial({ color: "#4c2e1c", roughness: 0.28, metalness: 0.04 })));
  mudPool.rotation.x = -Math.PI / 2; mudPool.scale.set(1.42, 0.58, 1); mudPool.position.y = 0.02;
  const ripple = new THREE.Mesh(reg.track(new THREE.RingGeometry(0.45, 0.52, 18)), reg.track(new THREE.MeshBasicMaterial({ color: "#a47a5c", transparent: true, opacity: 0.42, side: THREE.DoubleSide })));
  ripple.rotation.x = -Math.PI / 2; ripple.scale.set(1.4, 0.56, 1); ripple.position.y = 0.035;
  g.add(mudRim, mudPool, ripple);
  return { group: g, ripple };
}

function pigPenCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.44 };
}

interface HingeEntry { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; readonly swayX?: number }

/** Bespoke FARM-15 Pig Pen & Mud Yard papercraft backdrop (circular 96 cm 2-rail fence, shelter, mud wallow & blue trough). */
export function createPigPenBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeFeltSkyTex()) })));
  sky.position.set(0, 3.3, -4.3);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#8c6945", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: HingeEntry[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.35);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeHillsTex()), { width: 14.8, height: 2.8, color: "#f6f0e4", alphaTest: 0.25, depth: 0.05 });
  hillSlab.position.y = 1.25; hillP.add(hillSlab); group.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const fence = buildArcFence(reg, grainTex); group.add(fence);
  hinges.push({ pivot: fence, spring: new FlapSpring(0, 0.72, 0.1), delay: 0.08 });
  const shelter = buildShelter(reg, grainTex); group.add(shelter);
  hinges.push({ pivot: shelter, spring: new FlapSpring(0, 0.68, 0.15), delay: 0.12 });
  const trough = buildWaterTrough(reg, grainTex); group.add(trough.group);
  const wallow = buildMudWallow(reg); group.add(wallow.group);

  const baleMat = reg.track(makePaperMat({ color: "#d9b44a", map: grainTex }));
  for (const [bx, bz, ry] of [[1.95, -2.05, 0.25], [2.45, -1.52, -0.35], [-1.2, -2.18, 0.12]] as const) {
    const bale = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.72, 0.44, 0.48)), baleMat);
    bale.position.set(bx, 0.22, bz); bale.rotation.y = ry; group.add(bale);
  }
  const grassTex = reg.track(makeGrassTuftTex());
  for (const [gx, gz, gw, gh, dly] of [[-4.8, -1.55, 1.0, 0.85, 0.16], [-3.85, -1.35, 0.85, 0.72, 0.2], [4.55, -1.42, 0.95, 0.82, 0.18], [5.1, -1.78, 1.0, 0.9, 0.22]] as const) {
    const gp = new THREE.Group(); gp.position.set(gx, 0, gz);
    const slab = makeLayeredSlab(reg, grassTex, { width: gw, height: gh, color: "#eaf2e0", alphaTest: 0.3, depth: 0.02 });
    slab.position.y = gh / 2; gp.add(slab); group.add(gp);
    hinges.push({ pivot: gp, spring: new FlapSpring(0, 0.5, gx * 0.1), delay: dly, swayX: gx });
  }
  const dustMat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffe3ae", transparent: true, opacity: 0.24, depthWrite: false }));
  const dust = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(6.5, 2.2)), dustMat);
  dust.position.set(-2.9, 2.0, -1.65); group.add(dust);
  let age = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, -2.0, 2.0, h.swayX * 0.2);
      }
      const pulse = ctx.active ? Math.sin(ctx.beat * Math.PI) * 0.08 : 0;
      const rs = 0.72 + ((elapsedSec * 0.32) % 1) * 0.85 + pulse;
      wallow.ripple.scale.set(1.4 * rs, 0.56 * rs, 1);
      (wallow.ripple.material as THREE.MeshBasicMaterial).opacity = Math.max(0.05, 0.45 * (1 - ((elapsedSec * 0.32) % 1)));
      trough.waterMat.roughness = 0.2 + Math.sin(elapsedSec * 2.1) * 0.04;
      dustMat.opacity = 0.16 + Math.sin(elapsedSec * 0.9) * 0.05 + rms * 0.1;
    },
    getCameraCue: pigPenCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
