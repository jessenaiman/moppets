/**
 * Moppet-fitted ridiculous Studio 404 band-kit GLBs (`fuzz`, `click`, `clacker`) for `Z-01`/`Z-03` (`<100 LOC`).
 * Dynamically scales 1.7526 m Caretaker-authored GLBs via `(0.254 | 0.635) / 1.7526` and grounds at `station.y`.
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObjectResources, loadShadowedGlb } from "./v8RoomMaterialAndInk.ts";

interface BandKitPropSpec {
  readonly id: string;
  readonly glbUrl: string;
  readonly pos: readonly [number, number, number];
  readonly rot: readonly [number, number, number];
}

const CARETAKER_REF_M = 1.7526;
const BAND_KIT_SPECS: readonly BandKitPropSpec[] = [
  { id: "fuzz-tube-amp", glbUrl: "/worlds/studio-404/props/band-kit/fuzz-tube-amp.glb", pos: [2.62, 0.0, 1.92], rot: [0, -0.35, 0] },
  { id: "milk-crate-smashed", glbUrl: "/worlds/studio-404/props/band-kit/milk-crate-smashed.glb", pos: [2.25, 0.0, 2.38], rot: [0, 0.15, 0] },
  { id: "fuzz-yardstick-guitar", glbUrl: "/worlds/studio-404/props/band-kit/fuzz-yardstick-guitar.glb", pos: [1.96, 0.0, 2.18], rot: [0.14, -0.25, -0.16] },
  { id: "click-suitcase-drumkit", glbUrl: "/worlds/studio-404/props/band-kit/click-suitcase-drumkit.glb", pos: [-0.88, 0.297, -2.92], rot: [0, 0, 0] },
  { id: "clacker-bench-clavinet", glbUrl: "/worlds/studio-404/props/band-kit/clacker-bench-clavinet.glb", pos: [2.88, 0.0, 2.38], rot: [0, 0, 0] },
];

export function computeMoppetPropRatio(scaleMode: "1x" | "2.5x"): number {
  return (scaleMode === "1x" ? 0.254 : 0.635) / CARETAKER_REF_M;
}

export class V8BandKitProps3D {
  readonly group = new THREE.Group();
  private readonly loaded: Array<{ readonly id: string; readonly anchor: THREE.Group; readonly model: THREE.Group; readonly minY: number }> = [];
  private started = false;
  private lastMode: "1x" | "2.5x" = "2.5x";
  private lastHideFuzzGuitar = false;
  private disposed = false;

  constructor(parent: THREE.Group, private readonly loader: GLTFLoader) {
    this.group.name = "V8BandKitProps3D";
    parent.add(this.group);
  }

  private mountProp(spec: BandKitPropSpec, model: THREE.Group, box: THREE.Box3): void {
    const anchor = new THREE.Group();
    anchor.name = `BandKit_${spec.id}`;
    anchor.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    anchor.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
    anchor.add(model);
    anchor.visible = !(this.lastHideFuzzGuitar && spec.id === "fuzz-yardstick-guitar");
    this.group.add(anchor);
    const ratio = computeMoppetPropRatio(this.lastMode);
    model.scale.setScalar(ratio);
    model.position.y = -box.min.y * ratio;
    this.loaded.push({ id: spec.id, anchor, model, minY: box.min.y });
  }

  update(scaleMode: "1x" | "2.5x", hideFuzzGuitar = false): void {
    if (this.disposed) return;
    this.lastHideFuzzGuitar = hideFuzzGuitar;
    if (!this.started) {
      this.started = true;
      for (const spec of BAND_KIT_SPECS) {
        void loadShadowedGlb(spec.glbUrl, this.loader, () => this.disposed, (m, box) => this.mountProp(spec, m, box));
      }
    }
    const modeChanged = this.lastMode !== scaleMode;
    this.lastMode = scaleMode;
    const ratio = computeMoppetPropRatio(scaleMode);
    for (const item of this.loaded) {
      item.anchor.visible = !(hideFuzzGuitar && item.id === "fuzz-yardstick-guitar");
      if (modeChanged) {
        item.model.scale.setScalar(ratio);
        item.model.position.y = -item.minY * ratio;
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const item of this.loaded) disposeObjectResources(item.anchor);
    this.loaded.length = 0;
    this.group.removeFromParent();
  }
}
