/**
 * Full-Viewport `?play` 3D Film-Design Studio Surface (`S-24` / `S-30` / `D-18` / `D-19`).
 *
 * Subscribes ONLY to `playStudioController`'s throttled ~10 Hz HUD snapshot so 60 Hz WebGPU
 * movement never re-renders React. Provides the Slim Film-Scout Console Bar (`D-18`), Leader
 * Switcher, Hardware WebGPU Adapter Badge & Preflight Gate (`S-30`/`S-32`), Song & Collapsible
 * Sheet Drawer (`Q-15`), Interactive Blueprint Radar Map (`M`), Mobile Touch Thumbstick, and
 * 1-click handoff into the **Stage Editor** for subtitled 1080p MP4 export (`D-19`).
 */
import { useEffect, useState } from "react";
import { isEnsembleSong } from "../choir/songCasting.ts";
import { PlayStageCanvas } from "../play/PlayStageCanvas.tsx";
import { playStudioController } from "../play/playStudioController.ts";
import {
  getDirectorChoicesForShow,
  getLocationsForShow,
  getSongsForShow,
} from "../play/playStudioSimulation.ts";
import type { PlayHudSnapshot, StageFormationKind, StageShotPreset } from "../play/playStudioTypes.ts";
import { getMapLocation } from "../stage/mapLocations.ts";
import { isStageWorldId, type StageWorldId } from "../stage/stageWorlds.ts";
import { resolveFarmZoneAt } from "../stage/worlds/winterFarmWalkField.ts";
import {
  Farm16ZonesPanel,
  MobileVirtualThumbstick,
  PlayZoneRadarSvg,
  Studio404MasterSpacesPanel,
} from "./PlayMapRadarAndThumbstick.tsx";
import { triggerSakugaDownbeat, triggerSakugaStageSlam } from "./sakuga/sakugaCore.ts";
import { ResponsiveSheetMusic } from "./studio/ResponsiveSheetMusic.tsx";
import {
  CAMERA_RIG_OPTIONS,
  CINEMA_PRESET_OPTIONS,
  StudioLearningDrawer,
} from "./studio/StudioLearningDrawer.tsx";

const LEADER_FALLBACK = "tabby";

function playPaperFoldRustle(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const durationSec = 0.19;
    const bufferSize = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.25;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1600, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2600, ctx.currentTime + durationSec);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    src.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

export function PlayStudioPage() {
  const [hud, setHud] = useState<PlayHudSnapshot>(() => playStudioController.getHudSnapshot());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [learningDrawerOpen, setLearningDrawerOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qWorld = params.get("world");
    if (isStageWorldId(qWorld)) {
      playStudioController.dispatch({ type: "travelToLocation", locationId: qWorld });
    }
    const qStage = params.get("stage");
    if (qStage) {
      playStudioController.dispatch({ type: "activateSavedStage", stageId: qStage });
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.repeat) return;
      if (e.code === "KeyL") {
        setLearningDrawerOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const unsubscribe = playStudioController.subscribeHud(setHud);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unsubscribe();
    };
  }, []);

  const loc = getMapLocation(hud.locationId);
  const showLocations = getLocationsForShow(hud.showId);
  const directorChoices = getDirectorChoicesForShow(hud.showId);
  const showSongs = getSongsForShow(hud.showId);
  const gpu = hud.gpuStatus;
  const isFarmFamily = hud.showId === "macdonald-farm";
  const isStudio404Family = !isFarmFamily;
  const activeFarmZone =
    hud.locationId === "winter-farm" ? resolveFarmZoneAt(hud.leaderX, hud.leaderZ) : null;
  const selectedModule = hud.movableModules.find((m) => m.id === hud.selectedModuleId) ?? null;

  return (
    <div
      data-testid="play-studio-page"
      className="relative h-screen w-screen overflow-hidden bg-[#100b0e] text-[#F4EFE6] select-none touch-none"
    >
      <PlayStageCanvas />

      {/* Only surface a renderer overlay if initialization actually throws */}
      {gpu?.ok === false && (
        <div
          data-testid="renderer-error-banner"
          className="absolute inset-0 z-50 flex items-center justify-center bg-[#100b0e]/95 p-6"
        >
          <div className="max-w-lg rounded-xl border border-[#D9A75C]/60 bg-[#181412] p-6 shadow-2xl">
            <div className="text-xs font-bold tracking-wider text-[#F6D38E] uppercase">
              Studio 404 · Stage Renderer Error
            </div>
            <p className="mt-2 text-sm text-[#D8CFC2]">
              {gpu.reason ?? "Three.js WebGL2 renderer initialization failed."}
            </p>
          </div>
        </div>
      )}

      {/* Top Edge Strip: Location + Quick Map + Time-of-Day Presets (left/center) & Bookmarks + Learn/Debug + GPU + Editor (right) */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 z-30 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-[#3B362E] bg-[#141210]/90 px-2.5 py-1.5 backdrop-blur-sm">
          <span className="size-2 shrink-0 rounded-full bg-[#6BFF9C]" />
          <span
            data-testid="active-space-badge"
            className="text-[11px] font-bold tracking-wider text-[#D9A75C]"
          >
            {isStudio404Family && hud.activeSpaceId
              ? hud.activeSpaceId
              : activeFarmZone
                ? activeFarmZone.id
                : loc.zoneCode}
          </span>
          <span className="max-w-[30vw] truncate text-xs font-semibold text-[#F4EFE6] sm:max-w-none">
            {isStudio404Family && hud.activeSpaceName
              ? hud.activeSpaceName
              : activeFarmZone
                ? activeFarmZone.name
                : loc.world.shortLabel}
          </span>
          <div
            data-testid="quick-map-switcher"
            className="flex items-center gap-0.5 rounded-md border border-[#2F2A24] bg-[#100E0C] p-0.5"
            role="group"
            aria-label="Show Switcher"
          >
            <button
              type="button"
              data-testid="quick-map-studio404"
              aria-pressed={isStudio404Family}
              onClick={() => playStudioController.dispatch({ type: "switchShow", showId: "studio-404" })}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                isStudio404Family
                  ? "bg-[#2B2216] text-[#FFE099]"
                  : "text-[#9E9587] hover:text-[#F4EFE6]"
              }`}
            >
              Studio 404 · Moppets &amp; Misfits
            </button>
            <button
              type="button"
              data-testid="quick-map-farm"
              aria-pressed={isFarmFamily}
              onClick={() => playStudioController.dispatch({ type: "switchShow", showId: "macdonald-farm" })}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                isFarmFamily
                  ? "bg-[#133020] text-[#7EF0B1]"
                  : "text-[#9E9587] hover:text-[#F4EFE6]"
              }`}
            >
              Old MacDonald’s Farm
            </button>
          </div>
          <label className="flex items-center gap-1 text-[11px] text-[#B8AFA0]">
            <span className="hidden sm:inline">Dir:</span>
            <select
              data-testid="select-leader-cast"
              aria-label="Select Director Character"
              value={hud.leaderCastId}
              onChange={(e) => {
                playStudioController.dispatch({ type: "selectLeader", castId: e.target.value });
                e.currentTarget.blur();
              }}
              className="rounded border border-[#3B362E] bg-[#1C1916] px-1.5 py-0.5 text-[11px] font-semibold text-[#FFE099] capitalize cursor-pointer"
            >
              {directorChoices.map((cid) => (
                <option key={cid} value={cid}>
                  {cid}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            data-testid="toggle-solo-subject"
            aria-pressed={hud.soloSubject}
            onClick={() => playStudioController.dispatch({ type: "toggleSoloSubject" })}
            title="Toggle Single Hero Subject vs Full Cast"
            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
              hud.soloSubject
                ? "border-[#54D3D9] bg-[#142D30] text-[#9CF2F5]"
                : "border-[#3B362E] bg-[#1C1916] text-[#B8AFA0] hover:text-[#F4EFE6]"
            }`}
          >
            {hud.soloSubject ? "Solo" : "Cast"}
          </button>
          <label className="flex items-center gap-1 text-[11px] text-[#B8AFA0]">
            <span className="hidden sm:inline">Song:</span>
            <select
              data-testid="top-song-selector"
              aria-label="Select Active Show Song"
              value={hud.activeSongId}
              onChange={(e) => {
                playStudioController.dispatch({ type: "setActiveSong", songId: e.target.value });
                e.currentTarget.blur();
              }}
              className="max-w-[9.5rem] truncate rounded border border-[#3B362E] bg-[#1C1916] px-1.5 py-0.5 text-[11px] font-semibold text-[#F4EFE6] cursor-pointer"
            >
              {showSongs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.song.title}
                  {isEnsembleSong({ id: s.id, title: s.song.title, tab: s.tab, stage: s.song.stage })
                    ? " · Ensemble"
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <span className="hidden min-w-[9.5rem] text-right text-[10px] text-[#9E9587] tabular-nums xl:inline">
            ({hud.leaderX.toFixed(1)}, {hud.leaderZ.toFixed(1)}) · {hud.actorsOnMarksCount}/{hud.actorCount} marks
          </span>
        </div>

        {/* Compact Time-of-Day Cinema Lighting Preset Selector (`S-45`) */}
        <div
          data-testid="cinema-lighting-preset-bar"
          role="group"
          aria-label="Time-of-Day Lighting Presets"
          className="pointer-events-auto flex items-center gap-1 rounded-lg border border-[#3B362E] bg-[#141210]/90 px-1.5 py-1 backdrop-blur-sm"
        >
          <span className="hidden px-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase md:inline">
            Light
          </span>
          {CINEMA_PRESET_OPTIONS.map((opt) => {
            const active = hud.cinemaLightingPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`cinema-preset-${opt.id}`}
                aria-pressed={active}
                onClick={() =>
                  playStudioController.dispatch({ type: "setCinemaLightingPreset", preset: opt.id })
                }
                className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-[#D9A75C] bg-[#2B2216] text-[#FFE099]"
                    : "border-transparent bg-[#1A1714]/80 text-[#C8BFB2] hover:border-[#3B362E] hover:text-[#F4EFE6]"
                }`}
              >
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: opt.dotColor }}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Camera Rig Selector (`S-47` — C key) */}
        <div
          data-testid="camera-rig-bar"
          role="group"
          aria-label="Cinema Camera Rig"
          className="pointer-events-auto flex items-center gap-1 rounded-lg border border-[#3B362E] bg-[#141210]/90 px-1.5 py-1 backdrop-blur-sm"
        >
          <span className="hidden px-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase md:inline">
            Cam (C)
          </span>
          {CAMERA_RIG_OPTIONS.map((opt) => {
            const active = hud.cameraRigMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`cam-rig-${opt.id}`}
                aria-pressed={active}
                onClick={() =>
                  playStudioController.dispatch({ type: "setCameraRigMode", mode: opt.id })
                }
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                    : "border-transparent bg-[#1A1714]/80 text-[#C8BFB2] hover:border-[#3B362E] hover:text-[#F4EFE6]"
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
          {isStudio404Family && (
            <>
              <button
                type="button"
                data-testid="btn-full-map-tour"
                aria-pressed={hud.fullMapTourEnabled}
                onClick={() => playStudioController.dispatch({ type: "toggleFullMapTour" })}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  hud.fullMapTourEnabled
                    ? "border-[#6BFF9C] bg-[#133020] text-[#6BFF9C]"
                    : "border-[#3B362E] bg-[#1A1714]/80 text-[#FFE099] hover:border-[#6BFF9C]/60"
                }`}
              >
                Tour
              </button>
              <button
                type="button"
                data-testid="btn-popup-fold"
                onClick={() => {
                  playPaperFoldRustle();
                  playStudioController.dispatch({ type: "triggerPopUpFold" });
                }}
                title="Trigger xikhar/papercraft hinged pop-up unfold"
                className="rounded-md border border-[#D9A75C]/60 bg-[#241D14]/90 px-2 py-0.5 text-[11px] font-semibold text-[#FFE099] hover:border-[#FFE099] cursor-pointer"
              >
                Pop-Up Fold
              </button>
            </>
          )}
        </div>

        <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
          {hud.savedStagesForLocation.map((stg) => {
            const isAct = hud.activeStage?.id === stg.id;
            return (
              <button
                key={stg.id}
                type="button"
                data-testid={`saved-stage-bookmark-${stg.id}`}
                onClick={() => playStudioController.dispatch({ type: "activateSavedStage", stageId: stg.id })}
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                  isAct
                    ? "border-[#6BFF9C] bg-[#133020] text-[#6BFF9C]"
                    : "border-[#3B362E] bg-[#181512]/90 text-[#FFE099] hover:border-[#D9A75C]"
                }`}
              >
                {stg.label}
              </button>
            );
          })}
          <button
            type="button"
            data-testid="btn-toggle-learning-drawer"
            aria-expanded={learningDrawerOpen}
            onClick={() => {
              if (hud.phase === "MapOverview") {
                playStudioController.dispatch({ type: "toggleMapOverview" });
              }
              setLearningDrawerOpen((v) => !v);
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              learningDrawerOpen || hud.cinemaDebugMode !== "normal" || hud.colliderDebugVisible || hud.materialDebugMode !== "normal"
                ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                : "border-[#3B362E] bg-[#181512]/90 text-[#FFE099] hover:border-[#D9A75C]"
            }`}
          >
            {(hud.cinemaDebugMode !== "normal" || hud.colliderDebugVisible || hud.materialDebugMode !== "normal") && (
              <span className="size-1.5 shrink-0 rounded-full bg-[#62F7FF]" />
            )}
            <span>Learn &amp; Debug (L)</span>
          </button>
          <span
            data-testid="play-webgpu-badge"
            className="max-w-[44vw] truncate rounded-lg border border-[#2C3F36] bg-[#101C16]/90 px-2.5 py-1.5 text-[11px] font-semibold text-[#7EF0B1] sm:max-w-none"
          >
            {gpu?.label ?? "Initializing…"}
          </span>
          <a
            href={`/?editor=1&world=${encodeURIComponent(hud.locationId)}${hud.activeStage ? `&stage=${encodeURIComponent(hud.activeStage.id)}` : ""}`}
            data-testid="play-to-stage-editor-link"
            onClick={() => playStudioController.saveMovableSetBeforeEditorHandoff()}
            className="rounded-lg border border-[#D9A75C]/60 bg-[#241D14]/90 px-2.5 py-1.5 text-xs font-semibold text-[#FFE099] no-underline hover:bg-[#33281B]"
          >
            Stage Editor
          </a>
        </div>
      </div>

      {/* Collapsible Pillar 3, Movable Set & Pillar 4 Learning & Debug Drawer (`S-45` / `S-44` / `S-46`) */}
      <StudioLearningDrawer
        open={learningDrawerOpen && hud.phase !== "MapOverview"}
        onClose={() => setLearningDrawerOpen(false)}
        preset={hud.cinemaLightingPreset}
        debugMode={hud.cinemaDebugMode}
        telemetry={hud.cinemaTelemetry}
        onSelectPreset={(preset) =>
          playStudioController.dispatch({ type: "setCinemaLightingPreset", preset })
        }
        onSelectDebugMode={(mode) =>
          playStudioController.dispatch({ type: "setCinemaDebugMode", mode })
        }
        moveSetMode={hud.moveSetMode}
        colliderDebugVisible={hud.colliderDebugVisible}
        movableModuleCount={hud.movableModules.length}
        onToggleMoveSetMode={() => playStudioController.dispatch({ type: "toggleMoveSetMode" })}
        onToggleColliderDebug={() => playStudioController.dispatch({ type: "toggleColliderDebug" })}
        roughOverlayEnabled={hud.roughOverlayEnabled}
        pomEnabled={hud.pomEnabled}
        pomDepth={hud.pomDepth}
        hazeIntensity={hud.hazeIntensity}
        godRayIntensity={hud.godRayIntensity}
        smokeIntensity={hud.smokeIntensity}
        materialDebugMode={hud.materialDebugMode}
        materialsTelemetry={hud.materialsTelemetry}
        onSetRoughOverlayEnabled={(enabled) =>
          playStudioController.dispatch({ type: "setRoughOverlayEnabled", enabled })
        }
        onSetPomEnabled={(enabled) =>
          playStudioController.dispatch({ type: "setPomEnabled", enabled })
        }
        onSetPomDepth={(depth) =>
          playStudioController.dispatch({ type: "setPomDepth", depth })
        }
        onSetHazeIntensity={(intensity) =>
          playStudioController.dispatch({ type: "setHazeIntensity", intensity })
        }
        onSetGodRayIntensity={(intensity) =>
          playStudioController.dispatch({ type: "setGodRayIntensity", intensity })
        }
        onSetSmokeIntensity={(intensity) =>
          playStudioController.dispatch({ type: "setSmokeIntensity", intensity })
        }
        onSetMaterialDebugMode={(mode) =>
          playStudioController.dispatch({ type: "setMaterialDebugMode", mode })
        }
        cameraRigMode={hud.cameraRigMode}
        postEnabled={hud.postEnabled}
        bloomIntensity={hud.bloomIntensity}
        dofEnabled={hud.dofEnabled}
        dofStrength={hud.dofStrength}
        cinemaPostTelemetry={hud.cinemaPostTelemetry}
        onSelectCameraRigMode={(mode) =>
          playStudioController.dispatch({ type: "setCameraRigMode", mode })
        }
        onSetPostEnabled={(enabled) =>
          playStudioController.dispatch({ type: "setPostEnabled", enabled })
        }
        onSetBloomIntensity={(intensity) =>
          playStudioController.dispatch({ type: "setBloomIntensity", intensity })
        }
        onSetDofEnabled={(enabled) =>
          playStudioController.dispatch({ type: "setDofEnabled", enabled })
        }
        onSetDofStrength={(strength) =>
          playStudioController.dispatch({ type: "setDofStrength", strength })
        }
        duMaquetteVisible={hud.duMaquetteVisible}
        duFitDebugVisible={hud.duFitDebugVisible}
        duMaquetteTelemetry={hud.duMaquetteTelemetry}
        onSetDuMaquetteVisible={(visible) =>
          playStudioController.dispatch({ type: "setDuMaquetteVisible", visible })
        }
        onSetDuFitDebugVisible={(visible) =>
          playStudioController.dispatch({ type: "setDuFitDebugVisible", visible })
        }
        filmMaskDebugMode={hud.filmMaskDebugMode}
        filmMaskChromaMode={hud.filmMaskChromaMode}
        filmMaskSocketGlow={hud.filmMaskSocketGlow}
        filmMaskChromaDespill={hud.filmMaskChromaDespill}
        filmMaskTelemetry={hud.filmMaskTelemetry}
        onSetFilmMaskDebugMode={(mode) =>
          playStudioController.dispatch({ type: "setFilmMaskDebugMode", mode })
        }
        onSetFilmMaskChromaMode={(mode) =>
          playStudioController.dispatch({ type: "setFilmMaskChromaMode", mode })
        }
        onSetFilmMaskSocketGlow={(glow) =>
          playStudioController.dispatch({ type: "setFilmMaskSocketGlow", glow })
        }
        onSetFilmMaskChromaDespill={(despill) =>
          playStudioController.dispatch({ type: "setFilmMaskChromaDespill", despill })
        }
        onTriggerPopUpFold={() => {
          playPaperFoldRustle();
          playStudioController.dispatch({ type: "triggerPopUpFold" });
        }}
      />

      {/* Collapsible Live Sheet Music Stand (`Q-15` / `S-30` Req 4) */}
      {sheetOpen && hud.activeStage && (
        <div
          data-testid="play-sheet-drawer"
          className="pointer-events-auto absolute top-14 left-2.5 z-30 max-h-[42vh] w-[min(94vw,38rem)] overflow-y-auto rounded-xl border border-[#3B362E] bg-[#141210]/95 p-2 shadow-2xl backdrop-blur-md"
        >
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-[#FFE099]">Live Stage Score</span>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="rounded border border-[#3B362E] px-2 py-0.5 text-[11px] text-[#C8BFB2] cursor-pointer"
            >
              Close
            </button>
          </div>
          <ResponsiveSheetMusic />
        </div>
      )}

      {/* Contextual Stage Placement Inspector Bar (`PlacePerformanceArea`) */}
      {hud.phase === "PlacePerformanceArea" && hud.placementDraft && (
        <div
          data-testid="stage-placement-controls"
          className="pointer-events-auto absolute bottom-24 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#D9A75C]/70 bg-[#171411]/95 px-3 py-2 shadow-2xl"
        >
          <span className={`text-xs font-semibold ${hud.placementDraft.valid ? "text-[#6BFF9C]" : "text-[#FF9B42]"}`}>
            {hud.placementDraft.valid ? "Spot Clear" : hud.placementDraft.invalidReason ?? "Blocked"}
          </span>
          <button
            type="button"
            data-testid="draft-rotate-left"
            onClick={() => playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: -0.25 })}
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] cursor-pointer"
            title="Rotate Stage Left ([)"
          >
            ⟲
          </button>
          <button
            type="button"
            data-testid="draft-rotate-right"
            onClick={() => playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: 0.25 })}
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] cursor-pointer"
            title="Rotate Stage Right (])"
          >
            ⟳
          </button>
          <button
            type="button"
            data-testid="draft-radius-down"
            onClick={() =>
              playStudioController.dispatch({
                type: "adjustStageDraft",
                radius: (hud.placementDraft?.radius ?? 1.9) - 0.2,
              })
            }
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] cursor-pointer"
            title="Smaller Stage Ring"
          >
            R-
          </button>
          <button
            type="button"
            data-testid="draft-radius-up"
            onClick={() =>
              playStudioController.dispatch({
                type: "adjustStageDraft",
                radius: (hud.placementDraft?.radius ?? 1.9) + 0.2,
              })
            }
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] cursor-pointer"
            title="Wider Stage Ring"
          >
            R+
          </button>
          {(["solo", "quartet", "chorus"] as StageFormationKind[]).map((fk) => (
            <button
              key={fk}
              type="button"
              onClick={() => playStudioController.dispatch({ type: "adjustStageDraft", formationKind: fk })}
              className={`rounded border px-2 py-1 text-[11px] font-medium capitalize cursor-pointer ${
                hud.placementDraft?.formationKind === fk
                  ? "border-[#D9A75C] bg-[#2D2316] text-[#FFE099]"
                  : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
              }`}
            >
              {fk}
            </button>
          ))}
          {(["wide", "medium", "closeup"] as StageShotPreset[]).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => playStudioController.dispatch({ type: "adjustStageDraft", shotPreset: sp })}
              className={`rounded border px-2 py-1 text-[11px] font-medium capitalize cursor-pointer ${
                hud.placementDraft?.shotPreset === sp
                  ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                  : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
              }`}
            >
              {sp}
            </button>
          ))}
          <button
            type="button"
            disabled={!hud.placementDraft.valid}
            data-testid="confirm-place-stage-btn"
            onClick={(e) => {
              triggerSakugaStageSlam(e.currentTarget);
              playStudioController.dispatch({ type: "confirmPlaceStage" });
            }}
            className="rounded-md border border-[#6BFF9C] bg-[#133020] px-2.5 py-1 text-xs font-semibold text-[#6BFF9C] disabled:opacity-40 cursor-pointer"
          >
            Set Marks Here
          </button>
          <button
            type="button"
            disabled={!hud.placementDraft.valid}
            data-testid="confirm-open-stage-editor-btn"
            onClick={() => playStudioController.dispatch({ type: "confirmPlaceStage", openEditor: true })}
            className="rounded-md border border-[#D9A75C] bg-[#332614] px-2.5 py-1 text-xs font-semibold text-[#FFE099] disabled:opacity-40 cursor-pointer"
          >
            Capture &amp; Open in Stage Editor
          </button>
          <button
            type="button"
            onClick={() => playStudioController.dispatch({ type: "cancelPlaceStage" })}
            className="rounded-md border border-[#3B362E] bg-[#12100E] px-2 py-1 text-xs text-[#B8AFA0] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Active Placed Stage Controls: Shot Switcher, Song Picker, Play/Stop, Score, Open Editor, Strike */}
      {hud.activeStage && hud.phase !== "PlacePerformanceArea" && !hud.moveSetMode && (
        <div
          data-testid="active-stage-banner"
          className="pointer-events-auto absolute bottom-24 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#D9A75C]/60 bg-[#171411]/92 px-3 py-1.5"
        >
          <span className="text-xs font-semibold text-[#FFE099]">{hud.activeStage.label}</span>
          {(["wide", "medium", "closeup"] as StageShotPreset[]).map((sp) => (
            <button
              key={sp}
              type="button"
              data-testid={`active-stage-shot-${sp}`}
              onClick={() => playStudioController.dispatch({ type: "setActiveStageShot", shotPreset: sp })}
              className={`rounded border px-2 py-0.5 text-[11px] font-medium capitalize cursor-pointer ${
                hud.activeStage?.shotPreset === sp
                  ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                  : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
              }`}
            >
              {sp}
            </button>
          ))}
          <select
            data-testid="play-song-selector"
            aria-label="Select Stage Song"
            value={hud.activeSongId}
            onChange={(e) => {
              playStudioController.dispatch({ type: "setActiveSong", songId: e.target.value });
              e.currentTarget.blur();
            }}
            className="max-w-[9.5rem] truncate rounded border border-[#3B362E] bg-[#12100E] px-2 py-0.5 text-[11px] font-medium text-[#F4EFE6] cursor-pointer"
          >
            {showSongs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.song.title}
                {isEnsembleSong({ id: s.id, title: s.song.title, tab: s.tab, stage: s.song.stage })
                  ? " · Ensemble"
                  : ""}
              </option>
            ))}
          </select>
          {isEnsembleSong(hud.activeSongId) && (
            <span
              data-testid="play-ensemble-badge"
              className="rounded border border-[#D9A75C]/70 bg-[#2B2216] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#FFE099] uppercase"
            >
              Ensemble
            </span>
          )}
          <button
            type="button"
            data-testid="btn-rehearse-song"
            onClick={(e) => {
              triggerSakugaDownbeat(e.currentTarget, "#62F7FF");
              playStudioController.dispatch({
                type: hud.rehearsingSong ? "stopStagePerformance" : "startStagePerformance",
              });
            }}
            className={`rounded border px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${
              hud.rehearsingSong
                ? "border-[#FF9B42] bg-[#301D10] text-[#FFBE78]"
                : "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
            }`}
          >
            {hud.rehearsingSong ? "Stop" : "Play"}
          </button>
          <button
            type="button"
            data-testid="btn-toggle-sheet-drawer"
            onClick={() => setSheetOpen((v) => !v)}
            className={`rounded border px-2 py-0.5 text-xs font-medium cursor-pointer ${
              sheetOpen
                ? "border-[#D9A75C] bg-[#2B2216] text-[#FFE099]"
                : "border-[#3B362E] bg-[#141210] text-[#D8CFC2]"
            }`}
          >
            Score
          </button>
          <button
            type="button"
            data-testid="open-active-stage-editor-btn"
            onClick={() => playStudioController.openActiveStageInEditor()}
            className="rounded border border-[#6BFF9C] bg-[#133020] px-2.5 py-0.5 text-xs font-semibold text-[#6BFF9C] cursor-pointer"
          >
            Open Stage Editor
          </button>
          <button
            type="button"
            data-testid="strike-stage-btn"
            onClick={() => playStudioController.dispatch({ type: "strikeActiveStage" })}
            className="rounded border border-[#3B362E] bg-[#141210] px-2 py-0.5 text-xs text-[#E08B73] cursor-pointer"
          >
            Strike
          </button>
          <button
            type="button"
            data-testid="delete-stage-bookmark-btn"
            onClick={() => playStudioController.dispatch({ type: "strikeActiveStage", deleteBookmark: true })}
            className="rounded border border-[#4A2520] bg-[#20110F] px-2 py-0.5 text-xs text-[#FF8E7A] cursor-pointer"
          >
            Delete
          </button>
        </div>
      )}

      {/* Contextual Move Set Inspector Bar (`S-44` — G key / toolbar toggle) */}
      {hud.moveSetMode && hud.phase !== "PlacePerformanceArea" && hud.phase !== "MapOverview" && (
        <div
          data-testid="move-set-controls"
          className="pointer-events-auto absolute bottom-24 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#7EF0B1]/70 bg-[#131815]/95 px-3 py-2 shadow-2xl"
        >
          <span className="text-[11px] font-bold tracking-wider text-[#7EF0B1] uppercase">
            Move Set
          </span>
          <select
            data-testid="move-set-module-select"
            aria-label="Select Movable Set Module"
            value={hud.selectedModuleId ?? ""}
            onChange={(e) => {
              playStudioController.dispatch({
                type: "selectMovableModule",
                moduleId: e.target.value || null,
              });
              e.currentTarget.blur();
            }}
            className="max-w-[12rem] truncate rounded border border-[#2C3F36] bg-[#101C16] px-2 py-1 text-[11px] font-semibold text-[#F4EFE6] cursor-pointer"
          >
            <option value="">
              {hud.movableModules.length > 0 ? "Click floor piece or pick…" : "No movable modules"}
            </option>
            {hud.movableModules.map((mod) => (
              <option key={mod.id} value={mod.id}>
                {mod.label}
              </option>
            ))}
          </select>
          {selectedModule && (
            <span className="hidden text-[10px] text-[#9E9587] tabular-nums sm:inline">
              ({selectedModule.x.toFixed(2)}, {selectedModule.z.toFixed(2)}) · {Math.round((selectedModule.rotY * 180) / Math.PI)}°
            </span>
          )}
          <button
            type="button"
            disabled={!selectedModule}
            data-testid="move-set-rotate-left"
            onClick={() =>
              selectedModule &&
              playStudioController.dispatch({
                type: "rotateMovableModule",
                moduleId: selectedModule.id,
                deltaRad: -(Math.PI / 12),
              })
            }
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] disabled:opacity-40 cursor-pointer"
            title="Rotate Left 15° (Q)"
          >
            ⟲ Q
          </button>
          <button
            type="button"
            disabled={!selectedModule}
            data-testid="move-set-rotate-right"
            onClick={() =>
              selectedModule &&
              playStudioController.dispatch({
                type: "rotateMovableModule",
                moduleId: selectedModule.id,
                deltaRad: Math.PI / 12,
              })
            }
            className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] disabled:opacity-40 cursor-pointer"
            title="Rotate Right 15° (E)"
          >
            ⟳ E
          </button>
          <button
            type="button"
            data-testid="move-set-snap-toggle"
            aria-pressed={hud.movableSnapEnabled}
            onClick={() => playStudioController.dispatch({ type: "toggleMovableSnap" })}
            className={`rounded border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
              hud.movableSnapEnabled
                ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                : "border-[#3B362E] bg-[#12100E] text-[#9E9587]"
            }`}
          >
            Snap: {hud.movableSnapEnabled ? "Grid / 15°" : "Free"}
          </button>
          <button
            type="button"
            data-testid="move-set-save-layout"
            onClick={(e) => {
              triggerSakugaDownbeat(e.currentTarget, "#7EF0B1");
              playStudioController.dispatch({ type: "saveMovableLayout" });
            }}
            className="rounded-md border border-[#6BFF9C] bg-[#133020] px-2.5 py-1 text-xs font-semibold text-[#6BFF9C] cursor-pointer"
          >
            Save Layout
          </button>
          <button
            type="button"
            data-testid="move-set-reset-layout"
            onClick={() => playStudioController.dispatch({ type: "resetMovableLayout" })}
            className="rounded-md border border-[#4A2520] bg-[#20110F] px-2 py-1 text-xs text-[#FF8E7A] cursor-pointer"
          >
            Reset Layout
          </button>
          <button
            type="button"
            data-testid="move-set-done"
            onClick={() => playStudioController.dispatch({ type: "toggleMoveSetMode", enabled: false })}
            className="rounded-md border border-[#3B362E] bg-[#12100E] px-2 py-1 text-xs text-[#B8AFA0] cursor-pointer"
          >
            Done (G)
          </button>
        </div>
      )}

      {/* Mobile Virtual Thumbstick (`< 768px`, pointer-captured & blur-safe) */}
      <MobileVirtualThumbstick />

      {/* Slim Film-Scout Console Bar (`D-18`) */}
      <div
        data-testid="slim-film-scout-bar"
        className="pointer-events-auto absolute bottom-2.5 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#3B362E] bg-[#141210]/92 px-2.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-2xl backdrop-blur-md"
      >
        <button
          type="button"
          data-testid="btn-map-overview"
          onClick={() => playStudioController.dispatch({ type: "toggleMapOverview" })}
          className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
            hud.phase === "MapOverview"
              ? "border-[#62F7FF] bg-[#102833] text-[#62F7FF]"
              : "border-[#3B362E] bg-[#1C1916] text-[#F4EFE6] hover:border-[#D9A75C]"
          }`}
        >
          Map (M)
        </button>

        <button
          type="button"
          data-testid="btn-set-stage"
          onClick={(e) => {
            triggerSakugaStageSlam(e.currentTarget);
            playStudioController.dispatch({
              type: hud.phase === "PlacePerformanceArea" ? "cancelPlaceStage" : "beginPlaceStage",
            });
          }}
          className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
            hud.phase === "PlacePerformanceArea"
              ? "border-[#6BFF9C] bg-[#122D1E] text-[#6BFF9C]"
              : "border-[#D9A75C]/70 bg-[#261E14] text-[#FFE099] hover:border-[#FFE099]"
          }`}
        >
          Set Stage (P)
        </button>

        <button
          type="button"
          data-testid="btn-move-set-mode"
          aria-pressed={hud.moveSetMode}
          onClick={() => playStudioController.dispatch({ type: "toggleMoveSetMode" })}
          className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
            hud.moveSetMode
              ? "border-[#7EF0B1] bg-[#122D1E] text-[#7EF0B1]"
              : "border-[#3B362E] bg-[#1C1916] text-[#F4EFE6] hover:border-[#7EF0B1]"
          }`}
        >
          Move Set (G)
        </button>

        <button
          type="button"
          data-testid="btn-toggle-rig-mode"
          onClick={() => playStudioController.dispatch({ type: "toggleRigMode" })}
          title={hud.scene3dReady ? "Switch Default vs Standard 3D Player" : "Scene 3D setup pending — manual 3D preview toggle"}
          className="min-h-8 rounded-lg border border-[#3B362E] bg-[#1C1916] px-2.5 py-1 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
        >
          {hud.rigMode === "default-simplified" ? "Player: Default (T)" : "Player: 3D (T)"}
        </button>

        <button
          type="button"
          data-testid="btn-toggle-actors-follow"
          onClick={() =>
            playStudioController.dispatch({
              type: hud.followMode === "follow" ? "holdActors" : "rallyActors",
            })
          }
          className="min-h-8 rounded-lg border border-[#3B362E] bg-[#1C1916] px-2.5 py-1 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
        >
          {hud.followMode === "follow" ? "Actors: Follow (F)" : "Actors: Hold (H)"}
        </button>

        <button
          type="button"
          data-testid="btn-cue-actors"
          onClick={(e) => {
            triggerSakugaDownbeat(e.currentTarget, "#7EF0B1");
            playStudioController.dispatch({ type: "triggerActorCue" });
          }}
          className="min-h-8 rounded-lg border border-[#3B362E] bg-[#1C1916] px-2.5 py-1 text-xs font-semibold text-[#7EF0B1] hover:border-[#7EF0B1] cursor-pointer"
        >
          Cue (E)
        </button>

        <span className="hidden pl-1 text-[10px] text-[#9E9587] lg:inline">
          WASD Walk · Drag Orbit · Click Ground/Beacon
        </span>
      </div>

      {/* Interactive Map Overlay (`M`) with Live 2D Blueprint Radar + Zone Warp Directory */}
      {hud.phase === "MapOverview" && (
        <div
          data-testid="interactive-map-overlay"
          className="pointer-events-auto absolute top-24 right-2.5 z-40 max-h-[calc(100vh-11rem)] w-[min(88vw,19.5rem)] overflow-y-auto rounded-xl border border-[#3B362E] bg-[#151310]/92 p-3 shadow-2xl backdrop-blur-md"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold tracking-wider text-[#D9A75C] uppercase">
              {isFarmFamily ? "Old MacDonald’s Farm Map" : "Studio 404 · Moppets & Misfits Map"}
            </span>
            <button
              type="button"
              onClick={() => playStudioController.dispatch({ type: "toggleMapOverview" })}
              className="rounded border border-[#3B362E] px-2 py-0.5 text-[10px] text-[#C8BFB2] cursor-pointer"
            >
              Close (M)
            </button>
          </div>

          <PlayZoneRadarSvg loc={loc} hud={hud} />

          <Studio404MasterSpacesPanel hud={hud} />
          <Farm16ZonesPanel hud={hud} />

          <div className="flex flex-col gap-1">
            {showLocations.map((item) => {
              const active = item.id === hud.locationId;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`map-warp-${item.id}`}
                  onClick={() =>
                    playStudioController.dispatch({
                      type: "travelToLocation",
                      locationId: item.id as StageWorldId,
                    })
                  }
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                    active
                      ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                      : "border-[#2B2722] bg-[#1A1714] text-[#F4EFE6] hover:border-[#D9A75C]"
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 text-[10px] font-bold text-[#D9A75C]">{item.zoneCode}</span>
                    {item.world.shortLabel}
                  </span>
                  <span className="text-[10px] text-[#9E9587]">
                    {item.scene3dReady ? "3D" : "Default"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
