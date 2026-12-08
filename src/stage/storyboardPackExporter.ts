/**
 * Deterministic Stop-Motion Storyboard Pack Exporter for `MAP-404` (`moppet-choir-v6e.4`).
 *
 * Implements the Step 1 -> Step 2 -> Step 3 capture workflow:
 *   1. Block / Lock camera & starting cast marks on MAP-404
 *   2. Step fixed-clock performance beats with `@theatre/core` look transitions
 *   3. Capture HUD-free 16:9 (`1280x720`) & 9:16 (`540x960`) PNG plates + `storyboard.json`
 *      formatted for Flow `0e7f077e`, `EffectCraft`, and `HyperFrames`.
 */
import { captionsFor } from "../choir/captions.ts";
import { getCastCharacter } from "../choir/castManifest.ts";
import type { CinemaShotPreset, Piece } from "../choir/music.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN, pieceSeconds } from "../choir/timeline.ts";
import type {
  CinemaCameraRigMode,
  CinemaLightingPresetId,
  PlayStudioState,
} from "../play/playStudioTypes.ts";
import { playStudioController } from "../play/playStudioController.ts";
import { cameraTransition } from "./cameraTransitions.js";
import {
  getV8DirectorSnapshot,
  type V8DirectorPresetId,
  type V8SetStageMarker,
} from "./v8DirectorCameraAndMarker.ts";
import { getV8ZoneIdForWorld } from "./worlds/v8RoomRegistry.ts";

export type StoryboardAspect = "16:9" | "9:16";

export interface StoryboardVec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface StoryboardCastTransform {
  readonly castId: string;
  readonly displayName: string;
  readonly role: string;
  readonly color: string;
  readonly heightDu: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
  readonly speed: number;
  readonly state: string;
  readonly isLeader: boolean;
}

export interface StoryboardTheatreLook {
  readonly zoom: number;
  readonly focusYNorm: number;
  readonly depthHaze: number;
  readonly vignette: number;
}

export interface StoryboardCutRecord {
  readonly shotId: string;
  readonly stepLabel: string;
  readonly timestampSec: number;
  readonly durationSec: number;
  readonly beat: number;
  readonly beatDuration: number;
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly castScaleMode?: "auto" | "1x" | "2.5x";
  readonly shotPreset: CinemaShotPreset;
  readonly theatreLook: StoryboardTheatreLook;
  readonly lightingPreset: CinemaLightingPresetId;
  readonly fovDeg: number;
  readonly cameraPosition: StoryboardVec3;
  readonly lookAt: StoryboardVec3;
  readonly foldFlat: boolean;
  readonly speaker: string | null;
  readonly lyricCue: string | null;
  readonly castTransforms: readonly StoryboardCastTransform[];
  readonly frames: {
    readonly "16:9": string;
    readonly "9:16": string;
  };
}

export interface Studio404StoryboardJson {
  readonly version: "studio404.storyboard.v1";
  readonly generatedAtIso: string;
  readonly setId: "MAP-404";
  readonly locationId: string;
  readonly songId: string;
  readonly title: string;
  readonly bpm: number;
  readonly durationSec: number;
  readonly lightingPreset: CinemaLightingPresetId;
  readonly directorCastId: string;
  readonly aspectModes: readonly ["16:9", "9:16"];
  readonly resolutions: {
    readonly "16:9": { readonly width: 1280; readonly height: 720 };
    readonly "9:16": { readonly width: 540; readonly height: 960 };
  };
  readonly theatreProject: {
    readonly projectId: "Studio 404 Camera";
    readonly transitionBeats: 1.4;
  };
  readonly cuts: readonly StoryboardCutRecord[];
  readonly flow0e7f077e: {
    readonly target: "flow-0e7f077e";
    readonly pipeline: "previs-to-fmv";
    readonly zoneId: string;
    readonly lightingPreset: CinemaLightingPresetId;
    readonly directorPresetId: V8DirectorPresetId;
    readonly directorEyeHeightM: number;
    readonly setStageMarker: V8SetStageMarker | null;
    readonly castRoster: readonly string[];
    readonly shotCount: number;
    readonly shots: readonly {
      readonly shotId: string;
      readonly startSec: number;
      readonly durationSec: number;
      readonly zoneId: string;
      readonly lensFovDeg: number;
      readonly cameraRigMode: CinemaCameraRigMode;
      readonly castScaleMode?: "auto" | "1x" | "2.5x";
      readonly shotPreset: CinemaShotPreset;
      readonly plates: { readonly "16:9": string; readonly "9:16": string };
    }[];
  };
  readonly effectcraft: {
    readonly target: "effectcraft";
    readonly fps: 24;
    readonly compWidth: 1920;
    readonly compHeight: 1080;
    readonly totalFrames: number;
    readonly markers: readonly {
      readonly frame: number;
      readonly comment: string;
      readonly shotPreset: CinemaShotPreset;
      readonly asset: string;
    }[];
  };
  readonly hyperframes: {
    readonly target: "hyperframes";
    readonly fps: 24;
    readonly compositions: {
      readonly "16:9": { readonly width: 1280; readonly height: 720 };
      readonly "9:16": { readonly width: 540; readonly height: 960 };
    };
    readonly timeline: readonly {
      readonly shotId: string;
      readonly fromSec: number;
      readonly toSec: number;
      readonly widescreenAsset: string;
      readonly verticalAsset: string;
      readonly caption: string | null;
      readonly speaker: string | null;
    }[];
  };
}

export interface CapturedStoryboardFrame {
  readonly shotId: string;
  readonly stepLabel: string;
  readonly aspect: StoryboardAspect;
  readonly width: number;
  readonly height: number;
  readonly fileName: string;
  readonly byteLength: number;
  readonly dataUrl: string;
}

export interface StoryboardPackResult {
  readonly storyboard: Studio404StoryboardJson;
  readonly frames: readonly CapturedStoryboardFrame[];
  readonly totalBytes: number;
}

export interface CapturedRenderPose {
  readonly dataUrl: string;
  readonly byteLength: number;
  readonly cameraPosition: StoryboardVec3;
  readonly lookAt: StoryboardVec3;
  readonly fovDeg: number;
  readonly foldFlat: boolean;
}

export interface StoryboardRuntimeBridge {
  setHideHud?: (hidden: boolean) => void;
  stepFixed?: (seconds: number) => number;
  setPausedForCapture?: (paused: boolean) => void;
  captureFrame?: (width: number, height: number) => Promise<CapturedRenderPose>;
}

export const storyboardRuntimeBridge: StoryboardRuntimeBridge = {};

declare global {
  interface Window {
    __LAST_STORYBOARD_PACK__?: StoryboardPackResult;
  }
}

export const ASPECT_DIMENSIONS = {
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 540, height: 960 },
} as const;

const round3 = (n: number): number => Number((Number.isFinite(n) ? n : 0).toFixed(3));

export function snapshotCastTransforms(state: PlayStudioState): StoryboardCastTransform[] {
  const entries = [
    {
      castId: state.leader.castId,
      x: state.leader.x,
      y: state.leader.y,
      z: state.leader.z,
      yawRad: state.leader.facingYaw,
      speed: state.leader.speed,
      state: state.phase === "Performing" ? "PerformScene" : state.leader.speed > 0.1 ? "WalkToMark" : "IdleOnSet",
      isLeader: true,
    },
    ...state.actors.map((actor) => ({
      castId: actor.castId,
      x: actor.x,
      y: actor.y,
      z: actor.z,
      yawRad: actor.facingYaw,
      speed: actor.speed,
      state: actor.actorState,
      isLeader: false,
    })),
  ];

  return entries.map((entry) => {
    const manifest = getCastCharacter(entry.castId);
    return {
      castId: entry.castId,
      displayName: manifest?.displayName ?? entry.castId,
      role: manifest?.role ?? "Moppet",
      color: manifest?.color ?? "#D9A75C",
      heightDu: manifest?.heightDu ?? 100,
      x: round3(entry.x),
      y: round3(entry.y),
      z: round3(entry.z),
      yawRad: round3(entry.yawRad),
      speed: round3(entry.speed),
      state: entry.state,
      isLeader: entry.isLeader,
    };
  });
}

function findCaptionAtTime(
  captions: ReturnType<typeof captionsFor>,
  timeSec: number,
  fallbackSpeaker: string | null,
): { speaker: string | null; lyricCue: string | null } {
  const active = captions.find((c) => timeSec >= c.start - 0.15 && timeSec <= c.end + 0.25);
  if (active) {
    return { speaker: active.who || fallbackSpeaker, lyricCue: active.text };
  }
  const upcoming = captions.find((c) => c.start >= timeSec) ?? captions[0];
  if (upcoming) {
    return { speaker: upcoming.who || fallbackSpeaker, lyricCue: upcoming.text };
  }
  return { speaker: fallbackSpeaker, lyricCue: null };
}

export function buildStoryboardJson(params: {
  readonly state: PlayStudioState;
  readonly piece: Piece;
  readonly cuts: readonly StoryboardCutRecord[];
  readonly generatedAtIso?: string;
}): Studio404StoryboardJson {
  const { state, piece, cuts } = params;
  const generatedAtIso = params.generatedAtIso ?? new Date().toISOString();
  const durationSec = round3(
    Math.max(pieceSeconds(piece), cuts.reduce((acc, c) => Math.max(acc, c.timestampSec + c.durationSec), 0)),
  );
  const castRoster = [state.leader.castId, ...state.actors.map((a) => a.castId)];
  const directorRig = getV8DirectorSnapshot();
  const zoneId = getV8ZoneIdForWorld(state.locationId) ?? state.activeSpaceId ?? state.locationId;

  return {
    version: "studio404.storyboard.v1",
    generatedAtIso,
    setId: "MAP-404",
    locationId: state.locationId,
    songId: state.activeSongId,
    title: piece.title || state.activeSongId,
    bpm: piece.bpm || 108,
    durationSec,
    lightingPreset: state.cinemaLightingPreset,
    directorCastId: state.leader.castId,
    aspectModes: ["16:9", "9:16"],
    resolutions: {
      "16:9": ASPECT_DIMENSIONS["16:9"],
      "9:16": ASPECT_DIMENSIONS["9:16"],
    },
    theatreProject: {
      projectId: "Studio 404 Camera",
      transitionBeats: 1.4,
    },
    cuts,
    flow0e7f077e: {
      target: "flow-0e7f077e",
      pipeline: "previs-to-fmv",
      zoneId,
      lightingPreset: state.cinemaLightingPreset,
      directorPresetId: directorRig.presetId,
      directorEyeHeightM: directorRig.preset.eyeHeightM,
      setStageMarker: directorRig.marker,
      castRoster,
      shotCount: cuts.length,
      shots: cuts.map((cut) => ({
        shotId: cut.shotId,
        startSec: cut.timestampSec,
        durationSec: cut.durationSec,
        zoneId,
        lensFovDeg: cut.fovDeg,
        cameraRigMode: cut.cameraRigMode,
        castScaleMode: cut.castScaleMode,
        shotPreset: cut.shotPreset,
        plates: cut.frames,
      })),
    },
    effectcraft: {
      target: "effectcraft",
      fps: 24,
      compWidth: 1920,
      compHeight: 1080,
      totalFrames: Math.max(1, Math.round(durationSec * 24)),
      markers: cuts.map((cut) => ({
        frame: Math.round(cut.timestampSec * 24),
        comment: `${cut.stepLabel}${cut.lyricCue ? ` — ${cut.lyricCue}` : ""}`,
        shotPreset: cut.shotPreset,
        asset: cut.frames["16:9"],
      })),
    },
    hyperframes: {
      target: "hyperframes",
      fps: 24,
      compositions: {
        "16:9": ASPECT_DIMENSIONS["16:9"],
        "9:16": ASPECT_DIMENSIONS["9:16"],
      },
      timeline: cuts.map((cut) => ({
        shotId: cut.shotId,
        fromSec: cut.timestampSec,
        toSec: round3(cut.timestampSec + cut.durationSec),
        widescreenAsset: cut.frames["16:9"],
        verticalAsset: cut.frames["9:16"],
        caption: cut.lyricCue,
        speaker: cut.speaker,
      })),
    },
  };
}

interface ShotBeatRecipe {
  readonly shotId: string;
  readonly stepLabel: string;
  readonly advanceSec: number;
  readonly durationSec: number;
  readonly cameraRigMode: CinemaCameraRigMode;
  readonly castScaleMode?: "auto" | "1x" | "2.5x";
  readonly shotPreset: CinemaShotPreset;
  readonly prevPreset: CinemaShotPreset;
  readonly startSong?: boolean;
}

const SHOT_RECIPES: readonly ShotBeatRecipe[] = [
  {
    shotId: "shot-01",
    stepLabel: "1. Block",
    advanceSec: 0.25,
    durationSec: 1.5,
    cameraRigMode: "director-follow",
    prevPreset: "wide",
    shotPreset: "wide",
  },
  {
    shotId: "shot-02",
    stepLabel: "2. Perform",
    advanceSec: 1.4,
    durationSec: 1.8,
    cameraRigMode: "moppet-eye",
    prevPreset: "wide",
    shotPreset: "two-shot",
    startSong: true,
  },
  {
    shotId: "shot-03",
    stepLabel: "3. Chorus",
    advanceSec: 1.8,
    durationSec: 1.6,
    cameraRigMode: "cinema-dolly",
    prevPreset: "two-shot",
    shotPreset: "closeup",
  },
  {
    shotId: "shot-04",
    stepLabel: "4. Finale",
    advanceSec: 1.6,
    durationSec: 2.0,
    cameraRigMode: "tabletop-overview",
    prevPreset: "closeup",
    shotPreset: "low-angle",
  },
];

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(",");
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}

const nextAnimationFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

export async function captureStoryboardPack(options?: {
  readonly triggerDownloads?: boolean;
}): Promise<StoryboardPackResult> {
  const bridge = storyboardRuntimeBridge;
  if (!bridge.captureFrame || !bridge.stepFixed || !bridge.setPausedForCapture) {
    throw new Error("Storyboard capture bridge is not initialized on PlayStageCanvas.");
  }

  const prevState = playStudioController.getState();
  const prevRigMode = prevState.cameraRigMode;
  const prevRehearsing = prevState.rehearsingSong;
  const prevLighting = prevState.cinemaLightingPreset;
  const prevLeaderCast = prevState.leader.castId;
  const prevSongId = prevState.activeSongId;
  const prevLocationId = prevState.locationId;
  const piece = moppetStore.getState().piece;
  const captions = captionsFor(piece);
  const secPerBeat = beatSeconds(piece);

  const capturedFrames: CapturedStoryboardFrame[] = [];
  const cuts: StoryboardCutRecord[] = [];
  let elapsedStorySec = 0;

  bridge.setHideHud?.(true);
  bridge.setPausedForCapture(true);
  // Lock deterministic starting block position on MAP-404 while preserving chosen lighting/song/cast.
  playStudioController.reset("s404-habitat-map", prevSongId);
  playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: prevLighting });
  if (prevLeaderCast !== "tabby") {
    playStudioController.dispatch({ type: "selectLeader", castId: prevLeaderCast });
  }
  await nextAnimationFrame();

  try {
    for (let i = 0; i < SHOT_RECIPES.length; i++) {
      const recipe = SHOT_RECIPES[i]!;
      if (recipe.startSong && !playStudioController.getState().rehearsingSong) {
        playStudioController.dispatch({ type: "startStagePerformance" });
      }
      playStudioController.dispatch({ type: "setCameraRigMode", mode: recipe.cameraRigMode });
      bridge.stepFixed(recipe.advanceSec);

      const curState = playStudioController.getState();
      const timestampSec = round3(elapsedStorySec);
      const beatVal = round3(Math.max(0, (curState.simTimeSec - LEAD_IN) / secPerBeat));
      const beatDur = round3(recipe.durationSec / secPerBeat);

      const frame16 = await bridge.captureFrame(
        ASPECT_DIMENSIONS["16:9"].width,
        ASPECT_DIMENSIONS["16:9"].height,
      );
      const frame9 = await bridge.captureFrame(
        ASPECT_DIMENSIONS["9:16"].width,
        ASPECT_DIMENSIONS["9:16"].height,
      );

      const file16 = `${recipe.shotId}-16x9.png`;
      const file9 = `${recipe.shotId}-9x16.png`;

      capturedFrames.push(
        {
          shotId: recipe.shotId,
          stepLabel: recipe.stepLabel,
          aspect: "16:9",
          width: ASPECT_DIMENSIONS["16:9"].width,
          height: ASPECT_DIMENSIONS["16:9"].height,
          fileName: file16,
          byteLength: frame16.byteLength,
          dataUrl: frame16.dataUrl,
        },
        {
          shotId: recipe.shotId,
          stepLabel: recipe.stepLabel,
          aspect: "9:16",
          width: ASPECT_DIMENSIONS["9:16"].width,
          height: ASPECT_DIMENSIONS["9:16"].height,
          fileName: file9,
          byteLength: frame9.byteLength,
          dataUrl: frame9.dataUrl,
        },
      );

      const theatreRaw = cameraTransition(
        recipe.prevPreset,
        recipe.shotPreset,
        curState.soloSubject,
        1.4,
      );
      const theatreLook: StoryboardTheatreLook = {
        zoom: round3(theatreRaw.zoom ?? 1),
        focusYNorm: round3(theatreRaw.focusYNorm ?? 0),
        depthHaze: round3(theatreRaw.depthHaze ?? 0.18),
        vignette: round3(theatreRaw.vignette ?? 0.24),
      };
      const caption = findCaptionAtTime(captions, timestampSec, curState.leader.castId);

      cuts.push({
        shotId: recipe.shotId,
        stepLabel: recipe.stepLabel,
        timestampSec,
        durationSec: recipe.durationSec,
        beat: beatVal,
        beatDuration: beatDur,
        cameraRigMode: recipe.cameraRigMode,
        castScaleMode: curState.castScaleMode,
        shotPreset: recipe.shotPreset,
        theatreLook,
        lightingPreset: curState.cinemaLightingPreset,
        fovDeg: round3(frame16.fovDeg),
        cameraPosition: {
          x: round3(frame16.cameraPosition.x),
          y: round3(frame16.cameraPosition.y),
          z: round3(frame16.cameraPosition.z),
        },
        lookAt: {
          x: round3(frame16.lookAt.x),
          y: round3(frame16.lookAt.y),
          z: round3(frame16.lookAt.z),
        },
        foldFlat: frame16.foldFlat,
        speaker: caption.speaker,
        lyricCue: caption.lyricCue,
        castTransforms: snapshotCastTransforms(curState),
        frames: { "16:9": file16, "9:16": file9 },
      });

      elapsedStorySec += recipe.durationSec;
    }

    const finalState = playStudioController.getState();
    const storyboard = buildStoryboardJson({
      state: finalState,
      piece,
      cuts,
    });
    const totalBytes = capturedFrames.reduce((sum, f) => sum + f.byteLength, 0);
    const result: StoryboardPackResult = {
      storyboard,
      frames: capturedFrames,
      totalBytes,
    };

    if (typeof window !== "undefined") {
      window.__LAST_STORYBOARD_PACK__ = result;
    }

    if (options?.triggerDownloads !== false) {
      const jsonBlob = new Blob([`${JSON.stringify(storyboard, null, 2)}\n`], {
        type: "application/json",
      });
      triggerBlobDownload(jsonBlob, `${storyboard.songId}-storyboard.json`);
      for (const frame of capturedFrames) {
        triggerBlobDownload(dataUrlToBlob(frame.dataUrl), `${storyboard.songId}-${frame.fileName}`);
      }
    }

    return result;
  } finally {
    if (prevLocationId !== "s404-habitat-map") {
      playStudioController.dispatch({ type: "travelToLocation", locationId: prevLocationId });
    }
    playStudioController.dispatch({ type: "setCameraRigMode", mode: prevRigMode });
    if (!prevRehearsing && playStudioController.getState().rehearsingSong) {
      playStudioController.dispatch({ type: "stopStagePerformance" });
    }
    bridge.setPausedForCapture(false);
    bridge.setHideHud?.(false);
  }
}
