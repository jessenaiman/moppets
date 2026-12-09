/**
 * Materials and live CanvasTexture dot-matrix screen for Tabby (`img2threejs`).
 */
import * as THREE from "three";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

export interface TabbyScreenHandle {
  readonly texture: THREE.CanvasTexture | null;
  update: (eyeOpen01: number, mouthOpen01: number, singing: boolean, level: number, happy01: number) => void;
}

export interface TabbyMaterials {
  readonly bezel: THREE.MeshStandardMaterial;
  readonly backplate: THREE.MeshStandardMaterial;
  readonly screen: THREE.MeshStandardMaterial;
  readonly muzzle: THREE.Material;
  readonly pinkFelt: THREE.Material;
  readonly earOuter: THREE.Material;
  readonly brass: THREE.MeshStandardMaterial;
  readonly coatBase: THREE.Material;
  readonly coatMustard: THREE.Material;
  readonly patchRose: THREE.Material;
  readonly patchSlate: THREE.Material;
  readonly patchOlive: THREE.Material;
  readonly legPlum: THREE.Material;
  readonly legCoral: THREE.Material;
  readonly legDenim: THREE.Material;
  readonly silkCrimson: THREE.MeshStandardMaterial;
  readonly toastCrust: THREE.MeshStandardMaterial;
  readonly toastCrumb: THREE.MeshStandardMaterial;
  readonly cableGrey: THREE.MeshStandardMaterial;
  readonly wireRed: THREE.MeshStandardMaterial;
  readonly wireBlue: THREE.MeshStandardMaterial;
  readonly whisker: THREE.MeshStandardMaterial;
  readonly screenHandle: TabbyScreenHandle;
}

function makeCanvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeFabricTexture(baseHex: string, stripeHex: string, striped = false): THREE.CanvasTexture | null {
  return makeCanvasTex(128, 128, (ctx) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    if (striped) { ctx.fillStyle = stripeHex; for (let y = 8; y < 128; y += 24) ctx.fillRect(0, y, 128, 7); }
    for (let i = 0; i < 360; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
      ctx.fillRect((i * 53) % 128, (i * 97) % 128, 2, 2);
    }
  });
}

function makeBackplateTexture(): THREE.CanvasTexture | null {
  return makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = "#8a857e";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(40,36,32,0.55)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = "rgba(38,34,30,0.52)";
    ctx.font = "bold 54px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("404", 128, 128);
  });
}

function drawDot(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha: number): void {
  ctx.fillStyle = `rgba(98, 247, 255, ${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawEyeMatrix(ctx: CanvasRenderingContext2D, ex: number, ey: number, eyeOpen01: number, happy01: number): void {
  const step = 15;
  for (let gy = -3; gy <= 3; gy += 1) {
    for (let gx = -3; gx <= 3; gx += 1) {
      let lit = false;
      if (eyeOpen01 < 0.28) lit = gy === 0 && Math.abs(gx) <= 3;
      else if (happy01 > 0.45) lit = Math.abs(gx) <= 3 && Math.abs(gy - Math.round(-1.5 + gx * gx * 0.35)) <= 0.6;
      else {
        const r = Math.hypot(gx, gy / Math.max(0.35, eyeOpen01));
        lit = r >= 1.7 && r <= 3.15;
      }
      if (lit) {
        drawDot(ctx, ex + gx * step, ey + gy * step, 5.2, 0.28);
        drawDot(ctx, ex + gx * step, ey + gy * step, 3.3, 0.98);
      }
    }
  }
}

function drawScreenOverlay(ctx: CanvasRenderingContext2D, mouthOpen01: number, singing: boolean, level: number): void {
  const amp = singing || mouthOpen01 > 0.08 ? Math.min(1, Math.max(mouthOpen01, level * 1.15)) : 0;
  if (amp >= 0.06) {
    const rows = amp > 0.45 ? 3 : 2;
    for (let r = 0; r < rows; r += 1) {
      for (let c = -3; c <= 3; c += 1) {
        if (!(Math.abs(c) === 3 && r === rows - 1)) {
          const px = 256 + c * 11;
          const py = 316 + (r - (rows - 1) * 0.5) * 10;
          drawDot(ctx, px, py, 4.4, 0.32);
          drawDot(ctx, px, py, 2.8, 0.96);
        }
      }
    }
  }
  ctx.strokeStyle = "rgba(220,235,240,0.62)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(22, 16); ctx.lineTo(94, 72); ctx.lineTo(132, 118);
  ctx.moveTo(94, 72); ctx.lineTo(154, 48);
  ctx.moveTo(64, 50); ctx.lineTo(38, 128); ctx.lineTo(54, 184);
  ctx.stroke();
}

function createScreenHandle(): TabbyScreenHandle {
  if (typeof document === "undefined") return { texture: null, update: () => {} };
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext("2d");
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = "";

  const update = (eyeOpen01: number, mouthOpen01: number, singing: boolean, level: number, happy01: number) => {
    if (!ctx) return;
    const eo = Math.round(eyeOpen01 * 12) / 12;
    const mo = Math.round(mouthOpen01 * 12) / 12;
    const lv = Math.round(level * 10) / 10;
    const hp = Math.round(happy01 * 4) / 4;
    const key = `${eo}:${mo}:${singing ? 1 : 0}:${lv}:${hp}`;
    if (key === lastKey) return;
    lastKey = key;
    ctx.fillStyle = "#131718";
    ctx.fillRect(0, 0, 512, 384);
    drawEyeMatrix(ctx, 146, 178, eo, hp);
    drawEyeMatrix(ctx, 366, 178, eo, hp);
    drawScreenOverlay(ctx, mo, singing, lv);
    texture.needsUpdate = true;
  };
  update(1, 0, false, 0, 0);
  return { texture, update };
}

export function createTabbyMaterials(wireframe = false): TabbyMaterials {
  const screenHandle = createScreenHandle();
  const woolTex = makeFabricTexture("#d8be9e", "#b89c78");
  const earTex = makeFabricTexture("#b08d67", "#5e4632", true);
  const backTex = makeBackplateTexture();
  const mat = (color: string, roughness = 0.9, metalness = 0.02, map: THREE.Texture | null = null) =>
    new THREE.MeshStandardMaterial({ color, map, roughness, metalness, wireframe });
  const cloth = (hex: number, roughness = 0.9, textureUrl?: string) =>
    createProjectedClothMaterial({ baseHex: hex, textureUrl, roughness, sheen: 0.72, sheenHex: 0xf4e4cc, wireframe });

  return {
    bezel: mat("#8c7d6c", 0.44, 0.56),
    backplate: mat("#9c968e", 0.46, 0.72, backTex),
    screen: new THREE.MeshStandardMaterial({
      color: "#ffffff", map: screenHandle.texture, emissive: new THREE.Color("#48e5f0"),
      emissiveMap: screenHandle.texture, emissiveIntensity: 1.15, roughness: 0.24, metalness: 0.1, wireframe,
    }),
    muzzle: mat("#d8be9e", 0.94, 0.02, woolTex),
    pinkFelt: cloth(0xcc6d7a, 0.92),
    earOuter: mat("#b08d67", 0.93, 0.02, earTex),
    brass: mat("#c8a254", 0.3, 0.84),
    coatBase: cloth(0x8b7256, 0.9, "/cast/tabby/delit-albedo.png"),
    coatMustard: cloth(0xc98e2d, 0.88),
    patchRose: cloth(0xb86e74, 0.9),
    patchSlate: cloth(0x5a6875, 0.89),
    patchOlive: cloth(0x6e7a52, 0.9),
    legPlum: cloth(0x7d4e78, 0.9),
    legCoral: cloth(0xc2594a, 0.88),
    legDenim: cloth(0x4e657d, 0.86),
    silkCrimson: mat("#b82230", 0.36, 0.08),
    toastCrust: mat("#9e6532", 0.92),
    toastCrumb: mat("#e2c48c", 0.94),
    cableGrey: mat("#76797e", 0.58, 0.18),
    wireRed: mat("#b3342c", 0.5, 0.15),
    wireBlue: mat("#2d5b8a", 0.5, 0.15),
    whisker: mat("#d8c6aa", 0.65, 0.1),
    screenHandle,
  };
}
