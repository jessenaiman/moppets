/**
 * Pillar 5 (`S-47`): Cinema Camera Rigs, AgX Tone Mapping, Selective HDR Bloom & Miniature Tilt-Shift DoF.
 *
 * Honors `threejs-exposure-color-grading`, `threejs-bloom`, and `threejs-image-pipeline`:
 *  - Single `AgXToneMapping` boundary (`toneMappingExposure` calibrated so matte cardstock stays crisp
 *    while warm practical lamps, `ON AIR`, and CRT phosphors bloom softly).
 *  - Toggleable `postEnabled` so the **No-Post Baseline** is always inspectable.
 *  - Reuses `TiltShiftPost` (`RenderPipeline` with `outputColorTransform = false` + `renderOutput(...)`)
 *    for WebGL2-safe TSL selective HDR bloom and miniature tilt-shift DoF.
 */
import * as THREE from "three";
import type { TiltShiftPost } from "../papercraft/tiltShiftPost.ts";
import type { StageWorldId } from "../stageWorlds.ts";

export type CinemaCameraRigMode =
  | "director-follow"
  | "free-cam"
  | "tabletop-overview"
  | "cinema-dolly"
  | "moppet-eye";

export const CINEMA_CAMERA_RIG_MODES: readonly CinemaCameraRigMode[] = [
  "director-follow",
  "free-cam",
  "tabletop-overview",
  "cinema-dolly",
  "moppet-eye",
] as const;

export interface CinemaPostSettings {
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly postEnabled: boolean;
  readonly bloomIntensity: number;
  readonly dofEnabled: boolean;
  readonly dofFocus: number;
  readonly dofStrength: number;
  readonly exposure: number;
}

export interface CinemaPostTelemetry extends CinemaPostSettings {
  readonly worldId: StageWorldId;
  readonly toneMapper: "AgX";
  readonly rendererAttached: boolean;
}

export interface CinemaPostPipelineController {
  getSettings(): CinemaPostSettings;
  getTelemetry(): CinemaPostTelemetry;
  getCameraRigMode(): CinemaCameraRigMode;
  setCameraRigMode(mode: CinemaCameraRigMode): void;
  cycleCameraRigMode(): CinemaCameraRigMode;
  isPostEnabled(): boolean;
  setPostEnabled(enabled: boolean): void;
  getBloomIntensity(): number;
  setBloomIntensity(intensity: number): void;
  isDofEnabled(): boolean;
  setDofEnabled(enabled: boolean): void;
  getDofFocus(): number;
  setDofFocus(focus: number): void;
  getDofStrength(): number;
  setDofStrength(strength: number): void;
  getExposure(): number;
  setExposure(exposure: number): void;
  applyToRenderer(
    renderer: { toneMapping: THREE.ToneMapping; toneMappingExposure: number },
    tiltShift?: TiltShiftPost | null,
  ): void;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clampExposure = (v: number): number => Math.max(0.4, Math.min(2.0, Number.isFinite(v) ? v : 1.04));

export class CinemaPostPipeline3D implements CinemaPostPipelineController {
  private activeWorldId: StageWorldId = "theater";
  private cameraRigMode: CinemaCameraRigMode = "director-follow";
  private postEnabled = true;
  private bloomIntensity = 0.45;
  private dofEnabled = true;
  private dofFocus = 0.47;
  private dofStrength = 0.45;
  private exposure = 1.04;
  private rendererAttached = false;

  setActiveWorld(worldId: StageWorldId): void {
    this.activeWorldId = worldId;
  }

  getSettings(): CinemaPostSettings {
    return {
      cameraRigMode: this.cameraRigMode,
      postEnabled: this.postEnabled,
      bloomIntensity: this.bloomIntensity,
      dofEnabled: this.dofEnabled,
      dofFocus: this.dofFocus,
      dofStrength: this.dofStrength,
      exposure: this.exposure,
    };
  }

  getTelemetry(): CinemaPostTelemetry {
    return {
      ...this.getSettings(),
      worldId: this.activeWorldId,
      toneMapper: "AgX",
      rendererAttached: this.rendererAttached,
    };
  }

  getCameraRigMode(): CinemaCameraRigMode {
    return this.cameraRigMode;
  }

  setCameraRigMode(mode: CinemaCameraRigMode): void {
    this.cameraRigMode = mode;
  }

  cycleCameraRigMode(): CinemaCameraRigMode {
    const idx = CINEMA_CAMERA_RIG_MODES.indexOf(this.cameraRigMode);
    const next = CINEMA_CAMERA_RIG_MODES[(idx + 1) % CINEMA_CAMERA_RIG_MODES.length]!;
    this.cameraRigMode = next;
    return next;
  }

  isPostEnabled(): boolean {
    return this.postEnabled;
  }

  setPostEnabled(enabled: boolean): void {
    this.postEnabled = Boolean(enabled);
  }

  getBloomIntensity(): number {
    return this.bloomIntensity;
  }

  setBloomIntensity(intensity: number): void {
    this.bloomIntensity = clamp01(intensity);
  }

  isDofEnabled(): boolean {
    return this.dofEnabled;
  }

  setDofEnabled(enabled: boolean): void {
    this.dofEnabled = Boolean(enabled);
  }

  getDofFocus(): number {
    return this.dofFocus;
  }

  setDofFocus(focus: number): void {
    this.dofFocus = clamp01(focus);
  }

  getDofStrength(): number {
    return this.dofStrength;
  }

  setDofStrength(strength: number): void {
    this.dofStrength = clamp01(strength);
  }

  getExposure(): number {
    return this.exposure;
  }

  setExposure(exposure: number): void {
    this.exposure = clampExposure(exposure);
  }

  applyToRenderer(
    renderer: { toneMapping: THREE.ToneMapping; toneMappingExposure: number },
    tiltShift?: TiltShiftPost | null,
  ): void {
    this.rendererAttached = true;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = this.exposure;

    if (tiltShift) {
      tiltShift.enabled = this.postEnabled;
      tiltShift.uniforms.uBloom.value = this.postEnabled ? this.bloomIntensity * 0.48 : 0.0;
      tiltShift.uniforms.uFocusY.value = this.dofFocus;
      tiltShift.uniforms.uFocusBand.value = 0.22;
      tiltShift.uniforms.uBlurMax.value =
        this.postEnabled && this.dofEnabled ? this.dofStrength * 7.5 : 0.0;
    }
  }
}
