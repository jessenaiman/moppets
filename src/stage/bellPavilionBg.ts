import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makeRidgeSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#4c7ca8"); g.addColorStop(0.52, "#74a8d6"); g.addColorStop(1, "#f2ddc4");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[104, 62, 22], [132, 50, 28], [160, 62, 20], [362, 54, 24], [390, 44, 28], [418, 56, 20]] as const) {
    ctx.fillStyle = "#f7f2e8"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeValleyHillsTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 176;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 176);
  ctx.fillStyle = "#5f844e"; ctx.beginPath(); ctx.moveTo(0, 176); ctx.lineTo(0, 96);
  ctx.quadraticCurveTo(130, 32, 260, 78); ctx.quadraticCurveTo(380, 16, 512, 92); ctx.lineTo(512, 176); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#88a45a"; ctx.beginPath(); ctx.moveTo(0, 176); ctx.lineTo(0, 118);
  ctx.quadraticCurveTo(160, 56, 310, 108); ctx.quadraticCurveTo(430, 62, 512, 112); ctx.lineTo(512, 176); ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildOctPavilion(reg: StageTextureRegistry, grainTex: THREE.Texture): { group: THREE.Group; bell: THREE.Group } {
  const g = new THREE.Group(); g.position.set(0, 0, -2.55);
  const stone = reg.track(makePaperMat({ color: "#8a8780", map: grainTex }));
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const redRoof = reg.track(makePaperMat({ color: "#9e3b2b", map: grainTex }));
  const plinth = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(2.45, 2.65, 0.34, 8)), stone); plinth.position.y = 0.17;
  g.add(plinth);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.16, 2.55, 0.16)), cedar);
    post.position.set(Math.cos(a) * 2.08, 1.56, Math.sin(a) * 2.08); g.add(post);
  }
  const beam = new THREE.Mesh(reg.track(new THREE.TorusGeometry(2.1, 0.12, 6, 8)), cedar); beam.rotation.x = Math.PI / 2; beam.rotation.z = Math.PI / 8; beam.position.y = 2.84;
  const roof = new THREE.Mesh(reg.track(new THREE.ConeGeometry(2.85, 1.45, 8)), redRoof); roof.position.y = 3.62; roof.rotation.y = Math.PI / 8;
  const bell = new THREE.Group(); bell.position.set(0, 2.15, 0.2);
  const bronze = reg.track(makePaperMat({ color: "#c99c4a" }));
  const body = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.36, 0.56, 14)), bronze); body.position.y = -0.32;
  const clapper = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.08, 8, 6)), reg.track(makePaperMat({ color: "#5e4620" }))); clapper.position.y = -0.6;
  bell.add(body, clapper);
  g.add(beam, roof, bell);
  return { group: g, bell };
}

function buildDistantWindmill(reg: StageTextureRegistry, grainTex: THREE.Texture): { group: THREE.Group; sails: THREE.Group } {
  const g = new THREE.Group(); g.position.set(-4.35, 0, -3.2);
  const stone = reg.track(makePaperMat({ color: "#8a8780", map: grainTex }));
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const base = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.45, 0.62, 1.15, 8)), stone); base.position.y = 0.575;
  const tower = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.32, 0.45, 1.45, 8)), cedar); tower.position.y = 1.88;
  const cap = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.42, 0.45, 8)), reg.track(makePaperMat({ color: "#6b4431" }))); cap.position.y = 2.82;
  const sails = new THREE.Group(); sails.position.set(0, 2.38, 0.4);
  const cream = reg.track(makePaperMat({ color: "#f7f2e8" }));
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.18, 1.25, 0.04)), cream);
    blade.rotation.z = (i * Math.PI) / 2;
    blade.position.set(Math.sin((-i * Math.PI) / 2) * 0.68, Math.cos((-i * Math.PI) / 2) * 0.68, 0);
    sails.add(blade);
  }
  g.add(base, tower, cap, sails);
  return { group: g, sails };
}

function pavilionCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.56 };
}

/** Bespoke FARM-06 Hilltop Bell Pavilion papercraft backdrop (octagonal cedar pavilion, swinging bronze bell & spinning AS-07 windmill). */
export function createBellPavilionBackdrop(grainTex: THREE.Texture, _moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeRidgeSkyTex()) })));
  sky.position.set(0, 3.3, -4.5);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#7f9a54", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: { pivot: THREE.Group; spring: FlapSpring; delay: number }[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.7);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeValleyHillsTex()), { width: 16.0, height: 2.8, color: "#f4f2ea", alphaTest: 0.25, depth: 0.05 });
  hillSlab.position.y = 1.25; hillP.add(hillSlab); group.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const mill = buildDistantWindmill(reg, grainTex); group.add(mill.group);
  hinges.push({ pivot: mill.group, spring: new FlapSpring(0, 0.68, 0.1), delay: 0.08 });
  const pav = buildOctPavilion(reg, grainTex); group.add(pav.group);
  hinges.push({ pivot: pav.group, spring: new FlapSpring(0, 0.72, 0.14), delay: 0.12 });
  let age = 0;

  return {
    group,
    update(elapsedSec, _rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
      }
      mill.sails.rotation.z -= dt * (ctx.active ? 0.55 : 0.24);
      pav.bell.rotation.z = windSway(elapsedSec, 0.85, -14, 14, 0) * (ctx.active ? 1.3 : 0.5);
    },
    getCameraCue: pavilionCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
