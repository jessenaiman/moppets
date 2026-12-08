/**
 * 1-Key [P] HUD-Free 16:9 / 9:16 Pre-Vis Shutter & Flow 0e7f077e Sidecar (`moppet-choir-b8n.26`).
 * Extends `storyboardPackExporter.ts` without resetting the director's current v8-rooms zone.
 */
import { playStudioController } from "../play/playStudioController.ts";
import type { CinemaLightingPresetId, PlayStudioState } from "../play/playStudioTypes.ts";
import type { StageWorldId } from "./stageWorlds.ts";
import {
  ASPECT_DIMENSIONS, type CapturedRenderPose, type CapturedStoryboardFrame, type StoryboardCastTransform,
  type StoryboardVec3, dataUrlToBlob, snapshotCastTransforms, storyboardRuntimeBridge, triggerBlobDownload,
} from "./storyboardPackExporter.ts";
import {
  getV8DirectorSnapshot, mountWindowCaptureKey, round3,
  type V8DirectorCameraPreset, type V8SetStageMarker,
} from "./v8DirectorCameraAndMarker.ts";
import type { V8AnchorsPayload, V8CastAnchorSpec } from "./worlds/v8LiveSocketsAndAnchors.ts";
import { getStudio404V8RoomSpec, getV8ZoneIdForWorld, MAX_ACTIVE_V8_SINGERS } from "./worlds/v8RoomRegistry.ts";

export interface Flow0e7f077eAnchorEntry {
  readonly castId: string; readonly name: string; readonly zoneId: string;
  readonly heightDu: number; readonly height1xMeters: number; readonly height25xMeters: number;
  readonly activeHeightMeters: number; readonly position: readonly [number, number, number];
  readonly stationAnchorPosition: readonly [number, number, number] | null;
  readonly yawRad: number; readonly state: string; readonly isLeader: boolean;
}

export interface Flow0e7f077ePrevisSidecar {
  readonly version: "studio404.flow0e7f077e.previs.v1"; readonly target: "flow-0e7f077e";
  readonly pipeline: "previs-to-fmv"; readonly capturedAtIso: string; readonly hudFree: true;
  readonly zone: {
    readonly zoneId: string; readonly worldId: StageWorldId;
    readonly primaryGlb: string | null; readonly activeSpaceName: string | null;
  };
  readonly songId: string; readonly lightingPreset: CinemaLightingPresetId;
  readonly directorCamera: V8DirectorCameraPreset & {
    readonly cameraPosition: StoryboardVec3; readonly lookAt: StoryboardVec3; readonly foldFlat: boolean;
  };
  readonly setStageMarker: V8SetStageMarker | null;
  readonly activeCastAnchors: readonly Flow0e7f077eAnchorEntry[];
  readonly zoneStationAnchors: readonly V8CastAnchorSpec[];
  readonly plates: Record<"16:9" | "9:16", { readonly fileName: string; readonly width: number; readonly height: number; readonly byteLength: number }>;
}

export interface FlowPrevisCaptureResult {
  readonly sidecar: Flow0e7f077ePrevisSidecar;
  readonly plates: Record<"16:9" | "9:16", CapturedStoryboardFrame>;
}

const ANCHORS_URL = "/worlds/studio-404/v8-rooms/cast-station-anchors.json";
const EXCLUDED_FOILS = new Set(["remi", "hype"]);
let cachedAnchors: V8AnchorsPayload | null | undefined;
const waitFrame = (): Promise<void> =>
  typeof requestAnimationFrame === "function" ? new Promise((r) => requestAnimationFrame(() => r())) : Promise.resolve();
const toVec3 = (v: StoryboardVec3): StoryboardVec3 => ({ x: round3(v.x), y: round3(v.y), z: round3(v.z) });

export async function loadV8CastAnchors(): Promise<V8AnchorsPayload | null> {
  if (cachedAnchors !== undefined) return cachedAnchors;
  if (typeof fetch !== "function") return null;
  try {
    const res = await fetch(ANCHORS_URL);
    cachedAnchors = res.ok ? ((await res.json()) as V8AnchorsPayload) : null;
  } catch {
    cachedAnchors = null;
  }
  return cachedAnchors;
}

function toAnchorEntry(
  s: StoryboardCastTransform, st: V8CastAnchorSpec | undefined, zoneId: string, use1x: boolean,
): Flow0e7f077eAnchorEntry {
  const heightDu = st?.heightDu ?? s.heightDu;
  const h1x = st?.height1xMeters ?? round3(heightDu * 0.00254);
  const h25x = st?.height25xMeters ?? round3(h1x * 2.5);
  return {
    castId: s.castId, name: s.displayName, zoneId: st?.zoneId ?? zoneId, heightDu,
    height1xMeters: h1x, height25xMeters: h25x, activeHeightMeters: use1x ? h1x : h25x,
    position: [s.x, s.y, s.z], stationAnchorPosition: st?.position ?? null,
    yawRad: s.yawRad, state: s.state, isLeader: s.isLeader,
  };
}

function buildActiveCastAnchors(
  state: PlayStudioState, zoneId: string, allAnchors: readonly V8CastAnchorSpec[],
): Flow0e7f077eAnchorEntry[] {
  const use1x = state.castScaleMode === "1x" || (state.castScaleMode === "auto" && state.cameraRigMode === "moppet-eye");
  const anchorById = new Map(allAnchors.map((a) => [a.id, a]));
  const snaps = snapshotCastTransforms(state).filter((s) => !EXCLUDED_FOILS.has(s.castId));
  const leader = snaps.filter((s) => s.isLeader);
  const singers = snaps.filter((s) => !s.isLeader).slice(0, MAX_ACTIVE_V8_SINGERS);
  return [...leader, ...singers].map((s) => toAnchorEntry(s, anchorById.get(s.castId), zoneId, use1x));
}

export function buildFlow0e7f077eZoneSidecar(params: {
  readonly state: PlayStudioState; readonly pose16: CapturedRenderPose; readonly pose9: CapturedRenderPose;
  readonly anchorsPayload: V8AnchorsPayload | null; readonly file16: string; readonly file9: string; readonly capturedAtIso?: string;
}): Flow0e7f077ePrevisSidecar {
  const { state, pose16, pose9, anchorsPayload, file16, file9 } = params;
  const rig = getV8DirectorSnapshot();
  const zoneId = getV8ZoneIdForWorld(state.locationId) ?? state.activeSpaceId ?? state.locationId;
  const spec = getStudio404V8RoomSpec(state.locationId);
  const allAnchors = (anchorsPayload?.anchors ?? []).filter((a) => !EXCLUDED_FOILS.has(a.id));
  return {
    version: "studio404.flow0e7f077e.previs.v1", target: "flow-0e7f077e", pipeline: "previs-to-fmv",
    capturedAtIso: params.capturedAtIso ?? new Date().toISOString(), hudFree: true,
    zone: { zoneId, worldId: state.locationId, primaryGlb: spec?.primaryGlb ?? null, activeSpaceName: state.activeSpaceName },
    songId: state.activeSongId, lightingPreset: state.cinemaLightingPreset,
    directorCamera: {
      ...rig.preset, fovDeg: round3(pose16.fovDeg || rig.preset.fovDeg),
      cameraRigMode: state.cameraRigMode, castScaleMode: state.castScaleMode,
      cameraPosition: toVec3(pose16.cameraPosition), lookAt: toVec3(pose16.lookAt), foldFlat: pose16.foldFlat,
    },
    setStageMarker: rig.marker,
    activeCastAnchors: buildActiveCastAnchors(state, zoneId, allAnchors),
    zoneStationAnchors: allAnchors.filter((a) => a.worldId === state.locationId || a.zoneId === zoneId),
    plates: {
      "16:9": { fileName: file16, ...ASPECT_DIMENSIONS["16:9"], byteLength: pose16.byteLength },
      "9:16": { fileName: file9, ...ASPECT_DIMENSIONS["9:16"], byteLength: pose9.byteLength },
    },
  };
}

export async function captureV8FlowPrevisShot(options?: {
  readonly triggerDownloads?: boolean; readonly anchorsPayload?: V8AnchorsPayload | null;
}): Promise<FlowPrevisCaptureResult> {
  const bridge = storyboardRuntimeBridge;
  if (!bridge.captureFrame || !bridge.setPausedForCapture) {
    throw new Error("Flow pre-vis capture bridge is not initialized on PlayStageCanvas.");
  }
  const state = playStudioController.getState();
  const zoneSlug = (getV8ZoneIdForWorld(state.locationId) ?? state.locationId).toLowerCase();
  const file16 = `${zoneSlug}-${state.activeSongId}-previs-16x9.png`;
  const file9 = `${zoneSlug}-${state.activeSongId}-previs-9x16.png`;
  bridge.setHideHud?.(true);
  bridge.setPausedForCapture(true);
  await waitFrame();
  await waitFrame();
  try {
    const [pose16, pose9, anchorsPayload] = await Promise.all([
      bridge.captureFrame(ASPECT_DIMENSIONS["16:9"].width, ASPECT_DIMENSIONS["16:9"].height),
      bridge.captureFrame(ASPECT_DIMENSIONS["9:16"].width, ASPECT_DIMENSIONS["9:16"].height),
      options?.anchorsPayload !== undefined ? Promise.resolve(options.anchorsPayload) : loadV8CastAnchors(),
    ]);
    const sidecar = buildFlow0e7f077eZoneSidecar({ state, pose16, pose9, anchorsPayload, file16, file9 });
    const result: FlowPrevisCaptureResult = {
      sidecar,
      plates: {
        "16:9": { shotId: zoneSlug, stepLabel: "previs", aspect: "16:9", ...ASPECT_DIMENSIONS["16:9"], fileName: file16, byteLength: pose16.byteLength, dataUrl: pose16.dataUrl },
        "9:16": { shotId: zoneSlug, stepLabel: "previs", aspect: "9:16", ...ASPECT_DIMENSIONS["9:16"], fileName: file9, byteLength: pose9.byteLength, dataUrl: pose9.dataUrl },
      },
    };
    if (typeof window !== "undefined") {
      (window as unknown as { __LAST_V8_FLOW_PREVIS__?: FlowPrevisCaptureResult }).__LAST_V8_FLOW_PREVIS__ = result;
    }
    if (options?.triggerDownloads !== false) {
      triggerBlobDownload(new Blob([`${JSON.stringify(sidecar, null, 2)}\n`], { type: "application/json" }), `${zoneSlug}-${state.activeSongId}-flow-0e7f077e.json`);
      triggerBlobDownload(dataUrlToBlob(pose16.dataUrl), file16);
      triggerBlobDownload(dataUrlToBlob(pose9.dataUrl), file9);
    }
    return result;
  } finally {
    bridge.setPausedForCapture(false);
    bridge.setHideHud?.(false);
  }
}

export function mountV8FlowPrevisShutter(callbacks?: {
  readonly onStart?: () => void; readonly onComplete?: (result: FlowPrevisCaptureResult) => void; readonly onError?: (err: unknown) => void;
}): () => void {
  let busy = false;
  return mountWindowCaptureKey("KeyP", () => {
    if (busy) return;
    busy = true;
    callbacks?.onStart?.();
    void captureV8FlowPrevisShot({ triggerDownloads: true })
      .then((res) => callbacks?.onComplete?.(res))
      .catch((err) => callbacks?.onError?.(err))
      .finally(() => { busy = false; });
  }, "__LAST_V8_FLOW_PREVIS__");
}
