/**
 * Runtime v8-rooms live CRT/VU emissive socket feeds (`#FFFFFF` mask support) & canonical small-cast (1-5) anchors.
 * Consumes `/worlds/studio-404/v8-rooms/sockets-v8.json` and `cast-station-anchors.json`.
 */
import * as THREE from "three";
import type { StageWorldId } from "../stageWorlds.ts";
import { getV8ZoneIdForWorld, MAX_ACTIVE_V8_SINGERS } from "./v8RoomRegistry.ts";

export interface V8SocketSpec {
  readonly id: string; readonly zoneId: string; readonly kind: string;
  readonly position: readonly [number, number, number]; readonly size: readonly [number, number]; readonly normal: readonly [number, number, number];
}
export interface V8CastAnchorSpec {
  readonly id: string; readonly name: string; readonly zoneId: string; readonly worldId: string;
  readonly heightDu: number; readonly height1xMeters: number; readonly height25xMeters: number;
  readonly position: readonly [number, number, number]; readonly modelAssetPath: string;
}
export interface V8MarkSpec {
  readonly id: string; readonly zoneId: string; readonly worldId: string;
  readonly scaleMode: "1x" | "2.5x"; readonly position: readonly [number, number, number];
}
export interface V8AnchorsPayload {
  readonly perches1x: readonly V8MarkSpec[]; readonly floorMarks25x: readonly V8MarkSpec[]; readonly anchors: readonly V8CastAnchorSpec[];
}

type FeedBucket = "crt" | "smpte" | "amber" | "red";
const SOCKETS_URL = "/worlds/studio-404/v8-rooms/sockets-v8.json";
const ANCHORS_URL = "/worlds/studio-404/v8-rooms/cast-station-anchors.json";
const EXCLUDED_FOILS = new Set(["remi", "hype"]);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function resolveBucket(kind: string): FeedBucket {
  if (kind === "smpte_bars") return "smpte";
  if (kind === "on_air_box") return "red";
  if (kind === "amber_program" || kind === "hertz_crt" || kind === "standby_box" || kind === "vu_meter") return "amber";
  return "crt";
}

function drawFeedCanvas(ctx: CanvasRenderingContext2D, bucket: FeedBucket, t: number, energy: number): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = bucket === "red" ? "#2a0505" : bucket === "amber" ? "#1e1204" : "#06150d";
  ctx.fillRect(0, 0, w, h);
  if (bucket === "smpte") {
    const cols = ["#d4d4d4", "#d4c329", "#24c6c6", "#2ac82a", "#c424c4", "#c82626", "#2626c8"];
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((i * w) / 7, 0, w / 7 + 1, h * 0.72);
    });
    return;
  }
  if (bucket === "red" || bucket === "amber") {
    const pulse = 0.55 + 0.45 * Math.sin(t * 3.6 + energy * 4);
    ctx.fillStyle = bucket === "red" ? `rgba(239, 68, 68, ${pulse})` : `rgba(245, 158, 11, ${pulse})`;
    ctx.fillRect(4, 4, w - 8, h - 8);
    return;
  }
  ctx.strokeStyle = "#34d399";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 4) {
    const y = h * 0.5 + Math.sin(x * 0.08 + t * 5) * (h * (0.14 + energy * 0.24));
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export class V8LiveSocketsAndAnchorsController {
  readonly socketsGroup = new THREE.Group();
  private readonly textures = new Map<FeedBucket, THREE.CanvasTexture>();
  private readonly materials = new Map<FeedBucket, THREE.MeshBasicMaterial>();
  private readonly meshes: Array<{ mesh: THREE.Mesh; zoneId: string }> = [];
  private anchorsData: V8AnchorsPayload | null = null;
  private maskMode = false;
  private lastRedrawTime = -1;
  private disposed = false;

  constructor(parent: THREE.Group) {
    this.socketsGroup.name = "V8LiveSocketFeeds";
    parent.add(this.socketsGroup);
    for (const bucket of ["crt", "smpte", "amber", "red"] as const) {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 96;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(bucket, tex);
      this.materials.set(bucket, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    }
    void this.loadAssets();
  }

  private async loadAssets(): Promise<void> {
    if (typeof fetch !== "function") return;
    try {
      const [sRes, aRes] = await Promise.all([fetch(SOCKETS_URL), fetch(ANCHORS_URL)]);
      if (this.disposed) return;
      if (sRes.ok) this.mountSocketQuads(((await sRes.json()) as { sockets?: V8SocketSpec[] }).sockets ?? []);
      if (aRes.ok) this.anchorsData = (await aRes.json()) as V8AnchorsPayload;
    } catch {
      // Static GLB emissive meshes remain visible if JSON fetch is unavailable.
    }
  }

  private mountSocketQuads(sockets: readonly V8SocketSpec[]): void {
    const nVec = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const s of sockets) {
      const mat = this.materials.get(resolveBucket(s.kind));
      if (!mat) continue;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.size[0] * 0.9, s.size[1] * 0.88), mat);
      mesh.name = `LiveSocket_${s.id}`;
      nVec.set(s.normal[0], s.normal[1], s.normal[2]).normalize();
      mesh.position.set(s.position[0] + nVec.x * 0.018, s.position[1] + nVec.y * 0.018, s.position[2] + nVec.z * 0.018);
      q.setFromUnitVectors(Z_AXIS, nVec);
      mesh.quaternion.copy(q);
      this.socketsGroup.add(mesh);
      this.meshes.push({ mesh, zoneId: s.zoneId });
    }
  }

  setMaskMode(enabled: boolean): void {
    if (this.maskMode === enabled) return;
    this.maskMode = enabled;
    for (const [bucket, mat] of this.materials) {
      mat.map = enabled ? null : (this.textures.get(bucket) ?? null);
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    }
  }

  update(worldId: StageWorldId, timeSec: number, voiceEnergy: number): void {
    if (this.disposed) return;
    const activeZone = getV8ZoneIdForWorld(worldId);
    for (const item of this.meshes) item.mesh.visible = !activeZone || item.zoneId === activeZone || activeZone === "Z-01";
    if (this.maskMode || timeSec - this.lastRedrawTime < 0.05) return;
    this.lastRedrawTime = timeSec;
    for (const [bucket, tex] of this.textures) {
      const ctx = (tex.image as HTMLCanvasElement).getContext("2d");
      if (ctx) {
        drawFeedCanvas(ctx, bucket, timeSec, voiceEnergy);
        tex.needsUpdate = true;
      }
    }
  }

  getCastAnchor(castId: string): V8CastAnchorSpec | null {
    return EXCLUDED_FOILS.has(castId) || !this.anchorsData ? null : (this.anchorsData.anchors.find((a) => a.id === castId) ?? null);
  }

  getSongCastStations(worldId: StageWorldId, castIds: readonly string[], scaleMode: "1x" | "2.5x"): readonly V8MarkSpec[] {
    if (!this.anchorsData) return [];
    const safeCount = Math.min(MAX_ACTIVE_V8_SINGERS, castIds.filter((id) => !EXCLUDED_FOILS.has(id)).length);
    const pool = scaleMode === "1x" ? this.anchorsData.perches1x : this.anchorsData.floorMarks25x;
    return pool.filter((m) => m.worldId === worldId).slice(0, safeCount);
  }

  dispose(): void {
    this.disposed = true;
    for (const { mesh } of this.meshes) mesh.geometry.dispose();
    this.meshes.length = 0;
    for (const mat of this.materials.values()) mat.dispose();
    for (const tex of this.textures.values()) tex.dispose();
    this.materials.clear();
    this.textures.clear();
    this.socketsGroup.removeFromParent();
  }
}
