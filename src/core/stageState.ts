/**
 * Shared state contract for the Studio 404 Virtual Film-Set Sandbox.
 */
import type { Studio404RoomId } from "./roomRegistry.ts";
import type { CastScaleMode } from "./scale.ts";

export type CameraPreset = "director" | "walk" | "free" | "top" | "eye-1x" | "catwalk" | "riser";
export type LightingPreset =
  | "arena-lit"
  | "golden-hour"
  | "blue-hour"
  | "dark-standby"
  | "blackout"
  | "clay";
export type InteractionMode = "walk" | "place";
export type LineupMode = "band" | "solo";
export type CaptionDisplayMode = "bubbles" | "chin" | "off";

export interface StageDiagnosticsSnapshot {
  readonly renderer: string;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
  readonly fps: number;
  readonly roomId: Studio404RoomId;
  readonly scaleMode: CastScaleMode;
  readonly cameraPreset: CameraPreset;
  readonly lightingPreset: LightingPreset;
  readonly clayMode: boolean;
  readonly lineupMode: LineupMode;
  readonly selectedCastId: string;
  readonly loadedCastIds: readonly string[];
  readonly loadedPropsCount: number;
  readonly performer: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly loaded: boolean;
  };
}
