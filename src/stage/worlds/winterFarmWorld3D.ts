/**
 * Winter Farm School 3D Stage World (`winter-farm`):
 * Theatrical 2.5D/3D stage set built on the same multiplane + precision-carpentry architecture
 * as `CanopyWorld3D` and `farmStageBuilder`:
 *  - Multiplane 4K needle-felted Christmas morning valley sky (`sky-valley.webp`), Cozy Log Farmhouse
 *    mid-ridge (`farmhouse-ridge.webp`), and stitched wool birch foreground framing (`birch-boughs.webp`)
 *  - Precision-carpentered Cedar Barn Porch Stage Deck (`y = 0.0` plank seams, front step, snow pillows)
 *  - Hero 3D Red Gambrel Farm School Barn (`barn-wood.webp` woodgrain bump, recessed glowing `ABC 123`
 *    classroom alcove, carved `"Old MacDonald's Farm School"` sign, crisp hinged white X-brace double doors
 *    with iron hardware, snow-capped gambrel roof, cupola, spinning golden weathervane, and fairy-lit garland)
 *  - Split-rail fenced Etched-Ice Skating Pond (`D-7`/`D-8`), snow-dusted hay bales, wooden ABC/123 blocks,
 *    and `TRELLIS.2-4B` Chubby Little Snowman (`chubby_snowman.glb`).
 */
import * as THREE from "three";
import { hasGltfFailed, loadCachedGltf } from "../actors/actorShared.ts";
import type { SurfaceSample } from "../stageSurface.ts";
import { createSoftGlowTexture } from "../stageTextures.ts";

export interface HeroLandmarkSpec {
  readonly id: string;
  readonly url: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetHeight: number;
  readonly rotY: number;
}

export const WINTER_FARM_LANDMARKS: readonly HeroLandmarkSpec[] = [
  {
    id: "chubby-snowman",
    url: "/worlds/winter-farm/chubby_snowman.glb",
    x: -4.25,
    y: -0.14,
    z: -0.55,
    targetHeight: 1.22,
    rotY: 0.46,
  },
];

/** Porch deck spans `x ∈ [-3.55, 3.55], z ∈ [-2.05, 1.35]` at `y = 0.0`; snow yard sits at `y = -0.12`. */
export function winterFarmValleyHeight(x: number, z: number): number {
  if (Math.abs(x) <= 3.55 && z >= -2.05 && z <= 1.35) {
    return 0.0;
  }
  if (Math.abs(x) <= 2.25 && z > 1.35 && z <= 1.72) {
    return -0.06;
  }
  return -0.12;
}

export function winterFarmSurface(x: number, z: number): SurfaceSample {
  return {
    y: winterFarmValleyHeight(x, z),
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    surfaceId: "floor",
  };
}

function makeWoolSnowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#f2f6fc";
  ctx.fillRect(0, 0, 512, 512);

  let seed = 40415;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  // Subtle needle-felted wool dimples & warm morning bounce flecks
  for (let i = 0; i < 3200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.8 + rand() * 2.2;
    ctx.fillStyle = i % 3 === 0 ? "rgba(210, 224, 242, 0.22)" : "rgba(255, 253, 250, 0.35)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 8);
  return tex;
}

function makeCedarPlankTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#b87c49";
  ctx.fillRect(0, 0, 512, 512);

  const plankCount = 8;
  const ph = 512 / plankCount;
  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * ph;
    const shade = (rand() - 0.5) * 16;
    ctx.fillStyle = `rgb(${Math.round(184 + shade)}, ${Math.round(124 + shade * 0.7)}, ${Math.round(73 + shade * 0.5)})`;
    ctx.fillRect(0, y0 + 2, 512, ph - 4);

    ctx.strokeStyle = "rgba(92, 52, 24, 0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.lineTo(512, y0);
    ctx.stroke();

    // Fine woodgrain streaks
    ctx.strokeStyle = "rgba(128, 76, 38, 0.18)";
    ctx.lineWidth = 1.4;
    for (let g = 0; g < 12; g++) {
      const gy = y0 + 5 + rand() * (ph - 10);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (rand() - 0.5) * 4, 340, gy + (rand() - 0.5) * 4, 512, gy);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function makeEtchedIceTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 256);
  grad.addColorStop(0, "#cfe9f9");
  grad.addColorStop(0.7, "#abd3ee");
  grad.addColorStop(1, "#deeffb");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Delicate white figure-eight skate tracings
  ctx.strokeStyle = "rgba(255, 255, 255, 0.58)";
  ctx.lineWidth = 2.2;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.ellipse(210 + k * 22, 250 + (k % 2) * 18, 92, 54, k * 0.4, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePaintedBlockTexture(letter: string, bgHex: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#fff7e8";
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = "#fffdf8";
  ctx.font = "bold 144px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WinterFarmWorld3D {
  readonly group = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly landmarkAnchors = new Map<string, THREE.Group>();
  private readonly mountedLandmarks = new Set<string>();
  private readonly warmLights: THREE.PointLight[] = [];
  private readonly beatHaloMats: {
    readonly mat: THREE.MeshBasicMaterial;
    readonly baseOpacity: number;
    readonly parity: number;
  }[] = [];
  private weathervaneHub: THREE.Group | null = null;

  constructor() {
    this.group.name = "WinterFarmWorld3D";

    const canLoadDomTex = typeof window !== "undefined" && typeof document !== "undefined";
    const loader = canLoadDomTex ? new THREE.TextureLoader() : null;
    const loadTex = (url: string, repeatX = 1, repeatY = 1): THREE.Texture | null => {
      if (!loader) return null;
      const t = loader.load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      if (repeatX > 1 || repeatY > 1) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeatX, repeatY);
      } else {
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
      }
      this.textures.push(t);
      return t;
    };

    const snowTex = makeWoolSnowTexture();
    const plankTex = makeCedarPlankTexture();
    const iceTex = makeEtchedIceTexture();
    const haloTex = createSoftGlowTexture("rgba(255, 244, 210, 0.92)", "rgba(255, 196, 108, 0.0)");
    if (snowTex) this.textures.push(snowTex);
    if (plankTex) this.textures.push(plankTex);
    if (iceTex) this.textures.push(iceTex);
    if (haloTex) this.textures.push(haloTex);

    const makeAlphaHaloMesh = (size: number, color: string, baseOpacity: number, parity: number): THREE.Mesh => {
      const mat = new THREE.MeshBasicMaterial({
        ...(haloTex ? { map: haloTex, alphaMap: haloTex } : {}),
        color,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      this.beatHaloMats.push({ mat, baseOpacity, parity });
      return new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    };

    const barnWoodTex = loadTex("/cast/sets/winter-farm/barn-wood.webp", 2.5, 2.0);
    const schoolSignTex = loadTex("/cast/sets/winter-farm/farm-school-sign.webp");
    const classroomTex = loadTex("/cast/sets/winter-farm/classroom-interior.webp");

    // 1. Multiplane 4K Needle-Felted Backdrop & Ridges (Moonlit Canopy plate pattern)
    const addMultiplanePlate = (
      url: string,
      w: number,
      h: number,
      x: number,
      y: number,
      z: number,
      alpha: boolean,
      extendHorizon = false,
    ): THREE.Mesh => {
      const map = loadTex(url);
      if (map && extendHorizon) {
        map.wrapS = THREE.MirroredRepeatWrapping;
      }
      const mat = new THREE.MeshBasicMaterial({
        ...(map ? { map } : {}),
        color: map ? 0xffffff : alpha ? 0xdbe7f4 : 0xdcebf9,
        transparent: alpha,
        alphaTest: alpha ? 0.04 : 0,
        depthWrite: !alpha,
        fog: false,
        side: THREE.DoubleSide,
      });
      const geo = new THREE.PlaneGeometry(w, h);
      if (extendHorizon) {
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          pos.setX(i, pos.getX(i) * 1.8);
          uv.setX(i, uv.getX(i) * 1.8 - 0.4);
        }
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      this.group.add(mesh);
      return mesh;
    };

    // Far Christmas morning sky + wool clouds + snow hills
    addMultiplanePlate("/cast/sets/winter-farm/sky-valley.webp", 36, 15.5, 0, 5.4, -21.5, false, true);
    // Mid-distance Cozy Log Farmhouse + frosted pines on stage left hill
    addMultiplanePlate("/cast/sets/winter-farm/farmhouse-ridge.webp", 12.5, 7.0, -5.8, 2.55, -10.6, true);
    // Subtle foreground stitched wool birch & spruce framing on far outer wings (keeps center close-ups 100% clear)
    addMultiplanePlate("/cast/sets/winter-farm/birch-boughs.webp", 12.8, 6.8, 0, 2.95, 1.55, true);

    // 2. Soft Needle-Felted Snow Yard + Gentle Distant Snow Berms (zero hard beige road strips!)
    const snowMat = new THREE.MeshStandardMaterial({
      color: "#f4f8fd",
      ...(snowTex ? { map: snowTex, bumpMap: snowTex, bumpScale: 0.012 } : {}),
      roughness: 0.9,
      metalness: 0.0,
    });
    const snowDriftMat = new THREE.MeshStandardMaterial({
      color: "#f8fbff",
      roughness: 0.92,
      metalness: 0.0,
    });

    const snowGround = new THREE.Mesh(new THREE.CircleGeometry(24, 64), snowMat);
    snowGround.rotation.x = -Math.PI / 2;
    snowGround.position.y = -0.14;
    snowGround.receiveShadow = true;
    this.group.add(snowGround);

    for (const [hx, hy, hz, hr, sy] of [
      [-8.5, -1.05, -13.0, 6.2, 0.32],
      [8.4, -1.1, -12.6, 6.5, 0.34],
      [0.8, -1.25, -15.2, 8.2, 0.36],
    ] as const) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(hr, 28, 16), snowDriftMat);
      hill.scale.set(1.45, sy, 0.85);
      hill.position.set(hx, hy, hz);
      hill.receiveShadow = true;
      this.group.add(hill);
    }

    // 3. Precision-Carpentered Cedar Barn Porch Stage Deck (top surface strictly at y = 0.0)
    const cedarDeckMat = new THREE.MeshStandardMaterial({
      color: "#c58956",
      ...(plankTex ? { map: plankTex, bumpMap: plankTex, bumpScale: 0.015 } : {}),
      roughness: 0.78,
      metalness: 0.02,
    });
    const cedarTrimMat = new THREE.MeshStandardMaterial({
      color: "#7d4925",
      roughness: 0.82,
      metalness: 0.03,
    });
    const creamTrimMat = new THREE.MeshStandardMaterial({
      color: "#f8f3e8",
      roughness: 0.62,
      metalness: 0.02,
    });
    const wroughtIronMat = new THREE.MeshStandardMaterial({
      color: "#2b292c",
      roughness: 0.45,
      metalness: 0.72,
    });

    const porchGroup = new THREE.Group();
    porchGroup.name = "FarmSchoolPorchDeck";
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 3.4), cedarDeckMat);
    deck.position.set(0, -0.07, -0.35);
    deck.castShadow = true;
    deck.receiveShadow = true;
    porchGroup.add(deck);

    // Front fascia board & wide welcoming step down to the snow yard
    const frontStep = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.08, 0.44), cedarTrimMat);
    frontStep.position.set(0, -0.1, 1.54);
    frontStep.castShadow = true;
    frontStep.receiveShadow = true;
    porchGroup.add(frontStep);

    // Soft wool-snow pillows tucked naturally along the front corners of the porch step
    for (const [sx, sy, sz, rx, ry, rz] of [
      [-2.85, -0.09, 1.42, 0.68, 0.12, 0.36],
      [2.88, -0.09, 1.44, 0.72, 0.13, 0.38],
      [-3.52, -0.08, 0.45, 0.35, 0.12, 0.75],
      [3.52, -0.08, 0.52, 0.36, 0.12, 0.72],
    ] as const) {
      const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), snowDriftMat);
      drift.scale.set(rx, sy, rz);
      drift.position.set(sx, sy, sz);
      drift.receiveShadow = true;
      porchGroup.add(drift);
    }
    this.group.add(porchGroup);

    // 4. Hero 3D Red Gambrel Farm School Barn (z = -2.35)
    const barnGroup = new THREE.Group();
    barnGroup.name = "FarmSchoolHeroBarn";
    barnGroup.position.set(0, -0.14, -2.55);

    const barnRedMat = new THREE.MeshStandardMaterial({
      ...(barnWoodTex ? { map: barnWoodTex, bumpMap: barnWoodTex, bumpScale: 0.025 } : {}),
      color: "#d94136",
      roughness: 0.8,
      metalness: 0.02,
    });
    const shingleRoofMat = new THREE.MeshStandardMaterial({
      color: "#4e3326",
      roughness: 0.86,
    });
    const evergreenMat = new THREE.MeshStandardMaterial({
      color: "#214d32",
      roughness: 0.88,
    });
    const ribbonRedMat = new THREE.MeshStandardMaterial({
      color: "#c8232c",
      roughness: 0.55,
    });
    const warmWindowMat = new THREE.MeshBasicMaterial({
      color: "#ffd98e",
      toneMapped: false,
    });
    const fairyBulbMat = new THREE.MeshBasicMaterial({
      color: "#ffe8a6",
      toneMapped: false,
    });

    // Left & right front barn wall bays framing the 2.30m wide open classroom doorway
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.65, 1.9), barnRedMat);
    leftWall.position.set(-2.22, 1.325, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    barnGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.65, 1.9), barnRedMat);
    rightWall.position.set(2.22, 1.325, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    barnGroup.add(rightWall);

    const upperGableWall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.35, 1.9), barnRedMat);
    upperGableWall.position.set(0, 3.32, 0);
    upperGableWall.castShadow = true;
    upperGableWall.receiveShadow = true;
    barnGroup.add(upperGableWall);

    // Crisp cream corner posts & doorway casing (zero jagged geometry at close-up!)
    for (const cx of [-3.26, -1.16, 1.16, 3.26]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.68, 0.12), creamTrimMat);
      post.position.set(cx, 1.34, 0.94);
      post.castShadow = true;
      barnGroup.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.12, 0.14), creamTrimMat);
    lintel.position.set(0, 2.64, 0.95);
    lintel.castShadow = true;
    barnGroup.add(lintel);

    // Glowing paned classroom windows on left & right bays + snow-dusted window flowerboxes
    for (const wx of [-2.25, 2.25]) {
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.88, 0.08), creamTrimMat);
      winFrame.position.set(wx, 1.56, 0.95);
      const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.74), warmWindowMat);
      winGlass.position.set(wx, 1.56, 0.995);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.76, 0.03), creamTrimMat);
      mullionV.position.set(wx, 1.56, 1.0);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.03), creamTrimMat);
      mullionH.position.set(wx, 1.56, 1.0);
      const sillBox = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.22), cedarTrimMat);
      sillBox.position.set(wx, 1.04, 1.03);
      sillBox.castShadow = true;
      const sillSnow = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.2), snowDriftMat);
      sillSnow.position.set(wx, 1.15, 1.03);
      const winHalo = makeAlphaHaloMesh(1.32, "#ffd07a", 0.24, wx < 0 ? 0 : 1);
      winHalo.position.set(wx, 1.56, 1.02);
      barnGroup.add(winFrame, winGlass, mullionV, mullionH, sillBox, sillSnow, winHalo);
    }

    // Recessed 3D Warm Golden Classroom Alcove (`ABC 123` needle-felted interior)
    const alcoveFloor = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.35), cedarDeckMat);
    alcoveFloor.rotation.x = -Math.PI / 2;
    alcoveFloor.position.set(0, 0.145, 0.28);
    alcoveFloor.receiveShadow = true;
    barnGroup.add(alcoveFloor);

    const interiorBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2.38, 2.52),
      new THREE.MeshBasicMaterial({
        ...(classroomTex ? { map: classroomTex } : {}),
        color: classroomTex ? 0xffffff : 0xffdf9e,
        toneMapped: false,
      }),
    );
    interiorBackdrop.position.set(0, 1.38, -0.32);
    barnGroup.add(interiorBackdrop);

    const classroomGlow = new THREE.PointLight("#ffb95c", 1.85, 7.5, 1.5);
    classroomGlow.position.set(0, 2.05, 0.45);
    barnGroup.add(classroomGlow);
    this.warmLights.push(classroomGlow);

    // Two Precision-Carpentered Hinged Red-and-White X-Brace Double Barn Doors
    const addHingedBarnDoor = (side: -1 | 1) => {
      const doorPivot = new THREE.Group();
      doorPivot.position.set(side * 1.14, 1.38, 0.98);
      doorPivot.rotation.y = side * -0.46;

      const doorW = 1.02;
      const doorH = 2.46;
      const cx = side * (doorW * 0.5);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.07), barnRedMat);
      slab.position.set(cx, 0, 0);
      slab.castShadow = true;
      slab.receiveShadow = true;
      doorPivot.add(slab);

      // Perimeter white stiles & rails + mid rail
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.02, 0.09, 0.095), creamTrimMat);
      railTop.position.set(cx, doorH * 0.5 - 0.045, 0);
      const railMid = railTop.clone();
      railMid.position.set(cx, 0, 0);
      const railBot = railTop.clone();
      railBot.position.set(cx, -doorH * 0.5 + 0.045, 0);

      const stileOuter = new THREE.Mesh(new THREE.BoxGeometry(0.09, doorH, 0.095), creamTrimMat);
      stileOuter.position.set(side * 0.045, 0, 0);
      const stileInner = stileOuter.clone();
      stileInner.position.set(side * (doorW - 0.045), 0, 0);
      doorPivot.add(railTop, railMid, railBot, stileOuter, stileInner);

      // Upper & lower crisp diagonal X-braces (straight beveled geometry, zero melted voxels!)
      const halfH = doorH * 0.46;
      const diagLen = Math.hypot(doorW - 0.16, halfH - 0.12);
      const diagAng = Math.atan2(doorW - 0.16, halfH - 0.12);
      for (const yHalf of [-doorH * 0.25, doorH * 0.25]) {
        for (const sgn of [-1, 1]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.068, diagLen, 0.092), creamTrimMat);
          brace.position.set(cx, yHalf, 0);
          brace.rotation.z = sgn * diagAng;
          doorPivot.add(brace);
        }
      }

      // Wrought-iron strap hinges & latch handle
      for (const hy of [-0.88, 0.88]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.108), wroughtIronMat);
        strap.position.set(side * 0.18, hy, 0);
        doorPivot.add(strap);
      }
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.12), wroughtIronMat);
      handle.position.set(side * (doorW - 0.1), 0.04, 0.02);
      doorPivot.add(handle);

      barnGroup.add(doorPivot);
    };
    addHingedBarnDoor(-1);
    addHingedBarnDoor(1);

    // Carved "Old MacDonald's Farm School" Sign Board above the doorway
    const signBacking = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.96, 0.1), cedarTrimMat);
    signBacking.position.set(0, 3.24, 0.98);
    signBacking.castShadow = true;
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.54, 0.84),
      new THREE.MeshStandardMaterial({
        ...(schoolSignTex ? { map: schoolSignTex } : {}),
        color: schoolSignTex ? 0xffffff : 0x7c4c28,
        roughness: 0.65,
      }),
    );
    signFace.position.set(0, 3.24, 1.035);
    const signSnowCap = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.07, 0.13), snowDriftMat);
    signSnowCap.position.set(0, 3.74, 0.99);
    barnGroup.add(signBacking, signFace, signSnowCap);

    // Classic Gambrel Roof +Thick Needle-Felted Snow Mantle + Cupola + Spinning Golden Weathervane
    for (const side of [-1, 1] as const) {
      const lowerSlope = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.16, 2.35), shingleRoofMat);
      lowerSlope.position.set(side * 2.55, 3.62, 0.06);
      lowerSlope.rotation.z = side * -0.64;
      lowerSlope.castShadow = true;

      const lowerSnow = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.14, 2.42), snowDriftMat);
      lowerSnow.position.set(side * 2.51, 3.73, 0.06);
      lowerSnow.rotation.z = side * -0.64;
      lowerSnow.receiveShadow = true;

      const upperSlope = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.16, 2.35), shingleRoofMat);
      upperSlope.position.set(side * 0.92, 4.46, 0.06);
      upperSlope.rotation.z = side * -0.26;
      upperSlope.castShadow = true;

      const upperSnow = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.15, 2.42), snowDriftMat);
      upperSnow.position.set(side * 0.90, 4.58, 0.06);
      upperSnow.rotation.z = side * -0.26;
      upperSnow.receiveShadow = true;

      barnGroup.add(lowerSlope, lowerSnow, upperSlope, upperSnow);
    }

    // Cupola & Golden Weathervane
    const cupolaBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), barnRedMat);
    cupolaBase.position.set(0, 4.92, 0.06);
    const cupolaRoof = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.42, 4), snowDriftMat);
    cupolaRoof.rotation.y = Math.PI * 0.25;
    cupolaRoof.position.set(0, 5.38, 0.06);
    barnGroup.add(cupolaBase, cupolaRoof);

    const vaneHub = new THREE.Group();
    vaneHub.position.set(0, 5.68, 0.06);
    const brassMat = new THREE.MeshStandardMaterial({ color: "#e8b43c", roughness: 0.32, metalness: 0.72 });
    const vaneMast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.48, 8), brassMat);
    const vaneArrow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.045, 0.03), brassMat);
    vaneArrow.position.y = 0.16;
    vaneHub.add(vaneMast, vaneArrow);
    this.weathervaneHub = vaneHub;
    barnGroup.add(vaneHub);

    // Evergreen Pine Garland + Red Velvet Bows + Warm Fairy Bulbs draped across the doorway eaves
    const garlandCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.2, 2.52, 1.05),
      new THREE.Vector3(-1.6, 2.72, 1.08),
      new THREE.Vector3(0.0, 2.66, 1.10),
      new THREE.Vector3(1.6, 2.72, 1.08),
      new THREE.Vector3(3.2, 2.52, 1.05),
    ]);
    const garlandTube = new THREE.Mesh(new THREE.TubeGeometry(garlandCurve, 48, 0.085, 8, false), evergreenMat);
    garlandTube.castShadow = true;
    barnGroup.add(garlandTube);

    const bulbGeo = new THREE.SphereGeometry(0.036, 10, 8);
    const bowGeo = new THREE.TorusKnotGeometry(0.065, 0.024, 24, 6, 2, 3);
    for (let i = 1; i < 20; i++) {
      const pt = garlandCurve.getPointAt(i / 20);
      const bulb = new THREE.Mesh(bulbGeo, fairyBulbMat);
      bulb.position.set(pt.x, pt.y - 0.055, pt.z + 0.05);
      const bulbHalo = makeAlphaHaloMesh(0.26, i % 2 === 0 ? "#ffe39a" : "#ffba78", 0.3, i % 2);
      bulbHalo.position.set(pt.x, pt.y - 0.055, pt.z + 0.09);
      barnGroup.add(bulb, bulbHalo);
    }
    for (const u of [0.05, 0.28, 0.5, 0.72, 0.95]) {
      const pt = garlandCurve.getPointAt(u);
      const bow = new THREE.Mesh(bowGeo, ribbonRedMat);
      bow.position.set(pt.x, pt.y + 0.02, pt.z + 0.07);
      barnGroup.add(bow);
    }

    this.group.add(barnGroup);

    // 5. Stage-Left Etched-Ice Skating Pond + Continuous Split-Rail Wooden Safety Fence (D-7/D-8)
    const pondGroup = new THREE.Group();
    pondGroup.position.set(-5.35, -0.13, -0.35);
    const iceMat = new THREE.MeshStandardMaterial({
      ...(iceTex ? { map: iceTex } : {}),
      color: "#cde7f8",
      roughness: 0.14,
      metalness: 0.12,
    });
    const pondIce = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.03, 36), iceMat);
    pondIce.scale.set(1.25, 1, 0.88);
    pondIce.receiveShadow = true;
    pondGroup.add(pondIce);

    // Fluffy snow berm banking the pond edge
    for (let k = 0; k < 18; k++) {
      const ang = (k / 18) * Math.PI * 2;
      const berm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), snowDriftMat);
      berm.scale.set(1.3, 0.42, 1.1);
      berm.position.set(Math.cos(ang) * 2.05, 0.05, Math.sin(ang) * 1.45);
      berm.receiveShadow = true;
      pondGroup.add(berm);
    }
    this.group.add(pondGroup);

    const addSplitRailFence = (x: number, z: number, yaw: number) => {
      const f = new THREE.Group();
      f.position.set(x, -0.12, z);
      f.rotation.y = yaw;
      for (const px of [-0.68, 0.68]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.1), cedarTrimMat);
        post.position.set(px, 0.39, 0);
        post.castShadow = true;
        const postCap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), snowDriftMat);
        postCap.scale.set(1, 0.55, 1);
        postCap.position.set(px, 0.8, 0);
        f.add(post, postCap);
      }
      for (const ry of [0.3, 0.58]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.075, 0.048), cedarTrimMat);
        rail.position.set(0, ry, 0);
        rail.castShadow = true;
        f.add(rail);
      }
      this.group.add(f);
    };
    addSplitRailFence(-4.35, -1.65, 0.28);
    addSplitRailFence(-3.65, -0.35, 1.25);
    addSplitRailFence(4.45, -1.55, -0.28);

    // Warm Brass Post Lantern beside the porch & snowman
    const postLantern = new THREE.Group();
    postLantern.position.set(-3.48, 0.0, 1.12);
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 10), wroughtIronMat);
    lPost.position.y = 0.675;
    lPost.castShadow = true;
    const lGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), fairyBulbMat);
    lGlobe.position.y = 1.42;
    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 8), wroughtIronMat);
    lCap.position.y = 1.54;
    const lHalo = makeAlphaHaloMesh(0.68, "#ffd584", 0.34, 0);
    lHalo.position.set(0, 1.42, 0.12);
    postLantern.add(lPost, lGlobe, lCap, lHalo);
    const postPt = new THREE.PointLight("#ffbe66", 1.35, 5.5, 1.6);
    postPt.position.set(0, 1.42, 0);
    postLantern.add(postPt);
    this.warmLights.push(postPt);
    this.group.add(postLantern);

    // 6. Snow-Dusted Golden Hay Bales & Painted Wooden ABC / 123 Blocks on Stage-Right Porch Corner
    const hayMat = new THREE.MeshStandardMaterial({ color: "#dfb349", roughness: 0.92 });
    for (const [hx, hy, hz, ry] of [
      [3.02, 0.21, -1.35, -0.22],
      [-3.02, 0.21, -1.38, 0.18],
    ] as const) {
      const bale = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.42, 0.48), hayMat);
      bale.position.set(hx, hy, hz);
      bale.rotation.y = ry;
      bale.castShadow = true;
      bale.receiveShadow = true;
      const baleSnow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.46), snowDriftMat);
      baleSnow.position.set(hx, hy + 0.22, hz);
      baleSnow.rotation.y = ry;
      this.group.add(bale, baleSnow);
    }

    for (const [letter, bg, bx, by, bz, yaw] of [
      ["A", "#d94336", 2.95, 0.14, 0.88, -0.2],
      ["B", "#3182b8", 3.26, 0.14, 0.96, 0.24],
      ["C", "#389649", 3.1, 0.42, 0.92, -0.06],
    ] as const) {
      const bTex = makePaintedBlockTexture(letter, bg);
      if (bTex) this.textures.push(bTex);
      const blk = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.28, 0.28),
        new THREE.MeshStandardMaterial({ ...(bTex ? { map: bTex } : {}), color: bTex ? 0xffffff : bg, roughness: 0.55 }),
      );
      blk.position.set(bx, by, bz);
      blk.rotation.y = yaw;
      blk.castShadow = true;
      blk.receiveShadow = true;
      this.group.add(blk);
    }

    // 6b. Alpha-Matted `gflow` Winter Farm School Stage Props on Porch Wings (exact meter scale!)
    const addMattedPorchProp = (url: string, wM: number, hM: number, px: number, py: number, pz: number, yaw: number) => {
      const pTex = loadTex(url);
      const pMat = new THREE.MeshStandardMaterial({
        ...(pTex ? { map: pTex } : {}),
        color: pTex ? 0xffffff : 0xd9a75c,
        transparent: true,
        alphaTest: 0.08,
        roughness: 0.62,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), pMat);
      mesh.position.set(px, py + hM * 0.5, pz);
      mesh.rotation.y = yaw;
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    addMattedPorchProp("/cast/sets/winter-farm/props/music-stand.webp", 0.67, 1.10, -2.58, 0.0, 0.62, 0.24);
    addMattedPorchProp("/cast/sets/winter-farm/props/chalkboard-easel.webp", 0.79, 1.20, 2.52, 0.0, 0.42, -0.26);
    addMattedPorchProp("/cast/sets/winter-farm/props/cocoa-tray.webp", 0.43, 0.32, -2.96, 0.43, -1.32, 0.18);
    addMattedPorchProp("/cast/sets/winter-farm/props/school-bell.webp", 0.16, 0.28, 3.1, 0.56, 0.92, -0.12);

    // 7. Hero 3D Landmark Anchor (`chubby_snowman.glb`)
    for (const spec of WINTER_FARM_LANDMARKS) {
      const anchor = new THREE.Group();
      anchor.name = `landmark:${spec.id}`;
      anchor.position.set(spec.x, spec.y, spec.z);
      anchor.rotation.y = spec.rotY;
      this.landmarkAnchors.set(spec.id, anchor);
      this.group.add(anchor);
    }

    this.syncHeroLandmarks();
  }

  private syncHeroLandmarks(): void {
    if (typeof window === "undefined" || this.mountedLandmarks.size === WINTER_FARM_LANDMARKS.length) return;
    for (const spec of WINTER_FARM_LANDMARKS) {
      if (this.mountedLandmarks.has(spec.id) || hasGltfFailed(spec.url)) continue;
      const gltf = loadCachedGltf(spec.url);
      if (!gltf) continue;
      const anchor = this.landmarkAnchors.get(spec.id);
      if (!anchor) continue;

      const clone = gltf.scene.clone(true);
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const s = spec.targetHeight / Math.max(0.05, size.y);
        clone.scale.multiplyScalar(s);
        clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      }
      clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      anchor.add(clone);
      this.mountedLandmarks.add(spec.id);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  update(timeSec: number, voiceEnergy = 0, beat = 0): void {
    this.syncHeroLandmarks();
    const steppedT = Math.floor(timeSec * 12) / 12;
    const beatPulse0 = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);
    const beatPulse1 = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2 + Math.PI);
    const flicker = 1 + 0.04 * Math.sin(steppedT * 4.8) + voiceEnergy * 0.2 + beatPulse0 * 0.08;
    for (let i = 0; i < this.warmLights.length; i++) {
      this.warmLights[i]!.intensity = (i === 0 ? 1.85 : 1.35) * flicker;
    }
    for (let i = 0; i < this.beatHaloMats.length; i++) {
      const h = this.beatHaloMats[i]!;
      const bp = h.parity === 0 ? beatPulse0 : beatPulse1;
      h.mat.opacity = Math.min(0.88, h.baseOpacity * (0.72 + bp * 0.58 + voiceEnergy * 0.75));
    }
    if (this.weathervaneHub) {
      this.weathervaneHub.rotation.y = Math.sin(timeSec * 0.45) * 0.55;
    }
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometries.add(obj.geometry);
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        materials.add(m);
      }
    });
    this.group.removeFromParent();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
