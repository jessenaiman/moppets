/**
 * Weathered cream-white 1990s bare-chassis boombox materials and live 60 fps
 * twin 8-bar cyan/magenta LED EQ visor CanvasTexture for LeadSinger (`102 DU`).
 */
import * as THREE from "three";
import { createProjectedClothMaterial } from "../shared/projectedDelitMaterial.ts";

export interface LeadSingerVisorHandle {
  readonly texture: THREE.CanvasTexture | null;
  update: (level: number, singing: boolean, beat: number, blink01: number) => void;
}

export interface LeadSingerMaterials {
  readonly creamChassis: THREE.Material;
  readonly chrome: THREE.MeshStandardMaterial;
  readonly darkMetal: THREE.MeshStandardMaterial;
  readonly speakerCone: THREE.MeshStandardMaterial;
  readonly visor: THREE.MeshStandardMaterial;
  readonly clearDoor: THREE.MeshStandardMaterial;
  readonly cassetteRed: THREE.MeshStandardMaterial;
  readonly leatherPad: THREE.Material;
  readonly backplate: THREE.MeshStandardMaterial;
  readonly wireRed: THREE.MeshStandardMaterial;
  readonly wireYellow: THREE.MeshStandardMaterial;
  readonly brass: THREE.MeshStandardMaterial;
  readonly visorHandle: LeadSingerVisorHandle;
}

function makeBackplateTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#928d85";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(38,34,30,0.55)";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = "rgba(35,32,28,0.58)";
  ctx.font = "bold 56px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("404", 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawEqEye(
  ctx: CanvasRenderingContext2D,
  x0: number,
  heights: readonly number[],
  blink01: number,
): void {
  const barW = 19;
  const gap = 4;
  const segH = 12;
  const segGap = 4;
  const baseY = 160;
  for (let col = 0; col < 8; col += 1) {
    const x = x0 + col * (barW + gap);
    const activeSegs = blink01 > 0.6 ? 1 : Math.max(1, Math.min(8, Math.round(heights[col]!)));
    for (let row = 0; row < 8; row += 1) {
      const y = baseY - (row + 1) * (segH + segGap);
      if (row < activeSegs) {
        ctx.fillStyle = row >= 5 ? "#ff4fd8" : "#4cf5ff";
      } else {
        ctx.fillStyle = "rgba(76, 245, 255, 0.08)";
      }
      ctx.fillRect(x, y, barW, segH);
    }
  }
}

function createVisorHandle(): LeadSingerVisorHandle {
  if (typeof document === "undefined") return { texture: null, update: () => {} };
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d");
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = "";

  const update = (level: number, singing: boolean, beat: number, blink01: number) => {
    if (!ctx) return;
    const lv = Math.round(level * 12) / 12;
    const bt = Math.round((beat % 1) * 12) / 12;
    const bl = blink01 > 0.6 ? 1 : 0;
    const key = `${lv}:${singing ? 1 : 0}:${bt}:${bl}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.fillStyle = "#101214";
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = "rgba(180, 190, 200, 0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(255, 16, 2, 160);

    const amp = singing ? Math.min(1, 0.38 + lv * 0.72) : 0.22 + lv * 0.35;
    const pulse = 0.5 + 0.5 * Math.sin(bt * Math.PI * 2);
    const leftBars = [1.2, 2.1, 3.6, 5.2, 6.4, 5.5, 3.8, 2.0].map((v, i) =>
      Math.max(1, v * amp + (i % 2 === 0 ? pulse * 1.4 : 0.4)),
    );
    const rightBars = [...leftBars].reverse();
    drawEqEye(ctx, 36, leftBars, bl);
    drawEqEye(ctx, 294, rightBars, bl);
    texture.needsUpdate = true;
  };

  update(0.15, false, 0, 0);
  return { texture, update };
}

export function createLeadSingerMaterials(wireframe = false): LeadSingerMaterials {
  const visorHandle = createVisorHandle();
  const mat = (color: string, roughness: number, metalness: number, map: THREE.Texture | null = null) =>
    new THREE.MeshStandardMaterial({ color, map, roughness, metalness, wireframe });

  return {
    creamChassis: createProjectedClothMaterial({
      baseHex: 0xdfd5bf,
      textureUrl: "/cast/leadsinger/delit-albedo.png",
      roughness: 0.58,
      metalness: 0.14,
      sheen: 0.25,
      wireframe,
    }),
    chrome: mat("#c8ccd0", 0.22, 0.88),
    darkMetal: mat("#3d4045", 0.48, 0.72),
    speakerCone: mat("#242528", 0.84, 0.12),
    visor: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: visorHandle.texture,
      emissive: new THREE.Color("#ffffff"),
      emissiveMap: visorHandle.texture,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.12,
      wireframe,
    }),
    clearDoor: new THREE.MeshStandardMaterial({
      color: "#d8e6ea",
      transparent: true,
      opacity: 0.36,
      roughness: 0.15,
      metalness: 0.1,
      wireframe,
    }),
    cassetteRed: mat("#b82b2b", 0.52, 0.08),
    leatherPad: createProjectedClothMaterial({
      baseHex: 0x282628,
      roughness: 0.78,
      metalness: 0.05,
      sheen: 0.55,
      sheenHex: 0x9999aa,
      wireframe,
    }),
    backplate: mat("#948f87", 0.46, 0.72, makeBackplateTex()),
    wireRed: mat("#b3342c", 0.5, 0.15),
    wireYellow: mat("#d4a42a", 0.5, 0.15),
    brass: mat("#c8a254", 0.3, 0.84),
    visorHandle,
  };
}
