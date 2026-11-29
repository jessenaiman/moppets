/**
 * Generic character VFX registry and runtime seam contract (`CharacterVfxLayer`).
 */
import type * as THREE from "three";
import { createClickVfx } from "./click/clickVfx.ts";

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

export const CHARACTER_VFX: Readonly<Record<string, CharacterVfxFactory>> = {
  click: createClickVfx,
};

export function createCharacterVfx(castId: string, root: THREE.Object3D): CharacterVfxLayer | null {
  const factory = CHARACTER_VFX[castId.trim().toLowerCase()];
  return factory ? factory({ root }) : null;
}
