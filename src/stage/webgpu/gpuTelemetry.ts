/**
 * WebGPU telemetry, `Object3D.prototype.dispose()` hierarchy cleanup (`r186+`),
 * and `renderer.info` / `resources` creator call-stack diagnostics (`S-32`).
 */
import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";

export interface RendererBackendSummary {
  readonly ok: boolean;
  readonly backend: "WebGL2" | "WebGPU";
  readonly label: string;
  readonly reason?: string;
}

export interface GpuTrackedResourceSummary {
  readonly type: string;
  readonly name: string;
  readonly size: number;
  readonly creatorChain: readonly string[];
}

export interface GpuDiagnosticsSnapshot {
  readonly adapter: RendererBackendSummary | null;
  readonly frame: number;
  readonly render: {
    readonly calls: number;
    readonly frameCalls: number;
    readonly drawCalls: number;
    readonly triangles: number;
    readonly points: number;
    readonly lines: number;
  };
  readonly compute: {
    readonly calls: number;
    readonly frameCalls: number;
  };
  readonly memory: {
    readonly geometries: number;
    readonly textures: number;
    readonly attributes: number;
    readonly programs: number;
    readonly renderTargets: number;
    readonly totalBytes: number;
  };
  readonly timing?: {
    readonly renderCpuMs: number;
    readonly renderGpuMs: number;
  };
  readonly pipeline?: {
    readonly singleToneMapOwner: "RenderPipeline";
    readonly activeTap: "albedo" | "pre-tonemap" | "final";
    readonly availableTaps: readonly ["albedo", "pre-tonemap", "final"];
  };
  readonly trackedResourcesCount: number;
  readonly topResources: readonly GpuTrackedResourceSummary[];
}

interface RawInfoResourceEntry {
  readonly type?: string;
  readonly name?: string;
  readonly size?: number;
  readonly creator?: ReadonlyArray<{
    readonly scene?: { readonly name?: string; readonly type?: string };
    readonly camera?: { readonly name?: string; readonly type?: string };
    readonly renderTarget?: { readonly texture?: { readonly name?: string } } | null;
  }> | null;
}

export function captureGpuDiagnosticsSnapshot(
  renderer: WebGPURenderer,
  adapter: RendererBackendSummary | null,
  activeTap: "albedo" | "pre-tonemap" | "final" = "final",
): GpuDiagnosticsSnapshot {
  const info = renderer.info as unknown as {
    frame?: number;
    render?: Record<string, number>;
    compute?: Record<string, number>;
    memory?: Record<string, number>;
    resources?: ReadonlySet<RawInfoResourceEntry>;
  };

  const render = info.render ?? {};
  const compute = info.compute ?? {};
  const memory = info.memory ?? {};
  const rawResources = info.resources ? Array.from(info.resources) : [];

  const topResources: GpuTrackedResourceSummary[] = rawResources
    .slice()
    .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
    .slice(0, 16)
    .map((entry) => ({
      type: entry.type ?? "unknown",
      name: entry.name ?? "",
      size: entry.size ?? 0,
      creatorChain: (entry.creator ?? []).map((call) => {
        const sceneLabel = call.scene?.name || call.scene?.type || "Scene";
        const camLabel = call.camera?.name || call.camera?.type || "Camera";
        const rtLabel = call.renderTarget?.texture?.name ? ` -> ${call.renderTarget.texture.name}` : "";
        return `${sceneLabel}@${camLabel}${rtLabel}`;
      }),
    }));

  return {
    adapter,
    frame: info.frame ?? 0,
    render: {
      calls: render.calls ?? 0,
      frameCalls: render.frameCalls ?? 0,
      drawCalls: render.drawCalls ?? 0,
      triangles: render.triangles ?? 0,
      points: render.points ?? 0,
      lines: render.lines ?? 0,
    },
    compute: {
      calls: compute.calls ?? 0,
      frameCalls: compute.frameCalls ?? 0,
    },
    memory: {
      geometries: memory.geometries ?? 0,
      textures: memory.textures ?? 0,
      attributes: memory.attributes ?? 0,
      programs: memory.programs ?? 0,
      renderTargets: memory.renderTargets ?? 0,
      totalBytes: memory.total ?? 0,
    },
    timing: {
      renderCpuMs: Number((render.timestamp ?? 0).toFixed(3)),
      renderGpuMs: Number((render.gpuTimestamp ?? 0).toFixed(3)),
    },
    pipeline: {
      singleToneMapOwner: "RenderPipeline",
      activeTap,
      availableTaps: ["albedo", "pre-tonemap", "final"],
    },
    trackedResourcesCount: rawResources.length,
    topResources,
  };
}

/**
 * Recursively disposes a Three.js `Object3D` hierarchy using `Object3D.prototype.dispose()` (`r186+`)
 * alongside explicit geometry, material, and material-owned texture disposal.
 */
export function disposeObject3DHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const anyObj = obj as THREE.Object3D & {
      dispose?: () => void;
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry && !anyObj.geometry.userData?.sharedGeometry) {
      anyObj.geometry.dispose();
    }
    const mats = Array.isArray(anyObj.material)
      ? anyObj.material
      : anyObj.material
        ? [anyObj.material]
        : [];
    for (const mat of mats) {
      const matRec = mat as unknown as Record<string, unknown>;
      for (const val of Object.values(matRec)) {
        if (val && typeof val === "object" && "isTexture" in val && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (tex.userData?.ownedByHierarchy === true && !tex.userData?.sharedTexture) {
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
    if (typeof anyObj.dispose === "function" && obj !== root) {
      anyObj.dispose();
    }
  });
  const rootDisposable = root as THREE.Object3D & { dispose?: () => void };
  if (typeof rootDisposable.dispose === "function") {
    rootDisposable.dispose();
  }
}

export interface PlayFramePixelStats {
  readonly width: number;
  readonly height: number;
  readonly meanLuma: number;
  readonly stdDevLuma: number;
  readonly nonBlackRatio: number;
  readonly uniqueBuckets: number;
  readonly signature: readonly number[];
}

export function summarizeRgbaPixels(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
): PlayFramePixelStats {
  const totalPx = Math.max(1, width * height);
  let sumLuma = 0;
  let sumSqLuma = 0;
  let nonBlack = 0;
  const buckets = new Set<number>();
  const sig: number[] = [];
  const sigStride = Math.max(1, Math.floor(totalPx / 64));

  for (let i = 0; i < totalPx; i++) {
    const o = i * 4;
    const r = pixels[o] ?? 0;
    const g = pixels[o + 1] ?? 0;
    const b = pixels[o + 2] ?? 0;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumLuma += luma;
    sumSqLuma += luma * luma;
    if (luma > 3) nonBlack++;
    buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    if (i % sigStride === 0 && sig.length < 64) {
      sig.push(Math.round(luma));
    }
  }

  const meanLuma = sumLuma / totalPx;
  const variance = Math.max(0, sumSqLuma / totalPx - meanLuma * meanLuma);

  return {
    width,
    height,
    meanLuma: Number(meanLuma.toFixed(2)),
    stdDevLuma: Number(Math.sqrt(variance).toFixed(2)),
    nonBlackRatio: Number((nonBlack / totalPx).toFixed(4)),
    uniqueBuckets: buckets.size,
    signature: sig,
  };
}

export interface ThreeGameRendererStats {
  readonly calls: number;
  readonly triangles: number;
  readonly geometries: number;
  readonly textures: number;
}

export interface GpuDiagnosticsObject extends GpuDiagnosticsSnapshot {
  readonly renderer: ThreeGameRendererStats;
  readonly state?: Readonly<Record<string, unknown>>;
}

export interface ThreeGameTestHooks {
  seed?: (seed: number) => unknown | Promise<unknown>;
  setState?: (stateName: string) => { state: string } | Promise<{ state: string }>;
  setPausedForScreenshot?: (paused: boolean) => unknown | Promise<unknown>;
  setReducedMotion?: (enabled: boolean) => unknown | Promise<unknown>;
  hideDebugUi?: (hidden: boolean) => unknown | Promise<unknown>;
}

declare global {
  interface Window {
    __THREE_GAME_DIAGNOSTICS__?: GpuDiagnosticsObject | (() => GpuDiagnosticsSnapshot | null);
    __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks;
    __CAPTURE_PLAY_FRAME_STATS__?: (width?: number, height?: number) => Promise<PlayFramePixelStats>;
    __PLAY_MOTION_TELEMETRY__?: () => Record<string, unknown>;
  }
}
