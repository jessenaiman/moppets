/**
 * Single-Runtime Hybrid Stage Engine — Core Explorer & Perform Loop (`moppet-choir-e9b.55..58`).
 *
 * Strictly generic: knows ZERO character names, ZERO room IDs, ZERO coordinates, and ZERO colors.
 * Everything creative loads from `public/worlds/<world>/world.json`, its navmesh JSON,
 * `sockets-v8.json`, `cast-station-anchors.json`, and Blender `Empty` anchors (`STATION_*`, `PROP_*`, `CAM_*`).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { audio } from "../audio/audio.ts";
import { bubbleForTrack, speechDetailForTrack } from "../choir/bubbles.ts";
import { resolveActiveDirectedTake } from "../choir/songCasting.ts";
import { livePlaybackClock } from "../choir/ensemble.ts";
import { liveTelemetry } from "../choir/live.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { getLiveVocalTiming, vocalArticAt, vocalLevelAt } from "../choir/vocalTiming.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import { Loop } from "../core/Loop.ts";
import { ensureBoxUvs, mergeStaticMeshesByMaterial } from "../core/MeshMerge.ts";
import { createRenderer, resizeRenderer } from "../core/Renderer.ts";
import {
  loadWorldManifest,
  type LayoutExportSnapshot,
  type LightingPresetId,
  type PerformerRenderMode,
  type Vec3Tuple,
  type WorldCameraSpec,
  type WorldManifest,
  type WorldRoomSpec,
} from "../core/WorldData.ts";
import { PerformerEntity } from "../entities/PerformerEntity.ts";
import { StageLookdev } from "../stage/lighting/StageLookdev.ts";
import { SocketsOverlay } from "../stage/rooms/SocketsOverlay.ts";
import { archiveFittings } from "../stage/rooms/ArchiveFittings.ts";
import { NavmeshSystem } from "../systems/NavmeshSystem.ts";
import { StageCamera, type StageCameraRestoreState } from "../systems/StageCamera.ts";
import { StageInput } from "../systems/StageInput.ts";
import { disposeObject3D } from "../utils/dispose.ts";
import { createSeededRandom } from "../utils/random.ts";
import { paperTextures, type PaperTextureBundle } from "../vendor/papercraft/paperkit-3d.js";

export interface StageHudBubble {
  readonly wordIndex: number;
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly text: string;
  readonly xPx: number;
  readonly yPx: number;
  readonly visible: boolean;
}

export interface StageHudCaption {
  readonly speaker: string;
  readonly color: string;
  readonly text: string;
}

export interface StageUiSnapshot {
  readonly ready: boolean;
  readonly worldId: string;
  readonly worldTitle: string;
  readonly roomId: string;
  readonly roomLabel: string;
  readonly roomZoneCode: string;
  readonly cameraId: string;
  readonly lightingPreset: LightingPresetId;
  readonly scaleMode: string;
  readonly heroId: string;
  readonly heroName: string;
  readonly heroMotions: readonly { id: string; label: string }[];
  readonly heroMotion: string;
  readonly selectedPerformerId: string;
  readonly folded: boolean;
  readonly pinCast: boolean;
  readonly performing: boolean;
  readonly spawnedCount: number;
  readonly excludeSongWorldIds: readonly string[];
  readonly includeSongWorldIds: readonly string[];
  readonly rooms: readonly { id: string; label: string; zoneCode: string }[];
  readonly cameras: readonly { id: string; label: string }[];
  readonly cast: readonly {
    id: string;
    displayName: string;
    color: string;
    mode: PerformerRenderMode;
    visible: boolean;
    isHero: boolean;
    isSpawned: boolean;
  }[];
  readonly scaleModes: readonly string[];
}

export interface StageGameCallbacks {
  onUiChange(snapshot: StageUiSnapshot): void;
  onFrameOverlay(
    bubbles: readonly StageHudBubble[],
    masterLevel: number,
    caption: StageHudCaption | null,
  ): void;
  onVisibleCastChange?(visibleCastIds: ReadonlySet<string>): void;
  onTogglePlay(): void;
  onToggleCinema(): void;
  onToggleScore(): void;
}

interface PreSingSnapshot {
  readonly scaleMode: string;
  readonly roomId: string;
  readonly heroPos: THREE.Vector3;
  readonly heroYaw: number;
  readonly cameraState: StageCameraRestoreState;
}

interface StationAnchorEntry {
  readonly id: string;
  readonly zoneId: string;
  readonly worldId: string;
  readonly position: Vec3Tuple;
}

interface StationAnchorsFile {
  readonly anchors?: readonly StationAnchorEntry[];
}

const VALID_LIGHTING_PRESETS = new Set<LightingPresetId>([
  "arena_2900k",
  "standby_5600k",
  "blackout_0",
  "lobby_2800k",
]);

export class StageGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly stageCamera: StageCamera;
  private readonly lookdev: StageLookdev;
  private readonly socketsOverlay = new SocketsOverlay();
  private readonly loop: Loop;
  private readonly input: StageInput;
  private readonly navmesh = new NavmeshSystem();
  private readonly loader = new GLTFLoader();
  private readonly imageLoader = new THREE.ImageLoader();
  private readonly paper: PaperTextureBundle;

  private readonly roomRoot = new THREE.Group();
  private readonly roomMarkersRoot = new THREE.Group();
  private readonly mergedRoomBatch = new THREE.Group();
  private readonly propsRoot = new THREE.Group();
  private readonly castRoot = new THREE.Group();
  private readonly waypointMesh: THREE.Mesh;

  private readonly performers = new Map<string, PerformerEntity>();
  private readonly mountedRoomGlbs = new Map<string, THREE.Group>();
  private readonly loadingRoomPromises = new Map<string, Promise<void>>();
  private readonly mountedPropsByRoom = new Map<string, THREE.Group>();
  private readonly loadingPropRooms = new Set<string>();
  private readonly discoveredAnchors = new Map<string, THREE.Object3D>();
  private readonly stationAnchors = new Map<string, StationAnchorEntry>();
  private readonly pbrCache = new Map<string, THREE.Texture>();
  private readonly pbrBaseCache = new Map<
    string,
    { tex: THREE.Texture; clones: Set<THREE.Texture>; loaded: boolean }
  >();
  private readonly pbrTextureSet = new Set<THREE.Texture>();
  private readonly sharedRoomMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly sharedRoomMatSet = new Set<THREE.Material>();
  private readonly visibleZoneCodes = new Set<string>();
  private readonly desiredRoomUrls = new Set<string>();

  private manifest: WorldManifest | null = null;
  private activeRoom: WorldRoomSpec | null = null;
  private streamingTargetRoom: WorldRoomSpec | null = null;
  private scaleMode = "1:1";
  private heroId = "";
  private selectedPerformerId = "";
  private spawnedGuestIds = new Set<string>();
  private heroHiddenForSong = false;
  private despawningGuests = false;
  private despawnElapsed = 0;
  private despawnStartMs = 0;
  private pinCast = false;
  private performanceActive = false;
  private dialogueShot?: WorldRoomSpec["dialogueShot"];
  private performanceToken = 0;
  private preSingSnapshot: PreSingSnapshot | null = null;
  private readonly visibleCastIds = new Set<string>();
  private lastEmittedVisibleKey = "";
  private folded = false;
  private pausedForScreenshot = false;
  private ready = false;
  private rng = createSeededRandom(404);
  private streamGeneration = 0;
  private lastStreamX = Number.NaN;
  private lastStreamZ = Number.NaN;
  private scaleTweenActive = false;
  private scaleTweenElapsed = 0;
  private readonly scaleTweenDuration = 0.55;
  private scaleTweenFromMeters = 1.05;
  private scaleTweenToMeters = 1.05;
  private scaleTweenCurrentMeters = 1.05;
  private readonly scaleTweenTargetIds = new Set<string>();

  // Click-to-walk target for the 1 hero.
  private walkTargetActive = false;
  private readonly walkTarget = new THREE.Vector3();

  // Pre-allocated scratch math objects (zero per-frame GC).
  private readonly moveVec = new THREE.Vector2();
  private readonly gamepadOrbitVec = new THREE.Vector2();
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly stepVec = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly projChestVec = new THREE.Vector3();
  private readonly worldPosVec = new THREE.Vector3();
  private readonly obsProbeOrigin = new THREE.Vector3();
  private readonly obsProbeDir = new THREE.Vector3();
  private readonly camDirVec = new THREE.Vector3();
  private readonly castCenterVec = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly dragHit = new THREE.Vector3();
  private readonly bubbleBuffer: StageHudBubble[] = [];
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: StageGameCallbacks,
  ) {
    this.renderer = createRenderer(canvas);
    this.scene = new THREE.Scene();

    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = width / height;

    this.stageCamera = new StageCamera(canvas, aspect);
    this.lookdev = new StageLookdev(
      this.renderer,
      this.scene,
      this.stageCamera.camera,
      width,
      height,
      dpr,
    );

    this.roomMarkersRoot.name = "RoomMarkers";
    this.mergedRoomBatch.name = "MergedRoomBatch";
    this.roomRoot.add(this.roomMarkersRoot, this.mergedRoomBatch);
    this.scene.add(this.roomRoot, this.propsRoot, this.castRoot, this.socketsOverlay.root);

    const wpGeo = new THREE.RingGeometry(0.14, 0.21, 24);
    wpGeo.rotateX(-Math.PI / 2);
    const wpMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.waypointMesh = new THREE.Mesh(wpGeo, wpMat);
    this.waypointMesh.visible = false;
    this.waypointMesh.renderOrder = 3;
    this.scene.add(this.waypointMesh);

    this.paper = paperTextures(this.renderer, { color: "#f6efe2", seed: 404, unitsPerTile: 1.5 });

    this.input = new StageInput(canvas, {
      onTogglePlay: () => this.callbacks.onTogglePlay(),
      onGamepadSing: () => {
        if (!this.performanceActive && !livePlaybackClock().performing) {
          this.callbacks.onTogglePlay();
        }
      },
      onGamepadStop: () => {
        if (this.performanceActive) {
          if (livePlaybackClock().performing) {
            this.callbacks.onTogglePlay();
          }
          this.stopPerformance();
          return;
        }
        if (livePlaybackClock().performing) {
          this.callbacks.onTogglePlay();
          return;
        }
        const hero = this.getHero();
        if (hero && !this.stageCamera.isFollowing()) {
          this.stageCamera.enableFollow(hero.root.position, true);
          this.emitUi();
        }
      },
      onToggleFold: () => this.setFolded(!this.folded),
      onToggleCinema: () => this.callbacks.onToggleCinema(),
      onToggleScore: () => this.callbacks.onToggleScore(),
      onPickPerformer: (ndc, shiftKey) => this.pickPerformer(ndc, shiftKey),
      onDragPerformer: (id, ndc) => this.dragPerformer(id, ndc),
      onDragEnd: () => this.emitUi(),
      onGroundClick: (ndc) => this.handleGroundClick(ndc),
      setOrbitEnabled: (enabled) => {
        this.stageCamera.controls.enabled = enabled;
      },
    });

    this.loop = new Loop(
      (dt, elapsed) => this.update(dt, elapsed),
      () => this.render(),
    );

    this.attachDiagnostics();
    this.loop.start();
  }

  async loadWorld(manifestUrl: string): Promise<void> {
    const manifest = await loadWorldManifest(manifestUrl);
    if (this.disposed) return;

    this.manifest = manifest;
    this.scaleMode = manifest.scale.defaultMode;
    this.lookdev.configureFromWorld(manifest.lighting);

    if (manifest.followCamera) {
      this.stageCamera.configureFollow(
        manifest.followCamera.fov,
        manifest.followCamera.offset,
        manifest.followCamera.lookHeight,
      );
    }

    const auxLoads: Promise<void>[] = [];
    if (manifest.navmeshUrl) {
      auxLoads.push(
        this.navmesh.load(manifest.navmeshUrl).catch((err) => {
          console.warn("[StageGame] Navmesh load failed; falling back to room bounds:", err);
        }),
      );
    }
    if (manifest.socketsUrl) {
      auxLoads.push(
        this.socketsOverlay.load(manifest.socketsUrl).catch((err) => {
          console.warn("[StageGame] Sockets load failed:", err);
        }),
      );
    }
    if (manifest.stationAnchorsUrl) {
      auxLoads.push(
        this.loadStationAnchors(manifest.stationAnchorsUrl).catch((err) => {
          console.warn("[StageGame] Station anchors load failed:", err);
        }),
      );
    }
    await Promise.all(auxLoads);
    if (this.disposed) return;

    // Build generic performer shells from world.json — ONLY the single hero starts visible & mounted.
    this.disposePerformers();
    this.spawnedGuestIds.clear();
    const metersPer100Du = manifest.scale.metersPer100Du[this.scaleMode] ?? 1.05;
    const params = new URLSearchParams(window.location.search);
    const defaultHero =
      manifest.cast.find((c) => c.id === params.get("hero")) ??
      manifest.cast.find((c) => c.id === manifest.defaultHeroId) ??
      manifest.cast.find((c) => c.onStageDefault) ??
      manifest.cast[0];
    this.heroId = defaultHero?.id ?? "";
    this.selectedPerformerId = this.heroId;

    for (const spec of manifest.cast) {
      const heightMeters = (spec.heightDu / 100) * metersPer100Du;
      const entity = new PerformerEntity(spec, heightMeters, this.rng);
      entity.root.visible = spec.id === this.heroId;
      this.performers.set(spec.id, entity);
      this.castRoot.add(entity.root);
    }

    const startRoom =
      manifest.rooms.find((r) => r.id === params.get("room") || r.zoneCode === params.get("room")) ??
      manifest.rooms.find((r) => r.id === manifest.defaultRoomId) ?? manifest.rooms[0] ?? null;
    this.activeRoom = startRoom;

    const hero = this.getHero();
    if (hero) {
      const spawn = (startRoom?.id === manifest.defaultRoomId ? manifest.heroSpawn : null) ??
        startRoom?.spawn ?? startRoom?.center ?? [0, 0, 1.35];
      const ground = this.navmesh.sampleAt(spawn[0], spawn[1], spawn[2]);
      hero.root.position.set(ground.x, ground.y, ground.z);
      hero.root.rotation.y = 0;
      hero.setSelected(true);
      this.floorPlane.constant = -ground.y;
    }

    // Stream initial room + neighbors FIRST so camera wall-occlusion sees walls on frame 1.
    await Promise.all([
      this.syncStreamedRooms(true),
      hero ? hero.mount(hero.getMode(), this.loader, this.paper) : Promise.resolve(),
    ]);
    if (this.disposed) return;

    if (startRoom) {
      this.applyRoomFollowConfig(startRoom);
    }
    if (hero) {
      if (startRoom?.heroYaw !== undefined) {
        hero.root.rotation.y = startRoom.heroYaw;
      }
      this.stageCamera.snapFollowTo(hero.root.position, this.roomRoot);
    }

    this.ready = true;
    this.emitUi();
  }

  private async loadStationAnchors(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load station anchors ${url} (${res.status})`);
    }
    const raw = (await res.json()) as StationAnchorsFile;
    this.stationAnchors.clear();
    for (const entry of raw.anchors ?? []) {
      this.stationAnchors.set(canonicalCastId(entry.id), entry);
    }
  }

  private getHero(): PerformerEntity | undefined {
    return this.heroId ? this.performers.get(this.heroId) : undefined;
  }

  setLightingPreset(id: LightingPresetId): void {
    if (!VALID_LIGHTING_PRESETS.has(id)) return;
    this.lookdev.setPreset(id);
    this.lookdev.syncRoomEmissives(this.roomRoot);
    this.emitUi();
  }

  /** Stream active room + sightline neighbors cleanly and dispose far rooms without texture leaks. */
  private async syncStreamedRooms(force = false): Promise<void> {
    const targetRoom = this.streamingTargetRoom ?? this.activeRoom;
    if (!this.manifest || !targetRoom) return;
    const hero = this.getHero();
    const hx = hero ? hero.root.position.x : targetRoom.center[0];
    const hz = hero ? hero.root.position.z : targetRoom.center[2];
    if (
      !force &&
      Number.isFinite(this.lastStreamX) &&
      Math.hypot(hx - this.lastStreamX, hz - this.lastStreamZ) < 1.25
    ) {
      return;
    }
    this.lastStreamX = hx;
    this.lastStreamZ = hz;

    const maxNeighbors = this.manifest.maxStreamedNeighbors ?? 4;
    const desiredUrls = new Set<string>([targetRoom.glb]);

    const neighborUrls = [...(targetRoom.neighbors ?? [])];
    neighborUrls.sort((a, b) => {
      const ra = this.manifest!.rooms.find((r) => r.glb === a);
      const rb = this.manifest!.rooms.find((r) => r.glb === b);
      const da = ra ? Math.hypot(ra.center[0] - hx, ra.center[2] - hz) : 1e6;
      const db = rb ? Math.hypot(rb.center[0] - hx, rb.center[2] - hz) : 1e6;
      return da - db;
    });
    for (const url of neighborUrls.slice(0, maxNeighbors)) {
      desiredUrls.add(url);
    }

    const defaultRoom = this.manifest.rooms.find((r) => r.id === this.manifest!.defaultRoomId);
    const isHubSightline =
      targetRoom.id === this.manifest.defaultRoomId ||
      targetRoom.zoneCode === "Z-03" ||
      targetRoom.zoneCode === "Z-05";
    this.lookdev.trackActiveRoom(targetRoom.center, isHubSightline, targetRoom.keyLight);

    // Ensure Z-01 stays loaded whenever it is listed as a neighbor (never cropped out by distance).
    if (defaultRoom && targetRoom.neighbors?.includes(defaultRoom.glb)) {
      desiredUrls.add(defaultRoom.glb);
    }

    this.desiredRoomUrls.clear();
    for (const u of desiredUrls) {
      this.desiredRoomUrls.add(u);
    }

    const hidePrefixes = this.manifest.hideNodePrefixes ?? [];
    const rt = this.manifest.roomTransform;
    const matMaps = this.manifest.materialMaps;

    const loads: Promise<void>[] = [];
    for (const url of desiredUrls) {
      if (this.mountedRoomGlbs.has(url)) continue;
      const inFlight = this.loadingRoomPromises.get(url);
      if (inFlight) {
        loads.push(inFlight);
        continue;
      }
      const fittingsDir = this.manifest.rooms.find(r => r.glb === url)?.archiveFittings;
      const fittings = fittingsDir ? archiveFittings(fittingsDir).catch(error => {
        console.warn("Archive fitting load failed", error);
        return null;
      }) : null;
      const job = Promise.all([this.loader.loadAsync(url), fittings])
        .then(([gltf, dressing]) => {
          this.loadingRoomPromises.delete(url);
          if (this.disposed || !this.desiredRoomUrls.has(url) || this.mountedRoomGlbs.has(url)) {
            disposeObject3D(gltf.scene);
            if (dressing) disposeObject3D(dressing);
            return;
          }
          const mountGroup = new THREE.Group();
          mountGroup.name = `RoomGLB_${url}`;
          if (rt) {
            mountGroup.rotation.y = rt.rotationY;
            gltf.scene.position.set(-rt.origin[0], -rt.origin[1], -rt.origin[2]);
          }
          mountGroup.add(gltf.scene);
          mountGroup.updateMatrixWorld(true);

          gltf.scene.traverse((obj) => {
            if (hidePrefixes.some((prefix) => obj.name.startsWith(prefix))) {
              obj.visible = false;
            }
            if (
              obj.name.startsWith("STATION_") ||
              obj.name.startsWith("PROP_") ||
              obj.name.startsWith("CAM_") ||
              obj.name.startsWith("PERCH_")
            ) {
              this.discoveredAnchors.set(obj.name, obj);
            }
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.receiveShadow = true;
              mesh.castShadow = false;
              if (matMaps) {
                this.applyExplicitPbrMaps(mesh, matMaps);
              }
            }
          });

          mergeStaticMeshesByMaterial(gltf.scene);
          this.canonicalizeRoomMaterials(mountGroup);
          if (dressing) {
            dressing.rotation.y = -mountGroup.rotation.y;
            mountGroup.add(dressing);
          }
          mountGroup.updateMatrixWorld(true);
          this.mountedRoomGlbs.set(url, mountGroup);
        })
        .catch((err) => {
          this.loadingRoomPromises.delete(url);
          console.warn(`[StageGame] Room GLB load failed (${url}):`, err);
        });
      this.loadingRoomPromises.set(url, job);
      loads.push(job);
    }

    // Mount props for all desired rooms whose props are not yet mounted.
    for (const room of this.manifest.rooms) {
      if (
        desiredUrls.has(room.glb) &&
        !this.mountedPropsByRoom.has(room.id) &&
        !this.loadingPropRooms.has(room.id)
      ) {
        const hasProps = this.manifest.props.some((p) => p.roomId === room.id);
        if (hasProps) {
          this.loadingPropRooms.add(room.id);
          loads.push(this.mountRoomProps(room, 0));
        }
      }
    }

    await Promise.all(loads);
    if (this.disposed) return;

    // Unload departed room GLBs & props AFTER desired rooms finish loading to prevent blank transition frames.
    for (const [url, group] of this.mountedRoomGlbs) {
      if (!this.desiredRoomUrls.has(url)) {
        this.disposeRoomGroup(group);
        this.mountedRoomGlbs.delete(url);
      }
    }

    for (const [roomId, propGroup] of this.mountedPropsByRoom) {
      const roomSpec = this.manifest.rooms.find((r) => r.id === roomId);
      if (!roomSpec || !this.desiredRoomUrls.has(roomSpec.glb)) {
        this.propsRoot.remove(propGroup);
        disposeObject3D(propGroup);
        this.mountedPropsByRoom.delete(roomId);
      }
    }

    this.syncRoomMarkers();
    this.rebuildMergedRoomBatch();
    this.syncSocketVisibility();
    this.lookdev.syncRoomEmissives(this.roomRoot);
  }

  private applyRoomFollowConfig(room: WorldRoomSpec, walking = false): void {
    const fc = this.manifest?.followCamera;
    if (!fc && !room.followOffset && !room.followFov) return;
    const offset = room.followOffset ?? fc?.offset ?? [0, 2.25, 5.1];
    const fit = fc?.fitHero
      ? THREE.MathUtils.clamp((this.getHero()?.spec.heightDu ?? 100) / 100, 0.76, 1.85)
      : 1;
    this.stageCamera.configureFollow(
      room.followFov ?? fc?.fov ?? 38,
      [offset[0] * fit, offset[1] * fit, offset[2] * fit],
      (room.followLookHeight ?? fc?.lookHeight ?? 0.78) * fit,
      walking,
    );
  }

  private canonicalizeRoomMaterials(group: THREE.Group): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const mat = mesh.material;
      if (!(mat instanceof THREE.MeshStandardMaterial)) return;
      if (!mat.name || mat.name.includes("SetDressingAtlas") || mat.name === "Mat_MarqueeCream") {
        return;
      }

      const key = [
        mat.name,
        mat.transparent ? "t" : "o",
        mat.depthWrite ? "dw" : "nw",
        mat.side,
        mat.color.getHexString(),
        mat.emissive.getHexString(),
        mat.roughness.toFixed(3),
        mat.metalness.toFixed(3),
        mat.opacity.toFixed(3),
        mat.alphaTest.toFixed(3),
        mat.map?.uuid ?? "",
        mat.normalMap?.uuid ?? "",
        mat.roughnessMap?.uuid ?? "",
        mat.emissiveMap?.uuid ?? "",
      ].join("|");
      const canonical = this.sharedRoomMats.get(key);
      if (canonical && canonical !== mat) {
        mesh.material = canonical;
        const std = mat;
        if (std.map && this.pbrTextureSet.has(std.map)) std.map = null;
        if (std.normalMap && this.pbrTextureSet.has(std.normalMap)) std.normalMap = null;
        if (std.roughnessMap && this.pbrTextureSet.has(std.roughnessMap)) std.roughnessMap = null;
        mat.dispose();
      } else if (!canonical) {
        this.sharedRoomMats.set(key, mat);
        this.sharedRoomMatSet.add(mat);
      }
    });
  }

  private syncRoomMarkers(): void {
    this.roomMarkersRoot.clear();
    for (const url of this.mountedRoomGlbs.keys()) {
      const marker = new THREE.Group();
      marker.name = `RoomGLB_${url}`;
      this.roomMarkersRoot.add(marker);
    }
  }

  private normalizeGeometryForBatch(src: THREE.BufferGeometry, worldMatrix: THREE.Matrix4): THREE.BufferGeometry {
    const g = src.index ? src.toNonIndexed() : src.clone();
    g.applyMatrix4(worldMatrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) ensureBoxUvs(g);
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== "position" && attr !== "normal" && attr !== "uv") {
        g.deleteAttribute(attr);
      }
    }
    g.clearGroups();
    g.morphAttributes = {};
    return g;
  }

  private rebuildMergedRoomBatch(): void {
    while (this.mergedRoomBatch.children.length > 0) {
      const child = this.mergedRoomBatch.children[0]!;
      this.mergedRoomBatch.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) {
          m.geometry.dispose();
        }
      });
    }

    const buckets = new Map<
      string,
      { mat: THREE.Material; noAo: boolean; geos: THREE.BufferGeometry[] }
    >();

    for (const roomGroup of this.mountedRoomGlbs.values()) {
      roomGroup.updateMatrixWorld(true);
      roomGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry || !this.isAncestorVisible(mesh)) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const noAo = Boolean(mesh.userData.s404NoAO);
        if (mats.length === 1 && mats[0]) {
          const mat = mats[0];
          const key = `${mat.uuid}|${noAo ? 1 : 0}`;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = { mat, noAo, geos: [] };
            buckets.set(key, bucket);
          }
          bucket.geos.push(this.normalizeGeometryForBatch(mesh.geometry, mesh.matrixWorld));
        } else {
          // Keep rare multi-material primitives intact cleanly.
          const clone = new THREE.Mesh(this.normalizeGeometryForBatch(mesh.geometry, mesh.matrixWorld), mats);
          clone.receiveShadow = true;
          clone.castShadow = false;
          clone.userData.s404NoAO = noAo;
          this.mergedRoomBatch.add(clone);
        }
      });
    }

    for (const { mat, noAo, geos } of buckets.values()) {
      if (geos.length === 0) continue;
      const merged = geos.length === 1 ? geos[0]! : mergeGeometries(geos, false);
      if (geos.length > 1) {
        for (const slice of geos) slice.dispose();
      }
      if (!merged) continue;
      const outMesh = new THREE.Mesh(merged, mat);
      outMesh.name = `Batch_${mat.name || mat.uuid}`;
      outMesh.receiveShadow = true;
      const surface = this.manifest?.materialMaps?.[mat.name];
      if (surface?.worldUv) {
        merged.deleteAttribute("uv");
        ensureBoxUvs(merged);
      }
      outMesh.castShadow = surface?.castsShadow === true;
      if (mat.transparent) outMesh.renderOrder = 2;
      if (noAo) outMesh.userData.s404NoAO = true;
      this.mergedRoomBatch.add(outMesh);
    }
    this.mergedRoomBatch.updateMatrixWorld(true);
  }

  private syncSocketVisibility(): void {
    if (!this.manifest) return;
    this.visibleZoneCodes.clear();
    for (const r of this.manifest.rooms) {
      if (this.mountedRoomGlbs.has(r.glb)) {
        this.visibleZoneCodes.add(r.zoneCode);
      }
    }
    this.socketsOverlay.setVisibleZones(this.visibleZoneCodes);
  }

  /** Detach shared PBR textures & canonical shared materials before disposing room geometry/atlases cleanly. */
  private disposeRoomGroup(group: THREE.Group): void {
    const shared = this.pbrTextureSet;
    const sharedMats = this.sharedRoomMatSet;
    const dummyMat = new THREE.MeshBasicMaterial();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (!Array.isArray(mesh.material) && sharedMats.has(mesh.material)) {
        mesh.material = dummyMat;
        return;
      }
      const nextMats: THREE.Material[] = [];
      let swapped = false;
      for (const m of mats) {
        if (sharedMats.has(m)) {
          swapped = true;
          nextMats.push(dummyMat);
          continue;
        }
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && shared.has(std.map)) std.map = null;
        if (std.normalMap && shared.has(std.normalMap)) std.normalMap = null;
        if (std.roughnessMap && shared.has(std.roughnessMap)) std.roughnessMap = null;
        nextMats.push(m);
      }
      if (swapped) mesh.material = nextMats;
    });
    disposeObject3D(group);
    dummyMat.dispose();
  }

  /** Fast-travel the 1 hero to a room from the Room selector while keeping connected walking live. */
  async switchRoom(roomId: string, _immediateCamera = false): Promise<void> {
    if (!this.manifest) return;
    const room = this.manifest.rooms.find((r) => r.id === roomId) ?? this.manifest.rooms[0];
    if (!room) return;

    const rawCamId = this.preSingSnapshot
      ? this.preSingSnapshot.cameraState.activePresetId
      : this.stageCamera.getActivePresetId();
    const prevCamId = rawCamId === "perform" ? "wide" : rawCamId;
    this.performanceToken++;
    this.performanceActive = false;
    this.dialogueShot = undefined;
    this.preSingSnapshot = null;
    this.scaleTweenActive = false;
    this.scaleTweenTargetIds.clear();
    this.input.setMovementLocked(false);
    this.walkTargetActive = false;
    this.waypointMesh.visible = false;
    if (this.despawningGuests || this.spawnedGuestIds.size > 0) {
      this.finalizeDespawnGuests();
    }
    this.streamingTargetRoom = room;
    this.emitVisibleCastIfChanged();

    const hero = this.getHero();
    if (hero) {
      const target = room.spawn ?? room.center;
      const sample = this.navmesh.findStandableSpot(
        target[0],
        target[1],
        target[2],
        target[0],
        target[2],
      );
      hero.root.position.set(sample.x, sample.y, sample.z);
      if (room.heroYaw !== undefined) {
        hero.root.rotation.y = room.heroYaw;
      }
      hero.root.visible = true;
      this.heroHiddenForSong = false;
      this.floorPlane.constant = -sample.y;
    }

    await this.syncStreamedRooms(true);
    if (this.disposed || this.streamingTargetRoom !== room) return;

    this.activeRoom = room;
    this.streamingTargetRoom = null;
    this.applyRoomFollowConfig(room);
    if (prevCamId !== "follow") {
      const preservedSpec = this.resolveCameraSpec(prevCamId);
      if (preservedSpec) {
        this.stageCamera.applyPreset(preservedSpec, true);
      } else if (hero) {
        this.stageCamera.snapFollowTo(hero.root.position, this.roomRoot);
      }
    } else if (hero) {
      this.stageCamera.snapFollowTo(hero.root.position, this.roomRoot);
    }
    this.emitUi();
  }

  private async mountRoomProps(room: WorldRoomSpec, _gen: number): Promise<void> {
    if (!this.manifest) {
      this.loadingPropRooms.delete(room.id);
      return;
    }
    const roomProps = this.manifest.props.filter((p) => p.roomId === room.id);
    const roomPropGroup = new THREE.Group();
    roomPropGroup.name = `Props_${room.id}`;

    try {
      await Promise.all(
        roomProps.map(async (prop) => {
          try {
            const gltf = await this.loader.loadAsync(prop.glb);
            if (this.disposed) {
              disposeObject3D(gltf.scene);
              return;
            }
            gltf.scene.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (mesh.isMesh) {
                mesh.castShadow = true;
                mesh.receiveShadow = true;
              }
            });
            // Collapse multi-mesh static props (like the 122-node clavinet) into 1 draw call per material.
            mergeStaticMeshesByMaterial(gltf.scene);

            const holder = new THREE.Group();
            holder.name = `Prop_${prop.id}`;
            holder.add(gltf.scene);

            const anchor = prop.anchorName ? this.discoveredAnchors.get(prop.anchorName) : undefined;
            if (anchor) {
              anchor.getWorldPosition(holder.position);
              holder.rotation.y = anchor.rotation.y;
            } else {
              holder.position.set(prop.position[0], prop.position[1], prop.position[2]);
              holder.rotation.y = prop.yaw;
            }
            holder.scale.setScalar(prop.scale);

            roomPropGroup.add(holder);
          } catch (err) {
            console.warn(`[StageGame] Prop load failed (${prop.glb}):`, err);
          }
        }),
      );
    } finally {
      this.loadingPropRooms.delete(room.id);
    }

    if (
      this.disposed ||
      !this.desiredRoomUrls.has(room.glb) ||
      this.mountedPropsByRoom.has(room.id)
    ) {
      disposeObject3D(roomPropGroup);
      return;
    }

    this.propsRoot.add(roomPropGroup);
    this.mountedPropsByRoom.set(room.id, roomPropGroup);
  }

  private isAncestorVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  /** Detect whether a mounted prop stands directly downstage (+Z) in front of a riser/stage anchor. */
  private isForwardPropSightlineBlocked(x: number, floorY: number, z: number): boolean {
    if (this.propsRoot.children.length === 0) return false;
    this.obsProbeOrigin.set(x, floorY + 0.36, z);
    this.obsProbeDir.set(0, 0, 1);
    this.raycaster.set(this.obsProbeOrigin, this.obsProbeDir);
    this.raycaster.near = 0.05;
    this.raycaster.far = 0.95;
    const hits = this.raycaster.intersectObjects(this.propsRoot.children, true);
    return hits.some((h) => this.isAncestorVisible(h.object));
  }

  /**
   * Raycast `roomRoot` + `propsRoot` to detect solid physical obstacles (crates, seats, clavinet,
   * mic stands, acoustic baffles, server racks, low shelves) within `radius` of `(x, floorY, z)`.
   */
  private hitsRoomOrPropObstacle(
    x: number,
    floorY: number,
    z: number,
    radius = 0.24,
    checkOverhead = false,
  ): boolean {
    const targets = [...this.roomRoot.children, ...this.propsRoot.children];
    if (targets.length === 0) return false;

    const ring = radius * 0.72;
    const downOffsets: readonly [number, number][] = [
      [0, 0],
      [ring, 0],
      [-ring, 0],
      [0, ring],
      [0, -ring],
    ];
    this.obsProbeDir.set(0, -1, 0);
    for (const [ox, oz] of downOffsets) {
      this.obsProbeOrigin.set(x + ox, floorY + 1.15, z + oz);
      this.raycaster.set(this.obsProbeOrigin, this.obsProbeDir);
      this.raycaster.near = 0.02;
      this.raycaster.far = 1.03;
      const hits = this.raycaster.intersectObjects(targets, true);
      for (const hit of hits) {
        if (!this.isAncestorVisible(hit.object)) continue;
        if (hit.point.y >= floorY + 0.14 && hit.point.y <= floorY + 1.12) {
          return true;
        }
      }
    }

    // Horizontal torso/shin sweep catches thin mic poles, vertical glass, and tall wall edges.
    for (const probeH of [floorY + 0.42, floorY + 0.82]) {
      this.obsProbeOrigin.set(x, probeH, z);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        this.obsProbeDir.set(Math.cos(ang), 0, Math.sin(ang));
        this.raycaster.set(this.obsProbeOrigin, this.obsProbeDir);
        this.raycaster.near = 0.02;
        this.raycaster.far = radius + 0.08;
        const hits = this.raycaster.intersectObjects(targets, true);
        for (const hit of hits) {
          if (!this.isAncestorVisible(hit.object)) continue;
          if (hit.point.y <= floorY + 0.14) continue;
          if (hit.face && Math.abs(hit.face.normal.y) > 0.88 && hit.point.y <= floorY + 0.18) continue;
          return true;
        }
      }
    }

    if (checkOverhead) {
      this.obsProbeOrigin.set(x, floorY + 0.25, z);
      this.obsProbeDir.set(0, 1, 0);
      this.raycaster.set(this.obsProbeOrigin, this.obsProbeDir);
      this.raycaster.near = 0.2;
      this.raycaster.far = 1.32;
      const upHits = this.raycaster.intersectObjects(targets, true);
      for (const hit of upHits) {
        if (!this.isAncestorVisible(hit.object)) continue;
        if (hit.point.y < floorY + 1.48) {
          return true;
        }
      }
    }

    return false;
  }

  /** Axis-separated hero movement solving both `NavmeshSystem` bounds and loaded room/prop obstacles. */
  private resolveHeroStep(
    curX: number,
    curY: number,
    curZ: number,
    nextX: number,
    nextZ: number,
    radius = 0.22,
  ) {
    // Stepping down a low riser lip (e.g. Z-01/03 0.297m drum riser) places the trailing ring
    // probe briefly over the ledge behind the heels; keep obstacle checks above the higher slab.
    const stepFloorY = (toY: number) =>
      curY - toY > 0.08 && curY - toY <= 0.42 ? Math.max(curY, toY) : toY;

    const navFull = this.navmesh.resolveMove(curX, curY, curZ, nextX, nextZ, radius);
    // An unobstructed step needs no second sweep at the old position.
    if (
      !this.hitsRoomOrPropObstacle(navFull.x, stepFloorY(navFull.y), navFull.z, radius) ||
      this.hitsRoomOrPropObstacle(curX, curY, curZ, radius * 0.92)
    ) {
      return navFull;
    }

    const slideX = this.navmesh.resolveMove(curX, curY, curZ, nextX, curZ, radius);
    if (
      Math.hypot(slideX.x - curX, slideX.z - curZ) > 1e-4 &&
      !this.hitsRoomOrPropObstacle(slideX.x, stepFloorY(slideX.y), slideX.z, radius)
    ) {
      return slideX;
    }

    const slideZ = this.navmesh.resolveMove(curX, curY, curZ, curX, nextZ, radius);
    if (
      Math.hypot(slideZ.x - curX, slideZ.z - curZ) > 1e-4 &&
      !this.hitsRoomOrPropObstacle(slideZ.x, stepFloorY(slideZ.y), slideZ.z, radius)
    ) {
      return slideZ;
    }

    return { walkable: false, x: curX, y: curY, z: curZ, worldId: navFull.worldId, zoneId: navFull.zoneId };
  }

  /** Sample walkable slabs in the active room to locate the widest unobstructed flat pocket for staging. */
  private findBestClearPocket(
    room: WorldRoomSpec,
    heroPos: THREE.Vector3,
  ): { x: number; y: number; z: number; minX: number; maxX: number; minZ: number; maxZ: number } {
    const regions = this.navmesh.getRegionsForWorld(room.id);
    const flatRegions = regions.filter(
      (r) => !r.surfaceType || r.surfaceType === "FLAT_SLAB" || r.surfaceType === "GALLERY",
    );
    const searchRegions = flatRegions.length > 0 ? flatRegions : regions;

    const candidates: {
      x: number;
      y: number;
      z: number;
      isFlat: boolean;
      regionBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    }[] = [];

    if (searchRegions.length > 0) {
      for (const r of searchRegions) {
        const b = r.walkBounds;
        const step = 0.78;
        const x0 = b.minX + 0.42;
        const x1 = b.maxX - 0.42;
        const z0 = b.minZ + 0.42;
        const z1 = b.maxZ - 0.42;
        if (x1 < x0 || z1 < z0) {
          candidates.push({
            x: (b.minX + b.maxX) * 0.5,
            y: r.floorY,
            z: (b.minZ + b.maxZ) * 0.5,
            isFlat: true,
            regionBounds: b,
          });
          continue;
        }
        for (let x = x0; x <= x1 + 0.01; x += step) {
          for (let z = z0; z <= z1 + 0.01; z += step) {
            candidates.push({ x, y: r.floorY, z, isFlat: true, regionBounds: b });
          }
        }
      }
    }

    const fallbackBounds = room.walkBounds ?? {
      minX: room.center[0] - 2.2,
      maxX: room.center[0] + 2.2,
      minZ: room.center[2] - 2.2,
      maxZ: room.center[2] + 2.2,
    };
    const spawnPt = room.spawn ?? room.center;
    candidates.unshift(
      { x: heroPos.x, y: heroPos.y, z: heroPos.z, isFlat: false, regionBounds: fallbackBounds },
      { x: spawnPt[0], y: spawnPt[1], z: spawnPt[2], isFlat: false, regionBounds: fallbackBounds },
    );

    const probeOffsets: readonly [number, number][] = [
      [0.58, 0],
      [-0.58, 0],
      [0, 0.58],
      [0, -0.58],
      [0.55, 0.55],
      [-0.55, 0.55],
      [0.55, -0.55],
      [-0.55, -0.55],
      [1.05, 0],
      [-1.05, 0],
    ];

    // Stage 1: pure navmesh clear-area ranking (<0.2 ms, zero mesh raycasts).
    const finalists: { c: (typeof candidates)[number]; navScore: number }[] = [];
    for (const c of candidates) {
      if (!this.navmesh.isAreaWalkable(c.x, c.y, c.z, 0.24)) continue;
      let navClear = 0;
      for (const [dx, dz] of probeOffsets) {
        if (this.navmesh.isAreaWalkable(c.x + dx, c.y, c.z + dz, 0.2)) {
          navClear += 1;
        }
      }
      const distHero = Math.hypot(c.x - heroPos.x, c.z - heroPos.z);
      const distSpawn = Math.hypot(c.x - spawnPt[0], c.z - spawnPt[2]);
      const navScore =
        navClear * 2.2 +
        (c.isFlat ? 2.5 : 0) -
        Math.min(distHero, 6) * 0.14 -
        Math.min(distSpawn, 6) * 0.08;
      finalists.push({ c, navScore });
    }
    finalists.sort((a, b) => b.navScore - a.navScore);

    // Stage 2: exact 3D obstacle verification on top finalists only.
    const cardinalOffsets: readonly [number, number][] = [
      [0.62, 0],
      [-0.62, 0],
      [0, 0.62],
      [0, -0.62],
    ];
    let bestScore = -Infinity;
    let best = {
      x: spawnPt[0],
      y: spawnPt[1],
      z: spawnPt[2],
      minX: fallbackBounds.minX + 0.4,
      maxX: fallbackBounds.maxX - 0.4,
      minZ: fallbackBounds.minZ + 0.4,
      maxZ: fallbackBounds.maxZ - 0.4,
    };

    for (const { c, navScore } of finalists.slice(0, 10)) {
      if (this.hitsRoomOrPropObstacle(c.x, c.y, c.z, 0.26, true)) continue;

      let obsClear = 0;
      for (const [dx, dz] of cardinalOffsets) {
        const nx = c.x + dx;
        const nz = c.z + dz;
        if (this.navmesh.isAreaWalkable(nx, c.y, nz, 0.2) && !this.hitsRoomOrPropObstacle(nx, c.y, nz, 0.22, false)) {
          obsClear += 1;
        }
      }

      const score = navScore + obsClear * 1.8;
      if (score > bestScore) {
        bestScore = score;
        let minX = Math.max(fallbackBounds.minX, c.regionBounds.minX) + 0.35;
        let maxX = Math.min(fallbackBounds.maxX, c.regionBounds.maxX) - 0.35;
        if (maxX - minX < 1.2) {
          minX = c.regionBounds.minX + 0.35;
          maxX = c.regionBounds.maxX - 0.35;
        }
        let minZ = Math.max(fallbackBounds.minZ, c.regionBounds.minZ) + 0.35;
        let maxZ = Math.min(fallbackBounds.maxZ, c.regionBounds.maxZ) - 0.35;
        if (maxZ - minZ < 1.2) {
          minZ = c.regionBounds.minZ + 0.35;
          maxZ = c.regionBounds.maxZ - 0.35;
        }
        best = { x: c.x, y: c.y, z: c.z, minX, maxX, minZ, maxZ };
      }
    }

    return best;
  }

  /** Compute strict on-screen frustum visibility for every onstage mounted performer. */
  private isEntityOnScreen(entity: PerformerEntity): boolean {
    if (!entity.root.visible || !entity.isMounted() || entity.isFolded()) return false;
    const h = (entity.spec.heightDu / 100) * (this.manifest?.scale.metersPer100Du[this.scaleMode] ?? 1.05);
    this.projChestVec.set(
      entity.root.position.x,
      entity.root.position.y + Math.max(0.2, h * 0.55),
      entity.root.position.z,
    );
    this.projChestVec.project(this.stageCamera.camera);
    if (this.projChestVec.z < -1 || this.projChestVec.z > 1) return false;
    if (Math.abs(this.projChestVec.x) > 1.04 || Math.abs(this.projChestVec.y) > 1.02) return false;
    return true;
  }

  private emitVisibleCastIfChanged(): void {
    this.visibleCastIds.clear();
    if (this.performanceActive) {
      for (const entity of this.performers.values()) {
        if (this.isEntityOnScreen(entity)) {
          this.visibleCastIds.add(entity.id);
        }
      }
    }
    const key = [...this.visibleCastIds].sort().join(",");
    if (key !== this.lastEmittedVisibleKey) {
      this.lastEmittedVisibleKey = key;
      this.callbacks.onVisibleCastChange?.(this.visibleCastIds);
    }
  }

  /**
   * CORE LOOP (`moppet-choir-e9b.58` + `e9b.68` Walk/Perform split):
   * - Snapshot pre-Sing Walk state (`1:1`), lock WASD/click displacement, and enter `2.5x` stage scale.
   * - In primary stage room (`Z-01`): `STATION_*` blocking with mic/clavinet clearance, height tiering & +Z facing.
   * - In other rooms (`Z-02..Z-11`): obstacle-free flat pocket with height-sorted choral arcs.
   * - Always settle mount jobs cleanly & sync exact visible cast via `onVisibleCastChange`.
   */
  async startPerformance(songCastIds: readonly string[]): Promise<void> {
    const hero = this.getHero();
    if (!hero || !this.manifest) return;

    const perfToken = ++this.performanceToken;

    if (!this.preSingSnapshot) {
      this.preSingSnapshot = {
        scaleMode: this.scaleMode,
        roomId: this.activeRoom?.id ?? this.manifest.defaultRoomId,
        heroPos: hero.root.position.clone(),
        heroYaw: hero.root.rotation.y,
        cameraState: this.stageCamera.captureRestoreState(),
      };
    }

    this.input.setMovementLocked(true);
    this.walkTargetActive = false;
    this.waypointMesh.visible = false;
    if (this.despawningGuests) {
      this.finalizeDespawnGuests();
    }
    this.despawningGuests = false;
    this.despawnElapsed = 0;
    this.performanceActive = true;
    this.folded = false;
    hero.setFolded(false, 0, 0);

    // Ensure active room GLB is mounted (without hanging on slow neighbors) so obstacle raycasts work cleanly.
    if (this.activeRoom && !this.mountedRoomGlbs.has(this.activeRoom.glb)) {
      await Promise.race([
        this.syncStreamedRooms(true),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]);
      if (this.disposed || perfToken !== this.performanceToken || !this.performanceActive) return;
    }

    // Two-scene split: target Performance Stage scale (`2.5x`); pre-mounted cast tween smoothly with camera.
    const fromScaleMeters = this.scaleTweenActive
      ? this.scaleTweenCurrentMeters
      : (this.manifest.scale.metersPer100Du[this.scaleMode] ?? 1.05);
    const dialogue = moppetStore.getState().piece.kind === "skit" && songCastIds.length <= 2;
    const twoShot = dialogue ? this.activeRoom?.dialogueShot : undefined;
    const targetScaleMode = dialogue ? this.scaleMode : this.manifest.scale.metersPer100Du["2.5x"] ? "2.5x" : this.scaleMode;
    const toScaleMeters = this.manifest.scale.metersPer100Du[targetScaleMode] ?? fromScaleMeters;
    const preMountedIds = new Set<string>();
    for (const ent of this.performers.values()) {
      if (ent.isMounted()) {
        preMountedIds.add(ent.id);
      } else {
        ent.setTargetHeight((ent.spec.heightDu / 100) * toScaleMeters);
      }
    }
    this.scaleTweenActive = false;
    this.scaleTweenTargetIds.clear();
    if (this.scaleMode !== targetScaleMode) {
      this.scaleMode = targetScaleMode;
      this.emitUi();
    }

    // Resolve unique valid manifest cast IDs for this song.
    const uniqueCast: string[] = [];
    for (const rawId of songCastIds) {
      const cid = canonicalCastId(rawId);
      if (this.performers.has(cid) && !uniqueCast.includes(cid)) {
        uniqueCast.push(cid);
      }
    }
    if (uniqueCast.length === 0) {
      uniqueCast.push(this.heroId);
    }

    const nextSongSet = new Set(uniqueCast);
    const heroInSong = nextSongSet.has(this.heroId);

    // Clear any previously spawned guests that are NOT in this song.
    for (const oldId of [...this.spawnedGuestIds]) {
      if (!nextSongSet.has(oldId)) {
        const old = this.performers.get(oldId);
        if (old) {
          old.root.visible = false;
          old.unmountVisual();
        }
        this.spawnedGuestIds.delete(oldId);
      }
    }

    if (!heroInSong) {
      hero.root.visible = false;
      this.heroHiddenForSong = true;
    } else {
      hero.root.visible = true;
      this.heroHiddenForSong = false;
    }

    const isDefaultStageRoom = this.activeRoom?.id === this.manifest.defaultRoomId;
    const occupiedSpots: { x: number; z: number }[] = [];
    const placedEntities: PerformerEntity[] = [];
    const mountJobs: Promise<void>[] = [];

    const runTimedMount = (entity: PerformerEntity, delaySec: number, foldLayer: number): Promise<void> =>
      Promise.race([
        entity.mount(entity.getMode(), this.loader, this.paper, {
          startFolded: true,
          popUpDelaySec: delaySec,
          foldLayer,
        }),
        new Promise<void>((resolve) => {
          setTimeout(() => {
            if (!entity.isMounted() && entity.getMode() === "glb") {
              void entity.mount("papercraft", this.loader, this.paper, {
                startFolded: true,
                popUpDelaySec: delaySec,
                foldLayer,
              }).finally(resolve);
            } else {
              resolve();
            }
          }, 5500);
        }),
      ]).catch((err) => {
        console.warn(`[StageGame] Mount recovered for ${entity.id}:`, err);
      });

    let pocketBounds = this.activeRoom?.walkBounds;
    if (isDefaultStageRoom) {
      const activeRoomId = this.activeRoom!.id;
      const roomCenter = this.activeRoom!.center;

      interface SlotCandidate {
        castId: string;
        entity: PerformerEntity;
        tx: number;
        ty: number;
        tz: number;
      }

      const rawSlots: SlotCandidate[] = [];
      for (const castId of uniqueCast) {
        const entity = this.performers.get(castId);
        if (!entity) continue;

        let tx = entity.spec.position[0];
        let ty = entity.spec.position[1];
        let tz = entity.spec.position[2];

        const emptyAnchor = entity.spec.anchorName
          ? this.discoveredAnchors.get(entity.spec.anchorName)
          : undefined;
        if (emptyAnchor) {
          emptyAnchor.getWorldPosition(this.worldPosVec);
          const anchorY = this.worldPosVec.y;
          const riserFallbackClear =
            entity.spec.roomId === activeRoomId &&
            entity.spec.position[1] >= 0.25 &&
            this.isForwardPropSightlineBlocked(this.worldPosVec.x, anchorY, this.worldPosVec.z) &&
            !this.isForwardPropSightlineBlocked(
              entity.spec.position[0],
              entity.spec.position[1],
              entity.spec.position[2],
            );
          if (!riserFallbackClear) {
            tx = this.worldPosVec.x;
            ty = anchorY;
            tz = this.worldPosVec.z;
          }
        } else if (entity.spec.roomId !== activeRoomId) {
          const jsonAnchor = this.stationAnchors.get(castId);
          if (jsonAnchor && jsonAnchor.worldId === activeRoomId) {
            tx = jsonAnchor.position[0];
            ty = jsonAnchor.position[1];
            tz = jsonAnchor.position[2];
          }
        }

        // Keep center vocalists slightly behind foreground mic poles so mics never spear torsos/heads.
        if (Math.abs(tx) < 1.15 && tz > 1.38) {
          tz = 1.32;
        }

        rawSlots.push({ castId, entity, tx, ty, tz });
      }

      // Ensure front-center vocalists never tower over rear compact singers in the same sightline.
      for (let i = 0; i < rawSlots.length; i++) {
        const front = rawSlots[i]!;
        if (Math.abs(front.tx) >= 1.2 || front.tz < 0.9 || front.entity.spec.heightDu < 112) continue;
        for (let j = 0; j < rawSlots.length; j++) {
          if (i === j) continue;
          const back = rawSlots[j]!;
          if (back.tz < front.tz - 0.3 && Math.abs(back.tx - front.tx) < 1.1 && back.entity.spec.heightDu <= 95) {
            const [fx, fy, fz] = [front.tx, front.ty, front.tz];
            front.tx = back.tx;
            front.ty = back.ty;
            front.tz = back.tz;
            back.tx = fx;
            back.ty = fy;
            back.tz = fz;
            break;
          }
        }
      }

      // Guarantee foreground vocalists step up near center mics when multi-singer songs leave both mics empty.
      const frontMicCheck = rawSlots.filter((s) => Math.abs(s.tx) < 0.95 && s.tz >= 0.95);
      if (rawSlots.length >= 2 && frontMicCheck.length === 0) {
        const sortedShort = [...rawSlots].sort((a, b) => a.entity.spec.heightDu - b.entity.spec.heightDu);
        const leadA = sortedShort[0];
        if (leadA) {
          leadA.tx = -0.48;
          leadA.ty = 0;
          leadA.tz = 1.32;
        }
        const leadB = sortedShort[1];
        if (leadB && sortedShort.length >= 4) {
          leadB.tx = 0.48;
          leadB.ty = 0;
          leadB.tz = 1.32;
        }
      }

      rawSlots.forEach((slot, idx) => {
        const { castId, entity, tx, ty, tz } = slot;
        const isElevatedRiser = ty >= 0.25;
        const anchorX = isElevatedRiser ? tx : roomCenter[0];
        const anchorY = isElevatedRiser ? ty : 0;
        const anchorZ = isElevatedRiser ? tz : roomCenter[2];
        const clearRadius = isElevatedRiser ? 0.16 : 0.24;
        const rawSpot = this.navmesh.findStandableSpot(
          anchorX,
          anchorY,
          anchorZ,
          tx,
          tz,
          clearRadius,
          occupiedSpots,
          isElevatedRiser ? 0.48 : 0.66,
          (sx, sy, sz) =>
            (!isElevatedRiser || sy >= 0.2) &&
            !this.hitsRoomOrPropObstacle(sx, sy, sz, clearRadius),
        );
        const spot =
          isElevatedRiser && rawSpot.y < 0.2
            ? { ...rawSpot, x: tx, y: ty, z: tz }
            : rawSpot;
        occupiedSpots.push({ x: spot.x, z: spot.z });

        entity.root.position.set(spot.x, spot.y, spot.z);
        entity.root.rotation.y = Math.atan2(-spot.x * 0.35, 6.8 - spot.z);
        placedEntities.push(entity);

        const delay = Math.min(0.28, 0.02 + idx * 0.02);
        if (!entity.isMounted()) {
          if (castId !== this.heroId) {
            entity.root.visible = false;
            this.spawnedGuestIds.add(castId);
          }
          mountJobs.push(
            runTimedMount(entity, delay, idx + 1).then(() => {
              if (
                !this.disposed &&
                perfToken === this.performanceToken &&
                this.performanceActive &&
                entity.isMounted()
              ) {
                entity.root.visible = true;
                entity.setFolded(false, 0, idx + 1);
                this.emitVisibleCastIfChanged();
                this.emitUi();
              }
            }),
          );
        } else {
          if (castId !== this.heroId) {
            this.spawnedGuestIds.add(castId);
          }
          entity.root.visible = true;
          entity.setFolded(false, delay, idx + 1);
        }
      });
    } else {
      // Clear flat-pocket choral arc staging in Z-02..Z-11, sorted shortest-front to tallest-back.
      const pocket = twoShot
        ? { x: twoShot.center[0], y: twoShot.center[1], z: twoShot.center[2], ...this.activeRoom!.walkBounds }
        : this.findBestClearPocket(this.activeRoom!, hero.root.position);
      if (pocketBounds) {
        pocketBounds = {
          minX: Math.min(pocketBounds.minX, pocket.minX - 0.35),
          maxX: Math.max(pocketBounds.maxX, pocket.maxX + 0.35),
          minZ: Math.min(pocketBounds.minZ, pocket.minZ - 0.35),
          maxZ: Math.max(pocketBounds.maxZ, pocket.maxZ + 0.35),
        };
      }

      if (twoShot) this.camDirVec.fromArray(twoShot.camera);
      else this.camDirVec.copy(this.stageCamera.camera.position);
      this.camDirVec.sub(new THREE.Vector3(pocket.x, pocket.y, pocket.z));
      this.camDirVec.y = 0;
      if (this.camDirVec.lengthSq() < 1e-4) {
        this.camDirVec.set(0, 0, 1);
      }
      this.camDirVec.normalize();
      const rightX = this.camDirVec.z;
      const rightZ = -this.camDirVec.x;

      const sortedEntities = uniqueCast
        .map((id) => this.performers.get(id))
        .filter((e): e is PerformerEntity => Boolean(e))
        .sort((a, b) => a.spec.heightDu - b.spec.heightDu);

      const availDepth = Math.max(1.2, pocket.maxZ - pocket.minZ);
      const availWidth = Math.max(
        1.3,
        Math.min(2.65, pocket.maxX - pocket.minX, availDepth * 1.15),
      );
      const cols = Math.max(
        2,
        Math.min(4, sortedEntities.length, Math.floor(availWidth / 0.65) + 1),
      );
      const rows = Math.ceil(sortedEntities.length / cols);

      sortedEntities.forEach((entity, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const rowCount = Math.min(cols, sortedEntities.length - row * cols);
        const spacing = Math.min(twoShot?.spacing ?? (dialogue ? 0.94 : 0.76), availWidth / Math.max(1, rowCount));
        const staggerOffset = rows > 1 ? (row % 2 === 1 ? spacing * 0.44 : -spacing * 0.14) : 0;
        const lateral = (col - (rowCount - 1) * 0.5) * spacing + staggerOffset;
        const depthOffset = (row - (rows - 1) * 0.12) * 0.62 + Math.abs(lateral) * 0.1;

        let prefX = pocket.x + rightX * lateral - this.camDirVec.x * depthOffset;
        let prefZ = pocket.z + rightZ * lateral - this.camDirVec.z * depthOffset;
        prefX = THREE.MathUtils.clamp(prefX, pocket.minX, pocket.maxX);
        prefZ = THREE.MathUtils.clamp(prefZ, pocket.minZ, pocket.maxZ);

        const spot = this.navmesh.findStandableSpot(
          pocket.x,
          pocket.y,
          pocket.z,
          prefX,
          prefZ,
          0.22,
          occupiedSpots,
          0.6,
          (sx, sy, sz) =>
            sx >= pocket.minX - 0.15 &&
            sx <= pocket.maxX + 0.15 &&
            sz >= pocket.minZ - 0.15 &&
            sz <= pocket.maxZ + 0.15 &&
            !this.hitsRoomOrPropObstacle(sx, sy, sz, 0.22, true),
        );
        occupiedSpots.push({ x: spot.x, z: spot.z });

        entity.root.position.set(spot.x, spot.y, spot.z);
        placedEntities.push(entity);

        if (entity.id !== this.heroId) {
          this.spawnedGuestIds.add(entity.id);
        }

        const delay = Math.min(0.28, 0.02 + idx * 0.02);
        if (!entity.isMounted()) {
          if (entity.id !== this.heroId) {
            entity.root.visible = false;
          }
          mountJobs.push(
            runTimedMount(entity, delay, idx + 1).then(() => {
              if (
                !this.disposed &&
                perfToken === this.performanceToken &&
                this.performanceActive &&
                entity.isMounted()
              ) {
                entity.root.visible = true;
                entity.setFolded(false, 0, idx + 1);
                this.emitVisibleCastIfChanged();
                this.emitUi();
              }
            }),
          );
        } else {
          entity.root.visible = true;
          entity.setFolded(false, delay, idx + 1);
        }
      });
    }

    await Promise.all(mountJobs);
    if (this.disposed || perfToken !== this.performanceToken || !this.performanceActive) {
      for (const oldId of [...this.spawnedGuestIds]) {
        const old = this.performers.get(oldId);
        if (old) {
          old.root.visible = false;
          old.setFolded(false, 0, 0);
          old.unmountVisual();
        }
      }
      this.spawnedGuestIds.clear();
      this.emitVisibleCastIfChanged();
      this.emitUi();
      return;
    }

    if (Math.abs(toScaleMeters - fromScaleMeters) > 1e-4) {
      this.scaleTweenTargetIds.clear();
      for (const e of placedEntities) {
        if (preMountedIds.has(e.id)) {
          this.scaleTweenTargetIds.add(e.id);
        }
      }
      if (this.scaleTweenTargetIds.size > 0) {
        this.scaleTweenFromMeters = fromScaleMeters;
        this.scaleTweenToMeters = toScaleMeters;
        this.scaleTweenCurrentMeters = fromScaleMeters;
        this.scaleTweenElapsed = 0;
        this.scaleTweenActive = true;
      }
      const baseLook = this.manifest.followCamera?.lookHeight ?? 0.78;
      const scaleFactor = Math.max(0.45, Math.min(1.2, toScaleMeters / 1.05));
      this.stageCamera.setFollowLookHeight(baseLook * scaleFactor);
    }

    const castPositions: { x: number; y: number; z: number; height: number }[] = [];
    this.castCenterVec.set(0, 0, 0);
    let visibleCastCount = 0;

    placedEntities.forEach((e, idx) => {
      e.root.visible = true;
      e.setFolded(false, Math.min(0.24, 0.02 + idx * 0.02), idx + 1);
      const height = (e.spec.heightDu / 100) * toScaleMeters;
      castPositions.push({
        x: e.root.position.x,
        y: e.root.position.y,
        z: e.root.position.z,
        height,
      });
      this.castCenterVec.add(e.root.position);
      visibleCastCount++;
    });

    if (visibleCastCount > 0) {
      this.castCenterVec.divideScalar(visibleCastCount);
    } else {
      this.castCenterVec.copy(hero.root.position);
    }

    let maxRadius = 1.0;
    for (const e of placedEntities) {
      maxRadius = Math.max(maxRadius, e.root.position.distanceTo(this.castCenterVec));
    }

    this.dialogueShot = twoShot;
    if (twoShot) {
      this.frameDialogue(twoShot);
    } else if (isDefaultStageRoom) {
      const isPortrait = (this.stageCamera.camera.aspect || 16 / 9) < 0.75;
      this.camDirVec.set(0, 0, 1);
      this.stageCamera.enterPerformanceFraming(this.castCenterVec, this.camDirVec, maxRadius, {
        maxCameraZ: isPortrait ? 8.85 : 7.45,
        fov: isPortrait ? 48 : 44,
        camHeight: isPortrait ? 2.45 : 2.38,
        castPositions,
        occluderRoot: this.roomRoot,
        marginFraction: isPortrait ? 0.76 : 0.84,
      });
    } else {
      this.camDirVec.subVectors(this.stageCamera.camera.position, this.castCenterVec);
      this.camDirVec.y = 0;
      if (this.camDirVec.lengthSq() < 1e-4) this.camDirVec.set(0, 0, 1);
      this.camDirVec.normalize();
      this.stageCamera.enterPerformanceFraming(this.castCenterVec, this.camDirVec, maxRadius, {
        roomBounds: pocketBounds,
        ...(dialogue ? { camHeight: 0.94, fov: 38, distance: 3.4 } : {}),
        castPositions,
        occluderRoot: this.roomRoot,
        marginFraction: 0.78,
      });
    }

    this.stageCamera.getPlannedCameraPosition(this.worldPosVec);
    for (const e of placedEntities) {
      const dx = this.worldPosVec.x - e.root.position.x;
      const dz = this.worldPosVec.z - e.root.position.z;
      if (Math.hypot(dx, dz) > 0.1) {
        e.root.rotation.y = Math.atan2(dx, dz);
        if (dialogue && placedEntities.length === 2) {
          e.root.rotation.y += placedEntities[0] === e ? 0.22 : -0.22;
        }
      }
      e.setFacingFlip(1);
    }

    this.visibleCastIds.clear();
    for (const e of placedEntities) {
      if (e.root.visible && e.isMounted()) {
        this.visibleCastIds.add(e.id);
      }
    }
    this.lastEmittedVisibleKey = [...this.visibleCastIds].sort().join(",");
    this.callbacks.onVisibleCastChange?.(this.visibleCastIds);
    this.emitUi();
  }

  private frameDialogue(shot: NonNullable<WorldRoomSpec["dialogueShot"]>, immediate = false): void {
    // Keep both actors in the measured aisle as the viewport changes shape.
    const { camera, center, spacing } = shot;
    const distance = Math.hypot(camera[0] - center[0], camera[2] - center[2]);
    const halfWidth = spacing / 2 + 0.44;
    const fit = 2 * Math.atan(halfWidth / (distance * this.stageCamera.camera.aspect));
    this.stageCamera.applyPreset({
      id: "perform", label: "Dialogue", position: camera,
      target: [center[0], center[1] + 0.55, center[2]],
      fov: Math.max(shot.fov, THREE.MathUtils.radToDeg(fit)),
    }, immediate);
  }

  /** Fold & dispose spawned song guests when stopping and cleanly restore Walk (`1:1`) + camera elevation. */
  stopPerformance(): void {
    this.performanceToken++;
    const wasPerforming = this.performanceActive;
    this.performanceActive = false;
    this.dialogueShot = undefined;
    this.input.setMovementLocked(false);

    if (!wasPerforming && this.despawningGuests && !this.preSingSnapshot) {
      return;
    }

    const hero = this.getHero();
    if (hero && this.heroHiddenForSong) {
      hero.root.visible = true;
      this.heroHiddenForSong = false;
    }

    if (this.preSingSnapshot) {
      const snap = this.preSingSnapshot;
      this.preSingSnapshot = null;
      if (this.scaleMode !== snap.scaleMode && this.manifest?.scale.metersPer100Du[snap.scaleMode]) {
        const fromMeters = this.scaleTweenActive
          ? this.scaleTweenCurrentMeters
          : (this.manifest.scale.metersPer100Du[this.scaleMode] ?? 0.635);
        const targetMeters = this.manifest.scale.metersPer100Du[snap.scaleMode]!;
        this.scaleMode = snap.scaleMode;
        this.scaleTweenTargetIds.clear();
        for (const entity of this.performers.values()) {
          if (this.pinCast || !this.spawnedGuestIds.has(entity.id)) {
            if (entity.isMounted() && entity.root.visible) {
              this.scaleTweenTargetIds.add(entity.id);
            } else {
              entity.setTargetHeight((entity.spec.heightDu / 100) * targetMeters);
            }
          }
        }
        if (Math.abs(targetMeters - fromMeters) > 1e-4 && this.scaleTweenTargetIds.size > 0) {
          this.scaleTweenFromMeters = fromMeters;
          this.scaleTweenToMeters = targetMeters;
          this.scaleTweenCurrentMeters = fromMeters;
          this.scaleTweenElapsed = 0;
          this.scaleTweenActive = true;
        }
        const baseLook = this.manifest.followCamera?.lookHeight ?? 0.78;
        const scaleFactor = Math.max(0.45, Math.min(1.2, targetMeters / 1.05));
        this.stageCamera.setFollowLookHeight(baseLook * scaleFactor);
      }
      if (hero) {
        hero.root.position.copy(snap.heroPos);
        hero.root.rotation.y = snap.heroYaw;
        this.floorPlane.constant = -snap.heroPos.y;
      }
      this.stageCamera.restoreState(snap.cameraState, this.roomRoot, true);
    } else if (wasPerforming && hero) {
      this.stageCamera.enableFollow(hero.root.position, true, this.roomRoot);
    }

    this.emitVisibleCastIfChanged();

    if (this.pinCast || this.spawnedGuestIds.size === 0) {
      this.emitUi();
      return;
    }

    let idx = 0;
    for (const id of this.spawnedGuestIds) {
      const entity = this.performers.get(id);
      if (entity) {
        entity.setFolded(true, idx * 0.012, idx + 1);
        idx++;
      }
    }
    this.despawningGuests = true;
    this.despawnElapsed = 0;
    this.despawnStartMs = performance.now();
    this.emitUi();
  }

  private finalizeDespawnGuests(): void {
    for (const id of this.spawnedGuestIds) {
      const entity = this.performers.get(id);
      if (entity) {
        entity.root.visible = false;
        entity.setFolded(false, 0, 0);
        entity.unmountVisual();
      }
    }
    this.spawnedGuestIds.clear();
    this.despawningGuests = false;
    this.despawnElapsed = 0;
    this.emitUi();
  }

  setPinCast(pin: boolean): void {
    this.pinCast = pin;
    if (!pin && !this.performanceActive && this.spawnedGuestIds.size > 0) {
      this.stopPerformance();
      return;
    }
    this.emitUi();
  }

  /** Swap which character is your 1 walkable hero right at the current hero position. */
  async setHero(nextHeroId: string): Promise<void> {
    const nextHero = this.performers.get(nextHeroId);
    if (!nextHero || nextHeroId === this.heroId) return;

    const prevHero = this.getHero();
    const keepPos = prevHero ? prevHero.root.position.clone() : new THREE.Vector3(0, 0, 1.35);
    const keepYaw = prevHero ? prevHero.root.rotation.y : 0;

    if (prevHero) {
      prevHero.setSelected(false);
      if (!this.spawnedGuestIds.has(prevHero.id)) {
        prevHero.root.visible = false;
        prevHero.unmountVisual();
      }
    }

    this.spawnedGuestIds.delete(nextHeroId);
    this.heroId = nextHeroId;
    this.selectedPerformerId = nextHeroId;
    this.heroHiddenForSong = false;
    nextHero.root.position.copy(keepPos);
    nextHero.root.rotation.y = keepYaw;
    nextHero.root.visible = true;
    nextHero.setSelected(true);
    await nextHero.mount(nextHero.getMode(), this.loader, this.paper);
    if (this.disposed) return;

    if (this.stageCamera.isFollowing()) {
      if (this.activeRoom) this.applyRoomFollowConfig(this.activeRoom);
      this.stageCamera.enableFollow(nextHero.root.position, true, this.roomRoot);
    }
    this.emitUi();
  }

  private getCamerasForActiveRoom(): WorldCameraSpec[] {
    if (!this.manifest) return [];
    const roomId = this.activeRoom?.id;
    const specific = this.manifest.cameras.filter((c) => !c.roomId || c.roomId === roomId);
    return specific.length > 0 ? specific : [...this.manifest.cameras];
  }

  private resolveCameraSpec(cameraId?: string): WorldCameraSpec | undefined {
    if (!this.manifest) return undefined;
    const raw =
      (cameraId ? this.manifest.cameras.find((c) => c.id === cameraId) : undefined) ??
      this.getCamerasForActiveRoom()[0];
    if (!raw) return undefined;

    if (raw.id === "wide" && this.activeRoom?.wideCamera) {
      return {
        ...raw,
        fov: this.activeRoom.wideCamera.fov,
        position: this.activeRoom.wideCamera.position,
        target: this.activeRoom.wideCamera.target,
      };
    }

    const anchorRoomId = raw.roomId ?? this.manifest.defaultRoomId;
    const anchor =
      raw.anchorName && this.activeRoom?.id === anchorRoomId
        ? this.discoveredAnchors.get(raw.anchorName)
        : undefined;
    if (anchor) {
      anchor.getWorldPosition(this.worldPosVec);
      return {
        ...raw,
        position: [this.worldPosVec.x, this.worldPosVec.y, this.worldPosVec.z],
      };
    }

    if (!raw.roomId && this.activeRoom) {
      const isDefault = this.activeRoom.id === this.manifest.defaultRoomId;
      if (isDefault) {
        const [cx, cy, cz] = this.activeRoom.center;
        return {
          ...raw,
          position: [raw.position[0] + cx, raw.position[1] + cy, raw.position[2] + cz],
          target: [raw.target[0] + cx, raw.target[1] + cy, raw.target[2] + cz],
        };
      }
      const hero = this.getHero();
      const anchor = hero
        ? [hero.root.position.x, hero.root.position.y, hero.root.position.z]
        : (this.activeRoom.spawn ?? this.activeRoom.center);
      const tx = anchor[0];
      const ty = anchor[1] + 0.68;
      const tz = anchor[2];
      let dx = raw.position[0] - raw.target[0];
      const dy = Math.min(1.65, raw.position[1] - raw.target[1]);
      let dz = raw.position[2] - raw.target[2];
      // Keep indoor preset cameras inside room bounds so Wide/Side never lands behind outer walls (e.g. Z-08 B1).
      const wb = this.activeRoom.walkBounds;
      if (wb) {
        const maxDx = Math.max(0.8, (wb.maxX - wb.minX) * 0.45);
        const maxDz = Math.max(0.8, (wb.maxZ - wb.minZ) * 0.45);
        const hLen = Math.hypot(dx, dz) || 1;
        const scale = Math.min(1, Math.min(maxDx, maxDz) / Math.max(0.8, hLen));
        dx *= scale;
        dz *= scale;
        const px = THREE.MathUtils.clamp(tx + dx, wb.minX + 0.45, wb.maxX - 0.45);
        const pz = THREE.MathUtils.clamp(tz + dz, wb.minZ + 0.45, wb.maxZ - 0.45);
        return {
          ...raw,
          fov: Math.max(raw.fov, 46),
          position: [px, ty + dy, pz],
          target: [tx, ty, tz],
        };
      }
      return {
        ...raw,
        position: [tx + dx * 0.55, ty + dy, tz + dz * 0.55],
        target: [tx, ty, tz],
      };
    }
    return raw;
  }

  setCameraPreset(cameraId: string): void {
    if (cameraId === "follow") {
      const hero = this.getHero();
      if (hero) this.stageCamera.enableFollow(hero.root.position, true, this.roomRoot);
      this.emitUi();
      return;
    }
    const spec = this.resolveCameraSpec(cameraId);
    if (!spec) return;
    this.stageCamera.applyPreset(spec, false);
    this.emitUi();
  }

  setScaleMode(mode: string): void {
    if (!this.manifest) return;
    const metersPer100Du = this.manifest.scale.metersPer100Du[mode];
    if (!metersPer100Du) return;
    this.scaleTweenActive = false;
    this.scaleTweenTargetIds.clear();
    this.scaleMode = mode;
    for (const entity of this.performers.values()) {
      entity.setTargetHeight((entity.spec.heightDu / 100) * metersPer100Du);
    }
    const baseLook = this.manifest.followCamera?.lookHeight ?? 0.78;
    const scaleFactor = Math.max(0.45, Math.min(1.2, metersPer100Du / 1.05));
    this.stageCamera.setFollowLookHeight(baseLook * scaleFactor);
    this.emitUi();
  }

  selectPerformer(id: string): void {
    if (!this.performers.has(id)) return;
    if (this.selectedPerformerId) {
      this.performers.get(this.selectedPerformerId)?.setSelected(false);
    }
    this.selectedPerformerId = id;
    const entity = this.performers.get(id)!;
    entity.setSelected(true);
    if (!entity.root.visible) {
      entity.root.visible = true;
      if (id !== this.heroId) this.spawnedGuestIds.add(id);
      void entity.mount(entity.getMode(), this.loader, this.paper);
    }
    this.emitUi();
  }

  async setPerformerMode(id: string, mode: PerformerRenderMode): Promise<void> {
    const entity = this.performers.get(id);
    if (!entity) return;
    entity.setModePreference(mode);
    if (entity.root.visible || entity.isMounted()) {
      entity.root.visible = true;
      await entity.mount(mode, this.loader, this.paper);
    }
    if (mode === "glb") {
      const anyPapercraft = [...this.performers.values()].some(
        (p) => p.root.visible && p.getMode() === "papercraft",
      );
      if (!anyPapercraft) this.folded = false;
    }
    this.emitUi();
  }

  previewHeroMotion(id: string): void {
    if (this.performanceActive) return;
    this.getHero()?.setPreviewMotion(id);
    this.emitUi();
  }

  /** Flip the whole cast, including performers mounted later. */
  async setAllPerformersMode(mode: PerformerRenderMode): Promise<void> {
    if (mode === "glb") {
      this.folded = false;
    }
    const jobs: Promise<void>[] = [];
    for (const entity of this.performers.values()) {
      entity.setModePreference(mode);
      if (mode === "glb") {
        entity.setFolded(false, 0, 0);
      }
      if (entity.root.visible || entity.isMounted()) {
        jobs.push(entity.mount(mode, this.loader, this.paper));
      }
    }
    await Promise.all(jobs);
    this.emitUi();
  }

  setFolded(folded: boolean): void {
    const hasPapercraftVisible = [...this.performers.values()].some(
      (p) => p.root.visible && p.getMode() === "papercraft",
    );
    if (folded && !hasPapercraftVisible) {
      this.folded = false;
      this.emitUi();
      return;
    }
    this.folded = folded;
    let idx = 0;
    for (const entity of this.performers.values()) {
      if (entity.root.visible) {
        entity.setFolded(folded, idx * 0.06, idx);
        idx++;
      }
    }
    this.emitVisibleCastIfChanged();
    this.emitUi();
  }

  exportLayoutJson(): string {
    const snapshot: LayoutExportSnapshot = {
      worldId: this.manifest?.id ?? "unknown",
      roomId: this.activeRoom?.id ?? "unknown",
      heroId: this.heroId,
      scaleMode: this.scaleMode,
      exportedAt: new Date().toISOString(),
      cast: [...this.performers.values()]
        .filter((p) => p.root.visible)
        .map((p) => ({
          id: p.id,
          role: p.id === this.heroId ? "hero" : "spawned",
          mode: p.getMode(),
          visible: p.root.visible,
          position: [
            Number(p.root.position.x.toFixed(3)),
            Number(p.root.position.y.toFixed(3)),
            Number(p.root.position.z.toFixed(3)),
          ],
          yaw: Number(p.root.rotation.y.toFixed(3)),
        })),
      camera: this.stageCamera.snapshot(),
    };
    return JSON.stringify(snapshot, null, 2);
  }

  private applyExplicitPbrMaps(
    mesh: THREE.Mesh,
    matMaps: NonNullable<WorldManifest["materialMaps"]>,
  ): void {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

      if (mat.name === "Mat_glassCyan") {
        mat.color.setHex(0xd8eef4);
        mat.opacity = 0.14;
        mat.roughness = 0.08;
        mat.metalness = 0.05;
        mat.depthWrite = false;
        mat.needsUpdate = true;
        continue;
      }

      const spec = matMaps[mat.name];
      if (!spec) continue;
      if (spec.albedo && !mesh.geometry.attributes.uv) {
        ensureBoxUvs(mesh.geometry);
      }
      if ((spec.normal || spec.roughness) && !mesh.geometry.attributes.uv) {
        ensureBoxUvs(mesh.geometry);
      }

      const [rx, ry] = spec.repeat ?? [1, 1];
      const prep = (url: string, isColor: boolean) => {
        const key = `${url}|${rx}x${ry}|${isColor ? 1 : 0}`;
        const existing = this.pbrCache.get(key);
        if (existing) return existing;

        const baseKey = `${url}|${isColor ? 1 : 0}`;
        let baseEntry = this.pbrBaseCache.get(baseKey);
        const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        if (!baseEntry) {
          // Allocate GPU storage only after decode. A one-pixel placeholder fixes
          // the immutable texture allocation at 1x1 for the lifetime of the map.
          const baseTex = new THREE.Texture();
          baseTex.wrapS = THREE.RepeatWrapping;
          baseTex.wrapT = THREE.RepeatWrapping;
          baseTex.repeat.set(rx, ry);
          baseTex.anisotropy = maxAniso;
          if (isColor) baseTex.colorSpace = THREE.SRGBColorSpace;
          const entry = {
            tex: baseTex,
            clones: new Set<THREE.Texture>(),
            loaded: false,
          };
          this.imageLoader.load(
            url,
            (image) => {
              if (this.disposed) return;
              entry.loaded = true;
              baseTex.image = image;
              baseTex.needsUpdate = true;
              for (const c of entry.clones) {
                c.needsUpdate = true;
              }
            },
            undefined,
            (err) => {
              console.warn(`[StageGame] PBR image load failed (${url}):`, err);
            },
          );
          this.pbrBaseCache.set(baseKey, entry);
          this.pbrCache.set(key, baseTex);
          this.pbrTextureSet.add(baseTex);
          return baseTex;
        }

        // Reuse the decoded source image across repeat variants so Three.js WebGLTextures shares one GPU texture.
        const clone = new THREE.Texture();
        clone.source = baseEntry.tex.source;
        clone.wrapS = THREE.RepeatWrapping;
        clone.wrapT = THREE.RepeatWrapping;
        clone.repeat.set(rx, ry);
        clone.anisotropy = maxAniso;
        if (isColor) clone.colorSpace = THREE.SRGBColorSpace;
        if (baseEntry.loaded) clone.needsUpdate = true;
        baseEntry.clones.add(clone);
        this.pbrCache.set(key, clone);
        this.pbrTextureSet.add(clone);
        return clone;
      };

      if (spec.albedo && !mat.map) {
        mat.map = prep(spec.albedo, true);
        if (spec.tint) {
          mat.color.set(spec.tint);
        } else {
          mat.color.setHex(0xffffff);
        }
      } else if (spec.tint) {
        mat.color.set(spec.tint);
      }
      if (spec.normal && !mat.normalMap) mat.normalMap = prep(spec.normal, false);
      if (spec.roughness && !mat.roughnessMap) mat.roughnessMap = prep(spec.roughness, false);
      if (spec.roughnessFactor !== undefined) mat.roughness = spec.roughnessFactor;
      if (spec.metalnessFactor !== undefined) mat.metalness = spec.metalnessFactor;
      if (spec.normalScale !== undefined) mat.normalScale.setScalar(spec.normalScale);
      if (spec.envMapIntensity !== undefined) mat.envMapIntensity = spec.envMapIntensity;
      mat.needsUpdate = true;
    }
  }

  private pickPerformer(ndc: THREE.Vector2, shiftKey: boolean): string | null {
    // Allow left-drag to ALWAYS orbit in solo roam mode; drag performers during blocking or Shift+Drag.
    if (!this.performanceActive && !this.pinCast && !shiftKey) {
      return null;
    }
    this.raycaster.setFromCamera(ndc, this.stageCamera.camera);
    const hits = this.raycaster.intersectObjects(this.castRoot.children, true);
    for (const hit of hits) {
      const id = hit.object.userData.performerId as string | undefined;
      if (id && this.performers.has(id)) {
        this.selectPerformer(id);
        return id;
      }
    }
    return null;
  }

  private dragPerformer(id: string, ndc: THREE.Vector2): void {
    const entity = this.performers.get(id);
    if (!entity) return;
    this.walkTargetActive = false;
    this.waypointMesh.visible = false;
    this.floorPlane.constant = -entity.root.position.y;
    this.raycaster.setFromCamera(ndc, this.stageCamera.camera);
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, this.dragHit)) return;

    const sample = this.navmesh.resolveMove(
      entity.root.position.x,
      entity.root.position.y,
      entity.root.position.z,
      this.dragHit.x,
      this.dragHit.z,
    );
    entity.root.position.set(sample.x, sample.y, sample.z);
  }

  private handleGroundClick(ndc: THREE.Vector2): void {
    const hero = this.getHero();
    if (!hero || this.performanceActive) return;
    this.floorPlane.constant = -hero.root.position.y;
    this.raycaster.setFromCamera(ndc, this.stageCamera.camera);
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, this.dragHit)) return;

    const dest = this.navmesh.findStandableSpot(
      hero.root.position.x,
      hero.root.position.y,
      hero.root.position.z,
      this.dragHit.x,
      this.dragHit.z,
    );
    this.walkTarget.set(dest.x, dest.y, dest.z);
    this.walkTargetActive = true;
    this.waypointMesh.position.set(dest.x, dest.y + 0.018, dest.z);
    this.waypointMesh.visible = true;

    if (!this.stageCamera.isFollowing()) {
      this.stageCamera.enableFollow(hero.root.position, true);
      this.emitUi();
    }
  }

  private update(dt: number, elapsed: number): void {
    if (resizeRenderer(this.renderer, this.stageCamera.camera, 2)) {
      const w = Math.max(1, Math.floor(this.canvas.clientWidth));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.lookdev.resize(w, h, dpr);
      if (this.dialogueShot && this.stageCamera.getActivePresetId() === "perform") {
        this.frameDialogue(this.dialogueShot, true);
      }
    }

    if (this.pausedForScreenshot) {
      return;
    }

    // 0. Poll standard MDN Web Gamepad API inside the single RAF loop.
    this.input.pollGamepad(this.gamepadOrbitVec);
    if (this.gamepadOrbitVec.lengthSq() > 1e-4) {
      const orbitSpeed = 2.1;
      this.stageCamera.orbitBy(
        -this.gamepadOrbitVec.x * orbitSpeed * dt,
        -this.gamepadOrbitVec.y * orbitSpeed * dt,
      );
    }

    // 1. Handle pending fold-and-despawn of guests after stopping (dt + wall-clock fail-safe).
    if (this.despawningGuests) {
      this.despawnElapsed += dt;
      let allFolded = true;
      for (const id of this.spawnedGuestIds) {
        const entity = this.performers.get(id);
        if (entity && entity.getMode() === "papercraft" && entity.getFoldProgress() > 0.04) {
          allFolded = false;
          break;
        }
      }
      if (allFolded || this.despawnElapsed >= 0.34 || performance.now() - this.despawnStartMs >= 360) {
        this.finalizeDespawnGuests();
      }
    }

    // 1b. Step smooth 1:1 <-> 2.5x scale transition in lockstep with StageCamera transition.
    if (this.scaleTweenActive) {
      this.scaleTweenElapsed += dt;
      const rawT = Math.min(1, this.scaleTweenElapsed / this.scaleTweenDuration);
      const t = 1 - Math.pow(1 - rawT, 3);
      const curMeters = THREE.MathUtils.lerp(this.scaleTweenFromMeters, this.scaleTweenToMeters, t);
      this.scaleTweenCurrentMeters = curMeters;
      for (const id of this.scaleTweenTargetIds) {
        const entity = this.performers.get(id);
        if (entity) {
          entity.setTargetHeight((entity.spec.heightDu / 100) * curMeters);
        }
      }
      if (rawT >= 1) {
        this.scaleTweenActive = false;
        this.scaleTweenTargetIds.clear();
      }
    }

    // 2. Single-hero connected navmesh walking (ONLY outside bounded Sing performance).
    const hero = this.getHero();
    this.input.readMovement(this.moveVec);
    let heroWalking = false;

    if (hero && hero.root.visible && !this.performanceActive && !this.input.isMovementLocked()) {
      const hasStickOrKeyMove = this.moveVec.lengthSq() > 0.001;
      if (hasStickOrKeyMove) {
        this.walkTargetActive = false;
        this.waypointMesh.visible = false;
        if (!this.stageCamera.isFollowing()) {
          this.stageCamera.enableFollow(hero.root.position, true, this.roomRoot);
          this.emitUi();
        }
      }

      const walkSpeed = hero.getWalkSpeed();
      let moveDx = 0;
      let moveDz = 0;

      if (hasStickOrKeyMove) {
        this.stageCamera.camera.getWorldDirection(this.forwardVec);
        this.forwardVec.y = 0;
        if (this.forwardVec.lengthSq() < 1e-6) this.forwardVec.set(0, 0, -1);
        this.forwardVec.normalize();
        this.rightVec.set(-this.forwardVec.z, 0, this.forwardVec.x);

        this.stepVec
          .set(0, 0, 0)
          .addScaledVector(this.rightVec, this.moveVec.x)
          .addScaledVector(this.forwardVec, -this.moveVec.y);
        if (this.stepVec.lengthSq() > 1) this.stepVec.normalize();
        moveDx = this.stepVec.x * walkSpeed * dt;
        moveDz = this.stepVec.z * walkSpeed * dt;
      } else if (this.walkTargetActive) {
        const rx = this.walkTarget.x - hero.root.position.x;
        const rz = this.walkTarget.z - hero.root.position.z;
        const dist = Math.hypot(rx, rz);
        if (dist <= 0.14) {
          this.walkTargetActive = false;
          this.waypointMesh.visible = false;
        } else {
          const step = Math.min(dist, walkSpeed * dt);
          moveDx = (rx / dist) * step;
          moveDz = (rz / dist) * step;
        }
      }

      if (Math.abs(moveDx) > 1e-5 || Math.abs(moveDz) > 1e-5) {
        const res = this.resolveHeroStep(
          hero.root.position.x,
          hero.root.position.y,
          hero.root.position.z,
          hero.root.position.x + moveDx,
          hero.root.position.z + moveDz,
        );

        const actualDx = res.x - hero.root.position.x;
        const actualDz = res.z - hero.root.position.z;
        heroWalking = Math.hypot(actualDx, actualDz) > 1e-4;
        hero.root.position.set(res.x, res.y, res.z);
        this.floorPlane.constant = -res.y;

        if (this.walkTargetActive && Math.hypot(actualDx, actualDz) < 1e-4) {
          this.walkTargetActive = false;
          this.waypointMesh.visible = false;
        }

        if (Math.hypot(actualDx, actualDz) > 1e-4) {
          if (hero.getMode() === "papercraft") {
            // /papercraft Law 5: never turn a flat card edge-on; face camera and flip left/right on stride.
            this.camDirVec.subVectors(this.stageCamera.camera.position, hero.root.position);
            this.camDirVec.y = 0;
            if (this.camDirVec.lengthSq() > 1e-4) {
              const faceCamYaw = Math.atan2(this.camDirVec.x, this.camDirVec.z);
              const dYaw = Math.atan2(
                Math.sin(faceCamYaw - hero.root.rotation.y),
                Math.cos(faceCamYaw - hero.root.rotation.y),
              );
              hero.root.rotation.y += dYaw * Math.min(1, dt * 12);
            }
            const rightDot = actualDx * this.rightVec.x + actualDz * this.rightVec.z;
            if (Math.abs(rightDot) > 1e-4) {
              hero.setFacingFlip(rightDot >= 0 ? 1 : -1);
            }
          } else {
            const targetYaw = Math.atan2(actualDx, actualDz);
            const deltaYaw = Math.atan2(
              Math.sin(targetYaw - hero.root.rotation.y),
              Math.cos(targetYaw - hero.root.rotation.y),
            );
            hero.root.rotation.y += deltaYaw * Math.min(1, dt * 11);
          }
        }

        // Update active zone & stream adjacent room GLBs seamlessly when crossing rooms!
        if (res.worldId && this.manifest && res.worldId !== this.activeRoom?.id) {
          const nextRoom = this.manifest.rooms.find((r) => r.id === res.worldId);
          if (nextRoom) {
            if (this.activeRoom?.followLookHeight != null || nextRoom.followLookHeight != null) {
              this.applyRoomFollowConfig(nextRoom, true);
            }
            this.activeRoom = nextRoom;
            void this.syncStreamedRooms(true);
            this.emitUi();
          }
        } else {
          void this.syncStreamedRooms(false);
        }
      }
    }

    // 3. Read live CHIMERA playback + live Web MIDI keyboard directly (zero React polling).
    const clock = livePlaybackClock();
    const performing = clock.performing;
    const playSec = clock.timeSec;
    const timing = getLiveVocalTiming();
    const piece = moppetStore.getState().piece;
    const bs = piece ? beatSeconds(piece) : 0.5;
    const beat = (playSec - LEAD_IN) / Math.max(0.05, bs);
    const liveKey = liveTelemetry();
    const liveKeyId = liveKey ? canonicalCastId(liveKey.id) : "";
    const liveKeyLvl = liveKey ? Math.min(1, liveKey.tele.t.outRms * 5.5) : 0;
    const masterLevel = performing || liveKeyLvl > 0.01 ? Math.max(audio.readLiveLevel(), liveKeyLvl) : 0;

    // 3b. Drive 22 live emissive CRT/VU/On-Air practicals.
    this.socketsOverlay.update(
      dt,
      elapsed,
      masterLevel,
      performing || this.performanceActive,
      this.lookdev.getSocketEmissiveScale(),
    );

    // 4. Update camera FIRST so performer screen visibility & bubbles project against exact current frame camera.
    this.stageCamera.update(dt, hero?.root.position, this.roomRoot);
    this.lookdev.focusOn(this.stageCamera.isFollowing() ? hero?.root.position :
      this.performanceActive && piece.kind === "skit" ? this.castCenterVec : undefined);

    // 5. Update visible performers, gate CHIMERA screen visibility, and project live speech bubbles.
    this.bubbleBuffer.length = 0;
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    const beatProgress = ((beat % 1) + 1) % 1;
    let activeCaption: StageHudCaption | null = null;
    const captionSpeakers: string[] = [];
    let captionText = "";
    let captionColor = "#FBBF24";

    for (const entity of this.performers.values()) {
      if (!entity.root.visible) continue;
      let lvl = performing ? (vocalLevelAt(timing, entity.id, playSec) ?? 0) : 0;
      if (liveKeyLvl > lvl && entity.id === liveKeyId) {
        lvl = liveKeyLvl;
      }
      const take = performing && piece?.kind === "skit"
        ? resolveActiveDirectedTake(piece, entity.id, entity.id, beat, playSec, bs, LEAD_IN)
        : null;
      entity.update(dt, elapsed, lvl, heroWalking && entity === hero, beatProgress, performing || this.performanceActive,
        performing ? vocalArticAt(timing, entity.id, playSec) : undefined,
        take?.clipKey.replaceAll("-", " "));

      if (performing && piece) {
        const track = piece.tracks.find((t) => canonicalCastId(t.id) === entity.id);
        const detail = speechDetailForTrack(piece, track, beat);
        const text = detail?.text;
        if (text) {
          if (!captionText || captionText === text) {
            captionText = text;
            if (!captionSpeakers.includes(entity.spec.displayName)) {
              captionSpeakers.push(entity.spec.displayName);
            }
            if (captionSpeakers.length === 1) captionColor = entity.spec.color;
          }
        }
        if (this.isEntityOnScreen(entity)) {
          entity.getHeadWorldPosition(this.projVec).project(this.stageCamera.camera);
          const inFront = this.projVec.z >= -1 && this.projVec.z <= 1;
          if (inFront) {
            this.bubbleBuffer.push({
              wordIndex: detail?.words.findIndex(w => beat >= w.startBeat && beat < w.endBeat) ?? -1,
              id: entity.id,
              name: entity.spec.displayName,
              color: entity.spec.color,
              text: text ?? "",
              xPx: (this.projVec.x * 0.5 + 0.5) * viewW,
              yPx: (-this.projVec.y * 0.5 + 0.5) * viewH,
              visible: true,
            });
          }
        }
      }
    }

    if (performing && piece) {
      if (!captionText) {
        for (const tr of piece.tracks) {
          const text = bubbleForTrack(piece, tr, beat);
          if (text) {
            const cid = canonicalCastId(tr.id);
            const ent = this.performers.get(cid);
            const spName = ent?.spec.displayName ?? cid.toUpperCase();
            if (!captionText || captionText === text) {
              captionText = text;
              if (!captionSpeakers.includes(spName)) captionSpeakers.push(spName);
              if (captionSpeakers.length === 1 && ent) captionColor = ent.spec.color;
            }
          }
        }
      }
      if (captionText) {
        activeCaption = {
          speaker: captionSpeakers.join(" · "),
          color: captionColor,
          text: captionText,
        };
      }
    }

    this.emitVisibleCastIfChanged();
    this.callbacks.onFrameOverlay(this.bubbleBuffer, masterLevel, activeCaption);
  }

  private render(): void {
    this.renderer.info.reset();
    this.lookdev.render();
  }

  private emitUi(): void {
    if (!this.manifest) return;
    const hero = this.getHero();
    this.callbacks.onUiChange({
      ready: this.ready,
      worldId: this.manifest.id,
      worldTitle: this.manifest.title,
      roomId: this.activeRoom?.id ?? this.manifest.defaultRoomId,
      roomLabel: this.activeRoom?.label ?? "",
      roomZoneCode: this.activeRoom?.zoneCode ?? "",
      cameraId: this.stageCamera.getActivePresetId(),
      lightingPreset: this.lookdev.getPresetId(),
      scaleMode: this.scaleMode,
      heroId: this.heroId,
      heroName: hero?.spec.displayName ?? "",
      heroMotions: hero?.getMotions() ?? [],
      heroMotion: hero?.getPreviewMotion() ?? "",
      selectedPerformerId: this.selectedPerformerId,
      folded: this.folded,
      pinCast: this.pinCast,
      performing: this.performanceActive,
      spawnedCount: this.spawnedGuestIds.size,
      excludeSongWorldIds: this.manifest.excludeSongWorldIds ?? [],
      includeSongWorldIds: this.manifest.includeSongWorldIds ?? [],
      rooms: this.manifest.rooms.map((r) => ({ id: r.id, label: r.label, zoneCode: r.zoneCode })),
      cameras: [
        { id: "follow", label: "Follow" },
        ...this.getCamerasForActiveRoom().map((c) => ({ id: c.id, label: c.label })),
      ],
      cast: [...this.performers.values()].map((p) => ({
        id: p.id,
        displayName: p.spec.displayName,
        color: p.spec.color,
        mode: p.getMode(),
        visible: p.root.visible,
        isHero: p.id === this.heroId,
        isSpawned: this.spawnedGuestIds.has(p.id),
      })),
      scaleModes: Object.keys(this.manifest.scale.metersPer100Du),
    });
  }

  private attachDiagnostics(): void {
    const win = window as unknown as Record<string, unknown>;
    const self = this;
    win.__STAGE_GAME__ = this;
    win.setLightingPreset = (id: LightingPresetId) => {
      self.setLightingPreset(id);
    };
    win.__THREE_GAME_DIAGNOSTICS__ = {
      renderer: this.renderer.info,
      get state() {
        const hero = self.getHero();
        return {
          ready: self.ready,
          worldId: self.manifest?.id ?? null,
          roomId: self.activeRoom?.id ?? null,
          zoneCode: self.activeRoom?.zoneCode ?? null,
          heroId: self.heroId,
          heroPos: hero
            ? [
                Number(hero.root.position.x.toFixed(2)),
                Number(hero.root.position.y.toFixed(2)),
                Number(hero.root.position.z.toFixed(2)),
              ]
            : null,
          cameraId: self.stageCamera.getActivePresetId(),
          lightingPreset: self.lookdev.getPresetId(),
          scaleMode: self.scaleMode,
          folded: self.folded,
          performing: self.performanceActive,
          pinCast: self.pinCast,
          visiblePerformers: [...self.performers.values()].filter((p) => p.root.visible).length,
          spawnedGuests: self.spawnedGuestIds.size,
          mountedRoomGlbs: self.mountedRoomGlbs.size,
          navmeshLoaded: self.navmesh.isLoaded(),
          discoveredAnchors: self.discoveredAnchors.size,
          socketsTotal: self.socketsOverlay.getCount(),
          socketsVisible: self.socketsOverlay.getVisibleCount(),
          gamepadConnected: self.input.isGamepadConnected(),
          threeRevision: THREE.REVISION,
        };
      },
    };

    win.__THREE_GAME_TEST_HOOKS__ = {
      seed: (seed: number) => {
        this.rng = createSeededRandom(seed);
      },
      setLightingPreset: (id: LightingPresetId) => {
        this.setLightingPreset(id);
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
      },
      walkTo: (x: number, z: number) => {
        const hero = this.getHero();
        if (!hero || this.performanceActive || this.input.isMovementLocked()) return;
        const dest = this.navmesh.findStandableSpot(
          hero.root.position.x,
          hero.root.position.y,
          hero.root.position.z,
          x,
          z,
        );
        this.walkTarget.set(dest.x, dest.y, dest.z);
        this.walkTargetActive = true;
      },
      setState: async (name: string) => {
        if (name === "active-play" || name === "roaming") {
          this.setPinCast(false);
          this.stopPerformance();
          this.finalizeDespawnGuests();
          this.render();
          return { state: name };
        }
        if (name === "fold-flat") {
          this.setFolded(true);
          for (let i = 0; i < 90; i++) {
            for (const p of this.performers.values()) p.update(1 / 60, i / 60, 0, false);
          }
          this.render();
          return { state: name };
        }
        const cam = this.manifest?.cameras.find((c) => c.id === name);
        if (cam) {
          this.stageCamera.applyPreset(this.resolveCameraSpec(cam.id) ?? cam, true);
          this.render();
          return { state: name };
        }
        throw new Error(`Unknown test state: ${name}`);
      },
    };
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      disposeObject3D(child);
    }
  }

  private disposePerformers(): void {
    for (const p of this.performers.values()) {
      this.castRoot.remove(p.root);
      p.dispose();
    }
    this.performers.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.loop.stop();
    this.input.dispose();
    this.stageCamera.dispose();
    this.disposePerformers();
    for (const child of [...this.mergedRoomBatch.children]) {
      this.mergedRoomBatch.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) m.geometry.dispose();
      });
    }
    for (const group of this.mountedRoomGlbs.values()) {
      this.disposeRoomGroup(group);
    }
    this.mountedRoomGlbs.clear();
    for (const mat of this.sharedRoomMats.values()) {
      if (mat.map && this.pbrTextureSet.has(mat.map)) mat.map = null;
      if (mat.normalMap && this.pbrTextureSet.has(mat.normalMap)) mat.normalMap = null;
      if (mat.roughnessMap && this.pbrTextureSet.has(mat.roughnessMap)) mat.roughnessMap = null;
      mat.dispose();
    }
    this.sharedRoomMats.clear();
    this.sharedRoomMatSet.clear();
    this.mountedPropsByRoom.clear();
    this.clearGroup(this.propsRoot);
    this.socketsOverlay.dispose();
    for (const tex of this.pbrCache.values()) tex.dispose();
    this.pbrCache.clear();
    this.pbrBaseCache.clear();
    this.pbrTextureSet.clear();
    this.waypointMesh.geometry.dispose();
    (this.waypointMesh.material as THREE.Material).dispose();
    this.paper.map.dispose();
    this.paper.normalMap.dispose();
    this.lookdev.dispose();
    this.renderer.dispose();
  }
}
