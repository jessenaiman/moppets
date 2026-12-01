import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ProceduralModelOptions } from "../click/createClickModel";

/**
 * Studio 404 — Clank (`108 DU` / `274 mm`) `/img2threejs` Procedural Three.js Character Factory
 *
 * Rebuilt directly against Clank's orthographic 4K Bible plates (`clank_01..05_*_4k.webp`):
 *  - Zero perspective/projection warping: separate rigid 1990s CRT monitor head, PC tower torso
 *    with animated 5.25" optical CD-ROM tray + silver CD-R disc, rear ATX I/O backplate, draped
 *    multi-panel tattered charcoal dust-cover coat with alpha-mapped frayed hem, Chip's borrowed
 *    2-pin motherboard jumper cap, 40-conductor grey + red-pin-1 IDE ribbon arms, symmetrical
 *    3-prong gold-pin SCSI/D-sub pincer claws, taped square steel peg shins, and sculpted
 *    espresso-brown lace-up work boots planted flush at `Y = 0`.
 *  - Alpha & color-mapped CanvasTextures (`SRGBColorSpace`) for CRT phosphor expressions
 *    (`happy ^ ^`, `sing O`, `surprised [ ]_[ ]` + SMPTE 7-color calibration bar + scanlines),
 *    tactile chin buttons & speaker louvers, blue DB-25 / serial rear I/O ports, torn-edge
 *    masking tape, and frayed woven coat edges; linear `DataTexture` (`NoColorSpace`) for surface
 *    roughness & weave/rib normal maps.
 */

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeHeightNormalRoughness(
  size: number,
  seed: number,
  kind: "enamel" | "linen" | "leather" | "ide",
): { roughnessMap: THREE.DataTexture; normalMap: THREE.DataTexture } {
  const rand = mulberry32(seed);
  const h = new Float32Array(size * size);
  const rData = new Uint8Array(size * size * 4);
  const nData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      let val = 0;
      let rough = 0.72;
      if (kind === "ide") {
        // 40 parallel ribbon conductors along V, ribs across U
        const rib = Math.sin((x / size) * Math.PI * 80);
        val = rib * 0.55 + (rand() - 0.5) * 0.06;
        rough = 0.52 + (1 - Math.abs(rib)) * 0.18;
      } else if (kind === "linen") {
        const warp = Math.sin((x / size) * Math.PI * 96);
        const weft = Math.sin((y / size) * Math.PI * 96);
        val = (warp + weft) * 0.28 + (rand() - 0.5) * 0.25;
        rough = 0.86 + (rand() - 0.5) * 0.1;
      } else if (kind === "leather") {
        const grain = Math.sin(x * 0.37 + rand() * 0.8) * Math.cos(y * 0.41 + rand() * 0.8);
        val = grain * 0.24 + (rand() - 0.5) * 0.18;
        rough = 0.64 + (rand() - 0.5) * 0.18;
      } else {
        const n = (rand() - 0.5) * 0.22;
        val = n;
        rough = 0.58 + (rand() - 0.5) * 0.22;
      }
      h[idx] = val;
      const rb = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rData[idx * 4] = rb;
      rData[idx * 4 + 1] = rb;
      rData[idx * 4 + 2] = rb;
      rData[idx * 4 + 3] = 255;
    }
  }

  const strength = kind === "ide" ? 2.2 : kind === "linen" ? 1.8 : 1.1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp]! - h[y * size + xm]!) * strength;
      const dy = (h[yp * size + x]! - h[ym * size + x]!) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i4 = (y * size + x) * 4;
      nData[i4] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nData[i4 + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nData[i4 + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nData[i4 + 3] = 255;
    }
  }

  const roughnessMap = new THREE.DataTexture(rData, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  const normalMap = new THREE.DataTexture(nData, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.needsUpdate = true;

  return { roughnessMap, normalMap };
}

function makeWeatheredBeigeTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(4041);

  // Warm aged 1990s yellowed putty-beige base (calibrated to clank_01 under studio key light)
  ctx.fillStyle = "#b9a17b";
  ctx.fillRect(0, 0, size, size);

  // Warm grime & yellowed age mottling across panel interior
  for (let i = 0; i < 520; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.025 + rand() * 0.095) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.42 ? "rgba(132,102,64,0.22)" : "rgba(208,188,152,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Edge rust, corner oxidation & pitting speckles
  for (let i = 0; i < 4600; i++) {
    const u = rand() * size;
    const v = rand() * size;
    const edgeDist = Math.min(u, v, size - u, size - v) / size;
    if (edgeDist > 0.18 && rand() > 0.12) continue;
    ctx.globalAlpha = edgeDist < 0.08 ? 0.42 + rand() * 0.5 : 0.12 + rand() * 0.24;
    ctx.fillStyle = rand() > 0.3 ? "#743615" : rand() > 0.5 ? "#4e2510" : "#9c5424";
    const w = (0.002 + rand() * 0.014) * size;
    const h = (0.002 + rand() * 0.011) * size;
    ctx.fillRect(u, v, w, h);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeIdeRibbonTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const lanes = 40;
  const laneW = size / lanes;
  for (let i = 0; i < lanes; i++) {
    const isPin1 = i <= 1;
    ctx.fillStyle = isPin1 ? "#b9332b" : i % 2 === 0 ? "#b8b5ac" : "#9e9b92";
    ctx.fillRect(i * laneW, 0, Math.ceil(laneW), size);
    ctx.fillStyle = "rgba(32,30,28,0.34)";
    ctx.fillRect(i * laneW, 0, Math.max(1, laneW * 0.16), size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeFrayedCoatTextures(size: number): {
  map?: THREE.CanvasTexture;
  alphaMap?: THREE.CanvasTexture;
} {
  if (typeof document === "undefined") return {};
  const cColor = document.createElement("canvas");
  const cAlpha = document.createElement("canvas");
  cColor.width = cColor.height = size;
  cAlpha.width = cAlpha.height = size;
  const ctx = cColor.getContext("2d");
  const actx = cAlpha.getContext("2d");
  if (!ctx || !actx) return {};
  const rand = mulberry32(9404);

  // Charcoal-slate coarse dust-cover weave
  ctx.fillStyle = "#3a3936";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? "rgba(74,72,67,0.32)" : "rgba(24,23,21,0.32)";
    ctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? "rgba(82,79,73,0.24)" : "rgba(20,19,18,0.25)";
    ctx.fillRect(x, 0, 1.5, size);
  }
  // Sun-bleached / dusty shoulder & pocket wear
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.03 + rand() * 0.08) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.4 ? "rgba(112,106,96,0.16)" : "rgba(26,25,23,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Alpha map: solid body (v < 0.86 from top -> canvas y < 0.86*size) with ragged V-notches & hanging warp threads at bottom hem
  actx.fillStyle = "#000000";
  actx.fillRect(0, 0, size, size);
  actx.fillStyle = "#ffffff";
  actx.beginPath();
  actx.moveTo(0, 0);
  actx.lineTo(size, 0);
  const steps = 48;
  for (let s = steps; s >= 0; s--) {
    const x = (s / steps) * size;
    const jag = 0.82 + (Math.sin(s * 1.9) * 0.5 + 0.5) * 0.11 + (rand() - 0.5) * 0.06;
    actx.lineTo(x, jag * size);
  }
  actx.closePath();
  actx.fill();

  // Hanging loose linen threads along the hem
  actx.strokeStyle = "#ffffff";
  for (let t = 0; t < 130; t++) {
    const tx = rand() * size;
    const topY = 0.81 * size;
    const botY = (0.88 + rand() * 0.11) * size;
    actx.lineWidth = Math.max(1, size * 0.003);
    actx.beginPath();
    actx.moveTo(tx, topY);
    actx.quadraticCurveTo(tx + (rand() - 0.5) * 8, (topY + botY) * 0.5, tx + (rand() - 0.5) * 10, botY);
    actx.stroke();
  }

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  const alphaMap = new THREE.CanvasTexture(cAlpha);
  alphaMap.colorSpace = THREE.NoColorSpace;
  return { map, alphaMap };
}

function makeMaskingTapeTextures(size: number): {
  map?: THREE.CanvasTexture;
  alphaMap?: THREE.CanvasTexture;
} {
  if (typeof document === "undefined") return {};
  const cColor = document.createElement("canvas");
  const cAlpha = document.createElement("canvas");
  cColor.width = cColor.height = size;
  cAlpha.width = cAlpha.height = size;
  const ctx = cColor.getContext("2d");
  const actx = cAlpha.getContext("2d");
  if (!ctx || !actx) return {};
  const rand = mulberry32(7712);

  ctx.fillStyle = "#b5945e";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(136,104,58,0.28)" : "rgba(206,180,132,0.22)";
    ctx.fillRect(0, y, size, 1);
  }
  // Subtle dark adhesive edge border along top & bottom of tape strip for crisp visual separation
  ctx.fillStyle = "rgba(68, 48, 24, 0.42)";
  ctx.fillRect(0, 0, size, Math.max(2, size * 0.045));
  ctx.fillRect(0, size - Math.max(2, size * 0.045), size, Math.max(2, size * 0.045));
  ctx.fillStyle = "rgba(148, 114, 68, 0.25)";
  ctx.fillRect(0, size * 0.46, size, size * 0.05);

  // Torn short ends on left/right (u < 0.05 or u > 0.95)
  actx.fillStyle = "#000000";
  actx.fillRect(0, 0, size, size);
  actx.fillStyle = "#ffffff";
  actx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const y = (i / 24) * size;
    const x = (0.02 + rand() * 0.035) * size;
    if (i === 0) actx.moveTo(x, y);
    else actx.lineTo(x, y);
  }
  for (let i = 24; i >= 0; i--) {
    const y = (i / 24) * size;
    const x = (0.98 - rand() * 0.035) * size;
    actx.lineTo(x, y);
  }
  actx.closePath();
  actx.fill();

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  const alphaMap = new THREE.CanvasTexture(cAlpha);
  alphaMap.colorSpace = THREE.NoColorSpace;
  return { map, alphaMap };
}

type CrtMood = "happy" | "sing" | "surprised";

function makeCrtPhosphorFaceTextures(
  size: number,
  mood: CrtMood,
): { map?: THREE.CanvasTexture; alphaMap?: THREE.CanvasTexture } {
  if (typeof document === "undefined") return {};
  const cColor = document.createElement("canvas");
  const cAlpha = document.createElement("canvas");
  cColor.width = cColor.height = size;
  cAlpha.width = cAlpha.height = size;
  const ctx = cColor.getContext("2d");
  const actx = cAlpha.getContext("2d");
  if (!ctx || !actx) return {};

  ctx.fillStyle = "#0b140e";
  ctx.fillRect(0, 0, size, size);
  actx.fillStyle = "#000000";
  actx.fillRect(0, 0, size, size);

  // 1. Top 7-bar SMPTE broadcast color bar strip (grey, yellow, cyan, green, magenta, red, blue)
  const barColors = ["#c8ccc8", "#e8d64a", "#45d9e6", "#54e360", "#dc52d6", "#e04842", "#3a5be0"];
  const stripLeft = size * 0.13;
  const stripW = size * 0.74;
  const stripY = size * 0.085;
  const stripH = size * 0.032;
  const segW = stripW / barColors.length;
  barColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(stripLeft + i * segW, stripY, segW - 1, stripH);
    actx.fillStyle = "#d8d8d8";
    actx.fillRect(stripLeft + i * segW, stripY, segW - 1, stripH);
  });

  // Helper to paint crisp pixel blocks with subtle phosphor glow onto color + alpha maps
  const pxUnit = size / 32;
  const drawPixelGrid = (cells: readonly (readonly [number, number])[], color = "#6fff70") => {
    // Soft bloom pass
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = pxUnit * 1.35;
    ctx.fillStyle = color;
    actx.save();
    actx.shadowColor = "#ffffff";
    actx.shadowBlur = pxUnit * 1.1;
    actx.fillStyle = "#ffffff";
    for (const [gx, gy] of cells) {
      const x = gx * pxUnit;
      const y = gy * pxUnit;
      ctx.fillRect(x + 1, y + 1, pxUnit - 2, pxUnit - 2);
      actx.fillRect(x + 1, y + 1, pxUnit - 2, pxUnit - 2);
    }
    ctx.restore();
    actx.restore();
  };

  const pixels: [number, number][] = [];
  if (mood === "happy") {
    // Arched ^ ^ green pixel eyes (matching clank_01/02/03)
    for (const ox of [7, 20]) {
      pixels.push(
        [ox, 12],
        [ox, 11],
        [ox + 1, 10],
        [ox + 2, 10],
        [ox + 3, 10],
        [ox + 4, 11],
        [ox + 4, 12],
      );
    }
    // Stepped pixel smile
    pixels.push([12, 19], [13, 20], [14, 21], [15, 21], [16, 21], [17, 21], [18, 20], [19, 19]);
  } else if (mood === "sing") {
    // Square 5x5 pixel eyes with 1x1 dark center pupil (matching clank_04) + open singing O mouth
    for (const ox of [7, 20]) {
      for (let dx = 0; dx < 5; dx++) {
        for (let dy = 0; dy < 5; dy++) {
          if (dx >= 1 && dx <= 3 && dy >= 1 && dy <= 3 && dx === 2 && dy === 2) continue;
          if ((dx === 0 || dx === 4) && (dy === 0 || dy === 4)) continue;
          pixels.push([ox + dx, 10 + dy]);
        }
      }
    }
    // Open pixel O mouth for CHIMERA singing
    pixels.push(
      [14, 18],
      [15, 18],
      [16, 18],
      [17, 18],
      [13, 19],
      [18, 19],
      [13, 20],
      [18, 20],
      [14, 21],
      [15, 21],
      [16, 21],
      [17, 21],
    );
  } else {
    // Surprised [ . ] _ [ . ] block eyes + flat mouth when CD-ROM tray pops open (matching clank_05 Beat 3)
    for (const ox of [7, 20]) {
      for (let dx = 0; dx < 4; dx++) {
        for (let dy = 0; dy < 5; dy++) {
          if (dx >= 1 && dx <= 2 && dy >= 3) continue;
          pixels.push([ox + dx, 10 + dy]);
        }
      }
    }
    pixels.push([14, 20], [15, 20], [16, 20], [17, 20]);
  }

  drawPixelGrid(pixels);

  // Subtle horizontal CRT raster scanlines across lit pixels
  ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }

  const map = new THREE.CanvasTexture(cColor);
  map.colorSpace = THREE.SRGBColorSpace;
  const alphaMap = new THREE.CanvasTexture(cAlpha);
  alphaMap.colorSpace = THREE.NoColorSpace;
  return { map, alphaMap };
}

function makeButtonCapTexture(
  kind: "small-beige" | "power-silver" | "db25-blue" | "de9-serial" | "cd-disc",
): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  if (kind === "cd-disc") {
    ctx.fillStyle = "#d8dde2";
    ctx.fillRect(0, 0, 128, 128);
    for (let a = 0; a < 360; a += 4) {
      const rad = (a * Math.PI) / 180;
      ctx.strokeStyle = `hsla(${(a * 2) % 360}, 62%, 74%, 0.26)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(rad) * 62, 64 + Math.sin(rad) * 62);
      ctx.stroke();
    }
    ctx.fillStyle = "#3a3936";
    ctx.beginPath();
    ctx.arc(64, 64, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "db25-blue" || kind === "de9-serial") {
    ctx.fillStyle = kind === "db25-blue" ? "#265985" : "#2f5f53";
    ctx.fillRect(0, 0, 128, 128);
    const cols = kind === "db25-blue" ? 13 : 5;
    for (let row = 0; row < 2; row++) {
      const count = row === 0 ? cols : cols - 1;
      for (let c = 0; c < count; c++) {
        const px = 14 + ((c + (row === 1 ? 0.5 : 0)) / (cols - 1)) * 100;
        const py = row === 0 ? 44 : 84;
        ctx.fillStyle = "#141210";
        ctx.beginPath();
        ctx.arc(px, py, kind === "db25-blue" ? 3.2 : 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#c99e44";
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }
  } else {
    const base = kind === "power-silver" ? "#9a9993" : "#d8ccb2";
    const rim = kind === "power-silver" ? "#5f5e59" : "#9c8767";
    const g = ctx.createRadialGradient(52, 48, 6, 64, 64, 60);
    g.addColorStop(0, kind === "power-silver" ? "#bcbcb5" : "#ebe0c8");
    g.addColorStop(0.76, base);
    g.addColorStop(1, rim);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    if (kind === "power-silver") {
      ctx.strokeStyle = "rgba(42,40,37,0.55)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(64, 64, 24, -Math.PI * 0.3, Math.PI * 1.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(64, 32);
      ctx.lineTo(64, 62);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDrapedCoatPanelGeometry(
  width: number,
  height: number,
  curveDepth: number,
  flareBottom: number,
  sideSign: number,
): THREE.BufferGeometry {
  const segX = 14;
  const segY = 18;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / width + 0.5; // 0..1
    const v = 0.5 - y / height; // 0 top -> 1 bottom hem
    const flare = 1 + v * v * flareBottom;
    const fold = Math.sin(u * Math.PI * 3 + sideSign * 0.5) * 0.008 * v;
    const wrapZ = Math.cos((u - 0.5) * Math.PI) * curveDepth + fold;
    pos.setXYZ(i, x * flare + sideSign * v * 0.012, y - height * 0.5, wrapZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createClankModel(options: ProceduralModelOptions = {}): THREE.Group {
  const wf = Boolean(options.wireframe);
  const texSize = Math.min(1024, Math.max(256, options.textureSize ?? 512));

  const root = new THREE.Group();
  root.name = "Clank";

  // ── Shared Procedural Textures & Physical/Standard Materials ──
  const enamelMaps = makeHeightNormalRoughness(128, 101, "enamel");
  const linenMaps = makeHeightNormalRoughness(128, 202, "linen");
  const leatherMaps = makeHeightNormalRoughness(128, 303, "leather");
  const ideMaps = makeHeightNormalRoughness(128, 404, "ide");

  const beigeMap = makeWeatheredBeigeTexture(texSize);
  const ideMap = makeIdeRibbonTexture(256);
  const coatTex = makeFrayedCoatTextures(texSize);
  const tapeTex = makeMaskingTapeTextures(256);
  const faceHappyTex = makeCrtPhosphorFaceTextures(512, "happy");
  const faceSingTex = makeCrtPhosphorFaceTextures(512, "sing");
  const faceSurpriseTex = makeCrtPhosphorFaceTextures(512, "surprised");

  const smallBtnTex = makeButtonCapTexture("small-beige");
  const powerBtnTex = makeButtonCapTexture("power-silver");
  const db25Tex = makeButtonCapTexture("db25-blue");
  const de9Tex = makeButtonCapTexture("de9-serial");
  const cdDiscTex = makeButtonCapTexture("cd-disc");

  const beigeEnamel = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: beigeMap,
    roughness: 0.62,
    metalness: 0.08,
    roughnessMap: enamelMaps.roughnessMap,
    normalMap: enamelMaps.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    wireframe: wf,
  });

  const rustedTrim = new THREE.MeshStandardMaterial({
    color: 0x8f5b38,
    roughness: 0.78,
    metalness: 0.32,
    roughnessMap: enamelMaps.roughnessMap,
    wireframe: wf,
  });

  const darkRecess = new THREE.MeshStandardMaterial({
    color: 0x22201d,
    roughness: 0.72,
    metalness: 0.36,
    wireframe: wf,
  });

  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0x736b5c,
    roughness: 0.52,
    metalness: 0.56,
    roughnessMap: enamelMaps.roughnessMap,
    wireframe: wf,
  });

  const darkIron = new THREE.MeshStandardMaterial({
    color: 0x524e47,
    roughness: 0.54,
    metalness: 0.7,
    wireframe: wf,
  });

  const goldPinMat = new THREE.MeshStandardMaterial({
    color: 0xd9a83e,
    roughness: 0.28,
    metalness: 0.88,
    wireframe: wf,
  });

  const ideRibbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ideMap,
    roughness: 0.58,
    metalness: 0.06,
    normalMap: ideMaps.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    wireframe: wf,
  });

  const coatFrayedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: coatTex.map,
    alphaMap: coatTex.alphaMap,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.02,
    normalMap: linenMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    wireframe: wf,
  });

  const coatSolidMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: coatTex.map,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.02,
    normalMap: linenMaps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    wireframe: wf,
  });

  const maskingTapeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tapeTex.map,
    alphaMap: tapeTex.alphaMap,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
    wireframe: wf,
  });

  const bootLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x4d3320,
    roughness: 0.68,
    metalness: 0.05,
    roughnessMap: leatherMaps.roughnessMap,
    normalMap: leatherMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    wireframe: wf,
  });

  const bootToeScuffMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e28,
    roughness: 0.6,
    metalness: 0.06,
    roughnessMap: leatherMaps.roughnessMap,
    wireframe: wf,
  });

  const bootRubberSoleMat = new THREE.MeshStandardMaterial({
    color: 0x26221e,
    roughness: 0.92,
    metalness: 0.03,
    wireframe: wf,
  });

  const laceCordMat = new THREE.MeshStandardMaterial({
    color: 0x7c664a,
    roughness: 0.9,
    metalness: 0.0,
    wireframe: wf,
  });

  const crtGlassMat = new THREE.MeshStandardMaterial({
    color: 0x101812,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.14,
    wireframe: wf,
  });

  const makeFaceMat = (
    tex: { map?: THREE.CanvasTexture; alphaMap?: THREE.CanvasTexture },
    initialOpacity: number,
  ) =>
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: tex.map,
      alphaMap: tex.alphaMap,
      transparent: true,
      opacity: initialOpacity,
      depthWrite: false,
      toneMapped: false,
      wireframe: wf,
    });

  const faceHappyMat = makeFaceMat(faceHappyTex, 1);
  const faceSingMat = makeFaceMat(faceSingTex, 0);
  const faceSurpriseMat = makeFaceMat(faceSurpriseTex, 0);

  const smallBtnMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: smallBtnTex,
    roughness: 0.48,
    metalness: 0.08,
    wireframe: wf,
  });

  const powerBtnMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: powerBtnTex,
    roughness: 0.36,
    metalness: 0.62,
    wireframe: wf,
  });

  const db25Mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: db25Tex,
    roughness: 0.44,
    metalness: 0.25,
    wireframe: wf,
  });

  const de9Mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: de9Tex,
    roughness: 0.44,
    metalness: 0.25,
    wireframe: wf,
  });

  const cdDiscMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cdDiscTex,
    roughness: 0.18,
    metalness: 0.82,
    side: THREE.DoubleSide,
    wireframe: wf,
  });

  const jumperPlasticMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.52,
    metalness: 0.08,
    wireframe: wf,
  });

  // ── Helper Builders ──
  const makeBone = (parent: THREE.Object3D, name: string, x: number, y: number, z: number) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };

  const addMesh = (
    parent: THREE.Object3D,
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(x, y, z);
    m.castShadow = options.castShadow ?? true;
    m.receiveShadow = options.receiveShadow ?? true;
    parent.add(m);
    return m;
  };

  const addBox = (
    parent: THREE.Object3D,
    name: string,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.006,
  ) => addMesh(parent, name, new RoundedBoxGeometry(w, h, d, 2, r), mat, x, y, z);

  // ── Joint / Bone Hierarchy (`Y = 0.000` boot soles -> `Y = 0.960` CRT crown) ──
  const rootBone = makeBone(root, "RootBone", 0, 0, 0);
  const pelvisBone = makeBone(rootBone, "PelvisBone", 0, 0.34, 0);
  const cabinetBone = makeBone(pelvisBone, "CabinetBone", 0, 0.16, 0); // PC Tower center at Y=0.50
  const cdTrayBone = makeBone(cabinetBone, "CDTrayBone", 0, 0.098, 0.095);
  const headBone = makeBone(cabinetBone, "HeadBone", 0, 0.195, 0); // Neck gimbal at Y=0.695
  const headTopBone = makeBone(headBone, "HeadTopBone", 0, 0.275, 0); // Crown top at Y=0.970

  // ── 1. PC Tower Torso (`CabinetBone`, zero-warp true rectangular panels) ──
  addBox(cabinetBone, "PC Tower Chassis", beigeEnamel, 0, 0, 0, 0.252, 0.328, 0.196, 0.012);
  addBox(cabinetBone, "PC Front Bezel Frame", beigeEnamel, 0, 0.002, 0.096, 0.238, 0.312, 0.018, 0.008);

  // 4 corner recessed Philips screws on front tower face
  for (const sx of [-0.104, 0.104]) {
    for (const sy of [-0.138, 0.14]) {
      const sc = addMesh(
        cabinetBone,
        "Tower Bezel Screw",
        new THREE.CylinderGeometry(0.0055, 0.0055, 0.005, 12),
        darkIron,
        sx,
        sy,
        0.105,
      );
      sc.rotation.x = Math.PI / 2;
    }
  }

  // Upper 5.25" Optical CD-ROM Drive Bay + Animated Sliding Drawer + Silver CD-R Disc
  addBox(cabinetBone, "CD-ROM Bay Recess", darkRecess, 0, 0.098, 0.101, 0.188, 0.056, 0.016, 0.003);
  addBox(cdTrayBone, "CD-ROM Tray Faceplate", beigeEnamel, 0, 0, 0.012, 0.178, 0.044, 0.01, 0.003);
  addBox(cdTrayBone, "CD-ROM Eject Button", smallBtnMat, 0.062, -0.01, 0.018, 0.024, 0.01, 0.005, 0.002);
  addBox(cdTrayBone, "CD-ROM Tray Platter", darkIron, 0, -0.012, -0.055, 0.162, 0.006, 0.132, 0.002);
  const cdDisc = addMesh(
    cdTrayBone,
    "Heavy Riff 404 CD-R",
    new THREE.CylinderGeometry(0.062, 0.062, 0.0018, 28),
    cdDiscMat,
    0,
    -0.007,
    -0.052,
  );
  cdDisc.castShadow = false;

  // Lower 3.5" Drive Bay + Eject Pill Button
  addBox(cabinetBone, "3.5-Inch Drive Bay", beigeEnamel, 0, 0.036, 0.103, 0.182, 0.054, 0.01, 0.003);
  addBox(cabinetBone, "3.5-Inch Bay Seam", darkRecess, 0, 0.065, 0.104, 0.184, 0.003, 0.006, 0.001);
  addBox(cabinetBone, "3.5-Inch Bay Button", smallBtnMat, 0.066, 0.048, 0.109, 0.026, 0.011, 0.006, 0.003);

  // Crossed Torn-Edge Masking Tape X Patch on Lower Left Chest
  const chestTapeA = addMesh(
    cabinetBone,
    "Chest Masking Tape Strip A",
    new THREE.PlaneGeometry(0.145, 0.034),
    maskingTapeMat,
    -0.032,
    -0.034,
    0.111,
  );
  chestTapeA.rotation.z = 0.24;
  const chestTapeB = addMesh(
    cabinetBone,
    "Chest Masking Tape Strip B",
    new THREE.PlaneGeometry(0.125, 0.032),
    maskingTapeMat,
    -0.042,
    -0.038,
    0.112,
  );
  chestTapeB.rotation.z = -1.12;

  // Lower Right Horizontal Intake Louvers + Reset Recess
  for (let i = 0; i < 4; i++) {
    addBox(cabinetBone, "Tower Intake Slot", darkRecess, 0.038, -0.088 - i * 0.015, 0.104, 0.112, 0.007, 0.008, 0.002);
  }
  const resetRing = addMesh(
    cabinetBone,
    "Tower Reset Socket",
    new THREE.CylinderGeometry(0.009, 0.009, 0.006, 14),
    brushedSteel,
    -0.068,
    -0.108,
    0.105,
  );
  resetRing.rotation.x = Math.PI / 2;

  // Rear ATX I/O Backplate (`180°` Rear Turnaround: PSU Fan, IEC C14 Power, Blue DB-25, Dual DE-9 Serials)
  addBox(cabinetBone, "Rear ATX Backplate", brushedSteel, 0, 0.008, -0.098, 0.194, 0.268, 0.01, 0.003);
  addBox(cabinetBone, "IEC C14 AC Power Inlet", darkRecess, 0.046, 0.094, -0.103, 0.062, 0.044, 0.012, 0.004);
  for (const px of [-0.014, 0, 0.014]) {
    addBox(cabinetBone, "IEC Prong Pin", brushedSteel, 0.046 + px, px === 0 ? 0.101 : 0.089, -0.105, 0.004, 0.01, 0.008, 0.001);
  }
  // Honeycomb PSU exhaust dots
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const hole = addMesh(
        cabinetBone,
        "PSU Exhaust Grille Hole",
        new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6),
        darkRecess,
        -0.066 + c * 0.014 + (r % 2) * 0.005,
        0.116 - r * 0.012,
        -0.103,
      );
      hole.rotation.x = Math.PI / 2;
    }
  }
  // Color-mapped Blue DB-25 Parallel Port + Dual DE-9 Serial Ports + Expansion Slots
  addBox(cabinetBone, "DB-25 Parallel Port Shell", brushedSteel, 0, 0.022, -0.104, 0.126, 0.026, 0.012, 0.004);
  addMesh(cabinetBone, "DB-25 Blue Socket Face", new THREE.PlaneGeometry(0.108, 0.018), db25Mat, 0, 0.022, -0.111).rotation.y = Math.PI;
  for (const sy of [-0.028, -0.068]) {
    addBox(cabinetBone, "DE-9 Serial Port Shell", brushedSteel, -0.028, sy, -0.104, 0.068, 0.024, 0.012, 0.004);
    addMesh(cabinetBone, "DE-9 Socket Face", new THREE.PlaneGeometry(0.052, 0.016), de9Mat, -0.028, sy, -0.111).rotation.y = Math.PI;
  }
  for (let s = 0; s < 3; s++) {
    addBox(cabinetBone, "PCI Vent Slot", darkRecess, 0.046 + s * 0.015, -0.052, -0.103, 0.006, 0.078, 0.008, 0.002);
  }

  // ── 2. Draped Tattered Charcoal-Linen Dust-Cover Coat + Chip's Borrowed Jumper Cap ──
  const coatGroup = new THREE.Group();
  coatGroup.name = "Charcoal Dust-Cover Coat";
  cabinetBone.add(coatGroup);

  const leftFrontCoat = addMesh(
    coatGroup,
    "Coat Front Panel Left",
    buildDrapedCoatPanelGeometry(0.082, 0.362, 0.018, 0.36, 1),
    coatFrayedMat,
    0.132,
    0.162,
    0.108,
  );
  leftFrontCoat.rotation.set(0, 0.28, -0.06);

  const rightFrontCoat = addMesh(
    coatGroup,
    "Coat Front Panel Right",
    buildDrapedCoatPanelGeometry(0.082, 0.362, 0.018, 0.36, -1),
    coatFrayedMat,
    -0.132,
    0.162,
    0.108,
  );
  rightFrontCoat.rotation.set(0, -0.28, 0.06);

  for (const side of [-1, 1]) {
    const sideName = side > 0 ? "Left" : "Right";
    const sideCoat = addMesh(
      coatGroup,
      `Coat Flank Panel (${sideName})`,
      buildDrapedCoatPanelGeometry(0.205, 0.358, 0.018, 0.28, side),
      coatFrayedMat,
      side * 0.136,
      0.158,
      0,
    );
    sideCoat.rotation.y = side * (Math.PI / 2);
    sideCoat.rotation.z = side * 0.09;

    // Softly sloped notched coat collar & lapel (matching coat weave color seamlessly!)
    const lapel = addBox(
      coatGroup,
      `Coat Collar Lapel (${sideName})`,
      coatSolidMat,
      side * 0.118,
      0.164,
      0.036,
      0.068,
      0.024,
      0.186,
      0.008,
    );
    lapel.rotation.z = side * -0.24;
    lapel.rotation.y = side * 0.12;
  }

  // Rear coat yoke above & flanking the exposed ATX backplate (matching clank_02 Rear view!)
  addBox(coatGroup, "Coat Rear Shoulder Yoke", coatSolidMat, 0, 0.162, -0.078, 0.268, 0.034, 0.062, 0.01);
  for (const side of [-1, 1]) {
    const rearFlap = addMesh(
      coatGroup,
      `Coat Rear Tail (${side > 0 ? "Left" : "Right"})`,
      buildDrapedCoatPanelGeometry(0.082, 0.352, 0.014, 0.24, -side),
      coatFrayedMat,
      side * 0.124,
      0.158,
      -0.106,
    );
    rearFlap.rotation.y = Math.PI + side * -0.14;
  }

  // Shoulder masking-tape patch on character-left (+X) collar (matching clank_01 & clank_02)
  const collarTape = addMesh(
    coatGroup,
    "Shoulder Collar Tape",
    new THREE.PlaneGeometry(0.064, 0.032),
    maskingTapeMat,
    0.116,
    0.174,
    0.068,
  );
  collarTape.rotation.set(-1.18, 0.18, -0.28);

  // Coat button + Chip's Borrowed 2-Pin Motherboard Jumper Cap (matching clank_03 Panel 3!)
  const coatBtn = addMesh(
    coatGroup,
    "Charcoal Coat Button",
    new THREE.CylinderGeometry(0.011, 0.011, 0.005, 16),
    darkRecess,
    -0.118,
    0.022,
    0.126,
  );
  coatBtn.rotation.x = Math.PI / 2;

  const jumperGroup = new THREE.Group();
  jumperGroup.name = "Chip Borrowed 2-Pin Jumper Cap";
  jumperGroup.position.set(0.116, -0.048, 0.125);
  jumperGroup.rotation.z = 0.14;
  coatGroup.add(jumperGroup);
  addBox(jumperGroup, "Jumper Shunt Housing", jumperPlasticMat, 0, 0, 0, 0.014, 0.022, 0.01, 0.002);
  for (const px of [-0.0032, 0.0032]) {
    addMesh(
      jumperGroup,
      "Jumper Gold Header Pin",
      new THREE.CylinderGeometry(0.0012, 0.0012, 0.038, 8),
      goldPinMat,
      px,
      0.004,
      0,
    );
  }

  // ── 3. Mechanical Neck Gimbal & 1990s CRT Monitor Head (`HeadBone`) ──
  addMesh(
    cabinetBone,
    "Neck Base Collar",
    new THREE.CylinderGeometry(0.056, 0.064, 0.022, 20),
    brushedSteel,
    0,
    0.172,
    0,
  );
  const neckBracket = addBox(headBone, "Neck U-Gimbal Yoke", darkIron, 0, -0.004, 0, 0.078, 0.052, 0.068, 0.008);
  const neckBolt = addMesh(
    neckBracket,
    "Neck Pivot Bolt",
    new THREE.CylinderGeometry(0.016, 0.016, 0.104, 16),
    brushedSteel,
    0,
    0.004,
    0,
  );
  neckBolt.rotation.z = Math.PI / 2;

  // Front CRT Monitor Bezel (hollow 4-rail front window so the recessed phosphor screen is NEVER clipped by a solid box!)
  const crtCenterY = 0.142;
  const screenY = crtCenterY + 0.018;
  addBox(headBone, "CRT Front Bezel Body", beigeEnamel, 0, crtCenterY, 0.022, 0.348, 0.278, 0.142, 0.022);
  addBox(headBone, "CRT Bezel Top Rail", beigeEnamel, 0, crtCenterY + 0.123, 0.1, 0.348, 0.032, 0.022, 0.01);
  addBox(headBone, "CRT Bezel Chin Rail", beigeEnamel, 0, crtCenterY - 0.106, 0.1, 0.348, 0.066, 0.022, 0.012);
  for (const side of [-1, 1]) {
    addBox(
      headBone,
      `CRT Bezel Side Rail (${side > 0 ? "Right" : "Left"})`,
      beigeEnamel,
      side * 0.154,
      screenY,
      0.1,
      0.04,
      0.204,
      0.022,
      0.01,
    );
  }
  addBox(headBone, "CRT Mid Housing", beigeEnamel, 0, crtCenterY + 0.004, -0.058, 0.312, 0.244, 0.118, 0.022);
  addBox(headBone, "CRT Rear Cathode Shell", beigeEnamel, 0, crtCenterY + 0.008, -0.118, 0.264, 0.204, 0.088, 0.024);

  // Rear & Side Cooling Louvers on CRT Housing
  for (let i = 0; i < 7; i++) {
    addBox(headBone, "CRT Rear Cooling Vent", darkRecess, 0, crtCenterY + 0.068 - i * 0.016, -0.16, 0.178, 0.006, 0.008, 0.002);
    for (const side of [-1, 1]) {
      addBox(
        headBone,
        "CRT Side Cooling Vent",
        darkRecess,
        side * 0.156,
        crtCenterY + 0.052 - i * 0.015,
        -0.056,
        0.008,
        0.006,
        0.096,
        0.002,
      );
    }
  }

  // Bezel Corner Screws + Top-Right Masking-Tape Corner Strip (viewer-left = character +X = -X? Wait: viewer-left in front 0° view when facing +Z is `-X`! Let's verify: camera at +Z looking -Z has +X on viewer-RIGHT and -X on viewer-LEFT!)
  // Looking at clank_01 & clank_04: viewer-LEFT top corner of CRT bezel has the diagonal masking tape!
  // With forward=+Z, Y=up, right-handed Three.js camera at +Z looking toward 0: viewer-LEFT is `-X`!
  for (const sx of [-0.148, 0.148]) {
    for (const sy of [crtCenterY - 0.112, crtCenterY + 0.114]) {
      const bScrew = addMesh(
        headBone,
        "CRT Bezel Corner Screw",
        new THREE.CylinderGeometry(0.006, 0.006, 0.006, 12),
        darkIron,
        sx,
        sy,
        0.108,
      );
      bScrew.rotation.x = Math.PI / 2;
    }
  }

  const bezelTape = addMesh(
    headBone,
    "CRT Corner Masking Tape",
    new THREE.PlaneGeometry(0.092, 0.038),
    maskingTapeMat,
    -0.118,
    crtCenterY + 0.102,
    0.111,
  );
  bezelTape.rotation.set(-0.06, -0.1, 0.72);
  const bezelTapeTop = addMesh(
    headBone,
    "CRT Top Wrap Masking Tape",
    new THREE.PlaneGeometry(0.054, 0.036),
    maskingTapeMat,
    -0.092,
    crtCenterY + 0.141,
    0.082,
  );
  bezelTapeTop.rotation.set(-Math.PI / 2 + 0.05, 0, -0.32);

  // Recessed Screen Aperture (front face at Z = 0.097 inside the open 4-rail bezel window — full edge-to-edge screen!)
  addBox(headBone, "CRT Inner Bezel Aperture", darkRecess, 0, screenY, 0.092, 0.286, 0.198, 0.01, 0.012);

  const curvedScreenGeo = new THREE.PlaneGeometry(0.272, 0.186, 14, 12);
  const sPos = curvedScreenGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i) / 0.136;
    const y = sPos.getY(i) / 0.093;
    const bulge = Math.max(0, 1 - 0.48 * (x * x + y * y)) * 0.007;
    sPos.setZ(i, bulge);
  }
  curvedScreenGeo.computeVertexNormals();

  addMesh(headBone, "CRT Smoked Phosphor Tube", curvedScreenGeo, crtGlassMat, 0, screenY, 0.099);

  const faceHappyMesh = addMesh(headBone, "CrtFaceHappy", curvedScreenGeo, faceHappyMat, 0, screenY, 0.1005);
  const faceSingMesh = addMesh(headBone, "CrtFaceSing", curvedScreenGeo, faceSingMat, 0, screenY, 0.101);
  const faceSurpriseMesh = addMesh(headBone, "CrtFaceSurprise", curvedScreenGeo, faceSurpriseMat, 0, screenY, 0.1015);
  faceHappyMesh.renderOrder = 4;
  faceSingMesh.renderOrder = 5;
  faceSurpriseMesh.renderOrder = 6;

  // Chin Control Strip: 7 Speaker Louvers (viewer-left = -X), 4 Tactile Round Buttons + 1 Large Silver Power Button (viewer-right = +X)
  const chinY = crtCenterY - 0.106;
  for (let i = 0; i < 7; i++) {
    addBox(
      headBone,
      "CRT Chin Speaker Louver",
      darkRecess,
      -0.132 + i * 0.0095,
      chinY,
      0.108,
      0.0045,
      0.024,
      0.008,
      0.001,
    );
  }
  for (let b = 0; b < 4; b++) {
    const bx = 0.016 + b * 0.022;
    const collar = addMesh(
      headBone,
      `CRT Tactile Button Collar ${b + 1}`,
      new THREE.CylinderGeometry(0.0082, 0.0082, 0.004, 16),
      darkRecess,
      bx,
      chinY,
      0.108,
    );
    collar.rotation.x = Math.PI / 2;
    const cap = addMesh(
      headBone,
      `CRT Tactile Button ${b + 1}`,
      new THREE.CylinderGeometry(0.0068, 0.0072, 0.009, 18),
      smallBtnMat,
      bx,
      chinY,
      0.111,
    );
    cap.rotation.x = Math.PI / 2;
  }
  const pwrCollar = addMesh(
    headBone,
    "CRT Power Button Recess",
    new THREE.CylinderGeometry(0.0155, 0.0155, 0.005, 20),
    darkRecess,
    0.118,
    chinY,
    0.108,
  );
  pwrCollar.rotation.x = Math.PI / 2;
  const pwrBtn = addMesh(
    headBone,
    "CRT Power Button",
    new THREE.CylinderGeometry(0.0128, 0.0135, 0.01, 22),
    powerBtnMat,
    0.118,
    chinY,
    0.111,
  );
  pwrBtn.rotation.x = Math.PI / 2;

  // ── 4. Mirrored Left (+X) & Right (-X) IDE-Ribbon Arms + 3-Prong Gold-Pin SCSI Claws & Taped Legs/Boots ──
  // Per `/img2threejs` chirality law: character's own Left is `+X`, Right is `-X`, mirrored cleanly!
  for (const side of [1, -1] as const) {
    const sideName = side > 0 ? "Left" : "Right";

    // Shoulder + Tattered Charcoal Short Sleeve (positive side*0.40 rotates -Y arms OUTWARD +23° outside the coat!)
    const shoulder = makeBone(cabinetBone, `Shoulder${sideName}`, side * 0.156, 0.122, 0.012);
    shoulder.rotation.z = side * 0.4;

    const sleeveCone = addMesh(
      shoulder,
      `Tattered Coat Sleeve (${sideName})`,
      new THREE.CylinderGeometry(0.048, 0.074, 0.138, 16, 1, true),
      coatFrayedMat,
      0,
      -0.046,
      0,
    );
    sleeveCone.rotation.z = side * -0.05;

    // Upper 40-Conductor Flat IDE Ribbon Arm (ribbon flat face oriented forward/outward so all 40 conductors + red Pin-1 edge read clearly!)
    const upperIde = addBox(
      shoulder,
      `Upper IDE Ribbon Cable (${sideName})`,
      ideRibbonMat,
      0,
      -0.095,
      0,
      0.056,
      0.138,
      0.014,
      0.003,
    );
    upperIde.rotation.y = side * -0.35;

    const elbow = makeBone(shoulder, `Elbow${sideName}`, 0, -0.152, 0.006);
    elbow.rotation.x = -0.14;
    elbow.rotation.z = side * -0.12;

    const foreIde = addBox(
      elbow,
      `Forearm IDE Ribbon Cable (${sideName})`,
      ideRibbonMat,
      0,
      -0.058,
      0.006,
      0.054,
      0.122,
      0.014,
      0.003,
    );
    foreIde.rotation.y = side * -0.32;

    // Wrist IDC 40-Pin Crimp Connector + Brushed-Steel 2-Bolt SCSI Palm Block
    const wrist = makeBone(elbow, `Wrist${sideName}`, 0, -0.118, 0.012);
    addBox(wrist, `IDC Ribbon Crimp Collar (${sideName})`, darkIron, 0, 0.008, 0, 0.068, 0.022, 0.032, 0.004);
    addBox(wrist, `SCSI Palm Manifold (${sideName})`, brushedSteel, 0, -0.024, 0, 0.092, 0.042, 0.056, 0.007);
    for (const bx of [-0.024, 0.024]) {
      const bolt = addMesh(
        wrist,
        `SCSI Palm Bolt (${sideName})`,
        new THREE.CylinderGeometry(0.008, 0.008, 0.062, 14),
        rustedTrim,
        bx,
        -0.024,
        0,
      );
      bolt.rotation.x = Math.PI / 2;
    }

    // Symmetrical 3-Prong Articulated SCSI / D-Sub Connector Fingers (open C-claw splay with clear daylight between fingers!)
    const fingerSpecs = [
      { label: "Outer", ox: side * 0.036, splayZ: side * 0.34, curlZ: side * -0.42, boneName: `ClawOuter${sideName}` },
      { label: "Center", ox: 0, splayZ: 0, curlZ: 0, boneName: `ClawCenter${sideName}` },
      { label: "Inner", ox: side * -0.036, splayZ: side * -0.34, curlZ: side * 0.42, boneName: `ClawInner${sideName}` },
    ];
    for (const fs of fingerSpecs) {
      const fBone = makeBone(wrist, fs.boneName, fs.ox, -0.044, 0);
      fBone.rotation.z = fs.splayZ;
      addBox(fBone, `SCSI Proximal Phalanx ${fs.label} (${sideName})`, brushedSteel, 0, -0.026, 0, 0.02, 0.052, 0.032, 0.004);
      const knuckle = new THREE.Group();
      knuckle.position.set(0, -0.05, 0);
      knuckle.rotation.z = fs.curlZ;
      fBone.add(knuckle);
      addBox(knuckle, `SCSI D-Sub Housing ${fs.label} (${sideName})`, brushedSteel, 0, -0.028, 0, 0.02, 0.056, 0.034, 0.004);
      // Recessed D-sub cavity + gleaming gold connector pins inside
      const faceSign = fs.ox === 0 ? 1 : -Math.sign(fs.ox);
      addBox(
        knuckle,
        `D-Sub Socket Recess ${fs.label} (${sideName})`,
        darkRecess,
        faceSign * 0.009,
        -0.028,
        0,
        0.007,
        0.044,
        0.022,
        0.002,
      );
      for (let p = 0; p < 5; p++) {
        addBox(
          knuckle,
          `D-Sub Gold Pin (${sideName})`,
          goldPinMat,
          faceSign * 0.01,
          -0.012 - p * 0.008,
          -0.004 + (p % 2) * 0.008,
          0.005,
          0.003,
          0.004,
          0.001,
        );
      }
    }

    // ── Taped Square Steel Peg Legs & Sculpted Lace-Up Work Boots (`Y = 0.000` grounded!) ──
    const thigh = makeBone(pelvisBone, `Thigh${sideName}`, side * 0.078, 0, 0);
    addBox(thigh, `Hip Clevis Bracket (${sideName})`, darkIron, 0, -0.022, 0, 0.058, 0.056, 0.062, 0.006);
    addBox(thigh, `Upper Steel Peg (${sideName})`, brushedSteel, 0, -0.072, 0, 0.048, 0.095, 0.052, 0.004);

    const shin = makeBone(thigh, `Shin${sideName}`, 0, -0.125, 0);
    addBox(shin, `Lower Steel Shin Peg (${sideName})`, brushedSteel, 0, -0.052, 0, 0.048, 0.118, 0.052, 0.004);

    // Crisscrossed Masking Tape Wraps around Steel Shin Post (matching clank_03 Panel 4)
    const shinTape1 = addBox(shin, `Shin Masking Tape Upper (${sideName})`, maskingTapeMat, 0, -0.028, 0, 0.054, 0.044, 0.058, 0.004);
    shinTape1.rotation.z = side * 0.16;
    const shinTape2 = addBox(shin, `Shin Masking Tape Lower (${sideName})`, maskingTapeMat, 0, -0.068, 0, 0.055, 0.042, 0.059, 0.004);
    shinTape2.rotation.z = side * -0.18;

    // Boot Bone at `Y = 0.095` above floor (`0.34 - 0.125 - 0.120 = 0.095`) -> Sole bottom sits at exact `Y = 0.000`!
    const boot = makeBone(shin, `Boot${sideName}`, 0, -0.12, 0);

    // Inner ankle seal collar (zero gap!)
    addMesh(boot, `Boot Ankle Collar Seal (${sideName})`, new THREE.CylinderGeometry(0.042, 0.048, 0.036, 20), darkRecess, 0, 0.024, 0);
    // Boot cuff & shaft
    addMesh(boot, `Work Boot Cuff (${sideName})`, new THREE.CylinderGeometry(0.058, 0.064, 0.076, 22), bootLeatherMat, 0, -0.004, 0.002);
    // Padded tongue
    const tongue = addBox(boot, `Boot Tongue (${sideName})`, bootLeatherMat, 0, -0.008, 0.046, 0.048, 0.078, 0.022, 0.008);
    tongue.rotation.x = -0.32;
    // Vamp + single smooth rounded work-boot toe box (no side corner pokes!)
    addBox(boot, `Boot Vamp (${sideName})`, bootLeatherMat, 0, -0.042, 0.018, 0.098, 0.056, 0.112, 0.024);
    const toeCap = addMesh(boot, `Boot Toe Box (${sideName})`, new THREE.SphereGeometry(0.058, 24, 18), bootToeScuffMat, 0, -0.052, 0.076);
    toeCap.scale.set(1.04, 0.74, 1.22);
    // Heel counter + welt + lugged rubber sole (`bottom = -0.095` -> exact `Y = 0.000`!)
    addBox(boot, `Boot Heel Counter (${sideName})`, bootLeatherMat, 0, -0.042, -0.026, 0.112, 0.064, 0.078, 0.018);
    addBox(boot, `Boot Leather Welt (${sideName})`, rustedTrim, 0, -0.072, 0.032, 0.128, 0.012, 0.214, 0.006);
    addBox(boot, `Boot Rubber Outsole (${sideName})`, bootRubberSoleMat, 0, -0.084, 0.032, 0.132, 0.016, 0.222, 0.006);
    // Outsole tread lugs (`minY = -0.095`)
    for (let l = 0; l < 5; l++) {
      addBox(
        boot,
        `Boot Sole Lug (${sideName})`,
        bootRubberSoleMat,
        0,
        -0.092,
        -0.054 + l * 0.042,
        0.128,
        0.006,
        0.022,
        0.002,
      );
    }

    // 4 Brass Eyelets per side + Crisscrossed Tan Laces + Bow Loops (matching clank_03 Panel 4!)
    for (let e = 0; e < 4; e++) {
      const ey = 0.018 - e * 0.016;
      const ez = 0.048 + e * 0.014;
      for (const ex of [-0.031, 0.031]) {
        const eyelet = addMesh(
          boot,
          `Boot Brass Eyelet (${sideName})`,
          new THREE.TorusGeometry(0.0048, 0.0016, 8, 14),
          goldPinMat,
          ex,
          ey,
          ez,
        );
        eyelet.rotation.x = -0.45;
      }
      if (e < 3) {
        const zMid = ez + 0.008;
        const yMid = ey - 0.008;
        for (const cross of [-1, 1]) {
          const lace = addMesh(
            boot,
            `Boot Lace Cross (${sideName})`,
            new THREE.CylinderGeometry(0.0026, 0.0026, 0.066, 8),
            laceCordMat,
            0,
            yMid,
            zMid + 0.004,
          );
          lace.rotation.z = Math.PI / 2 + cross * 0.25;
          lace.rotation.y = cross * 0.18;
        }
      }
    }
    for (const loopSide of [-1, 1]) {
      const bow = addMesh(
        boot,
        `Boot Lace Bow (${sideName})`,
        new THREE.TorusGeometry(0.012, 0.0025, 8, 16),
        laceCordMat,
        loopSide * 0.015,
        0.022,
        0.054,
      );
      bow.scale.set(1.3, 0.72, 1);
      bow.rotation.set(-0.3, loopSide * 0.35, loopSide * -0.28);
    }
  }

  // ── 5. Authored 5-Clip Stage & Inspector Animation Suite (`AnimationMixer`) ──
  const qFromEuler = (rx: number, ry: number, rz: number): [number, number, number, number] => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "XYZ"));
    return [q.x, q.y, q.z, q.w];
  };
  const qTrack = (nodeName: string, times: number[], eulers: [number, number, number][]) =>
    new THREE.QuaternionKeyframeTrack(
      `${nodeName}.quaternion`,
      times,
      eulers.flatMap(([rx, ry, rz]) => qFromEuler(rx, ry, rz)),
    );
  const vTrack = (nodeName: string, times: number[], vecs: [number, number, number][]) =>
    new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, vecs.flat());
  const nTrack = (path: string, times: number[], values: number[]) =>
    new THREE.NumberKeyframeTrack(path, times, values);

  // Clip 1: `idle` — calm heavy-booted breathing, slow CRT monitor scan, subtle SCSI claw flex
  const idleClip = new THREE.AnimationClip("idle", 3.6, [
    vTrack("PelvisBone", [0, 0.9, 1.8, 2.7, 3.6], [
      [0, 0.34, 0],
      [0, 0.336, 0],
      [0, 0.34, 0],
      [0, 0.336, 0],
      [0, 0.34, 0],
    ]),
    qTrack("HeadBone", [0, 1.2, 2.4, 3.6], [
      [0.02, -0.05, 0],
      [-0.01, 0.06, 0.02],
      [0.02, -0.02, -0.02],
      [0.02, -0.05, 0],
    ]),
    qTrack("ShoulderLeft", [0, 1.8, 3.6], [
      [0, 0, 0.4],
      [0.04, 0, 0.44],
      [0, 0, 0.4],
    ]),
    qTrack("ShoulderRight", [0, 1.8, 3.6], [
      [0, 0, -0.4],
      [0.04, 0, -0.44],
      [0, 0, -0.4],
    ]),
    nTrack("CrtFaceHappy.material.opacity", [0, 3.6], [1, 1]),
    nTrack("CrtFaceSing.material.opacity", [0, 3.6], [0, 0]),
    nTrack("CrtFaceSurprise.material.opacity", [0, 3.6], [0, 0]),
  ]);

  // Clip 2: `sing` — heavy-metal tenor groove, glowing square eyes + open pixel O mouth on phrases
  const singClip = new THREE.AnimationClip("sing", 3.2, [
    vTrack("PelvisBone", [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2], [
      [0, 0.34, 0],
      [0, 0.328, 0],
      [0, 0.342, 0],
      [0, 0.328, 0],
      [0, 0.342, 0],
      [0, 0.328, 0],
      [0, 0.342, 0],
      [0, 0.328, 0],
      [0, 0.34, 0],
    ]),
    qTrack("CabinetBone", [0, 0.8, 1.6, 2.4, 3.2], [
      [0, 0, 0],
      [0.05, 0.04, -0.03],
      [-0.02, -0.04, 0.03],
      [0.05, 0.03, -0.02],
      [0, 0, 0],
    ]),
    qTrack("HeadBone", [0, 0.4, 0.8, 1.6, 2.4, 3.2], [
      [0, 0, 0],
      [0.09, 0.04, 0],
      [-0.04, 0.02, 0.03],
      [0.08, -0.05, -0.03],
      [-0.03, 0.04, 0.02],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.28, 0, 0.42],
      [-0.62, 0.1, 0.48],
      [-0.32, 0, 0.42],
      [-0.68, 0.12, 0.5],
      [-0.28, 0, 0.42],
    ]),
    qTrack("ShoulderRight", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.18, 0, -0.4],
      [-0.38, -0.08, -0.45],
      [-0.2, 0, -0.4],
      [-0.42, -0.08, -0.46],
      [-0.18, 0, -0.4],
    ]),
    qTrack("ElbowLeft", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.45, 0, -0.1],
      [-0.85, 0, -0.12],
      [-0.4, 0, -0.1],
      [-0.9, 0, -0.12],
      [-0.45, 0, -0.1],
    ]),
    nTrack("CrtFaceHappy.material.opacity", [0, 0.18, 0.25, 2.9, 3.05, 3.2], [1, 1, 0, 0, 1, 1]),
    nTrack("CrtFaceSing.material.opacity", [0, 0.18, 0.25, 2.9, 3.05, 3.2], [0, 0, 1, 1, 0, 0]),
    nTrack("CrtFaceSurprise.material.opacity", [0, 3.2], [0, 0]),
  ]);

  // Clip 3: `late answer` — Beat 1 blank/thinking pause -> sudden phosphor wake + sheepish claw salute (clank_05 Beat 1)
  const lateAnswerClip = new THREE.AnimationClip("late answer", 3.2, [
    qTrack("HeadBone", [0, 0.75, 1.05, 2.55, 3.2], [
      [0.14, 0, 0],
      [0.14, 0, 0],
      [-0.06, 0.08, 0.06],
      [-0.04, 0.06, 0.05],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.85, 1.45, 2.55, 3.2], [
      [0, 0, 0.4],
      [0, 0, 0.4],
      [-2.45, 0.12, 0.28],
      [-2.4, 0.12, 0.28],
      [0, 0, 0.4],
    ]),
    qTrack("ElbowLeft", [0, 0.85, 1.45, 2.55, 3.2], [
      [-0.14, 0, -0.12],
      [-0.14, 0, -0.12],
      [-0.38, 0, -0.08],
      [-0.36, 0, -0.08],
      [-0.14, 0, -0.12],
    ]),
    nTrack("CrtFaceHappy.material.opacity", [0, 0.78, 0.86, 3.0, 3.2], [0.06, 0.06, 1, 1, 1]),
    nTrack("CrtFaceSing.material.opacity", [0, 3.2], [0, 0]),
    nTrack("CrtFaceSurprise.material.opacity", [0, 3.2], [0, 0]),
  ]);

  // Clip 4: `count-in` (also mapped from `clap` / `performance`) — symmetric 3-prong SCSI claw claps cleanly in front of Z=+0.22 (zero coat clipping!)
  const countInClip = new THREE.AnimationClip("count-in", 2.4, [
    vTrack("PelvisBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0.34, 0],
      [0, 0.33, 0],
      [0, 0.342, 0],
      [0, 0.33, 0],
      [0, 0.342, 0],
      [0, 0.33, 0],
      [0, 0.342, 0],
      [0, 0.33, 0],
      [0, 0.34, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-1.12, 0.15, 0.34],
      [-1.18, 0.42, 0.08],
      [-1.12, 0.12, 0.36],
      [-1.18, 0.42, 0.08],
      [-1.12, 0.12, 0.36],
      [-1.18, 0.42, 0.08],
      [-1.12, 0.12, 0.36],
      [-1.18, 0.42, 0.08],
      [-1.12, 0.15, 0.34],
    ]),
    qTrack("ShoulderRight", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-1.12, -0.15, -0.34],
      [-1.18, -0.42, -0.08],
      [-1.12, -0.12, -0.36],
      [-1.18, -0.42, -0.08],
      [-1.12, -0.12, -0.36],
      [-1.18, -0.42, -0.08],
      [-1.12, -0.12, -0.36],
      [-1.18, -0.42, -0.08],
      [-1.12, -0.15, -0.34],
    ]),
    qTrack("ElbowLeft", [0, 2.4], [
      [-0.78, 0, -0.18],
      [-0.78, 0, -0.18],
    ]),
    qTrack("ElbowRight", [0, 2.4], [
      [-0.78, 0, 0.18],
      [-0.78, 0, 0.18],
    ]),
    nTrack("CrtFaceHappy.material.opacity", [0, 2.4], [1, 1]),
  ]);

  // Clip 5: `cd-tray-pop` — CD-ROM tray pops open w/ silver CD-R, surprised eyes, right claw reaches cleanly in front of coat to nudge it shut -> proud bow!
  const cdTrayPopClip = new THREE.AnimationClip("cd-tray-pop", 3.8, [
    vTrack("CDTrayBone", [0, 0.35, 0.52, 1.85, 2.15, 3.8], [
      [0, 0.098, 0.095],
      [0, 0.098, 0.095],
      [0, 0.098, 0.215],
      [0, 0.098, 0.215],
      [0, 0.098, 0.095],
      [0, 0.098, 0.095],
    ]),
    qTrack("HeadBone", [0, 0.45, 0.65, 1.9, 2.6, 3.2, 3.8], [
      [0, 0, 0],
      [-0.08, 0, 0],
      [0.18, -0.06, 0],
      [0.16, -0.04, 0],
      [0.34, 0, 0],
      [0.34, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("CabinetBone", [0, 2.2, 2.75, 3.25, 3.8], [
      [0, 0, 0],
      [0, 0, 0],
      [0.32, 0, 0],
      [0.32, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("ShoulderRight", [0, 0.85, 1.55, 1.95, 2.45, 3.8], [
      [0, 0, -0.4],
      [0, 0, -0.4],
      [-1.22, -0.28, -0.16],
      [-1.16, -0.38, -0.08],
      [0, 0, -0.4],
      [0, 0, -0.4],
    ]),
    qTrack("ElbowRight", [0, 0.85, 1.55, 2.45, 3.8], [
      [-0.14, 0, 0.12],
      [-0.14, 0, 0.12],
      [-0.85, 0, 0.18],
      [-0.14, 0, 0.12],
      [-0.14, 0, 0.12],
    ]),
    nTrack("CrtFaceHappy.material.opacity", [0, 0.45, 0.52, 2.15, 2.25, 3.8], [1, 1, 0, 0, 1, 1]),
    nTrack("CrtFaceSurprise.material.opacity", [0, 0.45, 0.52, 2.15, 2.25, 3.8], [0, 0, 1, 1, 0, 0]),
    nTrack("CrtFaceSing.material.opacity", [0, 3.8], [0, 0]),
  ]);

  root.animations = [idleClip, singClip, lateAnswerClip, countInClip, cdTrayPopClip];
  root.userData.proceduralSummary = {
    castId: "clank",
    heightDu: 108,
    crownHeightM: headTopBone.getWorldPosition(new THREE.Vector3()).y,
    clipNames: root.animations.map((c) => c.name),
  };

  root.updateMatrixWorld(true);
  return root;
}
