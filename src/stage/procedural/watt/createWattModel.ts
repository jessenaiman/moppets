import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ProceduralModelOptions } from "../click/createClickModel";

/**
 * Studio 404 — Watt (`92 DU` / `234 mm`) `/img2threejs` Procedural Three.js Character Factory
 *
 * Built from the approved clothed Option 1 rigid-hardware Watt canon (`watt_01_hero_3x4.jpg`,
 * `watt_02_turnaround_16x9.jpg`, `watt_03_macro_3points_16x9.jpg`, `watt_04_workbench_stage_16x9.jpg`):
 *  - Rigid weathered vintage-cream ABS power-strip torso (`CabinetBone`) with strictly 2 vertical
 *    straight NEMA 5-15 outlets centered down the open front column and a glowing translucent red
 *    rectangular chin rocker switch in a matte-black bezel (`RockerSwitchBone`).
 *  - Dark-brown molded Bakelite power-adapter squirrel head (`HeadBone`) with crisp center
 *    parting-line seam, protruding tapered snout tipped with a glossy black coaxial DC barrel jack
 *    nose, two flat ivory plastic plug-tab buck teeth, two glossy round black bead eyes in aged-brass
 *    circular bezels, and two upturned rigid Bakelite clip ears (`HeadTopBone` at `Y = 0.815m`).
 *  - Cropped faded-olive canvas electrician chore jacket with warm tan ribbed corduroy fold-down
 *    collar, rolled-up olive short sleeves, antique-brass snap buttons, and a stitched amber
 *    lightning-bolt chest pocket patch on character's left (`+X`).
 *  - Stitched brown leather waist belt with antique-brass buckle over weathered indigo-denim work
 *    jeans with wide rolled lighter-blue inside-out cuffs resting cleanly on mismatched rounded
 *    canvas high-top sneakers (`BootRight` burnt-orange, `BootLeft` vintage-navy) flush at `Y = 0.000`.
 *  - Rear centered aged-brass tail grommet and towering S-curved coiled rainbow PVC-wire squirrel
 *    tail (`TailSwayBone`, 12 clean `TubeGeometry` curves) arching high above the head.
 *  - Corrugated black conduit arms & hinged aged-brass C-clamp hands (`Shoulder`, `Elbow`, `Wrist`).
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

type SurfaceKind = "abs" | "bakelite" | "canvas" | "corduroy" | "denim" | "leather" | "pvc";

function makeSurfaceMaps(
  size: number,
  seed: number,
  kind: SurfaceKind,
): { roughnessMap: THREE.DataTexture; normalMap: THREE.DataTexture } {
  const rand = mulberry32(seed);
  const h = new Float32Array(size * size);
  const rData = new Uint8Array(size * size * 4);
  const nData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      let val = 0;
      let rough = 0.5;
      if (kind === "abs") {
        val = (rand() - 0.5) * 0.06;
        rough = 0.4 + (rand() - 0.5) * 0.1;
      } else if (kind === "bakelite") {
        val = (rand() - 0.5) * 0.09;
        rough = 0.36 + (rand() - 0.5) * 0.12;
      } else if (kind === "canvas") {
        const w1 = Math.sin((x / size) * Math.PI * 96);
        const w2 = Math.sin((y / size) * Math.PI * 96);
        val = (w1 + w2) * 0.25 + (rand() - 0.5) * 0.14;
        rough = 0.88 + (rand() - 0.5) * 0.08;
      } else if (kind === "corduroy") {
        const wales = Math.cos((x / size) * Math.PI * 52);
        const nap = Math.sin((y / size) * Math.PI * 140) * 0.12;
        val = wales * 0.65 + nap + (rand() - 0.5) * 0.1;
        rough = 0.86 + (1 - (wales * 0.5 + 0.5)) * 0.1;
      } else if (kind === "denim") {
        const twill = Math.sin(((x + y * 1.4) / size) * Math.PI * 92);
        val = twill * 0.34 + (rand() - 0.5) * 0.18;
        rough = 0.88 + (rand() - 0.5) * 0.09;
      } else if (kind === "leather") {
        const pebble = Math.sin(x * 0.42) * Math.cos(y * 0.38) * 0.22;
        val = pebble + (rand() - 0.5) * 0.24;
        rough = 0.56 + (rand() - 0.5) * 0.16;
      } else {
        val = (rand() - 0.5) * 0.05;
        rough = 0.32 + (rand() - 0.5) * 0.08;
      }
      h[idx] = val;
      const rb = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rData[idx * 4] = rb;
      rData[idx * 4 + 1] = rb;
      rData[idx * 4 + 2] = rb;
      rData[idx * 4 + 3] = 255;
    }
  }

  const strength =
    kind === "corduroy" ? 2.4 : kind === "canvas" || kind === "denim" ? 1.55 : kind === "leather" ? 1.3 : 0.65;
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

function makeCreamAbsPlasticTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(4041);

  // Smooth weathered vintage beige-ivory ABS plastic (warm, non-white, NO felt, NO pinholes)
  ctx.fillStyle = "#c6bba6";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 360; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.025 + rand() * 0.095) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.38 ? "rgba(104,92,74,0.19)" : "rgba(214,204,186,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Subtle workshop grime speckles & hairline scuffs
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.35 ? "rgba(74,64,50,0.16)" : "rgba(218,208,190,0.12)";
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 75; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = (0.015 + rand() * 0.05) * size;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.35 ? "rgba(78,68,54,0.2)" : "rgba(222,212,194,0.12)";
    ctx.lineWidth = 0.8 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStraightNemaOutletTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(4049);

  // Warm weathered vintage beige-ivory molded ABS socket faceplate
  ctx.fillStyle = "#c2b6a0";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.03 + rand() * 0.085) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(88,76,60,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Darker recessed outlet well perimeter shadow
  const pad = size * 0.06;
  ctx.strokeStyle = "rgba(68,58,44,0.62)";
  ctx.lineWidth = size * 0.03;
  ctx.beginPath();
  ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, size * 0.14);
  ctx.stroke();

  ctx.strokeStyle = "rgba(222,214,196,0.38)";
  ctx.lineWidth = size * 0.012;
  ctx.beginPath();
  ctx.roundRect(pad * 1.38, pad * 1.38, size - pad * 2.76, size - pad * 2.76, size * 0.11);
  ctx.stroke();

  const drawVerticalSlot = (cx: number, cy: number, w: number, h: number) => {
    // Darker recessed molded bevel well
    ctx.fillStyle = "#7a6d59";
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.78, cy - h * 0.58, w * 1.56, h * 1.16, w * 0.18);
    ctx.fill();

    // Crisp straight vertical dark slot interior
    ctx.fillStyle = "#12100e";
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.5, cy - h * 0.5, w, h, w * 0.1);
    ctx.fill();

    // Subtle antique-brass internal contact glint
    ctx.fillStyle = "rgba(154,130,79,0.36)";
    ctx.fillRect(cx - w * 0.16, cy - h * 0.36, w * 0.32, h * 0.72);
  };

  // Strictly vertical straight NEMA 5-15 parallel blade slots (left neutral slightly taller)
  drawVerticalSlot(size * 0.32, size * 0.36, size * 0.084, size * 0.285);
  drawVerticalSlot(size * 0.68, size * 0.36, size * 0.084, size * 0.245);

  // Bottom D-shaped grounding hole (rounded top arch + flat bottom)
  const gx = size * 0.5;
  const gy = size * 0.72;
  const gr = size * 0.09;
  ctx.fillStyle = "#7a6d59";
  ctx.beginPath();
  ctx.arc(gx, gy, gr * 1.28, Math.PI, 0, false);
  ctx.lineTo(gx + gr * 1.28, gy + gr * 0.96);
  ctx.lineTo(gx - gr * 1.28, gy + gr * 0.96);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#110f0d";
  ctx.beginPath();
  ctx.arc(gx, gy + gr * 0.04, gr, Math.PI, 0, false);
  ctx.lineTo(gx + gr, gy + gr * 0.78);
  ctx.lineTo(gx - gr, gy + gr * 0.78);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRockerSwitchTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, "#7f0e0b");
  g.addColorStop(0.22, "#cc1f14");
  g.addColorStop(0.5, "#ef2f1d");
  g.addColorStop(0.78, "#cc1f14");
  g.addColorStop(1, "#7f0e0b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Bright warm internal neon lamp hotspot
  const glow = ctx.createRadialGradient(128, 64, 4, 128, 64, 72);
  glow.addColorStop(0, "rgba(255,245,232,0.95)");
  glow.addColorStop(0.25, "rgba(255,140,120,0.8)");
  glow.addColorStop(0.65, "rgba(235,34,20,0.35)");
  glow.addColorStop(1, "rgba(180,10,10,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 128);

  // Vertical molded translucent diffuser ridges matching watt_03 panel 2
  for (let x = 22; x < 236; x += 14) {
    ctx.fillStyle = "rgba(85,8,6,0.22)";
    ctx.fillRect(x, 8, 4, 112);
    ctx.fillStyle = "rgba(255,205,195,0.16)";
    ctx.fillRect(x + 4, 8, 2, 112);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOliveCanvasTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(6012);

  ctx.fillStyle = "#6f7b5b";
  ctx.fillRect(0, 0, size, size);

  // Subtle woven canvas cross-hatch & deeper faded chore-jacket wash
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.02 + rand() * 0.08) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.48 ? "rgba(136,148,112,0.16)" : "rgba(74,84,60,0.2)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(48,54,38,0.16)" : "rgba(166,176,144,0.1)";
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeLightningPatchTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(6088);

  // Deeper faded-olive canvas chest pocket base
  ctx.fillStyle = "#6c7858";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(46,52,36,0.2)" : "rgba(162,172,140,0.12)";
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  // Bold stitched pocket hem & perimeter stitch lines
  ctx.strokeStyle = "rgba(196,194,168,0.82)";
  ctx.lineWidth = Math.max(3, size * 0.022);
  ctx.setLineDash([size * 0.05, size * 0.032]);
  ctx.strokeRect(size * 0.06, size * 0.06, size * 0.88, size * 0.88);
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(44,50,34,0.44)";
  ctx.fillRect(0, size * 0.14, size, size * 0.028);

  // Bold stitched amber lightning bolt centered on pocket (`#e59a28`)
  const boltPts: [number, number][] = [
    [0.58, 0.18],
    [0.3, 0.53],
    [0.5, 0.53],
    [0.39, 0.86],
    [0.71, 0.46],
    [0.52, 0.46],
  ];
  const traceBolt = () => {
    ctx.beginPath();
    boltPts.forEach(([bx, by], i) => {
      if (i === 0) ctx.moveTo(bx * size, by * size);
      else ctx.lineTo(bx * size, by * size);
    });
    ctx.closePath();
  };

  // Dark embroidered thread border
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.065;
  ctx.strokeStyle = "#5c360d";
  traceBolt();
  ctx.stroke();

  // Bold amber fill (`#e59a28`)
  const bg = ctx.createLinearGradient(0, size * 0.18, 0, size * 0.86);
  bg.addColorStop(0, "#f5b841");
  bg.addColorStop(0.5, "#e59a28");
  bg.addColorStop(1, "#cc7b18");
  ctx.fillStyle = bg;
  traceBolt();
  ctx.fill();

  // Inner thread highlight
  ctx.lineWidth = size * 0.018;
  ctx.strokeStyle = "#ffd97d";
  traceBolt();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCorduroyTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(6044);

  ctx.fillStyle = "#a87e4c";
  ctx.fillRect(0, 0, size, size);

  // Crisp warm-tan ribbed corduroy vertical wales (`#a87e4c`)
  const waleCount = 26;
  const waleW = size / waleCount;
  for (let i = 0; i < waleCount; i++) {
    const x0 = i * waleW;
    const g = ctx.createLinearGradient(x0, 0, x0 + waleW, 0);
    g.addColorStop(0, "#704d2a");
    g.addColorStop(0.28, "#a87e4c");
    g.addColorStop(0.52, "#bf935d");
    g.addColorStop(0.76, "#a07544");
    g.addColorStop(1, "#704d2a");
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, waleW + 0.5, size);
  }

  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(62,40,20,0.14)" : "rgba(218,180,136,0.12)";
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeDenimTexture(size: number, insideOut: boolean): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(insideOut ? 8102 : 8101);

  ctx.fillStyle = insideOut ? "#65809c" : "#294362";
  ctx.fillRect(0, 0, size, size);

  // Richer weathered indigo & subtle knee/cuff wear
  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.025 + rand() * 0.085) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(
      0,
      insideOut
        ? rand() > 0.45
          ? "rgba(138,162,186,0.18)"
          : "rgba(74,98,124,0.18)"
        : rand() > 0.42
          ? "rgba(66,98,136,0.22)"
          : "rgba(18,30,50,0.24)",
    );
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Diagonal denim twill lines + subtle seam darkening
  ctx.strokeStyle = insideOut ? "rgba(204,216,228,0.14)" : "rgba(164,186,214,0.11)";
  ctx.lineWidth = 1.2;
  const step = Math.max(4, size / 72);
  for (let p = -size; p < size * 2; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p + size * 0.7, size);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(14,24,40,0.22)";
  ctx.fillRect(0, 0, size * 0.05, size);
  ctx.fillRect(size * 0.95, 0, size * 0.05, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeLeatherBeltTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = Math.round(size * 0.25);
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const h = canvas.height;
  const rand = mulberry32(9021);

  ctx.fillStyle = "#5f3620";
  ctx.fillRect(0, 0, size, h);

  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(42,22,12,0.2)" : "rgba(128,78,48,0.16)";
    ctx.fillRect(rand() * size, rand() * h, 2, 2);
  }

  // Top and bottom saddle-stitch lines
  ctx.strokeStyle = "#b88a58";
  ctx.lineWidth = Math.max(2, h * 0.055);
  ctx.setLineDash([h * 0.16, h * 0.12]);
  for (const sy of [h * 0.18, h * 0.82]) {
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(size, sy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/**
 * Sculpted dark-brown molded Bakelite power-adapter squirrel head:
 * wider blocky beveled trapezoid housing across cheeks/brow with broad squared-off snout.
 */
function createBakeliteSquirrelHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 56, 42);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ux = v.x;
    const uy = v.y;
    const uz = v.z;

    // Squircle-beveled shaping so brow, cheeks, and snout read as a molded trapezoid housing
    const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.78);
    const sy = Math.sign(uy) * Math.pow(Math.abs(uy), 0.84);
    const bx = THREE.MathUtils.lerp(ux, sx, 0.42);
    const by = THREE.MathUtils.lerp(uy, sy, 0.34);

    // Wide blocky cheeks & gentle trapezoid forehead taper
    const crownTaper = 1 - 0.13 * Math.max(0, by);
    let x = bx * 0.101 * crownTaper;
    let y = by * 0.088 + 0.078;
    let z = uz * 0.092 - 0.006;

    // Broad chunky forward snout (not a pointy mouse cone!)
    const fwd = Math.max(0, uz);
    const snoutVert = Math.max(0, 1 - Math.abs(by + 0.1) * 1.12);
    const snoutMask = Math.pow(fwd, 1.15) * snoutVert;
    z += snoutMask * 0.036;

    // Keep snout broad across cheeks & muzzle pad (~14% pinch only)
    const latPinch = 1 - Math.pow(fwd, 1.35) * 0.14;
    x *= latPinch;
    y -= Math.pow(fwd, 1.4) * 0.008;

    // Subtle cheek bevel swell
    const cheekMask = Math.exp(-Math.pow((by + 0.14) * 2.6, 2)) * Math.exp(-Math.pow((uz - 0.08) * 2.0, 2));
    x *= 1 + cheekMask * 0.08;

    // Crisp flat underside right above the chin rocker switch
    if (uy < -0.52) {
      const flat = (-0.52 - uy) / 0.48;
      y += flat * 0.018;
    }

    // Crisp beveled front muzzle plane
    if (z > 0.102) {
      z = 0.102 + (z - 0.102) * 0.35;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Upturned rigid dark-brown Bakelite clip ear: wider rounded-rectangular tab with crisp front scoop.
 */
function createBakeliteEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 26, 20);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ux = v.x;
    const uy = v.y;
    const uz = v.z;

    const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.72);
    const bx = THREE.MathUtils.lerp(ux, sx, 0.45);
    const tipTaper = 1 - Math.max(0, uy) * 0.16;
    const x = bx * 0.0205 * tipTaper;
    const y = (uy * 0.5 + 0.5) * 0.072;
    let z = uz * 0.0155 * (1 - Math.max(0, uy) * 0.18);

    // Subtle front concave ear scoop
    if (uz > 0.15 && Math.abs(ux) < 0.72 && uy > -0.45 && uy < 0.78) {
      z -= 0.0046 * (1 - Math.abs(ux) * 1.25);
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Stadium-shaped rounded sneaker sole footprint (`0.094w x 0.172l`) so sneakers are never boxy!
 */
function createRoundedSoleGeometry(width: number, length: number, height: number, bevel = 0.003): THREE.BufferGeometry {
  const r = width * 0.5;
  const straight = Math.max(0.01, length - width);
  const halfStraight = straight * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-r, -halfStraight);
  shape.absarc(0, -halfStraight, r, Math.PI, Math.PI * 2, false);
  shape.lineTo(r, halfStraight);
  shape.absarc(0, halfStraight, r, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 18,
  });
  // Orient extrusion vertically along Y, length along Z
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

/**
 * Curved aged-brass C-clamp jaw geometry (`ExtrudeGeometry` with clean chamfer bevel).
 */
function createBrassClampJawGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // C-curve in XY plane (pivot at origin, jaw wraps down & inward toward -X)
  shape.moveTo(0.007, 0.004);
  shape.bezierCurveTo(0.025, -0.008, 0.032, -0.034, 0.02, -0.056);
  shape.bezierCurveTo(0.013, -0.068, -0.002, -0.072, -0.008, -0.066);
  shape.lineTo(-0.006, -0.054);
  shape.bezierCurveTo(0.003, -0.056, 0.012, -0.048, 0.015, -0.034);
  shape.bezierCurveTo(0.017, -0.02, 0.011, -0.008, -0.003, -0.005);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0018,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.0055);
  return geo;
}

export function createWattModel(options: ProceduralModelOptions = {}): THREE.Group {
  const wf = Boolean(options.wireframe);
  const texSize = Math.min(1024, Math.max(256, options.textureSize ?? 512));

  const root = new THREE.Group();
  root.name = "Watt";

  // ── Shared Procedural Maps & Materials ──
  const absMaps = makeSurfaceMaps(128, 101, "abs");
  const bakeliteMaps = makeSurfaceMaps(128, 102, "bakelite");
  const canvasMaps = makeSurfaceMaps(128, 103, "canvas");
  const corduroyMaps = makeSurfaceMaps(128, 104, "corduroy");
  const denimMaps = makeSurfaceMaps(128, 105, "denim");
  const leatherMaps = makeSurfaceMaps(128, 106, "leather");
  const pvcMaps = makeSurfaceMaps(64, 107, "pvc");

  const creamAbsTex = makeCreamAbsPlasticTexture(texSize);
  const nemaOutletTex = makeStraightNemaOutletTexture(512);
  const rockerTex = makeRockerSwitchTexture();
  const oliveCanvasTex = makeOliveCanvasTexture(texSize);
  const lightningPatchTex = makeLightningPatchTexture(512);
  const corduroyTex = makeCorduroyTexture(256);
  const indigoDenimTex = makeDenimTexture(texSize, false);
  const cuffDenimTex = makeDenimTexture(256, true);
  const leatherBeltTex = makeLeatherBeltTexture(512);

  const creamAbsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: creamAbsTex,
    roughness: 0.48,
    metalness: 0.03,
    roughnessMap: absMaps.roughnessMap,
    normalMap: absMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    wireframe: wf,
  });

  const nemaOutletFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: nemaOutletTex,
    roughness: 0.48,
    metalness: 0.03,
    wireframe: wf,
  });

  const bakeliteBrownMat = new THREE.MeshStandardMaterial({
    color: 0x4b3a30,
    roughness: 0.46,
    metalness: 0.08,
    roughnessMap: bakeliteMaps.roughnessMap,
    normalMap: bakeliteMaps.normalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    wireframe: wf,
  });

  const bakeliteSeamMat = new THREE.MeshStandardMaterial({
    color: 0x241812,
    roughness: 0.58,
    metalness: 0.06,
    wireframe: wf,
  });

  const blackGlossAbsMat = new THREE.MeshStandardMaterial({
    color: 0x121111,
    roughness: 0.16,
    metalness: 0.08,
    wireframe: wf,
  });

  const blackEyeBeadMat = new THREE.MeshStandardMaterial({
    color: 0x070708,
    roughness: 0.06,
    metalness: 0.14,
    wireframe: wf,
  });

  const ivoryTeethMat = new THREE.MeshStandardMaterial({
    color: 0xded4be,
    roughness: 0.36,
    metalness: 0.02,
    roughnessMap: absMaps.roughnessMap,
    wireframe: wf,
  });

  const bezelMatteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1a1918,
    roughness: 0.56,
    metalness: 0.06,
    wireframe: wf,
  });

  const rockerRedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: rockerTex,
    emissive: new THREE.Color(0xff2412),
    emissiveMap: rockerTex,
    emissiveIntensity: 1.25,
    roughness: 0.18,
    metalness: 0.06,
    wireframe: wf,
  });

  const oliveJacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: oliveCanvasTex,
    roughness: 0.88,
    metalness: 0.02,
    roughnessMap: canvasMaps.roughnessMap,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    wireframe: wf,
  });

  const pocketPatchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lightningPatchTex,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    wireframe: wf,
  });

  const corduroyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: corduroyTex,
    roughness: 0.88,
    metalness: 0.02,
    roughnessMap: corduroyMaps.roughnessMap,
    normalMap: corduroyMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    wireframe: wf,
  });

  const agedBrassMat = new THREE.MeshStandardMaterial({
    color: 0x9a824f,
    roughness: 0.44,
    metalness: 0.72,
    roughnessMap: bakeliteMaps.roughnessMap,
    wireframe: wf,
  });

  const leatherBeltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leatherBeltTex,
    roughness: 0.56,
    metalness: 0.04,
    roughnessMap: leatherMaps.roughnessMap,
    normalMap: leatherMaps.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    wireframe: wf,
  });

  const denimIndigoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: indigoDenimTex,
    roughness: 0.88,
    metalness: 0.02,
    roughnessMap: denimMaps.roughnessMap,
    normalMap: denimMaps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    wireframe: wf,
  });

  const denimCuffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cuffDenimTex,
    roughness: 0.9,
    metalness: 0.02,
    roughnessMap: denimMaps.roughnessMap,
    normalMap: denimMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    wireframe: wf,
  });

  const denimStitchGoldMat = new THREE.MeshStandardMaterial({
    color: 0xc98f3a,
    roughness: 0.76,
    metalness: 0.04,
    wireframe: wf,
  });

  const conduitBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1f1f1e,
    roughness: 0.44,
    metalness: 0.14,
    wireframe: wf,
  });

  const sneakerOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xa84f2b,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    wireframe: wf,
  });

  const sneakerNavyMat = new THREE.MeshStandardMaterial({
    color: 0x2c374b,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    wireframe: wf,
  });

  const rubberCreamMat = new THREE.MeshStandardMaterial({
    color: 0xcbbda6,
    roughness: 0.76,
    metalness: 0.02,
    roughnessMap: absMaps.roughnessMap,
    wireframe: wf,
  });

  const rubberStripeMat = new THREE.MeshStandardMaterial({
    color: 0x2b221b,
    roughness: 0.76,
    wireframe: wf,
  });

  const shoelaceCreamMat = new THREE.MeshStandardMaterial({
    color: 0xd6cab3,
    roughness: 0.86,
    wireframe: wf,
  });

  const makePvcWireMat = (hex: number) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.44,
      metalness: 0.04,
      roughnessMap: pvcMaps.roughnessMap,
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
    r = 0.008,
  ) => addMesh(parent, name, new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z);

  // ── Bone Hierarchy (`Y = 0.000` sneaker soles -> `HeadTopBone` at `Y = 0.815m` / `92 DU`) ──
  const rootBone = makeBone(root, "RootBone", 0, 0, 0);
  const pelvisBone = makeBone(rootBone, "PelvisBone", 0, 0.215, 0);
  const cabinetBone = makeBone(pelvisBone, "CabinetBone", 0, 0.205, 0); // Torso center at Y = 0.420m
  const headBone = makeBone(cabinetBone, "HeadBone", 0, 0.15, 0.008); // Seated low right above chin switch (Y = 0.570m)
  const rockerBone = makeBone(cabinetBone, "RockerSwitchBone", 0, 0.128, 0.072); // Glowing chin switch at Y = 0.548m
  const tailSwayBone = makeBone(cabinetBone, "TailSwayBone", 0, -0.102, -0.078); // Brass grommet pivot at Y = 0.318m
  const headTopBone = makeBone(cabinetBone, "HeadTopBone", 0, 0.395, 0); // Ear crown Y = 0.815m (92 DU)

  // ── 1. Rigid Weathered Cream ABS Power-Strip Torso + 2 Vertical NEMA 5-15 Outlets + Chin Rocker ──
  addBox(cabinetBone, "PowerStripMainHousing", creamAbsMat, 0, 0.016, 0, 0.202, 0.302, 0.136, 0.024);
  // Tucked subtle top bevel hidden neatly inside corduroy collar (no pale neck bulge!)
  addBox(cabinetBone, "PowerStripNeckCollar", creamAbsMat, 0, 0.148, 0.004, 0.132, 0.036, 0.094, 0.016);

  // Strictly 2 exposed vertical straight NEMA 5-15 outlets centered down the open front column
  const outletFaceGeo = new THREE.PlaneGeometry(0.08, 0.078);
  for (const [idx, oy] of [
    [1, 0.048],
    [2, -0.052],
  ] as const) {
    addBox(cabinetBone, `NemaOutletBevel${idx}`, creamAbsMat, 0, oy, 0.069, 0.088, 0.084, 0.009, 0.01);
    addMesh(cabinetBone, `NemaOutletFace${idx}`, outletFaceGeo, nemaOutletFaceMat, 0, oy, 0.074);
  }

  // Glowing translucent red rectangular chin rocker switch in matte-black bezel (`RockerSwitchBone`)
  addBox(cabinetBone, "ChinRockerBezel", bezelMatteBlackMat, 0, 0.128, 0.07, 0.084, 0.038, 0.016, 0.004);
  const rockerMesh = addBox(rockerBone, "RedChinRockerSwitch", rockerRedMat, 0, 0, 0.006, 0.066, 0.025, 0.016, 0.004);
  rockerMesh.rotation.x = -0.08;

  // ── 2. Dark-Brown Molded Bakelite Power-Adapter Squirrel Head (`HeadBone`) ──
  const headShellGeo = createBakeliteSquirrelHeadGeometry();
  addMesh(headBone, "BakeliteSquirrelHead", headShellGeo, bakeliteBrownMat, 0, 0, 0);

  // Crisp center parting-line seam running over forehead and snout bridge
  const seamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.155, -0.046),
    new THREE.Vector3(0, 0.165, 0.0),
    new THREE.Vector3(0, 0.138, 0.058),
    new THREE.Vector3(0, 0.096, 0.098),
    new THREE.Vector3(0, 0.064, 0.112),
  ]);
  addMesh(headBone, "BakelitePartingSeam", new THREE.TubeGeometry(seamCurve, 26, 0.0014, 6, false), bakeliteSeamMat);

  // Glossy black coaxial DC barrel jack nose on broad snout muzzle
  const noseGroup = new THREE.Group();
  noseGroup.name = "CoaxialBarrelJackNose";
  noseGroup.position.set(0, 0.056, 0.11);
  noseGroup.rotation.x = 0.06;
  headBone.add(noseGroup);

  const noseBase = addMesh(
    noseGroup,
    "NoseBarrelCollar",
    new THREE.CylinderGeometry(0.016, 0.018, 0.011, 22),
    blackGlossAbsMat,
    0,
    0,
    0.003,
  );
  noseBase.rotation.x = Math.PI / 2;
  const noseTip = addMesh(
    noseGroup,
    "NoseBarrelSleeve",
    new THREE.CylinderGeometry(0.0125, 0.0135, 0.015, 22),
    blackGlossAbsMat,
    0,
    0,
    0.013,
  );
  noseTip.rotation.x = Math.PI / 2;
  const noseBore = addMesh(
    noseGroup,
    "NoseBarrelBore",
    new THREE.CylinderGeometry(0.0064, 0.0064, 0.006, 16),
    bakeliteSeamMat,
    0,
    0,
    0.019,
  );
  noseBore.rotation.x = Math.PI / 2;
  const nosePin = addMesh(
    noseGroup,
    "NoseBarrelCenterPin",
    new THREE.CylinderGeometry(0.0022, 0.0022, 0.007, 10),
    agedBrassMat,
    0,
    0,
    0.0195,
  );
  nosePin.rotation.x = Math.PI / 2;

  // Two prominent flat ivory plastic plug-tab buck teeth cleanly below the front snout lip
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const tooth = addBox(
      headBone,
      `BuckToothPlugTab${sideName}`,
      ivoryTeethMat,
      side * 0.0155,
      -0.004,
      0.095,
      0.024,
      0.03,
      0.014,
      0.0028,
    );
    tooth.rotation.x = -0.04;
  }

  // Two glossy round black bead eyes in weathered bronze-brass bezels on wide cheek bevels
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const eyeSocket = new THREE.Group();
    eyeSocket.name = `EyeSocket${sideName}`;
    eyeSocket.position.set(side * 0.081, 0.088, 0.044);
    eyeSocket.rotation.set(-0.06, side * 0.62, 0);
    headBone.add(eyeSocket);

    const bezel = addMesh(
      eyeSocket,
      `EyeBrassBezel${sideName}`,
      new THREE.TorusGeometry(0.019, 0.0038, 12, 24),
      agedBrassMat,
      0,
      0,
      0.002,
    );
    bezel.scale.set(1, 1.06, 1.15);

    const eyeBead = addMesh(
      eyeSocket,
      `EyeBead${sideName}`,
      new THREE.SphereGeometry(0.017, 22, 18),
      blackEyeBeadMat,
      0,
      0,
      0.006,
    );
    eyeBead.scale.set(1, 1.05, 0.84);
  }

  // Two upturned rigid dark-brown Bakelite rounded-rectangular clip ears (`Y` tops at `0.815m`)
  const earGeo = createBakeliteEarGeometry();
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const ear = addMesh(headBone, `BakeliteClipEar${sideName}`, earGeo, bakeliteBrownMat, side * 0.064, 0.168, -0.016);
    ear.rotation.set(-0.14, side * 0.24, side * -0.14);
  }

  // ── 3. Cropped Faded-Olive Canvas Electrician Chore Jacket + Corduroy Collar + Lightning Pocket ──
  const jacketGroup = new THREE.Group();
  jacketGroup.name = "OliveCanvasChoreJacket";
  cabinetBone.add(jacketGroup);

  // Full jacket back panel + rounded side flanks
  addBox(jacketGroup, "JacketBackPanel", oliveJacketMat, 0, -0.008, -0.064, 0.234, 0.258, 0.032, 0.012);

  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    // Side wrap panel
    addBox(jacketGroup, `JacketSideWrap${sideName}`, oliveJacketMat, side * 0.103, -0.008, 0.0, 0.032, 0.256, 0.148, 0.012);

    // Open front placket panel leaving center power-strip outlets & red chin switch 100% open
    const frontPanel = addBox(
      jacketGroup,
      `JacketFrontPanel${sideName}`,
      oliveJacketMat,
      side * 0.08,
      -0.01,
      0.067,
      0.067,
      0.252,
      0.016,
      0.006,
    );
    frontPanel.rotation.y = side * 0.1;

    // 3 Antique bronze-brass snap buttons down each front placket
    for (let b = 0; b < 3; b++) {
      const by = 0.082 - b * 0.076;
      const snapRing = addMesh(
        jacketGroup,
        `BrassSnapButton${sideName}${b + 1}`,
        new THREE.CylinderGeometry(0.0084, 0.009, 0.006, 16),
        agedBrassMat,
        side * 0.06,
        by,
        0.076,
      );
      snapRing.rotation.x = Math.PI / 2;

      const snapCap = addMesh(
        jacketGroup,
        `BrassSnapCap${sideName}${b + 1}`,
        new THREE.SphereGeometry(0.0058, 14, 10),
        agedBrassMat,
        side * 0.06,
        by,
        0.0785,
      );
      snapCap.scale.set(1, 1, 0.45);
    }

    // Warm rich tan ribbed corduroy fold-down collar lapels wrapping snugly around upper shoulders
    const lapel = addBox(
      jacketGroup,
      `CorduroyCollarLapel${sideName}`,
      corduroyMat,
      side * 0.076,
      0.124,
      0.042,
      0.074,
      0.058,
      0.064,
      0.015,
    );
    lapel.rotation.set(0.32, side * 0.22, side * -0.34);

    // Rolled-up olive canvas short sleeves around upper arm exits
    const sleeveGroup = new THREE.Group();
    sleeveGroup.name = `JacketShortSleeve${sideName}`;
    sleeveGroup.position.set(side * 0.114, 0.074, 0.0);
    sleeveGroup.rotation.z = side * 0.58;
    jacketGroup.add(sleeveGroup);

    addMesh(
      sleeveGroup,
      `SleeveBody${sideName}`,
      new THREE.CylinderGeometry(0.036, 0.042, 0.078, 20),
      oliveJacketMat,
      0,
      -0.02,
      0,
    );
    const rolledCuff = addMesh(
      sleeveGroup,
      `SleeveRolledCuff${sideName}`,
      new THREE.TorusGeometry(0.04, 0.011, 12, 24),
      oliveJacketMat,
      0,
      -0.056,
      0,
    );
    rolledCuff.rotation.x = Math.PI / 2;
  }

  // Rear curved corduroy neck collar connecting left & right lapels cleanly around shoulders
  const rearCollar = addMesh(
    jacketGroup,
    "CorduroyRearCollar",
    new THREE.TorusGeometry(0.082, 0.024, 12, 26, Math.PI * 1.18),
    corduroyMat,
    0,
    0.128,
    -0.01,
  );
  rearCollar.rotation.set(Math.PI / 2 - 0.18, 0, Math.PI * 0.91);

  // Larger stitched chest pocket + bold amber lightning-bolt patch on viewer-right (character's left, `+X` side)
  const pocket = addBox(
    jacketGroup,
    "ChestPocketLightningPatch",
    pocketPatchMat,
    0.087,
    0.038,
    0.078,
    0.054,
    0.058,
    0.009,
    0.003,
  );
  pocket.rotation.y = 0.12;

  // ── 4. Rear Brass Tail Grommet & Fuller, Rounder, Slightly Lower Bushy Rainbow Wire Tail ──
  const grommetRing = addMesh(
    cabinetBone,
    "RearBrassTailGrommet",
    new THREE.TorusGeometry(0.024, 0.0065, 12, 24),
    agedBrassMat,
    0,
    -0.102,
    -0.08,
  );
  const grommetBacking = addMesh(
    cabinetBone,
    "RearTailGrommetSocket",
    new THREE.CylinderGeometry(0.02, 0.02, 0.008, 18),
    bezelMatteBlackMat,
    0,
    -0.102,
    -0.077,
  );
  grommetBacking.rotation.x = Math.PI / 2;
  grommetRing.rotation.x = 0.1;

  // 18 denser matte-satin PVC wire tubes forming a wider, rounder, lower bushy S-curved spiral tail
  const tailWireSpecs: ReadonlyArray<{
    color: number;
    dx: number;
    dy: number;
    loopR: number;
    xFan: number;
    zBias: number;
    radius: number;
  }> = [
    { color: 0xc9352b, dx: -0.012, dy: 0.005, loopR: 0.145, xFan: -0.082, zBias: -0.012, radius: 0.0096 },
    { color: 0xde6426, dx: -0.008, dy: -0.006, loopR: 0.132, xFan: -0.064, zBias: 0.008, radius: 0.0092 },
    { color: 0xe3b128, dx: -0.004, dy: 0.009, loopR: 0.152, xFan: -0.045, zBias: -0.018, radius: 0.0098 },
    { color: 0x4ca64a, dx: 0.003, dy: 0.007, loopR: 0.148, xFan: -0.026, zBias: 0.012, radius: 0.0094 },
    { color: 0x268e5e, dx: -0.011, dy: -0.002, loopR: 0.122, xFan: -0.008, zBias: -0.005, radius: 0.009 },
    { color: 0x2c9ec0, dx: 0.008, dy: -0.005, loopR: 0.156, xFan: 0.012, zBias: 0.016, radius: 0.0096 },
    { color: 0x2d5ca8, dx: -0.003, dy: 0.01, loopR: 0.136, xFan: 0.032, zBias: -0.014, radius: 0.0092 },
    { color: 0x74409c, dx: 0.005, dy: -0.009, loopR: 0.118, xFan: 0.052, zBias: 0.004, radius: 0.0088 },
    { color: 0xb83870, dx: -0.009, dy: 0.008, loopR: 0.144, xFan: 0.072, zBias: -0.01, radius: 0.0094 },
    { color: 0xe38428, dx: 0.011, dy: 0.003, loopR: 0.128, xFan: 0.092, zBias: 0.008, radius: 0.0088 },
    { color: 0x44b2ba, dx: -0.002, dy: -0.01, loopR: 0.16, xFan: 0.112, zBias: -0.02, radius: 0.0096 },
    { color: 0xcc3e34, dx: 0.007, dy: 0.009, loopR: 0.112, xFan: -0.055, zBias: 0.014, radius: 0.0088 },
    { color: 0xdba028, dx: -0.007, dy: 0.002, loopR: 0.138, xFan: -0.016, zBias: 0.018, radius: 0.0092 },
    { color: 0x3b9656, dx: 0.01, dy: -0.003, loopR: 0.124, xFan: 0.024, zBias: -0.016, radius: 0.0088 },
    { color: 0x3474bd, dx: 0.0, dy: -0.007, loopR: 0.142, xFan: 0.062, zBias: 0.012, radius: 0.0094 },
    { color: 0x8a48a6, dx: -0.01, dy: -0.008, loopR: 0.126, xFan: 0.082, zBias: -0.008, radius: 0.0088 },
    { color: 0xe07030, dx: 0.004, dy: 0.01, loopR: 0.15, xFan: 0.044, zBias: -0.022, radius: 0.0092 },
    { color: 0x38a688, dx: 0.009, dy: 0.006, loopR: 0.116, xFan: -0.036, zBias: 0.006, radius: 0.0086 },
  ];

  tailWireSpecs.forEach((w, idx) => {
    // Wider concentric squirrel-tail swirl framing behind shoulder & head, top peak lowered ~0.08m
    const xr = 0.026 + w.xFan;
    const cr = w.loopR;
    const zb = w.zBias;
    const pts = [
      new THREE.Vector3(w.dx, w.dy, 0.004),
      new THREE.Vector3(w.dx * 1.7, -0.052 + w.dy, -0.052 + zb * 0.4),
      new THREE.Vector3(xr * 0.5, 0.045, -0.102 + zb * 0.6),
      new THREE.Vector3(xr * 0.78, 0.22, -0.118 + zb * 0.7),
      new THREE.Vector3(xr * 0.95, 0.37, -0.105 + zb),
      new THREE.Vector3(xr * 1.05, 0.46 + cr * 0.48, -0.115 - cr * 0.28 + zb),
      new THREE.Vector3(xr * 1.08, 0.44 + cr * 0.36, -0.125 - cr * 0.96 + zb),
      new THREE.Vector3(xr * 1.02, 0.32 - cr * 0.18, -0.12 - cr * 1.02 + zb),
      new THREE.Vector3(xr * 0.94, 0.24 - cr * 0.22, -0.098 - cr * 0.3 + zb),
      new THREE.Vector3(xr * 0.98, 0.34 + cr * 0.06, -0.09 + cr * 0.12 + zb),
      new THREE.Vector3(xr * 1.02, 0.41 + cr * 0.18, -0.105 - cr * 0.42 + zb),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false);
    addMesh(
      tailSwayBone,
      `RainbowTailWire${idx + 1}`,
      new THREE.TubeGeometry(curve, 64, w.radius, 9, false),
      makePvcWireMat(w.color),
    );
  });

  // ── 5. Brown Leather Waist Belt & Cuffed Indigo Denim Work Jeans (`PelvisBone`) ──
  // Leather Belt right below jacket hem (`PelvisBone` local `y = +0.066` -> `world Y = 0.281`)
  addBox(pelvisBone, "LeatherWaistBelt", leatherBeltMat, 0, 0.066, -0.002, 0.224, 0.028, 0.146, 0.012);
  addBox(pelvisBone, "BrassBeltBuckleFrame", agedBrassMat, 0, 0.066, 0.074, 0.036, 0.033, 0.008, 0.003);
  addBox(pelvisBone, "BeltBuckleLeatherCenter", leatherBeltMat, 0, 0.066, 0.072, 0.022, 0.021, 0.009, 0.002);
  addBox(pelvisBone, "BeltKeeperLoop", leatherBeltMat, 0.026, 0.066, 0.073, 0.012, 0.031, 0.012, 0.002);

  // Indigo denim hip/pelvis block + front fly + back pockets
  addBox(pelvisBone, "DenimJeansPelvis", denimIndigoMat, 0, 0.016, -0.002, 0.218, 0.092, 0.142, 0.024);
  addBox(pelvisBone, "DenimFrontFlyFlap", denimIndigoMat, 0.004, 0.018, 0.07, 0.024, 0.062, 0.008, 0.003);
  addBox(pelvisBone, "DenimFlyStitchLine", denimStitchGoldMat, 0.014, 0.018, 0.0745, 0.003, 0.056, 0.002, 0.001);

  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    // Rear denim back pockets on 180° back view
    const backPocket = addBox(
      pelvisBone,
      `DenimBackPocket${sideName}`,
      denimIndigoMat,
      side * 0.054,
      0.01,
      -0.074,
      0.054,
      0.056,
      0.008,
      0.004,
    );
    backPocket.rotation.z = side * -0.05;
    // Belt loop tabs
    addBox(pelvisBone, `DenimBeltLoop${sideName}`, denimIndigoMat, side * 0.062, 0.066, 0.071, 0.011, 0.034, 0.008, 0.002);
  }

  // ── 6. Corrugated Black Conduit Arms, Brass C-Clamp Hands, Denim Legs & Mismatched Sneakers ──
  const clampJawGeo = createBrassClampJawGeometry();
  const midsoleGeo = createRoundedSoleGeometry(0.104, 0.176, 0.018, 0.004);
  const pinstripeGeo = createRoundedSoleGeometry(0.106, 0.178, 0.0035, 0.001);
  const outsoleGeo = createRoundedSoleGeometry(0.102, 0.174, 0.005, 0.002);

  for (const side of [1, -1] as const) {
    const sideName = side > 0 ? "Left" : "Right";

    // Outward-splayed corrugated black conduit arms (`+side * 0.54` opens outward!)
    const shoulder = makeBone(cabinetBone, `Shoulder${sideName}`, side * 0.12, 0.064, 0.002);
    shoulder.rotation.z = side * 0.54;

    addMesh(shoulder, `ConduitUpperCore${sideName}`, new THREE.CylinderGeometry(0.016, 0.016, 0.095, 14), conduitBlackMat, 0, -0.048, 0);
    for (let r = 0; r < 6; r++) {
      const ring = addMesh(
        shoulder,
        `ConduitUpperRing${sideName}${r + 1}`,
        new THREE.TorusGeometry(0.02, 0.0068, 9, 18),
        conduitBlackMat,
        0,
        -0.014 - r * 0.0155,
        0,
      );
      ring.rotation.x = Math.PI / 2;
    }

    const elbow = makeBone(shoulder, `Elbow${sideName}`, 0, -0.096, 0.002);
    elbow.rotation.z = side * -0.14;
    elbow.rotation.x = -0.18;

    addMesh(elbow, `ConduitLowerCore${sideName}`, new THREE.CylinderGeometry(0.016, 0.015, 0.072, 14), conduitBlackMat, 0, -0.036, 0);
    for (let r = 0; r < 4; r++) {
      const ring = addMesh(
        elbow,
        `ConduitLowerRing${sideName}${r + 1}`,
        new THREE.TorusGeometry(0.0195, 0.0065, 9, 18),
        conduitBlackMat,
        0,
        -0.012 - r * 0.0155,
        0,
      );
      ring.rotation.x = Math.PI / 2;
    }

    // Hinged Antique Bronze-Brass C-Clamp Hand (`Wrist`)
    const wrist = makeBone(elbow, `Wrist${sideName}`, 0, -0.072, 0.002);
    addMesh(wrist, `BrassWristFerrule${sideName}`, new THREE.CylinderGeometry(0.023, 0.024, 0.03, 20), agedBrassMat, 0, -0.014, 0);
    const ferruleCollar = addMesh(
      wrist,
      `BrassWristCollar${sideName}`,
      new THREE.TorusGeometry(0.023, 0.0045, 10, 20),
      agedBrassMat,
      0,
      -0.002,
      0,
    );
    ferruleCollar.rotation.x = Math.PI / 2;

    addBox(wrist, `BrassClampYoke${sideName}`, agedBrassMat, 0, -0.033, 0, 0.032, 0.018, 0.022, 0.004);
    const rivet = addMesh(
      wrist,
      `BrassClampRivet${sideName}`,
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.026, 12),
      agedBrassMat,
      0,
      -0.036,
      0,
    );
    rivet.rotation.x = Math.PI / 2;

    // Opposing curved C-clamp jaws (pure rigid rotation, zero negative scale)
    const jawOuter = makeBone(wrist, `ClampJawOuter${sideName}`, side * 0.004, -0.036, 0);
    const outerMesh = addMesh(jawOuter, `BrassClampJawOuter${sideName}`, clampJawGeo, agedBrassMat, 0, 0, 0);
    if (side < 0) outerMesh.rotation.y = Math.PI;

    const jawInner = makeBone(wrist, `ClampJawInner${sideName}`, side * -0.004, -0.036, 0);
    const innerMesh = addMesh(jawInner, `BrassClampJawInner${sideName}`, clampJawGeo, agedBrassMat, 0, 0, 0);
    if (side > 0) innerMesh.rotation.y = Math.PI;

    // ── Wider Friendly A-Stance Denim Trouser Legs, Inside-Out Cuffs & Rounded Sneakers ──
    const thigh = makeBone(pelvisBone, `Thigh${sideName}`, side * 0.08, -0.018, 0.002);
    thigh.rotation.z = side * 0.16;
    addMesh(thigh, `DenimThighLeg${sideName}`, new THREE.CylinderGeometry(0.058, 0.053, 0.088, 20), denimIndigoMat, 0, -0.038, 0);

    const shin = makeBone(thigh, `Shin${sideName}`, 0, -0.072, 0);
    shin.rotation.z = side * -0.14;
    addMesh(shin, `DenimLowerLeg${sideName}`, new THREE.CylinderGeometry(0.053, 0.055, 0.042, 20), denimIndigoMat, 0, -0.016, 0);

    // Wide rolled lighter-blue inside-out denim cuff resting right on top of the sneaker!
    addMesh(shin, `DenimRolledCuff${sideName}`, new THREE.CylinderGeometry(0.062, 0.06, 0.042, 22), denimCuffMat, 0, -0.044, 0.002);
    const cuffRim = addMesh(
      shin,
      `DenimCuffRollLip${sideName}`,
      new THREE.TorusGeometry(0.059, 0.006, 10, 22),
      denimCuffMat,
      0,
      -0.025,
      0.002,
    );
    cuffRim.rotation.x = Math.PI / 2;

    // Boot bone placed so outsole bottom sits flush at `Y = 0.000`
    const boot = makeBone(shin, `Boot${sideName}`, 0, -0.064, 0);
    boot.rotation.y = side * 0.24;
    const upperMat = side < 0 ? sneakerOrangeMat : sneakerNavyMat; // Viewer-left (-X) burnt-orange; Viewer-right (+X) vintage-navy

    // Rounded canvas high-top collar + wider rounded vamp (ZERO boxy rectangles!)
    addMesh(boot, `SneakerCanvasCollar${sideName}`, new THREE.CylinderGeometry(0.044, 0.049, 0.054, 20), upperMat, 0, -0.01, -0.006);

    const vamp = addMesh(
      boot,
      `SneakerCanvasVamp${sideName}`,
      new THREE.SphereGeometry(0.047, 22, 16),
      upperMat,
      0,
      -0.032,
      0.018,
    );
    vamp.scale.set(1.06, 0.64, 1.38);

    // Wider scuffed warm-cream vulcanized rubber toe cap (`#cbbda6`)
    const toeCap = addMesh(
      boot,
      `SneakerCreamToeCap${sideName}`,
      new THREE.SphereGeometry(0.045, 22, 16),
      rubberCreamMat,
      0,
      -0.038,
      0.063,
    );
    toeCap.scale.set(1.1, 0.58, 1.08);

    // Rounded stadium-footprint vulcanized midsole + dark pinstripe + tread outsole (`bottom = -0.062` -> `Y = 0.000`)
    addMesh(boot, `SneakerRubberMidsole${sideName}`, midsoleGeo, rubberCreamMat, 0, -0.047, 0.024);
    addMesh(boot, `SneakerFoxingPinstripe${sideName}`, pinstripeGeo, rubberStripeMat, 0, -0.044, 0.024);
    addMesh(boot, `SneakerTreadOutsole${sideName}`, outsoleGeo, rubberStripeMat, 0, -0.057, 0.024);

    // Visible brass eyelets & crisscrossed cream shoelaces positioned cleanly on the instep vamp
    for (let e = 0; e < 4; e++) {
      const ey = -0.008 - e * 0.0075;
      const ez = 0.026 + e * 0.011;
      for (const ex of [-0.022, 0.022]) {
        const eyelet = addMesh(
          boot,
          `SneakerEyelet${sideName}${e + 1}`,
          new THREE.TorusGeometry(0.0038, 0.0012, 6, 12),
          agedBrassMat,
          ex,
          ey,
          ez,
        );
        eyelet.rotation.x = -0.7;
      }
      for (const cross of [-1, 1]) {
        const lace = addMesh(
          boot,
          `SneakerShoelace${sideName}${e + 1}`,
          new THREE.CylinderGeometry(0.0026, 0.0026, 0.048, 8),
          shoelaceCreamMat,
          0,
          ey - 0.001,
          ez + 0.005,
        );
        lace.rotation.z = Math.PI / 2 + cross * 0.22;
        lace.rotation.y = cross * 0.18;
      }
    }
  }

  // ── 7. Authored 4-Clip Animation Suite (3 Primary Focal Points: HeadBone, RockerSwitchBone, TailSwayBone) ──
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

  // Clip 1: `idle` — curious squirrel head perk, warm rocker pulse, springy S-coil tail follow-through
  const idleClip = new THREE.AnimationClip("idle", 3.2, [
    vTrack("PelvisBone", [0, 0.8, 1.6, 2.4, 3.2], [
      [0, 0.215, 0],
      [0, 0.211, 0],
      [0, 0.215, 0],
      [0, 0.211, 0],
      [0, 0.215, 0],
    ]),
    qTrack("HeadBone", [0, 0.7, 1.4, 1.85, 2.5, 3.2], [
      [0, 0, 0],
      [-0.04, 0.06, 0.03],
      [0.03, 0.05, -0.02],
      [-0.05, -0.07, -0.035],
      [0.02, -0.04, 0.02],
      [0, 0, 0],
    ]),
    qTrack("RockerSwitchBone", [0, 1.6, 3.2], [
      [0, 0, 0],
      [0.05, 0, 0],
      [0, 0, 0],
    ]),
    nTrack("RedChinRockerSwitch.material.emissiveIntensity", [0, 0.8, 1.6, 2.4, 3.2], [1.05, 1.45, 1.05, 1.45, 1.05]),
    qTrack("TailSwayBone", [0, 0.9, 1.75, 2.55, 3.2], [
      [0, 0, 0],
      [0.035, 0.04, -0.045],
      [-0.025, 0, 0.015],
      [0.035, -0.04, 0.045],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 1.6, 3.2], [
      [0, 0, 0.54],
      [-0.04, 0, 0.57],
      [0, 0, 0.54],
    ]),
    qTrack("ShoulderRight", [0, 1.6, 3.2], [
      [0, 0, -0.54],
      [-0.04, 0, -0.57],
      [0, 0, -0.54],
    ]),
  ]);

  // Clip 2: `sing` — expressive squirrel head phrasing, beat-synced rocker ruby pulse, lively tail sway
  const singClip = new THREE.AnimationClip("sing", 3.2, [
    vTrack("PelvisBone", [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2], [
      [0, 0.215, 0],
      [0, 0.207, 0],
      [0, 0.218, 0],
      [0, 0.207, 0],
      [0, 0.218, 0],
      [0, 0.207, 0],
      [0, 0.218, 0],
      [0, 0.207, 0],
      [0, 0.215, 0],
    ]),
    qTrack("CabinetBone", [0, 0.8, 1.6, 2.4, 3.2], [
      [0, 0, 0],
      [-0.03, 0.04, 0.025],
      [0.02, -0.04, -0.025],
      [-0.03, 0.03, 0.02],
      [0, 0, 0],
    ]),
    qTrack("HeadBone", [0, 0.45, 0.9, 1.6, 2.1, 2.65, 3.2], [
      [0, 0, 0],
      [-0.1, 0.08, 0.04],
      [0.05, 0.04, -0.02],
      [-0.09, -0.09, -0.04],
      [0.06, -0.05, 0.02],
      [-0.07, 0.05, 0.03],
      [0, 0, 0],
    ]),
    qTrack("RockerSwitchBone", [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2], [
      [0, 0, 0],
      [0.12, 0, 0],
      [-0.06, 0, 0],
      [0.12, 0, 0],
      [-0.06, 0, 0],
      [0.12, 0, 0],
      [-0.06, 0, 0],
      [0.12, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2],
      [1.0, 2.4, 1.15, 2.4, 1.15, 2.4, 1.15, 2.4, 1.0],
    ),
    qTrack("TailSwayBone", [0, 0.5, 1.0, 1.6, 2.2, 2.7, 3.2], [
      [0, 0, 0],
      [0.065, 0.07, -0.075],
      [-0.03, 0.02, 0.03],
      [0.065, -0.07, 0.075],
      [-0.03, -0.02, -0.03],
      [0.05, 0.04, -0.05],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.06, 0, 0.54],
      [-0.18, 0.06, 0.62],
      [-0.08, 0, 0.54],
      [-0.2, 0.06, 0.64],
      [-0.06, 0, 0.54],
    ]),
    qTrack("ShoulderRight", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.06, 0, -0.54],
      [-0.16, -0.06, -0.61],
      [-0.08, 0, -0.54],
      [-0.18, -0.06, -0.63],
      [-0.06, 0, -0.54],
    ]),
  ]);

  // Clip 3: `count-in` — 4-beat conductor head cues, rocker pulses, tail flicks, subtle brass clamp cues
  const countInClip = new THREE.AnimationClip("count-in", 2.4, [
    vTrack("PelvisBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0.215, 0],
      [0, 0.207, 0],
      [0, 0.217, 0],
      [0, 0.207, 0],
      [0, 0.217, 0],
      [0, 0.207, 0],
      [0, 0.217, 0],
      [0, 0.207, 0],
      [0, 0.215, 0],
    ]),
    qTrack("HeadBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [0.09, 0.04, 0],
      [-0.06, 0.02, 0],
      [0.09, -0.04, 0],
      [-0.06, -0.02, 0],
      [0.09, 0.04, 0],
      [-0.06, 0.02, 0],
      [0.11, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("RockerSwitchBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [0.14, 0, 0],
      [0, 0, 0],
      [0.14, 0, 0],
      [0, 0, 0],
      [0.14, 0, 0],
      [0, 0, 0],
      [0.16, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4],
      [1.0, 2.6, 1.0, 2.6, 1.0, 2.6, 1.0, 2.8, 1.0],
    ),
    qTrack("TailSwayBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [-0.06, 0, 0.04],
      [0.04, 0, -0.02],
      [-0.06, 0, -0.04],
      [0.04, 0, 0.02],
      [-0.06, 0, 0.04],
      [0.04, 0, -0.02],
      [-0.07, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-0.15, 0, 0.54],
      [-0.36, 0.06, 0.62],
      [-0.15, 0, 0.54],
      [-0.36, 0.06, 0.62],
      [-0.15, 0, 0.54],
      [-0.36, 0.06, 0.62],
      [-0.15, 0, 0.54],
      [-0.38, 0.06, 0.64],
      [-0.15, 0, 0.54],
    ]),
    qTrack("ShoulderRight", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-0.15, 0, -0.54],
      [-0.36, -0.06, -0.62],
      [-0.15, 0, -0.54],
      [-0.36, -0.06, -0.62],
      [-0.15, 0, -0.54],
      [-0.36, -0.06, -0.62],
      [-0.15, 0, -0.54],
      [-0.38, -0.06, -0.64],
      [-0.15, 0, -0.54],
    ]),
  ]);

  // Clip 4: `spark-surge` — chin rocker switch click, ruby neon surge, startled squirrel head double-take & springy tail pop
  const sparkSurgeClip = new THREE.AnimationClip("spark-surge", 3.2, [
    qTrack("RockerSwitchBone", [0, 0.42, 0.54, 1.95, 2.15, 3.2], [
      [0, 0, 0],
      [0, 0, 0],
      [0.24, 0, 0],
      [0.24, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.45, 0.55, 0.7, 0.85, 1.05, 1.9, 2.2, 3.2],
      [1.1, 0.35, 3.6, 1.9, 3.5, 2.5, 2.3, 1.15, 1.1],
    ),
    qTrack("HeadBone", [0, 0.45, 0.65, 0.95, 1.35, 1.9, 2.4, 3.2], [
      [0, 0, 0],
      [0.02, 0, 0],
      [-0.16, 0.08, -0.07],
      [-0.08, -0.14, 0.08],
      [-0.11, 0.1, -0.05],
      [-0.04, 0.02, 0],
      [0.03, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("TailSwayBone", [0, 0.48, 0.68, 0.95, 1.35, 1.85, 3.2], [
      [0, 0, 0],
      [0, 0, 0],
      [-0.14, 0, 0.09],
      [0.1, 0, -0.07],
      [-0.06, 0, 0.04],
      [0.03, 0, -0.02],
      [0, 0, 0],
    ]),
    qTrack("CabinetBone", [0, 0.48, 0.7, 1.85, 3.2], [
      [0, 0, 0],
      [0, 0, 0],
      [-0.06, 0.04, 0],
      [-0.03, 0.02, 0],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.48, 0.72, 1.9, 3.2], [
      [0, 0, 0.54],
      [0, 0, 0.54],
      [-0.14, 0, 0.7],
      [-0.08, 0, 0.62],
      [0, 0, 0.54],
    ]),
    qTrack("ShoulderRight", [0, 0.48, 0.72, 1.9, 3.2], [
      [0, 0, -0.54],
      [0, 0, -0.54],
      [-0.14, 0, -0.7],
      [-0.08, 0, -0.62],
      [0, 0, -0.54],
    ]),
  ]);

  root.animations = [idleClip, singClip, countInClip, sparkSurgeClip];
  root.userData.animations = root.animations;
  root.userData.proceduralSummary = {
    castId: "watt",
    heightDu: 92,
    crownHeightM: headTopBone.getWorldPosition(new THREE.Vector3()).y,
    clipNames: root.animations.map((c) => c.name),
  };

  root.updateMatrixWorld(true);
  return root;
}
