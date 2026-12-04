/**
 * Leaf VFX contract types shared by `characterVfx.ts` and character VFX implementations.
 */
import type * as THREE from "three";

export interface CharacterVfxFrame {
  readonly clip: string;
  /** Warped clip seconds returned by `warpLocalTime`. */
  readonly localTime: number;
  readonly duration: number;
  /** Absolute caller clock in seconds; the layer derives `dt` itself. */
  readonly timeSec: number;
  readonly figureWorldHeight: number;
}

export interface CharacterVfxLayer {
  readonly group: THREE.Group;
  warpLocalTime(clip: string, rawT: number, duration: number, timeSec: number): number;
  update(frame: CharacterVfxFrame): void;
  lastUpdateMs: number;
  lastLocalTime: number;
  dispose(): void;
}

export type CharacterVfxFactory = (rig: { root: THREE.Object3D }) => CharacterVfxLayer;
