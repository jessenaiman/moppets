import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makePondSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#24445a"); g.addColorStop(0.48, "#5d929c");
  g.addColorStop(0.84, "#b8cfc4"); g.addColorStop(1, "#eddcc4");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWaterRibbonTex(fill: string, crest: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(0, 128);
  for (let x = 0; x <= 512; x += 64) {
    ctx.quadraticCurveTo(x + 32, 10, x + 64, 42);
  }
  ctx.lineTo(512, 128); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = crest; ctx.lineWidth = 4; ctx.beginPath();
  for (let x = 0; x < 512; x += 64) { ctx.moveTo(x, 42); ctx.quadraticCurveTo(x + 32, 10, x + 64, 42); }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBankHillTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 160;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 160);
  ctx.fillStyle = "#486e56"; ctx.beginPath(); ctx.moveTo(0, 160); ctx.lineTo(0, 74);
  ctx.quadraticCurveTo(130, 12, 260, 68); ctx.quadraticCurveTo(380, 18, 512, 62); ctx.lineTo(512, 160); ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeReedTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 160; c.height = 256;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 160, 256);
  const stems = [[44, 180, -14], [78, 224, 4], [114, 192, 16]] as const;
  for (const [bx, h, lean] of stems) {
    ctx.strokeStyle = "#466c3e"; ctx.lineWidth = 8; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(bx, 256); ctx.quadraticCurveTo(bx + lean * 0.5, 256 - h * 0.5, bx + lean, 256 - h); ctx.stroke();
    ctx.fillStyle = "#5c3b24"; ctx.fillRect(bx + lean - 9, 256 - h - 10, 18, 42);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDuckTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 96;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 128, 96);
  ctx.fillStyle = "#a87042"; ctx.beginPath(); ctx.ellipse(54, 62, 38, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3c6e5a"; ctx.beginPath(); ctx.arc(88, 36, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e8a83e"; ctx.beginPath(); ctx.moveTo(102, 32); ctx.lineTo(122, 38); ctx.lineTo(102, 44); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#221b18"; ctx.beginPath(); ctx.arc(92, 32, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f2e5cb"; ctx.fillRect(80, 48, 16, 6);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSlottedReeds(reg: StageTextureRegistry, tex: THREE.Texture, w: number, h: number): THREE.Group {
  const pivot = new THREE.Group();
  for (const ry of [0, Math.PI / 2]) {
    const slab = makeLayeredSlab(reg, tex, { width: w, height: h, color: "#eef2e6", alphaTest: 0.3, depth: 0.02 });
    slab.position.y = h / 2; slab.rotation.y = ry; pivot.add(slab);
  }
  return pivot;
}

function buildBridge(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const p = new THREE.Group(); p.position.set(0, 0, -2.28);
  const cedar = reg.track(makePaperMat({ color: "#8c5f3c", map: grainTex }));
  const railMat = reg.track(makePaperMat({ color: edgeColorFor("#b4845a") }));
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-4.2, 0.72, 0), new THREE.Vector3(0, 1.56, 0), new THREE.Vector3(4.2, 0.72, 0));
  const stringerCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-4.25, 0.56, 0), new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(4.25, 0.56, 0));
  const railCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-4.2, 1.72, 0), new THREE.Vector3(0, 2.52, 0), new THREE.Vector3(4.2, 1.72, 0));
  p.add(new THREE.Mesh(reg.track(new THREE.TubeGeometry(curve, 20, 0.14, 6, false)), cedar));
  p.add(new THREE.Mesh(reg.track(new THREE.TubeGeometry(stringerCurve, 20, 0.085, 6, false)), railMat));
  p.add(new THREE.Mesh(reg.track(new THREE.TubeGeometry(railCurve, 20, 0.06, 6, false)), railMat));
  for (let i = 0; i <= 6; i++) {
    const t = i / 6; const bot = curve.getPoint(t); const top = railCurve.getPoint(t);
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.11, top.y - bot.y, 0.09)), railMat);
    post.position.set(bot.x, (bot.y + top.y) / 2, 0); p.add(post);
  }
  return p;
}

interface HingeItem { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; readonly swayX?: number }

function buildPondLayers(
  g: THREE.Group, reg: StageTextureRegistry, grainTex: THREE.Texture,
): { hinges: HingeItem[]; ribbons: THREE.Group[]; duckPivot: THREE.Group; pads: THREE.Group[] } {
  const hinges: HingeItem[] = []; const ribbons: THREE.Group[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.15);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeBankHillTex()), { width: 13.8, height: 2.35, color: "#9eb8a0", alphaTest: 0.25, depth: 0.04 });
  hillSlab.position.y = 1.1; hillP.add(hillSlab); g.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const bridgeP = buildBridge(reg, grainTex); g.add(bridgeP);
  hinges.push({ pivot: bridgeP, spring: new FlapSpring(0, 0.72, 0.1), delay: 0.08 });

  const specs = [[-2.62, 13.5, 1.35, "#3b7688", "#9fd0d6", 0.12], [-1.92, 13.0, 1.05, "#4c8b9c", "#bfe2e6", 0.16], [-1.52, 12.6, 0.68, "#6faab4", "#dff2f2", 0.2]] as const;
  for (const [z, w, h, fill, crest, dly] of specs) {
    const rp = new THREE.Group(); rp.position.set(0, 0, z);
    const slab = makeLayeredSlab(reg, reg.track(makeWaterRibbonTex(fill, crest)), { width: w, height: h, color: "#f0f8f8", alphaTest: 0.25, depth: 0.025 });
    slab.position.y = h * 0.48; rp.add(slab); g.add(rp); ribbons.push(rp);
    hinges.push({ pivot: rp, spring: new FlapSpring(0, 0.55, z), delay: dly });
  }
  const reedTex = reg.track(makeReedTex());
  for (const [rx, rz, rw, rh, dly] of [[-4.7, -1.72, 1.25, 1.95, 0.14], [-3.4, -1.96, 1.05, 1.65, 0.18], [3.5, -1.92, 1.1, 1.72, 0.16], [4.75, -1.7, 1.3, 2.0, 0.22]] as const) {
    const r = buildSlottedReeds(reg, reedTex, rw, rh); r.position.set(rx, 0, rz); g.add(r);
    hinges.push({ pivot: r, spring: new FlapSpring(0, 0.48, rx * 0.1), delay: dly, swayX: rx });
  }
  const duckPivot = new THREE.Group(); duckPivot.position.set(-1.8, 0.68, -1.8);
  duckPivot.add(makeLayeredSlab(reg, reg.track(makeDuckTex()), { width: 0.68, height: 0.5, color: "#f6efe2", alphaTest: 0.3, depth: 0.022 }));
  g.add(duckPivot);
  const padMat = reg.track(makePaperMat({ color: "#4f8656", side: THREE.DoubleSide }));
  const pads: THREE.Group[] = [];
  for (const [px, pz, col] of [[-2.3, -1.42, "#f2b4ba"], [1.85, -1.38, "#f8efd8"], [2.85, -1.44, "#f2b4ba"]] as const) {
    const pg = new THREE.Group(); pg.position.set(px, 0.05, pz);
    const pad = new THREE.Mesh(reg.track(new THREE.CircleGeometry(0.24, 12, 0.2, Math.PI * 1.85)), padMat);
    pad.rotation.x = -Math.PI / 2;
    const bloom = new THREE.Mesh(reg.track(new THREE.CircleGeometry(0.085, 6)), reg.track(makePaperMat({ color: col, side: THREE.DoubleSide })));
    bloom.rotation.x = -Math.PI / 2; bloom.position.y = 0.03; pg.add(pad, bloom); g.add(pg); pads.push(pg);
  }
  return { hinges, ribbons, duckPivot, pads };
}

function buildFireflies(g: THREE.Group, reg: StageTextureRegistry, moteTex: THREE.Texture): { mats: THREE.MeshBasicMaterial[]; meshes: THREE.Mesh[]; seeds: number[] } {
  const geo = reg.track(new THREE.PlaneGeometry(0.24, 0.24));
  const mats: THREE.MeshBasicMaterial[] = []; const meshes: THREE.Mesh[] = []; const seeds: number[] = [];
  for (let i = 0; i < 18; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    const mat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffe29c", transparent: true, opacity: 0.45, depthWrite: false }));
    const m = new THREE.Mesh(geo, mat);
    m.position.set((h(11.3) - 0.5) * 9.5, 0.55 + h(33.7) * 2.4, -1.6 + h(71.1) * 1.8);
    g.add(m); mats.push(mat); meshes.push(m); seeds.push(h(19.9));
  }
  return { mats, meshes, seeds };
}

function pondCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.7 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.44 };
}

/** Bespoke Duck Pond Bridge papercraft backdrop with scalloped water ribbons, slotted reeds, gliding duck & fireflies. */
export function createDuckPondBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makePondSkyTex()) })));
  sky.position.set(0, 3.25, -4.2);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#587255", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);
  const { hinges, ribbons, duckPivot, pads } = buildPondLayers(group, reg, grainTex);
  const flies = buildFireflies(group, reg, moteTex);
  let age = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, -1.8, 1.8, h.swayX * 0.2);
      }
      const waveBeat = ctx.active ? Math.sin(ctx.beat * Math.PI) * 0.03 : 0;
      ribbons.forEach((r, i) => {
        r.position.x = Math.sin(elapsedSec * (0.55 + i * 0.14) + i * 1.4) * 0.22;
        r.position.y = Math.sin(elapsedSec * (1.2 + i * 0.2) + i) * 0.025 + waveBeat;
      });
      const u = elapsedSec * 0.16;
      duckPivot.position.x = Math.sin(u) * 2.5;
      duckPivot.position.y = 0.66 + Math.sin(elapsedSec * 2.6) * 0.03;
      duckPivot.scale.x = Math.cos(u) >= 0 ? 1 : -1;
      pads.forEach((p, i) => { p.position.y = 0.05 + Math.sin(elapsedSec * 1.4 + i * 1.9) * 0.015; });
      flies.meshes.forEach((m, i) => {
        const s = flies.seeds[i]!;
        m.position.y += Math.sin(elapsedSec * 1.3 + s * 8) * dt * 0.06;
        flies.mats[i]!.opacity = (0.28 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedSec * (2.0 + s * 2.0) + s * 10))) + rms * 0.12;
      });
    },
    getCameraCue: pondCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
