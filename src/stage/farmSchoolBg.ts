import * as THREE from "three";
import type { AnimatedBackdropHandle, RideContext } from "./cardboardHorseBg.ts";
import { FlapSpring, clampDt, edgeColorFor, makeLayeredSlab, makePaperMat, windSway } from "./paperCraft.ts";
import { createStageRegistry, type StageTextureRegistry } from "./stageTextures.ts";

function makeSchoolSkyTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5c92c2"); g.addColorStop(0.56, "#74a8d6"); g.addColorStop(1, "#d8e6f0");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  for (const [cx, cy, r] of [[76, 68, 22], [102, 56, 28], [130, 68, 20], [344, 62, 20], [372, 50, 28], [400, 62, 22]] as const) {
    ctx.fillStyle = "#f7f2e8"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSchoolSignTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 384; c.height = 112;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#b5743b"; ctx.fillRect(0, 0, 384, 112);
  ctx.strokeStyle = "#f7f2e8"; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 368, 96);
  ctx.fillStyle = "#f7f2e8"; ctx.font = "bold 30px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText("Old MacDonald's", 192, 48); ctx.fillText("Farm School", 192, 86);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHillsTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 176;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 176);
  ctx.fillStyle = "#6c924a"; ctx.beginPath(); ctx.moveTo(0, 176); ctx.lineTo(0, 88);
  ctx.quadraticCurveTo(135, 22, 260, 74); ctx.quadraticCurveTo(395, 16, 512, 84); ctx.lineTo(512, 176); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#4d6d34"; ctx.setLineDash([10, 7]); ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 98); ctx.quadraticCurveTo(135, 32, 260, 84); ctx.quadraticCurveTo(395, 26, 512, 94); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWindow(reg: StageTextureRegistry, cream: THREE.Material, warm: THREE.Material, x: number): THREE.Group {
  const wg = new THREE.Group(); wg.position.set(x, 1.56, 0.2);
  wg.add(new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.86, 0.9, 0.08)), cream));
  const glass = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(0.7, 0.72)), warm); glass.position.z = 0.046;
  const mH = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.72, 0.055, 0.03)), cream); mH.position.z = 0.055;
  const mV = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.055, 0.74, 0.03)), cream); mV.position.z = 0.055;
  const box = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.92, 0.18, 0.2)), reg.track(makePaperMat({ color: "#8c5c36" })));
  box.position.set(0, -0.54, 0.08);
  for (const [fx, col] of [[-0.24, "#e8645c"], [0, "#f2c84b"], [0.24, "#f4eee2"]] as const) {
    const fl = new THREE.Mesh(reg.track(new THREE.SphereGeometry(0.085, 8, 6)), reg.track(makePaperMat({ color: col })));
    fl.position.set(fx, -0.4, 0.1); wg.add(fl);
  }
  wg.add(glass, mH, mV, box);
  return wg;
}

function buildXDoor(reg: StageTextureRegistry, red: THREE.Material, cream: THREE.Material, side: -1 | 1): THREE.Group {
  const dg = new THREE.Group(); dg.position.set(side * 1.02, 0.96, 0.34); dg.rotation.y = side * -0.52;
  const panel = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.68, 1.92, 0.07)), red);
  const frame = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.76, 2.0, 0.045)), cream); frame.position.z = -0.015;
  for (const ang of [0.36, -0.36]) {
    const brace = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.075, 1.85, 0.095)), cream);
    brace.rotation.z = ang; dg.add(brace);
  }
  dg.add(frame, panel);
  return dg;
}

function buildSchoolhouse(reg: StageTextureRegistry, grainTex: THREE.Texture, moteTex: THREE.Texture): { group: THREE.Group; bell: THREE.Group; glowMat: THREE.MeshBasicMaterial } {
  const g = new THREE.Group(); g.position.set(-1.35, 0, -2.8);
  const red = reg.track(makePaperMat({ color: "#9e3b2b", map: grainTex }));
  const cream = reg.track(makePaperMat({ color: "#f7f2e8" }));
  const shingle = reg.track(makePaperMat({ color: "#6b4431", map: grainTex }));
  const warmMat = reg.track(new THREE.MeshBasicMaterial({ color: "#e9ac4e" }));

  const wall = new THREE.Mesh(reg.track(new THREE.BoxGeometry(5.1, 2.68, 0.35)), red); wall.position.y = 1.34;
  const tri = new THREE.Shape(); tri.moveTo(-2.58, 2.66); tri.lineTo(0, 3.88); tri.lineTo(2.58, 2.66); tri.closePath();
  const gable = new THREE.Mesh(reg.track(new THREE.ExtrudeGeometry(tri, { depth: 0.34, bevelEnabled: false })), red);
  gable.position.z = -0.17;
  const roofL = new THREE.Mesh(reg.track(new THREE.BoxGeometry(3.05, 0.18, 1.15)), shingle);
  roofL.position.set(-1.36, 3.29, -0.02); roofL.rotation.z = 0.44;
  const roofR = roofL.clone(); roofR.position.x = 1.36; roofR.rotation.z = -0.44;

  const doorway = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(1.62, 1.9)), warmMat); doorway.position.set(0, 0.95, 0.19);
  const doorL = buildXDoor(reg, red, cream, -1); const doorR = buildXDoor(reg, red, cream, 1);
  const winL = buildWindow(reg, cream, warmMat, -1.78); const winR = buildWindow(reg, cream, warmMat, 1.78);

  const sign = new THREE.Mesh(reg.track(new THREE.BoxGeometry(2.45, 0.68, 0.09)), reg.track(makePaperMat({ map: reg.track(makeSchoolSignTex()) })));
  sign.position.set(0, 2.34, 0.24);
  const cupolaBase = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.68, 0.62, 0.68)), cream); cupolaBase.position.set(0, 4.08, 0);
  const cupolaRoof = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.6, 0.5, 4)), red); cupolaRoof.position.set(0, 4.62, 0); cupolaRoof.rotation.y = Math.PI / 4;
  const bell = new THREE.Group(); bell.position.set(0, 4.28, 0.06);
  const bellCone = new THREE.Mesh(reg.track(new THREE.ConeGeometry(0.16, 0.24, 12)), reg.track(makePaperMat({ color: "#c99c4a" })));
  bellCone.position.y = -0.12; bell.add(bellCone);

  const glowMat = reg.track(new THREE.MeshBasicMaterial({ map: moteTex, color: "#ffd588", transparent: true, opacity: 0.32, depthWrite: false }));
  const glow = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(3.0, 2.3)), glowMat); glow.position.set(0, 1.15, 0.48);

  g.add(wall, gable, roofL, roofR, doorway, doorL, doorR, winL, winR, sign, cupolaBase, cupolaRoof, bell, glow);
  return { group: g, bell, glowMat };
}

function buildCedarWings(reg: StageTextureRegistry, grainTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const railMat = reg.track(makePaperMat({ color: edgeColorFor("#b5743b") }));
  for (const [start, step, count] of [[-4.8, 1.0, 2], [1.45, 1.15, 4]] as const) {
    for (let i = 0; i < count; i++) {
      const px = start + i * step;
      const post = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.14, 0.96, 0.14)), cedar);
      post.position.set(px, 0.48, -2.35); g.add(post);
      if (i < count - 1) {
        for (const ry of [0.34, 0.72]) {
          const rail = new THREE.Mesh(reg.track(new THREE.BoxGeometry(step + 0.06, 0.1, 0.08)), railMat);
          rail.position.set(px + step / 2, ry, -2.35); g.add(rail);
        }
      }
    }
  }
  ["#e8b83a", "#4e8bc4", "#9e3b2b", "#4e8c58"].forEach((col, i) => {
    const boot = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.15, 0.26, 0.2)), reg.track(makePaperMat({ color: col })));
    boot.position.set(-3.45 + i * 0.22, 0.13, -2.38); g.add(boot);
  });
  return g;
}

function buildSwingSet(reg: StageTextureRegistry, grainTex: THREE.Texture): { group: THREE.Group; swingPivot: THREE.Group } {
  const g = new THREE.Group(); g.position.set(2.95, 0, -1.92); g.rotation.y = -0.32;
  const cedar = reg.track(makePaperMat({ color: "#b5743b", map: grainTex }));
  const topBar = new THREE.Mesh(reg.track(new THREE.BoxGeometry(2.05, 0.12, 0.12)), cedar); topBar.position.y = 2.02;
  for (const sx of [-0.95, 0.95]) {
    for (const [tz, rz] of [[-0.45, 0.22], [0.45, -0.22]] as const) {
      const leg = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.1, 2.22, 0.1)), cedar);
      leg.position.set(sx, 1.04, tz); leg.rotation.x = rz; g.add(leg);
    }
  }
  const swingPivot = new THREE.Group(); swingPivot.position.set(0, 2.02, 0);
  const ropeMat = reg.track(makePaperMat({ color: "#d9c9a8" }));
  for (const rx of [-0.28, 0.28]) {
    const rope = new THREE.Mesh(reg.track(new THREE.CylinderGeometry(0.018, 0.018, 1.44, 6)), ropeMat);
    rope.position.set(rx, -0.72, 0); swingPivot.add(rope);
  }
  const seat = new THREE.Mesh(reg.track(new THREE.BoxGeometry(0.68, 0.06, 0.22)), reg.track(makePaperMat({ color: "#9e3b2b" })));
  seat.position.set(0, -1.44, 0); swingPivot.add(seat);
  g.add(topBar, swingPivot);
  return { group: g, swingPivot };
}

function schoolCameraCue(aspect: number, fovDeg: number, count: number, _ctx: RideContext) {
  const vHalfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const fitDist = (count >= 5 ? 4.85 : 4.35) / Math.max(0.28, vHalfTan * aspect) - 1.85;
  const dist = Math.min(10.6, Math.max(7.6, fitDist));
  return { posX: 0, posY: 1.72 + Math.max(0, dist - 7.6) * 0.06, posZ: dist, lookX: 0, lookY: 1.56 };
}

interface HingeItem { readonly pivot: THREE.Group; readonly spring: FlapSpring; readonly delay: number }

/** Bespoke FARM-09 Farm School & FARM-10 Playground papercraft backdrop (red gambrel facade, X-doors, cupola bell & swing). */
export function createFarmSchoolBackdrop(grainTex: THREE.Texture, moteTex: THREE.Texture): AnimatedBackdropHandle {
  const reg = createStageRegistry(new THREE.TextureLoader(), 1);
  const group = new THREE.Group();
  const sky = new THREE.Mesh(reg.track(new THREE.PlaneGeometry(26, 11)), reg.track(new THREE.MeshBasicMaterial({ map: reg.track(makeSchoolSkyTex()) })));
  sky.position.set(0, 3.3, -4.4);
  const floor = new THREE.Mesh(reg.track(new THREE.BoxGeometry(24, 0.24, 14)), reg.track(makePaperMat({ color: "#a48660", map: grainTex })));
  floor.position.set(0, -0.12, 4.2); floor.receiveShadow = true;
  group.add(sky, floor);

  const hinges: HingeItem[] = [];
  const hillP = new THREE.Group(); hillP.position.set(0, 0, -3.55);
  const hillSlab = makeLayeredSlab(reg, reg.track(makeHillsTex()), { width: 15.6, height: 2.8, color: "#f6f2ea", alphaTest: 0.25, depth: 0.05 });
  hillSlab.position.y = 1.25; hillP.add(hillSlab); group.add(hillP);
  hinges.push({ pivot: hillP, spring: new FlapSpring(0, 0.65, 0), delay: 0.04 });

  const school = buildSchoolhouse(reg, grainTex, moteTex); group.add(school.group);
  hinges.push({ pivot: school.group, spring: new FlapSpring(0, 0.72, 0.12), delay: 0.08 });
  const fences = buildCedarWings(reg, grainTex); group.add(fences);
  hinges.push({ pivot: fences, spring: new FlapSpring(0, 0.68, 0.16), delay: 0.12 });
  const swing = buildSwingSet(reg, grainTex); group.add(swing.group);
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
      school.bell.rotation.z = windSway(elapsedSec, 0.9, -10, 10, 0) * (ctx.active ? 1.4 : 0.45);
      swing.swingPivot.rotation.x = Math.sin(elapsedSec * 1.45) * (ctx.active ? 0.22 : 0.09);
      school.glowMat.opacity = 0.24 + Math.sin(elapsedSec * 1.7) * 0.04 + rms * 0.14;
    },
    getCameraCue: schoolCameraCue,
    dispose() { age = 0; reg.disposeAll(); },
  };
}
