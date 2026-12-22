import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, expLerp, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

interface HingeItem { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; }
interface SteamPuff { readonly sprite: THREE.Sprite; readonly mat: THREE.SpriteMaterial; readonly phase: number; readonly baseX: number; }

const seeded = (i: number, k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;

function addCard(parent: THREE.Object3D, reg: StageTextureRegistry, tex: THREE.Texture, w: number, h: number, x: number, baseY: number, z: number, color = "#f4ead7", alphaTest = 0.25): THREE.Group {
  const pivot = new THREE.Group(); pivot.position.set(x, baseY, z);
  const slab = makeLayeredSlab(reg, tex, { width: w, height: h, color, alphaTest, depth: 0.034, receiveShadow: true });
  slab.position.y = h / 2; pivot.add(slab); parent.add(pivot);
  return pivot;
}

function makeTex(reg: StageTextureRegistry, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, rep?: readonly [number, number]): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  if (rep) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rep[0], rep[1]); }
  return reg.track(tex);
}

function drawPaperSpecks(ctx: CanvasRenderingContext2D, w: number, h: number, count: number): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(56,36,20,0.08)" : "rgba(255,246,226,0.12)";
    ctx.fillRect(seeded(i, 12.9) * w, seeded(i, 41.3) * h, 2 + seeded(i, 7.1) * 4, 1.5);
  }
}

function makeGinghamTex(reg: StageTextureRegistry): THREE.CanvasTexture {
  return makeTex(reg, 256, 256, (ctx, w, h) => {
    const patches = ["#f0e1c6", "#d8e0c9", "#ecd0c2", "#eedec2"];
    for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
      ctx.fillStyle = patches[py * 2 + px]!; ctx.fillRect(px * 128, py * 128, 128, 128);
      ctx.fillStyle = py === px ? "rgba(182,118,98,0.18)" : "rgba(128,154,116,0.22)";
      for (let s = 0; s < 128; s += 32) { ctx.fillRect(px * 128 + s, py * 128, 16, 128); ctx.fillRect(px * 128, py * 128 + s, 128, 16); }
    }
    ctx.strokeStyle = "rgba(92,62,40,0.24)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(w, 128); ctx.moveTo(128, 0); ctx.lineTo(128, h); ctx.stroke();
    ctx.setLineDash([]); drawPaperSpecks(ctx, w, h, 90);
  }, [6, 2.4]);
}

function makeFloorTex(reg: StageTextureRegistry): THREE.CanvasTexture {
  return makeTex(reg, 512, 256, (ctx, w) => {
    const cols = ["#9a6a44", "#8e5f3c", "#a3734d", "#875a38"];
    for (let p = 0; p < 4; p++) {
      const y = p * 64;
      ctx.fillStyle = cols[p]!; ctx.fillRect(0, y, w, 62);
      ctx.fillStyle = "rgba(46,28,14,0.42)"; ctx.fillRect(0, y + 62, w, 2);
      ctx.fillStyle = "rgba(248,224,186,0.14)"; ctx.fillRect(0, y + 1, w, 2);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(48,28,14,0.11)" : "rgba(220,178,128,0.09)";
        ctx.fillRect(seeded(p * 31 + i, 9.7) * 440, y + 6 + seeded(i, 23.1) * 48, 42 + seeded(i, 5.4) * 90, 2);
      }
    }
  }, [3.8, 3.4]);
}

function makeHearthTex(reg: StageTextureRegistry): THREE.CanvasTexture {
  return makeTex(reg, 512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#d9c6ad"; ctx.beginPath(); ctx.roundRect(42, 46, 428, 466, [188, 188, 0, 0]); ctx.fill();
    ctx.save(); ctx.clip();
    const tones = ["#a8533b", "#924532", "#bd684c", "#9c4b37"];
    for (let r = 0; r < 11; r++) for (let x = 22 - (r % 2) * 32; x < 480; x += 68) {
      const y = 70 + r * 40;
      ctx.fillStyle = tones[(r * 3 + Math.floor(x / 68)) % 4]!; ctx.fillRect(x, y, 60, 32);
      ctx.fillStyle = "rgba(255,232,202,0.18)"; ctx.fillRect(x, y, 60, 4);
    }
    ctx.restore();
    ctx.beginPath(); ctx.roundRect(42, 46, 428, 466, [188, 188, 0, 0]); ctx.strokeStyle = "#3a2318"; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = "#2b1913"; ctx.beginPath(); ctx.roundRect(126, 212, 260, 300, [130, 130, 0, 0]); ctx.fill();
    ctx.strokeStyle = "#523020"; ctx.lineWidth = 10; ctx.stroke();
    ctx.fillStyle = "#e6d2b4"; ctx.fillRect(92, 468, 328, 34); ctx.strokeStyle = "#3a2318"; ctx.lineWidth = 4; ctx.strokeRect(92, 468, 328, 34);
    drawPaperSpecks(ctx, w, h, 80);
  });
}

function makePropTex(reg: StageTextureRegistry, kind: "teapot" | "pies" | "roller" | "toaster"): THREE.CanvasTexture {
  return makeTex(reg, 256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.lineJoin = "round"; ctx.strokeStyle = "#2c1d14"; ctx.lineWidth = 6;
    if (kind === "teapot") {
      ctx.fillStyle = "#c95e4c";
      ctx.beginPath(); ctx.ellipse(122, 166, 72, 62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(46, 152); ctx.quadraticCurveTo(18, 128, 36, 98); ctx.lineTo(54, 108); ctx.lineTo(68, 148); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(192, 156, 30, -1.2, 1.3); ctx.lineWidth = 12; ctx.strokeStyle = "#c95e4c"; ctx.stroke();
      ctx.lineWidth = 4; ctx.strokeStyle = "#2c1d14"; ctx.stroke();
      ctx.fillStyle = "#f2e1c4"; for (const [dx, dy] of [[96, 154], [126, 178], [154, 148]] as const) { ctx.beginPath(); ctx.arc(dx, dy, 10, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = "#7a3b30"; ctx.beginPath(); ctx.arc(122, 102, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === "pies") {
      for (const [py, cr] of [[204, "#b8a996"], [158, "#d99d4d"]] as const) {
        ctx.fillStyle = cr; ctx.beginPath(); ctx.roundRect(42, py - 24, 172, 40, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#7a3446"; ctx.fillRect(58, py - 14, 140, 10);
        ctx.fillStyle = "#f4dfc2"; ctx.fillRect(62, py - 22, 132, 6);
      }
      ctx.fillStyle = "#d99d4d"; ctx.beginPath(); ctx.ellipse(128, 118, 74, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "#915d26"; ctx.lineWidth = 4; for (let x = 78; x <= 178; x += 24) { ctx.beginPath(); ctx.moveTo(x, 102); ctx.lineTo(x + 12, 134); ctx.stroke(); }
    } else if (kind === "roller") {
      ctx.save(); ctx.translate(128, 162); ctx.rotate(-0.18);
      ctx.fillStyle = "#7f997a"; ctx.beginPath(); ctx.roundRect(-108, -14, 42, 28, 8); ctx.roundRect(66, -14, 42, 28, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#d6a870"; ctx.beginPath(); ctx.roundRect(-68, -28, 136, 56, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(255,244,218,0.34)"; ctx.fillRect(-58, -22, 116, 10); ctx.restore();
    } else {
      ctx.fillStyle = "#c98b49"; ctx.beginPath(); ctx.roundRect(68, 82, 48, 52, 10); ctx.roundRect(136, 86, 48, 48, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#73a4a0"; ctx.beginPath(); ctx.roundRect(42, 122, 172, 106, [24, 24, 10, 10]); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(244,238,220,0.32)"; ctx.fillRect(56, 134, 144, 12);
      ctx.fillStyle = "#f2e1c4"; ctx.beginPath(); ctx.arc(178, 192, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3a271d"; ctx.fillRect(206, 152, 20, 14);
    }
  });
}

function buildShell(g: THREE.Group, reg: StageTextureRegistry, grainTex: THREE.Texture): { glowMat: THREE.MeshBasicMaterial; fireLight: THREE.PointLight } {
  const floorMat = reg.track(makePaperMat({ map: makeFloorTex(reg), color: "#f2e3cc" })); floorMat.bumpMap = grainTex; floorMat.bumpScale = 0.014;
  const floor = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(24, 14.0)), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 4.5); floor.receiveShadow = true;
  const wallMat = reg.track(makePaperMat({ map: makeGinghamTex(reg), color: "#f4e9d8" })); wallMat.bumpMap = grainTex; wallMat.bumpScale = 0.012;
  const wall = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(24, 8.8)), wallMat); wall.position.set(0, 4.1, -2.42); wall.receiveShadow = true;
  const trimMat = reg.track(makePaperMat({ color: "#6e472d" }));
  const dado = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.72, 0.14)), trimMat); dado.position.set(0, 0.36, -2.34); dado.receiveShadow = true;
  const shelfGeo = reg.track(new THREE.BoxGeometry(4.0, 0.13, 0.62));
  for (const sx of [-3.42, 3.42]) { const s = new THREE.Mesh(shelfGeo, trimMat); s.position.set(sx, 1.88, -2.06); s.castShadow = true; s.receiveShadow = true; g.add(s); }
  const beam = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.28, 0.34)), reg.track(makePaperMat({ color: "#4e3321" }))); beam.position.set(0, 4.18, -1.78);
  const ao = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(18, 0.44)), reg.track(new THREE.MeshBasicMaterial({ color: "#3d2214", transparent: true, opacity: 0.34, depthWrite: false }))); ao.rotation.x = -Math.PI / 2; ao.position.set(0, 0.009, -2.14);
  const glowTex = makeTex(reg, 128, 128, (ctx) => {
    const gr = ctx.createRadialGradient(64, 88, 6, 64, 72, 62);
    gr.addColorStop(0, "rgba(255,214,122,0.95)"); gr.addColorStop(0.5, "rgba(232,108,52,0.68)"); gr.addColorStop(1, "rgba(62,24,14,0)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  });
  const glowMat = reg.track(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.72, depthWrite: false }));
  const fire = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.38, 1.48)), glowMat); fire.position.set(0, 0.86, -2.13);
  const fireLight = new THREE.PointLight("#ffb35c", 1.75, 11, 1.8); fireLight.position.set(0, 1.15, -1.4);
  const fillLight = new THREE.PointLight("#b8c8e6", 0.55, 16, 1.6); fillLight.position.set(-2.5, 3.2, -0.6);
  g.add(floor, wall, dado, beam, ao, fire, fireLight, fillLight);
  return { glowMat, fireLight };
}

function buildDressing(g: THREE.Group, reg: StageTextureRegistry, moteTex: THREE.Texture): { hinges: HingeItem[]; pennants: THREE.Group[]; puffs: SteamPuff[] } {
  const hinges: HingeItem[] = [];
  const push = (pivot: THREE.Group, size: number, delay: number) => hinges.push({ pivot, spring: new FlapSpring(0, size, delay * 2), delay });
  push(addCard(g, reg, makeHearthTex(reg), 2.95, 2.75, 0, 0, -2.18, "#f3e6cf"), 0.65, 0.0);
  const wingTex = makeTex(reg, 192, 320, (ctx) => {
    ctx.clearRect(0, 0, 192, 320); ctx.strokeStyle = "#332116"; ctx.lineWidth = 6; ctx.fillStyle = "#e8d6b7"; ctx.beginPath(); ctx.roundRect(18, 60, 156, 256, 28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#b85c48"; ctx.fillRect(28, 150, 136, 36); ctx.fillStyle = "#7f997a"; ctx.fillRect(28, 200, 136, 18); ctx.fillStyle = "#f5ebd5"; ctx.font = "bold 28px Georgia, serif"; ctx.textAlign = "center"; ctx.fillText("FLOUR", 96, 177);
  });
  push(addCard(g, reg, wingTex, 1.35, 2.1, -3.85, 0, -1.65, "#efe2cc"), 0.52, 0.08);
  push(addCard(g, reg, wingTex, 1.25, 1.95, 3.85, 0, -1.65, "#e6d4b8"), 0.52, 0.12);
  push(addCard(g, reg, makePropTex(reg, "teapot"), 0.92, 0.92, -2.65, 1.94, -1.96), 0.36, 0.16);
  push(addCard(g, reg, makePropTex(reg, "pies"), 0.98, 0.92, -1.42, 1.94, -1.96), 0.36, 0.2);
  push(addCard(g, reg, makePropTex(reg, "roller"), 1.02, 0.78, 1.48, 1.94, -1.96), 0.34, 0.24);
  push(addCard(g, reg, makePropTex(reg, "toaster"), 0.94, 0.88, 2.75, 1.94, -1.96), 0.36, 0.28);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-4.5, 3.45, -1.78), new THREE.Vector3(0, 2.72, -1.74), new THREE.Vector3(4.5, 3.45, -1.78));
  g.add(new THREE.Mesh(reg.track(new THREE.TubeGeometry(curve, 24, 0.016, 6, false)), reg.track(makePaperMat({ color: "#4e3321" }))));
  const penTex = makeTex(reg, 96, 112, (ctx) => {
    ctx.clearRect(0, 0, 96, 112); ctx.fillStyle = "#f2e5cb";
    ctx.beginPath(); ctx.moveTo(8, 4); ctx.lineTo(88, 4); ctx.lineTo(48, 104); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#332116"; ctx.lineWidth = 4; ctx.stroke();
  });
  const pennants: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const pt = curve.getPoint((i + 0.5) / 9), col = i % 2 === 0 ? "#c45a4a" : "#e8d5b3";
    const p = new THREE.Group(); p.position.set(pt.x, pt.y, pt.z);
    const s = makeLayeredSlab(reg, penTex, { width: 0.42, height: 0.48, color: col, depth: 0.018 }); s.position.y = -0.24;
    p.add(s); g.add(p); pennants.push(p);
  }
  const puffs: SteamPuff[] = [];
  for (let i = 0; i < 8; i++) { const mat = reg.track(new THREE.SpriteMaterial({ map: moteTex, color: "#fff3df", transparent: true, opacity: 0.35, depthWrite: false })), sprite = new THREE.Sprite(mat); sprite.position.set(-2.98, 2.55, -1.9); g.add(sprite); puffs.push({ sprite, mat, phase: i / 8, baseX: i % 2 === 0 ? -2.98 : -0.15 + (i - 4) * 0.14 }); }
  return { hinges, pennants, puffs };
}

function bakingCameraCue(aspect: number, fovDeg: number, _count: number, ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = 4.95 / Math.max(0.28, vHalfTan * aspect) - 1.9;
  const dist = Math.max(8.8, fitDist) + (ctx.active ? Math.sin(ctx.beat * 0.25) * 0.08 : 0);
  return { posX: 0, posY: 1.98 + Math.max(0, dist - 8.8) * 0.06, posZ: dist, lookX: 0, lookY: 1.56 };
}

/** Cozy Baking Cottage / Pantry diorama: gingham wallpaper, brick hearth, cut-paper shelf props, bunting & curling steam. */
export function createBakingCottageBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const { glowMat, fireLight } = buildShell(group, reg, grainTex);
  const { hinges, pennants, puffs } = buildDressing(group, reg, moteTex);
  for (const h of hinges) h.pivot.rotation.x = -Math.PI / 2 + 0.01;
  let age = 0, smoothRms = 0;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt; smoothRms += (rms - smoothRms) * expLerp(8, dt);
      for (const h of hinges) { if (age >= h.delay) h.spring.set(1); h.pivot.rotation.x = (-Math.PI / 2 + 0.01) * (1 - h.spring.step(dt)); }
      const flick = Math.sin(elapsedSec * 6.3) * 0.08 + Math.sin(elapsedSec * 11.1) * 0.04;
      glowMat.opacity = THREE.MathUtils.clamp(0.64 + smoothRms * 0.3 + flick * 0.5, 0.45, 0.96);
      fireLight.intensity = 1.6 + smoothRms * 1.15 + flick;
      pennants.forEach((p, i) => { p.rotation.z = windSway(elapsedSec, i * 0.65, -1.7, 2.6, i * 0.4); });
      puffs.forEach((pf) => {
        const u = (elapsedSec * 0.24 + pf.phase) % 1;
        const startY = pf.baseX < -2 ? 2.48 : 1.05;
        pf.sprite.position.set(pf.baseX + Math.sin(u * 6.2 + pf.phase * 10) * 0.18, startY + u * 1.55, pf.baseX < -2 ? -1.9 : -2.1);
        const s = 0.22 + u * 0.42; pf.sprite.scale.set(s, s, 1);
        pf.mat.opacity = Math.sin(u * Math.PI) * (0.28 + smoothRms * 0.18);
      });
    },
    getCameraCue: bakingCameraCue,
    dispose() { reg.disposeAll(); },
  };
}
