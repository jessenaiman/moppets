/**
 * Studio 404 Band-Kit GLB Props Manager.
 * Scales the 5 Trellis2 band-kit GLBs uniformly via Caretaker-to-Moppet ratio (`0.3623 @ 2.5x`,
 * `0.1449 @ 1x`) and `studio404-broadcast-mic.glb` by height, grounding each flush to surfaceY.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { caretakerToMoppetPropScale, type CastScaleMode } from "../core/scale.ts";
import { STUDIO_404_GLB_PROPS, type Studio404PropSpec } from "./studio404CastRegistry.ts";

interface MountedProp {
  readonly spec: Studio404PropSpec;
  readonly anchor: THREE.Group;
  readonly model: THREE.Group;
  readonly rawH: number;
  readonly rawMinY: number;
  readonly rawCx: number;
  readonly rawCz: number;
}

export class StagePropsManager {
  readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly items: MountedProp[] = [];
  private scaleMode: CastScaleMode = "2.5x";
  private disposed = false;

  constructor(scene: THREE.Scene, initialScale: CastScaleMode = "2.5x") {
    this.group.name = "Z01_BandKit_Props";
    this.scaleMode = initialScale;
    scene.add(this.group);
    for (const spec of STUDIO_404_GLB_PROPS) {
      this.loadProp(spec);
    }
  }

  private applyPropScale(item: MountedProp): void {
    const s = item.spec.scaleByCaretakerRatio
      ? caretakerToMoppetPropScale(this.scaleMode)
      : ((item.spec.height25x ?? 0.68) * (this.scaleMode === "1x" ? 0.4 : 1.0)) /
        Math.max(0.01, item.rawH);
    const p = this.scaleMode === "1x" ? item.spec.pos1x : item.spec.pos25x;
    item.anchor.position.set(p[0], p[1], p[2]);
    item.anchor.rotation.y = item.spec.yaw;
    item.model.scale.setScalar(s);
    item.model.position.set(-item.rawCx * s, -item.rawMinY * s, -item.rawCz * s);
  }

  private loadProp(spec: Studio404PropSpec): void {
    this.loader.load(
      spec.url,
      (gltf) => {
        if (this.disposed) return;
        const model = gltf.scene;
        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const anchor = new THREE.Group();
        anchor.name = `Prop_${spec.id}`;
        anchor.add(model);
        this.group.add(anchor);

        const item: MountedProp = {
          spec,
          anchor,
          model,
          rawH: Math.max(0.01, box.max.y - box.min.y),
          rawMinY: box.min.y,
          rawCx: (box.min.x + box.max.x) * 0.5,
          rawCz: (box.min.z + box.max.z) * 0.5,
        };
        this.applyPropScale(item);
        this.items.push(item);
      },
      undefined,
      (err) => {
        console.error(`[StagePropsManager] Failed to load ${spec.url}`, err);
      },
    );
  }

  setScaleMode(mode: CastScaleMode): void {
    if (this.scaleMode === mode) return;
    this.scaleMode = mode;
    for (const item of this.items) {
      this.applyPropScale(item);
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  getLoadedCount(): number {
    return this.items.length;
  }

  dispose(): void {
    this.disposed = true;
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
