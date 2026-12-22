import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makePorchSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#4e80ad"); g.addColorStop(0.55, "#74a8d6"); g.addColorStop(1, "#dbe6ef");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[370, 58, 22], [396, 46, 26], [422, 58, 19], [96, 68, 20], [120, 58, 24]] as const) {
    ctx.fillStyle = "#f7f2e8"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePineTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 160; c.height = 256;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 160, 256);
  ctx.fillStyle = "#5c3d28"; ctx.fillRect(68, 196, 24, 60);
  for (const [y, hw, col] of [[210, 68, "#2c5036"], [156, 56, "#366242"], [104, 42, "#42744e"]] as const) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(80, y - 92); ctx.lineTo(80 - hw, y); ctx.lineTo(80 + hw, y); ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPorchCabin(reg: StageTextureRegistry, grainTex: THREE.Texture, moteTex: THREE.Texture): { group: THREE.Group; glowMat: THREE.MeshBasicMaterial } {
  const g = new THREE.Group(); g.position.set(-0.65, 0, -2.75);
  const logMat = reg.track(makePaperMat({ color: "#8c5c36", map: grainTex }));
  const darkTrim = reg.track(makePaperMat({ color: "#5e3c24" }));
  const shingle = reg.track(makePaperMat({ color: "#6b4431", map: grainTex }));
  const cream = reg.track(makePaperMat({ color: "#f7f2e8" }));
  const warmMat = reg.track(new THREE.MeshBasicMaterial({ color: "#e9ac4e" }));

  const wall = new THREE.Mesh(reg.track(new THREE.BoxGeometry(5.6, 2.75, 0.42)), logMat); wall.position.y = 1.375;
  const roof = new THREE.Mesh(reg.track(new THREE.BoxGeometry(6.3, 0.24, 1.55)), shingle); roof.position.set(0, 3.05, 0.15); roof.rotation.x = 0.26;
  const porchRoof = new THREE.Mesh(reg.track(new THREE.BoxGeometry(5.9, 0.16, 1.15)), shingle); porchRoof.position.set(0, 2.15, 0.56); porchRoof.rotation.x = 0.18;
  for (const px of [-2.55, -0.95, 0.95, 2.55]) {
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.14, 2.12, 0.14)), darkTrim);
    post.position.set(px, 1.06, 0.98); g.add(post);
  }
  const door = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.18, 2.02, 0.1)), darkTrim); door.position.set(0, 1.01, 0.22);
  const dFrame = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.32, 2.12, 0.06)), cream); dFrame.position.set(0, 1.06, 0.2);
  const knob = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.055, 8, 6)), reg.track(makePaperMat({ color: "#d4a64a" }))); knob.position.set(0.42, 0.98, 0.29);
  for (const wx of [-1.85, 1.85]) {
    const wFrame = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.95, 0.95, 0.08)), cream); wFrame.position.set(wx, 1.48, 0.22);
    const glass = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(0.78, 0.78)), warmMat); glass.position.set(wx, 1.48, 0.27);
    const mh = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.8, 0.055, 0.03)), cream); mh.position.set(wx, 1.48, 0.28);
    const mv = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.055, 0.8, 0.03)), cream); mv.position.set(wx, 1.48, 0.28);
    g.add(wFrame, glass, mh, mv);
  }
  const chimney = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.88, 3.85, 0.78)), reg.track(makePaperMat({ color: "#8a8780", map: grainTex })));
  chimney.position.set(3.05, 1.925, -0.05);
  const lantern = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.22, 0.3, 0.22)), warmMat); lantern.position.set(-0.78, 1.72, 0.42);
  const glowMat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffd894", transparent: true, opacity: 0.35, depthWrite: false }));
  const glow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(2.6, 2.2)), glowMat); glow.position.set(-0.78, 1.62, 0.62);
  const logs = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.92, 0.82, 0.68)), reg.track(makePaperMat({ color: "#b5743b", map: grainTex })));
  logs.position.set(3.15, 0.41, 0.52);

  g.add(wall, roof, porchRoof, dFrame, door, knob, chimney, lantern, glow, logs);
  return { group: g, glowMat };
}

function buildMailboxAndFence(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const red = reg.track(makePaperMat({ color: "#b8362a" }));
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const edge = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  const mbPost = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.11, 1.15, 0.11)), cedar); mbPost.position.set(3.35, 0.575, -1.55);
  const mbBox = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.32, 0.28, 0.52)), red); mbBox.position.set(3.35, 1.24, -1.55);
  const mbTop = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.16, 0.16, 0.52, 10)), red); mbTop.rotation.x = Math.PI / 2; mbTop.position.set(3.35, 1.38, -1.55);
  g.add(mbPost, mbBox, mbTop);
  for (let i = 0; i < 4; i++) {
    const px = -5.1 + i * 0.95;
    const p = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.13, 0.96, 0.13)), cedar); p.position.set(px, 0.48, -1.78); g.add(p);
    if (i < 3) for (const ry of [0.34, 0.72]) {
      const r = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.98, 0.09, 0.07)), edge); r.position.set(px + 0.475, ry, -1.78); g.add(r);
    }
  }
  return g;
}

function porchCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.5 };
}

/** Bespoke FARM-01 Log Farmhouse Porch papercraft backdrop (log cabin, chimney smoke puffs, red mailbox, warm windows & 96 cm fence). */
export function createFarmhousePorchBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makePorchSkyTex()) })));
  sky.position.set(0, 3.3, -4.4);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#9c7c54", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: { pivot: THREE.Group; spring: FlapSpring; delay: number }[] = [];
  const pineTex = reg.track(makePineTex());
  for (const [tx, tz, tw, th, dly] of [[-4.8, -3.2, 2.2, 3.5, 0.06], [4.55, -3.15, 2.1, 3.4, 0.1]] as const) {
    const tp = new THREE.Group(); tp.position.set(tx, 0, tz);
    const slab = makeLayeredSlab(reg, pineTex, { width: tw, height: th, color: "#e8eee8", alphaTest: 0.3, depth: 0.04 });
    slab.position.y = th / 2; tp.add(slab); group.add(tp);
    hinges.push({ pivot: tp, spring: new FlapSpring(0, 0.65, 0.1), delay: dly });
  }
  const cabin = buildPorchCabin(reg, grainTex, moteTex); group.add(cabin.group);
  hinges.push({ pivot: cabin.group, spring: new FlapSpring(0, 0.72, 0.12), delay: 0.08 });
  const props = buildMailboxAndFence(reg, grainTex); group.add(props);
  hinges.push({ pivot: props, spring: new FlapSpring(0, 0.68, 0.18), delay: 0.14 });

  const puffs: THREE.Mesh[] = [];
  const puffMat = reg.track(makePaperMat({ color: "#f4efe6", transparent: true }));
  puffMat.opacity = 0.85;
  for (let i = 0; i < 4; i++) {
    const pf = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.24, 10, 8)), puffMat);
    pf.position.set(2.4, 3.9, -2.8); group.add(pf); puffs.push(pf);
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
      }
      cabin.glowMat.opacity = 0.28 + Math.sin(elapsedSec * 2.1) * 0.04 + rms * 0.14;
      puffs.forEach((pf, i) => {
        const u = (elapsedSec * 0.24 + i * 0.25) % 1;
        pf.position.set(2.4 + u * 0.8 + Math.sin(elapsedSec + i) * 0.1, 3.85 + u * 1.45, -2.8);
        pf.scale.setScalar(0.55 + u * 0.9);
      });
    },
    getCameraCue: porchCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
