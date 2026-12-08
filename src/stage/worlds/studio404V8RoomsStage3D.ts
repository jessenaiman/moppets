/**
 * Unified Studio 404 v8-rooms GLB loader & active-room + neighbor streamer (`<180 LOC`).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { StageWorldId } from "../stageWorlds.ts";
import { prepareRoomVisualsAndInk, type PreparedRoomAssets } from "./v8RoomMaterialAndInk.ts";
import { getStudio404V8RoomSpec } from "./v8RoomRegistry.ts";

interface CachedRoomEntry {
  readonly group: THREE.Group;
  readonly prepared: PreparedRoomAssets;
}

export class Studio404V8RoomsStage3D {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly offset = new THREE.Group();
  private readonly lightsGroup = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, CachedRoomEntry>();
  private readonly loading = new Set<string>();
  private readonly roomKeyLight: THREE.SpotLight;
  private readonly roomFillLight: THREE.PointLight;
  private lastWorldId: StageWorldId | null = null;
  private lastCutaway = false;

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404V8RoomsStage3D";
    this.pivot.rotation.y = Math.PI / 2;
    this.offset.position.set(-29.35, -0.408, 0);
    this.pivot.add(this.offset);

    const hemi = new THREE.HemisphereLight(0xf6efe0, 0x3b2c20, 0.95);
    hemi.position.set(0, 12, 0);
    this.roomKeyLight = new THREE.SpotLight(0xffe1b0, 36, 28, Math.PI * 0.42, 0.5, 1.2);
    this.roomKeyLight.castShadow = true;
    this.roomKeyLight.shadow.mapSize.set(1024, 1024);
    this.roomKeyLight.shadow.bias = -0.0004;
    this.roomFillLight = new THREE.PointLight(0xffd9b3, 10, 22, 1.2);

    this.lightsGroup.add(hemi, this.roomKeyLight, this.roomKeyLight.target, this.roomFillLight);
    this.group.add(this.lightsGroup, this.pivot);
    parentRoot.add(this.group);
  }

  private ensureRoomLoaded(glbFile: string): void {
    if (this.cache.has(glbFile) || this.loading.has(glbFile)) return;
    this.loading.add(glbFile);
    this.loader.load(
      `/worlds/studio-404/v8-rooms/${glbFile}`,
      (gltf) => {
        this.loading.delete(glbFile);
        const roomGroup = gltf.scene;
        roomGroup.name = `V8Room_${glbFile}`;
        const prepared = prepareRoomVisualsAndInk(roomGroup);
        this.offset.add(roomGroup);
        this.cache.set(glbFile, { group: roomGroup, prepared });
        if (this.lastWorldId) {
          this.syncVisibility(this.lastWorldId, this.lastCutaway);
        }
      },
      undefined,
      () => {
        this.loading.delete(glbFile);
      },
    );
  }

  private syncVisibility(worldId: StageWorldId, dollhouseCutaway: boolean): void {
    const spec = getStudio404V8RoomSpec(worldId);
    if (!spec) return;
    const activeFiles = new Set<string>([spec.primaryGlb, ...spec.neighborGlbs]);
    for (const file of activeFiles) {
      this.ensureRoomLoaded(file);
    }
    for (const [file, entry] of this.cache) {
      const visible = activeFiles.has(file);
      entry.group.visible = visible;
      if (visible) {
        for (const cut of entry.prepared.cutawayMeshes) {
          cut.visible = !dollhouseCutaway;
        }
      }
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  update(worldId: StageWorldId, dollhouseCutaway: boolean): void {
    const spec = getStudio404V8RoomSpec(worldId);
    if (!spec) return;
    this.group.visible = true;
    if (this.lastWorldId !== worldId || this.lastCutaway !== dollhouseCutaway) {
      this.lastWorldId = worldId;
      this.lastCutaway = dollhouseCutaway;
      this.syncVisibility(worldId, dollhouseCutaway);
      this.roomKeyLight.position.set(spec.centerX - 1.5, spec.floorY + 5.2, spec.centerZ + 2.2);
      this.roomKeyLight.target.position.set(spec.centerX, spec.floorY, spec.centerZ);
      this.roomFillLight.position.set(spec.centerX + 1.8, spec.floorY + 2.4, spec.centerZ - 1.5);
    }
  }

  dispose(): void {
    for (const entry of this.cache.values()) {
      entry.group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat?.dispose?.();
      });
    }
    this.cache.clear();
    this.group.removeFromParent();
  }
}
