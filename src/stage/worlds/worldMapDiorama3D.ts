/**
 * Interactive 3D Tabletop Architectural World Map Dioramas (`MAP-404` & `MAP-FARM`).
 *
 * Replaces flat vertical map boards with true horizontal playable 3D tabletop worlds:
 *  - `"s404-map"`: Studio 404 Roofless Shadowbox Diorama with heavy bevelled walnut walls
 *    tapering cleanly to a low 0.18m front apron threshold, flush hardwood/concrete studio floor
 *    (ZERO rugs), central main stage & upstage 6-CRT oak riser, instanced crimson auditorium
 *    seating, overhead Makers Bridge steel gantry with spotlights, Quiet Box foam booth,
 *    Control Booth with spinning tape reels, Club 404 Edison festoon bulbs, Spark Pit emerald
 *    oscilloscope, and Deep Stacks archive racks & brass pneumatic tubes.
 *  - `"farm-map"`: Old MacDonald Felted Tabletop Campus with bevelled oak trim, sky-blue stitched
 *    felt north backdrop with clouds & golden sun, glossy icy-blue Duck Pond & arched cedar
 *    footbridge, instanced felt evergreen pines & white-birch groves, split-rail cedar corrals,
 *    asynchronous Meshopt-decoded GLB landmarks behind walkable zones, and a procedural Hilltop
 *    Bell Pavilion with animated bell sway.
 *
 * Every floor-level architectural obstacle is placed outside the 0.85m walkable beacon circles
 * defined in `src/stage/mapLocations.ts`.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { attachInkEdges, INK_CHARCOAL_NUM } from "../papercraft/cardstockInkEdge.ts";
import { getSharedPaperGrainTexture } from "../papercraft/cutoutExtruder.ts";

export type WorldMapDioramaKind = "s404-map" | "farm-map";

interface BeaconPoint {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

/**
 * Exact portal coordinates from `src/stage/mapLocations.ts` (`s404-habitat-map` & `farm-world-map`).
 * Used to validate that floor-level 3D obstacles preserve >= 0.85m walkable beacon clearance.
 */
const S404_BEACON_POINTS: readonly BeaconPoint[] = [
  { id: "loc-01", x: 0.0, z: -0.34 },
  { id: "loc-02", x: -3.96, z: 0.67 },
  { id: "loc-03", x: 0.0, z: -2.02 },
  { id: "loc-04", x: 4.08, z: 2.02 },
  { id: "loc-05", x: 0.0, z: 3.02 },
  { id: "loc-07", x: 4.08, z: -1.26 },
  { id: "loc-08", x: 4.32, z: 1.18 },
  { id: "loc-09", x: -3.96, z: -2.18 },
  { id: "loc-10", x: 3.96, z: -2.6 },
  { id: "loc-11", x: -0.12, z: -2.86 },
  { id: "loc-11-ref", x: -0.12, z: -3.35 },
  { id: "playroom", x: -5.2, z: 3.8 },
  { id: "storybook", x: -2.8, z: 4.0 },
  { id: "cosmic", x: 2.8, z: 4.0 },
  { id: "canopy", x: 4.4, z: 3.9 },
  { id: "farm-hub", x: 5.6, z: 3.7 },
];

const FARM_BEACON_POINTS: readonly BeaconPoint[] = [
  { id: "01", x: -4.51, z: -2.1 },
  { id: "02", x: -0.49, z: -1.34 },
  { id: "03", x: 4.15, z: -0.92 },
  { id: "05", x: 1.59, z: -1.01 },
  { id: "06", x: 3.05, z: -2.86 },
  { id: "08", x: 5.12, z: -1.18 },
  { id: "10", x: -2.07, z: 0.34 },
  { id: "14", x: -3.17, z: 2.86 },
  { id: "15", x: 0.12, z: 2.27 },
  { id: "16", x: 4.03, z: 2.44 },
  { id: "caravan", x: -4.8, z: 3.8 },
  { id: "s404-hub", x: 5.4, z: 3.8 },
];

const BEACON_CLEARANCE_RADIUS = 0.85;

function isPointClearOfBeacons(
  x: number,
  z: number,
  margin: number,
  beacons: readonly BeaconPoint[],
): boolean {
  const minDist = BEACON_CLEARANCE_RADIUS + margin;
  const minDistSq = minDist * minDist;
  for (const b of beacons) {
    const dx = x - b.x;
    const dz = z - b.z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}

interface FarmGlbLandmarkSpec {
  readonly id: string;
  readonly url: string;
  readonly x: number;
  readonly z: number;
  readonly targetHeight: number;
  readonly rotY: number;
}

const FARM_GLB_LANDMARKS: readonly FarmGlbLandmarkSpec[] = [
  { id: "log-farmhouse", url: "/worlds/winter-farm/log_farmhouse.glb", x: -4.65, z: -3.5, targetHeight: 1.18, rotY: 0.16 },
  { id: "main-red-barn", url: "/worlds/winter-farm/main_red_barn_silo.glb", x: -0.55, z: -3.0, targetHeight: 1.38, rotY: 0.12 },
  { id: "farm-school-barn", url: "/worlds/winter-farm/farm_school_barn.glb", x: -2.35, z: -1.15, targetHeight: 1.18, rotY: 0.14 },
  { id: "gingerbread-cottage", url: "/worlds/winter-farm/gingerbread_cottage.glb", x: 5.35, z: -2.6, targetHeight: 1.08, rotY: -0.24 },
  { id: "garlanded-stable", url: "/worlds/winter-farm/garlanded_stable.glb", x: 4.25, z: 0.98, targetHeight: 1.14, rotY: -0.22 },
  { id: "pig-shelter", url: "/worlds/winter-farm/pig_shelter.glb", x: 0.15, z: 0.92, targetHeight: 0.78, rotY: 0.08 },
  { id: "chubby-snowman", url: "/worlds/winter-farm/chubby_snowman.glb", x: 2.72, z: -0.45, targetHeight: 0.72, rotY: -0.3 },
];

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const texKeys = [
    "map",
    "normalMap",
    "roughnessMap",
    "metalnessMap",
    "bumpMap",
    "emissiveMap",
    "alphaMap",
    "aoMap",
  ] as const;

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      if (obj.geometry && !obj.geometry.userData?.sharedGeometry) {
        geos.add(obj.geometry);
      }
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const k of texKeys) {
          const t = rec[k];
          if (t instanceof THREE.Texture) texs.add(t);
        }
      }
    }
  });

  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of texs) t.dispose();
}

export class WorldMapDiorama3D {
  readonly group = new THREE.Group();

  private readonly ownedGeos = new Set<THREE.BufferGeometry>();
  private readonly ownedMats = new Set<THREE.Material>();
  private readonly ownedTexs = new Set<THREE.Texture>();
  private readonly gltfRoots: THREE.Object3D[] = [];

  private readonly tapeReels: THREE.Object3D[] = [];
  private readonly edisonMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly crtScreens: { readonly mat: THREE.MeshBasicMaterial; readonly baseColor: THREE.Color }[] = [];
  private readonly spotBeamMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly animatedLights: { readonly light: THREE.PointLight; readonly base: number; readonly phase: number }[] = [];
  private scopeWaveMesh: THREE.Mesh | null = null;
  private onAirMaterial: THREE.MeshBasicMaterial | null = null;
  private bellPivot: THREE.Group | null = null;
  private pondWaterMaterial: THREE.MeshPhysicalMaterial | null = null;
  private sunGlowMaterial: THREE.MeshBasicMaterial | null = null;

  private disposed = false;

  constructor(readonly kind: WorldMapDioramaKind) {
    this.group.name = `WorldMapDiorama3D:${kind}`;
    if (kind === "s404-map") {
      this.buildStudio404Diorama();
    } else {
      this.buildFarmDiorama();
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeos.add(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMats.add(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.ownedTexs.add(tex);
    return tex;
  }

  private addInkOutline<T extends THREE.Mesh>(mesh: T, thresholdAngle = 24, opacity = 0.82): T {
    attachInkEdges(mesh, { color: INK_CHARCOAL_NUM, thresholdAngle, opacity });
    return mesh;
  }

  private addFoldedCardstockCurtain(
    x: number,
    zStart: number,
    zEnd: number,
    height: number,
    mat: THREE.Material,
  ): void {
    const span = Math.abs(zEnd - zStart);
    const pleats = Math.max(4, Math.round(span / 0.24));
    const stepZ = (zEnd - zStart) / pleats;
    const pleatGeo = this.trackGeo(new THREE.BoxGeometry(0.036, height, Math.abs(stepZ) * 1.28));
    for (let i = 0; i < pleats; i++) {
      const panel = new THREE.Mesh(pleatGeo, mat);
      const cz = zStart + (i + 0.5) * stepZ;
      const tilt = i % 2 === 0 ? 0.48 : -0.48;
      panel.position.set(x + (i % 2 === 0 ? 0.05 : -0.05), height * 0.5, cz);
      panel.rotation.y = tilt;
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.addInkOutline(panel, 28, 0.78);
      this.group.add(panel);
    }
  }

  private createCanvasTexture(
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    options?: { readonly repeatX?: number; readonly repeatY?: number; readonly srgb?: boolean },
  ): THREE.CanvasTexture | null {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    draw(ctx, width, height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = options?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (options?.repeatX || options?.repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.needsUpdate = true;
    return this.trackTex(tex);
  }

  private loadTextureIntoMaterial(url: string, targetMat: THREE.MeshStandardMaterial): void {
    if (typeof window === "undefined") return;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        this.trackTex(tex);
        targetMat.map = tex;
        targetMat.color.setHex(0xffffff);
        targetMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Fallback procedural canvas texture stays active if the optional WebP plate is absent.
      },
    );
  }

  private makeWoodGrainTexture(baseHex: string, grainHex: string, plankCount: number): THREE.CanvasTexture | null {
    return this.createCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        const rand = seededRng(40412);
        const plankH = h / plankCount;
        for (let i = 0; i < plankCount; i++) {
          const y0 = i * plankH;
          const tint = (rand() - 0.5) * 0.08;
          ctx.fillStyle = tint > 0 ? `rgba(255,235,205,${tint.toFixed(3)})` : `rgba(12,6,2,${(-tint).toFixed(3)})`;
          ctx.fillRect(0, y0, w, plankH);

          ctx.strokeStyle = grainHex;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, y0);
          ctx.lineTo(w, y0);
          ctx.stroke();

          for (let g = 0; g < 18; g++) {
            const gy = y0 + rand() * plankH;
            ctx.strokeStyle = g % 2 === 0 ? "rgba(255,220,180,0.06)" : "rgba(15,8,4,0.12)";
            ctx.lineWidth = 1 + rand() * 1.4;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 5, w * 0.66, gy + (rand() - 0.5) * 5, w, gy);
            ctx.stroke();
          }
        }
      },
      { repeatX: 2, repeatY: 2 },
    );
  }

  private makeFeltTexture(baseHex: string, fiberLight: string, fiberDark: string): THREE.CanvasTexture | null {
    return this.createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        const rand = seededRng(77119);
        for (let i = 0; i < 1400; i++) {
          const x = rand() * w;
          const y = rand() * h;
          const a = rand() * Math.PI * 2;
          const len = 3 + rand() * 5;
          ctx.strokeStyle = i % 2 === 0 ? fiberLight : fiberDark;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
          ctx.stroke();
        }
      },
      { repeatX: 3, repeatY: 3 },
    );
  }

  private createSoftRadialGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture | null {
    return this.createCanvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.49);
      g.addColorStop(0, innerRgba);
      g.addColorStop(0.45, innerRgba.replace(/[\d.]+\)$/, "0.35)"));
      g.addColorStop(1, outerRgba);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
  }

  // =========================================================================
  // STUDIO 404 ROOFLESS SHADOWBOX DIORAMA (`s404-map`)
  // =========================================================================

  private buildStudio404Diorama(): void {
    const walnutTex = this.makeWoodGrainTexture("#4c3222", "rgba(20, 10, 5, 0.55)", 6);
    const oakTex = this.makeWoodGrainTexture("#7b5538", "rgba(38, 22, 12, 0.45)", 8);
    const paperGrain = getSharedPaperGrainTexture(256);

    // Dead-matte cardstock & brushed-matte painted timber contract (`look.md` Law 2: roughness 1.0, metalness 0.0)
    const walnutMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#573927",
        ...(walnutTex ? { map: walnutTex } : {}),
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.011 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    const darkWalnutTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#3a2417",
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.01 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    const oakMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#8a603f",
        ...(oakTex ? { map: oakTex } : {}),
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.011 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#585f69",
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.009 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    const darkSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#282c33",
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.01 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#c99b49",
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.009 } : {}),
        roughness: 0.94,
        metalness: 0.0,
      }),
    );
    const crimsonVelvetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#7a232a",
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.012 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );

    // 1. Solid walnut tabletop base plinth + horizontal playable studio floor (ZERO rugs!)
    const plinthGeo = this.trackGeo(new RoundedBoxGeometry(14.3, 0.24, 10.35, 3, 0.04));
    const plinth = this.addInkOutline(new THREE.Mesh(plinthGeo, darkWalnutTrimMat), 26, 0.72);
    plinth.position.set(0, -0.122, -0.04);
    plinth.receiveShadow = true;
    this.group.add(plinth);

    const floorFallbackTex = this.createCanvasTexture(1024, 768, (ctx, w, h) => {
      // Base scarred dark hardwood wings
      ctx.fillStyle = "#3c2a1e";
      ctx.fillRect(0, 0, w, h);
      const rand = seededRng(40499);
      const plankH = 24;
      for (let py = 0; py < h; py += plankH) {
        const shade = (rand() - 0.5) * 16;
        ctx.fillStyle = `rgb(${60 + shade}, ${42 + shade * 0.7}, ${30 + shade * 0.5})`;
        ctx.fillRect(0, py, w, plankH - 1);
        ctx.fillStyle = "rgba(18, 10, 5, 0.55)";
        ctx.fillRect(0, py + plankH - 1, w, 1.5);
      }

      // Central painted slate-concrete stage deck (matches Map_v3_Var1_RooflessDioramaHabitat_REC.jpg)
      const stageX = w * 0.26;
      const stageW = w * 0.48;
      const stageY = h * 0.08;
      const stageH = h * 0.68;
      ctx.fillStyle = "#2b323a";
      ctx.fillRect(stageX, stageY, stageW, stageH);

      // Subtle concrete speckle + brass threshold strip
      for (let i = 0; i < 1800; i++) {
        const sx = stageX + rand() * stageW;
        const sy = stageY + rand() * stageH;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.08)";
        ctx.fillRect(sx, sy, 2.2, 2.2);
      }
      ctx.strokeStyle = "#b8904a";
      ctx.lineWidth = 5;
      ctx.strokeRect(stageX + 2, stageY + 2, stageW - 4, stageH - 4);

      // Yellow gaffer spike tape marks on center stage
      ctx.fillStyle = "#e8c44a";
      for (const [gx, gy] of [
        [0.34, 0.25],
        [0.66, 0.25],
        [0.34, 0.58],
        [0.66, 0.58],
        [0.5, 0.44],
      ] as const) {
        const cx = w * gx;
        const cy = h * gy;
        ctx.fillRect(cx - 12, cy - 2, 24, 4);
        ctx.fillRect(cx - 2, cy - 12, 4, 24);
      }
    });

    const studioFloorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        ...(floorFallbackTex ? { map: floorFallbackTex } : { color: "#3b2c22" }),
        ...(paperGrain ? { bumpMap: paperGrain, bumpScale: 0.008 } : {}),
        roughness: 1.0,
        metalness: 0.0,
      }),
    );
    this.loadTextureIntoMaterial("/cast/sets/bible-worlds/s404-tabletop-floor.webp", studioFloorMat);

    const floorGeo = this.trackGeo(new THREE.PlaneGeometry(13.6, 9.4));
    const floorMesh = new THREE.Mesh(floorGeo, studioFloorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, 0.002, -0.18);
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);

    // 2. Heavy bevelled stained-walnut outer shadowbox walls (x = ±6.95, z = -5.1..+4.6 tapering to 0.18m front apron)
    this.buildS404ShadowboxWalls(walnutMat, darkWalnutTrimMat, brassMat);

    // 3. Central Main Stage flush slate deck trim + gaffer spike accents & Upstage Oak Riser + 6-CRT Wall (LOC-01 / LOC-03)
    this.buildS404MainStageAndCrtWall(oakMat, steelMat, darkSteelMat, brassMat);

    // 4. LOC-11 Deep Stacks archive shelving & brass pneumatic tubes (north wings flanking CRT wall)
    this.buildS404DeepStacks(walnutMat, darkSteelMat, brassMat);

    // 5. LOC-05 Two InstancedMesh rows of crimson theater seats + South Auditorium Doors
    this.buildS404AuditoriumSeatingAndDoors(crimsonVelvetMat, walnutMat, darkWalnutTrimMat, brassMat);

    // 6. LOC-09 Quiet Box acoustic wedge-foam booth (NW corner)
    this.buildS404QuietBox(darkSteelMat);

    // 7. LOC-02 Control Booth raised deck, studio glass wall, mixing console & spinning tape reels (West wing)
    this.buildS404ControlBooth(walnutMat, oakMat, darkSteelMat, steelMat, brassMat);

    // 8. LOC-10 Makers Bridge overhead truss catwalk (y = 1.58m) + dual spotlight cans & volumetric cones
    this.buildS404MakersBridge(steelMat, darkSteelMat, brassMat);

    // 9. LOC-07 Club 404 road cases, club chairs & beat-pulsing Edison bulb string (NE/East wing)
    this.buildS404Club404(darkSteelMat, steelMat, brassMat, crimsonVelvetMat);

    // 10. LOC-08 Spark Pit emerald oscilloscope & LOC-04 Caretaker Workbench + AV cart (SE/East wing)
    this.buildS404SparkPitAndWorkbench(oakMat, darkSteelMat, steelMat, brassMat);
  }

  private buildS404ShadowboxWalls(
    walnutMat: THREE.Material,
    trimMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // North rear wall (full 1.6m height along z = -5.1)
    const northWallGeo = this.trackGeo(new RoundedBoxGeometry(14.18, 1.6, 0.28, 3, 0.03));
    const northWall = this.addInkOutline(new THREE.Mesh(northWallGeo, walnutMat), 24, 0.78);
    northWall.position.set(0, 0.8, -5.1);
    northWall.castShadow = true;
    northWall.receiveShadow = true;
    this.group.add(northWall);

    const northCapGeo = this.trackGeo(new RoundedBoxGeometry(14.3, 0.09, 0.36, 3, 0.025));
    const northCap = this.addInkOutline(new THREE.Mesh(northCapGeo, trimMat), 24, 0.8);
    northCap.position.set(0, 1.62, -5.1);
    northCap.castShadow = true;
    this.group.add(northCap);

    // Tapered West & East shadowbox side walls: 1.6m tall at z = -5.1, sweeping cleanly down to 0.18m at z = +5.0
    const sideProfile = new THREE.Shape();
    sideProfile.moveTo(-5.1, 0);
    sideProfile.lineTo(5.0, 0);
    sideProfile.lineTo(5.0, 0.18);
    sideProfile.lineTo(4.6, 0.22);
    sideProfile.lineTo(-1.75, 1.58);
    sideProfile.lineTo(-5.1, 1.6);
    sideProfile.closePath();

    const sideWallGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(sideProfile, {
        depth: 0.26,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      }),
    );
    // Rotate so Shape X (+Z world) runs along Z and Shape Y (+Y world) stays up:
    // After rotation.y = -Math.PI/2: local X -> +Z, local Z -> -X
    sideWallGeo.rotateY(-Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const wall = this.addInkOutline(new THREE.Mesh(sideWallGeo, walnutMat), 22, 0.78);
      wall.position.set(side * 6.95 + 0.13, 0, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);
    }

    // Instanced vertical inner framing studs inside North, West & East walls (matching shadowbox carpentry)
    const studGeo = this.trackGeo(new RoundedBoxGeometry(0.08, 1.48, 0.08, 2, 0.015));
    const studPlacements: { x: number; y: number; z: number; sy: number }[] = [];
    for (let x = -6.0; x <= 6.0; x += 1.5) {
      studPlacements.push({ x, y: 0.78, z: -4.93, sy: 1.0 });
    }
    for (const side of [-1, 1] as const) {
      for (const z of [-4.1, -2.9, -1.7, -0.5, 0.7, 1.9, 3.1]) {
        const wallH = z <= -1.75 ? 1.58 : Math.max(0.24, 1.58 - ((z + 1.75) / 6.35) * 1.35);
        studPlacements.push({ x: side * 6.79, y: wallH * 0.48, z, sy: (wallH * 0.92) / 1.48 });
      }
    }
    const studInst = new THREE.InstancedMesh(studGeo, trimMat, studPlacements.length);
    studInst.castShadow = true;
    studInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    studPlacements.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, p.sy, 1);
      dummy.updateMatrix();
      studInst.setMatrixAt(i, dummy.matrix);
    });
    studInst.instanceMatrix.needsUpdate = true;
    this.group.add(studInst);

    // Low 0.18m front apron threshold on +Z (keeps grounded & overview camera sightlines completely open)
    const frontApronGeo = this.trackGeo(new RoundedBoxGeometry(14.16, 0.18, 0.24, 3, 0.025));
    const frontApron = this.addInkOutline(new THREE.Mesh(frontApronGeo, trimMat), 24, 0.78);
    frontApron.position.set(0, 0.09, 5.0);
    frontApron.castShadow = true;
    frontApron.receiveShadow = true;
    this.group.add(frontApron);

    // Subtle brass corner brackets on the front apron
    const bracketGeo = this.trackGeo(new RoundedBoxGeometry(0.16, 0.2, 0.28, 2, 0.015));
    for (const sx of [-6.95, 6.95]) {
      const b = new THREE.Mesh(bracketGeo, brassMat);
      b.position.set(sx, 0.1, 5.0);
      this.group.add(b);
    }
  }

  private buildS404MainStageAndCrtWall(
    oakMat: THREE.Material,
    steelMat: THREE.Material,
    darkSteelMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // Flush inlaid stage perimeter brass curb (0.008m tall so walking across LOC-01 & LOC-03 is unimpeded)
    const curbMat = brassMat;
    const railHGeo = this.trackGeo(new THREE.BoxGeometry(4.7, 0.012, 0.045));
    const railVGeo = this.trackGeo(new THREE.BoxGeometry(0.045, 0.012, 3.6));
    for (const rz of [-3.65, 1.35]) {
      const r = new THREE.Mesh(railHGeo, curbMat);
      r.position.set(0, 0.007, rz);
      this.group.add(r);
    }
    for (const rx of [-2.35, 2.35]) {
      const r = new THREE.Mesh(railVGeo, curbMat);
      r.position.set(rx, 0.007, -1.15);
      this.group.add(r);
    }

    // Yellow gaffer spike tape L-marks around Main Stage (flush floor decals)
    const gafferMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#ebcb4e", roughness: 0.65 }));
    const tapeGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.004, 0.032));
    const tapeMarks: [number, number, number][] = [
      [-1.35, -1.45, 0],
      [-1.42, -1.38, Math.PI / 2],
      [1.35, -1.45, 0],
      [1.42, -1.38, Math.PI / 2],
      [-1.35, 0.65, 0],
      [-1.42, 0.58, Math.PI / 2],
      [1.35, 0.65, 0],
      [1.42, 0.58, Math.PI / 2],
    ];
    const tapeInst = new THREE.InstancedMesh(tapeGeo, gafferMat, tapeMarks.length);
    const dummy = new THREE.Object3D();
    tapeMarks.forEach(([tx, tz, ry], i) => {
      dummy.position.set(tx, 0.005, tz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tapeInst.setMatrixAt(i, dummy.matrix);
    });
    tapeInst.instanceMatrix.needsUpdate = true;
    this.group.add(tapeInst);

    // Upstage Oak Riser + 6-CRT glow wall tucked cleanly behind LOC-11 (-0.12, -3.35) at z = -4.60
    const riserGeo = this.trackGeo(new RoundedBoxGeometry(3.35, 0.22, 0.62, 3, 0.025));
    const riser = this.addInkOutline(new THREE.Mesh(riserGeo, oakMat), 24, 0.8);
    riser.position.set(0, 0.11, -4.6);
    riser.castShadow = true;
    riser.receiveShadow = true;
    this.group.add(riser);

    // Steel 6-CRT monitor rack cabinet sitting on top of the upstage oak riser
    const rackGeo = this.trackGeo(new RoundedBoxGeometry(2.96, 1.06, 0.44, 2, 0.02));
    const rack = this.addInkOutline(new THREE.Mesh(rackGeo, darkSteelMat), 24, 0.82);
    rack.position.set(0, 0.75, -4.66);
    rack.castShadow = true;
    rack.receiveShadow = true;
    this.group.add(rack);

    // 6 glowing CRT screens (2 rows x 3 columns) with beveled steel monitor bezels
    const bezelGeo = this.trackGeo(new RoundedBoxGeometry(0.84, 0.44, 0.08, 2, 0.015));
    const screenGeo = this.trackGeo(new THREE.PlaneGeometry(0.68, 0.32));
    const screenColors = ["#68f0e4", "#ffd28a", "#68f0e4", "#72f592", "#68f0e4", "#ffbe6b"];

    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const idx = row * 3 + col;
        const cx = (col - 1) * 0.94;
        const cy = 0.52 + row * 0.48;
        const cz = -4.43;

        const bezel = this.addInkOutline(new THREE.Mesh(bezelGeo, steelMat), 24, 0.75);
        bezel.position.set(cx, cy, cz);
        this.group.add(bezel);

        const baseColor = new THREE.Color(screenColors[idx]);
        const sMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: baseColor,
            toneMapped: false,
          }),
        );
        this.crtScreens.push({ mat: sMat, baseColor });
        const screen = new THREE.Mesh(screenGeo, sMat);
        screen.position.set(cx, cy, cz + 0.044);
        this.group.add(screen);
      }
    }

    // Subtle phosphor spill light illuminating the upstage oak riser
    const crtLight = new THREE.PointLight("#68f0e4", 0.95, 4.2, 1.8);
    crtLight.position.set(0, 0.95, -4.05);
    this.animatedLights.push({ light: crtLight, base: 0.95, phase: 0.4 });
    this.group.add(crtLight);
  }

  private buildS404DeepStacks(
    walnutMat: THREE.Material,
    darkSteelMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // Two flanking archive bays on North wall (x = -2.58 and x = +2.58, z = -4.62) clear of all beacons
    const shelfUnitGeo = this.trackGeo(new RoundedBoxGeometry(1.12, 1.38, 0.46, 2, 0.018));
    const shelfBoardGeo = this.trackGeo(new THREE.BoxGeometry(1.04, 0.035, 0.42));
    const tapeGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.16, 0.11));
    const tubeGeo = this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 1.48, 14));
    const flangeGeo = this.trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.045, 14));

    const tapeColors = [
      new THREE.Color("#2b4257"),
      new THREE.Color("#8a4b2a"),
      new THREE.Color("#3c5c44"),
      new THREE.Color("#6e5332"),
    ];

    const tapeMatrices: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const dummy = new THREE.Object3D();
    const rand = seededRng(11404);

    for (const side of [-1, 1] as const) {
      const bx = side * 2.58;
      const bz = -4.64;

      const frame = this.addInkOutline(new THREE.Mesh(shelfUnitGeo, darkSteelMat), 24, 0.8);
      frame.position.set(bx, 0.69, bz);
      frame.castShadow = true;
      frame.receiveShadow = true;
      this.group.add(frame);

      for (const sy of [0.24, 0.58, 0.92, 1.24]) {
        const board = new THREE.Mesh(shelfBoardGeo, walnutMat);
        board.position.set(bx, sy, bz + 0.02);
        this.group.add(board);

        for (let tx = -0.44; tx <= 0.44; tx += 0.075) {
          if (rand() < 0.16) continue;
          dummy.position.set(bx + tx, sy + 0.095, bz + 0.12);
          dummy.rotation.set(0, (rand() - 0.5) * 0.12, 0);
          dummy.scale.set(1, 0.85 + rand() * 0.28, 1);
          dummy.updateMatrix();
          tapeMatrices.push({
            m: dummy.matrix.clone(),
            c: tapeColors[Math.floor(rand() * tapeColors.length)]!,
          });
        }
      }

      // Twin oxidized brass pneumatic dispatch tubes beside each stack bay
      for (const ox of [-0.68, 0.68]) {
        const tube = new THREE.Mesh(tubeGeo, brassMat);
        tube.position.set(bx + ox, 0.74, bz + 0.06);
        tube.castShadow = true;
        this.group.add(tube);

        for (const fy of [0.18, 0.78, 1.38]) {
          const flange = new THREE.Mesh(flangeGeo, darkSteelMat);
          flange.position.set(bx + ox, fy, bz + 0.06);
          this.group.add(flange);
        }
      }
    }

    if (tapeMatrices.length > 0) {
      const tapeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75 }));
      const tapeInst = new THREE.InstancedMesh(tapeGeo, tapeMat, tapeMatrices.length);
      tapeMatrices.forEach((entry, i) => {
        tapeInst.setMatrixAt(i, entry.m);
        tapeInst.setColorAt(i, entry.c);
      });
      tapeInst.instanceMatrix.needsUpdate = true;
      if (tapeInst.instanceColor) tapeInst.instanceColor.needsUpdate = true;
      this.group.add(tapeInst);
    }
  }

  private buildS404AuditoriumSeatingAndDoors(
    crimsonVelvetMat: THREE.Material,
    walnutMat: THREE.Material,
    trimMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // Two InstancedMesh rows of crimson theater seats flanking the LOC-05 aisle (|x| >= 1.12 -> >1.05m from (0, 3.02))
    const cushionGeo = this.trackGeo(new RoundedBoxGeometry(0.32, 0.11, 0.3, 2, 0.025));
    const backGeo = this.trackGeo(new RoundedBoxGeometry(0.32, 0.34, 0.08, 2, 0.025));
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.22, 0.24));

    const seatCoords: { x: number; z: number }[] = [];
    for (const rz of [2.42, 3.06]) {
      for (const sx of [-2.26, -1.9, -1.54, -1.18, 1.18, 1.54, 1.9, 2.26]) {
        seatCoords.push({ x: sx, z: rz });
      }
    }

    const cushionInst = new THREE.InstancedMesh(cushionGeo, crimsonVelvetMat, seatCoords.length);
    const backInst = new THREE.InstancedMesh(backGeo, crimsonVelvetMat, seatCoords.length);
    const legInst = new THREE.InstancedMesh(legGeo, trimMat, seatCoords.length);
    cushionInst.castShadow = true;
    backInst.castShadow = true;
    cushionInst.receiveShadow = true;
    backInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    seatCoords.forEach((s, i) => {
      dummy.position.set(s.x, 0.2, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cushionInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.37, s.z + 0.12);
      dummy.rotation.set(0.1, 0, 0);
      dummy.updateMatrix();
      backInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 0.11, s.z + 0.02);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      legInst.setMatrixAt(i, dummy.matrix);
    });
    cushionInst.instanceMatrix.needsUpdate = true;
    backInst.instanceMatrix.needsUpdate = true;
    legInst.instanceMatrix.needsUpdate = true;
    this.group.add(cushionInst, backInst, legInst);

    // Low carved Auditorium Double Doors integrated into the 0.18m south apron at x = 0, z = +5.0
    const doorFrameGeo = this.trackGeo(new RoundedBoxGeometry(1.56, 0.21, 0.28, 2, 0.02));
    const doorFrame = this.addInkOutline(new THREE.Mesh(doorFrameGeo, walnutMat), 24, 0.82);
    doorFrame.position.set(0, 0.105, 5.0);
    this.group.add(doorFrame);

    const doorLeafGeo = this.trackGeo(new RoundedBoxGeometry(0.66, 0.17, 0.05, 2, 0.01));
    for (const side of [-1, 1] as const) {
      const leaf = this.addInkOutline(new THREE.Mesh(doorLeafGeo, trimMat), 24, 0.82);
      leaf.position.set(side * 0.36, 0.1, 4.88);
      this.group.add(leaf);
    }

    const sillGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#ffd87a", toneMapped: false }));
    const sillCrack = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.36, 0.04)), sillGlowMat);
    sillCrack.rotation.x = -Math.PI / 2;
    sillCrack.position.set(0, 0.008, 4.84);
    this.group.add(sillCrack);

    const brassPushGeo = this.trackGeo(new THREE.BoxGeometry(0.42, 0.024, 0.03));
    for (const side of [-1, 1] as const) {
      const bar = new THREE.Mesh(brassPushGeo, brassMat);
      bar.position.set(side * 0.36, 0.11, 4.85);
      this.group.add(bar);
    }
  }

  private buildS404QuietBox(darkSteelMat: THREE.Material): void {
    // NW corner isolation booth: x = [-6.68, -4.92], z = [-4.92, -3.32] -> >= 1.4m from LOC-09 (-3.96, -2.18)
    const navyQuiltMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#22344d",
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    const charcoalFoamMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#23262b",
        roughness: 0.96,
        metalness: 0.02,
      }),
    );

    const cx = -5.8;
    const cz = -4.12;
    const w = 1.72;
    const d = 1.56;
    const h = 1.24;

    // Thick quilted acoustic walls (North, West, East — open South doorway facing LOC-09)
    const backWall = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(w, h, 0.16, 2, 0.03)), navyQuiltMat), 24, 0.8);
    backWall.position.set(cx, h * 0.5, cz - d * 0.5 + 0.08);
    backWall.castShadow = true;
    backWall.receiveShadow = true;

    const westWall = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.16, h, d, 2, 0.03)), navyQuiltMat), 24, 0.8);
    westWall.position.set(cx - w * 0.5 + 0.08, h * 0.5, cz);
    westWall.castShadow = true;
    westWall.receiveShadow = true;

    const eastWall = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.16, h, d, 2, 0.03)), navyQuiltMat), 24, 0.8);
    eastWall.position.set(cx + w * 0.5 - 0.08, h * 0.5, cz);
    eastWall.castShadow = true;
    eastWall.receiveShadow = true;

    // Steel rim frame around top opening
    const rimGeo = this.trackGeo(new THREE.BoxGeometry(w + 0.08, 0.05, 0.08));
    const frontHeader = this.addInkOutline(new THREE.Mesh(rimGeo, darkSteelMat), 24, 0.8);
    frontHeader.position.set(cx, h, cz + d * 0.5 - 0.04);
    this.group.add(backWall, westWall, eastWall, frontHeader);

    // Instanced acoustic wedge foam rows lining the inside walls
    const wedgeGeo = this.trackGeo(new THREE.ConeGeometry(0.055, 0.09, 4));
    const wedgePositions: { x: number; y: number; z: number; rx: number; rz: number }[] = [];
    for (let wy = 0.2; wy <= 1.05; wy += 0.17) {
      for (let wx = cx - 0.62; wx <= cx + 0.62; wx += 0.155) {
        wedgePositions.push({ x: wx, y: wy, z: cz - d * 0.5 + 0.18, rx: Math.PI / 2, rz: 0 });
      }
      for (let wz = cz - 0.52; wz <= cz + 0.52; wz += 0.17) {
        wedgePositions.push({ x: cx - w * 0.5 + 0.18, y: wy, z: wz, rx: 0, rz: -Math.PI / 2 });
        wedgePositions.push({ x: cx + w * 0.5 - 0.18, y: wy, z: wz, rx: 0, rz: Math.PI / 2 });
      }
    }
    const wedgeInst = new THREE.InstancedMesh(wedgeGeo, charcoalFoamMat, wedgePositions.length);
    const dummy = new THREE.Object3D();
    wedgePositions.forEach((wp, i) => {
      dummy.position.set(wp.x, wp.y, wp.z);
      dummy.rotation.set(wp.rx, 0, wp.rz);
      dummy.updateMatrix();
      wedgeInst.setMatrixAt(i, dummy.matrix);
    });
    wedgeInst.instanceMatrix.needsUpdate = true;
    this.group.add(wedgeInst);

    // Warm talkback sconce inside the Quiet Box
    const lampMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#8cb4ff", toneMapped: false }));
    const lamp = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.055, 10, 8)), lampMat);
    lamp.position.set(cx, 0.96, cz - d * 0.5 + 0.24);
    const quietPt = new THREE.PointLight("#8cb4ff", 0.7, 3.0, 1.8);
    quietPt.position.set(cx, 0.9, cz - 0.15);
    this.animatedLights.push({ light: quietPt, base: 0.7, phase: 1.2 });
    this.group.add(lamp, quietPt);
  }

  private buildS404ControlBooth(
    walnutMat: THREE.Material,
    oakMat: THREE.Material,
    darkSteelMat: THREE.Material,
    steelMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // Raised Control Booth deck along West wall: x = [-6.78, -5.18], z = [-1.05, +2.35] -> >1.2m from LOC-02 (-3.96, +0.67)
    const deckGeo = this.trackGeo(new RoundedBoxGeometry(1.62, 0.22, 3.4, 2, 0.02));
    const deck = this.addInkOutline(new THREE.Mesh(deckGeo, oakMat), 24, 0.8);
    deck.position.set(-5.98, 0.11, 0.65);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);

    // Partition matte cardstock glass frame wall along x = -2.65
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#b8d6e8",
        transparent: true,
        opacity: 0.22,
        roughness: 0.9,
        metalness: 0.0,
        depthWrite: false,
      }),
    );

    const buildWindowSegment = (cz: number, len: number) => {
      const kneeWall = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.14, 0.42, len, 2, 0.015)), walnutMat), 24, 0.8);
      kneeWall.position.set(-2.65, 0.21, cz);
      kneeWall.castShadow = true;

      const topFrame = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.14, 0.08, len, 2, 0.01)), walnutMat), 24, 0.8);
      topFrame.position.set(-2.65, 1.06, cz);

      const pane = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.56, len - 0.1)), glassMat);
      pane.position.set(-2.65, 0.74, cz);
      this.group.add(kneeWall, topFrame, pane);
    };

    buildWindowSegment(-0.62, 0.92);
    buildWindowSegment(1.94, 0.92);

    // Header beam spanning the open doorway
    const doorHeader = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.16, 0.14, 1.72, 2, 0.015)), walnutMat), 24, 0.8);
    doorHeader.position.set(-2.65, 1.09, 0.67);
    this.group.add(doorHeader);

    // Glowing ON AIR lightbox over the Control Booth partition
    const onAirHousing = new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.12, 0.16, 0.48, 2, 0.015)), darkSteelMat);
    onAirHousing.position.set(-2.62, 1.24, 0.67);
    this.onAirMaterial = this.trackMat(new THREE.MeshBasicMaterial({ color: "#ff664d", toneMapped: false }));
    const onAirFace = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.4, 0.11)), this.onAirMaterial);
    onAirFace.rotation.y = Math.PI / 2;
    onAirFace.position.set(-2.55, 1.24, 0.67);
    this.group.add(onAirHousing, onAirFace);

    // Mixing console desk on raised West deck
    const consoleDesk = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.86, 0.34, 1.48, 2, 0.02)), darkSteelMat), 24, 0.8);
    consoleDesk.position.set(-5.88, 0.39, 0.65);
    consoleDesk.castShadow = true;
    const consoleFace = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.68, 0.08, 1.38, 2, 0.01)), steelMat), 24, 0.8);
    consoleFace.position.set(-5.8, 0.58, 0.65);
    consoleFace.rotation.z = -0.22;
    this.group.add(consoleDesk, consoleFace);

    // Dual reel-to-reel tape machine towers flanking the mixing console (reels spin in update())
    const deckChassisGeo = this.trackGeo(new RoundedBoxGeometry(0.48, 0.72, 0.56, 2, 0.02));
    const reelDiscGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.032, 18));
    const reelHubGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.042, 12));
    const reelSpokeGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.042, 0.028));

    for (const tz of [-0.48, 1.78]) {
      const chassis = new THREE.Mesh(deckChassisGeo, darkSteelMat);
      chassis.position.set(-6.12, 0.58, tz);
      chassis.castShadow = true;
      this.group.add(chassis);

      for (const oz of [-0.14, 0.14]) {
        const reelGroup = new THREE.Group();
        reelGroup.position.set(-5.86, 0.74, tz + oz);
        reelGroup.rotation.z = Math.PI / 2;

        const disc = new THREE.Mesh(reelDiscGeo, steelMat);
        const hub = new THREE.Mesh(reelHubGeo, brassMat);
        const spoke = new THREE.Mesh(reelSpokeGeo, darkSteelMat);
        reelGroup.add(disc, hub, spoke);

        this.tapeReels.push(reelGroup);
        this.group.add(reelGroup);
      }
    }

    const boothLight = new THREE.PointLight("#ff986e", 0.9, 3.8, 1.7);
    boothLight.position.set(-5.6, 1.18, 0.65);
    this.animatedLights.push({ light: boothLight, base: 0.9, phase: 2.1 });
    this.group.add(boothLight);
  }

  private buildS404MakersBridge(
    steelMat: THREE.Material,
    darkSteelMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // Overhead truss catwalk at y = 1.58m spanning across stage & east Makers Bridge bay
    const deckY = 1.58;
    const mainGirder = this.addInkOutline(new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.6, 0.08, 0.54)), darkSteelMat), 22, 0.85);
    mainGirder.position.set(0, deckY, -2.75);
    mainGirder.castShadow = true;

    const eastArm = this.addInkOutline(new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.9, 0.08, 0.52)), darkSteelMat), 22, 0.85);
    eastArm.position.set(4.05, deckY, -3.72);
    eastArm.castShadow = true;

    const connectorArm = this.addInkOutline(new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.52, 0.08, 1.35)), darkSteelMat), 22, 0.85);
    connectorArm.position.set(2.65, deckY, -3.22);
    connectorArm.castShadow = true;
    this.group.add(mainGirder, eastArm, connectorArm);

    // Side truss guardrails along the overhead bridge
    const railGeo = this.trackGeo(new THREE.BoxGeometry(5.6, 0.035, 0.035));
    for (const rz of [-3.0, -2.5]) {
      const rail = new THREE.Mesh(railGeo, steelMat);
      rail.position.set(0, deckY + 0.24, rz);
      this.group.add(rail);
    }

    // Support stanchions placed strictly clear of all 0.85m beacon circles
    const stanchionGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.068, deckY, 10));
    const stanchions: [number, number][] = [
      [-2.65, -3.55],
      [2.65, -3.55],
      [5.45, -3.85],
      [-2.65, -2.05],
      [2.65, -2.05],
    ];
    for (const [sx, sz] of stanchions) {
      if (!isPointClearOfBeacons(sx, sz, 0.08, S404_BEACON_POINTS)) continue;
      const col = new THREE.Mesh(stanchionGeo, steelMat);
      col.position.set(sx, deckY * 0.5, sz);
      col.castShadow = true;
      this.group.add(col);
    }

    // Dual theatrical spotlight cans hanging under the truss with soft volumetric beam cones
    const canGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 14));
    const lensMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#ffe7a8", toneMapped: false }));
    const lensGeo = this.trackGeo(new THREE.CircleGeometry(0.1, 14));
    const coneGeo = this.trackGeo(new THREE.ConeGeometry(0.36, 0.96, 20, 1, true));

    for (const sx of [-1.4, 1.4]) {
      const spotMount = new THREE.Group();
      spotMount.position.set(sx, deckY - 0.08, -2.62);
      spotMount.rotation.x = 0.52;
      spotMount.rotation.z = sx < 0 ? 0.28 : -0.28;

      const can = new THREE.Mesh(canGeo, brassMat);
      can.rotation.x = Math.PI / 2;
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.z = 0.145;

      const beamMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: "#ffd98c",
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      this.spotBeamMaterials.push(beamMat);
      const beam = new THREE.Mesh(coneGeo, beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.z = 0.68;

      spotMount.add(can, lens, beam);
      this.group.add(spotMount);
    }

    const stageKeyLight = new THREE.PointLight("#ffd68a", 1.35, 6.2, 1.5);
    stageKeyLight.position.set(0, 1.48, -1.4);
    this.animatedLights.push({ light: stageKeyLight, base: 1.35, phase: 0.0 });
    this.group.add(stageKeyLight);
  }

  private buildS404Club404(
    darkSteelMat: THREE.Material,
    steelMat: THREE.Material,
    brassMat: THREE.Material,
    crimsonVelvetMat: THREE.Material,
  ): void {
    // Stage-right accordion-folded crimson cardstock wing curtain at x = +2.68 (replaces cylinder pipes!)
    this.addFoldedCardstockCurtain(2.68, -2.18, -0.32, 1.42, crimsonVelvetMat);

    // Stacked anvil road cases & club chairs tucked along east wall x = +5.45..+6.55, z = -2.2..-0.2
    const caseA = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.76, 0.56, 0.54, 2, 0.02)), darkSteelMat), 24, 0.82);
    caseA.position.set(6.05, 0.28, -1.9);
    caseA.castShadow = true;
    const trimA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.79, 0.04, 0.57)), steelMat);
    trimA.position.set(6.05, 0.56, -1.9);

    const caseB = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.62, 0.44, 0.48, 2, 0.02)), darkSteelMat), 24, 0.82);
    caseB.position.set(5.98, 0.22, -0.52);
    caseB.castShadow = true;
    const trimB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.65, 0.035, 0.51)), brassMat);
    trimB.position.set(5.98, 0.44, -0.52);
    this.group.add(caseA, trimA, caseB, trimB);

    // Two cozy club armchairs in the lounge nook
    const chairGeo = this.trackGeo(new RoundedBoxGeometry(0.46, 0.38, 0.46, 2, 0.04));
    for (const [cx, cz, ry] of [
      [5.72, -1.22, -1.25],
      [6.18, -1.08, -1.85],
    ] as const) {
      const chair = this.addInkOutline(new THREE.Mesh(chairGeo, crimsonVelvetMat), 26, 0.78);
      chair.position.set(cx, 0.19, cz);
      chair.rotation.y = ry;
      chair.castShadow = true;
      this.group.add(chair);
    }

    // Beat-pulsing warm Edison festoon bulb string overhead across Club 404 bay (y >= 1.42m overhead clearance)
    const festoonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.15, 1.62, -2.18),
      new THREE.Vector3(4.65, 1.52, -1.58),
      new THREE.Vector3(6.35, 1.6, -1.1),
      new THREE.Vector3(5.65, 1.54, -0.25),
    ]);
    const cordGeo = this.trackGeo(new THREE.TubeGeometry(festoonCurve, 28, 0.012, 6, false));
    this.group.add(new THREE.Mesh(cordGeo, darkSteelMat));

    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.042, 10, 8));
    for (let i = 1; i <= 11; i++) {
      const pt = festoonCurve.getPointAt(i / 12);
      const bulbMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#ffe09a", toneMapped: false }));
      this.edisonMaterials.push(bulbMat);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(pt.x, pt.y - 0.05, pt.z);
      this.group.add(bulb);
    }

    const clubPt = new THREE.PointLight("#ffab62", 1.15, 4.4, 1.6);
    clubPt.position.set(5.45, 1.25, -1.2);
    this.animatedLights.push({ light: clubPt, base: 1.15, phase: 0.9 });
    this.group.add(clubPt);
  }

  private buildS404SparkPitAndWorkbench(
    oakMat: THREE.Material,
    darkSteelMat: THREE.Material,
    steelMat: THREE.Material,
    brassMat: THREE.Material,
  ): void {
    // East wing workbench & Spark Pit nook
    const oliveMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#4e5e3f", roughness: 1.0, metalness: 0.0 }));

    // Spark Pit parted accordion-folded olive cardstock drape (`addFoldedCardstockCurtain`)
    this.addFoldedCardstockCurtain(5.68, 0.12, 1.38, 1.18, oliveMat);

    const scopeBench = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.84, 0.54, 0.98, 2, 0.02)), oakMat), 24, 0.8);
    scopeBench.position.set(6.22, 0.27, 0.76);
    scopeBench.castShadow = true;

    const scopeBody = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.48, 0.34, 0.42, 2, 0.02)), darkSteelMat), 24, 0.8);
    scopeBody.position.set(6.14, 0.71, 0.76);
    scopeBody.castShadow = true;

    const crtGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#153d22", toneMapped: false }));
    const crtFace = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.28, 0.22)), crtGlowMat);
    crtFace.rotation.y = -Math.PI / 2;
    crtFace.position.set(5.89, 0.71, 0.76);

    const waveMat = this.trackMat(new THREE.MeshBasicMaterial({ color: "#72f592", toneMapped: false }));
    const wave = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.24, 0.03)), waveMat);
    wave.rotation.y = -Math.PI / 2;
    wave.position.set(5.885, 0.71, 0.76);
    this.scopeWaveMesh = wave;

    const scopePt = new THREE.PointLight("#72f592", 0.85, 3.2, 1.8);
    scopePt.position.set(5.65, 0.75, 0.76);
    this.animatedLights.push({ light: scopePt, base: 0.85, phase: 1.7 });
    this.group.add(scopeBench, scopeBody, crtFace, wave, scopePt);

    // LOC-04 Caretaker Workbench & rolling AV cart (z = +1.55..+2.62)
    const benchTop = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.86, 0.08, 1.05, 2, 0.015)), oakMat), 24, 0.8);
    benchTop.position.set(6.2, 0.56, 2.08);
    benchTop.castShadow = true;
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.52, 0.06));
    for (const lx of [5.84, 6.56]) {
      for (const lz of [1.62, 2.54]) {
        const leg = new THREE.Mesh(legGeo, darkSteelMat);
        leg.position.set(lx, 0.26, lz);
        this.group.add(leg);
      }
    }

    const avCart = this.addInkOutline(new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.46, 0.68, 0.42, 2, 0.02)), steelMat), 24, 0.8);
    avCart.position.set(5.68, 0.34, 2.38);
    avCart.castShadow = true;

    const lampShade = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 0.14, 12)), brassMat);
    lampShade.position.set(6.1, 0.88, 1.92);
    lampShade.rotation.z = 0.48;
    const benchPt = new THREE.PointLight("#ffbe6b", 1.05, 3.4, 1.7);
    benchPt.position.set(5.95, 0.82, 1.95);
    this.animatedLights.push({ light: benchPt, base: 1.05, phase: 2.6 });
    this.group.add(benchTop, avCart, lampShade, benchPt);
  }

  // =========================================================================
  // OLD MACDONALD FELTED TABLETOP CAMPUS (`farm-map`)
  // =========================================================================

  private buildFarmDiorama(): void {
    const oakTex = this.makeWoodGrainTexture("#a97040", "rgba(72, 38, 14, 0.45)", 6);
    const cedarTex = this.makeWoodGrainTexture("#8c552b", "rgba(52, 28, 10, 0.5)", 6);
    const greenFeltTex = this.makeFeltTexture("#5f8f3b", "rgba(154,196,98,0.22)", "rgba(42,72,24,0.2)");
    const skyFeltTex = this.makeFeltTexture("#84bce4", "rgba(210,236,255,0.2)", "rgba(62,118,162,0.14)");

    const oakMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#b87e4b",
        ...(oakTex ? { map: oakTex, bumpMap: oakTex, bumpScale: 0.006 } : {}),
        roughness: 0.66,
        metalness: 0.03,
      }),
    );
    const cedarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#8e582e",
        ...(cedarTex ? { map: cedarTex, bumpMap: cedarTex, bumpScale: 0.007 } : {}),
        roughness: 0.78,
        metalness: 0.02,
      }),
    );
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#dfb052",
        roughness: 0.32,
        metalness: 0.78,
      }),
    );

    // 1. Warm bevelled oak tabletop base & trim frame (x = ±7.2, z = ±5.1, apron height = 0.24m)
    const tableSlab = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(14.55, 0.24, 10.35, 3, 0.04)),
      oakMat,
    );
    tableSlab.position.set(0, -0.122, 0);
    tableSlab.receiveShadow = true;
    this.group.add(tableSlab);

    const trimRailXGeo = this.trackGeo(new RoundedBoxGeometry(14.66, 0.24, 0.26, 3, 0.035));
    const trimRailZGeo = this.trackGeo(new RoundedBoxGeometry(0.26, 0.24, 10.46, 3, 0.035));
    for (const tz of [-5.1, 5.1]) {
      const rail = new THREE.Mesh(trimRailXGeo, oakMat);
      rail.position.set(0, 0.12, tz);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.group.add(rail);
    }
    for (const tx of [-7.2, 7.2]) {
      const rail = new THREE.Mesh(trimRailZGeo, oakMat);
      rail.position.set(tx, 0.12, 0);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.group.add(rail);
    }

    // 2. Horizontal meadow tabletop surface (14.0 x 9.8) loading /cast/sets/bible-worlds/farm-tabletop-floor.webp
    const meadowFallbackTex = this.createCanvasTexture(1024, 768, (ctx, w, h) => {
      ctx.fillStyle = "#6c9c44";
      ctx.fillRect(0, 0, w, h);

      // Gentle stitched felt patch variation & winter frost dusting
      const rand = seededRng(88404);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 3 === 0 ? "rgba(235, 244, 252, 0.14)" : "rgba(130, 178, 72, 0.22)";
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 8 + rand() * 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Winding gravel footpaths connecting farm zones
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#caa97b";
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.28);
      ctx.quadraticCurveTo(w * 0.45, h * 0.34, w * 0.85, h * 0.36);
      ctx.moveTo(w * 0.48, h * 0.26);
      ctx.quadraticCurveTo(w * 0.42, h * 0.62, w * 0.26, h * 0.82);
      ctx.moveTo(w * 0.5, h * 0.56);
      ctx.quadraticCurveTo(w * 0.72, h * 0.68, w * 0.86, h * 0.84);
      ctx.stroke();

      // Winding blue creek feeding into Duck Pond (bottom-left)
      ctx.strokeStyle = "#5aa4d4";
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.08);
      ctx.bezierCurveTo(w * 0.32, h * 0.32, w * 0.34, h * 0.55, w * 0.28, h * 0.78);
      ctx.stroke();
    });

    const meadowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        ...(meadowFallbackTex ? { map: meadowFallbackTex } : { color: "#6c9c44" }),
        ...(greenFeltTex ? { bumpMap: greenFeltTex, bumpScale: 0.008 } : {}),
        roughness: 0.92,
        metalness: 0.0,
      }),
    );
    this.loadTextureIntoMaterial("/cast/sets/bible-worlds/farm-tabletop-floor.webp", meadowMat);

    const meadowMesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(14.0, 9.8)), meadowMat);
    meadowMesh.rotation.x = -Math.PI / 2;
    meadowMesh.position.set(0, 0.002, 0);
    meadowMesh.receiveShadow = true;
    this.group.add(meadowMesh);

    // 3. Sky-blue stitched felt north backdrop panel (z = -5.15, height = 2.35m) with clouds & felt sun
    this.buildFarmSkyFeltBackdrop(skyFeltTex, brassMat);

    // 4. Glossy icy-blue Duck Pond water plate & arched cedar timber footbridge near (-3.17, +2.86)
    this.buildFarmDuckPondAndBridge(cedarMat);

    // 5. InstancedMesh felt evergreen pines, white-birch grove & split-rail cedar corrals
    this.buildFarmFeltForestsAndCorrals(cedarMat);

    // 6. Procedural miniature wooden Hilltop Bell Pavilion with animated bell sway behind (+3.05, -2.86)
    this.buildFarmBellPavilion(cedarMat, brassMat);

    // 7. Load existing GLBs asynchronously via GLTFLoader + MeshoptDecoder
    this.loadFarmGlbLandmarks();
  }

  private buildFarmSkyFeltBackdrop(skyFeltTex: THREE.CanvasTexture | null, brassMat: THREE.Material): void {
    const backdropMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: "#8dc3ea",
        ...(skyFeltTex ? { map: skyFeltTex, bumpMap: skyFeltTex, bumpScale: 0.006 } : {}),
        roughness: 0.92,
        metalness: 0.0,
      }),
    );
    const panel = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(14.3, 2.35, 0.14, 2, 0.02)),
      backdropMat,
    );
    panel.position.set(0, 1.175, -5.15);
    panel.receiveShadow = true;
    this.group.add(panel);

    // Brass corner tacks pinning the stitched felt backdrop
    const tackGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 12));
    for (const [tx, ty] of [
      [-6.85, 2.18],
      [6.85, 2.18],
      [-6.85, 0.34],
      [6.85, 0.34],
    ] as const) {
      const tack = new THREE.Mesh(tackGeo, brassMat);
      tack.rotation.x = Math.PI / 2;
      tack.position.set(tx, ty, -5.07);
      this.group.add(tack);
    }

    // Sculpted puffy white stitched felt clouds pinned to the backdrop
    const cloudFeltMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#faf6ec", roughness: 0.95 }));
    const puffGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 14, 10));
    const cloudCenters: [number, number, number][] = [
      [-4.6, 1.86, 1.1],
      [-2.8, 1.62, 0.85],
      [1.85, 1.88, 1.15],
      [4.95, 1.72, 0.92],
    ];
    for (const [cx, cy, sc] of cloudCenters) {
      const cloud = new THREE.Group();
      cloud.position.set(cx, cy, -5.05);
      cloud.scale.set(sc, sc * 0.72, 0.36);
      for (const [ox, oy, r] of [
        [0, 0.06, 1.1],
        [-0.24, -0.02, 0.84],
        [0.24, -0.02, 0.86],
      ] as const) {
        const puff = new THREE.Mesh(puffGeo, cloudFeltMat);
        puff.position.set(ox, oy, 0);
        puff.scale.setScalar(r);
        cloud.add(puff);
      }
      this.group.add(cloud);
    }

    // Golden stitched felt sun medallion with triangular sun rays
    const sunGroup = new THREE.Group();
    sunGroup.position.set(-0.95, 1.88, -5.04);

    const sunFeltMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#f6c644", roughness: 0.85 }));
    const sunDisc = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 22)), sunFeltMat);
    sunDisc.rotation.x = Math.PI / 2;
    sunGroup.add(sunDisc);

    const rayGeo = this.trackGeo(new THREE.ConeGeometry(0.065, 0.14, 3));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, sunFeltMat);
      ray.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
      ray.rotation.z = a - Math.PI / 2;
      ray.scale.set(1, 1, 0.35);
      sunGroup.add(ray);
    }

    const glowTex = this.createSoftRadialGlowTexture("rgba(255, 226, 128, 0.72)", "rgba(255, 200, 90, 0.0)");
    this.sunGlowMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        ...(glowTex ? { map: glowTex, alphaMap: glowTex } : {}),
        color: "#ffe280",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const sunHalo = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.45, 1.45)), this.sunGlowMaterial);
    sunHalo.position.z = 0.04;
    sunGroup.add(sunHalo);
    this.group.add(sunGroup);

    const sunLight = new THREE.PointLight("#ffe4a0", 1.1, 9.5, 1.4);
    sunLight.position.set(-0.95, 2.2, -3.2);
    this.animatedLights.push({ light: sunLight, base: 1.1, phase: 0.3 });
    this.group.add(sunLight);
  }

  private buildFarmDuckPondAndBridge(cedarMat: THREE.Material): void {
    // Glossy icy-blue Duck Pond water plate flush at y = 0.007m near (-3.17, +2.86)
    this.pondWaterMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: "#52a8dc",
        roughness: 0.08,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        reflectivity: 0.92,
      }),
    );
    const pondGeo = this.trackGeo(new THREE.CircleGeometry(1.12, 28));
    const pond = new THREE.Mesh(pondGeo, this.pondWaterMaterial);
    pond.rotation.x = -Math.PI / 2;
    pond.scale.set(1.38, 0.88, 1);
    pond.position.set(-2.55, 0.007, 2.28);
    pond.receiveShadow = true;
    this.group.add(pond);

    // River pebble rim & cattail accents strictly outside the 0.85m circle around (-3.17, +2.86)
    const pebbleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#7d848a", roughness: 0.86 }));
    const pebbleGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 8, 6));
    const cattailStalkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#4e6d36", roughness: 0.85 }));
    const cattailHeadMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#5e3b24", roughness: 0.9 }));
    const stalkGeo = this.trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.36, 6));
    const headGeo = this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 8));

    const rand = seededRng(1414);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const px = -2.55 + Math.cos(a) * 1.54;
      const pz = 2.28 + Math.sin(a) * 0.98;
      if (!isPointClearOfBeacons(px, pz, 0.1, FARM_BEACON_POINTS)) continue;

      const peb = new THREE.Mesh(pebbleGeo, pebbleMat);
      peb.position.set(px, 0.032, pz);
      peb.scale.set(0.8 + rand() * 0.7, 0.45, 0.7 + rand() * 0.6);
      this.group.add(peb);

      if (i % 4 === 0) {
        const stalk = new THREE.Mesh(stalkGeo, cattailStalkMat);
        stalk.position.set(px, 0.18, pz);
        const head = new THREE.Mesh(headGeo, cattailHeadMat);
        head.position.set(px, 0.31, pz);
        this.group.add(stalk, head);
      }
    }

    // Arched cedar timber footbridge spanning NE neck of Duck Pond at (-1.92, +1.82) (clear of all beacons)
    const bridge = new THREE.Group();
    bridge.position.set(-1.92, 0.0, 1.82);
    bridge.rotation.y = -0.62;

    const plankGeo = this.trackGeo(new RoundedBoxGeometry(0.11, 0.036, 0.46, 2, 0.008));
    for (let i = -4; i <= 4; i++) {
      const t = i / 4;
      const x = t * 0.48;
      const y = 0.05 + (1 - t * t) * 0.14;
      const plank = new THREE.Mesh(plankGeo, cedarMat);
      plank.position.set(x, y, 0);
      plank.rotation.z = -t * 0.38;
      plank.castShadow = true;
      bridge.add(plank);
    }

    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.28, 0.05));
    const railGeo = this.trackGeo(new THREE.BoxGeometry(1.06, 0.035, 0.035));
    for (const rz of [-0.21, 0.21]) {
      for (const px of [-0.46, 0, 0.46]) {
        const post = new THREE.Mesh(postGeo, cedarMat);
        post.position.set(px, px === 0 ? 0.28 : 0.16, rz);
        post.castShadow = true;
        bridge.add(post);
      }
      const rail = new THREE.Mesh(railGeo, cedarMat);
      rail.position.set(0, 0.32, rz);
      bridge.add(rail);
    }
    this.group.add(bridge);
  }

  private buildFarmFeltForestsAndCorrals(cedarMat: THREE.Material): void {
    // 1. InstancedMesh felt evergreen pines & white-birch clusters ringing the north ridge
    const pineTrunkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#684128", roughness: 0.88 }));
    const pineLeafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#2d6a38", roughness: 0.94 }));
    const birchBarkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#ece8df", roughness: 0.82 }));
    const birchLeafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#b6bc4b", roughness: 0.94 }));

    const pineSpots: { x: number; z: number; sc: number }[] = [
      { x: -6.45, z: -4.45, sc: 1.05 },
      { x: -5.92, z: -4.65, sc: 1.18 },
      { x: -5.38, z: -4.48, sc: 0.96 },
      { x: -6.32, z: -3.72, sc: 0.92 },
      { x: -3.55, z: -4.55, sc: 1.1 },
      { x: -2.95, z: -4.62, sc: 1.22 },
      { x: -2.35, z: -4.45, sc: 0.98 },
      { x: -1.78, z: -4.6, sc: 1.08 },
      { x: 4.35, z: -4.52, sc: 1.04 },
      { x: 4.92, z: -4.62, sc: 1.16 },
      { x: 5.55, z: -4.45, sc: 1.02 },
      { x: 6.18, z: -4.58, sc: 1.18 },
      { x: 6.45, z: -3.85, sc: 0.95 },
    ].filter((p) => isPointClearOfBeacons(p.x, p.z, 0.35, FARM_BEACON_POINTS));

    if (pineSpots.length > 0) {
      const trunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.075, 0.34, 8));
      const coneGeo = this.trackGeo(new THREE.ConeGeometry(0.28, 0.52, 12));
      const trunkInst = new THREE.InstancedMesh(trunkGeo, pineTrunkMat, pineSpots.length);
      const coneInst = new THREE.InstancedMesh(coneGeo, pineLeafMat, pineSpots.length * 3);
      trunkInst.castShadow = true;
      coneInst.castShadow = true;
      coneInst.receiveShadow = true;

      const dummy = new THREE.Object3D();
      const toneA = new THREE.Color("#2b6436");
      const toneB = new THREE.Color("#3b7c44");

      pineSpots.forEach((p, i) => {
        dummy.position.set(p.x, 0.17 * p.sc, p.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.setScalar(p.sc);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);

        for (let tier = 0; tier < 3; tier++) {
          const idx = i * 3 + tier;
          const tierScale = p.sc * (1.0 - tier * 0.22);
          dummy.position.set(p.x, (0.42 + tier * 0.28) * p.sc, p.z);
          dummy.scale.set(tierScale, p.sc * (1.0 - tier * 0.12), tierScale);
          dummy.updateMatrix();
          coneInst.setMatrixAt(idx, dummy.matrix);
          coneInst.setColorAt(idx, tier % 2 === 0 ? toneA : toneB);
        }
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      coneInst.instanceMatrix.needsUpdate = true;
      if (coneInst.instanceColor) coneInst.instanceColor.needsUpdate = true;
      this.group.add(trunkInst, coneInst);
    }

    const birchSpots: { x: number; z: number; sc: number }[] = [
      { x: 0.78, z: -4.45, sc: 1.0 },
      { x: 1.28, z: -4.62, sc: 1.12 },
      { x: 1.78, z: -4.42, sc: 0.94 },
      { x: 2.22, z: -4.58, sc: 1.05 },
      { x: 3.85, z: -4.42, sc: 0.96 },
      { x: -4.15, z: -4.55, sc: 0.94 },
    ].filter((p) => isPointClearOfBeacons(p.x, p.z, 0.35, FARM_BEACON_POINTS));

    if (birchSpots.length > 0) {
      const bTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.042, 0.058, 0.74, 8));
      const bCanopyGeo = this.trackGeo(new THREE.SphereGeometry(0.27, 12, 10));
      const bTrunkInst = new THREE.InstancedMesh(bTrunkGeo, birchBarkMat, birchSpots.length);
      const bCanopyInst = new THREE.InstancedMesh(bCanopyGeo, birchLeafMat, birchSpots.length * 2);
      bTrunkInst.castShadow = true;
      bCanopyInst.castShadow = true;

      const dummy = new THREE.Object3D();
      birchSpots.forEach((p, i) => {
        dummy.position.set(p.x, 0.37 * p.sc, p.z);
        dummy.rotation.set(0, i * 1.1, (i % 2 === 0 ? 1 : -1) * 0.04);
        dummy.scale.setScalar(p.sc);
        dummy.updateMatrix();
        bTrunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, 0.78 * p.sc, p.z);
        dummy.scale.set(1.15 * p.sc, 0.9 * p.sc, 1.05 * p.sc);
        dummy.updateMatrix();
        bCanopyInst.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(p.x + 0.14 * p.sc, 0.68 * p.sc, p.z + 0.06);
        dummy.scale.setScalar(0.75 * p.sc);
        dummy.updateMatrix();
        bCanopyInst.setMatrixAt(i * 2 + 1, dummy.matrix);
      });
      bTrunkInst.instanceMatrix.needsUpdate = true;
      bCanopyInst.instanceMatrix.needsUpdate = true;
      this.group.add(bTrunkInst, bCanopyInst);
    }

    // 2. InstancedMesh split-rail cedar corrals around farm pastures (strictly clear of 0.85m beacon circles)
    const railSegments: { x: number; z: number; yaw: number }[] = [
      // West Barn pasture wing
      { x: -1.78, z: -3.22, yaw: 0.48 },
      { x: -1.88, z: -2.42, yaw: -0.22 },
      // Cow pasture north rail
      { x: 1.55, z: -2.24, yaw: 0.08 },
      { x: 2.38, z: -2.14, yaw: -0.18 },
      // Pig pen north paddock arc
      { x: -0.68, z: 0.56, yaw: 0.42 },
      { x: 0.95, z: 0.56, yaw: -0.42 },
      // Horse stable east corral
      { x: 5.56, z: 0.92, yaw: 1.42 },
      { x: 5.66, z: 1.78, yaw: 1.62 },
    ].filter((s) => isPointClearOfBeacons(s.x, s.z, 0.42, FARM_BEACON_POINTS));

    if (railSegments.length > 0) {
      const fPostGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.34, 0.055));
      const fRailGeo = this.trackGeo(new THREE.BoxGeometry(0.84, 0.036, 0.028));
      const fPostInst = new THREE.InstancedMesh(fPostGeo, cedarMat, railSegments.length * 2);
      const fRailInst = new THREE.InstancedMesh(fRailGeo, cedarMat, railSegments.length * 2);
      fPostInst.castShadow = true;
      fRailInst.castShadow = true;

      const dummy = new THREE.Object3D();
      railSegments.forEach((seg, i) => {
        const cos = Math.cos(seg.yaw);
        const sin = Math.sin(seg.yaw);
        for (let p = 0; p < 2; p++) {
          const offset = p === 0 ? -0.38 : 0.38;
          dummy.position.set(seg.x + cos * offset, 0.17, seg.z - sin * offset);
          dummy.rotation.set(0, seg.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          fPostInst.setMatrixAt(i * 2 + p, dummy.matrix);
        }
        for (let r = 0; r < 2; r++) {
          dummy.position.set(seg.x, r === 0 ? 0.12 : 0.25, seg.z);
          dummy.rotation.set(0, seg.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          fRailInst.setMatrixAt(i * 2 + r, dummy.matrix);
        }
      });
      fPostInst.instanceMatrix.needsUpdate = true;
      fRailInst.instanceMatrix.needsUpdate = true;
      this.group.add(fPostInst, fRailInst);
    }
  }

  private buildFarmBellPavilion(cedarMat: THREE.Material, brassMat: THREE.Material): void {
    // Positioned at (+3.05, -4.40) directly north of Zone 06 (+3.05, -2.86), clear of the 0.85m beacon circle
    const pavilion = new THREE.Group();
    pavilion.position.set(3.05, 0, -4.4);

    const knollMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#689844", roughness: 0.94 }));
    const knoll = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.46, 0.54, 0.08, 18)), knollMat);
    knoll.position.y = 0.04;
    knoll.receiveShadow = true;
    pavilion.add(knoll);

    const deck = new THREE.Mesh(this.trackGeo(new RoundedBoxGeometry(0.68, 0.05, 0.56, 2, 0.01)), cedarMat);
    deck.position.y = 0.095;
    deck.receiveShadow = true;
    pavilion.add(deck);

    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.66, 0.055));
    for (const [px, pz] of [
      [-0.27, -0.21],
      [0.27, -0.21],
      [-0.27, 0.21],
      [0.27, 0.21],
    ] as const) {
      const post = new THREE.Mesh(postGeo, cedarMat);
      post.position.set(px, 0.44, pz);
      post.castShadow = true;
      pavilion.add(post);
    }

    const shingleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: "#76462b", roughness: 0.85 }));
    const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.44, 0.34, 4)), shingleMat);
    roof.position.y = 0.93;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    pavilion.add(roof);

    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, 0.76, 0);
    const bellBody = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.11, 0.14, 14)), brassMat);
    bellBody.position.y = -0.1;
    bellBody.castShadow = true;
    const bellLip = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.11, 0.016, 8, 18)), brassMat);
    bellLip.rotation.x = Math.PI / 2;
    bellLip.position.y = -0.17;
    bellPivot.add(bellBody, bellLip);
    this.bellPivot = bellPivot;
    pavilion.add(bellPivot);

    this.group.add(pavilion);
  }

  private loadFarmGlbLandmarks(): void {
    if (typeof window === "undefined") return;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    for (const spec of FARM_GLB_LANDMARKS) {
      loader.load(
        spec.url,
        (gltf: GLTF) => {
          if (this.disposed) {
            disposeObjectSubtree(gltf.scene);
            return;
          }
          const model = gltf.scene;
          model.name = `farm-diorama-glb:${spec.id}`;
          model.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(model);
          if (!box.isEmpty()) {
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);
            const scale = spec.targetHeight / Math.max(0.05, size.y);
            model.scale.multiplyScalar(scale);
            model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
          }

          model.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });

          const anchor = new THREE.Group();
          anchor.position.set(spec.x, 0.002, spec.z);
          anchor.rotation.y = spec.rotY;
          anchor.add(model);

          this.gltfRoots.push(anchor);
          this.group.add(anchor);
        },
        undefined,
        () => {
          // Graceful no-op if a GLB fails to fetch in headless/offline tests.
        },
      );
    }
  }

  // =========================================================================
  // FRAME UPDATE & DISPOSAL HYGIENE
  // =========================================================================

  update(timeSec: number, voiceEnergy: number, beat: number): void {
    const energy = Math.max(0, Math.min(1, voiceEnergy));
    const beatPulse = 0.5 + 0.5 * Math.sin(beat * Math.PI * 2);

    // Studio 404 spinning reel-to-reel tape decks
    for (let i = 0; i < this.tapeReels.length; i++) {
      const reel = this.tapeReels[i]!;
      const dir = i % 2 === 0 ? 1 : -1;
      reel.rotation.x = timeSec * (1.2 + energy * 1.4) * dir;
    }

    // Club 404 Edison festoon bulbs pulsing gently on beat & voice energy
    for (let i = 0; i < this.edisonMaterials.length; i++) {
      const mat = this.edisonMaterials[i]!;
      const twinkle = 0.78 + 0.22 * Math.sin(beat * Math.PI * 2 - i * 0.55) * (0.45 + energy * 0.55);
      mat.color.setRGB(1.0 * twinkle, 0.86 * twinkle, 0.56 * twinkle);
    }

    // 6-CRT phosphor flicker preserving cyan/amber/emerald screen hues
    for (let i = 0; i < this.crtScreens.length; i++) {
      const { mat, baseColor } = this.crtScreens[i]!;
      const shimmer = 0.85 + 0.15 * Math.sin(timeSec * 3.4 + i * 1.3 + energy * 2.5);
      mat.color.copy(baseColor).multiplyScalar(shimmer);
    }

    // Overhead spotlight cone opacity
    for (const mat of this.spotBeamMaterials) {
      mat.opacity = 0.14 + 0.06 * beatPulse + energy * 0.07;
    }

    // Spark Pit emerald oscilloscope waveform
    if (this.scopeWaveMesh) {
      this.scopeWaveMesh.scale.y = 0.7 + 1.45 * Math.abs(Math.sin(timeSec * 13.5 + beat * Math.PI)) * (0.35 + energy);
    }

    // Control Booth ON AIR indicator
    if (this.onAirMaterial) {
      const glow = 0.82 + 0.18 * beatPulse + energy * 0.18;
      this.onAirMaterial.color.setRGB(1.0 * glow, 0.36 * glow, 0.26 * glow);
    }

    // Farm Hilltop Bell Pavilion gentle animated sway
    if (this.bellPivot) {
      this.bellPivot.rotation.z = Math.sin(timeSec * 2.1 + beat * Math.PI * 0.5) * (0.09 + energy * 0.12);
    }

    // Farm Duck Pond & Felt Sun shimmer
    if (this.pondWaterMaterial) {
      this.pondWaterMaterial.clearcoatRoughness = 0.05 + 0.03 * Math.sin(timeSec * 1.6);
    }
    if (this.sunGlowMaterial) {
      this.sunGlowMaterial.opacity = 0.46 + 0.14 * beatPulse + energy * 0.12;
    }

    // Shared practical PointLights
    for (const entry of this.animatedLights) {
      const wave = 0.88 + 0.16 * Math.sin(beat * Math.PI * 2 - entry.phase) + energy * 0.2;
      entry.light.intensity = entry.base * wave;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const root of this.gltfRoots) {
      disposeObjectSubtree(root);
    }
    this.gltfRoots.length = 0;

    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        if (obj.geometry && !obj.geometry.userData?.sharedGeometry) {
          this.ownedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) this.ownedMats.add(m);
        }
      }
    });

    this.group.removeFromParent();

    for (const g of this.ownedGeos) {
      if (!g.userData?.sharedGeometry) g.dispose();
    }
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTexs) t.dispose();

    this.ownedGeos.clear();
    this.ownedMats.clear();
    this.ownedTexs.clear();
    this.tapeReels.length = 0;
    this.edisonMaterials.length = 0;
    this.crtScreens.length = 0;
    this.spotBeamMaterials.length = 0;
    this.animatedLights.length = 0;
    this.scopeWaveMesh = null;
    this.onAirMaterial = null;
    this.bellPivot = null;
    this.pondWaterMaterial = null;
    this.sunGlowMaterial = null;
  }
}
