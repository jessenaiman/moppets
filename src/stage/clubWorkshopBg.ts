import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, expLerp, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

interface HingeItem { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; }
interface ScopeHandle { readonly ctx: CanvasRenderingContext2D; readonly tex: THREE.CanvasTexture; }

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const seeded = (i: number, k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;

function addCard(parent: THREE.Object3D, reg: StageTextureRegistry, tex: THREE.Texture, w: number, h: number, x: number, baseY: number, z: number, color = "#efe3cf"): THREE.Group {
  const pivot = new THREE.Group(); pivot.position.set(x, baseY, z);
  const slab = makeLayeredSlab(reg, tex, { width: w, height: h, color, alphaTest: 0.25, depth: 0.032, receiveShadow: true });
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

function makeBrickTex(reg: StageTextureRegistry): THREE.CanvasTexture {
  return makeTex(reg, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#5c463d"; ctx.fillRect(0, 0, w, h);
    const tones = ["#3e2c2a", "#4a3531", "#352524", "#44302c"];
    for (let r = 0; r < 8; r++) {
      const y = r * 32, off = (r % 2) * 32;
      for (let x = -32; x < 288; x += 64) {
        ctx.fillStyle = tones[(r * 5 + Math.floor((x + 64) / 64)) % 4]!;
        ctx.fillRect(x + off + 2, y + 2, 60, 28);
        ctx.fillStyle = "rgba(255,220,185,0.06)"; ctx.fillRect(x + off + 2, y + 2, 60, 3);
      }
    }
    for (let i = 0; i < 110; i++) { ctx.fillStyle = "rgba(20,12,10,0.16)"; ctx.fillRect(seeded(i, 12.1) * w, seeded(i, 39.7) * h, 3, 2); }
  }, [6, 2.2]);
}

function makePegTex(reg: StageTextureRegistry): THREE.CanvasTexture {
  return makeTex(reg, 256, 192, (ctx, w, h) => {
    ctx.fillStyle = "#624838"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#2b1d15"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = "#241812";
    for (let y = 20; y < h - 12; y += 22) for (let x = 20; x < w - 12; x += 22) { ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill(); }
  });
}

function makeWrenchTex(reg: StageTextureRegistry, tint: string): THREE.CanvasTexture {
  return makeTex(reg, 128, 256, (ctx) => {
    ctx.clearRect(0, 0, 128, 256); ctx.strokeStyle = "#1f1814"; ctx.lineWidth = 6; ctx.fillStyle = tint;
    ctx.beginPath(); ctx.roundRect(48, 56, 32, 146, 10); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(64, 52, 30, 0.35 * Math.PI, 1.95 * Math.PI); ctx.lineTo(64, 52); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(64, 206, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#241812"; ctx.beginPath(); ctx.arc(64, 206, 10, 0, Math.PI * 2); ctx.fill();
  });
}

function drawScope(scope: ScopeHandle, t: number, rms: number, beat: number): void {
  const ctx = scope.ctx, w = 256, h = 160;
  const gr = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, 148);
  gr.addColorStop(0, "#123226"); gr.addColorStop(0.75, "#091b14"); gr.addColorStop(1, "#040a08");
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(88,224,164,0.16)"; ctx.lineWidth = 1;
  for (let x = 32; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 8); ctx.lineTo(x, h - 8); ctx.stroke(); }
  for (let y = 32; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(8, y); ctx.lineTo(w - 8, y); ctx.stroke(); }
  const amp = 16 + rms * 34 + Math.pow(0.5 + 0.5 * Math.cos(beat * Math.PI * 2), 3) * 8;
  for (const [col, ph, mul] of [["#4df2a6", 0, 1], ["#f5b856", 1.7, 0.58]] as const) {
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath();
    for (let x = 14; x < w - 14; x += 4) {
      const u = (x - 14) / (w - 28), env = Math.sin(u * Math.PI);
      const y = h / 2 + Math.sin(u * 14 - t * (5.2 + mul * 2) + ph) * amp * mul * env;
      if (x === 14) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(0,0,0,0.22)"; for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
  ctx.strokeStyle = "rgba(0,0,0,0.48)"; ctx.lineWidth = 14; ctx.strokeRect(0, 0, w, h);
  ctx.fillStyle = "#8ef7dc"; ctx.font = "bold 12px monospace"; ctx.fillText("CH1 · 404", 16, 22);
  scope.tex.needsUpdate = true;
}

function buildShell(g: THREE.Group, reg: StageTextureRegistry, grainTex: THREE.Texture): { scope: ScopeHandle } {
  const floorMat = reg.track(makePaperMat({ color: "#4a3629" })); floorMat.bumpMap = grainTex; floorMat.bumpScale = 0.015;
  const floor = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(24, 14.0)), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 4.5); floor.receiveShadow = true;
  const wallMat = reg.track(makePaperMat({ map: makeBrickTex(reg), color: "#e8d6c8" })); wallMat.bumpMap = grainTex; wallMat.bumpScale = 0.014;
  const wall = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(24, 8.8)), wallMat); wall.position.set(0, 4.1, -2.42); wall.receiveShadow = true;
  const dadoMat = reg.track(makePaperMat({ color: "#452f21" }));
  const dado = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.78, 0.14)), dadoMat); dado.position.set(0, 0.39, -2.34); dado.receiveShadow = true;
  const shelf = new THREE.Mesh(reg.track(new THREE.BoxGeometry(10.8, 0.14, 0.62)), dadoMat); shelf.position.set(0, 1.88, -2.06); shelf.castShadow = true; shelf.receiveShadow = true;
  const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.06, 0.18)), reg.track(makePaperMat({ color: "#c4984f" }))); rail.position.set(0, 0.78, -2.32);
  const beam = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.28, 0.34)), reg.track(makePaperMat({ color: "#2b201a" }))); beam.position.set(0, 4.18, -1.78);
  const ao = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(18, 0.44)), reg.track(new THREE.MeshBasicMaterial({ color: "#140d0a", transparent: true, opacity: 0.42, depthWrite: false })));
  ao.rotation.x = -Math.PI / 2; ao.position.set(0, 0.009, -2.14);
  const box = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.88, 1.18, 0.56)), reg.track(makePaperMat({ color: "#3d2f28" }))); box.position.set(0, 2.54, -2.06);
  const bezel = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.66, 0.96, 0.08)), reg.track(makePaperMat({ color: "#221c18" }))); bezel.position.set(0, 2.54, -1.78);
  const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 160;
  const tex = reg.track(new THREE.CanvasTexture(canvas)); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.24, 0.78)), reg.track(new THREE.MeshBasicMaterial({ map: tex })));
  screen.position.set(-0.12, 2.54, -1.73);
  const knobGeo = reg.track(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10)), knobMat = reg.track(makePaperMat({ color: "#c4984f" }));
  for (const ky of [2.72, 2.48]) { const k = new THREE.Mesh(knobGeo, knobMat); k.rotation.x = Math.PI / 2; k.position.set(0.66, ky, -1.73); g.add(k); }
  const led = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.024, 8, 6)), reg.track(new THREE.MeshBasicMaterial({ color: "#4df2a6" }))); led.position.set(0.66, 2.26, -1.73); g.add(led);
  const scope: ScopeHandle = { ctx: canvas.getContext("2d")!, tex }; drawScope(scope, 0, 0.15, 0);
  const scopeBounce = new THREE.PointLight("#58e0a4", 0.95, 9, 1.8); scopeBounce.position.set(0, 2.45, -1.1);
  g.add(floor, wall, dado, shelf, rail, beam, ao, box, bezel, screen, scopeBounce);
  return { scope };
}

function buildDressing(g: THREE.Group, reg: StageTextureRegistry, moteTex: THREE.Texture): { hinges: HingeItem[]; lampPivot: THREE.Group; motes: THREE.Points; motePos: Float32Array; baseMoteY: Float32Array } {
  const hinges: HingeItem[] = [];
  const push = (pivot: THREE.Group, size: number, delay: number) => hinges.push({ pivot, spring: new FlapSpring(0, size, delay * 2), delay });
  const pegTex = makePegTex(reg);
  push(addCard(g, reg, pegTex, 2.15, 1.48, -2.35, 1.94, -2.26, "#f0dfc8"), 0.56, 0.06);
  push(addCard(g, reg, pegTex, 2.15, 1.48, 2.35, 1.94, -2.26, "#f0dfc8"), 0.56, 0.1);
  push(addCard(g, reg, makeWrenchTex(reg, "#737d82"), 0.44, 0.86, -2.85, 2.16, -2.14), 0.32, 0.18);
  push(addCard(g, reg, makeWrenchTex(reg, "#b88c48"), 0.38, 0.72, -2.28, 2.28, -2.14), 0.3, 0.22);
  push(addCard(g, reg, makeWrenchTex(reg, "#687075"), 0.42, 0.82, 2.75, 2.18, -2.14), 0.32, 0.26);
  const wireMat = reg.track(makePaperMat({ color: "#b88c48" }));
  for (const [cx, rad, col] of [[-1.72, 0.21, "#383236"], [1.72, 0.22, "#5a3d4c"], [2.18, 0.17, "#45525a"]] as const) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 32; s++) { const a = (s / 32) * Math.PI * 4.2; pts.push(new THREE.Vector3(cx + Math.cos(a) * rad, 2.55 + Math.sin(a) * rad, -2.14 + (s / 32) * 0.06)); }
    g.add(new THREE.Mesh(reg.track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.02, 6, false)), reg.track(makePaperMat({ color: col }))));
    const plug = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.032, 0.028, 0.11, 8)), wireMat);
    plug.position.set(cx + rad, 2.48, -2.08); g.add(plug);
  }
  const ampTex = makeTex(reg, 192, 256, (ctx) => {
    ctx.clearRect(0, 0, 192, 256); ctx.fillStyle = "#2b2421"; ctx.beginPath(); ctx.roundRect(12, 16, 168, 234, 14); ctx.fill();
    ctx.strokeStyle = "#5c4a3c"; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = "#483a32"; ctx.fillRect(28, 72, 136, 152);
    ctx.fillStyle = "#1f1816"; ctx.beginPath(); ctx.arc(96, 148, 48, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c4984f"; for (const dx of [46, 78, 110, 142]) { ctx.beginPath(); ctx.arc(dx, 44, 8, 0, Math.PI * 2); ctx.fill(); }
  });
  push(addCard(g, reg, ampTex, 1.42, 1.88, -4.0, 0, -1.55, "#efe3cf"), 0.52, 0.04);
  push(addCard(g, reg, ampTex, 1.28, 1.72, 4.05, 0, -1.55, "#dfd2be"), 0.52, 0.08);
  const lampPivot = new THREE.Group(); lampPivot.position.set(0, 4.18, -0.78);
  const cord = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6)), reg.track(makePaperMat({ color: "#2b231e" }))); cord.position.y = -0.36;
  const shade = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.36, 0.24, 12, 1, true)), reg.track(makePaperMat({ color: "#3b4c46", side: THREE.DoubleSide }))); shade.position.y = -0.72;
  const bulb = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.075, 10, 8)), reg.track(new THREE.MeshBasicMaterial({ color: "#ffd88a" }))); bulb.position.y = -0.82;
  const cageMat = reg.track(makePaperMat({ color: "#2b231e" }));
  const cageRing = new THREE.Mesh(reg.track(new THREE.TorusGeometry(0.15, 0.012, 6, 16)), cageMat);
  cageRing.rotation.x = Math.PI / 2; cageRing.position.y = -0.84;
  const ribGeo = reg.track(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 5));
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, r = new THREE.Mesh(ribGeo, cageMat); r.position.set(Math.cos(a) * 0.14, -0.86, Math.sin(a) * 0.14); lampPivot.add(r); }
  const halo = new THREE.Sprite(reg.track(new THREE.SpriteMaterial({ map: moteTex, color: "#ffcb70", transparent: true, opacity: 0.34, depthWrite: false }))); halo.position.y = -0.82; halo.scale.set(0.85, 0.85, 1);
  const lampLight = new THREE.PointLight("#ffc878", 2.0, 14, 1.7); lampLight.position.y = -0.9;
  lampPivot.add(cord, shade, bulb, cageRing, halo, lampLight); g.add(lampPivot);
  const count = 42, motePos = new Float32Array(count * 3), baseMoteY = new Float32Array(count), cols = new Float32Array(count * 3);
  const amber = new THREE.Color("#ffd07a"), mint = new THREE.Color("#6bf2b8");
  for (let i = 0; i < count; i++) {
    motePos[i * 3] = (seeded(i, 12.9) - 0.5) * 11; baseMoteY[i] = 0.4 + seeded(i, 78.2) * 3.2; motePos[i * 3 + 1] = baseMoteY[i]!; motePos[i * 3 + 2] = -1.6 + seeded(i, 39.4) * 2.2;
    const c = i % 3 === 0 ? mint : amber; cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  const geo = reg.track(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.BufferAttribute(motePos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  const motes = new THREE.Points(geo, reg.track(new THREE.PointsMaterial({ map: moteTex, size: 0.14, vertexColors: true, transparent: true, opacity: 0.58, depthWrite: false })));
  g.add(motes);
  return { hinges, lampPivot, motes, motePos, baseMoteY };
}

function clubCameraCue(aspect: number, fovDeg: number, _count: number, ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = 4.95 / Math.max(0.28, vHalfTan * aspect) - 1.9;
  const dist = Math.max(8.8, fitDist) + (ctx.active ? Math.sin(ctx.beat * 0.25) * 0.08 : 0);
  return { posX: 0, posY: 1.98 + Math.max(0, dist - 8.8) * 0.06, posZ: dist, lookX: 0, lookY: 1.56 };
}

/** Studio 404 Z-04 Workbench & Z-07 Club 404: brick/walnut wall, pegboard wrenches, coiled XLRs, live CRT oscilloscope & swinging cage lamp. */
export function createClubWorkshopBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const { scope } = buildShell(group, reg, grainTex);
  const { hinges, lampPivot, motes, motePos, baseMoteY } = buildDressing(group, reg, moteTex);
  for (const h of hinges) h.pivot.rotation.x = -Math.PI / 2 + 0.01;
  const swayQuat = new THREE.Quaternion();
  let age = 0, smoothRms = 0, curFocusX = 0, lastScopeAt = -1;

  return {
    group,
    update(elapsedSec, rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt; smoothRms += (rms - smoothRms) * expLerp(9, dt);
      curFocusX += ((ctx.focusX ?? 0) - curFocusX) * expLerp(4.2, dt);
      for (const h of hinges) { if (age >= h.delay) h.spring.set(1); h.pivot.rotation.x = (-Math.PI / 2 + 0.01) * (1 - h.spring.step(dt)); }
      swayQuat.setFromAxisAngle(Z_AXIS, windSway(elapsedSec, 0, -0.78, 3.2, 0.3) - THREE.MathUtils.clamp(curFocusX * 0.018, -0.07, 0.07));
      lampPivot.quaternion.copy(swayQuat);
      if (elapsedSec - lastScopeAt >= 0.033 || lastScopeAt < 0) { lastScopeAt = elapsedSec; drawScope(scope, elapsedSec, smoothRms, ctx.beat); }
      const attr = motes.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < baseMoteY.length; i++) motePos[i * 3 + 1] = baseMoteY[i]! + Math.sin(elapsedSec * 0.65 + i * 1.3) * 0.16;
      attr.needsUpdate = true;
    },
    getCameraCue: clubCameraCue,
    dispose() { reg.disposeAll(); },
  };
}
