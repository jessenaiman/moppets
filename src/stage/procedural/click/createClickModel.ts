import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createClickAnimationSuite } from "./clickAnimations.ts";

export type ProceduralModelOptions = {
  wireframe?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  textureSize?: number;
  textureAnisotropy?: number;
  qualityPriority?: "reference-fidelity" | "balanced";
};

export type ProceduralModelRuntime = {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, unknown>;
  destructionGroups: Record<string, THREE.Object3D[]>;
  bones?: Record<string, THREE.Bone>;
};

type SurfaceName =
  | "mahogany"
  | "apron"
  | "burlap"
  | "leather"
  | "brass"
  | "foam"
  | "pewter"
  | "headband"
  | "wood"
  | "knurl";

const SURFACE_CACHE = new Map<string, THREE.Texture>();

function loadSurfaceMap(
  name: SurfaceName,
  normal = false,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8,
): THREE.Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const key = `${name}:${normal ? "n" : "c"}:${repeatX}:${repeatY}`;
  const hit = SURFACE_CACHE.get(key);
  if (hit) return hit;

  const path =
    name === "knurl"
      ? "/cast/click/surfaces/knurl-normal.jpg"
      : `/cast/click/surfaces/${name}${normal ? "-normal" : ""}.jpg`;
  const tex = new THREE.TextureLoader().load(path);
  tex.colorSpace = normal || name === "knurl" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  SURFACE_CACHE.set(key, tex);
  return tex;
}

function paintSevenSegmentTexture(digits: "120" | "999"): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 224;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  const bg = ctx.createLinearGradient(0, 0, 0, 224);
  bg.addColorStop(0, "#120404");
  bg.addColorStop(0.5, "#1d0605");
  bg.addColorStop(1, "#0d0202");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 224);

  ctx.strokeStyle = "#3a1610";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 208);

  const segMap: Record<string, readonly [number, number, number, number, number, number, number]> = {
    "1": [0, 1, 1, 0, 0, 0, 0],
    "2": [1, 1, 0, 1, 1, 0, 1],
    "0": [1, 1, 1, 1, 1, 1, 0],
    "9": [1, 1, 1, 1, 0, 1, 1],
  };

  const drawDigit = (ch: string, ox: number, oy: number, w: number, h: number) => {
    const mask = segMap[ch] ?? [0, 0, 0, 0, 0, 0, 0];
    const t = 15;
    const slant = 9;
    const segs: [number, number][][] = [
      [[ox + slant + 8, oy], [ox + w + slant - 8, oy], [ox + w + slant - 18, oy + t], [ox + slant + 18, oy + t]],
      [[ox + w + slant, oy + 6], [ox + w + slant / 2, oy + h / 2 - 4], [ox + w + slant / 2 - t, oy + h / 2 - 10], [ox + w + slant - t, oy + 14]],
      [[ox + w + slant / 2, oy + h / 2 + 4], [ox + w, oy + h - 6], [ox + w - t, oy + h - 14], [ox + w + slant / 2 - t, oy + h / 2 + 10]],
      [[ox + 16, oy + h - t], [ox + w - 16, oy + h - t], [ox + w - 6, oy + h], [ox + 6, oy + h]],
      [[ox + slant / 2, oy + h / 2 + 4], [ox + slant / 2 + t, oy + h / 2 + 10], [ox + t, oy + h - 14], [ox, oy + h - 6]],
      [[ox + slant, oy + 6], [ox + slant + t, oy + 14], [ox + slant / 2 + t, oy + h / 2 - 10], [ox + slant / 2, oy + h / 2 - 4]],
      [[ox + slant / 2 + 10, oy + h / 2 - t / 2], [ox + w + slant / 2 - 10, oy + h / 2 - t / 2], [ox + w + slant / 2 - 18, oy + h / 2 + t / 2], [ox + slant / 2 + 4, oy + h / 2 + t / 2]],
    ];

    for (let i = 0; i < 7; i += 1) {
      const lit = mask[i] === 1;
      ctx.save();
      ctx.beginPath();
      const pts = segs[i]!;
      ctx.moveTo(pts[0]![0], pts[0]![1]);
      for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k]![0], pts[k]![1]);
      ctx.closePath();
      if (lit) {
        ctx.shadowColor = "#ff3b14";
        ctx.shadowBlur = 22;
        ctx.fillStyle = "#ff7832";
        ctx.fill();
        ctx.shadowBlur = 6;
        ctx.fillStyle = "#ffd29e";
        ctx.fill();
      } else {
        ctx.fillStyle = "#2b0d0b";
        ctx.fill();
      }
      ctx.restore();
    }
  };

  const xs = [96, 212, 332];
  for (let i = 0; i < 3; i += 1) {
    drawDigit(digits[i]!, xs[i]!, 40, 82, 144);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function paintGaffTapeTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#9ea3a8";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(48,52,56,0.32)";
  ctx.lineWidth = 3;
  for (let k = 0; k < 7; k += 1) {
    const y = 24 + k * 34;
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.quadraticCurveTo(128, y + (k % 2 === 0 ? 8 : -6), 250, y + 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Draped burgundy work apron with snug top waistband (embedding cleanly into cabinet waist
 * with zero air gap) and organic woven pleats + bottom cap so underside never looks hollow.
 */
function buildDrapedApronGeometry(): THREE.BufferGeometry {
  const rings: readonly [number, number, number, number][] = [
    // Snug top lip seals directly onto cabinet lower bevel (`0.136 x 0.089`)
    [0.456, 0.141, 0.093, 0.46],
    [0.442, 0.150, 0.099, 0.52],
    [0.412, 0.163, 0.107, 0.62],
    [0.365, 0.176, 0.115, 0.72],
    [0.316, 0.186, 0.121, 0.78],
    [0.278, 0.193, 0.125, 0.82],
  ];
  const seg = 80;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rings.length; r += 1) {
    const [y, rx, rz, p] = rings[r]!;
    const v = r / (rings.length - 1);
    for (let s = 0; s <= seg; s += 1) {
      const u = s / seg;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sx = Math.sign(sa) * Math.pow(Math.abs(sa), p);
      const sz = Math.sign(ca) * Math.pow(Math.abs(ca), p);
      const pleat =
        r <= 1
          ? 1.0
          : 1 + 0.026 * v * Math.sin(a * 8 + 0.5) + 0.014 * v * Math.cos(a * 13 - 0.8);
      const hemWave = r === rings.length - 1 ? 0.0038 * Math.sin(a * 11) - 0.0028 * Math.cos(a * 5) : 0;
      positions.push(sx * rx * pleat, y + hemWave, sz * rz * pleat);
      uvs.push(u * 2.2, v * 1.1);
      if (r > 0 && s > 0) {
        const cur = r * (seg + 1) + s;
        const prev = (r - 1) * (seg + 1) + s;
        indices.push(cur - 1, prev - 1, cur, cur, prev - 1, prev);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured work-boot sole/welt footprint (narrower rounded heel, sculpted instep waist,
 * broad bulbous rounded toe).
 */
function buildBootFootprintShape(halfW: number, lenBack: number, lenFront: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-halfW * 0.80, -lenBack + halfW * 0.62);
  s.quadraticCurveTo(-halfW * 0.84, -lenBack, 0, -lenBack);
  s.quadraticCurveTo(halfW * 0.84, -lenBack, halfW * 0.80, -lenBack + halfW * 0.62);
  // Sculpted medial/lateral waist pinch before broad forefoot
  s.bezierCurveTo(halfW * 0.68, -0.008, halfW * 1.04, lenFront * 0.34, halfW * 0.98, lenFront * 0.68);
  s.quadraticCurveTo(halfW * 0.92, lenFront, 0, lenFront);
  s.quadraticCurveTo(-halfW * 0.92, lenFront, -halfW * 0.98, lenFront * 0.68);
  s.bezierCurveTo(-halfW * 1.04, lenFront * 0.34, -halfW * 0.68, -0.008, -halfW * 0.80, -lenBack + halfW * 0.62);
  return s;
}

function buildContouredBootSlabGeometry(
  halfW: number,
  lenBack: number,
  lenFront: number,
  thickness: number,
  bevel = 0.0022,
): THREE.BufferGeometry {
  const s = buildBootFootprintShape(halfW, lenBack, lenFront);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: Math.min(bevel, thickness * 0.25),
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 28,
  });
  // Rotate +PI/2 around X so Shape +Y maps to +Z (forward toe!) and -Y maps to -Z (heel!)
  g.rotateX(Math.PI / 2);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  g.translate(0, -0.5 * (bb.min.y + bb.max.y), 0);
  return g;
}

/**
 * Continuous watertight lofted leather work-boot upper (`y = +0.068` ankle top down to
 * `y = -0.056` embedded inside the storm welt — zero heel or side slit from any angle!).
 */
function buildSculptedBootUpperGeometry(): THREE.BufferGeometry {
  // Each slice: [y, halfWidthX, backExtentZ (negative), frontExtentZ (positive)]
  // Centered around shin (z = 0) at collar and filling the full contoured storm-welt footprint below!
  const slices: readonly [number, number, number, number][] = [
    [0.064, 0.035, -0.036, 0.036], // Snug collar rim centered around steel shin (z = 0)
    [0.044, 0.039, -0.047, 0.044], // Upper ankle shaft
    [0.020, 0.044, -0.055, 0.064], // Ankle throat
    [0.000, 0.048, -0.059, 0.084], // Full instep slope
    [-0.018, 0.050, -0.061, 0.108], // Broad forefoot vamp
    [-0.036, 0.051, -0.061, 0.119], // Full bulbous cap-toe & heel wall matching welt
    [-0.056, 0.050, -0.060, 0.118], // Embedded deep inside stitched storm welt (watertight!)
  ];

  const seg = 56;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < slices.length; r += 1) {
    const [y, hw, zBack, zFront] = slices[r]!;
    const v = r / (slices.length - 1);
    const zCenter = 0.5 * (zFront + zBack);
    const zHalf = 0.5 * (zFront - zBack);

    for (let s = 0; s <= seg; s += 1) {
      const u = s / seg;
      const a = u * Math.PI * 2;
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      // Balanced forefoot fullness (`ca > 0`) and full heel counter (`ca < 0`) flush with storm welt
      const widthMod = ca > 0 ? 1.0 + 0.04 * ca : 1.0 - 0.02 * Math.abs(ca);
      const x = sa * hw * widthMod;
      // Subtle recessed lacing throat channel on slices 1..3 so tongue & laces nestle cleanly on top
      const throatChannel = r >= 1 && r <= 3 && ca > 0.82 ? -0.007 * ((ca - 0.82) / 0.18) : 0;
      const z = zCenter + ca * zHalf + throatChannel;
      // Subtle ankle/vamp leather crease relief
      const crease = r === 2 || r === 3 ? 0.0016 * Math.cos(ca * 6) : 0;
      positions.push(x, y + crease, z);
      uvs.push(u * 2.0, v * 1.4);

      if (r > 0 && s > 0) {
        const cur = r * (seg + 1) + s;
        const prev = (r - 1) * (seg + 1) + s;
        // Outward-facing CCW winding!
        indices.push(cur - 1, cur, prev - 1, cur, prev, prev - 1);
      }
    }
  }

  // Cap top opening inside collar (+Y outward normal) so looking straight down into boot is 100% sealed
  const topCenterIdx = positions.length / 3;
  positions.push(0, 0.064, 0.0);
  uvs.push(0.5, 0.5);
  for (let s = 1; s <= seg; s += 1) {
    indices.push(topCenterIdx, s - 1, s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stamped sheet-brass scissor alligator clamp jaw profile matching 4K Macro Study 2:
 * flared top pinch lever, central pivot boss, curved C-hook jaw with serrated inner teeth!
 */
function buildAlligatorJawGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Drawn in sideSign === +1 orientation, mirrored cleanly for opposite jaw
  const m = (x: number, y: number): [number, number] => [sideSign * x, y];
  const pts: [number, number][] = [
    m(0.004, 0.032),  // Upper flared thumb-pinch tab tip
    m(0.020, 0.026),  // Outer thumb tab flare
    m(0.015, 0.012),  // Upper neck into pivot boss
    m(0.016, 0.000),  // Outer pivot boss cheek
    m(0.022, -0.018), // Curved outer C-arm shoulder
    m(0.024, -0.038), // Outer jaw belly
    m(0.014, -0.056), // Lower jaw tip outer corner
    m(0.003, -0.058), // Jaw tip gripping mallet
    // Inner serrated alligator teeth gripping the wooden mallet shaft (`r ≈ 0.009`)
    m(0.004, -0.050),
    m(0.009, -0.046),
    m(0.005, -0.041),
    m(0.010, -0.036),
    m(0.006, -0.031),
    m(0.011, -0.026),
    m(0.005, -0.018), // Inner throat arch clearing the shaft
    m(-0.005, -0.004), // Inner pivot boss overlap
    m(-0.004, 0.008),
    m(0.005, 0.020),
  ];
  s.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) s.lineTo(pts[i]![0], pts[i]![1]);
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.008);
  return g;
}

/**
 * Multi-turn 3D helical steel torsion spring coil seated inside the brass alligator clamp.
 */
function buildHelicalSpringGeometry(turns = 5, radius = 0.0085, length = 0.018, wireR = 0.0016): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = turns * 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3((t - 0.5) * length, Math.cos(a) * radius, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, wireR, 8, false);
}

/**
 * Builds Click — Studio 404 Spare Parts Percussionist (`found-earmuffs` v3 macro-polished edition).
 */
export function createClickModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Click";

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  const wire = Boolean(options.wireframe);
  const aniso = options.textureAnisotropy ?? 8;

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const bones: Record<string, THREE.Bone> = {};

  const makeMat = (
    name: string,
    baseHex: string,
    opts: {
      metalness?: number;
      roughness?: number;
      map?: THREE.Texture;
      normalMap?: THREE.Texture;
      normalScale?: number;
      clearcoat?: number;
      clearcoatRoughness?: number;
      side?: THREE.Side;
      emissive?: number;
      emissiveIntensity?: number;
      tintStrength?: number;
    } = {},
  ): THREE.MeshPhysicalMaterial => {
    const hasMap = Boolean(opts.map);
    const m = new THREE.MeshPhysicalMaterial({
      name,
      color: new THREE.Color().setStyle(hasMap ? "#ffffff" : baseHex, THREE.SRGBColorSpace),
      metalness: opts.metalness ?? 0,
      roughness: opts.roughness ?? 0.65,
      map: opts.map ?? null,
      normalMap: opts.normalMap ?? null,
      clearcoat: opts.clearcoat ?? 0,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.35,
      side: opts.side ?? THREE.FrontSide,
      wireframe: wire,
    });
    if (opts.map) {
      m.color.setStyle(baseHex, THREE.SRGBColorSpace).lerp(new THREE.Color(1, 1, 1), opts.tintStrength ?? 0.80);
    }
    if (opts.normalMap && opts.normalScale !== undefined) {
      m.normalScale.setScalar(opts.normalScale);
    }
    if (opts.emissive !== undefined) {
      m.emissive.setHex(opts.emissive);
      m.emissiveIntensity = opts.emissiveIntensity ?? 1.0;
    }
    m.userData.sculptMaterial = { id: name, baseColor: baseHex };
    return m;
  };

  // High-resolution non-kaleidoscopic 4K macro PBR materials
  const mahoganyMat = makeMat("mahogany_bakelite", "#8d4925", {
    roughness: 0.44,
    clearcoat: 0.20,
    clearcoatRoughness: 0.38,
    map: loadSurfaceMap("mahogany", false, 1.15, 1.15, aniso),
    normalMap: loadSurfaceMap("mahogany", true, 1.15, 1.15, aniso),
    normalScale: 0.34,
  });
  const mahoganyTrimMat = makeMat("mahogany_recess", "#5e2e16", {
    roughness: 0.52,
    clearcoat: 0.14,
    map: loadSurfaceMap("mahogany", false, 1.4, 1.4, aniso),
    normalMap: loadSurfaceMap("mahogany", true, 1.4, 1.4, aniso),
    normalScale: 0.25,
    tintStrength: 0.55,
  });
  const brassMat = makeMat("brushed_brass", "#c89d50", {
    metalness: 0.88,
    roughness: 0.32,
    map: loadSurfaceMap("brass", false, 1, 1, aniso),
    normalMap: loadSurfaceMap("brass", true, 1, 1, aniso),
    normalScale: 0.20,
  });
  const knurledBrassMat = makeMat("knurled_brass", "#be9246", {
    metalness: 0.86,
    roughness: 0.38,
    map: loadSurfaceMap("brass", false, 1, 1, aniso),
    normalMap: loadSurfaceMap("knurl", true, 2, 1, aniso),
    normalScale: 0.45,
  });
  const darkBrassMat = makeMat("aged_bronze_scale", "#382c20", {
    metalness: 0.48,
    roughness: 0.52,
  });
  const steelMat = makeMat("weathered_steel", "#767a7e", {
    metalness: 0.85,
    roughness: 0.38,
    normalMap: loadSurfaceMap("pewter", true, 2, 2, aniso),
    normalScale: 0.22,
  });
  const pewterCapMat = makeMat("tarnished_pewter_cap", "#8c8982", {
    metalness: 0.80,
    roughness: 0.34,
    map: loadSurfaceMap("pewter", false, 1, 1, aniso),
    normalMap: loadSurfaceMap("pewter", true, 1, 1, aniso),
    normalScale: 0.28,
    tintStrength: 0.72,
  });
  const polymerShellMat = makeMat("headphone_polymer", "#222528", {
    metalness: 0.18,
    roughness: 0.44,
    clearcoat: 0.16,
    normalMap: loadSurfaceMap("headband", true, 2, 2, aniso),
    normalScale: 0.16,
  });
  const blackRubberMat = makeMat("corrugated_rubber", "#1d1f22", {
    roughness: 0.56,
    clearcoat: 0.12,
    normalMap: loadSurfaceMap("headband", true, 3, 3, aniso),
    normalScale: 0.18,
  });
  const headbandLeatherMat = makeMat("stitched_headband", "#191b1e", {
    roughness: 0.62,
    clearcoat: 0.08,
    map: loadSurfaceMap("headband", false, 2.4, 1.0, aniso),
    normalMap: loadSurfaceMap("headband", true, 2.4, 1.0, aniso),
    normalScale: 0.42,
    tintStrength: 0.26,
  });
  const earcupFoamMat = makeMat("earcup_foam", "#434640", {
    roughness: 0.96,
    map: loadSurfaceMap("foam", false, 2.2, 2.2, aniso),
    normalMap: loadSurfaceMap("foam", true, 2.2, 2.2, aniso),
    normalScale: 0.65,
    tintStrength: 0.85,
  });
  const apronMat = makeMat("burgundy_apron", "#7c2639", {
    roughness: 0.92,
    side: THREE.DoubleSide,
    map: loadSurfaceMap("apron", false, 1.8, 1.3, aniso),
    normalMap: loadSurfaceMap("apron", true, 1.8, 1.3, aniso),
    normalScale: 0.52,
  });
  const burlapMat = makeMat("tan_burlap_patch", "#b99a6b", {
    roughness: 0.95,
    map: loadSurfaceMap("burlap", false, 1.4, 1.4, aniso),
    normalMap: loadSurfaceMap("burlap", true, 1.4, 1.4, aniso),
    normalScale: 0.58,
  });
  const gaffTapeMat = makeMat("silver_gaff_tape", "#989ea4", {
    metalness: 0.14,
    roughness: 0.56,
    map: paintGaffTapeTexture(),
    side: THREE.DoubleSide,
  });
  const electricalTapeMat = makeMat("black_electrical_tape", "#18191b", {
    roughness: 0.40,
    clearcoat: 0.24,
    side: THREE.DoubleSide,
  });
  const bootLeatherMat = makeMat("scuffed_boot_leather", "#523a29", {
    roughness: 0.62,
    clearcoat: 0.08,
    map: loadSurfaceMap("leather", false, 1.4, 1.2, aniso),
    normalMap: loadSurfaceMap("leather", true, 1.4, 1.2, aniso),
    normalScale: 0.48,
    tintStrength: 0.82,
  });
  const bootOverlayLeatherMat = makeMat("boot_cap_leather", "#432e20", {
    roughness: 0.58,
    clearcoat: 0.10,
    map: loadSurfaceMap("leather", false, 1.2, 1.2, aniso),
    normalMap: loadSurfaceMap("leather", true, 1.2, 1.2, aniso),
    normalScale: 0.52,
    tintStrength: 0.62,
  });
  const bootCollarMat = makeMat("espresso_padded_collar", "#2a1d15", {
    roughness: 0.54,
    normalMap: loadSurfaceMap("leather", true, 2.0, 2.0, aniso),
    normalScale: 0.32,
  });
  const bootWeltMat = makeMat("stitched_storm_welt", "#6b4c35", {
    roughness: 0.72,
    map: loadSurfaceMap("leather", false, 2.0, 1.0, aniso),
    tintStrength: 0.55,
  });
  const stitchThreadMat = makeMat("tan_welt_stitch", "#cbb089", {
    roughness: 0.88,
  });
  const bootLaceMat = makeMat("waxed_cord_lace", "#302219", {
    roughness: 0.68,
    normalMap: loadSurfaceMap("burlap", true, 4.0, 1.0, aniso),
    normalScale: 0.30,
  });
  const bootSoleMat = makeMat("lugged_boot_sole", "#1c1917", {
    roughness: 0.84,
  });
  const hardwoodMat = makeMat("turned_mallet_wood", "#a87748", {
    roughness: 0.54,
    map: loadSurfaceMap("wood", false, 1.0, 2.2, aniso),
    normalMap: loadSurfaceMap("wood", true, 1.0, 2.2, aniso),
    normalScale: 0.28,
  });
  const malletHeadMat = makeMat("knurled_mallet_knob", "#8b5832", {
    roughness: 0.58,
    map: loadSurfaceMap("wood", false, 1.5, 1.5, aniso),
    normalMap: loadSurfaceMap("knurl", true, 2.2, 1.4, aniso),
    normalScale: 0.62,
    tintStrength: 0.72,
  });
  const cavityDarkMat = makeMat("acoustic_cavity", "#120b08", {
    roughness: 0.94,
  });
  const amberEyeMat = makeMat("amber_pilot_eye", "#f5881f", {
    roughness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    emissive: 0xd95b08,
    emissiveIntensity: 0.95,
  });

  const led120Tex = paintSevenSegmentTexture("120");
  const led120Mat = new THREE.MeshStandardMaterial({
    name: "led_display_120",
    color: 0xffffff,
    roughness: 0.22,
    map: led120Tex ?? null,
    emissive: new THREE.Color(0xff4219),
    emissiveMap: led120Tex ?? null,
    emissiveIntensity: 1.55,
    wireframe: wire,
  });

  const led999Tex = paintSevenSegmentTexture("999");
  const led999Mat = new THREE.MeshStandardMaterial({
    name: "led_display_999",
    color: 0xffffff,
    roughness: 0.22,
    transparent: true,
    opacity: 0,
    map: led999Tex ?? null,
    emissive: new THREE.Color(0xff2a08),
    emissiveMap: led999Tex ?? null,
    emissiveIntensity: 2.1,
    wireframe: wire,
  });

  const addBone = (parent: THREE.Object3D, name: string, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones[name] = b;
    nodes[name] = b;
    return b;
  };

  const addMesh = (
    parent: THREE.Object3D,
    id: string,
    label: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = label;
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.userData.sculptComponent = { id, name: label };
    parent.add(m);
    meshes[id] = m;
    nodes[id] = m;
    destructionGroups[id] = [m];
    return m;
  };

  const addDetail = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    name = "",
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    if (name) m.name = name;
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    m.userData.explodeWithParent = true;
    parent.add(m);
    return m;
  };

  // =========================================================================
  // 1. HIERARCHICAL BONE ARMATURE (Left = +X, Right = -X)
  // =========================================================================
  const rootBone = addBone(root, "RootBone", 0, 0, 0);
  const pelvisBone = addBone(rootBone, "PelvisBone", 0, 0.36, 0);
  const cabinetBone = addBone(pelvisBone, "CabinetBone", 0, 0.08, 0);
  const headTopBone = addBone(cabinetBone, "HeadTopBone", 0, 0.42, 0);
  headTopBone.userData.landmark = "head-top";
  const pendulumBone = addBone(cabinetBone, "PendulumBone", 0, 0.455, -0.068);
  pendulumBone.rotation.z = -0.56;
  const tempoDialBone = addBone(cabinetBone, "TempoDialBone", 0, 0.195, 0.094);
  const batteryHatchBone = addBone(cabinetBone, "BatteryHatchBone", 0.136, 0.165, -0.028);

  // =========================================================================
  // 2. MAHOGANY BAKELITE CABINET, UNDER-CHASSIS HIP SEAL, HANDLE & PENDULUM
  // =========================================================================
  // Sealed under-chassis pelvis/hip core inside work apron (eliminates any hollow skirt gap!)
  addDetail(
    pelvisBone,
    new RoundedBoxGeometry(0.242, 0.135, 0.156, 4, 0.022),
    mahoganyTrimMat,
    0,
    0.032,
    0,
    "Under-Apron Pelvis Core",
  );

  const cabinetShell = addMesh(
    cabinetBone,
    "cabinet-body",
    "Mahogany Metronome Cabinet",
    new RoundedBoxGeometry(0.272, 0.428, 0.178, 5, 0.026),
    mahoganyMat,
    0,
    0.210,
    0,
  );
  addDetail(
    cabinetShell,
    new RoundedBoxGeometry(0.232, 0.384, 0.014, 4, 0.018),
    mahoganyTrimMat,
    0,
    0,
    0.086,
    "Front Face Bezel",
  );
  // Four slotted brass rear corner screws
  for (const sx of [-0.096, 0.096]) {
    for (const sy of [-0.165, 0.165]) {
      const screw = addDetail(
        cabinetShell,
        new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 18),
        brassMat,
        sx,
        sy,
        -0.090,
      );
      screw.rotation.x = Math.PI / 2;
      const slot = addDetail(
        cabinetShell,
        new THREE.BoxGeometry(0.012, 0.0022, 0.003),
        cavityDarkMat,
        sx,
        sy,
        -0.094,
      );
      slot.rotation.z = sx * sy > 0 ? 0.45 : -0.45;
    }
  }
  // Recessed lower-right (+X) brass output jack collar
  const jackCollar = addDetail(
    cabinetShell,
    new THREE.CylinderGeometry(0.013, 0.013, 0.010, 20),
    brassMat,
    0.106,
    -0.166,
    0.089,
  );
  jackCollar.rotation.x = Math.PI / 2;
  const jackHole = addDetail(
    cabinetShell,
    new THREE.CylinderGeometry(0.0068, 0.0068, 0.012, 16),
    cavityDarkMat,
    0.106,
    -0.166,
    0.090,
  );
  jackHole.rotation.x = Math.PI / 2;

  // Molded top carry handle seated deep into brass side trunnions (zero air gap!)
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.108, 0.406, 0.0),
    new THREE.Vector3(-0.105, 0.464, 0.0),
    new THREE.Vector3(-0.070, 0.478, 0.0),
    new THREE.Vector3(0.070, 0.478, 0.0),
    new THREE.Vector3(0.105, 0.464, 0.0),
    new THREE.Vector3(0.108, 0.406, 0.0),
  ]);
  const handleMesh = addMesh(
    cabinetBone,
    "carry-handle",
    "Top Carry Handle",
    new THREE.TubeGeometry(handleCurve, 44, 0.0148, 16, false),
    mahoganyMat,
  );
  for (const side of [-1, 1]) {
    const mountBoss = addDetail(
      handleMesh,
      new RoundedBoxGeometry(0.024, 0.032, 0.032, 3, 0.006),
      mahoganyTrimMat,
      side * 0.108,
      0.420,
      0,
    );
    const trunnion = addDetail(
      mountBoss,
      new THREE.CylinderGeometry(0.012, 0.012, 0.028, 18),
      brassMat,
      side * 0.004,
      0.004,
      0,
    );
    trunnion.rotation.z = Math.PI / 2;
    const slot = addDetail(
      mountBoss,
      new THREE.BoxGeometry(0.003, 0.016, 0.003),
      cavityDarkMat,
      side * 0.018,
      0.004,
      0,
    );
    slot.rotation.x = 0.55;
  }

  // Rear two-screw brass pendulum bracket + swinging rod + sliding trapezoidal weight
  const pendBracket = addMesh(
    cabinetBone,
    "pendulum-pivot",
    "Brass Pendulum Bracket",
    new RoundedBoxGeometry(0.036, 0.102, 0.026, 3, 0.005),
    brassMat,
    0,
    0.448,
    -0.068,
  );
  for (const dy of [-0.024, 0.024]) {
    const pScrew = addDetail(
      pendBracket,
      new THREE.CylinderGeometry(0.0058, 0.0058, 0.030, 14),
      darkBrassMat,
      0,
      dy,
      0,
    );
    pScrew.rotation.x = Math.PI / 2;
  }

  const pendRod = addMesh(
    pendulumBone,
    "pendulum-rod",
    "Metronome Pendulum Rod",
    new THREE.CylinderGeometry(0.0048, 0.0058, 0.285, 16),
    steelMat,
    0,
    0.138,
    0,
  );
  const weightShape = new THREE.Shape();
  weightShape.moveTo(-0.019, -0.022);
  weightShape.lineTo(0.019, -0.022);
  weightShape.lineTo(0.025, 0.022);
  weightShape.lineTo(-0.025, 0.022);
  weightShape.closePath();
  const weightGeo = new THREE.ExtrudeGeometry(weightShape, {
    depth: 0.020,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  weightGeo.center();
  addMesh(pendRod, "pendulum-weight", "Sliding Brass Pendulum Weight", weightGeo, brassMat, 0, 0.072, 0);

  // =========================================================================
  // 3. MACRO-DETAILED WIRELESS HEADPHONES (ZERO HEADBAND/EARCUP/CHEEK GAPS!)
  // =========================================================================
  // Arch sweeps continuously down to y = 0.354 directly inside the upper slider housings!
  const bandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 32; i += 1) {
    const a = THREE.MathUtils.lerp(Math.PI * 1.03, -Math.PI * 0.03, i / 32);
    bandPts.push(new THREE.Vector3(Math.cos(a) * 0.184, 0.362 + Math.sin(a) * 0.214, 0.0));
  }
  const bandCurve = new THREE.CatmullRomCurve3(bandPts);
  const headbandGeo = new THREE.TubeGeometry(bandCurve, 56, 0.0165, 18, false);
  headbandGeo.scale(1, 1, 1.48);
  const headbandMesh = addMesh(
    cabinetBone,
    "headphone-band",
    "Stitched Leatherette Headband",
    headbandGeo,
    headbandLeatherMat,
  );

  // Raised front & rear stitched leather edge welts along the headband arch + quilted underside cushion
  for (const zEdge of [-0.021, 0.021]) {
    const weltPts = bandPts.map((p) => new THREE.Vector3(p.x, p.y, zEdge));
    addDetail(
      headbandMesh,
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(weltPts), 48, 0.0034, 10, false),
      polymerShellMat,
    );
  }
  const innerPadPts: THREE.Vector3[] = [];
  for (let i = 4; i <= 28; i += 1) {
    const p = bandPts[i]!;
    innerPadPts.push(new THREE.Vector3(p.x * 0.94, p.y - 0.011, 0));
  }
  const innerPadGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerPadPts), 36, 0.011, 12, false);
  innerPadGeo.scale(1, 0.72, 1.75);
  addDetail(headbandMesh, innerPadGeo, earcupFoamMat, 0, 0, 0, "Headband Cushion");

  for (const side of [-1, 1] as const) {
    const tag = side > 0 ? "l" : "r";
    const sideLabel = side > 0 ? "Left" : "Right";

    // 3a. Upper matte-black slider housing (swallows headband tip with 2 silver rivets — zero gap!)
    const upperSlider = addDetail(
      headbandMesh,
      new RoundedBoxGeometry(0.028, 0.036, 0.044, 3, 0.005),
      polymerShellMat,
      side * 0.184,
      0.354,
      0,
    );
    upperSlider.rotation.z = -side * 0.08;
    for (const rz of [-0.011, 0.011]) {
      const riv = addDetail(
        upperSlider,
        new THREE.CylinderGeometry(0.0028, 0.0028, 0.031, 12),
        steelMat,
        0,
        -0.006,
        rz,
      );
      riv.rotation.z = Math.PI / 2;
    }

    // 3b. Flat brushed-steel telescoping detent blade + lower gimbal pivot block
    addDetail(
      headbandMesh,
      new RoundedBoxGeometry(0.007, 0.044, 0.022, 2, 0.002),
      steelMat,
      side * 0.186,
      0.326,
      0,
    );
    addDetail(
      headbandMesh,
      new RoundedBoxGeometry(0.024, 0.024, 0.034, 3, 0.004),
      polymerShellMat,
      side * 0.187,
      0.304,
      0,
    );

    // 3c. Curved C-shaped forked gimbal yoke hugging front (+Z) & rear (-Z) of earcup into pivot pins!
    for (const zFork of [-1, 1]) {
      const forkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.187, 0.304, zFork * 0.012),
        new THREE.Vector3(side * 0.189, 0.296, zFork * 0.056),
        new THREE.Vector3(side * 0.184, 0.274, zFork * 0.072),
      ]);
      addDetail(
        headbandMesh,
        new THREE.TubeGeometry(forkCurve, 20, 0.0055, 10, false),
        polymerShellMat,
      );
      const gPin = addDetail(
        headbandMesh,
        new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 16),
        steelMat,
        side * 0.182,
        0.274,
        zFork * 0.070,
      );
      gPin.rotation.x = Math.PI / 2;
    }

    // 3d. Porous open-cell charcoal foam cushion seated 8mm inside cabinet cheek (ZERO cheek air gap!)
    const padOuter = new THREE.TorusGeometry(0.064, 0.024, 22, 44);
    padOuter.rotateY(Math.PI / 2);
    padOuter.scale(0.95, 1.22, 0.92);
    const padMesh = addMesh(
      cabinetBone,
      `headphone-pad-${tag}`,
      `Wireless Earcup Cushion (${sideLabel})`,
      padOuter,
      earcupFoamMat,
      side * 0.144,
      0.274,
      0.002,
    );
    // Inner foam seal cylinder bridges torus center straight into mahogany cabinet wall
    const sealPlug = new THREE.CylinderGeometry(0.076, 0.076, 0.032, 32);
    sealPlug.rotateZ(Math.PI / 2);
    sealPlug.scale(1, 1.18, 0.88);
    addDetail(padMesh, sealPlug, earcupFoamMat, -side * 0.008, 0, 0);

    // 3e. Stepped matte-black wireless cup housing + domed tarnished brushed-pewter cap
    const cupGeo = new THREE.CylinderGeometry(0.070, 0.078, 0.026, 40);
    cupGeo.rotateZ(Math.PI / 2);
    cupGeo.scale(1, 1.18, 0.88);
    const cup = addMesh(
      cabinetBone,
      `headphone-cup-${tag}`,
      `Wireless Earcup Shell (${sideLabel})`,
      cupGeo,
      polymerShellMat,
      side * 0.174,
      0.274,
      0.002,
    );
    const rimRing = new THREE.TorusGeometry(0.058, 0.0055, 14, 36);
    rimRing.rotateY(Math.PI / 2);
    rimRing.scale(1, 1.16, 0.88);
    addDetail(cup, rimRing, polymerShellMat, side * 0.013, 0, 0);

    const pewterDome = new THREE.SphereGeometry(0.058, 32, 24);
    pewterDome.scale(0.24, 1.14, 0.86);
    addDetail(cup, pewterDome, pewterCapMat, side * 0.012, 0, 0);
  }

  // =========================================================================
  // 4. EXPRESSIVE FACE, BROW LAMPS, BRASS TEMPO DIAL & 120 LED DISPLAY
  // =========================================================================
  const browBezel = addMesh(
    cabinetBone,
    "led-strip-housing",
    "Gaff-Taped Count-Lamp Bezel",
    new RoundedBoxGeometry(0.158, 0.028, 0.016, 3, 0.004),
    darkBrassMat,
    0,
    0.362,
    0.094,
  );
  for (const side of [-1, 1]) {
    const tapeTab = addMesh(
      browBezel,
      side > 0 ? "led-tape-l" : "led-tape-r",
      side > 0 ? "Brow Gaff Tape (Left)" : "Brow Gaff Tape (Right)",
      new RoundedBoxGeometry(0.026, 0.026, 0.006, 2, 0.002),
      gaffTapeMat,
      side * 0.080,
      0,
      0.006,
    );
    tapeTab.rotation.z = side * 0.06;
  }

  const lampColors = [
    { base: "#ffcf33", emit: 0xffaa00, initial: 2.3 },
    { base: "#d97a1e", emit: 0xe66800, initial: 0.18 },
    { base: "#b83a1b", emit: 0xd92b08, initial: 0.18 },
    { base: "#a82418", emit: 0xd91808, initial: 0.18 },
  ] as const;

  for (let i = 0; i < 4; i += 1) {
    const lx = -0.045 + i * 0.030;
    const spec = lampColors[i]!;
    const collar = addDetail(
      browBezel,
      new THREE.CylinderGeometry(0.0105, 0.0115, 0.006, 20),
      brassMat,
      lx,
      0,
      0.007,
    );
    collar.rotation.x = Math.PI / 2;

    const glowMat = new THREE.MeshPhysicalMaterial({
      name: `count_lamp_${i + 1}`,
      color: new THREE.Color().setStyle(spec.base, THREE.SRGBColorSpace),
      roughness: 0.15,
      clearcoat: 0.85,
      emissive: new THREE.Color(spec.emit),
      emissiveIntensity: spec.initial,
      wireframe: wire,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.0086, 20, 16), glowMat);
    dome.name = `CountLampGlow${i + 1}`;
    dome.position.set(lx, 0, 0.010);
    dome.userData.sculptComponent = { id: `led-lamp-${i + 1}`, name: `Count Lamp ${i + 1}` };
    browBezel.add(dome);
    meshes[`led-lamp-${i + 1}`] = dome;
    nodes[`CountLampGlow${i + 1}`] = dome;
  }

  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6, toneMapped: false });
  for (const side of [-1, 1] as const) {
    const tag = side > 0 ? "l" : "r";
    const ex = side * 0.043;
    const ey = 0.320;
    const bezel = addMesh(
      cabinetBone,
      `eye-bezel-${tag}`,
      side > 0 ? "Pilot Eye Bezel (Left)" : "Pilot Eye Bezel (Right)",
      new THREE.TorusGeometry(0.0175, 0.0042, 14, 28),
      brassMat,
      ex,
      ey,
      0.094,
    );
    const eye = addMesh(
      cabinetBone,
      `lamp-eye-${tag}`,
      side > 0 ? "Amber Pilot Eye (Left)" : "Amber Pilot Eye (Right)",
      new THREE.SphereGeometry(0.0155, 24, 18),
      amberEyeMat,
      ex,
      ey,
      0.094,
    );
    eye.scale.set(1, 1, 0.72);
    addDetail(bezel, new THREE.SphereGeometry(0.0032, 10, 8), catchlightMat, -0.005, 0.005, 0.012);
  }

  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.036, 0.292, 0.093),
    new THREE.Vector3(-0.018, 0.278, 0.094),
    new THREE.Vector3(0.0, 0.274, 0.094),
    new THREE.Vector3(0.018, 0.278, 0.094),
    new THREE.Vector3(0.036, 0.292, 0.093),
  ]);
  addMesh(
    cabinetBone,
    "smile-groove",
    "Curved Smile Slot",
    new THREE.TubeGeometry(smileCurve, 28, 0.0048, 12, false),
    cavityDarkMat,
  );

  const dialScalePlate = addMesh(
    cabinetBone,
    "dial-backing",
    "Tempo Scale Ring",
    new THREE.CylinderGeometry(0.076, 0.079, 0.010, 48),
    darkBrassMat,
    0,
    0.195,
    0.093,
  );
  dialScalePlate.rotation.x = Math.PI / 2;
  for (let i = 0; i < 17; i += 1) {
    const a = THREE.MathUtils.degToRad(-132 + (i * 264) / 16);
    const r = 0.066;
    const tick = addDetail(
      cabinetBone,
      new THREE.BoxGeometry(i % 4 === 0 ? 0.0036 : 0.0022, i % 4 === 0 ? 0.011 : 0.007, 0.003),
      brassMat,
      Math.sin(a) * r,
      0.195 + Math.cos(a) * r,
      0.099,
    );
    tick.rotation.z = -a;
  }

  const tempoKnobGeo = new THREE.CylinderGeometry(0.050, 0.054, 0.026, 48);
  tempoKnobGeo.rotateX(Math.PI / 2);
  const tempoKnob = addMesh(
    tempoDialBone,
    "tempo-dial",
    "Brushed Brass Tempo Dial",
    tempoKnobGeo,
    brassMat,
    0,
    0,
    0.014,
  );
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    const flute = addDetail(
      tempoKnob,
      new THREE.BoxGeometry(0.0026, 0.0032, 0.023),
      darkBrassMat,
      Math.sin(a) * 0.0525,
      Math.cos(a) * 0.0525,
      0,
    );
    flute.rotation.z = -a;
  }
  addMesh(
    tempoDialBone,
    "dial-pointer",
    "Tempo Dial Pointer Ridge",
    new RoundedBoxGeometry(0.009, 0.028, 0.009, 2, 0.002),
    brassMat,
    0,
    0.032,
    0.027,
  );

  const displayHousing = addMesh(
    cabinetBone,
    "display-120",
    "7-Segment Tempo Window",
    new RoundedBoxGeometry(0.072, 0.034, 0.012, 2, 0.003),
    darkBrassMat,
    0,
    0.092,
    0.092,
  );
  addMesh(
    displayHousing,
    "display-120-bars",
    "LED 120 Readout",
    new THREE.PlaneGeometry(0.062, 0.026),
    led120Mat,
    0,
    0,
    0.0065,
  );
  const led999Plane = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.026), led999Mat);
  led999Plane.name = "LedDisplay999";
  led999Plane.position.set(0, 0, 0.0072);
  led999Plane.userData.explodeWithParent = true;
  displayHousing.add(led999Plane);
  nodes.LedDisplay999 = led999Plane;

  const grilleAnchor = addMesh(
    cabinetBone,
    "speaker-grille",
    "Speaker Perforation Rosette",
    new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 14),
    cavityDarkMat,
    0,
    0.044,
    0.091,
  );
  grilleAnchor.rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const h = addDetail(
      cabinetBone,
      new THREE.CylinderGeometry(0.0038, 0.0038, 0.006, 12),
      cavityDarkMat,
      Math.cos(a) * 0.013,
      0.044 + Math.sin(a) * 0.013,
      0.091,
    );
    h.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const h = addDetail(
      cabinetBone,
      new THREE.CylinderGeometry(0.0034, 0.0034, 0.006, 12),
      cavityDarkMat,
      Math.cos(a) * 0.025,
      0.044 + Math.sin(a) * 0.025,
      0.091,
    );
    h.rotation.x = Math.PI / 2;
  }

  // Side O/I slide switch + hinged battery hatch
  const switchBezel = addMesh(
    cabinetBone,
    "side-switch-panel",
    "Side O/I Switch Bezel",
    new RoundedBoxGeometry(0.010, 0.064, 0.032, 2, 0.003),
    mahoganyTrimMat,
    0.136,
    0.295,
    0.026,
  );
  addMesh(
    switchBezel,
    "side-rocker-switch",
    "Knurled Brass Slide Switch",
    new RoundedBoxGeometry(0.010, 0.020, 0.016, 2, 0.002),
    knurledBrassMat,
    0.005,
    0.002,
    0,
  );

  addDetail(
    cabinetBone,
    new RoundedBoxGeometry(0.012, 0.118, 0.056, 2, 0.003),
    cavityDarkMat,
    0.132,
    0.165,
    0.0,
  );
  const aaCell = addDetail(
    cabinetBone,
    new THREE.CylinderGeometry(0.010, 0.010, 0.078, 18),
    polymerShellMat,
    0.131,
    0.165,
    0.005,
  );
  addDetail(aaCell, new THREE.CylinderGeometry(0.0102, 0.0102, 0.022, 18), brassMat, 0, 0.028, 0);

  const hatchDoor = addMesh(
    batteryHatchBone,
    "battery-hatch-door",
    "Hinged Side Battery Hatch",
    new RoundedBoxGeometry(0.009, 0.118, 0.056, 2, 0.003),
    mahoganyTrimMat,
    0.002,
    0,
    0.028,
  );
  const hatchScrew = addDetail(
    hatchDoor,
    new THREE.CylinderGeometry(0.0048, 0.0048, 0.006, 14),
    brassMat,
    0.004,
    -0.044,
    0.016,
  );
  hatchScrew.rotation.z = Math.PI / 2;

  // =========================================================================
  // 5. SNUG BURGUNDY WORK APRON, 4-PIN BURLAP PATCH & GREY GAFF TAPE FOLD
  // =========================================================================
  const apronMesh = addMesh(
    pelvisBone,
    "apron-panel",
    "Burgundy Cloth Work Apron",
    buildDrapedApronGeometry(),
    apronMat,
    0,
    -0.36,
    0,
  );
  // Stitched top waistband belt collar sealing cabinet-to-apron transition (zero waist gap!)
  const waistBandRing = new THREE.TorusGeometry(0.126, 0.009, 14, 56);
  waistBandRing.rotateX(Math.PI / 2);
  waistBandRing.scale(1.14, 0.78, 1.0);
  addDetail(apronMesh, waistBandRing, apronMat, 0, 0.452, 0);

  for (const zSign of [1, -1]) {
    for (const side of [-1, 1]) {
      const id = zSign > 0 ? (side > 0 ? "apron-rivet-l" : "apron-rivet-r") : "";
      if (id) {
        const snap = addMesh(
          pelvisBone,
          id,
          side > 0 ? "Brass Apron Snap (Left)" : "Brass Apron Snap (Right)",
          new THREE.SphereGeometry(0.0095, 16, 12),
          brassMat,
          side * 0.100,
          0.074,
          0.098,
        );
        snap.scale.set(1, 1, 0.55);
      } else {
        const rearSnap = addDetail(
          apronMesh,
          new THREE.SphereGeometry(0.0085, 14, 10),
          brassMat,
          side * 0.094,
          0.434,
          -0.098,
        );
        rearSnap.scale.set(1, 1, 0.55);
      }
    }
  }

  const patchGroup = addMesh(
    pelvisBone,
    "apron-patch",
    "Four-Pin Burlap Repair Patch",
    new RoundedBoxGeometry(0.076, 0.070, 0.008, 3, 0.003),
    burlapMat,
    -0.078,
    -0.012,
    0.118,
  );
  patchGroup.rotation.set(-0.10, -0.34, -0.22);
  const pinOffsets: readonly [number, number, number][] = [
    [0.0, 0.032, 0.08],
    [0.0, -0.032, -0.06],
    [-0.034, 0.0, 1.52],
    [0.034, 0.0, -1.55],
  ];
  for (const [px, py, rotZ] of pinOffsets) {
    const pinBar = addDetail(
      patchGroup,
      new THREE.CapsuleGeometry(0.0018, 0.020, 4, 10),
      steelMat,
      px,
      py,
      0.0055,
    );
    pinBar.rotation.z = rotZ + Math.PI / 2;
    addDetail(pinBar, new THREE.TorusGeometry(0.0032, 0.0012, 8, 14), steelMat, 0, 0.011, 0);
  }

  const gaffHem = addMesh(
    pelvisBone,
    "apron-tape",
    "Diagonal Grey Gaff-Tape Fold",
    new RoundedBoxGeometry(0.082, 0.032, 0.007, 2, 0.002),
    gaffTapeMat,
    0.102,
    -0.042,
    0.116,
  );
  gaffHem.rotation.set(-0.10, 0.42, 0.68);

  // =========================================================================
  // 6. SEALED SHOULDER GROMMETS, BELLOWS ARMS, STAMPED BRASS ALLIGATOR HANDS
  //    & LATHE-TURNED KNURLED MALLETS (ZERO ARMPIT/ELBOW/WRIST GAPS!)
  // =========================================================================
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const tag = side > 0 ? "l" : "r";

    // 4-screw bolted brass shoulder flange + conical 3-step rubber bellows grommet (Study 4!)
    const flange = addDetail(
      cabinetBone,
      new THREE.CylinderGeometry(0.034, 0.036, 0.014, 28),
      brassMat,
      side * 0.134,
      0.095,
      0.0,
    );
    flange.rotation.z = Math.PI / 2;
    for (let sIdx = 0; sIdx < 4; sIdx += 1) {
      const sa = (sIdx / 4) * Math.PI * 2 + Math.PI / 4;
      const bScrew = addDetail(
        cabinetBone,
        new THREE.CylinderGeometry(0.0035, 0.0035, 0.018, 10),
        darkBrassMat,
        side * 0.135,
        0.095 + Math.cos(sa) * 0.027,
        Math.sin(sa) * 0.027,
      );
      bScrew.rotation.z = Math.PI / 2;
    }
    for (let bTier = 0; bTier < 2; bTier += 1) {
      const grommet = addDetail(
        cabinetBone,
        new THREE.TorusGeometry(0.024 - bTier * 0.003, 0.0065, 12, 24),
        blackRubberMat,
        side * (0.140 + bTier * 0.007),
        0.095,
        0,
      );
      grommet.rotation.y = Math.PI / 2;
    }

    const shoulderBone = addBone(cabinetBone, `Shoulder${sideName}`, side * 0.140, 0.095, 0.0);
    shoulderBone.rotation.set(-0.14, 0, side * 0.22);

    // Spherical rubber ball-joint seal inside shoulder + overlapping conduit curve (zero armpit gap at any angle!)
    addDetail(shoulderBone, new THREE.SphereGeometry(0.0225, 20, 16), blackRubberMat, 0, 0, 0);

    const upperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.012, 0, 0),
      new THREE.Vector3(side * 0.048, -0.022, 0.008),
      new THREE.Vector3(side * 0.086, -0.068, 0.016),
    ]);
    const upperTube = addMesh(
      shoulderBone,
      `arm-${tag}`,
      `Corrugated Conduit Arm (${sideName})`,
      new THREE.TubeGeometry(upperCurve, 28, 0.0175, 16, false),
      blackRubberMat,
    );
    for (let k = 1; k <= 7; k += 1) {
      const t = k / 8;
      const pt = upperCurve.getPoint(t);
      const tan = upperCurve.getTangent(t);
      const ring = addDetail(
        upperTube,
        new THREE.TorusGeometry(0.020, 0.0046, 12, 24),
        blackRubberMat,
        pt.x,
        pt.y,
        pt.z,
      );
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    }

    const elbowBone = addBone(shoulderBone, `Elbow${sideName}`, side * 0.086, -0.068, 0.016);
    elbowBone.rotation.set(-0.22, 0, side * 0.12);
    // Spherical elbow bellows seal prevents any joint split under deep bend
    addDetail(elbowBone, new THREE.SphereGeometry(0.019, 18, 14), blackRubberMat, 0, 0, 0);

    const foreCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.008, 0.004, -0.002),
      new THREE.Vector3(side * 0.022, -0.042, 0.012),
      new THREE.Vector3(side * 0.032, -0.084, 0.024),
    ]);
    const foreTube = addMesh(
      elbowBone,
      `forearm-${tag}`,
      `Lower Conduit Sleeve (${sideName})`,
      new THREE.TubeGeometry(foreCurve, 24, 0.0162, 16, false),
      blackRubberMat,
    );
    for (let k = 1; k <= 6; k += 1) {
      const t = k / 7;
      const pt = foreCurve.getPoint(t);
      const tan = foreCurve.getTangent(t);
      const ring = addDetail(
        foreTube,
        new THREE.TorusGeometry(0.0185, 0.0042, 12, 24),
        blackRubberMat,
        pt.x,
        pt.y,
        pt.z,
      );
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    }

    const wristBone = addBone(elbowBone, `Wrist${sideName}`, side * 0.032, -0.084, 0.024);
    wristBone.rotation.set(0.08, 0, 0);

    // Stepped knurled brass wrist ferrule + helical torsion spring + stamped scissor alligator jaws (Study 2!)
    const clampHub = addMesh(
      wristBone,
      `clamp-hand-${tag}`,
      `Stamped Brass Alligator Clamp (${sideName})`,
      new THREE.CylinderGeometry(0.0185, 0.0165, 0.022, 24),
      knurledBrassMat,
      0,
      -0.006,
      0,
    );
    // Brass clevis bridge + 6-turn 3D helical steel spring coil + domed brass center pivot pin
    addDetail(clampHub, buildHelicalSpringGeometry(6, 0.0088, 0.020, 0.0017), steelMat, 0, -0.014, 0);
    const pivotBoss = addDetail(
      clampHub,
      new THREE.CylinderGeometry(0.0072, 0.0072, 0.026, 18),
      brassMat,
      0,
      -0.022,
      0,
    );
    pivotBoss.rotation.x = Math.PI / 2;
    for (const zCap of [-0.013, 0.013]) {
      const domeRivet = addDetail(
        clampHub,
        new THREE.SphereGeometry(0.0055, 14, 10),
        darkBrassMat,
        0,
        -0.022,
        zCap,
      );
      domeRivet.scale.set(1, 1, 0.55);
    }

    // Articulated outer & inner sculpted stamped-brass scissor alligator jaws with serrated teeth!
    const jawOuterBone = addBone(wristBone, `ClampJawOuter${sideName}`, 0, -0.028, 0.002);
    const jawInnerBone = addBone(wristBone, `ClampJawInner${sideName}`, 0, -0.028, -0.002);
    addDetail(jawOuterBone, buildAlligatorJawGeometry(side), brassMat, 0, 0, 0);
    addDetail(jawInnerBone, buildAlligatorJawGeometry((-side) as 1 | -1), brassMat, 0, 0, 0);

    // Lathe-turned hardwood knob mallet with diamond-knurled spherical head & stepped brass ferrule!
    const malletSocket = new THREE.Group();
    malletSocket.name = `MalletSocket${sideName}`;
    malletSocket.position.set(0, -0.062, 0.002);
    malletSocket.rotation.set(0.28, 0, -side * 0.34);
    wristBone.add(malletSocket);
    sockets[`mallet-${tag}`] = malletSocket;

    const shaftLathePts: [number, number][] = [
      [0.0094, -0.075],
      [0.0102, -0.020],
      [0.0096, 0.045],
      [0.0084, 0.115],
      [0.0108, 0.132], // Turned neck collar ring beneath knob
      [0.0078, 0.138],
      [0.0105, 0.145],
    ];
    addMesh(
      malletSocket,
      `mallet-shaft-${tag}`,
      `Turned Hardwood Mallet Shaft (${sideName})`,
      new THREE.LatheGeometry(
        shaftLathePts.map(([r, y]) => new THREE.Vector2(r, y)),
        28,
      ),
      hardwoodMat,
      0,
      0.022,
      0,
    );

    const ferruleLathePts: [number, number][] = [
      [0.0001, -0.114],
      [0.0075, -0.112],
      [0.0102, -0.106], // Rounded brass pommel tip
      [0.0106, -0.098],
      [0.0094, -0.095], // Turned brass groove
      [0.0110, -0.091],
      [0.0112, -0.052],
      [0.0096, -0.050],
    ];
    addMesh(
      malletSocket,
      `mallet-ferrule-${tag}`,
      `Stepped Brass Mallet Ferrule (${sideName})`,
      new THREE.LatheGeometry(
        ferruleLathePts.map(([r, y]) => new THREE.Vector2(r, y)),
        28,
      ),
      brassMat,
      0,
      0.022,
      0,
    );

    const knobGeo = new THREE.SphereGeometry(0.0235, 36, 28);
    knobGeo.scale(1, 0.96, 1);
    const knob = addMesh(
      malletSocket,
      `mallet-head-${tag}`,
      `Diamond-Knurled Mallet Head (${sideName})`,
      knobGeo,
      malletHeadMat,
      0,
      0.184,
      0,
    );
    for (const dy of [-0.011, 0.011]) {
      const collarRing = addDetail(
        knob,
        new THREE.TorusGeometry(0.0205, 0.0018, 10, 32),
        hardwoodMat,
        0,
        dy,
        0,
      );
      collarRing.rotation.x = Math.PI / 2;
    }
  }

  // =========================================================================
  // 7. TAPED STEEL SHINS & MACRO-SCULPTED CAP-TOE LEATHER WORK BOOTS
  //    (WATERTIGHT LOFTED UPPER + STITCHED CAP-TOE + BOW LACES + VIBRAM LUGS!)
  // =========================================================================
  for (const side of [-1, 1] as const) {
    const sideName = side > 0 ? "Left" : "Right";
    const tag = side > 0 ? "l" : "r";
    const lx = side * 0.088;

    const thighBone = addBone(pelvisBone, `Thigh${sideName}`, lx, -0.04, 0);
    const shinBone = addBone(thighBone, `Shin${sideName}`, 0, -0.10, 0);
    const bootBone = addBone(shinBone, `Boot${sideName}`, 0, -0.14, 0);

    // Steel shin extends deep from pelvis core down inside the boot collar (`len = 0.255`) — zero shin gap!
    const shinMesh = addMesh(
      shinBone,
      `leg-${tag}`,
      `Taped Steel Shin (${sideName})`,
      new THREE.CylinderGeometry(0.023, 0.0215, 0.255, 28),
      steelMat,
      0,
      0.020,
      0,
    );
    for (let k = 0; k < 5; k += 1) {
      const band = addDetail(
        shinMesh,
        new THREE.CylinderGeometry(0.0246, 0.0242, 0.017, 28),
        electricalTapeMat,
        0,
        -0.022 + k * 0.013,
        0,
      );
      band.rotation.z = side * (0.10 - k * 0.04);
    }

    // 7a. Continuous watertight sculpted leather boot upper (extends inside welt — zero heel slit!)
    const bootUpper = addMesh(
      bootBone,
      `boot-${tag}`,
      `Full-Grain Leather Boot Upper (${sideName})`,
      buildSculptedBootUpperGeometry(),
      bootLeatherMat,
    );

    // Thick rolled dark-espresso padded leather ankle collar + solid inner cuff seal centered on shin
    const ankleCollar = addDetail(
      bootUpper,
      new THREE.TorusGeometry(0.031, 0.0135, 18, 36),
      bootCollarMat,
      0,
      0.062,
      0.0,
    );
    ankleCollar.rotation.x = Math.PI / 2 + 0.03;
    ankleCollar.scale.set(1.06, 1.08, 1.0);
    addDetail(
      bootUpper,
      new THREE.CylinderGeometry(0.033, 0.035, 0.018, 28),
      bootCollarMat,
      0,
      0.058,
      0.0,
    );

    const pullLoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.040, -0.044),
      new THREE.Vector3(0, 0.058, -0.056),
      new THREE.Vector3(0, 0.072, -0.050),
      new THREE.Vector3(0, 0.062, -0.038),
    ]);
    addDetail(
      bootUpper,
      new THREE.TubeGeometry(pullLoopCurve, 16, 0.0038, 8, false),
      bootOverlayLeatherMat,
    );

    // 7b. Sculpted stitched Cap-Toe overlay + double stitch seam across forefoot (`Study 3`!)
    const capToeGeo = new THREE.SphereGeometry(0.0515, 36, 26, 0, Math.PI * 2, 0, Math.PI * 0.58);
    capToeGeo.scale(1.02, 0.66, 1.18);
    const capToe = addMesh(
      bootBone,
      `boot-toe-${tag}`,
      `Stitched Cap-Toe Overlay (${sideName})`,
      capToeGeo,
      bootOverlayLeatherMat,
      0,
      -0.036,
      0.064,
    );
    for (const zSeam of [-0.015, -0.010]) {
      for (let st = -6; st <= 6; st += 1) {
        const a = (st / 7) * 1.12;
        addDetail(
          capToe,
          new THREE.BoxGeometry(0.0040, 0.0022, 0.0026),
          stitchThreadMat,
          Math.sin(a) * 0.049,
          0.031 * Math.cos(a * 0.65),
          zSeam + (1 - Math.cos(a)) * 0.016,
        );
      }
    }

    // 7c. Gusseted leather tongue + raised eyestay facings + 5 pairs of brass eyelets + crisscrossed cord laces + 3D bow!
    const tongue = addDetail(
      bootUpper,
      new RoundedBoxGeometry(0.036, 0.080, 0.012, 3, 0.005),
      bootOverlayLeatherMat,
      0,
      0.022,
      0.062,
    );
    tongue.rotation.x = -0.72;

    for (const fSide of [-1, 1]) {
      const facing = addDetail(
        bootUpper,
        new RoundedBoxGeometry(0.014, 0.076, 0.014, 2, 0.004),
        bootOverlayLeatherMat,
        fSide * 0.023,
        0.022,
        0.067,
      );
      facing.rotation.x = -0.72;
      facing.rotation.z = -fSide * 0.12;
    }

    const eyeletPos = (idx: number): [number, number] => {
      const ey = -0.002 + idx * 0.0125;
      const ez = 0.084 - 0.90 * ey + 0.008;
      return [ey, ez];
    };

    for (let e = 0; e < 5; e += 1) {
      const [ey, ez] = eyeletPos(e);
      for (const ex of [-0.022, 0.022]) {
        const eyelet = addDetail(
          bootUpper,
          new THREE.TorusGeometry(0.0040, 0.0015, 10, 16),
          brassMat,
          ex,
          ey,
          ez,
        );
        eyelet.rotation.y = ex > 0 ? 0.34 : -0.34;
        eyelet.rotation.x = -0.72;
      }
      if (e < 4) {
        const [nextY, nextZ] = eyeletPos(e + 1);
        for (const cross of [-1, 1]) {
          const laceCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(cross * 0.021, ey, ez + 0.002),
            new THREE.Vector3(0, 0.5 * (ey + nextY) + 0.002, 0.5 * (ez + nextZ) + 0.006 + (cross > 0 ? 0.0020 : 0)),
            new THREE.Vector3(-cross * 0.021, nextY, nextZ + 0.002),
          ]);
          addDetail(
            bootUpper,
            new THREE.TubeGeometry(laceCurve, 14, 0.0022, 8, false),
            bootLaceMat,
          );
        }
      }
    }

    // 3D Tied Bow Knot (2 loops + center knot + 2 hanging aglet-tipped ends right in front of top eyelets!)
    const knotY = 0.050;
    const knotZ = 0.051;
    addDetail(bootUpper, new THREE.SphereGeometry(0.0046, 12, 10), bootLaceMat, 0, knotY, knotZ);
    for (const bSide of [-1, 1]) {
      const loopCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, knotY, knotZ),
        new THREE.Vector3(bSide * 0.022, knotY + 0.010, knotZ + 0.008),
        new THREE.Vector3(bSide * 0.030, knotY - 0.002, knotZ + 0.012),
        new THREE.Vector3(bSide * 0.014, knotY - 0.006, knotZ + 0.005),
        new THREE.Vector3(0, knotY, knotZ),
      ]);
      addDetail(bootUpper, new THREE.TubeGeometry(loopCurve, 20, 0.0021, 8, true), bootLaceMat);

      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, knotY - 0.001, knotZ + 0.002),
        new THREE.Vector3(bSide * 0.016, knotY - 0.018, knotZ + 0.014),
        new THREE.Vector3(bSide * 0.024, knotY - 0.036, knotZ + 0.020),
      ]);
      addDetail(bootUpper, new THREE.TubeGeometry(tailCurve, 14, 0.0019, 8, false), bootLaceMat);
    }

    // 7d. Stitched Storm-Welt lip + stacked leather midsole + deep Vibram commando lug outsole (`Y = 0.000`!)
    const weltMesh = addDetail(
      bootBone,
      buildContouredBootSlabGeometry(0.051, 0.062, 0.120, 0.009, 0.002),
      bootWeltMat,
      0,
      -0.052,
      0.002,
      "Stitched Storm Welt",
    );
    // 26 perimeter tan welt stitches around the storm welt!
    const weltPts = buildBootFootprintShape(0.049, 0.059, 0.117).getSpacedPoints(26);
    for (let wIdx = 0; wIdx < weltPts.length - 1; wIdx += 1) {
      const wp = weltPts[wIdx]!;
      const wn = weltPts[wIdx + 1]!;
      const ang = Math.atan2(wn.y - wp.y, wn.x - wp.x);
      const st = addDetail(
        weltMesh,
        new THREE.BoxGeometry(0.0052, 0.0018, 0.0022),
        stitchThreadMat,
        wp.x,
        0.0052,
        wp.y,
      );
      st.rotation.y = -ang;
    }

    const sole = addMesh(
      bootBone,
      `boot-sole-${tag}`,
      `Vibram Lugged Boot Outsole (${sideName})`,
      buildContouredBootSlabGeometry(0.053, 0.064, 0.123, 0.016, 0.002),
      bootSoleMat,
      0,
      -0.063,
      0.002,
    );
    // Raised heel block (`z = -0.056..-0.018`) + forefoot commando tread lugs (`bottom flush at local Y = -0.080 -> world Y = 0.000`)
    addDetail(
      sole,
      new RoundedBoxGeometry(0.084, 0.009, 0.042, 2, 0.002),
      bootSoleMat,
      0,
      -0.0125,
      -0.036,
    );
    for (let fl = 0; fl < 4; fl += 1) {
      const fz = 0.018 + fl * 0.024;
      const lugW = fl === 3 ? 0.068 : 0.092;
      for (const sideCleat of [-1, 1]) {
        addDetail(
          sole,
          new RoundedBoxGeometry(lugW * 0.42, 0.009, 0.014, 2, 0.002),
          bootSoleMat,
          sideCleat * (lugW * 0.26),
          -0.0125,
          fz,
        );
      }
    }
  }

  // Batch stationary anonymous micro-details per parent & material so Inspector Segments stays clean (~105 meshes)
  const parentsToBatch: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (
      o.children.some(
        (ch) =>
          (ch as THREE.Mesh).isMesh &&
          ch.userData.explodeWithParent &&
          !ch.userData.sculptComponent &&
          ch.name !== "LedDisplay999",
      )
    ) {
      parentsToBatch.push(o);
    }
  });
  for (const parentObj of parentsToBatch) {
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const removable: THREE.Mesh[] = [];
    for (const ch of parentObj.children) {
      const m = ch as THREE.Mesh;
      if (
        !m.isMesh ||
        !m.userData.explodeWithParent ||
        m.userData.sculptComponent ||
        m.name === "LedDisplay999" ||
        m.children.length > 0
      ) {
        continue;
      }
      const mat = m.material as THREE.Material;
      m.updateMatrix();
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrix);
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== "position" && attr !== "normal" && attr !== "uv") g.deleteAttribute(attr);
      }
      if (!g.getAttribute("uv")) {
        const count = g.getAttribute("position").count;
        g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
      }
      const list = groups.get(mat) ?? [];
      list.push(g);
      groups.set(mat, list);
      removable.push(m);
    }
    if (removable.length > 1) {
      for (const m of removable) {
        parentObj.remove(m);
        m.geometry.dispose();
      }
      for (const [mat, geos] of groups) {
        if (geos.length === 0) continue;
        const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
        if (merged) {
          const batched = new THREE.Mesh(merged, mat);
          batched.name = `${parentObj.name || "Part"} Details`;
          batched.castShadow = castShadow;
          batched.receiveShadow = receiveShadow;
          batched.userData.explodeWithParent = true;
          parentObj.add(batched);
        }
      }
    }
  }

  root.animations = createClickAnimationSuite();

  root.userData.sculptRuntime = {
    nodes,
    meshes,
    sockets,
    colliders,
    destructionGroups,
    bones,
  } satisfies ProceduralModelRuntime;
  root.userData.actionReadiness = {
    rigType: "hierarchical-bone-pivots",
    boneCount: Object.keys(bones).length,
    clipNames: root.animations.map((c) => c.name),
  };

  root.updateMatrixWorld(true);
  return root;
}

export function createClickLookDevLights(
  mode: "neutral" | "grazing" | "reference" = "neutral",
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Click look-dev lights";
  const hemi = new THREE.HemisphereLight(
    mode === "reference" ? 0xfff3e0 : 0xf2f4ff,
    0x3a3632,
    mode === "grazing" ? 0.28 : mode === "reference" ? 0.82 : 0.88,
  );
  lights.add(hemi);

  const key = new THREE.DirectionalLight(
    mode === "reference" ? 0xfff1dc : 0xfff6ec,
    mode === "grazing" ? 4.0 : mode === "reference" ? 2.35 : 2.15,
  );
  if (mode === "grazing") key.position.set(7.5, 1.2, 4.0);
  else if (mode === "reference") key.position.set(-3.8, 6.8, 5.4);
  else key.position.set(-4.0, 6.0, 5.5);

  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.016;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 25;
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.2;
  key.shadow.camera.bottom = -2.2;
  key.shadow.camera.updateProjectionMatrix();
  lights.add(key);

  const fill = new THREE.DirectionalLight(0xb8cfff, mode === "grazing" ? 0.14 : 0.48);
  fill.position.set(4.2, 3.2, 3.8);
  lights.add(fill);

  const rim = new THREE.DirectionalLight(0xffeec4, mode === "grazing" ? 0.32 : 0.85);
  rim.position.set(0.5, 4.5, -5.8);
  lights.add(rim);

  lights.userData.reviewMode = mode;
  return lights;
}

export function createClickEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return texture;
}

export function frameClickCamera(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  options: { margin?: number; azimuthDeg?: number; elevationDeg?: number } = {},
): void {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const margin = options.margin ?? 1.15;
  const maxDim = Math.max(size.x, size.y, size.z) * margin;
  const fov = (camera.fov * Math.PI) / 180;
  const distance = maxDim / 2 / Math.tan(fov / 2);
  const az = ((options.azimuthDeg ?? 0) * Math.PI) / 180;
  const el = ((options.elevationDeg ?? 0) * Math.PI) / 180;
  const dir = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.01, distance - maxDim);
  camera.far = distance + maxDim * 2;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

export function createClickPresentationComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: { dof?: boolean; bloom?: boolean; bloomStrength?: number; dofFocus?: number; dofAperture?: number } = {},
): EffectComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (options.dof) {
    composer.addPass(
      new BokehPass(scene, camera, {
        focus: options.dofFocus ?? 10.0,
        aperture: options.dofAperture ?? 0.0002,
        maxblur: 0.01,
      }),
    );
  }
  if (options.bloom) {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    composer.addPass(new UnrealBloomPass(size, options.bloomStrength ?? 0.35, 0.4, 0.85));
  }
  return composer;
}

export function configureClickRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createClickInspectControls(
  camera: THREE.Camera,
  domElement: HTMLElement,
): OrbitControls {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = 0.4;
  controls.maxDistance = 8.0;
  controls.autoRotate = false;
  return controls;
}
