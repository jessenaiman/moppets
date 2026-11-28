/**
 * Lightweight 16:9 Stage for the Vercel / Desktop Score Reader (`reader.html`):
 *
 * 1. **YouTube Broadcast Mode**: Streams a hosted YouTube video via the official IFrame Player API
 *    (`YT.Player`) and locks `ensemble.ts` (`ResponsiveSheetMusic`, `ChoirScore`, `ScrollingMidiMiniNav`,
 *    and `VintageControlStrip`) to the video's live playback clock with sub-beat accuracy.
 * 2. **Live CHIMERA Synth Mode**: Synthesizes any of the 40+ `.song` + `.mid` lead sheets live in the
 *    browser through `moppet.wasm` (`438 KB` gzipped) + `bandSynth.ts` with synchronized karaoke
 *    captions and vocal-tract pulse meters—zero `305 MB` Three.js `.glb`/`.webp` downloads!
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Link2, Music2, Radio, Trash2, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAudio } from "../audio/audio.ts";
import { captionsFor } from "../choir/captions.ts";
import {
  livePlaybackClock,
  pose,
  setExternalStageClock,
  stop,
  useEnsemble,
  type Status,
} from "../choir/ensemble.ts";
import { livePose } from "../choir/live.ts";
import { measures } from "../choir/meter.ts";
import { useMoppet } from "../choir/store.ts";
import { studio404Name } from "../choir/studio404.ts";
import { beatSeconds, LEAD_IN, pieceSeconds } from "../choir/timeline.ts";
import {
  defaultBeatZeroFor,
  extractYouTubeVideoId,
  loadSavedYouTubeLinks,
  resolveYouTubeEntry,
  saveYouTubeLink,
  type YouTubeSongEntry,
} from "./youtubeCatalog.ts";

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  setVolume: (volume0to100: number) => void;
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube IFrame API loaded without YT.Player"));
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Could not reach YouTube IFrame API."));
      };
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function mapYtStateToStatus(ytState: number): Status {
  // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  if (ytState === 1) return "playing";
  if (ytState === 2) return "paused";
  if (ytState === 3) return "buffering";
  if (ytState === 0) return "ended";
  return "idle";
}

export function YouTubeReaderStage() {
  const lesson = useMoppet((s) => s.lesson);
  const piece = useMoppet((s) => s.piece);
  const voices = useMoppet((s) => s.voices);
  const selectedIdx = useMoppet((s) => s.selected);
  const studio404 = useMoppet((s) => s.studio404);
  const masterVolume = useAudio((s) => s.volume);

  const [savedLinks, setSavedLinks] = useState<Record<string, YouTubeSongEntry>>(() => loadSavedYouTubeLinks());
  const activeYt = useMemo(() => resolveYouTubeEntry(lesson, savedLinks), [lesson, savedLinks]);

  const [sourceMode, setSourceMode] = useState<"youtube" | "chimera">(() =>
    resolveYouTubeEntry(useMoppet.getState().lesson, loadSavedYouTubeLinks()) ? "youtube" : "chimera",
  );
  const [linkDrawerOpen, setLinkDrawerOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState("");
  const [draftBeatZero, setDraftBeatZero] = useState<string>(() => String(defaultBeatZeroFor(lesson)));
  const [copiedJson, setCopiedJson] = useState(false);

  // Live CHIMERA visual state (updated at 30fps without WebGL or 3D assets)
  const [liveClockSec, setLiveClockSec] = useState(0);
  const [voiceLevels, setVoiceLevels] = useState<Record<string, number>>({});

  const ytMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const beatZeroRef = useRef<number>(activeYt?.beatZeroSec ?? LEAD_IN);
  beatZeroRef.current = activeYt?.beatZeroSec ?? LEAD_IN;

  // Sync mode when switching songs
  useEffect(() => {
    const resolved = resolveYouTubeEntry(lesson, savedLinks);
    setDraftUrl(resolved?.videoId ?? "");
    setDraftBeatZero(String(resolved?.beatZeroSec ?? defaultBeatZeroFor(lesson)));
    setSourceMode(resolved ? "youtube" : "chimera");
  }, [lesson, savedLinks]);

  const usingYouTube = sourceMode === "youtube" && Boolean(activeYt?.videoId);

  // Sync Master rotary knob volume to YouTube player
  useEffect(() => {
    if (usingYouTube && ytReadyRef.current && ytPlayerRef.current) {
      ytPlayerRef.current.setVolume(Math.round(Math.max(0, Math.min(1, masterVolume)) * 100));
    }
  }, [masterVolume, usingYouTube]);

  // Mount & drive YT.Player when in YouTube mode; detach cleanly when in Live CHIMERA mode
  useEffect(() => {
    if (!usingYouTube || !activeYt?.videoId) {
      setExternalStageClock(null);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore iframe teardown error
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const videoId = activeYt.videoId;

    const toScoreSec = (ytSec: number) => Math.max(0, ytSec - beatZeroRef.current + LEAD_IN);
    const toYtSec = (scoreSec: number) => Math.max(0, scoreSec - LEAD_IN + beatZeroRef.current);

    const makeDriver = () => ({
      getTime: () => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return 0;
        return toScoreSec(p.getCurrentTime() || 0);
      },
      getDuration: () => {
        const p = ytPlayerRef.current;
        const scoreDur = pieceSeconds(useMoppet.getState().piece);
        if (!p || !ytReadyRef.current) return scoreDur;
        const ytDur = p.getDuration() || 0;
        return ytDur > 0 ? Math.max(scoreDur, toScoreSec(ytDur)) : scoreDur;
      },
      getStatus: (): Status => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return "idle";
        return mapYtStateToStatus(p.getPlayerState());
      },
      play: (startSec?: number) => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return;
        if (typeof startSec === "number") {
          p.seekTo(toYtSec(startSec), true);
        }
        p.playVideo();
      },
      pause: () => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return;
        p.pauseVideo();
      },
      stop: () => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return;
        p.pauseVideo();
        p.seekTo(toYtSec(0), true);
      },
      seek: (scoreSec: number) => {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return;
        p.seekTo(toYtSec(scoreSec), true);
      },
    });

    const syncLoop = () => {
      if (cancelled) return;
      const p = ytPlayerRef.current;
      if (p && ytReadyRef.current) {
        const st = mapYtStateToStatus(p.getPlayerState());
        const scoreSec = toScoreSec(p.getCurrentTime() || 0);
        const dur = Math.max(
          pieceSeconds(useMoppet.getState().piece),
          p.getDuration() > 0 ? toScoreSec(p.getDuration()) : 0,
        );
        const cur = useEnsemble.getState();
        if (st === "playing" && cur.loopRange && scoreSec >= cur.loopRange.endSec) {
          p.seekTo(toYtSec(cur.loopRange.startSec), true);
        } else if (
          cur.status !== st ||
          Math.abs(cur.time - scoreSec) > 0.025 ||
          Math.abs(cur.duration - dur) > 0.1
        ) {
          useEnsemble.setState({ status: st, time: scoreSec, duration: dur });
        }
        setLiveClockSec(scoreSec);
      }
      rafId = requestAnimationFrame(syncLoop);
    };

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytMountRef.current) return;
        ytMountRef.current.replaceChildren();
        const host = document.createElement("div");
        ytMountRef.current.appendChild(host);
        const driver = makeDriver();
        ytPlayerRef.current = new YT.Player(host, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              ev.target.setVolume(Math.round(Math.max(0, Math.min(1, useAudio.getState().volume)) * 100));
              setExternalStageClock(driver);
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const st = mapYtStateToStatus(ev.data);
              const scoreSec = toScoreSec(ev.target.getCurrentTime() || 0);
              useEnsemble.setState({
                status: st,
                time: scoreSec,
                message:
                  st === "playing"
                    ? "YouTube broadcast · score & MIDI synced."
                    : st === "paused"
                      ? "YouTube paused."
                      : "YouTube ready.",
              });
            },
            onError: (ev) => {
              if (cancelled) return;
              useEnsemble.setState({
                status: "idle",
                message: `YouTube player error (${ev.data}). Switch to Live CHIMERA or check video ID.`,
              });
            },
          },
        });
        rafId = requestAnimationFrame(syncLoop);
      })
      .catch((err) => {
        if (!cancelled) {
          useEnsemble.setState({
            message: `YouTube unavailable (${err instanceof Error ? err.message : String(err)}). Using Live CHIMERA.`,
          });
          setSourceMode("chimera");
        }
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      setExternalStageClock(null);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
    };
  }, [usingYouTube, activeYt?.videoId]);

  // Lightweight 2D Lyric & Airway Visualizer loop when in Live CHIMERA mode
  useEffect(() => {
    if (usingYouTube) return;
    let raf = 0;
    let lastUi = 0;
    const step = (now: number) => {
      if (now - lastUi >= 33) {
        lastUi = now;
        const clk = livePlaybackClock();
        const t = clk.status === "playing" ? clk.timeSec : useEnsemble.getState().time;
        setLiveClockSec(t);
        const m = useMoppet.getState();
        const nextLevels: Record<string, number> = {};
        const lp = !clk.performing ? livePose() : null;
        m.voices.forEach((v, idx) => {
          const p = lp && idx === m.selected ? lp : pose(v.id);
          nextLevels[v.id] = p.singing ? Math.max(0.18, p.level, p.open * 0.85) : 0;
        });
        setVoiceLevels(nextLevels);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [usingYouTube]);

  const nameMap = useMemo(() => {
    const out: Record<string, string> = {};
    for (const v of voices) {
      out[v.id] = studio404 ? studio404Name(v.id, v.name) : v.name;
    }
    return out;
  }, [voices, studio404]);

  const captions = useMemo(() => captionsFor(piece, nameMap), [piece, nameMap]);
  const currentCaption = useMemo(
    () => captions.find((c) => liveClockSec >= c.start - 0.12 && liveClockSec <= c.end + 0.25) ?? null,
    [captions, liveClockSec],
  );
  const nextCaption = useMemo(
    () => captions.find((c) => c.start > liveClockSec + 0.12) ?? null,
    [captions, liveClockSec],
  );

  const stageSingers = useMemo(
    () =>
      voices.filter(
        (v, idx) =>
          idx === selectedIdx ||
          piece.tracks.some((t) => t.id === v.id && t.events.length > 0) ||
          piece.stage?.includes(v.id),
      ),
    [voices, selectedIdx, piece],
  );

  const barInfo = useMemo(() => {
    const ms = measures(piece);
    const total = Math.max(1, ms.length);
    const beat = Math.max(0, (liveClockSec - LEAD_IN) / beatSeconds(piece));
    const idx = ms.findIndex((m) => beat >= m.start && beat < m.end);
    return { bar: idx >= 0 ? idx + 1 : 1, total };
  }, [piece, liveClockSec]);

  const handleSaveLink = () => {
    const id = extractYouTubeVideoId(draftUrl);
    if (!id) return;
    const offset = Number(draftBeatZero);
    const next = saveYouTubeLink(lesson, {
      videoId: id,
      beatZeroSec: Number.isFinite(offset) ? offset : defaultBeatZeroFor(lesson),
      title: piece.title,
    });
    stop();
    setSavedLinks(next);
    setSourceMode("youtube");
    setLinkDrawerOpen(false);
  };

  const handleClearLink = () => {
    const next = saveYouTubeLink(lesson, null);
    stop();
    setSavedLinks(next);
    setDraftUrl("");
    setSourceMode("chimera");
    setLinkDrawerOpen(false);
  };

  const handleCopyJsonSnippet = () => {
    const id = extractYouTubeVideoId(draftUrl) || activeYt?.videoId || "VIDEO_ID_HERE";
    const offset = Number(draftBeatZero);
    const snippet = JSON.stringify(
      {
        [lesson]: {
          videoId: id,
          beatZeroSec: Number.isFinite(offset) ? offset : defaultBeatZeroFor(lesson),
          title: piece.title,
        },
      },
      null,
      2,
    );
    void navigator.clipboard?.writeText(snippet);
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1600);
  };

  return (
    <div
      data-testid="youtube-reader-stage"
      className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#0E0D0B] text-[#F4EFE6]"
    >
      {/* Top Broadcast Mode Bar */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-1.5 border-b border-[#2C2822] bg-[#151310]/95 px-2.5 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`size-2 shrink-0 rounded-full ${
              usingYouTube ? "bg-[#EF4444]" : "bg-[#34D399]"
            }`}
          />
          <span className="truncate font-semibold text-[#F4EFE6]">{piece.title}</span>
          <span className="hidden font-mono text-[11px] text-[#A89F91] sm:inline">
            {piece.key} {piece.mode} · {piece.bpm} BPM · Bar {barInfo.bar}/{barInfo.total}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <div className="inline-flex rounded-md border border-[#353029] bg-[#0C0B09] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                if (activeYt?.videoId) {
                  stop();
                  setSourceMode("youtube");
                } else {
                  setLinkDrawerOpen(true);
                }
              }}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition-colors cursor-pointer ${
                usingYouTube
                  ? "bg-[#991B1B] text-white"
                  : "text-[#B7AEA0] hover:text-[#F4EFE6]"
              }`}
            >
              <Tv className="size-3" />
              YouTube
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode("chimera");
              }}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition-colors cursor-pointer ${
                !usingYouTube
                  ? "bg-[#1F3A30] text-[#34D399]"
                  : "text-[#B7AEA0] hover:text-[#F4EFE6]"
              }`}
            >
              <Radio className="size-3" />
              Live CHIMERA
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLinkDrawerOpen((v) => !v)}
            title="Link or configure YouTube video for this song"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
              linkDrawerOpen
                ? "border-[#D9A75C] bg-[#282219] text-[#D9A75C]"
                : "border-[#353029] bg-[#161411] text-[#D8D0C3] hover:border-[#D9A75C]"
            }`}
          >
            <Link2 className="size-3" />
            {activeYt?.videoId ? "YT Sync" : "Link YT"}
          </button>
        </div>
      </div>

      {/* Inline YouTube Link & Offset Configuration Drawer */}
      {linkDrawerOpen && (
        <div className="z-30 flex flex-col gap-2 border-b border-[#3B342B] bg-[#1B1814] p-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="Paste YouTube URL or 11-char videoId (e.g. https://youtu.be/...)"
              className="min-w-[200px] flex-1 rounded-md border border-[#3B362E] bg-[#0D0C0A] px-2.5 py-1.5 font-mono text-xs text-[#F4EFE6] placeholder:text-[#787064]"
            />
            <label className="flex items-center gap-1.5 text-[11px] text-[#C8BFB0]">
              <span>Beat 0 (s):</span>
              <input
                type="number"
                step="0.05"
                value={draftBeatZero}
                onChange={(e) => setDraftBeatZero(e.target.value)}
                className="w-18 rounded-md border border-[#3B362E] bg-[#0D0C0A] px-2 py-1.5 font-mono text-xs text-[#D9A75C]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#9E9484]">
              Syncs YouTube clock directly to VexFlow Sheet Music &amp; Scrolling MIDI Ribbon (`songs/youtube.json`).
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleCopyJsonSnippet}
                className="border-[#3B362E] bg-[#121110] text-[#F4EFE6]"
              >
                {copiedJson ? <Check className="size-3 text-[#34D399]" /> : <Copy className="size-3" />}
                {copiedJson ? "Copied JSON" : "Copy JSON"}
              </Button>
              {activeYt?.videoId && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={handleClearLink}
                  className="border-[#4A2926] bg-[#1D1211] text-[#FCA5A5]"
                >
                  <Trash2 className="size-3" />
                  Unlink
                </Button>
              )}
              <Button
                type="button"
                size="xs"
                disabled={!extractYouTubeVideoId(draftUrl)}
                onClick={handleSaveLink}
                className="bg-[#D9A75C] font-bold text-[#16120D] hover:bg-[#E5B86E]"
              >
                Sync YouTube
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main 16:9 Stage Body */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {usingYouTube ? (
          <div ref={ytMountRef} className="h-full w-full flex-1 bg-black [&>iframe]:h-full [&>iframe]:w-full" />
        ) : (
          <div className="flex h-full w-full flex-1 flex-col justify-between bg-[radial-gradient(circle_at_50%_22%,#262019_0%,#110F0D_72%)] p-3.5">
            {/* Active Cast Airway Pulse Strip */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {stageSingers.map((v) => {
                const lvl = voiceLevels[v.id] ?? 0;
                const active = lvl > 0.05;
                const label = nameMap[v.id] ?? v.name;
                return (
                  <div
                    key={v.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all ${
                      active
                        ? "border-[#D9A75C] bg-[#2B2318] text-[#FAF5EB] shadow-sm"
                        : "border-[#2D2923] bg-[#151310]/85 text-[#9E9484]"
                    }`}
                  >
                    <span
                      className="size-2.5 rounded-full transition-transform"
                      style={{
                        backgroundColor: v.color,
                        transform: `scale(${active ? 1 + Math.min(0.65, lvl * 0.8) : 1})`,
                      }}
                    />
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>

            {/* Center Synchronized Studio 404 Broadcast Lyric Card */}
            <div className="my-auto flex flex-col items-center justify-center gap-2 px-3 text-center">
              {currentCaption ? (
                <>
                  <span className="rounded-full border border-[#493D2D] bg-[#211C15] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#D9A75C]">
                    {currentCaption.who}
                  </span>
                  <p className="m-0 max-w-lg font-serif text-lg font-bold leading-snug text-[#FAF5EB] sm:text-xl">
                    “{currentCaption.text}”
                  </p>
                </>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[#34302A] bg-[#181613] px-3 py-1 font-mono text-[11px] text-[#D9A75C]">
                    <Music2 className="size-3.5 text-[#34D399]" />
                    STUDIO 404 · LIVE CHIMERA VOCAL SYNTHESIS
                  </div>
                  <p className="m-0 max-w-md text-xs text-[#B7AEA0]">
                    {nextCaption
                      ? `Up next (${nextCaption.who}): “${nextCaption.text}”`
                      : "Press Play below or click any bar on the Sheet Music to hear the Moppets sing live—or click Link YT to sync a YouTube video."}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom 20-Band Vector Level Visualizer */}
            <div className="flex h-7 items-end justify-center gap-1 px-4" aria-hidden="true">
              {Array.from({ length: 20 }, (_, i) => {
                const singer = stageSingers[i % Math.max(1, stageSingers.length)];
                const base = singer ? voiceLevels[singer.id] ?? 0 : 0;
                const wave = base > 0 ? Math.max(0.18, Math.min(1, base * (0.65 + 0.35 * Math.sin(liveClockSec * 14 + i * 0.9)))) : 0.12;
                return (
                  <span
                    key={i}
                    className="w-1.5 rounded-t transition-[height] duration-75"
                    style={{
                      height: `${Math.round(wave * 100)}%`,
                      backgroundColor: base > 0 ? (singer?.color ?? "#D9A75C") : "#2C2822",
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
