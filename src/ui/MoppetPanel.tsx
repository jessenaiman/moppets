import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audio, useAudio } from "../audio/audio.ts";
import { livePlaybackClock, play, pose, seek, stop, ensembleDebug } from "../choir/ensemble.ts";
import { bubbleForTrack, isPadOnlyText } from "../choir/bubbles.ts";
import { handleControl } from "../choir/controller.ts";
import { livePose } from "../choir/live.ts";
import { makeIntroduction, type Piece } from "../choir/music.ts";
import type { Pose } from "../choir/pose.ts";
import { lessonSlug } from "../choir/stageCast.ts";
import { useController, useEnsemble, useLive, useMoppet, useTelemetry } from "./choirStores.ts";
import { studio404Name } from "../choir/studio404.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { buildVideoProject } from "../choir/videoProject.ts";
import { introIds } from "../choir/voices.ts";
import { LiveStage3D } from "../stage/LiveStage3D.tsx";
import {
  DEFAULT_INTRO_CARD_SEC,
  StageClip,
  stageCanvasRegistry,
} from "../stage/recordClip.ts";
import { downloadSrt } from "../stage/srtExport.ts";
import { useStageView } from "../stage/stageViewStore.ts";
import { LiveConsole } from "./LiveConsole.tsx";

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
        if (hasLyric) {
          active.push(m.studio404 ? studio404Name(v.id, v.name) : v.name);
        }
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

function RehearsalDesk() {
  const [recordingClip, setRecordingClip] = useState(false);
  const clipRecorderRef = useRef<StageClip | null>(null);

  const piece = useMoppet((s) => s.piece);
  const voices = useMoppet((s) => s.voices);
  const studio404 = useMoppet((s) => s.studio404);

  const ensembleStatus = useEnsemble((s) => s.status);
  const startAudio = useAudio((s) => s.start);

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
      bench: () => import("../audio/bench.ts").then((m) => m.benchChoir()),
    };
    return () => {
      clipRecorderRef.current?.cancel();
      clipRecorderRef.current = null;
    };
  }, []);

  // Automatically finalize manual Clip when song finishes
  useEffect(() => {
    if (ensembleStatus !== "ended" || !clipRecorderRef.current) return;

    if (recordingClip) {
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      setRecordingClip(false);
      void active
        .stop(lessonSlug(piece.title))
        .then((file) => {
          download(file, file.name);
          const msg = `Saved clip ${file.name}`;
          useEnsemble.setState({ message: msg });
        })
        .catch((err) => {
          const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
          useEnsemble.setState({ message: msg });
        });
    }
  }, [recordingClip, ensembleStatus, piece.title]);

  const toggleRecordClip = useCallback(async () => {
    if (recordingClip && clipRecorderRef.current) {
      const active = clipRecorderRef.current;
      clipRecorderRef.current = null;
      setRecordingClip(false);
      try {
        const file = await active.stop(lessonSlug(piece.title));
        download(file, file.name);
        const msg = `Saved clip ${file.name}`;
        useEnsemble.setState({ message: msg });
      } catch (err) {
        const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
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
      useEnsemble.setState({ message: msg });
      const cur = useEnsemble.getState().status;
      if (cur !== "playing" && cur !== "buffering") void play(startAudio);
    } catch (err) {
      setRecordingClip(false);
      const msg = `Clip capture: ${err instanceof Error ? err.message : String(err)}`;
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
    useEnsemble.setState({ message: msg });
  }, [piece, voices, studio404, titleCardsEnabled]);

  return (
    <LiveConsole
      stageNode={<Stage cameraFollow />}
      recordingClip={recordingClip}
      onToggleRecordClip={() => void toggleRecordClip()}
      onDownloadSrt={handleDownloadSrt}
    />
  );
}
