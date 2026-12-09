/**
 * Studio 404 Virtual Film-Set Sandbox UI (`threejs-game-ui-designer`).
 * Integrates: 1979 Cue-Box Bar, Live 3D Speech Bubbles + Chin Lyrics,
 * VexFlow Score Stand [N] + WAV Export, 11-Zone Studio Map [M],
 * Stage Blocking Marks [B], Tools Drawer [L], and [H]/[Tab] Clean Viewfinder.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAudio } from "../audio/audio.ts";
import { exportWav, loadPiece } from "../choir/ensemble.ts";
import { isStudio404RoomId, type CadCameraPresetSpec, type Studio404RoomId } from "../core/roomRegistry.ts";
import type { CastScaleMode } from "../core/scale.ts";
import type {
  CameraPreset,
  CaptionDisplayMode,
  InteractionMode,
  LightingPreset,
  LineupMode,
} from "../core/stageState.ts";
import { STUDIO_404_CAST_BY_ID } from "../entities/studio404CastRegistry.ts";
import { computeCaptionFrame, type CaptionFrameState } from "../systems/captionProjector.ts";
import { selectSong, toggleChimeraPlay } from "../systems/chimeraSync.ts";
import {
  planStageFormation,
  resolveSongCastIds,
  type FormationKind,
} from "../systems/formationPlanner.ts";
import { StageEngine } from "../systems/stageEngine.ts";
import { useEnsemble, useMoppet } from "./choirStores.ts";
import { BlockingBar } from "./cuebox/BlockingBar.tsx";
import { CueBoxBar } from "./cuebox/CueBoxBar.tsx";
import { ScoreStandDrawer } from "./cuebox/ScoreStandDrawer.tsx";
import { StageCaptions } from "./cuebox/StageCaptions.tsx";
import { StudioMapDrawer } from "./cuebox/StudioMapDrawer.tsx";
import { StudioToolsDrawer } from "./cuebox/StudioToolsDrawer.tsx";
import { TURRET_STOPS } from "./cuebox/TactileHardware.tsx";
import { buildCatalog } from "./SongNavigator.tsx";

type ActiveDrawer = "none" | "score" | "map" | "tools";

function parseInitialParams(): {
  roomId: Studio404RoomId;
  scaleMode: CastScaleMode;
  camera: CameraPreset;
  lighting: LightingPreset;
  clay: boolean;
  castId: string;
  lineup: LineupMode;
} {
  const p = new URLSearchParams(window.location.search);
  const w = p.get("world") ?? p.get("room");
  const roomId: Studio404RoomId = isStudio404RoomId(w) ? w : "theater";
  const scaleMode: CastScaleMode = p.get("scale") === "1x" ? "1x" : "2.5x";
  const cam = p.get("cam");
  const light = p.get("light");
  const clay = p.get("clay") === "1";
  const cast = p.get("cast") ?? "tabby";
  const lineup: LineupMode = p.get("lineup") === "solo" ? "solo" : "band";
  const validCam: CameraPreset =
    cam === "walk" ||
    cam === "free" ||
    cam === "top" ||
    cam === "eye-1x" ||
    cam === "catwalk" ||
    cam === "riser"
      ? cam
      : "director";
  const validLight: LightingPreset =
    clay || light === "clay"
      ? "clay"
      : light === "golden-hour" ||
          light === "blue-hour" ||
          light === "dark-standby" ||
          light === "blackout"
        ? light
        : "arena-lit";
  const validCast = STUDIO_404_CAST_BY_ID.has(cast) ? cast : "tabby";
  return { roomId, scaleMode, camera: validCam, lighting: validLight, clay, castId: validCast, lineup };
}

export function Studio404StagePage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StageEngine | null>(null);
  const initial = useMemo(parseInitialParams, []);

  const [roomId, setRoomId] = useState<Studio404RoomId>(initial.roomId);
  const [scaleMode, setScaleMode] = useState<CastScaleMode>(initial.scaleMode);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(initial.camera);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>(initial.lighting);
  const [mode, setMode] = useState<InteractionMode>("walk");
  const [castId, setCastId] = useState<string>(initial.castId);
  const [lineup, setLineup] = useState<LineupMode>(initial.lineup);
  const [captionMode, setCaptionMode] = useState<CaptionDisplayMode>("bubbles");
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>("none");
  const [blockingOpen, setBlockingOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [exportingWav, setExportingWav] = useState(false);

  const [formation, setFormation] = useState<FormationKind>("band");
  const [formationRadius, setFormationRadius] = useState(2.2);
  const [formationYaw, setFormationYaw] = useState(0);
  const [performerPos, setPerformerPos] = useState({ x: 0, z: 0 });
  const [captionState, setCaptionState] = useState<CaptionFrameState>({
    bubbles: [],
    chinText: "",
    chinSpeaker: "",
    chinAccent: "#F6D38E",
  });

  const lesson = useMoppet((s) => s.lesson);
  const piece = useMoppet((s) => s.piece);
  const studio404 = useMoppet((s) => s.studio404);
  const freshSkitTitle = useMoppet((s) => s.freshSkit?.title);
  const ensembleStatus = useEnsemble((s) => s.status);
  const playing = ensembleStatus === "playing" || ensembleStatus === "buffering";

  const catalog = useMemo(
    () => buildCatalog(studio404, freshSkitTitle),
    [studio404, freshSkitTitle],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const engine = new StageEngine({
      container: el,
      initialRoomId: initial.roomId,
      initialScaleMode: initial.scaleMode,
      initialCamera: initial.camera,
      initialLighting: initial.lighting,
      initialClay: initial.clay,
      initialCastId: initial.castId,
      initialLineup: initial.lineup,
      onSelectCast: (id) => setCastId(id),
      onRoomChange: (id) => setRoomId(id),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initial]);

  // Poll projected speech bubbles & radar dot at ~15 Hz without touching React render per WebGL frame
  useEffect(() => {
    const id = window.setInterval(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = eng.getActivePerformer().getPosition();
      setPerformerPos((prev) =>
        Math.abs(prev.x - p.x) > 0.05 || Math.abs(prev.z - p.z) > 0.05
          ? { x: p.x, z: p.z }
          : prev,
      );
      setCaptionState(computeCaptionFrame(eng.getVisiblePerformers(), eng.cameraDirector.camera));
    }, 66);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === "KeyH" || e.code === "Tab") {
        e.preventDefault();
        setHudHidden((v) => !v);
      } else if (e.code === "Escape") {
        setActiveDrawer("none");
        setBlockingOpen(false);
      } else if (e.code === "Space") {
        e.preventDefault();
        void toggleChimeraPlay();
      } else if (e.code === "KeyN") {
        setActiveDrawer((d) => (d === "score" ? "none" : "score"));
      } else if (e.code === "KeyM") {
        setActiveDrawer((d) => (d === "map" ? "none" : "map"));
      } else if (e.code === "KeyL") {
        setActiveDrawer((d) => (d === "tools" ? "none" : "tools"));
      } else if (e.code === "KeyB") {
        setBlockingOpen((v) => !v);
      } else if (e.code === "KeyC") {
        setCameraPreset((cur) => {
          const idx = TURRET_STOPS.findIndex((s) => s.id === cur);
          const next = TURRET_STOPS[(idx + 1) % TURRET_STOPS.length]!.id;
          engineRef.current?.setCameraPreset(next);
          return next;
        });
      } else if (e.key >= "1" && e.key <= "5") {
        const presets: LightingPreset[] = [
          "arena-lit",
          "golden-hour",
          "blue-hour",
          "dark-standby",
          "blackout",
        ];
        const next = presets[Number(e.key) - 1];
        if (next) {
          setLightingPreset(next);
          engineRef.current?.setLightingPreset(next);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleRoomSelect = (nextRoom: Studio404RoomId) => {
    setRoomId(nextRoom);
    engineRef.current?.setRoom(nextRoom);
  };

  const handleCadPreset = (spec: CadCameraPresetSpec) => {
    setRoomId(spec.roomId);
    setCameraPreset("director");
    engineRef.current?.applyCadPreset(spec);
  };

  const handleExportWav = async () => {
    setExportingWav(true);
    try {
      loadPiece(piece);
      await exportWav(() => useAudio.getState().start());
    } finally {
      setExportingWav(false);
    }
  };

  const applyFormation = (
    nextKind: FormationKind,
    nextRadius: number,
    nextYaw: number,
  ) => {
    const castIds = resolveSongCastIds(piece);
    const marks = planStageFormation({
      castIds,
      kind: nextKind,
      roomId,
      scaleMode,
      radius: nextRadius,
      rotationRad: nextYaw,
    });
    engineRef.current?.applyFormationMarks(marks);
  };

  return (
    <div
      data-testid="studio404-stage-page"
      className="relative h-screen w-screen overflow-hidden bg-[#0d0f12] text-[#f4efe6] select-none"
    >
      <div ref={containerRef} className="h-full w-full" />

      <StageCaptions mode={captionMode} state={captionState} hudHidden={hudHidden} />

      <ScoreStandDrawer
        open={!hudHidden && activeDrawer === "score"}
        onClose={() => setActiveDrawer("none")}
        playing={playing}
        onTogglePlay={() => void toggleChimeraPlay()}
        onExportWav={() => void handleExportWav()}
        exportingWav={exportingWav}
      />

      <StudioMapDrawer
        open={!hudHidden && activeDrawer === "map"}
        onClose={() => setActiveDrawer("none")}
        activeRoomId={roomId}
        onSelectRoom={handleRoomSelect}
        onSelectCadPreset={handleCadPreset}
        performerPos={performerPos}
      />

      <StudioToolsDrawer
        open={!hudHidden && activeDrawer === "tools"}
        onClose={() => setActiveDrawer("none")}
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          engineRef.current?.setInteractionMode(m);
        }}
        scaleMode={scaleMode}
        onScaleChange={(s) => {
          setScaleMode(s);
          engineRef.current?.setScaleMode(s);
        }}
        captionMode={captionMode}
        onCaptionModeChange={setCaptionMode}
        lightingPreset={lightingPreset}
        onLightingChange={(l) => {
          setLightingPreset(l);
          engineRef.current?.setLightingPreset(l);
        }}
        cameraPreset={cameraPreset}
        onCameraChange={(c) => {
          setCameraPreset(c);
          engineRef.current?.setCameraPreset(c);
        }}
        onCaptureStill={(aspect) => engineRef.current?.captureStill(aspect)}
        onExportWav={() => void handleExportWav()}
        exportingWav={exportingWav}
      />

      <BlockingBar
        open={!hudHidden && blockingOpen}
        onClose={() => setBlockingOpen(false)}
        formation={formation}
        radius={formationRadius}
        onSelectFormation={(f) => {
          setFormation(f);
          applyFormation(f, formationRadius, formationYaw);
        }}
        onRotate={(delta) => {
          const next = formationYaw + delta;
          setFormationYaw(next);
          applyFormation(formation, formationRadius, next);
        }}
        onRadiusDelta={(delta) => {
          const next = Math.max(0.8, Math.min(4.5, formationRadius + delta));
          setFormationRadius(next);
          applyFormation(formation, next, formationYaw);
        }}
        onApplySongCast={() => applyFormation(formation, formationRadius, formationYaw)}
        onResetMarks={() => engineRef.current?.resetBandPositions()}
      />

      <CueBoxBar
        roomId={roomId}
        lesson={lesson}
        catalog={catalog}
        playing={playing}
        castId={castId}
        lineup={lineup}
        cameraPreset={cameraPreset}
        lightingPreset={lightingPreset}
        hudHidden={hudHidden}
        scoreOpen={activeDrawer === "score"}
        mapOpen={activeDrawer === "map"}
        blockingOpen={blockingOpen}
        toolsOpen={activeDrawer === "tools"}
        onSelectSong={(id) => selectSong(id)}
        onTogglePlay={() => void toggleChimeraPlay()}
        onSelectCast={(id) => {
          setCastId(id);
          engineRef.current?.setSelectedCast(id);
        }}
        onToggleLineup={() => {
          const next: LineupMode = lineup === "band" ? "solo" : "band";
          setLineup(next);
          engineRef.current?.setLineupMode(next);
        }}
        onSelectCamera={(cam) => {
          setCameraPreset(cam);
          engineRef.current?.setCameraPreset(cam);
        }}
        onSelectLighting={(light) => {
          setLightingPreset(light);
          engineRef.current?.setLightingPreset(light);
        }}
        onToggleScore={() => setActiveDrawer((d) => (d === "score" ? "none" : "score"))}
        onToggleMap={() => setActiveDrawer((d) => (d === "map" ? "none" : "map"))}
        onToggleBlocking={() => setBlockingOpen((v) => !v)}
        onToggleTools={() => setActiveDrawer((d) => (d === "tools" ? "none" : "tools"))}
        onToggleHud={() => setHudHidden((v) => !v)}
      />
    </div>
  );
}
