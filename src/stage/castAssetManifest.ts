export interface CastManifestEntry {
  readonly id: string;
  readonly status: "animated" | "cutout-only" | "needs-redraw";
  readonly fallbackCutout: string;
  readonly idleSheet?: string;
  readonly singSheet?: string;
  readonly cols: number;
  readonly rows: number;
  readonly frameCount: number;
  readonly fps: number;
  readonly idleFps?: number;
  readonly singFps?: number;
  readonly aspect?: number;
  readonly singCols?: number;
  readonly singRows?: number;
  readonly singFrameCount?: number;
  readonly singCellWidth?: number;
  readonly singCellHeight?: number;
  readonly singAspect?: number;
  readonly anchorY: number;
}

interface CastManifestFile {
  readonly version: number;
  readonly characters: readonly CastManifestEntry[];
}

export interface CastVisualAssets {
  readonly id: string;
  readonly cutout?: string;
  readonly manifest?: CastManifestEntry;
}

const CUTOUT_IDS = new Set([
  "carbon", "chip", "clacker", "clank", "click", "cue", "deck", "folio", "fuzz",
  "gruff", "hertz", "latch", "leadsinger", "midge", "moonbell", "neon", "ozzi", "splice",
  "tabby", "tally", "thrum", "tracker", "watt", "zap",
]);

let manifestPromise: Promise<ReadonlyMap<string, CastManifestEntry>> | null = null;

/** Load verified multi-frame `idle`/`sing` sprite manifest once per session. */
export function loadCastManifest(): Promise<ReadonlyMap<string, CastManifestEntry>> {
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch("/stage-assets/cast/manifest.json")
    .then((res) => (res.ok ? (res.json() as Promise<CastManifestFile>) : null))
    .then((data) => {
      const map = new Map<string, CastManifestEntry>();
      for (const entry of data?.characters ?? []) map.set(entry.id.trim().toLowerCase(), entry);
      return map;
    })
    .catch(() => new Map<string, CastManifestEntry>());
  return manifestPromise;
}

/** Resolve animated sprite manifest entry + verified `cardboard-cutout.webp` fallback. */
export function resolveCastAssets(
  rawId: string,
  manifestMap?: ReadonlyMap<string, CastManifestEntry>,
): CastVisualAssets {
  const id = rawId.trim().toLowerCase();
  const entry = manifestMap?.get(id);
  const cutout = entry?.fallbackCutout ?? (CUTOUT_IDS.has(id) ? `/cast/${id}/cardboard-cutout.webp` : undefined);
  return { id, cutout, manifest: entry };
}
