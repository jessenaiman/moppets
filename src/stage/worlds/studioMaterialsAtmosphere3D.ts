/**
 * Pillar 4 (`S-46`): Rough.js Cardboard Materials, WebGL2 POM Relief & Living Stage Atmosphere.
 *
 * 100% hardware WebGL2-safe (`forceWebGL: true` on `three@0.187.0`):
 *  - Deterministic `roughjs` (`rough.canvas`) sketchy ink/hatch cardboard flats & washi-tape labels
 *    for Studio 404 and Old MacDonald's Farm (toggleable live).
 *  - Physical matte cardstock roughness breakup & subtle fold-crease shading.
 *  - WebGL2 GLSL Parallax Occlusion Mapping (POM) relief wall panels (Studio 404 acoustic/brick
 *    and Farm barn-wood/stone) with view-raymarch + binary refinement + height-derived normals +
 *    light-ray self-shadowing + `pom-height` / `roughness` debug channels.
 *  - Living stage atmosphere: depth-based aerial haze separating flat planes, volumetric studio
 *    god-ray shafts, and pooled drifting stage/chimney smoke wisps (all auto-hidden in `clay-shadows`).
 */
import rough from "roughjs";
import * as THREE from "three";
import {
  abs,
  cameraPosition,
  clamp,
  cross,
  dot,
  float,
  Fn,
  max,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  tangentWorld,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { getShowWorldForStage, type ShowWorldId } from "../mapLocations.ts";
import { PopupHinge } from "../papercraft/popupMechanisms.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { createSoftGlowTexture } from "../stageTextures.ts";
import { isStudio404V8Location } from "./v8RoomRegistry.ts";

export type MaterialDebugMode = "normal" | "pom-height" | "roughness";

export const MATERIAL_DEBUG_MODES: readonly MaterialDebugMode[] = [
  "normal",
  "pom-height",
  "roughness",
] as const;

export interface StudioMaterialsTelemetry {
  readonly worldId: StageWorldId;
  readonly pomEnabled: boolean;
  readonly pomDepth: number;
  readonly roughOverlayEnabled: boolean;
  readonly hazeIntensity: number;
  readonly godRayIntensity: number;
  readonly smokeIntensity: number;
  readonly materialDebugMode: MaterialDebugMode;
}

export interface StudioMaterialsAtmosphereController {
  getTelemetry(): StudioMaterialsTelemetry;
  isRoughOverlayEnabled(): boolean;
  setRoughOverlayEnabled(enabled: boolean): void;
  isPomEnabled(): boolean;
  setPomEnabled(enabled: boolean): void;
  getPomDepth(): number;
  setPomDepth(depth: number): void;
  getHazeIntensity(): number;
  setHazeIntensity(intensity: number): void;
  getGodRayIntensity(): number;
  setGodRayIntensity(intensity: number): void;
  getSmokeIntensity(): number;
  setSmokeIntensity(intensity: number): void;
  getMaterialDebugMode(): MaterialDebugMode;
  setMaterialDebugMode(mode: MaterialDebugMode): void;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clampPomDepth = (v: number): number => Math.max(0, Math.min(0.12, Number.isFinite(v) ? v : 0.055));

type TslPomUniforms = {
  readonly uPomDepth: { value: number };
  readonly uSunDir: { value: THREE.Vector3 };
  readonly uDebugMode: { value: number };
};

type TslGodRayUniforms = {
  readonly uIntensity: { value: number };
  readonly uTime: { value: number };
};

function makeRoughCardboardTexture(showId: ShowWorldId, side: "left" | "right"): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  const isFarm = showId === "macdonald-farm";
  const paperColor = isFarm ? "#f5ebd8" : "#efe3cc";
  const ink = "#231914";
  const accent = isFarm ? "#c84a32" : "#d9822b";

  // Base cardboard sheet with subtle corrugated-edge vignette
  ctx.fillStyle = paperColor;
  ctx.fillRect(0, 0, 512, 640);

  // Subtle paper fiber speckles (deterministic)
  let seed = (isFarm ? 9021 : 4040) + (side === "left" ? 11 : 29);
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(120, 88, 56, 0.06)" : "rgba(255, 252, 244, 0.14)";
    ctx.fillRect(rand() * 512, rand() * 640, 2 + rand() * 3, 1.5);
  }

  // Center fold-crease shading
  const creaseGrad = ctx.createLinearGradient(246, 0, 266, 0);
  creaseGrad.addColorStop(0, "rgba(35, 25, 20, 0)");
  creaseGrad.addColorStop(0.5, "rgba(35, 25, 20, 0.11)");
  creaseGrad.addColorStop(1, "rgba(35, 25, 20, 0)");
  ctx.fillStyle = creaseGrad;
  ctx.fillRect(246, 16, 20, 608);

  const rc = rough.canvas(c);
  const baseSeed = isFarm ? 7100 : 4040;

  // Hand-drawn double ink frame
  rc.rectangle(16, 16, 480, 608, {
    seed: baseSeed + 1,
    roughness: 1.35,
    bowing: 1.1,
    stroke: ink,
    strokeWidth: 3.2,
  });
  rc.rectangle(28, 28, 456, 584, {
    seed: baseSeed + 2,
    roughness: 0.9,
    stroke: ink,
    strokeWidth: 1.4,
  });

  // Sketchy cross-hatched architectural motif
  if (isFarm) {
    rc.polygon(
      [
        [96, 360],
        [256, 220],
        [416, 360],
        [416, 540],
        [96, 540],
      ],
      {
        seed: baseSeed + 5,
        fill: "rgba(200, 74, 50, 0.16)",
        fillStyle: "hachure",
        hachureAngle: -42,
        hachureGap: 10,
        stroke: ink,
        strokeWidth: 2.6,
      },
    );
    rc.circle(256, 145, 78, {
      seed: baseSeed + 6,
      fill: "rgba(244, 198, 92, 0.36)",
      fillStyle: "cross-hatch",
      hachureGap: 8,
      stroke: ink,
      strokeWidth: 2.2,
    });
  } else {
    // Studio 404 acoustic baffle + VU dial sketch
    rc.rectangle(76, 180, 360, 260, {
      seed: baseSeed + 7,
      fill: "rgba(64, 96, 128, 0.14)",
      fillStyle: "cross-hatch",
      hachureGap: 12,
      stroke: ink,
      strokeWidth: 2.6,
    });
    rc.circle(256, 310, 124, {
      seed: baseSeed + 8,
      fill: "rgba(217, 130, 43, 0.18)",
      fillStyle: "hachure",
      hachureGap: 9,
      stroke: ink,
      strokeWidth: 2.4,
    });
  }

  // Washi-tape label strip across top
  ctx.save();
  ctx.translate(256, 68);
  ctx.rotate(side === "left" ? -0.045 : 0.045);
  ctx.fillStyle = "rgba(232, 204, 122, 0.88)";
  ctx.fillRect(-155, -24, 310, 48);
  ctx.strokeStyle = "rgba(120, 96, 48, 0.42)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-155, -24, 310, 48);
  ctx.fillStyle = accent;
  ctx.font = "bold 21px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const labelText = isFarm
    ? side === "left"
      ? "FARM VALLEY · FLAT A"
      : "WINTER BARN · FLAT B"
    : side === "left"
      ? "STUDIO 404 · WING L"
      : "STAGE 404 · WING R";
  ctx.fillText(labelText, 0, 1);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makePomMaps(showId: ShowWorldId): {
  albedo: THREE.CanvasTexture | null;
  heightRough: THREE.CanvasTexture | null;
} {
  if (typeof document === "undefined") {
    return { albedo: null, heightRough: null };
  }
  const size = 256;
  const aCanvas = document.createElement("canvas");
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext("2d");

  const hrCanvas = document.createElement("canvas");
  hrCanvas.width = size;
  hrCanvas.height = size;
  const hrCtx = hrCanvas.getContext("2d");

  if (!aCtx || !hrCtx) return { albedo: null, heightRough: null };

  const isFarm = showId === "macdonald-farm";
  aCtx.fillStyle = isFarm ? "#5d3b2b" : "#3a2d28";
  aCtx.fillRect(0, 0, size, size);
  hrCtx.fillStyle = "rgb(36, 210, 0)";
  hrCtx.fillRect(0, 0, size, size);

  let seed = isFarm ? 2026 : 4048;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (isFarm) {
    // Barn timber planks + stone base courses
    const rows = 8;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh + 3;
      const h = rh - 6;
      const warm = Math.round(135 + (rand() - 0.5) * 32);
      aCtx.fillStyle = `rgb(${warm}, ${Math.round(warm * 0.56)}, ${Math.round(warm * 0.42)})`;
      aCtx.fillRect(4, y, size - 8, h);

      const heightByte = Math.round(170 + rand() * 55);
      const roughByte = Math.round(195 + rand() * 45);
      hrCtx.fillStyle = `rgb(${heightByte}, ${roughByte}, 0)`;
      hrCtx.fillRect(4, y, size - 8, h);
    }
  } else {
    // Studio 404 acoustic wedge tiles / brick relief
    const cols = 4;
    const rows = 6;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset + 3;
        const y = r * rh + 3;
        const w = cw - 6;
        const h = rh - 6;
        const shade = Math.round(92 + (rand() - 0.5) * 28);
        aCtx.fillStyle = `rgb(${Math.round(shade * 1.18)}, ${shade}, ${Math.round(shade * 0.92)})`;
        aCtx.fillRect(x, y, w, h);

        const heightByte = Math.round(180 + rand() * 62);
        const roughByte = Math.round(205 + rand() * 40);
        hrCtx.fillStyle = `rgb(${heightByte}, ${roughByte}, 0)`;
        hrCtx.fillRect(x, y, w, h);
      }
    }
  }

  const albedo = new THREE.CanvasTexture(aCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.needsUpdate = true;

  const heightRough = new THREE.CanvasTexture(hrCanvas);
  heightRough.wrapS = THREE.RepeatWrapping;
  heightRough.wrapT = THREE.RepeatWrapping;
  heightRough.needsUpdate = true;

  return { albedo, heightRough };
}

interface SmokeWisp {
  readonly sprite: THREE.Sprite;
  readonly mat: THREE.SpriteMaterial;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly phase: number;
  readonly speed: number;
}

export class StudioMaterialsAtmosphere3D implements StudioMaterialsAtmosphereController {
  readonly group = new THREE.Group();
  private activeWorldId: StageWorldId = "theater";
  private pomEnabled = true;
  private pomDepth = 0.055;
  private roughOverlayEnabled = true;
  private hazeIntensity = 0.48;
  private godRayIntensity = 0.55;
  private smokeIntensity = 0.45;
  private materialDebugMode: MaterialDebugMode = "normal";

  private readonly roughGroup = new THREE.Group();
  private readonly pomGroup = new THREE.Group();
  private readonly hazeGroup = new THREE.Group();
  private readonly godRayGroup = new THREE.Group();
  private readonly smokeGroup = new THREE.Group();

  private readonly roughShowGroups = new Map<ShowWorldId, THREE.Group>();
  private readonly pomShowGroups = new Map<ShowWorldId, THREE.Group>();
  private readonly pomPanelHinges: PopupHinge[] = [];
  private readonly pomUniforms: TslPomUniforms[] = [];
  private readonly hazeMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly godRayUniforms: TslGodRayUniforms[] = [];
  private readonly smokeWisps: SmokeWisp[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(parentRoot: THREE.Group) {
    this.group.name = "StudioMaterialsAtmosphere3D";
    parentRoot.add(this.group);

    this.roughGroup.name = "RoughCardboardFlats";
    this.pomGroup.name = "PomReliefShowcase";
    this.hazeGroup.name = "AerialHazeLayers";
    this.godRayGroup.name = "StageGodRays";
    this.smokeGroup.name = "StageSmokeWisps";
    this.group.add(
      this.roughGroup,
      this.pomGroup,
      this.hazeGroup,
      this.godRayGroup,
      this.smokeGroup,
    );

    this.buildRoughFlats();
    this.buildPomPanels();
    this.buildAerialHaze();
    this.buildGodRays();
    this.buildSmokeWisps();
    this.syncVisibilityAndUniforms();
  }

  private buildRoughFlats(): void {
    const flatGeo = new THREE.PlaneGeometry(1.75, 2.25);
    this.geometries.push(flatGeo);

    for (const showId of ["studio-404", "macdonald-farm"] as const) {
      const showGrp = new THREE.Group();
      showGrp.name = `RoughFlats:${showId}`;
      for (const side of ["left", "right"] as const) {
        const tex = makeRoughCardboardTexture(showId, side);
        if (tex) this.textures.push(tex);
        const mat = new THREE.MeshStandardMaterial({
          color: tex ? "#ffffff" : "#efe3cc",
          ...(tex ? { map: tex } : {}),
          roughness: 0.9,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
        this.materials.push(mat);

        const mesh = new THREE.Mesh(flatGeo, mat);
        mesh.position.set(side === "left" ? -4.85 : 4.85, 1.12, -3.55);
        mesh.rotation.y = side === "left" ? 0.28 : -0.28;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        showGrp.add(mesh);
      }
      this.roughShowGroups.set(showId, showGrp);
      this.roughGroup.add(showGrp);
    }
  }

  private buildPomPanels(): void {
    const panelGeo = new THREE.PlaneGeometry(1.65, 1.95);
    panelGeo.computeTangents();
    this.geometries.push(panelGeo);

    for (const showId of ["studio-404", "macdonald-farm"] as const) {
      const showGrp = new THREE.Group();
      showGrp.name = `PomPanels:${showId}`;
      const maps = makePomMaps(showId);
      if (maps.albedo) this.textures.push(maps.albedo);
      if (maps.heightRough) this.textures.push(maps.heightRough);

      const uPomDepth = uniform(this.pomDepth);
      const uSunDir = uniform(new THREE.Vector3(-0.4, 0.72, 0.56).normalize());
      const uDebugMode = uniform(0);
      this.pomUniforms.push({ uPomDepth, uSunDir, uDebugMode });

      const mat = new MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      mat.colorNode = Fn(() => {
        const baseUv = uv();
        const N = normalWorld.normalize();
        const T = tangentWorld.normalize();
        const B = cross(N, T).normalize();

        const viewWorld = cameraPosition.sub(positionWorld).normalize();
        const viewTs = vec3(dot(T, viewWorld), dot(B, viewWorld), dot(N, viewWorld)).normalize();
        const lightWorld = uSunDir.normalize();
        const lightTs = vec3(dot(T, lightWorld), dot(B, lightWorld), dot(N, lightWorld)).normalize();

        const ndotv = max(float(0.16), abs(viewTs.z));
        const p = viewTs.xy.div(ndotv).mul(uPomDepth);
        const stepCount = 8;
        const layerDepth = float(1.0 / stepCount);
        const deltaUv = p.div(float(stepCount));

        let hitUv: Node<"vec2"> = baseUv;
        let hitFound: Node<"float"> = float(0.0);

        if (maps.heightRough) {
          for (let i = 1; i <= stepCount; i++) {
            const sampleUv = clamp(baseUv.sub(deltaUv.mul(float(i))), vec2(0.002), vec2(0.998));
            const h = texture(maps.heightRough, sampleUv).r;
            const curLayer = layerDepth.mul(float(i));
            const mapDepth = float(1.0).sub(h);
            const crossed = smoothstep(mapDepth.sub(0.02), mapDepth.add(0.02), curLayer);
            const firstCross = crossed.mul(float(1.0).sub(hitFound));
            hitUv = mix(hitUv, sampleUv, firstCross);
            hitFound = max(hitFound, crossed);
          }
        }
        const marchedUv: Node<"vec2"> = mix(baseUv, hitUv, smoothstep(0.0, 0.002, uPomDepth));
        const hrSample = maps.heightRough
          ? texture(maps.heightRough, marchedUv)
          : vec3(0.5, 0.85, 0.0);
        const hitH = hrSample.r;
        const roughness = clamp(hrSample.g, 0.35, 0.98);
        const albedo = maps.albedo
          ? texture(maps.albedo, marchedUv).rgb
          : vec3(0.45, 0.34, 0.28);

        // Height-derived tangent normal
        const eps = float(1.0 / 256.0);
        const hL = maps.heightRough
          ? texture(maps.heightRough, clamp(marchedUv.sub(vec2(eps, 0.0)), vec2(0.0), vec2(1.0))).r
          : float(0.5);
        const hR = maps.heightRough
          ? texture(maps.heightRough, clamp(marchedUv.add(vec2(eps, 0.0)), vec2(0.0), vec2(1.0))).r
          : float(0.5);
        const hD = maps.heightRough
          ? texture(maps.heightRough, clamp(marchedUv.sub(vec2(0.0, eps)), vec2(0.0), vec2(1.0))).r
          : float(0.5);
        const hU = maps.heightRough
          ? texture(maps.heightRough, clamp(marchedUv.add(vec2(0.0, eps)), vec2(0.0), vec2(1.0))).r
          : float(0.5);
        const slopeScale = float(2.6).add(uPomDepth.mul(36.0));
        const nTs = vec3(hL.sub(hR).mul(slopeScale), hD.sub(hU).mul(slopeScale), float(1.0)).normalize();

        // 4-step light-ray self-shadowing
        let occ: Node<"float"> = float(0.0);
        if (maps.heightRough) {
          const lDelta = lightTs.xy.div(max(float(0.2), abs(lightTs.z))).mul(uPomDepth.mul(0.25));
          for (let s = 1; s <= 4; s++) {
            const sUv = clamp(marchedUv.add(lDelta.mul(float(s))), vec2(0.002), vec2(0.998));
            const sh = texture(maps.heightRough, sUv).r;
            const rayH = hitH.add(float(s * 0.12));
            occ = max(occ, max(float(0.0), sh.sub(rayH)).mul(2.0));
          }
        }
        const shadow = clamp(float(1.0).sub(occ.mul(0.65)), 0.28, 1.0);
        const ndotl = max(float(0.0), dot(nTs, lightTs));
        const halfVec = lightTs.add(viewTs).normalize();
        const spec = pow(max(float(0.0), dot(nTs, halfVec)), float(12.0)).mul(float(1.0).sub(roughness)).mul(0.22);
        const litColor = albedo.mul(vec3(0.36, 0.32, 0.29).add(vec3(1.0, 0.94, 0.85).mul(ndotl).mul(shadow))).add(vec3(1.0, 0.94, 0.85).mul(spec).mul(shadow));

        // Debug mode 1: POM Height false-color
        const lowCol = vec3(0.10, 0.14, 0.38);
        const midCol = vec3(0.84, 0.36, 0.20);
        const hiCol = vec3(0.98, 0.94, 0.78);
        const hCol = mix(
          mix(lowCol, midCol, clamp(hitH.mul(2.0), 0.0, 1.0)),
          hiCol,
          clamp(hitH.sub(0.5).mul(2.0), 0.0, 1.0),
        );

        // Debug mode 2: Roughness channel
        const rCol = vec3(roughness, roughness, roughness);

        const isHeight = smoothstep(0.5, 1.0, uDebugMode).mul(float(1.0).sub(smoothstep(1.5, 2.0, uDebugMode)));
        const isRough = smoothstep(1.5, 2.0, uDebugMode);
        return mix(mix(litColor, hCol, isHeight), rCol, isRough);
      })();

      this.materials.push(mat);

      for (const side of [-1, 1] as const) {
        const yawPivot = new THREE.Group();
        yawPivot.position.set(side * 2.55, 0.005, -3.85);
        yawPivot.rotation.y = side * -0.14;
        const hingePivot = new THREE.Group();
        const panel = new THREE.Mesh(panelGeo, mat);
        panel.position.set(0, 0.975, 0);
        hingePivot.add(panel);
        yawPivot.add(hingePivot);
        showGrp.add(yawPivot);
        this.pomPanelHinges.push(new PopupHinge(hingePivot, { foldLayer: 2, initiallyUp: true }));
      }

      this.pomShowGroups.set(showId, showGrp);
      this.pomGroup.add(showGrp);
    }
  }

  private buildAerialHaze(): void {
    const hazeGeo = new THREE.PlaneGeometry(14.0, 4.4);
    this.geometries.push(hazeGeo);
    const layers = [
      { z: -2.4, color: "#ffdcb4", opacity: 0.055 },
      { z: -4.2, color: "#9eb8d8", opacity: 0.095 },
    ];
    for (const l of layers) {
      const mat = new THREE.MeshBasicMaterial({
        color: l.color,
        transparent: true,
        opacity: l.opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.hazeMaterials.push(mat);
      this.materials.push(mat);
      const mesh = new THREE.Mesh(hazeGeo, mat);
      mesh.position.set(0, 2.0, l.z);
      mesh.renderOrder = 30;
      this.hazeGroup.add(mesh);
    }
  }

  private buildGodRays(): void {
    const beamGeo = new THREE.CylinderGeometry(0.18, 1.35, 5.4, 18, 1, true);
    this.geometries.push(beamGeo);

    for (const [x, rotZ] of [
      [-2.1, -0.28],
      [2.1, 0.28],
    ] as const) {
      const uIntensity = uniform(this.godRayIntensity);
      const uTime = uniform(0);
      this.godRayUniforms.push({ uIntensity, uTime });

      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      mat.colorNode = uniform(new THREE.Color("#ffe3ad"));
      mat.opacityNode = Fn(() => {
        const v = uv();
        const edgeSoft = pow(abs(dot(normalView.normalize(), positionViewDirection.normalize())), float(1.6));
        const verticalFade = smoothstep(0.0, 0.22, v.y).mul(smoothstep(1.0, 0.15, v.y));
        const shimmer = float(0.86).add(float(0.14).mul(sin(uTime.mul(1.4).add(v.x.mul(12.56)).add(v.y.mul(4.0)))));
        return clamp(edgeSoft.mul(verticalFade).mul(shimmer).mul(uIntensity).mul(0.24), 0.0, 0.36);
      })();

      this.materials.push(mat);
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.position.set(x, 2.45, -1.2);
      mesh.rotation.set(0.14, 0, rotZ);
      mesh.renderOrder = 34;
      this.godRayGroup.add(mesh);
    }
  }

  private buildSmokeWisps(): void {
    const wispTex = createSoftGlowTexture("rgba(244, 240, 234, 0.36)", "rgba(220, 216, 210, 0.0)");
    if (wispTex) this.textures.push(wispTex);

    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        ...(wispTex ? { map: wispTex } : {}),
        color: "#f2ece2",
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      this.materials.push(mat);
      const sprite = new THREE.Sprite(mat);
      const baseX = -2.8 + i * 0.8;
      const baseY = 0.45 + (i % 3) * 0.35;
      const baseZ = -2.3 + (i % 2) * 0.55;
      sprite.position.set(baseX, baseY, baseZ);
      sprite.scale.set(1.15, 0.85, 1);
      sprite.renderOrder = 35;
      this.smokeGroup.add(sprite);
      this.smokeWisps.push({
        sprite,
        mat,
        baseX,
        baseY,
        baseZ,
        phase: i * 0.82,
        speed: 0.24 + (i % 3) * 0.08,
      });
    }
  }

  private syncVisibilityAndUniforms(): void {
    const activeShow = getShowWorldForStage(this.activeWorldId);
    const hideLegacyFlats = isStudio404V8Location(this.activeWorldId);
    this.roughGroup.visible = !hideLegacyFlats && this.roughOverlayEnabled;
    for (const [showId, grp] of this.roughShowGroups) {
      grp.visible = showId === activeShow;
    }
    this.pomGroup.visible = !hideLegacyFlats;
    for (const [showId, grp] of this.pomShowGroups) {
      grp.visible = showId === activeShow;
    }

    const debugIdx = this.materialDebugMode === "pom-height" ? 1 : this.materialDebugMode === "roughness" ? 2 : 0;
    const effectiveDepth = this.pomEnabled ? this.pomDepth : 0.0;
    for (const u of this.pomUniforms) {
      u.uPomDepth.value = effectiveDepth;
      u.uDebugMode.value = debugIdx;
    }

    this.hazeGroup.visible = !hideLegacyFlats && this.hazeIntensity > 0.01;
    for (let i = 0; i < this.hazeMaterials.length; i++) {
      const baseOp = i === 0 ? 0.075 : 0.125;
      this.hazeMaterials[i]!.opacity = baseOp * this.hazeIntensity;
    }

    this.godRayGroup.visible = this.godRayIntensity > 0.01;
    for (const u of this.godRayUniforms) {
      u.uIntensity.value = this.godRayIntensity;
    }

    this.smokeGroup.visible = this.smokeIntensity > 0.01;
  }

  update(params: {
    readonly worldId: StageWorldId;
    readonly timeSec: number;
    readonly sunDir?: THREE.Vector3;
    readonly foldFlat?: boolean;
  }): void {
    if (this.activeWorldId !== params.worldId) {
      this.activeWorldId = params.worldId;
      this.syncVisibilityAndUniforms();
    }
    const foldFlat = Boolean(params.foldFlat);
    for (const hinge of this.pomPanelHinges) {
      hinge.setState(true, foldFlat);
    }

    if (params.sunDir) {
      for (const u of this.pomUniforms) {
        u.uSunDir.value.copy(params.sunDir).normalize();
      }
    }

    for (const u of this.godRayUniforms) {
      u.uTime.value = params.timeSec;
    }

    if (this.smokeGroup.visible) {
      for (const w of this.smokeWisps) {
        const cycle = (params.timeSec * w.speed + w.phase) % 1;
        w.sprite.position.set(
          w.baseX + Math.sin(params.timeSec * 0.55 + w.phase) * 0.28,
          w.baseY + cycle * 1.45,
          w.baseZ + Math.cos(params.timeSec * 0.42 + w.phase) * 0.16,
        );
        const s = 0.85 + cycle * 0.85;
        w.sprite.scale.set(s * 1.25, s * 0.9, 1);
        const envelope = Math.sin(cycle * Math.PI);
        w.mat.opacity = 0.22 * this.smokeIntensity * envelope;
      }
    }
  }

  getTelemetry(): StudioMaterialsTelemetry {
    return {
      worldId: this.activeWorldId,
      pomEnabled: this.pomEnabled,
      pomDepth: this.pomDepth,
      roughOverlayEnabled: this.roughOverlayEnabled,
      hazeIntensity: this.hazeIntensity,
      godRayIntensity: this.godRayIntensity,
      smokeIntensity: this.smokeIntensity,
      materialDebugMode: this.materialDebugMode,
    };
  }

  isRoughOverlayEnabled(): boolean {
    return this.roughOverlayEnabled;
  }

  setRoughOverlayEnabled(enabled: boolean): void {
    this.roughOverlayEnabled = Boolean(enabled);
    this.syncVisibilityAndUniforms();
  }

  isPomEnabled(): boolean {
    return this.pomEnabled;
  }

  setPomEnabled(enabled: boolean): void {
    this.pomEnabled = Boolean(enabled);
    this.syncVisibilityAndUniforms();
  }

  getPomDepth(): number {
    return this.pomDepth;
  }

  setPomDepth(depth: number): void {
    this.pomDepth = clampPomDepth(depth);
    this.syncVisibilityAndUniforms();
  }

  getHazeIntensity(): number {
    return this.hazeIntensity;
  }

  setHazeIntensity(intensity: number): void {
    this.hazeIntensity = clamp01(intensity);
    this.syncVisibilityAndUniforms();
  }

  getGodRayIntensity(): number {
    return this.godRayIntensity;
  }

  setGodRayIntensity(intensity: number): void {
    this.godRayIntensity = clamp01(intensity);
    this.syncVisibilityAndUniforms();
  }

  getSmokeIntensity(): number {
    return this.smokeIntensity;
  }

  setSmokeIntensity(intensity: number): void {
    this.smokeIntensity = clamp01(intensity);
    this.syncVisibilityAndUniforms();
  }

  getMaterialDebugMode(): MaterialDebugMode {
    return this.materialDebugMode;
  }

  setMaterialDebugMode(mode: MaterialDebugMode): void {
    this.materialDebugMode = mode;
    this.syncVisibilityAndUniforms();
  }

  dispose(): void {
    for (const hinge of this.pomPanelHinges) hinge.dispose();
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
