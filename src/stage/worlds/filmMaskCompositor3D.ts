/**
 * S-49: Film Compositing Masks (`#00FF00`/`#0000FF` Chroma Key + `#FF00FF` Pink Socket Animation).
 *
 * 100% hardware WebGL2 + NodeBuilder (`three@0.187.0` / `three/tsl`) safe — zero `THREE.ShaderMaterial`.
 * Reads `public/worlds/studio-404/sockets.json` (`STUDIO_404_SOCKETS_MANIFEST`) and mounts 6
 * coordinate-aligned reactive `#FF00FF` socket displays onto the real Studio 404 stage sprites:
 *  - `crt_screen`, `eq_visor`, `on_air_box`, `vu_meter`, `led_7seg`, `footlight_filament`
 *  - Mode G (`#00FF00`) & Mode B (`#0000FF`) soft chroma-key + spill suppression (`uDespill`).
 *  - 4 live debug views (`composite`, `chroma-key`, `pink-sockets`, `blackout-sockets`) + telemetry.
 */
import * as THREE from "three";
import {
  abs,
  clamp,
  float,
  floor,
  Fn,
  max,
  min,
  mix,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import socketsManifestJson from "../../../public/worlds/studio-404/sockets.json" with { type: "json" };
import { getShowWorldForStage } from "../mapLocations.ts";
import { PaperFoldRig } from "../papercraft/studio404PapercraftSet3D.ts";
import { LiveCrtMonitorTexture } from "../papercraft/liveCrtMonitorTexture.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { isStudio404V8Location } from "./v8RoomRegistry.ts";

export type FilmMaskDebugMode =
  | "composite"
  | "chroma-key"
  | "pink-sockets"
  | "blackout-sockets";

export const FILM_MASK_DEBUG_MODES: readonly FilmMaskDebugMode[] = [
  "composite",
  "chroma-key",
  "pink-sockets",
  "blackout-sockets",
] as const;

export type FilmChromaKeyMode = "green" | "blue";
export type FilmSocketPattern =
  | "crt_screen"
  | "eq_visor"
  | "on_air_box"
  | "vu_meter"
  | "led_7seg"
  | "footlight_filament";

export interface FilmMaskSocketSpec {
  readonly id: string;
  readonly kind: FilmSocketPattern;
  readonly pattern: FilmSocketPattern;
  readonly label: string;
  readonly colorHex: string;
  readonly pos: readonly [number, number, number];
  readonly rot: readonly [number, number, number];
  readonly size: readonly [number, number];
}

export interface Studio404SocketsManifest {
  readonly schema: string;
  readonly worldId: string;
  readonly chromaModes: { readonly green: string; readonly blue: string };
  readonly socketKeyColor: string;
  readonly sockets: readonly Omit<FilmMaskSocketSpec, "pattern">[];
}

export const STUDIO_404_SOCKETS_MANIFEST =
  socketsManifestJson as unknown as Studio404SocketsManifest;

export const STUDIO_404_FILM_SOCKETS: readonly FilmMaskSocketSpec[] =
  STUDIO_404_SOCKETS_MANIFEST.sockets.map((s) => ({
    ...s,
    pattern: s.kind,
  }));

export interface FilmMaskTelemetry {
  readonly worldId: StageWorldId;
  readonly debugMode: FilmMaskDebugMode;
  readonly chromaMode: FilmChromaKeyMode;
  readonly socketGlowIntensity: number;
  readonly chromaDespill: number;
  readonly audioRms: number;
  readonly socketCount: number;
}

export interface FilmMaskCompositorController {
  getDebugMode(): FilmMaskDebugMode;
  setDebugMode(mode: FilmMaskDebugMode): void;
  getChromaMode(): FilmChromaKeyMode;
  setChromaMode(mode: FilmChromaKeyMode): void;
  getSocketGlowIntensity(): number;
  setSocketGlowIntensity(intensity: number): void;
  getChromaDespill(): number;
  setChromaDespill(despill: number): void;
  getAudioRms(): number;
  setAudioRms(rms: number): void;
  listSockets(): readonly FilmMaskSocketSpec[];
  getTelemetry(): FilmMaskTelemetry;
  /** Global Pop-Up Fold: sockets fold flat with the set they are mounted on (never hidden). */
  setFolded(folded: boolean): void;
  isFolded(): boolean;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clampGlow = (v: number): number => Math.max(0, Math.min(2, Number.isFinite(v) ? v : 1.25));

function makeSocketPlateTexture(kind: FilmSocketPattern): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  // Outer Mode G #00FF00 chroma-key border (live shader swaps to #0000FF in Mode B)
  ctx.fillStyle = "#00FF00";
  ctx.fillRect(0, 0, 256, 192);

  // Thin dark slate bezel
  ctx.fillStyle = "#181412";
  ctx.fillRect(8, 8, 240, 176);

  // Pure #FF00FF magenta socket aperture(s)
  ctx.fillStyle = "#FF00FF";
  if (kind === "vu_meter") {
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(20 + i * 56, 20, 44, 152);
    }
  } else if (kind === "on_air_box") {
    ctx.fillRect(16, 18, 224, 156);
    // Stencil crisp dark broadcast "ON AIR" lettering so the magenta lens glows cleanly behind it
    ctx.fillStyle = "#1E0909";
    ctx.font = "900 58px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ON AIR", 128, 100);
  } else if (kind === "led_7seg") {
    // Two circular indicator lamps matching `act01-standby-go.webp` + stenciled labels
    ctx.beginPath();
    ctx.arc(44, 96, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(174, 96, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#C8A682";
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("STBY", 78, 98);
    ctx.fillText("GO", 208, 98);
  } else if (kind === "footlight_filament") {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(28 + i * 50, 96, 20, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillRect(16, 16, 224, 160);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class FilmMaskCompositor3D implements FilmMaskCompositorController {
  readonly group = new THREE.Group();
  private activeWorldId: StageWorldId = "theater";
  private debugMode: FilmMaskDebugMode = "composite";
  private chromaMode: FilmChromaKeyMode = "green";
  private socketGlowIntensity = 1.25;
  private chromaDespill = 0.85;
  private audioRms = 0.25;
  private folded = false;
  private lastTimeSec = Number.NaN;
  private foldSnapPending = true;
  private readonly foldRig = new PaperFoldRig();
  private readonly liveCrt = new LiveCrtMonitorTexture();

  private readonly uDebugMode = uniform(0);
  private readonly uChromaMode = uniform(0);
  private readonly uSocketGlow = uniform(1.25);
  private readonly uDespill = uniform(0.85);
  private readonly uAudioRms = uniform(0.25);
  private readonly uTime = uniform(0);
  private readonly uBeatFlash = uniform(0);

  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(parentRoot: THREE.Group) {
    this.group.name = "FilmMaskCompositor3D";
    parentRoot.add(this.group);
    this.buildSocketPanels();
    this.syncVisibilityAndUniforms();
  }

  private buildSocketPanels(): void {
    for (const spec of STUDIO_404_FILM_SOCKETS) {
      const geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1]);
      this.geometries.push(geo);

      const plateTex = makeSocketPlateTexture(spec.kind);
      if (plateTex) this.textures.push(plateTex);
      const liveCrtTex = spec.kind === "crt_screen" ? this.liveCrt.texture : null;

      const accent = new THREE.Color(spec.colorHex);
      const kindId =
        spec.kind === "crt_screen"
          ? 0
          : spec.kind === "eq_visor"
            ? 1
            : spec.kind === "on_air_box"
              ? 2
              : spec.kind === "vu_meter"
                ? 3
                : spec.kind === "led_7seg"
                  ? 4
                  : 5;

      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        alphaTest: 0.02,
        side: THREE.FrontSide,
        toneMapped: false,
        depthWrite: false,
      });

      mat.colorNode = Fn(() => {
        const v = uv();
        const baseRgb = plateTex ? texture(plateTex, v).rgb : vec3(0.18, 0.16, 0.15);
        const r = baseRgb.r;
        const g = baseRgb.g;
        const b = baseRgb.b;

        // 1. Chroma key & despill (#00FF00 Mode G or #0000FF Mode B)
        const isBlue = smoothstep(0.4, 0.6, this.uChromaMode);
        const rawPlateColor = mix(vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, 1.0), isBlue);
        const rawChromaMask = smoothstep(0.18, 0.44, g.sub(max(r, b)));
        const despilledG = mix(g, min(g, max(r, b).mul(1.04)), this.uDespill);
        const cleanHousing = vec3(r, despilledG, b);

        // 2. Secondary #FF00FF Pink/Magenta Socket Detection
        const excessM = min(r, b).sub(g);
        const magentaMask = smoothstep(0.22, 0.48, excessM);

        // 3. Live CHIMERA audio/RMS/time-animated emissive socket pattern
        const baseAccent = vec3(accent.r, accent.g, accent.b);
        const scan = float(0.8).add(float(0.2).mul(sin(v.y.mul(84.0).add(this.uTime.mul(6.0)))));
        const drive = float(0.55).add(this.uAudioRms.mul(1.15));

        let patternVal: Node<"float"> = float(1.0);
        if (kindId === 0) {
          // crt_screen: emerald Lissajous / oscilloscope waveform
          const waveY = float(0.5).add(
            sin(v.x.mul(18.0).sub(this.uTime.mul(7.5))).mul(float(0.14).add(this.uAudioRms.mul(0.24))),
          );
          const line = float(1.0).sub(smoothstep(0.02, 0.09, abs(v.y.sub(waveY))));
          patternVal = float(0.28).add(line.mul(0.95));
        } else if (kindId === 1) {
          // eq_visor: 8-bar spectrum analyzer
          const colIdx = floor(v.x.mul(8.0));
          const barH = float(0.25).add(
            abs(sin(this.uTime.mul(5.4).add(colIdx.mul(0.9)))).mul(float(0.4).add(this.uAudioRms.mul(0.45))),
          );
          patternVal = float(0.22).add(step(v.y, barH).mul(0.95));
        } else if (kindId === 2) {
          // on_air_box: crisp beat-synced crimson broadcast strobe
          patternVal = float(0.42).add(float(0.65).mul(this.uBeatFlash).add(this.uAudioRms.mul(0.35)));
        } else if (kindId === 3) {
          // vu_meter: 4-channel VU meter bars
          const colIdx = floor(v.x.mul(4.0));
          const barH = float(0.28).add(
            abs(sin(this.uTime.mul(4.5).add(colIdx.mul(1.3)))).mul(float(0.35).add(this.uAudioRms.mul(0.45))),
          );
          patternVal = float(0.2).add(step(v.y, barH).mul(0.95));
        } else if (kindId === 4) {
          // led_7seg: alternating crimson STANDBY / emerald GO beat-chase strip
          const half = step(0.5, v.x);
          const pulse = mix(float(1.0).sub(this.uBeatFlash), this.uBeatFlash, half);
          patternVal = float(0.42).add(pulse.mul(0.92));
        } else {
          // footlight_filament: warm 2700K tungsten filament embers
          const ember = float(0.65).add(float(0.35).mul(sin(this.uTime.mul(3.2).add(v.x.mul(12.0)))));
          patternVal = ember;
        }

        const effectiveAccent =
          kindId === 4 ? mix(vec3(0.95, 0.24, 0.24), baseAccent, step(0.5, v.x)) : baseAccent;
        const rawSocketCol = effectiveAccent.mul(patternVal).mul(scan).mul(drive).mul(this.uSocketGlow);
        const socketCol =
          kindId === 0 && liveCrtTex
            ? texture(liveCrtTex, v).rgb.mul(scan).mul(float(1.08).add(this.uAudioRms.mul(0.55))).mul(this.uSocketGlow)
            : rawSocketCol;

        // Debug 0 (composite): clean housing + animated emissive sockets
        const compositeCol = mix(cleanHousing, socketCol, magentaMask);
        // Debug 1 (chroma-key): ACTUAL vivid #00FF00 / #0000FF + #FF00FF raw plate!
        const rawPlateComposite = mix(
          mix(vec3(0.12, 0.10, 0.10), rawPlateColor, rawChromaMask),
          vec3(1.0, 0.0, 1.0),
          magentaMask,
        );
        // Debug 2 (pink-sockets): vivid #FF00FF magenta sockets over #141018 housing
        const pinkMatteCol = mix(vec3(0.08, 0.06, 0.09), vec3(1.0, 0.0, 1.0), magentaMask);
        // Debug 3 (blackout-sockets): darkened housing, solo glowing sockets
        const blackoutCol = mix(cleanHousing.mul(0.04), socketCol, magentaMask);

        const isChroma = smoothstep(0.5, 1.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(1.5, 2.0, this.uDebugMode)),
        );
        const isPink = smoothstep(1.5, 2.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(2.5, 3.0, this.uDebugMode)),
        );
        const isBlackout = smoothstep(2.5, 3.0, this.uDebugMode);

        return mix(
          mix(mix(compositeCol, rawPlateComposite, isChroma), pinkMatteCol, isPink),
          blackoutCol,
          isBlackout,
        );
      })();

      mat.opacityNode = Fn(() => {
        const v = uv();
        const baseRgb = plateTex ? texture(plateTex, v).rgb : vec3(0.18, 0.16, 0.15);
        const rawChromaMask = smoothstep(0.18, 0.44, baseRgb.g.sub(max(baseRgb.r, baseRgb.b)));
        const excessM = min(baseRgb.r, baseRgb.b).sub(baseRgb.g);
        const magentaMask = smoothstep(0.22, 0.48, excessM);

        // In composite mode, key out the chroma border AND keep only the crisp socket glow + thin bezel
        const fgOpacity = float(1.0).sub(rawChromaMask);
        const isMatteView = smoothstep(0.5, 1.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(2.5, 3.0, this.uDebugMode)),
        );
        const compositeOrBlackout = max(fgOpacity.mul(0.88), magentaMask);
        return clamp(mix(compositeOrBlackout, float(1.0), isMatteView), 0.0, 1.0);
      })();

      this.materials.push(mat);
      // Each socket rides a base-crease hinge at floor level beneath its authored `sockets.json` position,
      // so it folds flat WITH its host card on the global Pop-Up Fold (coordinates stay exact when standing).
      const pivot = new THREE.Group();
      pivot.name = `${spec.id}-hinge`;
      pivot.position.set(spec.pos[0], 0, spec.pos[2]);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = spec.id;
      mesh.position.set(0, spec.pos[1], 0);
      mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
      mesh.renderOrder = 38;
      pivot.add(mesh);
      this.group.add(pivot);
      this.foldRig.addHinge("home", pivot);
    }
  }

  setActiveWorld(worldId: StageWorldId): void {
    if (this.activeWorldId !== worldId) {
      this.activeWorldId = worldId;
      this.syncVisibilityAndUniforms();
    }
  }

  private syncVisibilityAndUniforms(): void {
    const isStudio404Room =
      getShowWorldForStage(this.activeWorldId) === "studio-404" &&
      this.activeWorldId !== "s404-habitat-map" &&
      this.activeWorldId !== "farm-world-map" &&
      !isStudio404V8Location(this.activeWorldId);
    // Visible on legacy papercraft rooms; hidden on V8 GLB rooms, world maps, & Farm
    this.group.visible = isStudio404Room;

    this.uDebugMode.value =
      this.debugMode === "chroma-key"
        ? 1
        : this.debugMode === "pink-sockets"
          ? 2
          : this.debugMode === "blackout-sockets"
            ? 3
            : 0;
    this.uChromaMode.value = this.chromaMode === "blue" ? 1 : 0;
    this.uSocketGlow.value = this.socketGlowIntensity;
    this.uDespill.value = this.chromaDespill;
    this.uAudioRms.value = this.audioRms;
  }

  update(params: {
    readonly worldId: StageWorldId;
    readonly timeSec: number;
    readonly beat?: number;
    readonly audioRms?: number;
    readonly songTitle?: string;
    readonly sectionName?: string;
    readonly captionText?: string;
  }): void {
    if (this.activeWorldId !== params.worldId) {
      this.activeWorldId = params.worldId;
      this.syncVisibilityAndUniforms();
    }
    const beat = params.beat ?? params.timeSec * 1.85;
    const beatFrac = ((beat % 1) + 1) % 1;
    this.uBeatFlash.value = Math.pow(Math.max(0, Math.cos(beatFrac * Math.PI * 2)), 2.8);
    this.liveCrt.update({
      timeSec: params.timeSec,
      beat,
      voiceEnergy: params.audioRms ?? this.audioRms,
      songTitle: params.songTitle,
      sectionName: params.sectionName,
      captionText: params.captionText,
    });
    this.uTime.value = params.timeSec;
    const dt = Number.isFinite(this.lastTimeSec) ? Math.min(0.05, Math.max(0, params.timeSec - this.lastTimeSec)) : 0;
    this.lastTimeSec = params.timeSec;
    if (this.foldSnapPending) {
      this.foldRig.snap(() => this.folded);
      this.foldSnapPending = false;
    } else {
      this.foldRig.update(dt, () => this.folded);
    }
    if (params.audioRms !== undefined) {
      this.audioRms = clamp01(params.audioRms);
      this.uAudioRms.value = this.audioRms;
    }
  }

  setFolded(folded: boolean): void {
    this.folded = Boolean(folded);
  }

  isFolded(): boolean {
    return this.folded;
  }

  getDebugMode(): FilmMaskDebugMode {
    return this.debugMode;
  }

  setDebugMode(mode: FilmMaskDebugMode): void {
    this.debugMode = mode;
    this.syncVisibilityAndUniforms();
  }

  getChromaMode(): FilmChromaKeyMode {
    return this.chromaMode;
  }

  setChromaMode(mode: FilmChromaKeyMode): void {
    this.chromaMode = mode;
    this.syncVisibilityAndUniforms();
  }

  getSocketGlowIntensity(): number {
    return this.socketGlowIntensity;
  }

  setSocketGlowIntensity(intensity: number): void {
    this.socketGlowIntensity = clampGlow(intensity);
    this.syncVisibilityAndUniforms();
  }

  getChromaDespill(): number {
    return this.chromaDespill;
  }

  setChromaDespill(despill: number): void {
    this.chromaDespill = clamp01(despill);
    this.syncVisibilityAndUniforms();
  }

  getAudioRms(): number {
    return this.audioRms;
  }

  setAudioRms(rms: number): void {
    this.audioRms = clamp01(rms);
    this.syncVisibilityAndUniforms();
  }

  listSockets(): readonly FilmMaskSocketSpec[] {
    return STUDIO_404_FILM_SOCKETS;
  }

  getTelemetry(): FilmMaskTelemetry {
    return {
      worldId: this.activeWorldId,
      debugMode: this.debugMode,
      chromaMode: this.chromaMode,
      socketGlowIntensity: this.socketGlowIntensity,
      chromaDespill: this.chromaDespill,
      audioRms: this.audioRms,
      socketCount: STUDIO_404_FILM_SOCKETS.length,
    };
  }

  dispose(): void {
    this.liveCrt.dispose();
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
