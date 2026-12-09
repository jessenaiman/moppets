/**
 * Real Blender `v8-rooms` (`Z01`–`Z11`) GLB Loader, 6-Set PBR Material Binder,
 * Cutaway Controller, and Single-Sided Clay Diagnostic Mode.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  getStudio404Room,
  V8_STAGE_ORIGIN_BLENDER,
  V8_STAGE_ROTATION_Y_RAD,
  type Studio404RoomId,
} from "../../core/roomRegistry.ts";
import { ensureV8NavmeshLoaded } from "./v8Navmesh.ts";

interface PbrMaps {
  readonly albedo: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly roughness: THREE.Texture;
}

interface CachedRoomEntry {
  readonly group: THREE.Group;
  readonly cutawayMeshes: readonly THREE.Object3D[];
  readonly raycastTargets: readonly THREE.Object3D[];
}

const PBR_BASE = "/worlds/studio-404/pbr/";
const PBR_BINDINGS: readonly { match: RegExp; prefix: string; repeat: [number, number] }[] = [
  { match: /Mat_StageDeck|Mat_StairOak/i, prefix: "scarred_hardwood_planks", repeat: [4, 4] },
  { match: /Mat_stageSlate/i, prefix: "stage_slate_concrete", repeat: [3, 3] },
  { match: /Mat_AudWall|Mat_PlasterWall/i, prefix: "backstage_cinderblock", repeat: [4, 2] },
  { match: /Mat_VelvetCurtain/i, prefix: "crimson_stage_velvet", repeat: [2, 2] },
  { match: /Mat_WainscotWood/i, prefix: "booth_walnut_wainscot", repeat: [3, 2] },
  { match: /Mat_steelRack|Mat_Steel/i, prefix: "brushed_rack_steel", repeat: [2, 2] },
];

export class Studio404RoomLoader {
  readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly offset = new THREE.Group();
  private readonly loader = new GLTFLoader();
  private readonly texLoader = new THREE.TextureLoader();
  private readonly pbrCache = new Map<string, PbrMaps>();
  private readonly roomCache = new Map<string, CachedRoomEntry>();
  private readonly loading = new Set<string>();
  private readonly originalMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly clayMat = new THREE.MeshStandardMaterial({
    color: "#bcb7af",
    roughness: 0.9,
    metalness: 0.04,
    side: THREE.FrontSide,
  });

  private activeRoomId: Studio404RoomId = "theater";
  private cutaway = false;
  private clayMode = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.root.name = "Studio404_V8_Rooms";
    this.pivot.rotation.y = V8_STAGE_ROTATION_Y_RAD;
    this.offset.position.set(
      -V8_STAGE_ORIGIN_BLENDER[0],
      -V8_STAGE_ORIGIN_BLENDER[2],
      -V8_STAGE_ORIGIN_BLENDER[1],
    );
    this.pivot.add(this.offset);
    this.root.add(this.pivot);
    scene.add(this.root);

    void ensureV8NavmeshLoaded();
    this.setRoom("theater", false);
  }

  private getPbrMaps(prefix: string, repeat: [number, number]): PbrMaps {
    const key = `${prefix}:${repeat[0]}x${repeat[1]}`;
    const existing = this.pbrCache.get(key);
    if (existing) return existing;

    const loadTex = (suffix: string, srgb: boolean) => {
      const t = this.texLoader.load(`${PBR_BASE}${prefix}_${suffix}_512.png`);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.anisotropy = 4;
      return t;
    };

    const maps: PbrMaps = {
      albedo: loadTex("albedo", true),
      normal: loadTex("normal", false),
      roughness: loadTex("roughness", false),
    };
    this.pbrCache.set(key, maps);
    return maps;
  }

  private enhanceMaterial(mat: THREE.Material): void {
    const std = mat as THREE.MeshStandardMaterial;
    if (!("isMeshStandardMaterial" in std) || !std.isMeshStandardMaterial) return;
    if (std.map) {
      std.map.colorSpace = THREE.SRGBColorSpace;
      std.map.anisotropy = 4;
    }
    const name = std.name ?? "";
    if (!/SetDressingAtlas/i.test(name)) {
      for (const b of PBR_BINDINGS) {
        if (b.match.test(name)) {
          const maps = this.getPbrMaps(b.prefix, b.repeat);
          std.map = maps.albedo;
          std.normalMap = maps.normal;
          std.roughnessMap = maps.roughness;
          std.color.set("#ffffff");
          std.roughness = 0.92;
          std.metalness = /steel/i.test(name) ? 0.55 : 0.06;
          std.needsUpdate = true;
          break;
        }
      }
    }
  }

  private prepareRoom(roomGroup: THREE.Group): CachedRoomEntry {
    const cutawayMeshes: THREE.Object3D[] = [];
    const raycastTargets: THREE.Object3D[] = [];

    roomGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      if (obj.name.includes("Merged_S404_Drum")) {
        obj.visible = false;
        return;
      }
      if (/^Merged_S404_(CRTBeige|Chrome|Brass|DarkSteel)/.test(obj.name)) {
        const pos = mesh.geometry.getAttribute("position");
        const idx = mesh.geometry.getIndex();
        if (pos && idx) {
          // Baked drumkit region in glTF space (Three: x=z_g, y=y_g-0.408, z=29.35-x_g)
          const inBakedDrum = (i: number) => {
            const tx = pos.getZ(i);
            const ty = pos.getY(i) - V8_STAGE_ORIGIN_BLENDER[2];
            const tz = V8_STAGE_ORIGIN_BLENDER[0] - pos.getX(i);
            return tx >= -0.85 && tx <= 0.85 && ty >= 0.305 && ty <= 1.45 && tz >= -3.45 && tz <= -2.65;
          };
          const arr = idx.array as Uint16Array | Uint32Array;
          for (let t = 0; t + 2 < arr.length; t += 3) {
            if (inBakedDrum(arr[t]!) && inBakedDrum(arr[t + 1]!) && inBakedDrum(arr[t + 2]!)) {
              arr[t + 1] = arr[t]!;
              arr[t + 2] = arr[t]!;
            }
          }
          idx.needsUpdate = true;
        }
      }
      const isCutaway = obj.name.startsWith("CUTAWAY_");
      if (isCutaway) cutawayMeshes.push(obj);
      mesh.castShadow = !isCutaway;
      mesh.receiveShadow = true;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m) this.enhanceMaterial(m);
      }

      if (!isCutaway) raycastTargets.push(mesh);
    });

    return { group: roomGroup, cutawayMeshes, raycastTargets };
  }

  private ensureRoomLoaded(glbFile: string): void {
    if (this.disposed || this.roomCache.has(glbFile) || this.loading.has(glbFile)) return;
    this.loading.add(glbFile);
    const url = `/worlds/studio-404/v8-rooms/${glbFile}`;
    this.loader.load(
      url,
      (gltf) => {
        this.loading.delete(glbFile);
        if (this.disposed) return;
        const roomGroup = gltf.scene;
        roomGroup.name = `V8Room_${glbFile}`;
        const entry = this.prepareRoom(roomGroup);
        this.offset.add(roomGroup);
        this.roomCache.set(glbFile, entry);
        if (this.clayMode) this.applyClayToGroup(roomGroup, true);
        this.syncVisibility();
      },
      undefined,
      (err) => {
        this.loading.delete(glbFile);
        console.error(`[Studio404RoomLoader] Failed to load ${url}`, err);
      },
    );
  }

  private applyClayToGroup(group: THREE.Object3D, enabled: boolean): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (enabled) {
        if (!this.originalMats.has(mesh)) {
          this.originalMats.set(mesh, mesh.material);
        }
        mesh.material = this.clayMat;
      } else {
        const orig = this.originalMats.get(mesh);
        if (orig) mesh.material = orig;
      }
    });
  }

  private syncVisibility(): void {
    const spec = getStudio404Room(this.activeRoomId);
    const activeFiles = new Set<string>([spec.primaryGlb, ...spec.neighborGlbs]);
    if (this.cutaway && this.activeRoomId === "theater") {
      activeFiles.delete("Z05_Auditorium.glb");
    }
    for (const file of activeFiles) {
      this.ensureRoomLoaded(file);
    }
    for (const [file, entry] of this.roomCache) {
      const visible = activeFiles.has(file);
      entry.group.visible = visible;
      if (visible) {
        for (const cut of entry.cutawayMeshes) {
          cut.visible = !this.cutaway;
        }
      }
    }
  }

  setRoom(roomId: Studio404RoomId, cutaway = this.cutaway): void {
    this.activeRoomId = roomId;
    this.cutaway = cutaway;
    this.syncVisibility();
  }

  setCutaway(cutaway: boolean): void {
    if (this.cutaway === cutaway) return;
    this.cutaway = cutaway;
    this.syncVisibility();
  }

  setClayMode(enabled: boolean): void {
    this.clayMode = enabled;
    for (const entry of this.roomCache.values()) {
      this.applyClayToGroup(entry.group, enabled);
    }
  }

  getRaycastTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const entry of this.roomCache.values()) {
      if (!entry.group.visible) continue;
      for (const t of entry.raycastTargets) {
        if (t.visible) out.push(t);
      }
    }
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.clayMat.dispose();
    for (const maps of this.pbrCache.values()) {
      maps.albedo.dispose();
      maps.normal.dispose();
      maps.roughness.dispose();
    }
    this.pbrCache.clear();
    for (const entry of this.roomCache.values()) {
      entry.group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) mt?.dispose?.();
      });
    }
    this.roomCache.clear();
    this.root.removeFromParent();
  }
}
