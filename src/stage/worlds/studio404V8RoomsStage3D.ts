/**
 * Unified Studio 404 v8-rooms GLB loader & active-room + neighbor streamer (`<150 LOC`).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { StageWorldId } from "../stageWorlds.ts";
import { V8HouseBandStandIn3D } from "./v8HouseBandStandIn3D.ts";
import { V8LiveSocketsAndAnchorsController } from "./v8LiveSocketsAndAnchors.ts";
import { ensureV8NavmeshLoaded } from "./v8NavmeshCollision.ts";
import { disposeObjectResources, prepareRoomVisualsAndInk, type PreparedRoomAssets } from "./v8RoomMaterialAndInk.ts";
import {
  getStudio404V8RoomSpec,
  V8_STAGE_ORIGIN_BLENDER,
  V8_STAGE_ROTATION_Y_RAD,
} from "./v8RoomRegistry.ts";

interface CachedRoomEntry {
  readonly group: THREE.Group;
  readonly prepared: PreparedRoomAssets;
}

export interface V8StageUpdateOptions {
  readonly timeSec?: number;
  readonly voiceEnergy?: number;
  readonly scaleMode?: "1x" | "2.5x";
  readonly activeSongCastIds?: readonly string[];
}

export class Studio404V8RoomsStage3D {
  readonly group = new THREE.Group();
  readonly liveSocketsAndAnchors: V8LiveSocketsAndAnchorsController;
  readonly houseBandStandIn: V8HouseBandStandIn3D;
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
  private disposed = false;

  constructor(parentRoot: THREE.Group) {
    this.group.name = "Studio404V8RoomsStage3D";
    this.pivot.rotation.y = V8_STAGE_ROTATION_Y_RAD;
    this.offset.position.set(
      -V8_STAGE_ORIGIN_BLENDER[0],
      -V8_STAGE_ORIGIN_BLENDER[2],
      -V8_STAGE_ORIGIN_BLENDER[1],
    );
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
    this.liveSocketsAndAnchors = new V8LiveSocketsAndAnchorsController(this.group);
    this.houseBandStandIn = new V8HouseBandStandIn3D(this.group);
    void ensureV8NavmeshLoaded();
    parentRoot.add(this.group);
  }

  private ensureRoomLoaded(glbFile: string): void {
    if (this.disposed || this.cache.has(glbFile) || this.loading.has(glbFile)) return;
    this.loading.add(glbFile);
    const url = `/worlds/studio-404/v8-rooms/${glbFile}`;
    this.loader.load(
      url,
      (gltf) => {
        this.loading.delete(glbFile);
        if (this.disposed) {
          disposeObjectResources(gltf.scene);
          return;
        }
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
      (err) => {
        this.loading.delete(glbFile);
        console.error(`[Studio404V8RoomsStage3D] Failed to load ${url}`, err);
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
        if (entry.prepared.cutawayInkLines) {
          entry.prepared.cutawayInkLines.visible = !dollhouseCutaway;
        }
      }
    }
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  setSocketMaskMode(enabled: boolean): void {
    this.liveSocketsAndAnchors.setMaskMode(enabled);
  }

  update(worldId: StageWorldId, dollhouseCutaway: boolean, opts: V8StageUpdateOptions = {}): void {
    if (this.disposed) return;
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
    const t = opts.timeSec ?? (typeof performance !== "undefined" ? performance.now() * 0.001 : 0);
    const energy = opts.voiceEnergy ?? 0;
    this.liveSocketsAndAnchors.update(worldId, t, energy);
    this.houseBandStandIn.update(worldId, opts.scaleMode ?? "2.5x", opts.activeSongCastIds ?? [], t, energy);
  }

  dispose(): void {
    this.disposed = true;
    this.liveSocketsAndAnchors.dispose();
    this.houseBandStandIn.dispose();
    this.roomKeyLight.shadow.map?.dispose();
    for (const entry of this.cache.values()) {
      disposeObjectResources(entry.group);
    }
    this.cache.clear();
    this.loading.clear();
    this.group.removeFromParent();
  }
}
