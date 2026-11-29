import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { audio, useAudio } from "../audio/audio.ts";
import { livePlaybackClock, play, pose, seek, stop, useEnsemble, useTelemetry, ensembleDebug } from "../choir/ensemble.ts";
import { bubbleForTrack, isPadOnlyText } from "../choir/bubbles.ts";
import { useController, handleControl } from "../choir/controller.ts";
import { livePose, useLive } from "../choir/live.ts";
import { makeIntroduction, type Piece } from "../choir/music.ts";
import type { Pose } from "../choir/pose.ts";
import { lessonSlug, stageVoicesForPiece } from "../choir/stageCast.ts";
import { useMoppet, type Lesson } from "../choir/store.ts";
import { studio404Name } from "../choir/studio404.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { buildVideoProject } from "../choir/videoProject.ts";
import { introIds } from "../choir/voices.ts";
import { LiveStage3D } from "../stage/LiveStage3D.tsx";
import {
  DEFAULT_INTRO_CARD_SEC,
  DEFAULT_OUTRO_CARD_SEC,
  StageClip,
  stageCanvasRegistry,
} from "../stage/recordClip.ts";
import { downloadSrt } from "../stage/srtExport.ts";
import { useStageView, type AppViewMode } from "../stage/stageViewStore.ts";
import { resolveStageWorld } from "../stage/stageWorlds.ts";
import { LiveConsole } from "./LiveConsole.tsx";
import { TheaterView } from "./ScreeningRoom.tsx";
import "./moppet.css";

const beatNow = (p: Piece, seconds: number) => Math.max(0, (seconds - LEAD_IN) / beatSeconds(p));

function download(blob: Blob, name: string): void {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}

interface LiveStageFrame {
  beat: number;
  timeSec: number;
  performing: boolean;
  poses: Pose[];
}

export function Stage({ cameraFollow }: { cameraFollow: boolean }) {
  const library = useMoppet((s) => s.voices);
  const selectedVoice = useMoppet((s) => s.voices[s.selected]);
  const piece = useMoppet((s) => s.piece);
  const studio404 = useMoppet((s) => s.studio404);
  const lesson = useMoppet((s) => s.lesson);
  const status = useEnsemble((s) => s.status);

  const voices = useMemo(
    () =>
      library.filter(
        (v) =>
          introIds.includes(v.id) ||
          v.id === selectedVoice.id ||
          piece.tracks.some((t) => t.id === v.id) ||
          piece.stage?.includes(v.id),
      ),
    [library, selectedVoice, piece],
  );
  const selected = voices.indexOf(selectedVoice);

  const [stageLabel, setStageLabel] = useState("READY WHEN YOU ARE");
  const [frameState, setFrameState] = useState<LiveStageFrame>({
    beat: 0,
    timeSec: 0,
    performing: false,
    poses: [],
  });

  useEffect(() => {
    let raf = 0;
    let lastStage = "";
    let lastEmitT = -1;
    let wasActive = true;
    let lastPerforming = false;

    const draw = (now: number) => {
      const m = useMoppet.getState();
      const e = useEnsemble.getState();
      const clock = livePlaybackClock();
      const songTime = clock.status === "playing" ? clock.timeSec : e.time;
      const performing =
        clock.status === "playing" ||
        (clock.status === "buffering" && (songTime > 0.01 || e.howPlaying === "live")) ||
        (clock.status === "paused" && songTime > 0.01);
      const beat = performing ? beatNow(m.piece, songTime) : now * 1.1;
      const poses = voices.map((v) => pose(v.id));
      const lp = !performing ? livePose() : null;
      if (lp && selected >= 0) poses[selected] = lp;

      const active: string[] = [];
      voices.forEach((v, i) => {
        if (!poses[i]?.singing) return;
        const track = m.piece.tracks.find((t) => t.id === v.id);
        const hasLyric =
          m.piece.kind === "school"
            ? Boolean(track?.events.some((ev) => !isPadOnlyText(ev.text) && beat >= ev.beat - 0.15 && beat < ev.beat + ev.beats + 0.25))
            : Boolean(
                bubbleForTrack(m.piece, track, beat) &&
                  (m.piece.kind === "skit" ||
                    track?.events.some((ev) => ev.line !== undefined && beat >= ev.beat - 0.15 && beat < ev.beat + ev.beats + 0.25)),
              );
        if (hasLyric) active.push(m.studio404 ? studio404Name(v.id, v.name) : v.name);
      });

      const liveActive = performing || Boolean(lp);
      if (lastEmitT < 0 || performing !== lastPerforming || (!liveActive && wasActive) || (liveActive && now - lastEmitT >= 1 / 12)) {
        lastEmitT = now;
        wasActive = liveActive;
        lastPerforming = performing;
        setFrameState({ beat: performing ? beat : 0, timeSec: performing ? songTime : 0, performing, poses: poses.map((p) => ({ ...p })) });
      }

      const running = e.status === "playing" || e.status === "buffering";
      if (running) {
        const names = active.length >= 6 ? "ALL TOGETHER" : active.length > 1 ? `${active.length} VOICES IN HARMONY` : active[0] ? `${active[0].toUpperCase()} IS SINGING` : "A LITTLE BREATH";
        if (names !== lastStage) {
          lastStage = names;
          setStageLabel(names);
        }
      } else if (lastStage) {
        lastStage = "";
        setStageLabel("READY WHEN YOU ARE");
      }
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      draw(performance.now() / 1000);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [voices, selected]);

  return (
    <div
      className="moppet-stage-wrap h-full w-full"
      style={{ width: "100%", height: "100%" }}
      aria-label={status === "playing" || status === "buffering" ? stageLabel : "Stage"}
    >
      <div
        className={`stage h-full w-full${studio404 ? " studio404" : ""}`}
        style={{ width: "100%", height: "100%" }}
      >
        <LiveStage3D
          piece={piece}
          voices={voices}
          studio404={studio404}
          beat={frameState.beat}
          timeSec={frameState.timeSec}
          performing={frameState.performing}
          actors={undefined}
          poses={frameState.poses.length === voices.length ? frameState.poses : undefined}
          cameraFollow={cameraFollow}
          songId={lesson}
        />
      </div>
    </div>
  );
}

export function MoppetRight() {
  return (
    <Suspense fallback={<p role="status">Loading rehearsal…</p>}>
      <RehearsalDesk />
    </Suspense>
  );
}

function syncBrowserUrl(view: AppViewMode, lesson: Lesson): void {
  if (typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    params.delete("watch");
    params.delete("act");
    params.delete("view");
    params.set(view === "theater" ? "watch" : "act", lesson);
    const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    window.history.replaceState(null, "", next);
  } catch {
    // ignore history errors in sandboxed iframes
  }
}

function RehearsalDesk() {
  const [recordingClip, setRecordingClip] = useState(false);
  const [exportingFullSong, setExportingFullSong] = useState(false);
  const [exportStatusText, setExportStatusText] = useState("");
  const clipRecorderRef = useRef<StageClip | null>(null);
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fullSongArmedRef = useRef(false);
  const fullSongFinishingRef = useRef(false);

  const piece = useMoppet((s) => s.piece);
  const lesson = useMoppet((s) => s.lesson);
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);
  const setLesson = useMoppet((s) => s.setLesson);

  const ensembleStatus = useEnsemble((s) => s.status);
  const startAudio = useAudio((s) => s.start);
  const worldId = useAudio((s) => s.world);

  const appView = useStageView((s) => s.appView);
  const setAppView = useStageView((s) => s.setAppView);
  const titleCardsEnabled = useStageView((s) => s.titleCardsEnabled);

  useEffect(() => {
    (window as unknown as { __choir: unknown }).__choir = {
      seek,
      play: () => play(useAudio.getState().start),
      stop,
      debug: ensembleDebug,
      ensemble: useEnsemble,
      moppet: useMoppet,
      audio: useAudio,
      telemetry: useTelemetry,
      live: useLive,
      controller: useController,
      midi: handleControl,
      makeIntroduction,
      bench: () => import("../choir/bench.ts").then((m) => m.benchChoir()),
    };
    return () => {
      if (introTimerRef.current) clearTimeout(introTimerRef.current);
      clipRecorderRef.current?.cancel();
      clipRecorderRef.current = null;
    };
  }, []);

  const clearIntroTimer = () => {
    if (introTimerRef.current) {
      clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
  };

  // Automatically finalize Full-Song YouTube export (with Outro Credits) or manual Clip when song finishes
  useEffect(() => {
    if (ensembleStatus !== "ended" || !clipRecorderRef.current) return;

    if (exportingFullSong && fullSongArmedRef.current && !fullSongFinishingRef.current) {
      fullSongFinishingRef.current = true;
      fullSongArmedRef.current = false;
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      const slug = `${lessonSlug(piece.title)}-1080p`;
      const hasOutro = useStageView.getState().titleCardsEnabled;
      setExportStatusText(hasOutro ? "Rendering 1080p Outro Credits…" : "Finalizing 1080p YouTube video…");
      useEnsemble.setState({ message: hasOutro ? "Rendering 1080p Outro Credits…" : "Finalizing 1080p video…" });

      void active
        .finishWithOutro(slug)
        .then(async (file) => {
          download(file, file.name);
          let savedPath = file.name;
          if (import.meta.env.DEV) {
            try {
              const r = await fetch(`/__export/save?file=${encodeURIComponent(file.name)}`, {
                method: "POST",
                body: file,
              });
              if (r.ok) savedPath = (await r.text()).trim() || file.name;
            } catch {
              /* browser download already fired */
            }
          }
          const msg = `Saved ${savedPath} (1080p YouTube video with lyrics)`;
          setExportStatusText(msg);
          useEnsemble.setState({ message: msg });
        })
        .catch((err) => {
          const msg = `Export error: ${err instanceof Error ? err.message : String(err)}`;
          setExportStatusText(msg);
          useEnsemble.setState({ message: msg });
        })
        .finally(() => {
          fullSongFinishingRef.current = false;
          setExportingFullSong(false);
        });
      return;
    }

    if (recordingClip) {
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      setRecordingClip(false);
      void active
        .stop(lessonSlug(piece.title))
        .then((file) => {
          download(file, file.name);
          const msg = `Saved clip ${file.name}`;
          setExportStatusText(msg);
          useEnsemble.setState({ message: msg });
        })
        .catch((err) => {
          const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
          setExportStatusText(msg);
          useEnsemble.setState({ message: msg });
        });
    }
  }, [recordingClip, exportingFullSong, ensembleStatus, piece.title]);

  const handleExportFullSong = useCallback(async () => {
    // Allow stopping early and saving immediately if clicked while recording
    if (exportingFullSong && clipRecorderRef.current) {
      clearIntroTimer();
      fullSongArmedRef.current = false;
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      setExportingFullSong(false);
      stop();
      try {
        const file = await active.stop(`${lessonSlug(piece.title)}-1080p`);
        download(file, file.name);
        const msg = `Saved ${file.name}`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
      } catch (err) {
        const msg = `Export error: ${err instanceof Error ? err.message : String(err)}`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
      }
      return;
    }

    if (recordingClip && clipRecorderRef.current) {
      clipRecorderRef.current.cancel();
      clipRecorderRef.current = null;
      setRecordingClip(false);
    }

    try {
      await startAudio();
      const stream = audio.recordStream();
      if (!stream) throw new Error("Audio stream unavailable for YouTube video export.");

      // Rewind cleanly to 0:00 before rolling 1080p capture
      stop();
      clearIntroTimer();
      fullSongFinishingRef.current = false;

      const useCards = useStageView.getState().titleCardsEnabled;
      const onstageCast = stageVoicesForPiece(piece, voices, studio404).map((sv) => ({
        name: sv.name,
        color: sv.color,
      }));
      const worldSpec = resolveStageWorld(worldId);

      const clip = new StageClip(() => stageCanvasRegistry.current, stream, {
        resolution: "1080p",
        burnOverlay: true,
        titleCards: useCards
          ? {
              title: piece.title,
              subtitle: "STUDIO 404 · THE MOPPETS",
              worldLabel: worldSpec.label,
              cast: onstageCast,
              introSec: DEFAULT_INTRO_CARD_SEC,
              outroSec: DEFAULT_OUTRO_CARD_SEC,
            }
          : null,
      });

      clipRecorderRef.current = clip;
      setExportingFullSong(true);

      const beginLiveSong = () => {
        if (clipRecorderRef.current !== clip) return;
        clip.enterLive(0.55);
        fullSongArmedRef.current = true;
        const msg = `Recording 1080p full song “${piece.title}”… auto-saves at end.`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
        void play(startAudio, 0);
      };

      if (useCards) {
        const msg = `Recording 1080p Intro Card (${DEFAULT_INTRO_CARD_SEC.toFixed(1)}s)…`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
        introTimerRef.current = setTimeout(() => {
          introTimerRef.current = null;
          beginLiveSong();
        }, Math.round(DEFAULT_INTRO_CARD_SEC * 1000));
      } else {
        beginLiveSong();
      }
    } catch (err) {
      setExportingFullSong(false);
      const msg = `Export error: ${err instanceof Error ? err.message : String(err)}`;
      setExportStatusText(msg);
      useEnsemble.setState({ message: msg });
    }
  }, [exportingFullSong, recordingClip, piece, voices, studio404, startAudio, worldId]);

  const toggleRecordClip = useCallback(async () => {
    if (recordingClip && clipRecorderRef.current) {
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      setRecordingClip(false);
      try {
        const file = await active.stop(lessonSlug(piece.title));
        download(file, file.name);
        const msg = `Saved clip ${file.name}`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
      } catch (err) {
        const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
        setExportStatusText(msg);
        useEnsemble.setState({ message: msg });
      }
      return;
    }

    try {
      await startAudio();
      const stream = audio.recordStream();
      if (!stream) throw new Error("Audio stream unavailable for clip capture.");
      clipRecorderRef.current = new StageClip(() => stageCanvasRegistry.current, stream, {
        resolution: "1080p",
        burnOverlay: true,
        titleCards: null,
      });
      setRecordingClip(true);
      const msg = "Recording 1080p live stage clip with lyrics… Press Stop Clip when done.";
      setExportStatusText(msg);
      useEnsemble.setState({ message: msg });
      const cur = useEnsemble.getState().status;
      if (cur !== "playing" && cur !== "buffering") void play(startAudio);
    } catch (err) {
      setRecordingClip(false);
      const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
      setExportStatusText(msg);
      useEnsemble.setState({ message: msg });
    }
  }, [recordingClip, piece.title, startAudio]);

  const handleDownloadSrt = useCallback(() => {
    const project = buildVideoProject(piece, voices, studio404);
    const introOffsetSec = titleCardsEnabled ? DEFAULT_INTRO_CARD_SEC : 0;
    const ok = downloadSrt(project, { introOffsetSec, includeSpeaker: true });
    const msg = ok
      ? `Downloaded ${project.slug}.srt${introOffsetSec > 0 ? ` (+${introOffsetSec.toFixed(1)}s intro sync)` : ""}`
      : "No spoken or sung lyrics in this instrumental piece to export as .SRT.";
    setExportStatusText(msg);
    useEnsemble.setState({ message: msg });
  }, [piece, voices, studio404, titleCardsEnabled]);

  const handleSwitchView = useCallback(
    (next: AppViewMode) => {
      setAppView(next);
      syncBrowserUrl(next, useMoppet.getState().lesson);
    },
    [setAppView],
  );

  const handleSelectLesson = useCallback(
    (id: Lesson) => {
      if (id === useMoppet.getState().lesson) return;
      stop();
      setLesson(id);
      syncBrowserUrl(useStageView.getState().appView, id);
    },
    [setLesson],
  );

  // Both layouts host the same mounted stage. Moving its container preserves the
  // WebGL context, orbit, actors and recorder stream while the transport plays.
  const [stageHost] = useState(() => {
    const host = document.createElement("div");
    host.className = "h-full w-full";
    return host;
  });
  const attachStage = useCallback((slot: HTMLDivElement | null) => {
    if (slot) slot.appendChild(stageHost);
  }, [stageHost]);
  const stageNode = <div ref={attachStage} className="h-full w-full" />;

  return (
    <div className={appView === "theater" ? "w-full" : "w-full live-console-theme"}>
      {createPortal(<Stage cameraFollow />, stageHost)}
      {appView === "theater" ? (
        <TheaterView
          stageNode={stageNode}
          recordingClip={recordingClip}
          exportingFullSong={exportingFullSong}
          exportStatusText={exportStatusText}
          onToggleRecordClip={() => void toggleRecordClip()}
          onExportFullSong={() => void handleExportFullSong()}
          onDownloadSrt={handleDownloadSrt}
          onSwitchView={handleSwitchView}
          onSelectLesson={handleSelectLesson}
        />
      ) : (
        <LiveConsole
          stageNode={stageNode}
          recordingClip={recordingClip}
          exportingFullSong={exportingFullSong}
          onToggleRecordClip={() => void toggleRecordClip()}
          onExportFullSong={() => void handleExportFullSong()}
          onDownloadSrt={handleDownloadSrt}
          onSwitchView={handleSwitchView}
        />
      )}
    </div>
  );
}
