/**
 * Live Emissive Sockets (`sockets-v8.json`) for Studio 404 CRT monitors, SMPTE bars,
 * VU bridges, and ON-AIR lightboxes, animated reactively by CHIMERA `voiceEnergy`.
 */
import * as THREE from "three";

interface V8SocketSpec {
  readonly id: string;
  readonly zoneId: string;
  readonly kind: string;
  readonly position: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly normal: readonly [number, number, number];
}

type FeedBucket = "crt" | "smpte" | "amber" | "red";

const SOCKETS_URL = "/worlds/studio-404/v8-rooms/sockets-v8.json";
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function resolveBucket(kind: string): FeedBucket {
  if (kind === "smpte_bars") return "smpte";
  if (kind === "on_air_box") return "red";
  if (kind === "amber_program" || kind === "hertz_crt" || kind === "standby_box" || kind === "vu_meter") {
    return "amber";
  }
  return "crt";
}

function drawFeed(ctx: CanvasRenderingContext2D, bucket: FeedBucket, t: number, energy: number): void {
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
    const pulse = 0.52 + 0.48 * Math.sin(t * 3.6 + energy * 4);
    ctx.fillStyle =
      bucket === "red" ? `rgba(239, 68, 68, ${pulse})` : `rgba(245, 158, 11, ${pulse})`;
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

export class V8LiveSockets {
  readonly group = new THREE.Group();
  private readonly textures = new Map<FeedBucket, THREE.CanvasTexture>();
  private readonly materials = new Map<FeedBucket, THREE.MeshBasicMaterial>();
  private readonly meshes: THREE.Mesh[] = [];
  private lastDrawTime = -1;
  private disposed = false;

  constructor(parent: THREE.Scene) {
    this.group.name = "V8LiveSockets";
    parent.add(this.group);

    for (const bucket of ["crt", "smpte", "amber", "red"] as const) {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 96;
      const ctx = canvas.getContext("2d");
      if (ctx) drawFeed(ctx, bucket, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(bucket, tex);
      this.materials.set(
        bucket,
        new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
      );
    }

    void this.loadSockets();
  }

  private async loadSockets(): Promise<void> {
    try {
      const res = await fetch(SOCKETS_URL);
      if (!res.ok || this.disposed) return;
      const payload = (await res.json()) as { sockets?: readonly V8SocketSpec[] };
      if (!payload.sockets || this.disposed) return;

      for (const spec of payload.sockets) {
        const bucket = resolveBucket(spec.kind);
        const mat = this.materials.get(bucket)!;
        const geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1]);
        const mesh = new THREE.Mesh(geo, mat);
        const n = new THREE.Vector3(spec.normal[0], spec.normal[1], spec.normal[2]).normalize();
        mesh.position
          .set(spec.position[0], spec.position[1], spec.position[2])
          .addScaledVector(n, 0.018);
        mesh.quaternion.setFromUnitVectors(Z_AXIS, n);
        mesh.name = `Socket_${spec.id}`;
        this.group.add(mesh);
        this.meshes.push(mesh);
      }
    } catch {
      // Optional live sockets
    }
  }

  update(timeSec: number, voiceEnergy: number): void {
    if (this.disposed) return;
    if (this.lastDrawTime >= 0 && timeSec - this.lastDrawTime < 0.08) return;
    this.lastDrawTime = timeSec;
    for (const [bucket, tex] of this.textures) {
      if (bucket === "smpte") continue;
      const ctx = (tex.image as HTMLCanvasElement).getContext("2d");
      if (ctx) {
        drawFeed(ctx, bucket, timeSec, voiceEnergy);
        tex.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const m of this.meshes) m.geometry.dispose();
    this.meshes.length = 0;
    for (const t of this.textures.values()) t.dispose();
    for (const m of this.materials.values()) m.dispose();
    this.textures.clear();
    this.materials.clear();
    this.group.removeFromParent();
  }
}
