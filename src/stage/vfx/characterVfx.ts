/**
 * Generic character VFX registry and runtime seam contract (`CharacterVfxLayer`).
 */
import type * as THREE from "three";
import { createClickVfx } from "./click/clickVfx.ts";
import type { CharacterVfxFactory, CharacterVfxFrame, CharacterVfxLayer } from "./vfxTypes.ts";

export type { CharacterVfxFactory, CharacterVfxFrame, CharacterVfxLayer };

export const CHARACTER_VFX: Readonly<Record<string, CharacterVfxFactory>> = {
  click: createClickVfx,
};

export function createCharacterVfx(castId: string, root: THREE.Object3D): CharacterVfxLayer | null {
  const factory = CHARACTER_VFX[castId.trim().toLowerCase()];
  return factory ? factory({ root }) : null;
}
