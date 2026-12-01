import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ProceduralModelOptions } from "../click/createClickModel";

/**
 * Studio 404 — Watt (Clothed Option 1 · `92 DU` / `234 mm`) `/img2threejs` Procedural Three.js Character Factory
 *
 * Rebuilt against all 6 locked 4K canon sheets (`watt_01_hero_3x4.jpg` .. `watt_06_expressions_8face_4k.jpg`):
 *  - Rigid weathered vintage-cream ABS power-strip torso (`CabinetBone`) with 2 vertically stacked,
 *    physically recessed 3D NEMA 5-15 duplex sockets (real geometric slots + D-shaped ground holes +
 *    internal brass contact glints; zero felt on hardware) and a translucent glowing ruby-red ribbed
 *    chin rocker switch in a matte-black bezel (`RockerSwitchBone`, `0°` OFF <-> `18°` ON + emissive pulse).
 *  - Dark-brown molded Bakelite wall-wart squirrel head (`HeadBone`) mounted on a visible ribbed dark
 *    mechanical neck post pivot, featuring a sloped forehead, blocky beveled cheeks, protruding squared-off
 *    snout, continuous recessed center parting-line seam, glossy black coaxial DC barrel jack nose with
 *    brass center pin, twin flat ivory plug-tab buck teeth solidly embedded beneath the snout lip, lateral
 *    glossy black bead eyes in aged-brass circular bezels, and twin solidly rooted upright glossy Bakelite
 *    clip ears (`HeadTopBone` at `Y = 0.815m` / `92 DU`).
 *  - Separate miniature faded-olive woven canvas electrician chore jacket worn open down the front so both
 *    NEMA sockets and chin switch remain 100% unobstructed, with ribbed warm-tan corduroy fold-down collar,
 *    rolled short sleeves, asymmetric antique-brass snaps (female rings right `-X`, male domes left `+X`),
 *    and a stitched left-chest (`+X`) pocket carrying a raised embroidered amber lightning-bolt patch.
 *  - Stitched brown leather waist belt with open rectangular aged-brass buckle over continuous A-stance raw
 *    indigo denim work jeans (front J-fly topstitching, curved front pockets with rivets, 5 belt loops, twin
 *    pentagonal rear pockets, wide pale inside-out rolled cuffs) resting cleanly over mismatched low-cut
 *    canvas sneakers flush at `Y = 0.000m` (`BootRight` `-X` / viewer-left = burnt-orange `#B8532A`,
 *    `BootLeft` `+X` / viewer-right = vintage navy `#2D3A52`) with cream rubber toe-caps, foxing pinstripes,
 *    brass eyelets, crisscrossed cream laces, and tied bows.
 *  - Corrugated black flexible conduit arms ending in heavy machined aged-brass OPEN C-clamp caliper hands.
 *  - Centered visible rear aged-brass circular tail grommet at the lower back hem anchoring a towering,
 *    continuous 26-strand S-curved coiled rainbow PVC-wire squirrel tail (`TailSwayBone`) peaking above head height.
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

type SurfaceKind = "abs" | "bakelite" | "canvas" | "corduroy" | "denim" | "leather" | "pvc" | "brass";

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
        rough = 0.88 + (rand() - 0.5) * 0.14;
      } else if (kind === "bakelite") {
        // Subtle vintage phenolic resin micro-grain (matte-satin modulation around 0.90)
        const grain = Math.sin(x * 0.65) * Math.cos(y * 0.65) * 0.08;
        val = grain + (rand() - 0.5) * 0.14;
        rough = 0.9 + (rand() - 0.5) * 0.14;
      } else if (kind === "canvas") {
        // Fine miniature woven cotton duck canvas (high frequency so it never tiles like a grid)
        const w1 = Math.sin((x / size) * Math.PI * 168);
        const w2 = Math.sin((y / size) * Math.PI * 168);
        val = (w1 + w2) * 0.22 + (rand() - 0.5) * 0.16;
        rough = 0.89 + (rand() - 0.5) * 0.07;
      } else if (kind === "corduroy") {
        const wales = Math.cos((x / size) * Math.PI * 64);
        const nap = Math.sin((y / size) * Math.PI * 160) * 0.12;
        val = wales * 0.72 + nap + (rand() - 0.5) * 0.1;
        rough = 0.87 + (1 - (wales * 0.5 + 0.5)) * 0.1;
      } else if (kind === "denim") {
        const twill = Math.sin(((x + y * 1.45) / size) * Math.PI * 128);
        val = twill * 0.3 + (rand() - 0.5) * 0.16;
        rough = 0.89 + (rand() - 0.5) * 0.08;
      } else if (kind === "leather") {
        const pebble = Math.sin(x * 0.46) * Math.cos(y * 0.41) * 0.24;
        val = pebble + (rand() - 0.5) * 0.22;
        rough = 0.54 + (rand() - 0.5) * 0.14;
      } else if (kind === "brass") {
        const brush = Math.sin((y / size) * Math.PI * 90) * 0.12;
        val = brush + (rand() - 0.5) * 0.18;
        rough = 0.86 + (rand() - 0.5) * 0.18;
      } else {
        val = (rand() - 0.5) * 0.04;
        rough = 0.88 + (rand() - 0.5) * 0.12;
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
    kind === "corduroy"
      ? 2.2
      : kind === "canvas" || kind === "denim"
        ? 1.15
        : kind === "leather"
          ? 1.25
          : kind === "brass"
            ? 0.9
            : 0.55;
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

  // Weathered vintage warm-cream rigid ABS plastic (`#cfc4ae` — aged workshop ivory, zero felt!)
  ctx.fillStyle = "#cbc0aa";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.02 + rand() * 0.09) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.36 ? "rgba(96,84,66,0.22)" : "rgba(222,213,194,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.35 ? "rgba(68,58,44,0.2)" : "rgba(224,214,196,0.14)";
    ctx.fillRect(rand() * size, rand() * size, 1.4, 1.4);
  }
  ctx.lineCap = "round";
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = (0.014 + rand() * 0.055) * size;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.35 ? "rgba(74,64,50,0.24)" : "rgba(226,216,198,0.14)";
    ctx.lineWidth = 0.7 + rand() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBakeliteHeadTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(4112);

  // Vintage dark-brown molded Bakelite (`#503d33` base with matte phenolic micro-pebble)
  ctx.fillStyle = "#503d33";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 360; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.02 + rand() * 0.09) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.5 ? "rgba(38,26,20,0.2)" : "rgba(104,82,68,0.12)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(30,20,14,0.16)" : "rgba(116,94,80,0.1)";
    ctx.fillRect(rand() * size, rand() * size, 1.4, 1.4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNemaFaceplateTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(4049);

  // Weathered vintage beige-cream molded ABS faceplate with perimeter shadow & grime
  ctx.fillStyle = "#c8bca6";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.03 + rand() * 0.085) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(82,70,54,0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Molded recessed square perimeter bevel groove
  const pad = size * 0.055;
  ctx.strokeStyle = "rgba(64,54,40,0.68)";
  ctx.lineWidth = size * 0.032;
  ctx.beginPath();
  ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, size * 0.1);
  ctx.stroke();

  ctx.strokeStyle = "rgba(232,224,208,0.45)";
  ctx.lineWidth = size * 0.012;
  ctx.beginPath();
  ctx.roundRect(pad * 1.4, pad * 1.4, size - pad * 2.8, size - pad * 2.8, size * 0.08);
  ctx.stroke();

  // Subtle grime ring halos around the physical 3D slots
  const grimeHalo = (cx: number, cy: number, rx: number, ry: number) => {
    const g = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.3, cx, cy, Math.max(rx, ry) * 1.5);
    g.addColorStop(0, "rgba(58,48,36,0.42)");
    g.addColorStop(1, "rgba(58,48,36,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - rx * 1.8, cy - ry * 1.8, rx * 3.6, ry * 3.6);
  };
  grimeHalo(size * 0.31, size * 0.36, size * 0.09, size * 0.16);
  grimeHalo(size * 0.69, size * 0.36, size * 0.09, size * 0.14);
  grimeHalo(size * 0.5, size * 0.72, size * 0.12, size * 0.12);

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
  g.addColorStop(0, "#680907");
  g.addColorStop(0.18, "#be1810");
  g.addColorStop(0.5, "#e62618");
  g.addColorStop(0.82, "#be1810");
  g.addColorStop(1, "#680907");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Bright warm internal neon lamp hotspot matching watt_03 panel 2 & watt_06 Sparked On
  const glow = ctx.createRadialGradient(128, 64, 3, 128, 64, 78);
  glow.addColorStop(0, "rgba(255,248,236,0.98)");
  glow.addColorStop(0.2, "rgba(255,148,125,0.86)");
  glow.addColorStop(0.58, "rgba(232,30,18,0.42)");
  glow.addColorStop(1, "rgba(140,8,8,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 128);

  // Fine vertical molded translucent diffuser ridges
  for (let x = 14; x < 244; x += 10) {
    ctx.fillStyle = "rgba(65,6,4,0.28)";
    ctx.fillRect(x, 6, 3, 116);
    ctx.fillStyle = "rgba(255,212,200,0.18)";
    ctx.fillRect(x + 3, 6, 2, 116);
  }

  // Molded top & bottom bevel rim darkening
  ctx.fillStyle = "rgba(45,4,3,0.45)";
  ctx.fillRect(0, 0, 256, 9);
  ctx.fillRect(0, 119, 256, 9);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOliveCanvasTexture(size: number, withPlacketStitch = false): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(withPlacketStitch ? 6018 : 6012);

  // Rich weathered faded-olive cotton duck canvas (`#677156`)
  ctx.fillStyle = "#677156";
  ctx.fillRect(0, 0, size, size);

  // Organic sun-washed dye variation
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.02 + rand() * 0.09) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.46 ? "rgba(144,154,122,0.14)" : "rgba(62,70,50,0.18)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine cotton weave micro-threads (sub-pixel/fine so no chunky grid artifacts!)
  const step = Math.max(2, Math.round(size / 160));
  ctx.fillStyle = "rgba(42,48,34,0.08)";
  for (let y = 0; y < size; y += step * 2) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = "rgba(176,184,156,0.06)";
  for (let x = 0; x < size; x += step * 2) {
    ctx.fillRect(x, 0, 1, size);
  }
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(46,52,38,0.13)" : "rgba(170,178,148,0.09)";
    ctx.fillRect(rand() * size, rand() * size, 1.2, 1.2);
  }

  if (withPlacketStitch) {
    // Crisp dashed vertical placket & bottom hem topstitching
    ctx.strokeStyle = "rgba(198,196,170,0.72)";
    ctx.lineWidth = Math.max(2, size * 0.008);
    ctx.setLineDash([size * 0.022, size * 0.015]);
    ctx.strokeRect(size * 0.07, size * 0.03, size * 0.86, size * 0.91);
    ctx.setLineDash([]);
    // Subtle folded hem shadow
    ctx.fillStyle = "rgba(38,44,30,0.28)";
    ctx.fillRect(0, size * 0.93, size, size * 0.07);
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

  ctx.fillStyle = "#6e785c";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(44,50,34,0.16)" : "rgba(166,174,144,0.11)";
    ctx.fillRect(rand() * size, rand() * size, 1.3, 1.3);
  }

  // Stitched pocket hem & dashed perimeter topstitch
  ctx.strokeStyle = "rgba(202,200,174,0.82)";
  ctx.lineWidth = Math.max(3, size * 0.02);
  ctx.setLineDash([size * 0.048, size * 0.03]);
  ctx.strokeRect(size * 0.06, size * 0.06, size * 0.88, size * 0.88);
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(40,46,32,0.45)";
  ctx.fillRect(0, size * 0.14, size, size * 0.026);

  // Subtle stitched dark recess shadow behind 3D extruded amber lightning bolt
  const boltPts: [number, number][] = [
    [0.57, 0.16],
    [0.29, 0.53],
    [0.49, 0.53],
    [0.39, 0.86],
    [0.71, 0.45],
    [0.52, 0.45],
  ];
  const traceBolt = () => {
    ctx.beginPath();
    boltPts.forEach(([bx, by], i) => {
      if (i === 0) ctx.moveTo(bx * size, by * size);
      else ctx.lineTo(bx * size, by * size);
    });
    ctx.closePath();
  };

  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.07;
  ctx.strokeStyle = "#4d2c09";
  traceBolt();
  ctx.stroke();

  const bg = ctx.createLinearGradient(0, size * 0.16, 0, size * 0.86);
  bg.addColorStop(0, "#f5b83e");
  bg.addColorStop(0.5, "#e69622");
  bg.addColorStop(1, "#c77414");
  ctx.fillStyle = bg;
  traceBolt();
  ctx.fill();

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

  ctx.fillStyle = "#a27541";
  ctx.fillRect(0, 0, size, size);

  const waleCount = 24;
  const waleW = size / waleCount;
  for (let i = 0; i < waleCount; i++) {
    const x0 = i * waleW;
    const g = ctx.createLinearGradient(x0, 0, x0 + waleW, 0);
    g.addColorStop(0, "#62401f");
    g.addColorStop(0.25, "#9c703e");
    g.addColorStop(0.52, "#b58954");
    g.addColorStop(0.78, "#906636");
    g.addColorStop(1, "#62401f");
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, waleW + 0.5, size);
  }

  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(58,38,18,0.14)" : "rgba(222,184,140,0.12)";
    ctx.fillRect(rand() * size, rand() * size, 1.4, 1.4);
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

  ctx.fillStyle = insideOut ? "#4c637c" : "#243a56";
  ctx.fillRect(0, 0, size, size);

  // Authentic knee/thigh wear & indigo depth
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.025 + rand() * 0.085) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(
      0,
      insideOut
        ? rand() > 0.45
          ? "rgba(150,174,198,0.18)"
          : "rgba(72,96,122,0.18)"
        : rand() > 0.42
          ? "rgba(68,100,138,0.22)"
          : "rgba(16,28,48,0.24)",
    );
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine diagonal indigo twill lines
  ctx.strokeStyle = insideOut ? "rgba(210,222,234,0.13)" : "rgba(166,188,216,0.1)";
  ctx.lineWidth = 1.0;
  const step = Math.max(3, size / 96);
  for (let p = -size; p < size * 2; p += step) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p + size * 0.72, size);
    ctx.stroke();
  }

  // Gold topstitch hem along bottom of inside-out cuff
  if (insideOut) {
    ctx.strokeStyle = "rgba(206,150,62,0.85)";
    ctx.lineWidth = Math.max(2, size * 0.012);
    ctx.setLineDash([size * 0.032, size * 0.02]);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.88);
    ctx.lineTo(size, size * 0.88);
    ctx.stroke();
    ctx.setLineDash([]);
  }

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

  ctx.fillStyle = "#623721";
  ctx.fillRect(0, 0, size, h);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(38,20,10,0.22)" : "rgba(134,82,50,0.16)";
    ctx.fillRect(rand() * size, rand() * h, 2, 2);
  }

  // Crisp double-row saddle-stitch lines
  ctx.strokeStyle = "#c29460";
  ctx.lineWidth = Math.max(2, h * 0.058);
  ctx.setLineDash([h * 0.17, h * 0.12]);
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

function makeScuffedRubberTexture(size: number): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const rand = mulberry32(9311);

  ctx.fillStyle = "#c0af92";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (0.03 + rand() * 0.09) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.32 ? "rgba(92,72,50,0.28)" : "rgba(218,206,184,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = "rgba(88,72,54,0.28)";
    ctx.lineWidth = 1 + rand() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * size * 0.08, y + (rand() - 0.5) * size * 0.03);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Shared exact surface evaluator for Watt's dark-brown molded Bakelite wall-wart squirrel head.
 * Used for BOTH the sculpted head mesh AND the exact hugging center clamshell parting-line seam!
 *
 * Matches `watt_02_turnaround_16x9.jpg` (Front 0°, 3/4 45°, Side 90°, Back 180°) and `watt_03` panel 1:
 *  - Tall, blocky rounded-trapezoid Bakelite power-adapter housing (`y ≈ 0.005..0.195m`, height ~0.190m)
 *  - Flatter vertical rear wall (`z ≈ -0.072m`) with crisp rounded top-rear shoulder
 *  - Sloped flat-ish forehead plane descending forward into a chunky protruding squared-rounded snout (`z ≈ +0.118m`)
 *  - Broad flat-beveled lateral cheeks where the brass-bezel bead eyes sit flush
 *  - Crisp flat-ish lower jaw underside directly over the buck teeth & red chin rocker switch
 */
function evalBakeliteHeadPoint(ux: number, uy: number, uz: number, out: THREE.Vector3): THREE.Vector3 {
  // Blocky molded vintage Bakelite wall-wart housing (trapezoidal forehead, flat vertical cheeks, chunky squared snout)
  const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.64);
  const sy = Math.sign(uy) * Math.pow(Math.abs(uy), 0.72);
  const sz = Math.sign(uz) * Math.pow(Math.abs(uz), 0.74);

  const bx = THREE.MathUtils.lerp(ux, sx, 0.62);
  const by = THREE.MathUtils.lerp(uy, sy, 0.52);
  const bz = THREE.MathUtils.lerp(uz, sz, 0.42);

  // Taller trapezoidal housing (`local y = 0.008..0.200`, height ~0.192m), broader squared cheeks & snout
  const crownTaper = 1 - 0.19 * Math.max(0, by);
  const jawTaper = 1 - 0.08 * Math.max(0, -by - 0.55);
  let x = bx * 0.094 * crownTaper * jawTaper;
  let y = by * 0.094 + 0.104;
  let z = bz * 0.085 - 0.005;

  // Flatter vertical rear wall matching watt_02 side view
  if (uz < -0.1) {
    const backAmt = (-0.1 - uz) / 0.9;
    z += backAmt * 0.018;
  }

  // Iconic ~35° sloped Bakelite forehead plane descending into chunky protruding squared-off muzzle
  const fwd = Math.max(0, uz);
  const muzzleVert = Math.exp(-Math.pow((by + 0.24) / 0.56, 2));
  const foreheadSlope = Math.max(0, by + 0.05) * fwd;
  z += Math.pow(fwd, 1.02) * muzzleVert * 0.058;
  z -= Math.pow(foreheadSlope, 1.2) * 0.036;

  // Keep front snout broad & squared-off horizontally (`watt_03` panel 1)
  const muzzleLatTaper = 1 - Math.pow(fwd, 1.2) * 0.14;
  x *= muzzleLatTaper;

  // Flat-ish front muzzle pad face
  if (z > 0.108) {
    z = 0.108 + (z - 0.108) * 0.32;
  }

  // Extend front snout bottom cleanly down to `y ≈ 0.018` so ivory buck teeth emerge directly out of the snout lip!
  if (uz > 0.25 && by < -0.25) {
    const muzzleDrop = Math.min(1, (uz - 0.25) / 0.55) * Math.min(1, (-0.25 - by) / 0.65);
    y -= muzzleDrop * 0.016;
  }

  // Crisp flat-beveled underside jaw plane
  if (uy < -0.62) {
    const flat = (-0.62 - uy) / 0.38;
    y += flat * 0.012;
  }

  return out.set(x, y, z);
}

function createBakeliteSquirrelHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();
  const out = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    evalBakeliteHeadPoint(v.x, v.y, v.z, out);
    pos.setXYZ(i, out.x, out.y, out.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Upturned rigid dark-brown Bakelite clip ear: thick rounded-tab ear with smooth concave front scoop
 * and deeply overlapping base (`y = -0.018..+0.064`) so it NEVER floats detached from the skull!
 */
function createBakeliteEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 28, 22);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ux = v.x;
    const uy = v.y;
    const uz = v.z;

    const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.7);
    const bx = THREE.MathUtils.lerp(ux, sx, 0.46);
    const tipTaper = 1 - Math.max(0, uy) * 0.16;
    const x = bx * 0.024 * tipTaper;
    // Extends from y=-0.018 (deep root inside skull) up to +0.069 (rounded ear tip)
    const y = (uy * 0.5 + 0.5) * 0.087 - 0.018;
    let z = uz * 0.018 * (1 - Math.max(0, uy) * 0.15);

    // Concave front inner ear scoop
    if (uz > 0.12 && Math.abs(ux) < 0.72 && uy > -0.35 && uy < 0.78) {
      z -= 0.0052 * (1 - Math.abs(ux) * 1.25);
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Tailored tapered corduroy collar lapel wing with normalized UVs so vertical corduroy wales read crisp!
 */
function createCorduroyLapelGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.022, 0.034);
  shape.lineTo(0.032, 0.028);
  shape.quadraticCurveTo(0.04, -0.004, 0.022, -0.044);
  shape.quadraticCurveTo(0.002, -0.046, -0.024, -0.018);
  shape.quadraticCurveTo(-0.03, 0.008, -0.022, 0.034);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0038,
    bevelSize: 0.0032,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.center();
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 14 + 0.5, uv.getY(i) * 14 + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Raised 3D embroidered amber lightning bolt for left chest pocket (`watt_03` panel 2).
 */
function createLightningBoltGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0035, 0.0175);
  shape.lineTo(-0.0115, -0.0015);
  shape.lineTo(-0.0008, -0.0015);
  shape.lineTo(-0.006, -0.018);
  shape.lineTo(0.011, 0.0025);
  shape.lineTo(0.0005, 0.0025);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0022,
    bevelEnabled: true,
    bevelThickness: 0.0009,
    bevelSize: 0.0008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.0011);
  return geo;
}

/**
 * Physical D-shaped grounding cavity geometry for real 3D NEMA 5-15 outlets.
 */
function createDGroundCavityGeometry(r: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r, 0, Math.PI, false);
  shape.lineTo(-r, -r * 0.85);
  shape.lineTo(r, -r * 0.85);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * Stadium-shaped rounded sneaker sole footprint so sneakers are never boxy!
 */
function createRoundedSoleGeometry(width: number, length: number, height: number, bevel = 0.0025): THREE.BufferGeometry {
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
    curveSegments: 20,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

/**
 * Curved aged-brass OPEN C-clamp jaw geometry (`ExtrudeGeometry` with clean chamfer bevel).
 * Sweeps ~115° from pivot leaving a bold, unmistakable ~80° open mouth at the bottom
 * (matching `watt_01_hero_3x4.jpg` and `watt_03` panel 4 — NEVER a closed padlock O-ring!).
 */
function createOpenBrassClampJawGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Pivot at origin; sweeps out to +X, curves down and slightly inward, stopping cleanly open at x = +0.015!
  shape.moveTo(0.008, 0.004);
  shape.bezierCurveTo(0.028, -0.005, 0.036, -0.028, 0.029, -0.052);
  shape.bezierCurveTo(0.025, -0.062, 0.017, -0.069, 0.011, -0.067);
  // Crisp flat-notched caliper gripping tip
  shape.lineTo(0.007, -0.055);
  shape.bezierCurveTo(0.014, -0.052, 0.018, -0.043, 0.019, -0.031);
  shape.bezierCurveTo(0.019, -0.018, 0.012, -0.009, 0.0, -0.006);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.0024,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.translate(0, 0, -0.006);
  return geo;
}

/**
 * Pentagonal denim rear pocket geometry (`watt_02` 180° view).
 */
function createPentagonalPocketGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.025, 0.026);
  shape.lineTo(0.025, 0.026);
  shape.lineTo(0.023, -0.014);
  shape.lineTo(0.0, -0.028);
  shape.lineTo(-0.023, -0.014);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.0025);
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 16 + 0.5, uv.getY(i) * 16 + 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

export function createWattModel(options: ProceduralModelOptions = {}): THREE.Group {
  const wf = Boolean(options.wireframe);
  const texSize = Math.min(1024, Math.max(256, options.textureSize ?? 512));

  const root = new THREE.Group();
  root.name = "Watt";

  // ── Shared Procedural Maps & Calibrated PBR Materials ──
  const absMaps = makeSurfaceMaps(128, 101, "abs");
  const bakeliteMaps = makeSurfaceMaps(128, 102, "bakelite");
  const canvasMaps = makeSurfaceMaps(128, 103, "canvas");
  const corduroyMaps = makeSurfaceMaps(128, 104, "corduroy");
  const denimMaps = makeSurfaceMaps(128, 105, "denim");
  const leatherMaps = makeSurfaceMaps(128, 106, "leather");
  const pvcMaps = makeSurfaceMaps(64, 107, "pvc");
  const brassMaps = makeSurfaceMaps(128, 108, "brass");

  const creamAbsTex = makeCreamAbsPlasticTexture(texSize);
  const bakeliteTex = makeBakeliteHeadTexture(texSize);
  const nemaFaceTex = makeNemaFaceplateTexture(512);
  const rockerTex = makeRockerSwitchTexture();
  const oliveCanvasTex = makeOliveCanvasTexture(texSize, false);
  const olivePlacketTex = makeOliveCanvasTexture(texSize, true);
  const lightningPatchTex = makeLightningPatchTexture(512);
  const corduroyTex = makeCorduroyTexture(256);
  const indigoDenimTex = makeDenimTexture(texSize, false);
  const cuffDenimTex = makeDenimTexture(256, true);
  const leatherBeltTex = makeLeatherBeltTexture(512);
  const rubberTex = makeScuffedRubberTexture(256);

  const creamAbsMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: creamAbsTex,
    roughness: 0.46,
    metalness: 0.02,
    clearcoat: 0.16,
    clearcoatRoughness: 0.42,
    roughnessMap: absMaps.roughnessMap,
    normalMap: absMaps.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    wireframe: wf,
  });

  const nemaOutletFaceMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: nemaFaceTex,
    roughness: 0.48,
    metalness: 0.02,
    clearcoat: 0.14,
    clearcoatRoughness: 0.45,
    wireframe: wf,
  });

  const slotDarkInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x0d0b09,
    roughness: 0.92,
    metalness: 0.02,
    wireframe: wf,
  });

  const slotBevelShadowMat = new THREE.MeshStandardMaterial({
    color: 0x7d705c,
    roughness: 0.65,
    metalness: 0.02,
    wireframe: wf,
  });

  const bakeliteBrownMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: bakeliteTex,
    roughness: 0.62,
    metalness: 0.02,
    clearcoat: 0.04,
    clearcoatRoughness: 0.55,
    roughnessMap: bakeliteMaps.roughnessMap,
    normalMap: bakeliteMaps.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    wireframe: wf,
  });

  const bakeliteEarMat = new THREE.MeshPhysicalMaterial({
    color: 0x432d21,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.36,
    roughnessMap: bakeliteMaps.roughnessMap,
    wireframe: wf,
  });

  const bakeliteSeamMat = new THREE.MeshStandardMaterial({
    color: 0x2b1d15,
    roughness: 0.78,
    metalness: 0.02,
    wireframe: wf,
  });

  const blackGlossAbsMat = new THREE.MeshPhysicalMaterial({
    color: 0x111112,
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    wireframe: wf,
  });

  const blackEyeBeadMat = new THREE.MeshPhysicalMaterial({
    color: 0x050507,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    wireframe: wf,
  });

  const ivoryTeethMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2d8c0,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.16,
    clearcoatRoughness: 0.36,
    roughnessMap: absMaps.roughnessMap,
    wireframe: wf,
  });

  const bezelMatteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x171615,
    roughness: 0.58,
    metalness: 0.06,
    wireframe: wf,
  });

  const rockerRedMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: rockerTex,
    emissive: new THREE.Color(0xff2210),
    emissiveMap: rockerTex,
    emissiveIntensity: 1.35,
    roughness: 0.16,
    metalness: 0.04,
    clearcoat: 0.78,
    clearcoatRoughness: 0.16,
    wireframe: wf,
  });

  const oliveJacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: oliveCanvasTex,
    roughness: 0.9,
    metalness: 0.0,
    roughnessMap: canvasMaps.roughnessMap,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    wireframe: wf,
  });

  const olivePlacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: olivePlacketTex,
    roughness: 0.9,
    metalness: 0.0,
    roughnessMap: canvasMaps.roughnessMap,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    wireframe: wf,
  });

  const pocketPatchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lightningPatchTex,
    roughness: 0.88,
    metalness: 0.0,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    wireframe: wf,
  });

  const lightningAmberMat = new THREE.MeshStandardMaterial({
    color: 0xec9c24,
    roughness: 0.72,
    metalness: 0.04,
    wireframe: wf,
  });

  const corduroyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: corduroyTex,
    roughness: 0.9,
    metalness: 0.0,
    roughnessMap: corduroyMaps.roughnessMap,
    normalMap: corduroyMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    wireframe: wf,
  });

  const agedBrassMat = new THREE.MeshStandardMaterial({
    color: 0x786238,
    roughness: 0.6,
    metalness: 0.5,
    roughnessMap: brassMaps.roughnessMap,
    normalMap: brassMaps.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    wireframe: wf,
  });

  const creamCradleMat = new THREE.MeshStandardMaterial({
    color: 0xc9beaa,
    roughness: 0.58,
    metalness: 0.02,
    normalMap: absMaps.normalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    wireframe: wf,
  });

  const leatherBeltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leatherBeltTex,
    roughness: 0.56,
    metalness: 0.03,
    roughnessMap: leatherMaps.roughnessMap,
    normalMap: leatherMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    wireframe: wf,
  });

  const denimIndigoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: indigoDenimTex,
    roughness: 0.9,
    metalness: 0.0,
    roughnessMap: denimMaps.roughnessMap,
    normalMap: denimMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    wireframe: wf,
  });

  const denimCuffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: cuffDenimTex,
    roughness: 0.91,
    metalness: 0.0,
    roughnessMap: denimMaps.roughnessMap,
    normalMap: denimMaps.normalMap,
    normalScale: new THREE.Vector2(0.48, 0.48),
    wireframe: wf,
  });

  const denimStitchGoldMat = new THREE.MeshStandardMaterial({
    color: 0xcf943c,
    roughness: 0.78,
    metalness: 0.02,
    wireframe: wf,
  });

  const conduitBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e1e1d,
    roughness: 0.4,
    metalness: 0.08,
    clearcoat: 0.22,
    clearcoatRoughness: 0.42,
    wireframe: wf,
  });

  const sneakerOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xb4522a,
    roughness: 0.87,
    metalness: 0.0,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    wireframe: wf,
  });

  const sneakerNavyMat = new THREE.MeshStandardMaterial({
    color: 0x2c3a54,
    roughness: 0.87,
    metalness: 0.0,
    normalMap: canvasMaps.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    wireframe: wf,
  });

  const rubberCreamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: rubberTex,
    roughness: 0.86,
    metalness: 0.01,
    normalMap: absMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    wireframe: wf,
  });

  const rubberStripeMat = new THREE.MeshStandardMaterial({
    color: 0x2a211a,
    roughness: 0.82,
    wireframe: wf,
  });

  const shoelaceCreamMat = new THREE.MeshStandardMaterial({
    color: 0xdfd3bc,
    roughness: 0.86,
    wireframe: wf,
  });

  const makePvcWireMat = (hex: number) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.36,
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

  // ── Bone Hierarchy (`Y = 0.000m` sneaker soles -> `HeadTopBone` ear crown at `Y = 0.815m` / `92 DU`) ──
  const rootBone = makeBone(root, "RootBone", 0, 0, 0);
  const pelvisBone = makeBone(rootBone, "PelvisBone", 0, 0.228, 0);
  const cabinetBone = makeBone(pelvisBone, "CabinetBone", 0, 0.196, 0); // Torso center at world Y = 0.424m
  const headBone = makeBone(cabinetBone, "HeadBone", 0, 0.138, 0.012); // Stocky canon stance: buck teeth hover cleanly over chin switch (`world Y = 0.562m`)
  const rockerBone = makeBone(cabinetBone, "RockerSwitchBone", 0, 0.122, 0.068); // Glowing chin switch (world Y = 0.546m)
  const tailSwayBone = makeBone(cabinetBone, "TailSwayBone", 0, -0.098, -0.086); // Centered rear brass grommet pivot (world Y = 0.326m)
  const headTopBone = makeBone(cabinetBone, "HeadTopBone", 0, 0.382, 0); // Ear crown world Y = 0.806m (92 DU)

  // ── 1. Rigid Weathered Cream ABS Power-Strip Torso + 2 Physical 3D NEMA 5-15 Outlets + Chin Rocker ──
  // Height 0.278m centered at y = -0.002 so top is cleanly framed inside olive jacket shoulders & corduroy collar (ZERO white corners poking out!)
  addBox(cabinetBone, "PowerStripMainHousing", creamAbsMat, 0, -0.002, 0, 0.192, 0.278, 0.126, 0.02);

  // Visible dark ribbed mechanical neck post pivot (`watt_04` exploded & `watt_06` Chorus Belt!)
  const neckPostGroup = new THREE.Group();
  neckPostGroup.name = "MechanicalNeckPost";
  neckPostGroup.position.set(0, 0.138, 0.006);
  cabinetBone.add(neckPostGroup);
  addMesh(neckPostGroup, "NeckPostCore", new THREE.CylinderGeometry(0.025, 0.028, 0.044, 18), conduitBlackMat, 0, 0.016, 0);
  for (let nr = 0; nr < 3; nr++) {
    const nRing = addMesh(
      neckPostGroup,
      `NeckPostRib${nr + 1}`,
      new THREE.TorusGeometry(0.028, 0.0046, 8, 18),
      conduitBlackMat,
      0,
      0.005 + nr * 0.011,
      0,
    );
    nRing.rotation.x = Math.PI / 2;
  }

  // Strictly 2 exposed vertical straight NEMA 5-15 outlets with REAL 3D recessed slots & D-ground cavities!
  const dGroundOuterGeo = createDGroundCavityGeometry(0.0082, 0.003);
  const dGroundInnerGeo = createDGroundCavityGeometry(0.0064, 0.005);
  for (const [idx, oy] of [
    [1, 0.042],
    [2, -0.056],
  ] as const) {
    const outletGroup = new THREE.Group();
    outletGroup.name = `NemaDuplexOutlet${idx}`;
    outletGroup.position.set(0, oy, 0.064);
    cabinetBone.add(outletGroup);

    // Molded ABS recessed socket faceplate
    addBox(outletGroup, `NemaOutletBevel${idx}`, creamAbsMat, 0, 0, 0.002, 0.084, 0.082, 0.009, 0.008);
    addMesh(outletGroup, `NemaOutletFace${idx}`, new THREE.PlaneGeometry(0.076, 0.074), nemaOutletFaceMat, 0, 0, 0.0067);

    // Left neutral vertical blade slot (taller, authentic NEMA 5-15!)
    addBox(outletGroup, `NemaNeutralBevel${idx}`, slotBevelShadowMat, -0.0145, 0.011, 0.0058, 0.0105, 0.0255, 0.0026, 0.0012);
    addBox(outletGroup, `NemaNeutralSlot${idx}`, slotDarkInteriorMat, -0.0145, 0.011, 0.0062, 0.0068, 0.022, 0.0034, 0.0008);
    addMesh(outletGroup, `NemaNeutralBrass${idx}`, new THREE.BoxGeometry(0.0018, 0.015, 0.0015), agedBrassMat, -0.0145, 0.011, 0.0074);

    // Right hot vertical blade slot (slightly shorter, authentic NEMA 5-15!)
    addBox(outletGroup, `NemaHotBevel${idx}`, slotBevelShadowMat, 0.0145, 0.011, 0.0058, 0.0105, 0.0215, 0.0026, 0.0012);
    addBox(outletGroup, `NemaHotSlot${idx}`, slotDarkInteriorMat, 0.0145, 0.011, 0.0062, 0.0068, 0.0185, 0.0034, 0.0008);
    addMesh(outletGroup, `NemaHotBrass${idx}`, new THREE.BoxGeometry(0.0018, 0.013, 0.0015), agedBrassMat, 0.0145, 0.011, 0.0074);

    // Bottom D-shaped grounding cavity (physical arch-top D recess)
    addMesh(outletGroup, `NemaGroundBevel${idx}`, dGroundOuterGeo, slotBevelShadowMat, 0, -0.0175, 0.0058);
    addMesh(outletGroup, `NemaGroundCavity${idx}`, dGroundInnerGeo, slotDarkInteriorMat, 0, -0.0178, 0.0064);
  }

  // Glowing translucent ruby-red chin rocker switch inside matte-black recessed bezel (`RockerSwitchBone`)
  addBox(cabinetBone, "ChinRockerBezel", bezelMatteBlackMat, 0, 0.122, 0.066, 0.078, 0.033, 0.016, 0.0035);
  addBox(cabinetBone, "ChinRockerWell", slotDarkInteriorMat, 0, 0.122, 0.0715, 0.066, 0.023, 0.008, 0.002);
  const rockerMesh = addBox(rockerBone, "RedChinRockerSwitch", rockerRedMat, 0, 0, 0.006, 0.062, 0.021, 0.014, 0.0035);
  rockerMesh.rotation.x = 0.0; // 0° OFF base; clips snap up to 18° (0.314 rad) ON!
  // Fine physical diffuser ribs across translucent rocker paddle
  for (let rr = -2; rr <= 2; rr++) {
    addBox(rockerMesh, `RockerDiffuserRib${rr + 3}`, rockerRedMat, rr * 0.0105, 0, 0.0066, 0.0018, 0.017, 0.0018, 0.0005);
  }

  // ── 2. Dark-Brown Molded Bakelite Wall-Wart Squirrel Head (`HeadBone`) ──
  const headShellGeo = createBakeliteSquirrelHeadGeometry();
  addMesh(headBone, "BakeliteSquirrelHead", headShellGeo, bakeliteBrownMat, 0, 0, 0);
  // Subtle molded cream ABS rear adapter housing cradle tucked cleanly behind Bakelite shell (`watt_01_hero_3x4.jpg`!)
  addBox(headBone, "BakeliteCreamRearCradle", creamCradleMat, 0, 0.056, -0.032, 0.128, 0.088, 0.072, 0.028);

  // Continuous recessed center Bakelite clamshell parting seam evaluated directly on the head surface!
  const seamPts: THREE.Vector3[] = [];
  const tmpPt = new THREE.Vector3();
  for (let i = 0; i <= 26; i++) {
    const theta = -0.35 + (i / 26) * 2.58;
    const uy = Math.cos(theta);
    const uz = Math.sin(theta);
    evalBakeliteHeadPoint(0, uy, uz, tmpPt);
    const outDir = new THREE.Vector3(0, uy, uz).normalize();
    seamPts.push(tmpPt.clone().addScaledVector(outDir, 0.0005));
  }
  const seamCurve = new THREE.CatmullRomCurve3(seamPts);
  addMesh(headBone, "BakelitePartingSeam", new THREE.TubeGeometry(seamCurve, 44, 0.001, 6, false), bakeliteSeamMat);

  // Glossy black coaxial DC barrel jack nose embedded cleanly into front Bakelite muzzle (`watt_03` panel 1)
  const noseGroup = new THREE.Group();
  noseGroup.name = "CoaxialBarrelJackNose";
  noseGroup.position.set(0, 0.066, 0.115);
  noseGroup.rotation.x = 0.06;
  headBone.add(noseGroup);

  const noseBase = addMesh(
    noseGroup,
    "NoseBarrelCollar",
    new THREE.CylinderGeometry(0.0155, 0.0175, 0.014, 24),
    blackGlossAbsMat,
    0,
    0,
    0.002,
  );
  noseBase.rotation.x = Math.PI / 2;
  const noseTip = addMesh(
    noseGroup,
    "NoseBarrelSleeve",
    new THREE.CylinderGeometry(0.0118, 0.013, 0.016, 24),
    blackGlossAbsMat,
    0,
    0,
    0.013,
  );
  noseTip.rotation.x = Math.PI / 2;
  const noseBore = addMesh(
    noseGroup,
    "NoseBarrelBore",
    new THREE.CylinderGeometry(0.006, 0.006, 0.006, 16),
    slotDarkInteriorMat,
    0,
    0,
    0.0195,
  );
  noseBore.rotation.x = Math.PI / 2;
  const nosePin = addMesh(
    noseGroup,
    "NoseBarrelCenterPin",
    new THREE.CylinderGeometry(0.0022, 0.0022, 0.007, 10),
    agedBrassMat,
    0,
    0,
    0.02,
  );
  nosePin.rotation.x = Math.PI / 2;

  // Twin prominent flat ivory plastic plug-tab buck teeth SOLIDLY embedded into lower muzzle lip (`y=0.018`, ZERO air gap!)
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const tooth = addBox(
      headBone,
      `BuckToothPlugTab${sideName}`,
      ivoryTeethMat,
      side * 0.0135,
      0.018,
      0.088,
      0.021,
      0.036,
      0.012,
      0.0024,
    );
    tooth.rotation.x = -0.04;
  }

  // Twin glossy round black bead eyes in aged-brass beveled circular bezels seated DEEP & FLUSH on lateral cheeks
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const eyeSurf = evalBakeliteHeadPoint(side * 0.89, 0.16, 0.42, new THREE.Vector3());
    const eyeSocket = new THREE.Group();
    eyeSocket.name = `EyeSocket${sideName}`;
    // Recessed cleanly into cheek facet so brass bezel hugs tightly from every angle (0°, 32°, 90°)
    eyeSocket.position.set(eyeSurf.x - side * 0.01, eyeSurf.y, eyeSurf.z - 0.004);
    eyeSocket.rotation.set(-0.08, side * 1.14, 0);
    headBone.add(eyeSocket);

    const bezelCup = addMesh(
      eyeSocket,
      `EyeBrassCup${sideName}`,
      new THREE.CylinderGeometry(0.0205, 0.022, 0.015, 24),
      agedBrassMat,
      0,
      0,
      -0.005,
    );
    bezelCup.rotation.x = Math.PI / 2;

    const bezelRing = addMesh(
      eyeSocket,
      `EyeBrassBezel${sideName}`,
      new THREE.TorusGeometry(0.0195, 0.0036, 12, 26),
      agedBrassMat,
      0,
      0,
      0.002,
    );
    bezelRing.scale.set(1, 1.04, 1.1);

    const eyeBead = addMesh(
      eyeSocket,
      `EyeBead${sideName}`,
      new THREE.SphereGeometry(0.0176, 26, 20),
      blackEyeBeadMat,
      0,
      0,
      0.0048,
    );
    eyeBead.scale.set(1, 1.04, 0.78);
  }

  // Twin upturned rigid dark-brown Bakelite clip ears SOLIDLY ROOTED into top-rear skull, angled slightly outward!
  const earGeo = createBakeliteEarGeometry();
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const ear = addMesh(headBone, `BakeliteClipEar${sideName}`, earGeo, bakeliteEarMat, side * 0.056, 0.18, -0.024);
    ear.rotation.set(-0.12, side * 0.24, side * -0.22);
  }

  // ── 3. Separate Cropped Faded-Olive Canvas Chore Jacket + Corduroy Collar + Asymmetric Snaps + Lightning Pocket ──
  const jacketGroup = new THREE.Group();
  jacketGroup.name = "OliveCanvasChoreJacket";
  cabinetBone.add(jacketGroup);

  // Full jacket back panel + shoulder yoke caps wrapping cleanly over top of power strip (ZERO white shoulders exposed!)
  addBox(jacketGroup, "JacketBackPanel", oliveJacketMat, 0, -0.004, -0.062, 0.228, 0.266, 0.032, 0.014);
  addBox(jacketGroup, "JacketBackYoke", oliveJacketMat, 0, 0.076, -0.076, 0.214, 0.044, 0.008, 0.004);

  const lapelGeo = createCorduroyLapelGeometry();
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    // Top olive shoulder cap sloped gently into sleeve (`watt_01` natural drape)
    const shCap = addBox(jacketGroup, `JacketShoulderCap${sideName}`, oliveJacketMat, side * 0.077, 0.125, 0.004, 0.076, 0.02, 0.132, 0.01);
    shCap.rotation.z = side * -0.1;
    // Side wrap panel
    addBox(jacketGroup, `JacketSideWrap${sideName}`, oliveJacketMat, side * 0.102, -0.004, 0.0, 0.032, 0.264, 0.144, 0.013);

    // Open front placket panel leaving center power-strip outlets & red chin switch 100% open
    const frontPanel = addBox(
      jacketGroup,
      `JacketFrontPanel${sideName}`,
      olivePlacketMat,
      side * 0.079,
      -0.006,
      0.065,
      0.066,
      0.26,
      0.016,
      0.006,
    );
    frontPanel.rotation.y = side * 0.1;

    // 3 Asymmetric antique-brass snap fasteners (`watt_03` panel 2: female rings on `-X` right, male domes on `+X` left!)
    for (let b = 0; b < 3; b++) {
      const by = 0.078 - b * 0.074;
      const sx = side * 0.058;
      const sz = 0.074;
      if (side < 0) {
        const fOuter = addMesh(
          jacketGroup,
          `BrassSnapRing${sideName}${b + 1}`,
          new THREE.TorusGeometry(0.0068, 0.0022, 10, 18),
          agedBrassMat,
          sx,
          by,
          sz + 0.0012,
        );
        fOuter.scale.set(1, 1, 0.75);
        const fCore = addMesh(
          jacketGroup,
          `BrassSnapSocket${sideName}${b + 1}`,
          new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 14),
          bezelMatteBlackMat,
          sx,
          by,
          sz + 0.0005,
        );
        fCore.rotation.x = Math.PI / 2;
      } else {
        const mBase = addMesh(
          jacketGroup,
          `BrassSnapBase${sideName}${b + 1}`,
          new THREE.CylinderGeometry(0.0082, 0.0088, 0.005, 16),
          agedBrassMat,
          sx,
          by,
          sz,
        );
        mBase.rotation.x = Math.PI / 2;
        const mDome = addMesh(
          jacketGroup,
          `BrassSnapCap${sideName}${b + 1}`,
          new THREE.SphereGeometry(0.0076, 16, 12),
          agedBrassMat,
          sx,
          by,
          sz + 0.0018,
        );
        mDome.scale.set(1, 1, 0.44);
      }
    }

    // Sleek folded-down warm tan ribbed corduroy shirt-collar lapels sitting CLEANLY ON TOP of front olive jacket shoulders (`watt_01` & `watt_03`!)
    const lapel = addMesh(jacketGroup, `CorduroyCollarLapel${sideName}`, lapelGeo, corduroyMat, side * 0.078, 0.118, 0.075);
    lapel.rotation.set(0.14, side * 0.22, side * -0.42);
    // Upper shoulder bridge linking rear corduroy collar smoothly into front folded lapel
    const collarShoulder = addBox(
      jacketGroup,
      `CorduroyShoulderFold${sideName}`,
      corduroyMat,
      side * 0.076,
      0.138,
      0.032,
      0.056,
      0.024,
      0.074,
      0.01,
    );
    collarShoulder.rotation.set(0.16, side * 0.18, side * -0.22);

    // Rolled-up olive canvas short sleeves framing upper conduit arm exits
    const sleeveGroup = new THREE.Group();
    sleeveGroup.name = `JacketShortSleeve${sideName}`;
    sleeveGroup.position.set(side * 0.112, 0.072, 0.0);
    sleeveGroup.rotation.z = side * 0.56;
    jacketGroup.add(sleeveGroup);

    addMesh(
      sleeveGroup,
      `SleeveBody${sideName}`,
      new THREE.CylinderGeometry(0.036, 0.043, 0.08, 22),
      oliveJacketMat,
      0,
      -0.022,
      0,
    );
    const rolledCuff = addMesh(
      sleeveGroup,
      `SleeveRolledCuff${sideName}`,
      new THREE.TorusGeometry(0.041, 0.0115, 12, 24),
      oliveJacketMat,
      0,
      -0.058,
      0,
    );
    rolledCuff.rotation.x = Math.PI / 2;
  }

  // Rear curved corduroy neck collar wrapping snugly around back & sides of neck (`watt_02` 90° & 180°!)
  const rearCollar = addMesh(
    jacketGroup,
    "CorduroyRearCollar",
    new THREE.TorusGeometry(0.076, 0.019, 14, 28, Math.PI * 1.28),
    corduroyMat,
    0,
    0.138,
    -0.008,
  );
  rearCollar.rotation.set(Math.PI / 2 - 0.14, 0, Math.PI * 0.86);

  // Stitched left-chest (`+X`) pocket + raised 3D embroidered amber lightning bolt (`watt_03` panel 2)
  const pocketGroup = new THREE.Group();
  pocketGroup.name = "ChestPocketLightningPatch";
  pocketGroup.position.set(0.086, 0.036, 0.076);
  pocketGroup.rotation.y = 0.12;
  jacketGroup.add(pocketGroup);
  addBox(pocketGroup, "ChestPocketCanvas", pocketPatchMat, 0, 0, 0, 0.052, 0.056, 0.008, 0.0025);
  addMesh(pocketGroup, "EmbroideredLightningBolt3D", createLightningBoltGeometry(), lightningAmberMat, 0, -0.002, 0.0046);

  // ── 4. VISIBLE Centered Rear Aged-Brass Tail Grommet & Lush 26-Strand S-Curved Rainbow PVC-Wire Tail ──
  // Bold aged-brass grommet ring mounted cleanly ON the rear lower olive jacket hem (`watt_02` 180° view!)
  const grommetFlange = addMesh(
    cabinetBone,
    "RearBrassTailGrommet",
    new THREE.TorusGeometry(0.033, 0.0076, 14, 28),
    agedBrassMat,
    0,
    -0.098,
    -0.088,
  );
  grommetFlange.rotation.x = 0.06;
  const grommetWasher = addMesh(
    cabinetBone,
    "RearBrassGrommetCollar",
    new THREE.CylinderGeometry(0.038, 0.039, 0.007, 24),
    agedBrassMat,
    0,
    -0.098,
    -0.082,
  );
  grommetWasher.rotation.x = Math.PI / 2 + 0.06;
  const grommetSocket = addMesh(
    cabinetBone,
    "RearTailGrommetSocket",
    new THREE.CylinderGeometry(0.025, 0.025, 0.011, 20),
    bezelMatteBlackMat,
    0,
    -0.098,
    -0.083,
  );
  grommetSocket.rotation.x = Math.PI / 2 + 0.06;

  // 26 rainbow-interleaved PVC hookup wires emerging cleanly THROUGH & UPWARD out of the brass grommet
  // so the ENTIRE lower 220° gleaming golden brass U-arc of the grommet ring is 100% visible in 180° back view (`watt_02` panel 4!),
  // sweeping back into a smooth S-curve and coiling into a lush hollow circular loop peaking ~14% above ear crown!
  const rainbowPalette = [
    0xc8352b, // crimson red
    0xe06624, // burnt orange
    0xe4b32a, // warm yellow
    0x45a44d, // emerald green
    0x249678, // teal green
    0x279ec4, // cyan blue
    0x2e5ca8, // cobalt blue
    0x7c43a2, // plum violet
    0xc03b72, // magenta red
  ];

  const wireCount = 26;
  const wireRand = mulberry32(40499);

  for (let i = 0; i < wireCount; i++) {
    const u = i / (wireCount - 1);
    const sym = (u - 0.5) * 2; // -1 .. +1 strictly centered at X = 0!
    // Golden-ratio radial interleaving + cyclic rainbow hue guarantees rich full-spectrum colors from EVERY angle (0°, 32°, 90°, 180°)!
    const layerFrac = (i * 0.61803398875) % 1;
    const wireColor = rainbowPalette[i % rainbowPalette.length]!;
    const jitterA = (wireRand() - 0.5) * 0.014;
    const jitterB = (wireRand() - 0.5) * 0.014;

    // Tightly gathered INSIDE the brass grommet ring (`radius <= 0.016`), sweeping smoothly UPWARD out of the ring
    // so the bold lower brass grommet arc frames the bottom of the bundle cleanly in 180° back view!
    const ringAng = (i / wireCount) * Math.PI * 2;
    const gx = Math.cos(ringAng) * (0.004 + (i % 3) * 0.0044);
    const gy = Math.sin(ringAng) * (0.004 + (i % 3) * 0.0044) + 0.005;

    const coilX = sym * 0.068 + jitterA * 0.5;
    const spineX = sym * 0.036 + jitterB * 0.4;

    const coilCenterY = 0.352 + jitterA * 0.5;
    const coilCenterZ = -0.114 + jitterB * 0.4;
    const coilR = 0.044 + layerFrac * 0.068;
    const wireR = 0.007 + (i % 3) * 0.0006;

    const pts: THREE.Vector3[] = [
      // 0: Anchored cleanly inside brass grommet socket
      new THREE.Vector3(gx, gy, 0.012),
      // 1: Emerging backward through the brass grommet ring (bottom brass U-arc clear!)
      new THREE.Vector3(gx * 1.12, gy + 0.008, -0.036),
      // 2: Graceful broad lower S-belly sweeping behind waist/hip
      new THREE.Vector3(spineX * 0.48, -0.006 + (layerFrac - 0.5) * 0.018, -0.096 - layerFrac * 0.022),
      // 3: Turning smoothly upward behind mid-back
      new THREE.Vector3(spineX * 0.74, 0.095, -0.132 - layerFrac * 0.024),
      // 4: True S-curve inflection curving upward behind upper shoulders/neck
      new THREE.Vector3(spineX * 0.9, 0.215, -0.106 - layerFrac * 0.018),
      // 5: Sweeping cleanly into the front tangent of the dense upper oval coil
      new THREE.Vector3(coilX * 0.94, 0.305, -0.072 - layerFrac * 0.014),
    ];

    const coilSamples = 20;
    const startPhi = Math.PI * 0.06;
    const totalArc = Math.PI * 3.55;
    for (let s = 0; s <= coilSamples; s++) {
      const f = s / coilSamples;
      const phi = startPhi + f * totalArc;
      const rNow = coilR * (1 - f * 0.14);
      const xWave = coilX * (1 - f * 0.1) + Math.sin(phi * 1.6 + i * 0.9) * 0.008;
      const py = coilCenterY + Math.sin(phi) * rNow * 1.24;
      const pz = coilCenterZ + Math.cos(phi) * rNow * 0.86;
      pts.push(new THREE.Vector3(xWave, py, pz));
    }

    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
    addMesh(
      tailSwayBone,
      `RainbowTailWire${i + 1}`,
      new THREE.TubeGeometry(curve, 80, wireR, 8, false),
      makePvcWireMat(wireColor),
    );
  }

  // ── 5. Brown Leather Waist Belt & Continuous Sculpted Indigo Denim Work Jeans (`PelvisBone`) ──
  // Stitched chestnut leather waist belt right below jacket hem (`world Y = 0.296m`)
  addBox(pelvisBone, "LeatherWaistBelt", leatherBeltMat, 0, 0.068, -0.002, 0.222, 0.028, 0.146, 0.012);
  // Open rectangular aged-brass belt buckle frame + center leather strap + brass buckle pin bar
  addBox(pelvisBone, "BrassBeltBuckleTop", agedBrassMat, 0, 0.08, 0.074, 0.036, 0.0055, 0.007, 0.002);
  addBox(pelvisBone, "BrassBeltBuckleBot", agedBrassMat, 0, 0.056, 0.074, 0.036, 0.0055, 0.007, 0.002);
  addBox(pelvisBone, "BrassBeltBuckleLeft", agedBrassMat, 0.016, 0.068, 0.074, 0.0055, 0.028, 0.007, 0.002);
  addBox(pelvisBone, "BrassBeltBuckleRight", agedBrassMat, -0.016, 0.068, 0.074, 0.0055, 0.028, 0.007, 0.002);
  addBox(pelvisBone, "BrassBeltBuckleProng", agedBrassMat, -0.003, 0.068, 0.0755, 0.014, 0.0038, 0.004, 0.001);
  addBox(pelvisBone, "BeltKeeperLoop", leatherBeltMat, 0.027, 0.068, 0.073, 0.011, 0.031, 0.011, 0.002);

  // Continuous rounded indigo denim pelvis/hips (NO boxy step-off ledge!)
  addBox(pelvisBone, "DenimJeansPelvis", denimIndigoMat, 0, 0.018, -0.002, 0.214, 0.094, 0.142, 0.028);
  // Smooth central crotch gusset connecting hips into A-stance legs
  addMesh(pelvisBone, "DenimCrotchGusset", new THREE.SphereGeometry(0.062, 18, 14), denimIndigoMat, 0, -0.018, -0.002);
  addBox(pelvisBone, "DenimFrontFlyFlap", denimIndigoMat, 0.004, 0.02, 0.069, 0.024, 0.06, 0.008, 0.003);
  addBox(pelvisBone, "DenimFlyStitchLine", denimStitchGoldMat, 0.013, 0.02, 0.0736, 0.0026, 0.056, 0.002, 0.001);

  const rearPocketGeo = createPentagonalPocketGeometry();
  // 5 Indigo denim belt loops around waist (2 front, 2 side-back, 1 center-back)
  const beltLoops: [string, number, number, number][] = [
    ["FrontLeft", 0.058, 0.068, 0.072],
    ["FrontRight", -0.058, 0.068, 0.072],
    ["BackLeft", 0.064, 0.068, -0.073],
    ["BackRight", -0.064, 0.068, -0.073],
    ["BackCenter", 0, 0.068, -0.074],
  ];
  for (const [label, lx, ly, lz] of beltLoops) {
    addBox(pelvisBone, `DenimBeltLoop${label}`, denimIndigoMat, lx, ly, lz, 0.011, 0.033, 0.008, 0.002);
  }

  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    // Curved front pocket topstitch trim + tiny antique-brass pocket corner rivet
    const frontPocketArc = addMesh(
      pelvisBone,
      `DenimFrontPocketStitch${sideName}`,
      new THREE.TorusGeometry(0.028, 0.0022, 6, 14, Math.PI * 0.55),
      denimStitchGoldMat,
      side * 0.088,
      0.044,
      0.067,
    );
    frontPocketArc.rotation.z = side > 0 ? Math.PI * 0.92 : -Math.PI * 0.47;
    addMesh(
      pelvisBone,
      `DenimPocketRivet${sideName}`,
      new THREE.SphereGeometry(0.0036, 10, 8),
      agedBrassMat,
      side * 0.064,
      0.038,
      0.071,
    );

    // Pentagonal rear denim back pockets (`watt_02` 180° back view!)
    const backPocket = addMesh(
      pelvisBone,
      `DenimBackPocket${sideName}`,
      rearPocketGeo,
      denimIndigoMat,
      side * 0.054,
      0.012,
      -0.073,
    );
    backPocket.rotation.z = side * -0.05;
  }

  // ── 6. Corrugated Black Conduit Arms, OPEN Brass C-Clamp Hands, Seamless Denim Legs & Mismatched Sneakers ──
  const openClampJawGeo = createOpenBrassClampJawGeometry();
  const midsoleGeo = createRoundedSoleGeometry(0.098, 0.168, 0.016, 0.003);
  const pinstripeGeo = createRoundedSoleGeometry(0.100, 0.170, 0.0032, 0.001);
  const outsoleGeo = createRoundedSoleGeometry(0.096, 0.166, 0.005, 0.0015);

  for (const side of [1, -1] as const) {
    const sideName = side > 0 ? "Left" : "Right";

    // Outward-splayed corrugated black flexible conduit arms (`+side * 0.52` opens cleanly outward)
    const shoulder = makeBone(cabinetBone, `Shoulder${sideName}`, side * 0.118, 0.062, 0.002);
    shoulder.rotation.z = side * 0.52;

    addMesh(shoulder, `ConduitUpperCore${sideName}`, new THREE.CylinderGeometry(0.0155, 0.0155, 0.096, 16), conduitBlackMat, 0, -0.048, 0);
    for (let r = 0; r < 6; r++) {
      const ring = addMesh(
        shoulder,
        `ConduitUpperRing${sideName}${r + 1}`,
        new THREE.TorusGeometry(0.0195, 0.0066, 10, 20),
        conduitBlackMat,
        0,
        -0.012 - r * 0.0152,
        0,
      );
      ring.rotation.x = Math.PI / 2;
    }

    const elbow = makeBone(shoulder, `Elbow${sideName}`, 0, -0.094, 0.002);
    elbow.rotation.z = side * -0.14;
    elbow.rotation.x = -0.16;

    addMesh(elbow, `ConduitLowerCore${sideName}`, new THREE.CylinderGeometry(0.0155, 0.0145, 0.072, 16), conduitBlackMat, 0, -0.036, 0);
    for (let r = 0; r < 5; r++) {
      const ring = addMesh(
        elbow,
        `ConduitLowerRing${sideName}${r + 1}`,
        new THREE.TorusGeometry(0.0192, 0.0064, 10, 20),
        conduitBlackMat,
        0,
        -0.010 - r * 0.0145,
        0,
      );
      ring.rotation.x = Math.PI / 2;
    }

    // Heavy Machined Aged-Brass OPEN C-Clamp Hand (`Wrist`)
    const wrist = makeBone(elbow, `Wrist${sideName}`, 0, -0.072, 0.002);
    addMesh(wrist, `BrassWristFerrule${sideName}`, new THREE.CylinderGeometry(0.0225, 0.024, 0.03, 22), agedBrassMat, 0, -0.014, 0);
    const ferruleCollar = addMesh(
      wrist,
      `BrassWristCollar${sideName}`,
      new THREE.TorusGeometry(0.023, 0.0046, 10, 22),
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
      new THREE.CylinderGeometry(0.0056, 0.0056, 0.026, 14),
      agedBrassMat,
      0,
      -0.036,
      0,
    );
    rivet.rotation.x = Math.PI / 2;

    // Opposing curved OPEN C-clamp jaws (pure rigid rotation, zero negative scale, wide open bottom gap!)
    const jawOuter = makeBone(wrist, `ClampJawOuter${sideName}`, side * 0.004, -0.036, 0);
    const outerMesh = addMesh(jawOuter, `BrassClampJawOuter${sideName}`, openClampJawGeo, agedBrassMat, 0, 0, 0);
    if (side < 0) outerMesh.rotation.y = Math.PI;

    const jawInner = makeBone(wrist, `ClampJawInner${sideName}`, side * -0.004, -0.036, 0);
    const innerMesh = addMesh(jawInner, `BrassClampJawInner${sideName}`, openClampJawGeo, agedBrassMat, 0, 0, 0);
    if (side > 0) innerMesh.rotation.y = Math.PI;

    // ── Seamless A-Stance Denim Trouser Legs, Wide Rolled Inside-Out Cuffs & Vintage Canvas Sneakers ──
    const thighAngle = 0.23;
    const thigh = makeBone(pelvisBone, `Thigh${sideName}`, side * 0.066, -0.016, 0.002);
    thigh.rotation.z = side * thighAngle;

    // Smooth hip dome bridging pelvis into angled denim thigh (ZERO flat cylinder ledge!)
    const hipDome = addMesh(thigh, `DenimHipBridge${sideName}`, new THREE.SphereGeometry(0.056, 20, 16), denimIndigoMat, 0, 0.004, 0);
    hipDome.scale.set(1.02, 0.92, 1.05);
    addMesh(thigh, `DenimThighLeg${sideName}`, new THREE.CylinderGeometry(0.056, 0.054, 0.088, 22), denimIndigoMat, 0, -0.04, 0);

    // Shin cancels thighAngle so cuffs and sneaker soles sit DEAD-LEVEL horizontally on Y=0.000m!
    const shin = makeBone(thigh, `Shin${sideName}`, 0, -0.078, 0);
    shin.rotation.z = -side * thighAngle;
    addMesh(shin, `DenimLowerLeg${sideName}`, new THREE.CylinderGeometry(0.054, 0.056, 0.046, 22), denimIndigoMat, 0, -0.018, 0);

    // Wide rolled lighter-blue inside-out denim cuff resting right over sneaker collar (`watt_03` panel 4!)
    addMesh(shin, `DenimRolledCuff${sideName}`, new THREE.CylinderGeometry(0.063, 0.06, 0.044, 24), denimCuffMat, 0, -0.046, 0.002);
    const cuffRim = addMesh(
      shin,
      `DenimCuffRollLip${sideName}`,
      new THREE.TorusGeometry(0.06, 0.0062, 10, 24),
      denimCuffMat,
      0,
      -0.026,
      0.002,
    );
    cuffRim.rotation.x = Math.PI / 2;

    // Boot bone: world Y = 0.228 - 0.016 - 0.078*cos(0.23) - 0.068 = 0.06805m -> outsole at -0.068m keeps world Y=0.000m!
    const boot = makeBone(shin, `Boot${sideName}`, 0, -0.068, 0);
    boot.rotation.y = side * 0.26;
    // EXACT CHIRALITY: Character Right (-X, viewer left) = Burnt-Orange; Character Left (+X, viewer right) = Vintage Navy!
    const upperMat = side < 0 ? sneakerOrangeMat : sneakerNavyMat;

    // Low-cut vintage canvas sneaker collar, heel counter, vamp & tongue
    addMesh(boot, `SneakerCanvasCollar${sideName}`, new THREE.CylinderGeometry(0.042, 0.047, 0.046, 22), upperMat, 0, -0.018, -0.01);
    const vamp = addMesh(
      boot,
      `SneakerCanvasVamp${sideName}`,
      new THREE.SphereGeometry(0.045, 24, 18),
      upperMat,
      0,
      -0.037,
      0.016,
    );
    vamp.scale.set(1.04, 0.68, 1.48);

    // Canvas tongue peeking smoothly under the crisscrossed laces
    const tongue = addBox(boot, `SneakerTongue${sideName}`, upperMat, 0, -0.012, 0.022, 0.036, 0.032, 0.012, 0.004);
    tongue.rotation.x = 0.55;

    // Proportional scuffed cream vulcanized rubber toe-cap (front ~30% of sneaker, NOT marshmallow half!)
    const toeCap = addMesh(
      boot,
      `SneakerCreamToeCap${sideName}`,
      new THREE.SphereGeometry(0.041, 22, 16),
      rubberCreamMat,
      0,
      -0.044,
      0.068,
    );
    toeCap.scale.set(1.12, 0.54, 0.88);

    // Vulcanized cream midsole + crisp dark foxing pinstripe + tread outsole (bottom = -0.0675m -> world Y = 0.000m!)
    addMesh(boot, `SneakerRubberMidsole${sideName}`, midsoleGeo, rubberCreamMat, 0, -0.0535, 0.022);
    addMesh(boot, `SneakerFoxingPinstripe${sideName}`, pinstripeGeo, rubberStripeMat, 0, -0.0505, 0.022);
    addMesh(boot, `SneakerTreadOutsole${sideName}`, outsoleGeo, rubberStripeMat, 0, -0.0635, 0.022);

    // Clearly visible antique-brass eyelets, crisscrossed cream shoelaces & tied bow sitting cleanly on EXPOSED front instep!
    for (let e = 0; e < 3; e++) {
      const ey = -0.014 - e * 0.0062;
      const ez = 0.034 + e * 0.0125;
      for (const ex of [-0.021, 0.021]) {
        const eyelet = addMesh(
          boot,
          `SneakerEyelet${sideName}${e + 1}`,
          new THREE.TorusGeometry(0.0038, 0.0013, 6, 12),
          agedBrassMat,
          ex,
          ey + 0.002,
          ez + 0.008,
        );
        eyelet.rotation.x = -0.82;
      }
      for (const cross of [-1, 1]) {
        const lace = addMesh(
          boot,
          `SneakerShoelace${sideName}${e + 1}`,
          new THREE.CylinderGeometry(0.003, 0.003, 0.048, 8),
          shoelaceCreamMat,
          0,
          ey + 0.004,
          ez + 0.011,
        );
        lace.rotation.z = Math.PI / 2 + cross * 0.24;
        lace.rotation.y = cross * 0.18;
      }
    }
    // Tied cream shoelace bow sitting prominently at the top of the exposed instep (`watt_03` panel 4!)
    addMesh(boot, `SneakerBowKnot${sideName}`, new THREE.SphereGeometry(0.0068, 10, 8), shoelaceCreamMat, 0, -0.008, 0.042);
    for (const bSide of [-1, 1]) {
      const bowLoop = addMesh(
        boot,
        `SneakerBowLoop${sideName}${bSide > 0 ? "L" : "R"}`,
        new THREE.TorusGeometry(0.0115, 0.003, 8, 16),
        shoelaceCreamMat,
        bSide * 0.0135,
        -0.008,
        0.043,
      );
      bowLoop.rotation.set(0.45, bSide * 0.32, bSide * -0.18);
      bowLoop.scale.set(1.25, 0.72, 0.9);
    }
  }

  // ── 7. Authored 4-Clip Animation Suite (3 Primary Focal Points: HeadBone, RockerSwitchBone 0°↔18°, TailSwayBone) ──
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

  // Clip 1: `idle` — curious squirrel head perk on neck post, warm standby rocker pulse, springy S-coil tail lag
  const idleClip = new THREE.AnimationClip("idle", 3.2, [
    vTrack("PelvisBone", [0, 0.8, 1.6, 2.4, 3.2], [
      [0, 0.228, 0],
      [0, 0.224, 0],
      [0, 0.228, 0],
      [0, 0.224, 0],
      [0, 0.228, 0],
    ]),
    qTrack("HeadBone", [0, 0.7, 1.4, 1.85, 2.5, 3.2], [
      [0, 0, 0],
      [-0.05, 0.08, 0.04],
      [0.03, 0.05, -0.02],
      [-0.06, -0.09, -0.045],
      [0.02, -0.04, 0.02],
      [0, 0, 0],
    ]),
    qTrack("RockerSwitchBone", [0, 1.6, 3.2], [
      [0, 0, 0],
      [0.08, 0, 0],
      [0, 0, 0],
    ]),
    nTrack("RedChinRockerSwitch.material.emissiveIntensity", [0, 0.8, 1.6, 2.4, 3.2], [0.85, 1.55, 0.85, 1.55, 0.85]),
    qTrack("TailSwayBone", [0, 0.9, 1.75, 2.55, 3.2], [
      [0, 0, 0],
      [0.045, 0.04, -0.05],
      [-0.03, 0, 0.02],
      [0.045, -0.04, 0.05],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 1.6, 3.2], [
      [0, 0, 0.52],
      [-0.04, 0, 0.56],
      [0, 0, 0.52],
    ]),
    qTrack("ShoulderRight", [0, 1.6, 3.2], [
      [0, 0, -0.52],
      [-0.04, 0, -0.56],
      [0, 0, -0.52],
    ]),
  ]);

  // Clip 2: `sing` — expressive squirrel head phrasing (revealing neck post on belt), crisp 0°↔18° rocker snap, bouncy tail spring
  const singClip = new THREE.AnimationClip("sing", 3.2, [
    vTrack("PelvisBone", [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2], [
      [0, 0.228, 0],
      [0, 0.22, 0],
      [0, 0.231, 0],
      [0, 0.22, 0],
      [0, 0.231, 0],
      [0, 0.22, 0],
      [0, 0.231, 0],
      [0, 0.22, 0],
      [0, 0.228, 0],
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
      [-0.14, 0.09, 0.05],
      [0.05, 0.04, -0.02],
      [-0.12, -0.1, -0.05],
      [0.06, -0.05, 0.02],
      [-0.09, 0.06, 0.03],
      [0, 0, 0],
    ]),
    // Exact 0° (0 rad) OFF <-> 18° (0.314 rad) ON chin rocker snap!
    qTrack("RockerSwitchBone", [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2], [
      [0, 0, 0],
      [0.314, 0, 0],
      [0.04, 0, 0],
      [0.314, 0, 0],
      [0.04, 0, 0],
      [0.314, 0, 0],
      [0.04, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2],
      [0.65, 2.75, 1.0, 2.75, 1.0, 2.75, 1.0, 2.75, 0.65],
    ),
    qTrack("TailSwayBone", [0, 0.5, 1.0, 1.6, 2.2, 2.7, 3.2], [
      [0, 0, 0],
      [0.08, 0.07, -0.08],
      [-0.04, 0.02, 0.03],
      [0.08, -0.07, 0.08],
      [-0.04, -0.02, -0.03],
      [0.06, 0.04, -0.05],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.06, 0, 0.52],
      [-0.18, 0.06, 0.62],
      [-0.08, 0, 0.52],
      [-0.2, 0.06, 0.64],
      [-0.06, 0, 0.52],
    ]),
    qTrack("ShoulderRight", [0, 0.8, 1.6, 2.4, 3.2], [
      [-0.06, 0, -0.52],
      [-0.16, -0.06, -0.61],
      [-0.08, 0, -0.52],
      [-0.18, -0.06, -0.63],
      [-0.06, 0, -0.52],
    ]),
  ]);

  // Clip 3: `count-in` — 4-beat conductor head cues, 18° rocker flashes, tail spring flicks
  const countInClip = new THREE.AnimationClip("count-in", 2.4, [
    vTrack("PelvisBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0.228, 0],
      [0, 0.22, 0],
      [0, 0.23, 0],
      [0, 0.22, 0],
      [0, 0.23, 0],
      [0, 0.22, 0],
      [0, 0.23, 0],
      [0, 0.22, 0],
      [0, 0.228, 0],
    ]),
    qTrack("HeadBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [0.1, 0.04, 0],
      [-0.07, 0.02, 0],
      [0.1, -0.04, 0],
      [-0.07, -0.02, 0],
      [0.1, 0.04, 0],
      [-0.07, 0.02, 0],
      [0.12, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("RockerSwitchBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4],
      [0.65, 2.8, 0.65, 2.8, 0.65, 2.8, 0.65, 3.0, 0.65],
    ),
    qTrack("TailSwayBone", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [0, 0, 0],
      [-0.07, 0, 0.04],
      [0.05, 0, -0.02],
      [-0.07, 0, -0.04],
      [0.05, 0, 0.02],
      [-0.07, 0, 0.04],
      [0.05, 0, -0.02],
      [-0.08, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("ShoulderLeft", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-0.14, 0, 0.52],
      [-0.36, 0.06, 0.62],
      [-0.14, 0, 0.52],
      [-0.36, 0.06, 0.62],
      [-0.14, 0, 0.52],
      [-0.36, 0.06, 0.62],
      [-0.14, 0, 0.52],
      [-0.38, 0.06, 0.64],
      [-0.14, 0, 0.52],
    ]),
    qTrack("ShoulderRight", [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4], [
      [-0.14, 0, -0.52],
      [-0.36, -0.06, -0.62],
      [-0.14, 0, -0.52],
      [-0.36, -0.06, -0.62],
      [-0.14, 0, -0.52],
      [-0.36, -0.06, -0.62],
      [-0.14, 0, -0.52],
      [-0.38, -0.06, -0.64],
      [-0.14, 0, -0.52],
    ]),
  ]);

  // Clip 4: `spark-surge` — crisp 0° -> 18° chin rocker switch-ON click, ruby neon surge, Chorus-Belt head tilt & spring tail pop
  const sparkSurgeClip = new THREE.AnimationClip("spark-surge", 3.2, [
    qTrack("RockerSwitchBone", [0, 0.42, 0.54, 1.95, 2.15, 3.2], [
      [0, 0, 0],
      [0, 0, 0],
      [0.314, 0, 0],
      [0.314, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]),
    nTrack(
      "RedChinRockerSwitch.material.emissiveIntensity",
      [0, 0.45, 0.55, 0.7, 0.85, 1.05, 1.9, 2.2, 3.2],
      [0.5, 0.25, 3.6, 2.2, 3.5, 2.6, 2.4, 0.8, 0.5],
    ),
    qTrack("HeadBone", [0, 0.45, 0.65, 0.95, 1.35, 1.9, 2.4, 3.2], [
      [0, 0, 0],
      [0.02, 0, 0],
      [-0.2, 0.1, -0.08],
      [-0.1, -0.14, 0.08],
      [-0.14, 0.1, -0.06],
      [-0.05, 0.02, 0],
      [0.03, 0, 0],
      [0, 0, 0],
    ]),
    qTrack("TailSwayBone", [0, 0.48, 0.68, 0.95, 1.35, 1.85, 3.2], [
      [0, 0, 0],
      [0, 0, 0],
      [-0.16, 0, 0.1],
      [0.12, 0, -0.08],
      [-0.07, 0, 0.05],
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
      [0, 0, 0.52],
      [0, 0, 0.52],
      [-0.16, 0, 0.72],
      [-0.08, 0, 0.62],
      [0, 0, 0.52],
    ]),
    qTrack("ShoulderRight", [0, 0.48, 0.72, 1.9, 3.2], [
      [0, 0, -0.52],
      [0, 0, -0.52],
      [-0.16, 0, -0.72],
      [-0.08, 0, -0.62],
      [0, 0, -0.52],
    ]),
  ]);

  root.animations = [idleClip, singClip, countInClip, sparkSurgeClip];
  root.userData.animations = root.animations;
  root.userData.sculptRuntime = {
    castId: "watt",
    heightDu: 92,
    focalPoints: ["HeadBone", "RockerSwitchBone", "TailSwayBone"],
    pivots: {
      root: rootBone,
      pelvis: pelvisBone,
      torso: cabinetBone,
      head: headBone,
      rockerSwitch: rockerBone,
      tail: tailSwayBone,
    },
  };
  root.userData.proceduralSummary = {
    castId: "watt",
    heightDu: 92,
    crownHeightM: headTopBone.getWorldPosition(new THREE.Vector3()).y,
    clipNames: root.animations.map((c) => c.name),
  };

  root.updateMatrixWorld(true);
  return root;
}
