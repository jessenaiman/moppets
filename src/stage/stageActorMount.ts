import type { Piece } from "../choir/musicTypes.ts";
import { fixedProsceniumMarks, type ProsceniumMark } from "../choir/songCasting.ts";
import { canonicalCastId, resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { loadCastManifest, type CastManifestEntry } from "./castAssetManifest.ts";
import { getActorHeight, hasGlbForCast, instantiateGlbActor } from "./glbCastLoader.ts";
import { createGlbPerformer, type GlbPerformerHandle } from "./glbChoreography.ts";
import { createPerformerStandee, type PerformerHandle, type StandeeSharedTextures } from "./performerStandee.ts";
import type { StageTextureRegistry } from "./stageTextures.ts";

export interface StagePerformerEntry extends GlbPerformerHandle {
  readonly baseX: number;
  readonly baseZ: number;
  readonly heightM: number;
}

export interface CastLoadSnapshot {
  readonly loaded: number;
  readonly total: number;
  readonly clipsById: Readonly<Record<string, readonly string[]>>;
}

function wrapGlb(h: GlbPerformerHandle, mark: { readonly baseX: number; readonly baseZ: number }): StagePerformerEntry {
  return {
    id: h.id,
    baseX: mark.baseX,
    baseZ: mark.baseZ,
    heightM: getActorHeight(h.id),
    group: h.group,
    clipNames: h.clipNames,
    step: h.step,
    getPoseState: h.getPoseState,
    resetPose: h.resetPose,
    setShadowTint: h.setShadowTint,
    setRiding: h.setRiding,
    dispose: h.dispose,
  };
}

function wrapStandee(h: PerformerHandle, mark: { readonly baseX: number; readonly baseZ: number }): StagePerformerEntry {
  return {
    id: h.id,
    baseX: mark.baseX,
    baseZ: mark.baseZ,
    heightM: getActorHeight(h.id),
    group: h.group,
    clipNames: [],
    step(timeSec, dt, rms, singing, _ctx, _directive, _override, ride, _focusX, blocking) {
      h.step(timeSec, dt, rms, singing, ride ?? (blocking ? { x: blocking.x, z: blocking.z, extraY: blocking.jumpY, scale: 1, extraTilt: 0 } : undefined));
    },
    getPoseState: () => ({ yaw: 0, clip: "standee" }),
    resetPose: () => {},
    setShadowTint: h.setShadowTint,
    setRiding: h.setRiding,
    dispose: h.dispose,
  };
}

function findRecentCue(piece: Piece, id: string, beat: number): string | undefined {
  let bestCue: { beat: number; gesture: string } | undefined;
  for (const c of piece.cues ?? []) {
    if (canonicalCastId(c.who) === id && c.beat <= beat + 0.15 && beat - c.beat <= 4.5) {
      if (!bestCue || c.beat > bestCue.beat) bestCue = c;
    }
  }
  return bestCue?.gesture;
}

/** Extract the active `.song` directive keyword; non-singers prioritize `; react` cues over lingering takes. */
export function readActiveDirective(piece: Piece, rawId: string, beat: number, isSinging = true): string | undefined {
  const id = canonicalCastId(rawId);
  if (!isSinging) {
    const react = findRecentCue(piece, id, beat);
    if (react) return react;
  }
  for (const t of piece.takes ?? []) {
    if (canonicalCastId(t.who) === id && beat >= t.beat - 0.15 && beat <= t.beat + (t.beats ?? 4)) {
      return t.take;
    }
  }
  for (const b of piece.blocking ?? []) {
    if (canonicalCastId(b.who) === id && beat >= b.beat - 0.1 && beat <= b.beat + b.beats) {
      return b.action;
    }
  }
  return findRecentCue(piece, id, beat);
}

export interface StreamCastOptions {
  readonly ids: readonly string[];
  readonly marks: Readonly<Record<string, { readonly baseX: number; readonly baseZ: number }>>;
  readonly reg: StageTextureRegistry;
  readonly shared: StandeeSharedTextures;
  readonly getShadowTint: () => string;
  readonly isCancelled: () => boolean;
  readonly onActorReady: (idx: number, entry: StagePerformerEntry) => void;
  readonly onProgress: (snapshot: CastLoadSnapshot) => void;
}

export function resolveStageMarks(ids: readonly string[]): Record<string, ProsceniumMark> {
  const unique = [...new Set(ids.map(canonicalCastId))];
  if (!unique.includes("penny") || unique.length <= 1) return fixedProsceniumMarks(unique);
  const rest = unique.filter((id) => id !== "penny");
  const left = Math.ceil(rest.length / 2);
  const out: Record<string, ProsceniumMark> = { penny: { baseX: 0, baseZ: 0.56, onRiser: false } };
  rest.forEach((id, i) => {
    const isLeft = i < left;
    const rank = isLeft ? left - 1 - i : i - left;
    out[id] = { baseX: Number(((isLeft ? -1 : 1) * (0.98 + rank * 1.02)).toFixed(3)), baseZ: Number((rank * 0.1).toFixed(3)), onRiser: false };
  });
  return out;
}

/**
 * Stream real 3D GLBs for active cast IDs with fallback to cutout standees ONLY if a voice lacks a GLB or fetch fails.
 */
export function streamCastPerformers(opts: StreamCastOptions): void {
  const total = opts.ids.length;
  let loaded = 0;
  const clipsById: Record<string, readonly string[]> = {};
  opts.onProgress({ loaded, total, clipsById: {} });
  let manifestPromise: Promise<ReadonlyMap<string, CastManifestEntry>> | null = null;
  const getManifest = () => (manifestPromise ??= loadCastManifest());

  const finish = (idx: number, entry: StagePerformerEntry) => {
    if (opts.isCancelled()) { entry.dispose(); return; }
    entry.setShadowTint(opts.getShadowTint());
    if (entry.clipNames.length > 0) clipsById[entry.id] = entry.clipNames;
    loaded += 1;
    opts.onActorReady(idx, entry);
    opts.onProgress({ loaded, total, clipsById: { ...clipsById } });
  };

  opts.ids.forEach((rawId, idx) => {
    const canon = canonicalCastId(rawId);
    const mark = opts.marks[canon] ?? opts.marks[rawId] ?? { baseX: 0, baseZ: 0 };
    const accent = resolveStageVoiceColor(rawId);
    const loadStandee = async () => {
      const map = await getManifest();
      if (opts.isCancelled()) return;
      finish(idx, wrapStandee(createPerformerStandee(rawId, accent, mark, opts.reg, opts.shared, map), mark));
    };
    if (!hasGlbForCast(rawId)) {
      void loadStandee();
      return;
    }
    void instantiateGlbActor(rawId).then((actor) => {
      if (opts.isCancelled()) { actor?.dispose(); return; }
      if (!actor) { void loadStandee(); return; }
      finish(idx, wrapGlb(createGlbPerformer(actor, accent, mark, idx, opts.reg, opts.shared), mark));
    });
  });
}
