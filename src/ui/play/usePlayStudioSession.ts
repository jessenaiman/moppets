/**
 * Centralized ?play session hook, URL bootstrap, keybindings & Flow pre-vis / pack actions (`moppet-choir-6rf`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getDirectorChoicesForShow, getLocationsForShow, getSongsForShow } from "../../play/playStudioSimulation.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import type { PlayHudSnapshot, PlayerRigMode } from "../../play/playStudioTypes.ts";
import { getMapLocation, type MapLocationSpec } from "../../stage/mapLocations.ts";
import { isStageWorldId } from "../../stage/stageWorlds.ts";
import { captureStoryboardPack, storyboardRuntimeBridge } from "../../stage/storyboardPackExporter.ts";
import {
  getV8DirectorSnapshot, isTextInputTarget, mountV8DirectorMarkerHook, subscribeV8DirectorRig,
  type V8DirectorRigSnapshot,
} from "../../stage/v8DirectorCameraAndMarker.ts";
import { captureV8FlowPrevisShot, mountV8FlowPrevisShutter } from "../../stage/v8FlowPrevisShutter.ts";
import { resolveFarmZoneAt } from "../../stage/worlds/winterFarmWalkField.ts";
import { useMoppet, type Lesson } from "../choirStores.ts";
import {
  applyLensTurretStop, cycleLensTurretStop, LIGHT_DIMMER_KEYS, resolveActiveLensStop, type LensTurretStopId,
} from "./lensTurretStops.ts";

export type EngineerTabId = "stage" | "export" | "show" | "debug";

export interface PlayStudioSession {
  readonly hud: PlayHudSnapshot; readonly directorRig: V8DirectorRigSnapshot; readonly loc: MapLocationSpec;
  readonly showLocations: ReturnType<typeof getLocationsForShow>;
  readonly directorChoices: ReturnType<typeof getDirectorChoicesForShow>;
  readonly showSongs: ReturnType<typeof getSongsForShow>;
  readonly isFarmFamily: boolean; readonly isStudio404Family: boolean; readonly activeFarmZone: ReturnType<typeof resolveFarmZoneAt> | null;
  readonly activeLensStop: LensTurretStopId;
  readonly hudCollapsed: boolean; readonly setHudCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  readonly engineerOpen: boolean; readonly setEngineerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readonly engineerTab: EngineerTabId; readonly setEngineerTab: React.Dispatch<React.SetStateAction<EngineerTabId>>;
  readonly shaderInspectorOpen: boolean; readonly setShaderInspectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readonly sheetOpen: boolean; readonly setSheetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readonly guidesVisible: boolean; readonly setGuidesVisible: React.Dispatch<React.SetStateAction<boolean>>;
  readonly hideHudForCapture: boolean; readonly storyboardBusy: boolean;
  readonly storyboardNotice: string | null; readonly setStoryboardNotice: React.Dispatch<React.SetStateAction<string | null>>;
  readonly devRoomsOpen: boolean; readonly setDevRoomsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  readonly runCapturePack: () => void; readonly runPrevisShutter: () => void;
  readonly selectLensStop: (id: LensTurretStopId) => void; readonly stepLensStop: () => void;
}

const isStageFocus = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return !el || el === document.body || el.tagName === "CANVAS" || Boolean(el.closest("[data-testid='play-stage-canvas-host']"));
};

function applyBootstrapQuery(): void {
  const params = new URLSearchParams(window.location.search);
  const qWorld = params.get("world");
  if (isStageWorldId(qWorld)) playStudioController.dispatch({ type: "travelToLocation", locationId: qWorld });
  const qSong = params.get("watch") || params.get("act") || params.get("song");
  if (qSong) playStudioController.dispatch({ type: "setActiveSong", songId: qSong });
  const qStage = params.get("stage");
  if (qStage) playStudioController.dispatch({ type: "activateSavedStage", stageId: qStage });
  const qTier = params.get("tier") as PlayerRigMode | null;
  if (qTier === "papercraft" || qTier === "procedural-3d" || qTier === "blender-glb") {
    playStudioController.dispatch({ type: "setRigMode", mode: qTier });
  }
  const qLeader = params.get("leader");
  if (qLeader) {
    playStudioController.dispatch({ type: "selectLeader", castId: qLeader });
  }
  if (params.get("solo") === "1") {
    playStudioController.dispatch({ type: "toggleSoloSubject", enabled: true });
  }
  if (params.get("abc") === "1") {
    playStudioController.dispatch({ type: "toggleAbcComparison", enabled: true });
  }
}

export function usePlayStudioSession(): PlayStudioSession {
  const [hud, setHud] = useState<PlayHudSnapshot>(() => playStudioController.getHudSnapshot());
  const [directorRig, setDirectorRig] = useState<V8DirectorRigSnapshot>(() => getV8DirectorSnapshot());
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [engineerOpen, setEngineerOpen] = useState(false);
  const [engineerTab, setEngineerTab] = useState<EngineerTabId>("stage");
  const [shaderInspectorOpen, setShaderInspectorOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [guidesVisible, setGuidesVisible] = useState(false);
  const [hideHudForCapture, setHideHudForCapture] = useState(false);
  const [storyboardBusy, setStoryboardBusy] = useState(false);
  const [storyboardNotice, setStoryboardNotice] = useState<string | null>(null);
  const [devRoomsOpen, setDevRoomsOpen] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("devrooms") === "1",
  );

  const activeLensStop = resolveActiveLensStop(hud.cameraRigMode, directorRig.presetId, hud.castScaleMode);
  const bootstrappedRef = useRef(false);
  const stateRef = useRef({ activeLensStop, engineerOpen, sheetOpen, shaderInspectorOpen, hudPhase: hud.phase });
  stateRef.current = { activeLensStop, engineerOpen, sheetOpen, shaderInspectorOpen, hudPhase: hud.phase };

  const selectLensStop = useCallback((id: LensTurretStopId) => { applyLensTurretStop(id); }, []);
  const stepLensStop = useCallback(() => { cycleLensTurretStop(stateRef.current.activeLensStop); }, []);

  const runCaptureTask = useCallback((task: () => Promise<string>, failPrefix: string) => {
    setStoryboardBusy(true);
    setStoryboardNotice(null);
    void task().then(setStoryboardNotice).catch((err) => {
      setStoryboardNotice(err instanceof Error ? `${failPrefix}: ${err.message}` : failPrefix);
    }).finally(() => setStoryboardBusy(false));
  }, []);

  const runCapturePack = useCallback(() => runCaptureTask(async () => {
    const pack = await captureStoryboardPack({ triggerDownloads: true });
    return `${pack.frames.length} PNGs + ${pack.storyboard.songId}-storyboard.json`;
  }, "Capture failed"), [runCaptureTask]);

  const runPrevisShutter = useCallback(() => runCaptureTask(async () => {
    const res = await captureV8FlowPrevisShot({ triggerDownloads: true });
    return `${res.sidecar.zone.zoneId} 16:9 + 9:16 + Flow 0e7f077e JSON`;
  }, "Pre-Vis failed"), [runCaptureTask]);

  useEffect(() => {
    if (!storyboardNotice) return;
    const id = window.setTimeout(() => setStoryboardNotice(null), 5000);
    return () => window.clearTimeout(id);
  }, [storyboardNotice]);

  useEffect(() => {
    applyBootstrapQuery();
    bootstrappedRef.current = true;
    const keyHandlers: Record<string, (e: KeyboardEvent) => void> = {
      Space: (e) => {
        if (!isStageFocus(e.target)) return;
        e.preventDefault();
        playStudioController.dispatch({ type: playStudioController.getState().rehearsingSong ? "stopStagePerformance" : "startStagePerformance" });
      },
      Tab: (e) => {
        const c = stateRef.current;
        if (c.engineerOpen || c.sheetOpen || c.shaderInspectorOpen || c.hudPhase === "MapOverview" || !isStageFocus(e.target)) return;
        e.preventDefault();
        setHudCollapsed((v) => !v);
      },
      KeyH: () => setHudCollapsed((v) => !v),
      KeyC: () => stepLensStop(),
      KeyL: () => {
        if (stateRef.current.hudPhase === "MapOverview") playStudioController.dispatch({ type: "toggleMapOverview" });
        setEngineerOpen((v) => !v);
      },
      KeyN: () => setSheetOpen((v) => !v),
      KeyV: () => setGuidesVisible((v) => !v),
      Escape: () => { setShaderInspectorOpen(false); setEngineerOpen(false); setSheetOpen(false); },
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextInputTarget(e.target)) return;
      const handler = keyHandlers[e.code];
      if (handler) { handler(e); return; }
      const preset = e.code.startsWith("Digit") ? LIGHT_DIMMER_KEYS[Number(e.code.slice(5)) - 1] : undefined;
      if (preset) playStudioController.dispatch({ type: "setCinemaLightingPreset", preset });
    };
    window.addEventListener("keydown", onKeyDown);
    const unsubHud = playStudioController.subscribeHud(setHud);
    const unsubDir = subscribeV8DirectorRig(setDirectorRig);
    const unsubMarker = mountV8DirectorMarkerHook((m) => setStoryboardNotice(`Stage mark: ${m.zoneId} (${m.position[0]}, ${m.position[2]})`));
    const unsubPrevis = mountV8FlowPrevisShutter({
      onStart: () => { setStoryboardBusy(true); setStoryboardNotice(null); },
      onComplete: (res) => { setStoryboardNotice(`${res.sidecar.zone.zoneId} 16:9 + 9:16 + Flow 0e7f077e JSON`); setStoryboardBusy(false); },
      onError: (err) => { setStoryboardNotice(err instanceof Error ? `Pre-Vis failed: ${err.message}` : "Pre-Vis failed"); setStoryboardBusy(false); },
    });
    storyboardRuntimeBridge.setHideHud = setHideHudForCapture;
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unsubHud(); unsubDir(); unsubMarker(); unsubPrevis();
      if (storyboardRuntimeBridge.setHideHud === setHideHudForCapture) storyboardRuntimeBridge.setHideHud = undefined;
    };
  }, [stepLensStop]);

  useEffect(() => {
    if (!bootstrappedRef.current || typeof window === "undefined") return;
    const activeWorldId = playStudioController.getState().locationId;
    const url = new URL(window.location.href);
    if (url.searchParams.get("world") !== activeWorldId) {
      url.searchParams.set("world", activeWorldId);
      window.history.replaceState(window.history.state, "", url.toString());
    }
  }, [hud.locationId]);

  useEffect(() => {
    const moppet = useMoppet.getState();
    if (moppet.lesson !== hud.activeSongId) moppet.setLesson(hud.activeSongId as Lesson);
  }, [hud.activeSongId]);

  const isFarmFamily = hud.showId === "macdonald-farm";
  return {
    hud, directorRig, loc: getMapLocation(hud.locationId),
    showLocations: getLocationsForShow(hud.showId), directorChoices: getDirectorChoicesForShow(hud.showId),
    showSongs: getSongsForShow(hud.showId), isFarmFamily, isStudio404Family: !isFarmFamily,
    activeFarmZone: hud.locationId === "winter-farm" ? resolveFarmZoneAt(hud.leaderX, hud.leaderZ) : null,
    activeLensStop, hudCollapsed, setHudCollapsed, engineerOpen, setEngineerOpen, engineerTab, setEngineerTab,
    shaderInspectorOpen, setShaderInspectorOpen, sheetOpen, setSheetOpen, guidesVisible, setGuidesVisible,
    hideHudForCapture, storyboardBusy, storyboardNotice, setStoryboardNotice, devRoomsOpen, setDevRoomsOpen,
    runCapturePack, runPrevisShutter, selectLensStop, stepLensStop,
  };
}
