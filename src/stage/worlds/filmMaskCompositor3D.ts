/**
 * S-49: Film Compositing Masks (`#00FF00`/`#0000FF` Chroma Key + `#FF00FF` Pink Socket Animation).
 *
 * 100% hardware WebGL2 + NodeBuilder (`three@0.187.0` / `three/tsl`) safe — zero `THREE.ShaderMaterial`.
 * Implements:
 *  - Mode G (`#00FF00`) & Mode B (`#0000FF`) soft chroma-key + spill suppression (`uDespill`).
 *  - Secondary `#FF00FF` pink/magenta socket detection (`magentaMask`) replacing pure magenta
 *    apertures with live CHIMERA audio/RMS/time-animated emissive patterns (`crt-scope`, `on-air`,
 *    `vu-404`, `standby-go`) that remain 100% self-emissive in `Blackout Hold`.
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
import { getShowWorldForStage } from "../mapLocations.ts";
import type { StageWorldId } from "../stageWorlds.ts";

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
export type FilmSocketPattern = "crt-scope" | "on-air" | "vu-404" | "standby-go";

export interface FilmMaskSocketSpec {
  readonly id: string;
  readonly label: string;
  readonly pattern: FilmSocketPattern;
  readonly colorHex: string;
}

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
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clampGlow = (v: number): number => Math.max(0, Math.min(2, Number.isFinite(v) ? v : 1.25));

function makeSocketPlateTexture(
  pattern: FilmSocketPattern,
  chromaMode: FilmChromaKeyMode,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  // Outer chroma-key border (#00FF00 Mode G or #0000FF Mode B)
  ctx.fillStyle = chromaMode === "blue" ? "#0000FF" : "#00FF00";
  ctx.fillRect(0, 0, 256, 192);

  // Dark slate / cardstock housing bezel
  ctx.fillStyle = "#2A2420";
  ctx.fillRect(14, 14, 228, 164);
  ctx.strokeStyle = "#C89F70";
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 224, 160);

  // Pure #FF00FF magenta socket aperture(s)
  ctx.fillStyle = "#FF00FF";
  if (pattern === "vu-404") {
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(34 + i * 50, 34, 38, 124);
    }
  } else if (pattern === "standby-go") {
    ctx.fillRect(28, 34, 94, 124);
    ctx.fillRect(134, 34, 94, 124);
  } else {
    ctx.fillRect(30, 30, 196, 132);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export const STUDIO_404_FILM_SOCKETS: readonly (FilmMaskSocketSpec & {
  readonly pos: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly rotY: number;
})[] = [
  {
    id: "socket-crt-scope",
    label: "CRT Oscilloscope Socket",
    pattern: "crt-scope",
    colorHex: "#34D399",
    pos: [-0.85, 1.48, -3.22],
    size: [1.05, 0.78],
    rotY: 0,
  },
  {
    id: "socket-vu-404",
    label: "404 VU Meter Socket",
    pattern: "vu-404",
    colorHex: "#F59E0B",
    pos: [0.85, 1.48, -3.22],
    size: [1.05, 0.78],
    rotY: 0,
  },
  {
    id: "socket-on-air",
    label: "Control Booth ON AIR Socket",
    pattern: "on-air",
    colorHex: "#EF4444",
    pos: [-4.1, 2.25, -1.72],
    size: [0.85, 0.42],
    rotY: 0.42,
  },
  {
    id: "socket-standby-go",
    label: "Launchpad STANDBY/GO Socket",
    pattern: "standby-go",
    colorHex: "#34D399",
    pos: [-3.15, 0.72, 1.15],
    size: [0.68, 0.36],
    rotY: 0.34,
  },
];

export class FilmMaskCompositor3D implements FilmMaskCompositorController {
  readonly group = new THREE.Group();
  private activeWorldId: StageWorldId = "theater";
  private debugMode: FilmMaskDebugMode = "composite";
  private chromaMode: FilmChromaKeyMode = "green";
  private socketGlowIntensity = 1.25;
  private chromaDespill = 0.85;
  private audioRms = 0.25;

  private readonly uDebugMode = uniform(0);
  private readonly uChromaMode = uniform(0);
  private readonly uSocketGlow = uniform(1.25);
  private readonly uDespill = uniform(0.85);
  private readonly uAudioRms = uniform(0.25);
  private readonly uTime = uniform(0);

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

      const plateTex = makeSocketPlateTexture(spec.pattern, "green");
      if (plateTex) this.textures.push(plateTex);

      const accent = new THREE.Color(spec.colorHex);
      const patternId =
        spec.pattern === "crt-scope"
          ? 0
          : spec.pattern === "vu-404"
            ? 1
            : spec.pattern === "on-air"
              ? 2
              : 3;

      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        alphaTest: 0.02,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

      mat.colorNode = Fn(() => {
        const v = uv();
        const baseRgb = plateTex ? texture(plateTex, v).rgb : vec3(0.18, 0.16, 0.15);
        const r = baseRgb.r;
        const g = baseRgb.g;
        const b = baseRgb.b;

        // 1. Chroma key & despill (#00FF00 Mode G or #0000FF Mode B)
        const excessG = g.sub(max(r, b));
        const excessB = b.sub(max(r, g));
        const isBlue = smoothstep(0.4, 0.6, this.uChromaMode);
        const keySignal = mix(excessG, excessB, isBlue);
        const chromaMask = smoothstep(0.18, 0.44, keySignal);

        const despilledG = mix(g, min(g, max(r, b).mul(1.04)), this.uDespill);
        const despilledB = mix(b, min(b, max(r, g).mul(1.04)), this.uDespill);
        const cleanHousing = vec3(
          r,
          mix(despilledG, g, isBlue),
          mix(b, despilledB, isBlue),
        );

        // 2. Secondary #FF00FF Pink/Magenta Socket Detection
        const excessM = min(r, b).sub(g);
        const magentaMask = smoothstep(0.22, 0.48, excessM);

        // 3. Live CHIMERA audio/RMS/time-animated emissive socket pattern
        const baseAccent = vec3(accent.r, accent.g, accent.b);
        const scan = float(0.78).add(float(0.22).mul(sin(v.y.mul(84.0).add(this.uTime.mul(6.0)))));
        const drive = float(0.45).add(this.uAudioRms.mul(1.15));

        let patternVal: Node<"float"> = float(1.0);
        if (patternId === 0) {
          // crt-scope: pulsing oscilloscope waveform
          const waveY = float(0.5).add(
            sin(v.x.mul(18.0).sub(this.uTime.mul(7.5))).mul(float(0.12).add(this.uAudioRms.mul(0.24))),
          );
          const line = float(1.0).sub(smoothstep(0.02, 0.085, abs(v.y.sub(waveY))));
          patternVal = float(0.22).add(line.mul(0.95));
        } else if (patternId === 1) {
          // vu-404: 4-band VU meter bars
          const colIdx = floor(v.x.mul(4.0));
          const barHeight = float(0.28).add(
            abs(sin(this.uTime.mul(4.5).add(colIdx.mul(1.3)))).mul(float(0.35).add(this.uAudioRms.mul(0.45))),
          );
          patternVal = float(0.18).add(step(v.y, barHeight).mul(0.95));
        } else if (patternId === 2) {
          // on-air: pulsing crimson broadcast sign
          patternVal = float(0.65).add(float(0.35).mul(sin(this.uTime.mul(5.2))).mul(drive));
        } else {
          // standby-go: alternating cue strip
          const half = step(0.5, v.x);
          const pulse = float(0.5).add(float(0.5).mul(sin(this.uTime.mul(3.6).add(half.mul(3.14159)))));
          patternVal = float(0.3).add(pulse.mul(0.85));
        }

        const socketCol = baseAccent.mul(patternVal).mul(scan).mul(drive).mul(this.uSocketGlow);

        // Composite normal: housing + animated sockets
        const compositeCol = mix(cleanHousing, socketCol, magentaMask);

        // Debug views:
        // 1 = chroma-key matte (white = foreground, black = keyed)
        const fgMask = float(1.0).sub(chromaMask);
        const chromaMatteCol = vec3(fgMask, fgMask, fgMask);
        // 2 = pink-sockets matte (bright magenta where #FF00FF detected)
        const pinkMatteCol = mix(vec3(0.05, 0.05, 0.07), vec3(1.0, 0.12, 0.95), magentaMask);
        // 3 = blackout-sockets (darkened housing, solo glowing sockets)
        const blackoutCol = mix(cleanHousing.mul(0.04), socketCol, magentaMask);

        const isChroma = smoothstep(0.5, 1.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(1.5, 2.0, this.uDebugMode)),
        );
        const isPink = smoothstep(1.5, 2.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(2.5, 3.0, this.uDebugMode)),
        );
        const isBlackout = smoothstep(2.5, 3.0, this.uDebugMode);

        return mix(
          mix(mix(compositeCol, chromaMatteCol, isChroma), pinkMatteCol, isPink),
          blackoutCol,
          isBlackout,
        );
      })();

      mat.opacityNode = Fn(() => {
        const v = uv();
        const baseRgb = plateTex ? texture(plateTex, v).rgb : vec3(0.18, 0.16, 0.15);
        const excessG = baseRgb.g.sub(max(baseRgb.r, baseRgb.b));
        const excessB = baseRgb.b.sub(max(baseRgb.r, baseRgb.g));
        const isBlue = smoothstep(0.4, 0.6, this.uChromaMode);
        const chromaMask = smoothstep(0.18, 0.44, mix(excessG, excessB, isBlue));
        // In chroma-key or pink-sockets matte debug views, show full opaque quad so the matte is readable
        const isMatteView = smoothstep(0.5, 1.0, this.uDebugMode).mul(
          float(1.0).sub(smoothstep(2.5, 3.0, this.uDebugMode)),
        );
        return clamp(mix(float(1.0).sub(chromaMask), float(1.0), isMatteView), 0.0, 1.0);
      })();

      this.materials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = spec.id;
      mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      mesh.rotation.y = spec.rotY;
      this.group.add(mesh);
    }
  }

  private syncVisibilityAndUniforms(): void {
    const isStudio404 = getShowWorldForStage(this.activeWorldId) === "studio-404";
    this.group.visible = isStudio404;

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
    readonly audioRms?: number;
  }): void {
    if (this.activeWorldId !== params.worldId) {
      this.activeWorldId = params.worldId;
      this.syncVisibilityAndUniforms();
    }
    this.uTime.value = params.timeSec;
    if (params.audioRms !== undefined) {
      this.audioRms = clamp01(params.audioRms);
      this.uAudioRms.value = this.audioRms;
    }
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
    return STUDIO_404_FILM_SOCKETS.map(({ id, label, pattern, colorHex }) => ({
      id,
      label,
      pattern,
      colorHex,
    }));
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
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
