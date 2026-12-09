/**
 * Studio 404 Stage Engine (`threejs-game-director`).
 * Owns WebGLRenderer, single rAF loop, real Blender `v8-rooms` (`Z01`-`Z11`) + PBR,
 * 22 live CRT sockets, multi-cast GLB lineup (`2.5x`/`1x`), 6 band-kit props,
 * navmesh raycast/WASD, HUD-free capture, and `window.__THREE_GAME_DIAGNOSTICS__`.
 */
import * as THREE from "three";
import {
  getStudio404Room,
  isStudio404RoomId,
  type CadCameraPresetSpec,
  type Studio404RoomId,
} from "../core/roomRegistry.ts";
import type { CastScaleMode } from "../core/scale.ts";
import type {
  CameraPreset,
  InteractionMode,
  LightingPreset,
  LineupMode,
  StageDiagnosticsSnapshot,
} from "../core/stageState.ts";
import { GlbPerformer } from "../entities/glbPerformer.ts";
import { StagePropsManager } from "../entities/stagePropsManager.ts";
import {
  HOUSE_BAND_IDS,
  STUDIO_404_CAST_BY_ID,
  STUDIO_404_GLB_CAST,
} from "../entities/studio404CastRegistry.ts";
import {
  buildStudio404Lighting,
  type Studio404LightingHandle,
} from "../stage/lighting/studio404Lighting.ts";
import { Studio404RoomLoader } from "../stage/rooms/studio404RoomLoader.ts";
import { V8LiveSockets } from "../stage/rooms/v8LiveSockets.ts";
import { CameraDirector } from "./cameraDirector.ts";
import { getChimeraSnapshot } from "./chimeraSync.ts";

export interface StageEngineOptions {
  readonly container: HTMLElement;
  readonly initialRoomId?: Studio404RoomId;
  readonly initialScaleMode?: CastScaleMode;
  readonly initialCamera?: CameraPreset;
  readonly initialLighting?: LightingPreset;
  readonly initialClay?: boolean;
  readonly initialCastId?: string;
  readonly initialLineup?: LineupMode;
  readonly onSelectCast?: (castId: string) => void;
  readonly onRoomChange?: (roomId: Studio404RoomId) => void;
}

export class StageEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly rooms: Studio404RoomLoader;
  private readonly liveSockets: V8LiveSockets;
  private readonly lighting: Studio404LightingHandle;
  readonly cameraDirector: CameraDirector;
  private readonly propsMgr: StagePropsManager;
  private readonly performers = new Map<string, GlbPerformer>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly keysDown = new Set<string>();

  private roomId: Studio404RoomId = "theater";
  private scaleMode: CastScaleMode = "2.5x";
  private lightingPreset: LightingPreset = "arena-lit";
  private interactionMode: InteractionMode = "walk";
  private lineupMode: LineupMode = "band";
  private selectedCastId = "tabby";
  private rafId = 0;
  private lastNow = performance.now();
  private elapsedSec = 0;
  private fps = 60;
  private pointerDownPos: { x: number; y: number } | null = null;
  private disposed = false;

  constructor(private readonly opts: StageEngineOptions) {
    const w = Math.max(1, opts.container.clientWidth);
    const h = Math.max(1, opts.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "block h-full w-full outline-none";
    opts.container.replaceChildren(this.renderer.domElement);

    this.scaleMode = opts.initialScaleMode ?? "2.5x";
    this.rooms = new Studio404RoomLoader(this.scene);
    this.liveSockets = new V8LiveSockets(this.scene);
    this.lighting = buildStudio404Lighting(this.scene, this.renderer, this.rooms);
    this.cameraDirector = new CameraDirector(this.renderer.domElement, w / h);
    this.cameraDirector.setScaleMode(this.scaleMode);
    this.propsMgr = new StagePropsManager(this.scene, this.scaleMode);

    if (opts.initialCastId && STUDIO_404_CAST_BY_ID.has(opts.initialCastId)) {
      this.selectedCastId = opts.initialCastId;
    }
    this.lineupMode = opts.initialLineup ?? "band";
    this.syncLineup();

    if (opts.initialRoomId && isStudio404RoomId(opts.initialRoomId)) {
      this.setRoom(opts.initialRoomId);
    }
    if (opts.initialCamera) {
      this.setCameraPreset(opts.initialCamera);
    }
    const initLight: LightingPreset = opts.initialClay ? "clay" : (opts.initialLighting ?? "arena-lit");
    this.setLightingPreset(initLight);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);

    this.publishDiagnostics();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private ensurePerformer(castId: string): GlbPerformer {
    const existing = this.performers.get(castId);
    if (existing) return existing;
    const spec = STUDIO_404_CAST_BY_ID.get(castId) ?? STUDIO_404_GLB_CAST[0]!;
    const p = new GlbPerformer(spec, this.scaleMode);
    this.scene.add(p.root);
    p.attachTargetRingTo(this.scene);
    this.performers.set(spec.id, p);
    return p;
  }

  getActivePerformer(): GlbPerformer {
    return this.ensurePerformer(this.selectedCastId);
  }

  getVisiblePerformers(): GlbPerformer[] {
    const out: GlbPerformer[] = [];
    for (const p of this.performers.values()) {
      if (p.root.visible) out.push(p);
    }
    return out;
  }

  private syncLineup(): void {
    const visibleIds = new Set<string>();
    if (this.lineupMode === "solo") {
      visibleIds.add(this.selectedCastId);
    } else {
      for (const id of HOUSE_BAND_IDS) visibleIds.add(id);
      visibleIds.add(this.selectedCastId);
    }

    for (const id of visibleIds) {
      this.ensurePerformer(id);
    }
    for (const [id, p] of this.performers) {
      const vis = visibleIds.has(id);
      p.setVisible(vis);
      p.setSelected(vis && id === this.selectedCastId);
    }
    this.propsMgr.setVisible(this.lineupMode === "band" && this.roomId === "theater");
  }

  setRoom(roomId: Studio404RoomId): void {
    this.roomId = roomId;
    const cutaway = this.cameraDirector.getPreset() === "top";
    this.rooms.setRoom(roomId, cutaway);
    this.lighting.focusRoom(roomId);
    this.cameraDirector.setRoom(roomId);
    this.propsMgr.setVisible(this.lineupMode === "band" && roomId === "theater");

    // Move active non-band performer or solo performer cleanly into room center if outside Z-01
    if (roomId !== "theater") {
      const [cx, cy, cz] = getStudio404Room(roomId).centerThree;
      this.getActivePerformer().placeAt(cx, cz, 0, cy, roomId);
    }
    this.opts.onRoomChange?.(roomId);
    this.publishDiagnostics();
  }

  setScaleMode(mode: CastScaleMode): void {
    if (this.scaleMode === mode) return;
    this.scaleMode = mode;
    for (const p of this.performers.values()) {
      p.setScaleMode(mode);
    }
    this.propsMgr.setScaleMode(mode);
    this.cameraDirector.setScaleMode(mode);
    this.publishDiagnostics();
  }

  setSelectedCast(castId: string): void {
    if (!STUDIO_404_CAST_BY_ID.has(castId)) return;
    this.selectedCastId = castId;
    this.syncLineup();
    if (this.cameraDirector.getPreset() === "riser" || this.cameraDirector.getPreset() === "free") {
      this.cameraDirector.setPreset(
        this.cameraDirector.getPreset(),
        this.getActivePerformer().getPosition(),
      );
    }
    this.publishDiagnostics();
  }

  setLineupMode(mode: LineupMode): void {
    this.lineupMode = mode;
    this.syncLineup();
    this.publishDiagnostics();
  }

  applyFormationMarks(
    marks: readonly { readonly castId: string; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }[],
  ): void {
    for (const m of marks) {
      const p = this.ensurePerformer(m.castId);
      p.setVisible(true);
      p.placeAt(m.x, m.z, m.yaw, m.y, this.roomId);
    }
  }

  resetBandPositions(): void {
    for (const p of this.performers.values()) {
      const coords = this.scaleMode === "1x" ? p.spec.pos1x : p.spec.pos25x;
      p.placeAt(coords[0], coords[2], p.spec.defaultYaw, coords[1], this.roomId);
    }
    this.syncLineup();
  }

  private readonly onResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.opts.container.clientWidth);
    const h = Math.max(1, this.opts.container.clientHeight);
    this.renderer.setSize(w, h);
    this.cameraDirector.resize(w / h);
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    this.keysDown.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.pointerDownPos = null;
    if (moved > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraDirector.camera);

    const visibleRoots: THREE.Object3D[] = [];
    for (const p of this.performers.values()) {
      if (p.root.visible) visibleRoots.push(p.root);
    }
    const actorHits = this.raycaster.intersectObjects(visibleRoots, true);
    const hitActorId = actorHits[0]?.object?.userData?.castId as string | undefined;
    if (hitActorId && hitActorId !== this.selectedCastId && STUDIO_404_CAST_BY_ID.has(hitActorId)) {
      this.setSelectedCast(hitActorId);
      this.opts.onSelectCast?.(hitActorId);
      return;
    }

    const hits = this.raycaster.intersectObjects(this.rooms.getRaycastTargets(), false);
    const hit = hits[0];
    if (!hit) return;

    const active = this.getActivePerformer();
    if (this.interactionMode === "place") {
      active.placeAt(hit.point.x, hit.point.z, undefined, undefined, this.roomId);
    } else {
      active.setWalkTarget(hit.point.x, hit.point.z, hit.point.y);
    }
  };

  setCameraPreset(preset: CameraPreset): void {
    this.rooms.setCutaway(preset === "top");
    this.cameraDirector.setPreset(preset, this.getActivePerformer().getPosition());
    this.publishDiagnostics();
  }

  applyCadPreset(spec: CadCameraPresetSpec): void {
    if (spec.roomId !== this.roomId) {
      this.setRoom(spec.roomId);
    }
    this.rooms.setCutaway(false);
    this.cameraDirector.applyCadPreset(spec);
    this.publishDiagnostics();
  }

  getCameraPreset(): CameraPreset {
    return this.cameraDirector.getPreset();
  }

  setLightingPreset(preset: LightingPreset): void {
    this.lightingPreset = preset;
    this.lighting.applyPreset(preset, this.renderer);
    this.publishDiagnostics();
  }

  getLightingPreset(): LightingPreset {
    return this.lightingPreset;
  }

  setInteractionMode(mode: InteractionMode): void {
    this.interactionMode = mode;
  }

  captureStill(aspect: "16:9" | "9:16" = "16:9"): string {
    const targetW = aspect === "16:9" ? 1920 : 1080;
    const targetH = aspect === "16:9" ? 1080 : 1920;
    const prevW = this.renderer.domElement.width;
    const prevH = this.renderer.domElement.height;
    const prevRatio = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(targetW, targetH, false);
    this.cameraDirector.resize(targetW / targetH);
    this.renderer.render(this.scene, this.cameraDirector.camera);
    const dataUrl = this.renderer.domElement.toDataURL("image/png");

    this.renderer.setPixelRatio(prevRatio);
    this.renderer.setSize(prevW / prevRatio, prevH / prevRatio, false);
    this.onResize();

    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `studio404-${this.roomId}-${aspect.replace(":", "x")}-${Date.now()}.png`;
    a.click();
    return dataUrl;
  }

  private getDiagnostics(): StageDiagnosticsSnapshot {
    const active = this.getActivePerformer();
    const p = active.getPosition();
    const info = this.renderer.info;
    const loadedCastIds: string[] = [];
    for (const [id, perf] of this.performers) {
      if (perf.root.visible && perf.isLoaded()) loadedCastIds.push(id);
    }
    return {
      renderer: "WebGL2",
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: Math.round(this.fps),
      roomId: this.roomId,
      scaleMode: this.scaleMode,
      cameraPreset: this.cameraDirector.getPreset(),
      lightingPreset: this.lightingPreset,
      clayMode: this.lightingPreset === "clay",
      lineupMode: this.lineupMode,
      selectedCastId: this.selectedCastId,
      loadedCastIds,
      loadedPropsCount: this.propsMgr.getLoadedCount(),
      performer: {
        id: active.id,
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        yaw: Number(active.getYaw().toFixed(3)),
        loaded: active.isLoaded(),
      },
    };
  }

  private publishDiagnostics(): void {
    const win = window as unknown as Record<string, unknown>;
    win.__THREE_GAME_DIAGNOSTICS__ = {
      ...this.getDiagnostics(),
      setRoom: (r: Studio404RoomId) => this.setRoom(r),
      setScaleMode: (s: CastScaleMode) => this.setScaleMode(s),
      setCameraPreset: (p: CameraPreset) => this.setCameraPreset(p),
      setLightingPreset: (p: LightingPreset) => this.setLightingPreset(p),
      setSelectedCast: (id: string) => this.setSelectedCast(id),
      setLineupMode: (m: LineupMode) => this.setLineupMode(m),
      movePerformerTo: (x: number, z: number) =>
        this.getActivePerformer().placeAt(x, z, undefined, undefined, this.roomId),
      captureStill: (aspect?: "16:9" | "9:16") => this.captureStill(aspect),
    };
  }

  private readonly tick = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) * 0.001));
    this.lastNow = now;
    this.elapsedSec += dt;
    this.fps = this.fps * 0.9 + (1 / dt) * 0.1;

    let moveX = 0;
    let moveZ = 0;
    if (this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp")) moveZ -= 1;
    if (this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown")) moveZ += 1;
    if (this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft")) moveX -= 1;
    if (this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight")) moveX += 1;

    const chimera = getChimeraSnapshot();
    this.liveSockets.update(this.elapsedSec, chimera.voiceEnergy);

    for (const [id, p] of this.performers) {
      const isSelected = id === this.selectedCastId;
      p.update({
        dt,
        timeSec: this.elapsedSec,
        voiceEnergy: chimera.voiceEnergy,
        playing: chimera.playing,
        moveX: isSelected ? moveX : 0,
        moveZ: isSelected ? moveZ : 0,
        roomId: this.roomId,
      });
    }

    const active = this.getActivePerformer();
    this.cameraDirector.update(dt, active.getPosition(), active.getYaw());
    this.renderer.render(this.scene, this.cameraDirector.camera);
    this.publishDiagnostics();

    this.rafId = requestAnimationFrame(this.tick);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    for (const p of this.performers.values()) p.dispose();
    this.performers.clear();
    this.propsMgr.dispose();
    this.cameraDirector.dispose();
    this.lighting.dispose();
    this.liveSockets.dispose();
    this.rooms.dispose();
    this.renderer.dispose();
  }
}
