/**
 * Live Emissive CRT / VU / On-Air Practicals Overlay (`moppet-choir-e9b.55`, `.69`).
 * Loads all 22 sockets from `public/worlds/studio-404/v8-rooms/sockets-v8.json`.
 * Batches all 19 CRT/scope/SMPTE/amber monitors into ONE InstancedMesh backed by a 4x2
 * multi-display animated broadcast atlas (8 unique 1979 displays + per-screen phosphor phase)
 * so no two rear-rack CRTs look like cloned sine waves, plus dynamic VU/On-Air/Standby feeds.
 */
import * as THREE from "three";
import type { Vec3Tuple } from "../../core/WorldData.ts";

interface SocketSpec {
  readonly id: string;
  readonly zoneId: string;
  readonly nodeName: string;
  readonly kind: string;
  readonly position: Vec3Tuple;
  readonly size: readonly [number, number];
  readonly normal: Vec3Tuple;
  readonly defaultEmissiveHex: string;
}

interface SocketsManifest {
  readonly sockets?: readonly SocketSpec[];
}

interface CanvasFeed {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly tex: THREE.CanvasTexture;
  readonly mat: THREE.MeshStandardMaterial;
  readonly baseEmissive: number;
}

interface MountedSocket {
  readonly spec: SocketSpec;
  readonly mesh: THREE.Mesh | null;
  readonly kind: string;
  readonly isAtlasCrt: boolean;
  readonly tileIndex: number;
  readonly seed: number;
  readonly matrix: THREE.Matrix4;
  visible: boolean;
}

const MAX_CRT_INSTANCES = 32;
const ATLAS_COLS = 4;
const ATLAS_ROWS = 2;
const TILE_W = 128;
const TILE_H = 128;

const DEFAULT_UP = new THREE.Vector3(0, 1, 0);
const WORLD_Z = new THREE.Vector3(0, 0, 1);
const NORMAL_VEC = new THREE.Vector3();
const RIGHT_VEC = new THREE.Vector3();
const UP_VEC = new THREE.Vector3();
const BASIS_MAT = new THREE.Matrix4();
const POS_VEC = new THREE.Vector3();
const QUAT_TMP = new THREE.Quaternion();
const SCALE_VEC = new THREE.Vector3();
const SHARED_CRT_TIME = { value: 0 };

const CRT_SCREEN_KINDS = new Set([
  "crt_screen",
  "hertz_crt",
  "oscilloscope",
  "smpte_bars",
  "amber_program",
]);

// Cycle generic `crt_screen` sockets across diverse diagnostic/scope/spectrum/radar tiles.
const CRT_VARIETY_CYCLE = [0, 3, 4, 6, 7, 5, 3, 4, 0, 6, 7, 5, 3, 4];

function resolveAtlasTile(kind: string, crtOrderIdx: number): number {
  if (kind === "smpte_bars") return 1;
  if (kind === "amber_program") return 2;
  if (kind === "oscilloscope") return 3;
  if (kind === "hertz_crt") return 5;
  return CRT_VARIETY_CYCLE[crtOrderIdx % CRT_VARIETY_CYCLE.length] ?? 0;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export class SocketsOverlay {
  readonly root = new THREE.Group();

  private readonly sharedPlane = new THREE.PlaneGeometry(1, 1);
  private readonly crtGeo = new THREE.PlaneGeometry(1, 1);
  private readonly crtTileAttr: THREE.InstancedBufferAttribute;
  private readonly crtSeedAttr: THREE.InstancedBufferAttribute;
  private readonly crtAtlasCanvas: HTMLCanvasElement;
  private readonly crtAtlasCtx: CanvasRenderingContext2D;
  private readonly crtAtlasTex: THREE.CanvasTexture;
  private readonly crtAtlasMat: THREE.MeshStandardMaterial;
  private readonly crtInstancedMesh: THREE.InstancedMesh;

  private readonly feeds = new Map<string, CanvasFeed>();
  private readonly sockets: MountedSocket[] = [];
  private loaded = false;
  private accumSec = 0;
  private lastPerforming = false;
  private lastScale = 1.0;

  constructor() {
    this.root.name = "LiveSocketsV8";
    this.root.userData.s404NoAO = true;

    this.crtAtlasCanvas = document.createElement("canvas");
    this.crtAtlasCanvas.width = TILE_W * ATLAS_COLS;
    this.crtAtlasCanvas.height = TILE_H * ATLAS_ROWS;
    this.crtAtlasCtx = this.crtAtlasCanvas.getContext("2d")!;

    this.crtAtlasTex = new THREE.CanvasTexture(this.crtAtlasCanvas);
    this.crtAtlasTex.colorSpace = THREE.SRGBColorSpace;
    this.crtAtlasTex.minFilter = THREE.LinearFilter;
    this.crtAtlasTex.magFilter = THREE.LinearFilter;

    this.crtAtlasMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x090b0d),
      roughness: 0.22,
      metalness: 0.05,
      map: this.crtAtlasTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.crtAtlasTex,
      emissiveIntensity: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.crtAtlasMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCrtTime = SHARED_CRT_TIME;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute vec2 aTileOffset;
          attribute float aCrtSeed;
          varying vec2 vS404LocalUv;
          varying float vS404CrtSeed;`,
        )
        .replace(
          "#include <uv_vertex>",
          `#include <uv_vertex>
          #ifdef USE_MAP
            vMapUv = vec2(vMapUv.x * 0.25 + aTileOffset.x, vMapUv.y * 0.5 + aTileOffset.y);
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = vec2(vEmissiveMapUv.x * 0.25 + aTileOffset.x, vEmissiveMapUv.y * 0.5 + aTileOffset.y);
          #endif
          vS404LocalUv = uv;
          vS404CrtSeed = aCrtSeed;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uCrtTime;
          varying vec2 vS404LocalUv;
          varying float vS404CrtSeed;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float crtCoord = vS404LocalUv.y * 46.0;
          float crtFootprint = fwidth(crtCoord);
          float crtKeep = 1.0 - smoothstep(0.25, 0.55, crtFootprint);
          float crtScan = mix(0.86, 0.72 + 0.28 * sin(crtCoord * 6.2831853), crtKeep);
          float rollPhase = fract(vS404LocalUv.y + uCrtTime * (0.28 + vS404CrtSeed * 0.16) + vS404CrtSeed);
          float crtRoll = exp(-pow(rollPhase - 0.5, 2.0) * 18.0) * 0.16;
          vec2 crtCentered = (vS404LocalUv - 0.5) * 2.0;
          float crtVig = 1.0 - smoothstep(0.72, 1.36, dot(crtCentered, crtCentered)) * 0.36;
          float crtNdv = abs(dot(normalize(normal), normalize(vViewPosition)));
          float crtGlass = pow(1.0 - crtNdv, 3.4) * 0.09;
          totalEmissiveRadiance = totalEmissiveRadiance * crtScan * (1.0 + crtRoll) * crtVig + vec3(0.42, 0.60, 0.56) * crtGlass;`,
        );
    };
    this.crtAtlasMat.customProgramCacheKey = () => "s404-crt-atlas-v2";

    const tiles = new Float32Array(MAX_CRT_INSTANCES * 2);
    const seeds = new Float32Array(MAX_CRT_INSTANCES);
    this.crtTileAttr = new THREE.InstancedBufferAttribute(tiles, 2);
    this.crtSeedAttr = new THREE.InstancedBufferAttribute(seeds, 1);
    this.crtGeo.setAttribute("aTileOffset", this.crtTileAttr);
    this.crtGeo.setAttribute("aCrtSeed", this.crtSeedAttr);

    this.crtInstancedMesh = new THREE.InstancedMesh(
      this.crtGeo,
      this.crtAtlasMat,
      MAX_CRT_INSTANCES,
    );
    this.crtInstancedMesh.name = "Sockets_CRTAtlasPool";
    this.crtInstancedMesh.count = 0;
    this.crtInstancedMesh.castShadow = false;
    this.crtInstancedMesh.receiveShadow = false;
    this.crtInstancedMesh.frustumCulled = false;
    this.crtInstancedMesh.userData.s404NoAO = true;
  }

  getCount(): number {
    return this.sockets.length;
  }

  getVisibleCount(): number {
    let n = 0;
    for (const s of this.sockets) {
      if (s.visible) n++;
    }
    return n;
  }

  async load(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load sockets manifest ${url} (${res.status})`);
    }
    const raw = (await res.json()) as SocketsManifest;
    this.clear();

    this.root.add(this.crtInstancedMesh);

    const list = raw.sockets ?? [];
    const suppressedSocketIds = new Set([
      "z02-on-air",
      "z02-standby",
      "z02-booth-mon-l",
      "z02-booth-mon-r",
    ]);
    let crtVarietyIdx = 0;

    for (const spec of list) {
      if (suppressedSocketIds.has(spec.id)) continue;
      NORMAL_VEC.set(spec.normal[0], spec.normal[1], spec.normal[2]);
      if (NORMAL_VEC.lengthSq() < 1e-4) NORMAL_VEC.set(0, 0, 1);
      NORMAL_VEC.normalize();

      // Offset +28 mm along surface normal so quads sit cleanly proud of GLB emissive backing meshes without z-fighting.
      POS_VEC.set(
        spec.position[0] + NORMAL_VEC.x * 0.028,
        spec.position[1] + NORMAL_VEC.y * 0.028,
        spec.position[2] + NORMAL_VEC.z * 0.028,
      );
      const upHint = Math.abs(NORMAL_VEC.y) > 0.95 ? WORLD_Z : DEFAULT_UP;
      RIGHT_VEC.crossVectors(upHint, NORMAL_VEC).normalize();
      UP_VEC.crossVectors(NORMAL_VEC, RIGHT_VEC).normalize();
      BASIS_MAT.makeBasis(RIGHT_VEC, UP_VEC, NORMAL_VEC);
      QUAT_TMP.setFromRotationMatrix(BASIS_MAT);
      SCALE_VEC.set(spec.size[0], spec.size[1], 1);

      const matrix = new THREE.Matrix4().compose(POS_VEC, QUAT_TMP, SCALE_VEC);
      const isAtlasCrt = CRT_SCREEN_KINDS.has(spec.kind);

      if (isAtlasCrt) {
        const tileIndex = resolveAtlasTile(spec.kind, crtVarietyIdx);
        if (spec.kind === "crt_screen") crtVarietyIdx++;
        this.sockets.push({
          spec,
          mesh: null,
          kind: spec.kind,
          isAtlasCrt: true,
          tileIndex,
          seed: hashString(spec.id),
          matrix,
          visible: true,
        });
      } else {
        const feed = this.getOrCreateFeed(spec.kind, spec.defaultEmissiveHex);
        const mesh = new THREE.Mesh(this.sharedPlane, feed.mat);
        mesh.name = `Socket_${spec.id}`;
        mesh.position.copy(POS_VEC);
        mesh.quaternion.copy(QUAT_TMP);
        mesh.scale.copy(SCALE_VEC);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.userData.s404NoAO = true;
        this.root.add(mesh);
        this.sockets.push({
          spec,
          mesh,
          kind: spec.kind,
          isAtlasCrt: false,
          tileIndex: 0,
          seed: hashString(spec.id),
          matrix,
          visible: true,
        });
      }
    }

    this.rebuildCrtInstances();
    this.loaded = true;
    this.redrawDynamicFeeds(0, 0, false, 1.0);
  }

  private rebuildCrtInstances(): void {
    let count = 0;
    for (const entry of this.sockets) {
      if (!entry.isAtlasCrt || !entry.visible || count >= MAX_CRT_INSTANCES) continue;
      const col = entry.tileIndex % ATLAS_COLS;
      const row = Math.floor(entry.tileIndex / ATLAS_COLS);
      // CanvasTexture has flipY=true: canvas row 0 is UV v in [0.5, 1.0], row 1 is [0.0, 0.5].
      const uOff = col / ATLAS_COLS;
      const vOff = 1 - (row + 1) / ATLAS_ROWS;

      this.crtInstancedMesh.setMatrixAt(count, entry.matrix);
      this.crtTileAttr.setXY(count, uOff, vOff);
      this.crtSeedAttr.setX(count, entry.seed);
      count++;
    }
    this.crtInstancedMesh.count = count;
    this.crtInstancedMesh.instanceMatrix.needsUpdate = true;
    this.crtTileAttr.needsUpdate = true;
    this.crtSeedAttr.needsUpdate = true;
  }

  setVisibleZones(zones: ReadonlySet<string>): void {
    let anyAtlasChanged = false;
    for (const entry of this.sockets) {
      const nextVis = zones.has(entry.spec.zoneId);
      if (entry.mesh) {
        entry.mesh.visible = nextVis;
      }
      if (entry.isAtlasCrt && entry.visible !== nextVis) {
        anyAtlasChanged = true;
      }
      entry.visible = nextVis;
    }
    if (anyAtlasChanged) {
      this.rebuildCrtInstances();
    }
  }

  update(dt: number, elapsed: number, masterLevel: number, performing: boolean, emissiveScale: number): void {
    if (!this.loaded) return;
    SHARED_CRT_TIME.value = elapsed % 3600;

    this.accumSec += dt;
    const stateChanged = performing !== this.lastPerforming || Math.abs(emissiveScale - this.lastScale) > 0.02;
    if (this.accumSec < 0.055 && !stateChanged) return;

    this.accumSec = 0;
    this.lastPerforming = performing;
    this.lastScale = emissiveScale;
    this.redrawDynamicFeeds(elapsed, masterLevel, performing, emissiveScale);
  }

  private getOrCreateFeed(kind: string, hexColor: string): CanvasFeed {
    const existing = this.feeds.get(kind);
    if (existing) return existing;

    const canvas = document.createElement("canvas");
    canvas.width = kind === "vu_meter" ? 256 : 128;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;

    const baseEmissive =
      kind === "on_air_box" ? 1.48 : kind === "standby_box" ? 1.12 : kind === "vu_meter" ? 0.92 : 1.0;

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x090b0d),
      roughness: 0.22,
      metalness: 0.05,
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: baseEmissive,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const feed: CanvasFeed = { canvas, ctx, tex, mat, baseEmissive };
    this.feeds.set(kind, feed);
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = hexColor;
    ctx.fillRect(6, 6, canvas.width - 12, canvas.height - 12);
    tex.needsUpdate = true;
    return feed;
  }

  private drawAtlasTile(tileIdx: number, elapsed: number, lvl: number, performing: boolean): void {
    const col = tileIdx % ATLAS_COLS;
    const row = Math.floor(tileIdx / ATLAS_COLS);
    const ox = col * TILE_W;
    const oy = row * TILE_H;
    const w = TILE_W;
    const h = TILE_H;
    const ctx = this.crtAtlasCtx;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, w, h);
    ctx.clip();
    ctx.translate(ox, oy);

    if (tileIdx === 0) {
      // Tile 0: P31 Green Dual-Trace Scope
      ctx.fillStyle = "#071410";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(52,211,153,0.16)";
      ctx.lineWidth = 1;
      for (let g = 24; g < w; g += 24) {
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const amp = performing ? 14 + lvl * 28 : 9;
      const spd = performing ? 8.5 : 2.1;
      ctx.strokeStyle = "rgba(16,185,129,0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = h * 0.5 + Math.sin(x * 0.11 - elapsed * spd * 0.7) * amp * 0.7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = h * 0.5 + Math.sin(x * 0.14 + elapsed * spd) * amp * Math.cos(x * 0.025 + elapsed);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (tileIdx === 1) {
      // Tile 1: SMPTE Color Bars
      ctx.fillStyle = "#080b0e";
      ctx.fillRect(0, 0, w, h);
      const pad = 6;
      const bw = (w - pad * 2) / 7;
      const bars = ["#8a8a8a", "#967e16", "#16828e", "#1a8832", "#86227e", "#8a1c1c", "#1e3494"];
      for (let i = 0; i < bars.length; i++) {
        ctx.fillStyle = bars[i]!;
        ctx.fillRect(pad + i * bw, pad, bw + 0.5, (h - pad * 2) * 0.72);
      }
      ctx.fillStyle = "#10141a";
      ctx.fillRect(pad, pad + (h - pad * 2) * 0.72, w - pad * 2, (h - pad * 2) * 0.28);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(pad + 6, h - 18, 22, 6);
    } else if (tileIdx === 2) {
      // Tile 2: Amber Program Slate + Live Timecode
      ctx.fillStyle = "#191008";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 14px monospace";
      ctx.fillText("STUDIO 404", 16, 36);
      ctx.fillStyle = "#f59e0b";
      ctx.font = "11px monospace";
      ctx.fillText("CH-1 PGM", 16, 56);
      const frames = Math.floor(elapsed * 30) % 30;
      const secs = Math.floor(elapsed) % 60;
      const mins = Math.floor(elapsed / 60) % 60;
      const tc = `00:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
      ctx.fillStyle = performing ? "#fde68a" : "#d97706";
      ctx.fillText(tc, 16, 82);
      ctx.fillStyle = performing ? "#ef4444" : "#92400e";
      ctx.fillRect(16, 94, performing ? 42 : 24, 6);
    } else if (tileIdx === 3) {
      // Tile 3: Lissajous X-Y Stereo Vectorscope
      ctx.fillStyle = "#06130f";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(16,185,129,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 42, 0, Math.PI * 2);
      ctx.moveTo(w / 2, 10);
      ctx.lineTo(w / 2, h - 10);
      ctx.moveTo(10, h / 2);
      ctx.lineTo(w - 10, h / 2);
      ctx.stroke();

      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      const r = performing ? 22 + lvl * 20 : 28;
      const phase = elapsed * (performing ? 3.4 : 0.9);
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const x = w * 0.5 + Math.sin(a * 2 + phase) * r;
        const y = h * 0.5 + Math.cos(a * 3 + phase * 0.7) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (tileIdx === 4) {
      // Tile 4: 10-Band Audio Spectrum Analyzer
      ctx.fillStyle = "#0c1114";
      ctx.fillRect(0, 0, w, h);
      const bands = 10;
      const gap = 3;
      const bw = (w - 18 - gap * (bands - 1)) / bands;
      for (let i = 0; i < bands; i++) {
        const val = performing
          ? 0.22 + 0.75 * Math.abs(Math.sin(elapsed * 6.5 + i * 0.9)) * lvl
          : 0.18 + 0.24 * Math.abs(Math.sin(elapsed * 1.6 + i * 0.8));
        const bh = Math.max(8, val * (h - 24));
        const x = 9 + i * (bw + gap);
        ctx.fillStyle = val > 0.72 ? "#f97316" : val > 0.45 ? "#facc15" : "#34d399";
        ctx.fillRect(x, h - 12 - bh, bw, bh);
        ctx.fillStyle = "#fef3c7";
        ctx.fillRect(x, h - 15 - bh, bw, 2);
      }
    } else if (tileIdx === 5) {
      // Tile 5: Amber Frequency Sweep & Pulse Train (Hertz CRT)
      ctx.fillStyle = "#171007";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(245,158,11,0.18)";
      ctx.lineWidth = 1;
      for (let g = 24; g < w; g += 24) {
        ctx.beginPath();
        ctx.moveTo(g, 0);
        ctx.lineTo(g, h);
        ctx.stroke();
      }
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      const amp = performing ? 16 + lvl * 24 : 11;
      for (let x = 0; x <= w; x += 3) {
        const chirp = 0.05 + (x / w) * 0.19;
        const y = h * 0.5 + Math.sin(x * chirp - elapsed * 6.2) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (tileIdx === 6) {
      // Tile 6: Cyan-Emerald Radar / Signal Phase Matrix
      ctx.fillStyle = "#061518";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(45,212,191,0.28)";
      ctx.lineWidth = 1;
      for (const r of [16, 30, 44]) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      const ang = elapsed * (performing ? 2.8 : 1.1);
      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      ctx.lineTo(w / 2 + Math.cos(ang) * 46, h / 2 + Math.sin(ang) * 46);
      ctx.stroke();
      ctx.fillStyle = "#99f6e4";
      ctx.fillRect(w / 2 + Math.cos(ang - 0.5) * 28 - 2, h / 2 + Math.sin(ang - 0.5) * 28 - 2, 4, 4);
    } else {
      // Tile 7: Triple-Channel Genlock & Square Pulse Calibration
      ctx.fillStyle = "#0d120a";
      ctx.fillRect(0, 0, w, h);
      const colors = ["#4ade80", "#fbbf24", "#38bdf8"];
      for (let ch = 0; ch < 3; ch++) {
        const baseY = 26 + ch * 36;
        ctx.strokeStyle = colors[ch]!;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let x = 8; x <= w - 8; x += 4) {
          const sq = Math.sin(x * (0.12 + ch * 0.05) + elapsed * (2.5 + ch * 1.4)) >= 0 ? -9 : 9;
          const y = baseY + sq * (performing ? 0.8 + lvl * 0.5 : 0.75);
          if (x === 8) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private redrawDynamicFeeds(
    elapsed: number,
    masterLevel: number,
    performing: boolean,
    emissiveScale: number,
  ): void {
    const lvl = Math.max(0.08, Math.min(1, masterLevel));

    this.crtAtlasMat.emissiveIntensity = 0.86 * emissiveScale;
    for (let t = 0; t < ATLAS_COLS * ATLAS_ROWS; t++) {
      this.drawAtlasTile(t, elapsed, lvl, performing);
    }
    this.crtAtlasTex.needsUpdate = true;

    for (const [kind, feed] of this.feeds) {
      const { ctx, canvas, tex, mat, baseEmissive } = feed;
      const w = canvas.width;
      const h = canvas.height;

      if (kind === "on_air_box") {
        const hot = performing ? 1.0 : 0.28;
        mat.emissiveIntensity = baseEmissive * emissiveScale * (performing ? 1.2 : 0.35);
        ctx.fillStyle = performing ? "#380808" : "#180909";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = performing ? "#ff5a4f" : "#6b2420";
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        ctx.fillStyle = performing ? "#ff7b6b" : `rgba(239, 68, 68, ${hot + 0.25})`;
        ctx.font = "bold 24px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ON AIR", w / 2, h / 2 + 1);
        tex.needsUpdate = true;
        continue;
      }

      if (kind === "standby_box") {
        const active = !performing;
        mat.emissiveIntensity = baseEmissive * emissiveScale * (active ? 1.0 : 0.3);
        ctx.fillStyle = active ? "#2b1c07" : "#140e06";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = active ? "#f59e0b" : "#6e470c";
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        ctx.fillStyle = active ? "#fcd34d" : "#78531a";
        ctx.font = "bold 20px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("STANDBY", w / 2, h / 2 + 1);
        tex.needsUpdate = true;
        continue;
      }

      if (kind === "vu_meter") {
        mat.emissiveIntensity = baseEmissive * emissiveScale;
        ctx.fillStyle = "#16110a";
        ctx.fillRect(0, 0, w, h);
        const channels = 12;
        const gap = 4;
        const barW = (w - 16 - gap * (channels - 1)) / channels;
        for (let i = 0; i < channels; i++) {
          const wave = performing
            ? 0.25 + 0.72 * Math.abs(Math.sin(elapsed * 7.2 + i * 0.7)) * lvl
            : 0.14 + 0.12 * Math.abs(Math.sin(elapsed * 1.4 + i * 0.6));
          const bh = Math.max(4, wave * (h - 14));
          const x = 8 + i * (barW + gap);
          ctx.fillStyle = wave > 0.75 ? "#ef4444" : wave > 0.5 ? "#f59e0b" : "#34d399";
          ctx.fillRect(x, h - 7 - bh, barW, bh);
        }
        tex.needsUpdate = true;
      }
    }
  }

  private clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]!);
    }
    for (const feed of this.feeds.values()) {
      feed.tex.dispose();
      feed.mat.dispose();
    }
    this.feeds.clear();
    this.sockets.length = 0;
    this.crtInstancedMesh.count = 0;
  }

  dispose(): void {
    this.clear();
    this.sharedPlane.dispose();
    this.crtGeo.dispose();
    this.crtAtlasTex.dispose();
    this.crtAtlasMat.dispose();
  }
}

void DEFAULT_UP;
