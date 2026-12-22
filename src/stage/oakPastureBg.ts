import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makePastureSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5c96c8"); g.addColorStop(0.55, "#7cb0dc"); g.addColorStop(1, "#e6efe8");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[112, 66, 20], [136, 54, 27], [164, 66, 18], [392, 74, 18], [416, 62, 24], [440, 74, 17]] as const) {
    ctx.fillStyle = "#f7f3ea"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHillsTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 192;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 192);
  ctx.fillStyle = "#88ab52"; ctx.beginPath(); ctx.moveTo(0, 192); ctx.lineTo(0, 102);
  ctx.quadraticCurveTo(140, 18, 286, 86); ctx.quadraticCurveTo(410, 24, 512, 82); ctx.lineTo(512, 192); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#618038"; ctx.setLineDash([12, 8]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 114); ctx.quadraticCurveTo(140, 30, 286, 98); ctx.quadraticCurveTo(410, 36, 512, 94); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOakCanopyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 320; c.height = 240;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 320, 240);
  const lobes = [[160, 96, 86, "#4d7c38"], [92, 128, 66, "#5c8c42"], [228, 126, 68, "#446f32"], [132, 68, 56, "#6fa04e"], [202, 78, 54, "#5f8f44"], [158, 148, 72, "#54823c"]] as const;
  for (const [x, y, r, col] of lobes) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#3a5e29"; ctx.setLineDash([7, 6]); ctx.lineWidth = 3; ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlowerTex(col: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 96; c.height = 96;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 96, 96);
  ctx.strokeStyle = "#4d7c38"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(48, 96); ctx.lineTo(48, 42); ctx.stroke();
  ctx.fillStyle = col;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(48 + Math.cos(a) * 14, 34 + Math.sin(a) * 14, 9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#e8b43c"; ctx.beginPath(); ctx.arc(48, 34, 8, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPastureFence(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const railMat = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  for (let i = 0; i < 11; i++) {
    const px = -5.5 + i * 1.1;
    const pz = -2.35 + Math.cos((px / 5.5) * 1.1) * -0.45;
    const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.14, 0.96, 0.14)), cedar);
    post.position.set(px, 0.48, pz); g.add(post);
    if (i < 10) {
      const nx = -5.5 + (i + 1) * 1.1;
      const nz = -2.35 + Math.cos((nx / 5.5) * 1.1) * -0.45;
      const len = Math.hypot(nx - px, nz - pz) + 0.06;
      const yaw = -Math.atan2(nz - pz, nx - px);
      for (const ry of [0.34, 0.72]) {
        const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(len, 0.1, 0.08)), railMat);
        rail.position.set((px + nx) / 2, ry, (pz + nz) / 2); rail.rotation.y = yaw; g.add(rail);
      }
    }
  }
  return g;
}

function buildHeroOak(reg: StageTextureRegistry, grainTex: THREE.Texture): { group: THREE.Group; canopy: THREE.Group } {
  const g = new THREE.Group(); g.position.set(-2.65, 0, -2.18);
  const bark = reg.track(makePaperMat({ color: "#6d4830", map: grainTex }));
  const trunk = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.28, 0.48, 2.3, 9)), bark); trunk.position.y = 1.15;
  const canopy = new THREE.Group(); canopy.position.set(0, 2.25, 0.12);
  const cTex = reg.track(makeOakCanopyTex());
  const backSlab = makeLayeredSlab(reg, cTex, { width: 4.1, height: 3.1, color: "#dce8d4", alphaTest: 0.25, depth: 0.05 });
  backSlab.position.set(0, 0.5, -0.18);
  const frontSlab = makeLayeredSlab(reg, cTex, { width: 3.6, height: 2.7, color: "#f2f5ea", alphaTest: 0.25, depth: 0.05 });
  frontSlab.position.set(0.18, 0.65, 0.08);
  canopy.add(backSlab, frontSlab);
  g.add(trunk, canopy);
  return { group: g, canopy };
}

function buildDistantBarn(reg: StageTextureRegistry): THREE.Group {
  const g = new THREE.Group(); g.position.set(3.25, 0, -3.15);
  const red = reg.track(makePaperMat({ color: "#9e3b2b" }));
  const roof = reg.track(makePaperMat({ color: "#6b4431" }));
  const body = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.7, 1.15, 0.4)), red); body.position.y = 0.575;
  const tri = new THREE.Shape(); tri.moveTo(-0.92, 1.14); tri.lineTo(0, 1.78); tri.lineTo(0.92, 1.14); tri.closePath();
  const gable = new THREE.Mesh(reg.track(new THREE.ExtrudeGeometry(tri, { depth: 0.36, bevelEnabled: false })), red); gable.position.z = -0.18;
  const rL = new THREE.Mesh(reg.track(new THREE.BoxGeometry(1.16, 0.12, 0.6)), roof); rL.position.set(-0.46, 1.48, 0); rL.rotation.z = 0.56;
  const rR = rL.clone(); rR.position.x = 0.46; rR.rotation.z = -0.56;
  const silo = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.32, 0.32, 1.95, 10)), reg.track(makePaperMat({ color: "#8a8780" })));
  silo.position.set(1.18, 0.975, -0.08);
  const dome = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.32, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2)), red); dome.position.set(1.18, 1.95, -0.08);
  g.add(body, gable, rL, rR, silo, dome);
  return g;
}

function pastureCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.48 };
}

interface HingeRef { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number; readonly swayX?: number }

/** Bespoke FARM-05 Oak Cow Pasture papercraft backdrop (swaying layered oak, 96 cm 2-rail fence, distant barn/silo & daisies). */
export function createOakPastureBackdrop(grainTex: THREE.Texture, _moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makePastureSkyTex()) })));
  sky.position.set(0, 3.3, -4.4);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#76944b", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: HingeRef[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.5);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeHillsTex()), { width: 15.6, height: 3.1, color: "#f6f2ea", alphaTest: 0.25, depth: 0.05 });
  hillSlab.position.y = 1.4; hillP.add(hillSlab); group.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const barn = buildDistantBarn(reg); group.add(barn);
  hinges.push({ pivot: barn, spring: new FlapSpring(0, 0.62, 0.08), delay: 0.06 });
  const fence = buildPastureFence(reg, grainTex); group.add(fence);
  hinges.push({ pivot: fence, spring: new FlapSpring(0, 0.72, 0.14), delay: 0.1 });
  const oak = buildHeroOak(reg, grainTex); group.add(oak.group);
  hinges.push({ pivot: oak.group, spring: new FlapSpring(0, 0.7, 0.18), delay: 0.12 });

  const daisyW = reg.track(makeFlowerTex("#f8f4ea")); const daisyP = reg.track(makeFlowerTex("#f2b4ba"));
  for (const [fx, fz, fh, isPink, dly] of [[-4.3, -1.6, 0.62, false, 0.16], [-1.05, -2.02, 0.56, true, 0.18], [1.85, -1.9, 0.64, false, 0.2], [4.25, -1.55, 0.6, true, 0.22]] as const) {
    const fp = new THREE.Group(); fp.position.set(fx, 0, fz);
    const slab = makeLayeredSlab(reg, isPink ? daisyP : daisyW, { width: fh * 0.85, height: fh, color: "#f8f4ee", alphaTest: 0.3, depth: 0.02 });
    slab.position.y = fh / 2; fp.add(slab); group.add(fp);
    hinges.push({ pivot: fp, spring: new FlapSpring(0, 0.48, fx * 0.1), delay: dly, swayX: fx });
  }
  let age = 0;

  return {
    group,
    update(elapsedSec, _rms, ctx) {
      const dt = clampDt(ctx.dt); age += dt;
      for (const h of hinges) {
        if (age >= h.delay) h.spring.set(1);
        const p = h.spring.step(dt);
        h.pivot.rotation.x = (1 - p) * (-Math.PI / 2 + 0.01);
        if (h.swayX !== undefined) h.pivot.rotation.z = windSway(elapsedSec, h.swayX, -2.4, 2.4, h.swayX * 0.25);
      }
      oak.canopy.rotation.z = windSway(elapsedSec, 0.65, -1.3, 1.3, 0.2) * (ctx.active ? 1.3 : 0.7);
    },
    getCameraCue: pastureCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
