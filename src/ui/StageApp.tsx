/**
 * Decoupled Studio 404 Explorer & Perform Game HUD (`moppet-choir-e9b.43`, `.45`, `.46`).
 *
 * - Single-hero explorer start: roam anywhere on the connected map (`WASD` / Arrows / click floor).
 * - Stop anywhere & press `Sing` (`Space`): spawns ONLY the selected song's cast around your hero,
 *   plays CHIMERA live with 3D speech bubbles, and folds/disposes guests when stopped (unless Pin Cast is on).
 * - Zero 60 Hz React re-renders: live VU meter & 3D speech bubbles update via direct DOM refs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Columns2,
  Compass,
  Copy,
  Eye,
  EyeOff,
  FoldVertical,
  Keyboard,
  Music,
  Pin,
  Play,
  Rows2,
  Square,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useAudio } from "../audio/audio.ts";
import {
  clampProjectedBubblesToViewport,
  groupProjectedStageBubbles,
  type ViewportSafeInsets,
} from "../choir/bubbles.ts";
import { loadPiece, play, setOnScreenCastIds, stop } from "../choir/ensemble.ts";
import { getSongCastSpec, resolveRiserCastIds } from "../choir/songCasting.ts";
import { getSongWorldId } from "../choir/songs.ts";
import { moppetStore } from "../choir/store.ts";
import type { PerformerRenderMode } from "../core/WorldData.ts";
import {
  StageGame,
  type StageGameCallbacks,
  type StageHudBubble,
  type StageHudCaption,
  type StageUiSnapshot,
} from "../game/StageGame.ts";
import { useController, useEnsemble, useMoppet } from "./choirStores.ts";
import { ResponsiveSheetMusic } from "./cuebox/ResponsiveSheetMusic.tsx";
import { MidiPanel } from "./MidiPanel.tsx";
import { buildCatalog } from "./SongNavigator.tsx";
import { StudioMapRadar } from "./StudioMapRadar.tsx";

export type LightingPresetId = "arena_2900k" | "standby_5600k" | "blackout_0" | "lobby_2800k";

const LIGHTING_PRESETS: readonly { id: LightingPresetId; label: string }[] = [
  { id: "arena_2900k", label: "2900K Arena" },
  { id: "standby_5600k", label: "5600K Standby" },
  { id: "blackout_0", label: "0% Blackout" },
  { id: "lobby_2800k", label: "2800K Lobby" },
];

type StageGameWithLighting = StageGame & {
  setLightingPreset?: (id: LightingPresetId) => void;
};

type StageUiWithLighting = StageUiSnapshot & {
  lightingPreset?: LightingPresetId;
};

const DEFAULT_WORLD_URL = "/worlds/studio-404/world.json";

function resolveWorldManifestUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const w = params.get("world")?.trim();
  if (w && /^[a-z0-9-]+$/i.test(w)) {
    return `/worlds/${w}/world.json`;
  }
  return DEFAULT_WORLD_URL;
}

function formatActiveSceneScaleBadge(mode: string, performing: boolean): string {
  if (performing) return `Stage ${mode}`;
  if (mode === "1:1") return "Walk 1:1";
  return `Scale ${mode}`;
}

function formatScaleOptionLabel(mode: string): string {
  if (mode === "1:1") return "Walk 1:1";
  if (mode === "2.5x") return "Stage 2.5x";
  return `Scale ${mode}`;
}

interface BubbleDomNode {
  readonly root: HTMLDivElement;
  readonly railEl: HTMLDivElement;
  readonly pipsEl: HTMLDivElement;
  readonly nameSpan: HTMLSpanElement;
  readonly countSpan: HTMLSpanElement;
  readonly textSpan: HTMLDivElement;
  readonly tailEl: HTMLDivElement;
  lastColorsKey: string;
}

function activeSongCastIds(): string[] {
  const piece = moppetStore.getState().piece;
  const ids: string[] = [];
  for (const tr of piece.tracks) {
    if (tr.events.length > 0 && !ids.includes(tr.id)) {
      ids.push(tr.id);
    }
  }
  if (ids.length === 0 && piece.stage) {
    for (const s of piece.stage) {
      if (s !== "band" && !ids.includes(s)) ids.push(s);
    }
  }
  const riserIds = resolveRiserCastIds(piece, ids);
  for (const rid of riserIds) {
    if (!ids.includes(rid)) ids.push(rid);
  }
  return ids;
}

export function StageApp() {
  const stagePaneRef = useRef<HTMLDivElement | null>(null);
  const topStatusRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<StageGame | null>(null);
  const vuBarRef = useRef<HTMLDivElement | null>(null);
  const bubbleLayerRef = useRef<HTMLDivElement | null>(null);
  const bubbleNodesRef = useRef<Map<string, BubbleDomNode>>(new Map());
  const captionRootRef = useRef<HTMLDivElement | null>(null);
  const captionSpeakerRef = useRef<HTMLSpanElement | null>(null);
  const captionTextRef = useRef<HTMLSpanElement | null>(null);
  const safeInsetsRef = useRef<ViewportSafeInsets>({
    width: 1280,
    height: 720,
    top: 54,
    right: 12,
    bottom: 72,
    left: 12,
  });

  const [ui, setUi] = useState<StageUiSnapshot | null>(null);
  const uiRef = useRef<StageUiSnapshot | null>(null);
  uiRef.current = ui;
  const playRequestTokenRef = useRef(0);
  const stagingRef = useRef(false);
  const hasVisibleCastHookRef = useRef(false);
  const [stagingPerformance, setStagingPerformance] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(
    () => new URLSearchParams(window.location.search).get("cinema") === "1",
  );
  const [castOpen, setCastOpen] = useState(false);
  const [midiOpen, setMidiOpen] = useState(false);
  const [radarOpen, setRadarOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [scoreDock, setScoreDock] = useState<"side" | "bottom">("side");
  const [copiedLayout, setCopiedLayout] = useState(false);
  const [lightingPreset, setLightingPreset] = useState<LightingPresetId>("arena_2900k");

  const lesson = useMoppet((s) => s.lesson);
  const piece = useMoppet((s) => s.piece);
  const setLesson = useMoppet((s) => s.setLesson);
  const studio404 = useMoppet((s) => s.studio404);
  const freshSkitTitle = useMoppet((s) => s.freshSkit?.title);

  const ensembleStatus = useEnsemble((s) => s.status);
  const ensembleMessage = useEnsemble((s) => s.message);
  const midiStatus = useController((s) => s.midi.status);
  const midiInputsCount = useController((s) => s.midi.inputs.length);
  const midiSelectedOutput = useController((s) => s.midi.selectedOutputId);

  // Filter song catalog strictly by world.json universe rules + `.song` header metadata.
  const catalog = useMemo(() => {
    const all = buildCatalog(studio404, freshSkitTitle);
    const exclude = new Set(ui?.excludeSongWorldIds ?? []);
    const include = new Set(ui?.includeSongWorldIds ?? []);
    if (exclude.size === 0 && include.size === 0) return all;
    return all.filter((entry) => {
      const wid =
        getSongWorldId(entry.id) ??
        getSongWorldId(entry.title) ??
        getSongCastSpec(entry.title)?.worldId;
      if (include.size > 0) return Boolean(wid && include.has(wid));
      if (wid && exclude.has(wid)) return false;
      return true;
    });
  }, [studio404, freshSkitTitle, ui?.excludeSongWorldIds, ui?.includeSongWorldIds]);

  // Keep active lesson inside the active universe catalog.
  useEffect(() => {
    if (catalog.length > 0 && !catalog.some((entry) => entry.id === lesson)) {
      setLesson(catalog[0]!.id);
    }
  }, [catalog, lesson, setLesson]);

  // Sync lighting preset from engine snapshot when Relay exposes it.
  useEffect(() => {
    const snapPreset = (ui as StageUiWithLighting | null)?.lightingPreset;
    if (snapPreset) {
      setLightingPreset(snapPreset);
    }
  }, [ui]);

  // Keep drawers and bubble safe insets anchored strictly clear of top HUD, bottom cue dock, and open side drawers.
  useEffect(() => {
    const pane = stagePaneRef.current;
    if (!pane) return;
    const dock = dockRef.current;
    const topStatus = topStatusRef.current;
    const updateInsets = () => {
      const paneRect = pane.getBoundingClientRect();
      const paneW = Math.max(1, pane.clientWidth);
      const paneH = Math.max(1, pane.clientHeight);
      const dockHeight = !cinemaMode && dock ? Math.ceil(dock.getBoundingClientRect().height) : 0;
      const topHudBottom =
        !cinemaMode && topStatus ? Math.ceil(topStatus.getBoundingClientRect().bottom - paneRect.top) : 0;
      const rightClearance =
        !cinemaMode && (castOpen || midiOpen) && paneW > 620 ? (midiOpen ? 376 : 340) : 12;
      const leftClearance = !cinemaMode && radarOpen && paneW > 620 ? 376 : 12;
      pane.style.setProperty("--dock-offset", `${dockHeight + 20}px`);
      safeInsetsRef.current = {
        width: paneW,
        height: paneH,
        top: cinemaMode ? 48 : Math.max(52, topHudBottom + 10),
        right: rightClearance,
        bottom: cinemaMode ? 16 : Math.max(56, dockHeight + (paneW < 520 ? 70 : 50)),
        left: leftClearance,
      };
    };
    updateInsets();
    const ro = new ResizeObserver(updateInsets);
    ro.observe(pane);
    if (dock) ro.observe(dock);
    if (topStatus) ro.observe(topStatus);
    return () => ro.disconnect();
  }, [cinemaMode, scoreOpen, scoreDock, castOpen, midiOpen, radarOpen, Boolean(ui), Boolean(ensembleMessage)]);

  const handleTogglePlay = useCallback(() => {
    const status = useEnsemble.getState().status;
    const active =
      stagingRef.current ||
      status === "playing" ||
      status === "buffering" ||
      status === "preparing" ||
      status === "rendering" ||
      Boolean(uiRef.current?.performing);
    if (active) {
      playRequestTokenRef.current++;
      stagingRef.current = false;
      setStagingPerformance(false);
      stop();
      gameRef.current?.stopPerformance();
      setOnScreenCastIds(null);
      return;
    }
    const game = gameRef.current;
    if (!game) return;
    const token = ++playRequestTokenRef.current;
    const castIds = activeSongCastIds();
    stagingRef.current = true;
    setStagingPerformance(true);
    void game
      .startPerformance(castIds)
      .then(() => {
        if (token !== playRequestTokenRef.current) return;
        const snap = uiRef.current;
        if (snap) {
          const visibleIds = new Set(snap.cast.filter((c) => c.visible).map((c) => c.id));
          setOnScreenCastIds(visibleIds);
          if (visibleIds.size === 0) return;
        }
        void play(() => useAudio.getState().start());
      })
      .finally(() => {
        if (token === playRequestTokenRef.current) {
          stagingRef.current = false;
          setStagingPerformance(false);
        }
      });
  }, []);

  // Global [M] radar hotkey + capture-phase dropdown guard so N, M, F, H, Space never trigger native <select> typeahead.
  useEffect(() => {
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLSelectElement) {
        if (e.key === "Escape") {
          target.blur();
          return;
        }
        if (
          e.code === "KeyM" ||
          e.code === "KeyN" ||
          e.code === "KeyF" ||
          e.code === "KeyH" ||
          e.code === "Space"
        ) {
          e.preventDefault();
          e.stopPropagation();
          target.blur();
          if (e.code === "KeyM") {
            setRadarOpen((prev) => !prev);
          } else if (e.code === "KeyN") {
            setScoreOpen((prev) => !prev);
          } else if (e.code === "KeyH") {
            setCinemaMode((prev) => !prev);
          } else if (e.code === "Space") {
            handleTogglePlay();
          } else if (e.code === "KeyF") {
            const snap = uiRef.current;
            const visible = snap?.cast.filter((c) => c.visible) ?? [];
            const pool = visible.length > 0 ? visible : snap?.cast ?? [];
            const allGlb = pool.length > 0 && pool.every((c) => c.mode === "glb");
            if (snap && !allGlb) {
              gameRef.current?.setFolded(!snap.folded);
            }
          }
        }
        return;
      }
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === "KeyM") {
        setRadarOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDownCapture, true);
    return () => window.removeEventListener("keydown", onKeyDownCapture, true);
  }, [handleTogglePlay]);

  const isPlaying =
    stagingPerformance ||
    ensembleStatus === "playing" ||
    ensembleStatus === "buffering" ||
    ensembleStatus === "preparing" ||
    ensembleStatus === "rendering";

  // Automatically fold & despawn unpinned guests and clear visibility gate when a song naturally ends.
  useEffect(() => {
    if ((ensembleStatus === "ended" || ensembleStatus === "idle") && !stagingRef.current) {
      gameRef.current?.stopPerformance();
      setOnScreenCastIds(null);
    }
  }, [ensembleStatus]);

  const syncBubblesDom = useCallback(
    (
      bubbles: readonly StageHudBubble[],
      masterLevel: number,
      caption: StageHudCaption | null = null,
    ) => {
      if (vuBarRef.current) {
        vuBarRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, masterLevel))})`;
      }

      const capRoot = captionRootRef.current;
      if (capRoot) {
        if (caption && caption.text) {
          capRoot.style.display = "inline-flex";
          capRoot.style.borderColor = caption.color;
          if (captionSpeakerRef.current) {
            if (captionSpeakerRef.current.textContent !== caption.speaker) {
              captionSpeakerRef.current.textContent = caption.speaker;
            }
            captionSpeakerRef.current.style.color = caption.color;
          }
          if (captionTextRef.current && captionTextRef.current.textContent !== caption.text) {
            captionTextRef.current.textContent = caption.text;
          }
        } else {
          capRoot.style.display = "none";
        }
      }

      const layer = bubbleLayerRef.current;
      if (!layer) return;

      const map = bubbleNodesRef.current;
      const seen = new Set<string>();
      const { groups, headAnchors } = groupProjectedStageBubbles(bubbles);
      const active: { g: (typeof groups)[number]; node: BubbleDomNode }[] = [];

      const maxBubbleWidth = Math.min(
        276,
        Math.max(
          160,
          safeInsetsRef.current.width - safeInsetsRef.current.left - safeInsetsRef.current.right - 8,
        ),
      );
      for (const g of groups) {
        seen.add(g.key);
        let node = map.get(g.key);
        if (!node) {
          const root = document.createElement("div");
          root.className =
            "pointer-events-none absolute left-0 top-0 rounded-[3px] border text-xs shadow-xl backdrop-blur-sm";
          root.style.background = "linear-gradient(180deg, #1d1813 0%, #15120f 100%)";
          root.style.color = "#F4ECE0";
          root.style.maxWidth = `${maxBubbleWidth}px`;
          root.style.minWidth = "124px";
          root.style.willChange = "transform";
          root.style.boxShadow =
            "0 10px 24px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255, 240, 214, 0.08)";

          // Left vertical Studio 404 cue-rail accent stripe
          const railEl = document.createElement("div");
          railEl.className = "pointer-events-none absolute inset-y-0 left-0 w-[3px] rounded-l-[2px]";

          // Top registration header strip (Dymo/cue-card tape)
          const headerEl = document.createElement("div");
          headerEl.className =
            "flex items-center justify-between gap-2 border-b border-stone-800/90 bg-[#221c16]/90 pl-2.5 pr-2 py-0.5";

          const leftHdr = document.createElement("div");
          leftHdr.className = "flex min-w-0 items-center gap-1.5";
          const pipsEl = document.createElement("div");
          pipsEl.className = "flex shrink-0 items-center gap-0.5";
          const nameSpan = document.createElement("span");
          nameSpan.className = "truncate text-[10px] font-bold uppercase tracking-[0.09em]";
          leftHdr.append(pipsEl, nameSpan);

          const countSpan = document.createElement("span");
          countSpan.className =
            "shrink-0 rounded-[2px] border border-amber-300/25 bg-[#16120e] px-1 py-0 text-[9px] font-mono font-semibold text-amber-200/85";
          headerEl.append(leftHdr, countSpan);

          const textSpan = document.createElement("div");
          textSpan.className = "pl-2.5 pr-2.5 py-1.5 text-[12px] font-medium leading-snug text-[#F6EFE2]";

          const tailEl = document.createElement("div");
          tailEl.className = "pointer-events-none absolute h-2 w-2";
          tailEl.style.background = "#171310";

          root.append(railEl, headerEl, textSpan, tailEl);
          layer.appendChild(root);
          node = { root, railEl, pipsEl, nameSpan, countSpan, textSpan, tailEl, lastColorsKey: "" };
          map.set(g.key, node);
        }

        node.root.style.display = "block";
        node.root.style.maxWidth = `${maxBubbleWidth}px`;
        node.root.style.borderColor = g.count > 1 ? "rgba(217, 167, 92, 0.55)" : g.accentColor;

        const colorsKey = g.speakerColors.join("|");
        if (node.lastColorsKey !== colorsKey) {
          node.lastColorsKey = colorsKey;
          node.railEl.style.background =
            g.speakerColors.length > 1
              ? `linear-gradient(180deg, ${g.speakerColors.join(", ")})`
              : g.accentColor;
          node.pipsEl.replaceChildren(
            ...g.speakerColors.slice(0, 4).map((col) => {
              const pip = document.createElement("span");
              pip.className = "inline-block h-1.5 w-1.5 rounded-full";
              pip.style.backgroundColor = col;
              return pip;
            }),
          );
        }

        if (node.nameSpan.textContent !== g.speakerLabel) {
          node.nameSpan.textContent = g.speakerLabel;
          node.nameSpan.style.color = g.count > 1 ? "#FDE68A" : g.accentColor;
        }
        const badgeText = g.count > 1 ? `${g.count} VOICES` : "";
        if (node.countSpan.textContent !== badgeText) {
          node.countSpan.textContent = badgeText;
        }
        node.countSpan.style.display = g.count > 1 ? "inline-block" : "none";

        if (node.textSpan.textContent !== g.text) {
          node.textSpan.textContent = g.text;
        }
        active.push({ g, node });
      }

      for (const [id, node] of map) {
        if (!seen.has(id)) {
          node.root.style.display = "none";
        }
      }

      if (active.length === 0) return;

      const measured = active.map(({ g, node }) => ({
        id: g.key,
        anchorX: g.anchorX,
        anchorY: g.anchorY,
        width: node.root.offsetWidth || 180,
        height: node.root.offsetHeight || 42,
      }));
      const placed = clampProjectedBubblesToViewport(measured, safeInsetsRef.current, headAnchors);
      const byId = new Map(placed.map((p) => [p.id, p]));

      for (const { g, node } of active) {
        const pos = byId.get(g.key);
        if (!pos) continue;
        const borderCol = g.count > 1 ? "rgba(217, 167, 92, 0.55)" : g.accentColor;
        node.root.style.transform = `translate3d(${Math.round(pos.leftPx)}px, ${Math.round(pos.topPx)}px, 0)`;

        node.tailEl.style.top = "";
        node.tailEl.style.bottom = "";
        node.tailEl.style.left = "";
        node.tailEl.style.right = "";
        node.tailEl.style.borderTop = "none";
        node.tailEl.style.borderRight = "none";
        node.tailEl.style.borderBottom = "none";
        node.tailEl.style.borderLeft = "none";

        if (pos.tailSide === "top") {
          node.tailEl.style.top = "-4.5px";
          node.tailEl.style.left = `${Math.round(pos.tailOffsetPx)}px`;
          node.tailEl.style.transform = "translateX(-50%) rotate(45deg)";
          node.tailEl.style.borderTop = `1px solid ${borderCol}`;
          node.tailEl.style.borderLeft = `1px solid ${borderCol}`;
        } else if (pos.tailSide === "left") {
          node.tailEl.style.left = "-4.5px";
          node.tailEl.style.top = `${Math.round(pos.tailOffsetPx)}px`;
          node.tailEl.style.transform = "translateY(-50%) rotate(45deg)";
          node.tailEl.style.borderBottom = `1px solid ${borderCol}`;
          node.tailEl.style.borderLeft = `1px solid ${borderCol}`;
        } else if (pos.tailSide === "right") {
          node.tailEl.style.right = "-4.5px";
          node.tailEl.style.top = `${Math.round(pos.tailOffsetPx)}px`;
          node.tailEl.style.transform = "translateY(-50%) rotate(45deg)";
          node.tailEl.style.borderTop = `1px solid ${borderCol}`;
          node.tailEl.style.borderRight = `1px solid ${borderCol}`;
        } else {
          node.tailEl.style.bottom = "-4.5px";
          node.tailEl.style.left = `${Math.round(pos.tailOffsetPx)}px`;
          node.tailEl.style.transform = "translateX(-50%) rotate(45deg)";
          node.tailEl.style.borderRight = `1px solid ${borderCol}`;
          node.tailEl.style.borderBottom = `1px solid ${borderCol}`;
        }
      }
    },
    [],
  );

  // Mount isolated Three.js single-runtime engine once.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const callbacks: StageGameCallbacks = {
      onUiChange: (snapshot) => {
        uiRef.current = snapshot;
        setUi(snapshot);
        if (!hasVisibleCastHookRef.current) {
          if (snapshot.performing) {
            setOnScreenCastIds(new Set(snapshot.cast.filter((c) => c.visible).map((c) => c.id)));
          } else {
            setOnScreenCastIds(null);
          }
        }
      },
      onVisibleCastChange: (visibleCastIds: ReadonlySet<string>) => {
        hasVisibleCastHookRef.current = true;
        setOnScreenCastIds(visibleCastIds);
      },
      onFrameOverlay: syncBubblesDom,
      onTogglePlay: handleTogglePlay,
      onToggleCinema: () => setCinemaMode((prev) => !prev),
      onToggleScore: () => setScoreOpen((prev) => !prev),
    };
    const game = new StageGame(canvas, callbacks);
    gameRef.current = game;

    void game.loadWorld(resolveWorldManifestUrl()).catch((err) => {
      console.error("[StageApp] World load failed:", err);
    });

    return () => {
      playRequestTokenRef.current++;
      stagingRef.current = false;
      gameRef.current = null;
      setOnScreenCastIds(null);
      game.dispose();
      if (bubbleLayerRef.current) {
        bubbleLayerRef.current.replaceChildren();
      }
      bubbleNodesRef.current.clear();
    };
  }, [handleTogglePlay, syncBubblesDom]);

  // Load new song into CHIMERA; if already performing, respawn the new song's cast live right here.
  useEffect(() => {
    loadPiece(piece);
    const status = useEnsemble.getState().status;
    if (status === "playing" || status === "buffering") {
      void gameRef.current?.startPerformance(activeSongCastIds());
    }
  }, [piece]);

  const handleCopyLayout = useCallback(() => {
    const json = gameRef.current?.exportLayoutJson();
    if (!json) return;
    void navigator.clipboard?.writeText(json).then(() => {
      setCopiedLayout(true);
      window.setTimeout(() => setCopiedLayout(false), 1800);
    });
  }, []);

  const handleSetAllMode = useCallback((mode: PerformerRenderMode) => {
    if (mode === "glb" && gameRef.current) {
      gameRef.current.setFolded(false);
    }
    void gameRef.current?.setAllPerformersMode(mode);
  }, []);

  const handleSetLightingPreset = useCallback((preset: LightingPresetId) => {
    setLightingPreset(preset);
    const game = gameRef.current as StageGameWithLighting | null;
    if (typeof game?.setLightingPreset === "function") {
      game.setLightingPreset(preset);
    }
    const win = window as unknown as {
      __THREE_GAME_TEST_HOOKS__?: { setLightingPreset?: (id: LightingPresetId) => void };
      __STAGE_GAME__?: { setLightingPreset?: (id: LightingPresetId) => void };
    };
    win.__THREE_GAME_TEST_HOOKS__?.setLightingPreset?.(preset);
    win.__STAGE_GAME__?.setLightingPreset?.(preset);
  }, []);

  const visibleCast = ui ? ui.cast.filter((c) => c.visible) : [];
  const castModePool = visibleCast.length > 0 ? visibleCast : ui?.cast ?? [];
  const allGlbMode = castModePool.length > 0 && castModePool.every((c) => c.mode === "glb");
  const allPaperMode = castModePool.length > 0 && castModePool.every((c) => c.mode === "papercraft");
  const canFold = !allGlbMode;
  const isFoldedActive = canFold && Boolean(ui?.folded);
  const onstageCount = visibleCast.length > 0 ? visibleCast.length : ui?.spawnedCount ?? 0;
  const scaleBadgeLabel = ui ? formatActiveSceneScaleBadge(ui.scaleMode, ui.performing) : "";

  return (
    <div
      className={`flex h-screen w-screen overflow-hidden bg-[#14110f] text-[#efe7d8] select-none ${
        !cinemaMode && scoreOpen && scoreDock === "bottom" ? "flex-col" : "flex-row"
      }`}
    >
      {/* Live 3D Stage Pane (flex-1 so Score Stand docks beside/below without covering the stage) */}
      <div
        ref={stagePaneRef}
        data-testid="stage-viewport-pane"
        className="@container relative min-h-0 min-w-0 flex-1 overflow-hidden"
      >
        {/* Isolated WebGL Canvas */}
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none outline-none"
          aria-label="Studio 404 Three.js Stage"
        />

        {/* Zero-React-churn 3D Speech Bubble Layer (scoped strictly to the 3D stage pane) */}
        <div
          ref={bubbleLayerRef}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
        />

        {/* Broadcast Sing Lyric Caption Strip (desktop + 390px mobile visibility guarantee) */}
        <div
          ref={captionRootRef}
          data-testid="sing-lyric-caption"
          style={{ display: "none", bottom: cinemaMode ? "16px" : "var(--dock-offset, 68px)" }}
          className="pointer-events-none absolute left-1/2 z-20 w-max max-w-[min(640px,calc(100%-24px))] -translate-x-1/2 items-center gap-2 rounded border border-amber-300/35 bg-[#16120f]/92 px-3 py-1.5 text-xs shadow-2xl backdrop-blur-md max-sm:px-2.5 max-sm:py-1"
        >
          <span
            ref={captionSpeakerRef}
            className="shrink-0 text-[10px] font-bold uppercase tracking-[0.09em]"
          />
          <span
            ref={captionTextRef}
            className="min-w-0 truncate text-xs font-medium text-[#F6EFE2] max-sm:whitespace-normal max-sm:leading-snug max-sm:text-[11px]"
          />
        </div>

        {/* Cinema Mode Return Pill */}
        {cinemaMode && (
          <button
            type="button"
            onClick={() => setCinemaMode(false)}
            title="Exit Cinema Mode (H)"
            className="absolute top-3 right-3 z-30 flex items-center gap-1.5 rounded border border-amber-400/30 bg-[#181411]/80 px-2.5 py-1 text-xs font-medium text-amber-200 backdrop-blur-sm hover:border-amber-300/60"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>HUD (H)</span>
          </button>
        )}

        {/* Top-Left Explorer Status Strip */}
        {!cinemaMode && ui && (
          <div
            ref={topStatusRef}
            data-testid="top-status-strip"
            className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-x-2 gap-y-0.5 rounded border border-amber-300/20 bg-[#171310]/85 px-2.5 py-1 backdrop-blur-md"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span className="truncate text-xs font-semibold tracking-wide text-amber-100">
              {ui.heroName} · {ui.roomZoneCode} {ui.roomLabel}
            </span>
            {scaleBadgeLabel && (
              <span
                data-testid="scale-mode-badge"
                className={`shrink-0 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  ui.performing
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                    : "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {scaleBadgeLabel}
              </span>
            )}
            <span className="truncate text-[11px] text-stone-400">
              {ui.performing
                ? `Performing (${onstageCount} onstage) · Space Stop`
                : isPlaying
                  ? "Staging cast… · Space Stop"
                  : "Drag-Orbit · WASD / Gamepad · Space Sing"}
            </span>
            {ensembleMessage && (
              <span className="truncate border-l border-stone-700 pl-2 text-[11px] text-amber-300">
                {ensembleMessage}
              </span>
            )}
          </div>
        )}

        {/* Hero & Cast Drawer */}
        {!cinemaMode && castOpen && ui && (
          <aside
            data-testid="hero-cast-drawer"
            style={{ bottom: "var(--dock-offset, 68px)" }}
            className="absolute right-3 z-30 flex max-h-[min(68vh,calc(100%-var(--dock-offset,68px)-56px))] w-80 max-w-[calc(100%-24px)] flex-col rounded-lg border border-amber-300/25 bg-[#171310]/95 shadow-2xl backdrop-blur-md"
          >
          <div className="flex items-center justify-between border-b border-stone-800 px-3 py-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-300" />
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-100">
                Hero & Cast Mode
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCastOpen(false)}
              className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
              aria-label="Close cast drawer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-stone-800 px-3 py-2 text-[11px]">
            <button
              type="button"
              data-testid="cast-all-paper-btn"
              onClick={() => handleSetAllMode("papercraft")}
              className={`rounded border px-2 py-0.5 ${
                allPaperMode
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                  : "border-emerald-400/35 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/60"
              }`}
            >
              All Paper
            </button>
            <button
              type="button"
              data-testid="cast-all-glb-btn"
              onClick={() => handleSetAllMode("glb")}
              className={`rounded border px-2 py-0.5 ${
                allGlbMode
                  ? "border-sky-400 bg-sky-500/25 text-sky-100"
                  : "border-sky-400/35 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60"
              }`}
            >
              All 3D GLB
            </button>
            <button
              type="button"
              data-testid="cast-fold-btn"
              disabled={!canFold}
              aria-pressed={isFoldedActive}
              title={
                canFold
                  ? "Fold/unfold cardstock performers (F)"
                  : "Cardstock fold applies only in Paper mode"
              }
              onClick={() => {
                if (canFold) gameRef.current?.setFolded(!ui.folded);
              }}
              className={`flex items-center gap-1 rounded border px-2 py-0.5 ${
                !canFold
                  ? "cursor-not-allowed border-stone-800 bg-stone-950 text-stone-500 opacity-50"
                  : isFoldedActive
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500"
              }`}
            >
              <FoldVertical className="h-3 w-3" />
              <span>{isFoldedActive ? "Unfold" : "Fold [F]"}</span>
            </button>
            <select
              data-testid="scale-mode-select"
              value={ui.scaleMode}
              onChange={(e) => {
                gameRef.current?.setScaleMode(e.target.value);
                e.currentTarget.blur();
              }}
              aria-label="Scale mode"
              className="ml-auto rounded border border-stone-700 bg-[#221d18] px-1.5 py-0.5 text-[11px] text-amber-100 focus:border-amber-400 focus:outline-none"
            >
              {ui.scaleModes.map((m) => (
                <option key={m} value={m} className="bg-[#221d18] text-amber-100">
                  {formatScaleOptionLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {ui.cast.map((c) => (
              <div
                key={c.id}
                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${
                  c.isHero
                    ? "border-emerald-400/60 bg-emerald-950/35"
                    : c.visible
                      ? "border-amber-400/40 bg-amber-950/25"
                      : "border-stone-800/90 bg-stone-900/60"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: c.color, opacity: c.visible ? 1 : 0.35 }}
                />
                <button
                  type="button"
                  onClick={() => void gameRef.current?.setHero(c.id)}
                  title="Walk the map as this hero"
                  className="flex-1 truncate text-left font-medium text-stone-100 hover:text-amber-200"
                >
                  {c.displayName}
                  {c.isHero && (
                    <span className="ml-1.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                      Hero
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void gameRef.current?.setPerformerMode(
                      c.id,
                      c.mode === "papercraft" ? "glb" : "papercraft",
                    )
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    c.mode === "glb"
                      ? "bg-sky-500/20 text-sky-200"
                      : "bg-emerald-500/20 text-emerald-200"
                  }`}
                >
                  {c.mode === "glb" ? "3D" : "Paper"}
                </button>
              </div>
            ))}
          </div>
        </aside>
      )}

        {/* 11-Zone Studio 404 Map Radar Drawer ([M]) */}
        {!cinemaMode && radarOpen && ui && (
          <StudioMapRadar
            rooms={ui.rooms}
            activeRoomId={ui.roomId}
            activeZoneCode={ui.roomZoneCode}
            heroName={ui.heroName}
            onSelectRoom={(roomId) => void gameRef.current?.switchRoom(roomId)}
            onClose={() => setRadarOpen(false)}
          />
        )}

        {/* Web MIDI Keyboard & Controller Drawer */}
        {!cinemaMode && midiOpen && <MidiPanel onClose={() => setMidiOpen(false)} />}

        {/* Responsive Zero-Overflow Bottom Cue Dock (wraps cleanly at 900px & 50% Split Score View) */}
        {!cinemaMode && (
          <footer
            ref={dockRef}
            data-testid="stage-bottom-dock"
            className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 rounded-lg border border-amber-300/25 bg-[#171310]/92 px-2.5 py-1.5 shadow-2xl backdrop-blur-md max-sm:inset-x-2 max-sm:bottom-2 max-sm:gap-1 max-sm:px-1.5 max-sm:py-1"
          >
          {/* Stop & Spawn Cast / Sing Transport */}
          <button
            type="button"
            data-testid="toggle-play-btn"
            onClick={handleTogglePlay}
            className={`flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1 text-xs font-bold tracking-wide transition ${
              isPlaying
                ? "bg-amber-400 text-[#18120c] hover:bg-amber-300"
                : "bg-emerald-500 text-[#0c1a14] hover:bg-emerald-400"
            }`}
          >
            {isPlaying ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>{isPlaying ? "Stop" : "Sing"}</span>
          </button>

          {/* Honest Live VU Meter (DOM ref transform, 0 React re-renders) */}
          <div
            className="h-2.5 w-10 shrink-0 overflow-hidden rounded-sm border border-stone-700 bg-stone-950 max-sm:w-7"
            title="Live CHIMERA master output level"
          >
            <div
              ref={vuBarRef}
              className="h-full w-full origin-left bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-400"
              style={{ transform: "scaleX(0.02)" }}
            />
          </div>

          {/* Song Selector (universe-filtered via world.json + .song metadata) */}
          <select
            data-testid="song-select"
            value={lesson}
            onChange={(e) => {
              setLesson(e.target.value);
              e.currentTarget.blur();
            }}
            aria-label="Select song or skit"
            title={catalog.find((e) => e.id === lesson)?.label ?? lesson}
            className="min-w-[110px] max-w-[195px] flex-1 basis-[130px] overflow-hidden text-ellipsis whitespace-nowrap rounded border border-stone-700 bg-[#221d18] px-1.5 py-1 text-xs text-amber-100 focus:border-amber-400 focus:outline-none max-sm:min-w-0 max-sm:basis-[105px]"
          >
            {(() => {
              const skits = catalog.filter((e) => e.category === "skit");
              const songs = catalog.filter((e) => e.category !== "skit");
              const splitIdx = songs.findIndex((e) => e.id === "rock-royalty-404");
              const mainSongs = splitIdx > 0 ? songs.slice(0, splitIdx) : songs.slice(0, 33);
              const lateSongs = splitIdx > 0 ? songs.slice(splitIdx) : songs.slice(33);
              const renderOption = (entry: (typeof catalog)[number]) => {
                const optionLabel = entry.label.trim() || entry.title.trim() || entry.id;
                return (
                  <option
                    key={entry.id}
                    value={entry.id}
                    label={optionLabel}
                    className="bg-[#221d18] text-amber-100"
                  >
                    {optionLabel}
                  </option>
                );
              };
              return (
                <>
                  {mainSongs.length > 0 && (
                    <optgroup label="Studio Songs" className="bg-[#1b1713] text-amber-200/80">
                      {mainSongs.map(renderOption)}
                    </optgroup>
                  )}
                  {lateSongs.length > 0 && (
                    <optgroup label="Auditions & Rounds" className="bg-[#1b1713] text-amber-200/80">
                      {lateSongs.map(renderOption)}
                    </optgroup>
                  )}
                  {skits.length > 0 && (
                    <optgroup label="Skits & Roll Calls" className="bg-[#1b1713] text-amber-200/80">
                      {skits.map(renderOption)}
                    </optgroup>
                  )}
                </>
              );
            })()}
          </select>

          {/* Room Warp Selector (walk smoothly between rooms OR jump directly) */}
          {ui && (
            <select
              data-testid="room-select"
              value={ui.roomId}
              onChange={(e) => {
                void gameRef.current?.switchRoom(e.target.value);
                e.currentTarget.blur();
              }}
              aria-label="Select studio room"
              title={`${ui.roomZoneCode} · ${ui.roomLabel}`}
              className="min-w-[110px] max-w-[195px] flex-1 basis-[125px] overflow-hidden text-ellipsis whitespace-nowrap rounded border border-stone-700 bg-[#221d18] px-1.5 py-1 text-xs text-stone-200 focus:border-amber-400 focus:outline-none max-sm:min-w-0 max-sm:basis-[105px]"
            >
              {ui.rooms.map((r) => {
                const roomLabel = `${r.zoneCode} · ${r.label}`;
                return (
                  <option
                    key={r.id}
                    value={r.id}
                    label={roomLabel}
                    className="bg-[#221d18] text-stone-200"
                  >
                    {roomLabel}
                  </option>
                );
              })}
            </select>
          )}

          {/* Compact Camera Preset Selector */}
          {ui && (
            <div className="flex shrink-0 items-center gap-1">
              <Camera className="h-3.5 w-3.5 shrink-0 text-stone-400" />
              <select
                data-testid="camera-select"
                value={ui.cameraId}
                onChange={(e) => {
                  gameRef.current?.setCameraPreset(e.target.value);
                  e.currentTarget.blur();
                }}
                aria-label="Select camera preset"
                className="w-[92px] overflow-hidden text-ellipsis whitespace-nowrap rounded border border-stone-700 bg-[#221d18] px-1.5 py-1 text-xs text-amber-100 focus:border-amber-400 focus:outline-none"
              >
                {ui.cameras.map((cam) => (
                  <option key={cam.id} value={cam.id} className="bg-[#221d18] text-amber-100">
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Compact 1979 Lighting-State Switcher */}
          <div className="flex shrink-0 items-center gap-1">
            <Sun className="h-3.5 w-3.5 shrink-0 text-amber-300/80" />
            <select
              data-testid="lighting-preset-select"
              value={lightingPreset}
              onChange={(e) => {
                handleSetLightingPreset(e.target.value as LightingPresetId);
                e.currentTarget.blur();
              }}
              aria-label="Select 1979 lighting preset"
              title="Switch 1979 Studio 404 stage lighting preset"
              className="w-[112px] overflow-hidden text-ellipsis whitespace-nowrap rounded border border-stone-700 bg-[#221d18] px-1.5 py-1 text-xs text-amber-100 focus:border-amber-400 focus:outline-none"
            >
              {LIGHTING_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#221d18] text-amber-100">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1">
            {ui && (
              <button
                type="button"
                data-testid="toggle-map-radar"
                onClick={() => setRadarOpen((v) => !v)}
                title="Toggle 11-Zone Studio 404 Map Radar (M)"
                className={`flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${
                  radarOpen
                    ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-100"
                    : "border-stone-700 bg-stone-900 text-stone-200 hover:border-amber-400/50"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>Map</span>
                <span className="text-[10px] text-stone-400">[M]</span>
              </button>
            )}

            {ui && (
              <button
                type="button"
                data-testid="toggle-pin-cast"
                onClick={() => gameRef.current?.setPinCast(!ui.pinCast)}
                title="Keep spawned cast onstage after Stop for dragging/blocking"
                className={`flex items-center gap-1 rounded border px-1.5 py-1 text-xs font-medium ${
                  ui.pinCast
                    ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                    : "border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-500"
                }`}
              >
                <Pin className="h-3 w-3" />
                <span>Pin</span>
              </button>
            )}

            <button
              type="button"
              data-testid="toggle-midi-panel"
              onClick={() => {
                setMidiOpen((v) => !v);
                setCastOpen(false);
              }}
              className={`flex items-center gap-1 rounded border px-1.5 py-1 text-xs font-medium ${
                midiOpen || midiStatus === "on"
                  ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                  : "border-stone-700 bg-stone-900 text-stone-200 hover:border-amber-400/60"
              }`}
              title="Web MIDI Keyboard, Launchkey & Real MIDI Out"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>MIDI</span>
              {midiStatus === "on" && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title={`${midiInputsCount} in${midiSelectedOutput ? " · out active" : ""}`} />
              )}
            </button>

            <button
              type="button"
              data-testid="toggle-hero-drawer"
              onClick={() => {
                setCastOpen((v) => !v);
                setMidiOpen(false);
              }}
              className={`flex items-center gap-1 rounded border px-1.5 py-1 text-xs font-medium ${
                castOpen
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                  : "border-stone-700 bg-stone-900 text-stone-200 hover:border-stone-500"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Hero</span>
            </button>

            <button
              type="button"
              data-testid="toggle-score-stand"
              onClick={() => setScoreOpen((v) => !v)}
              className={`flex items-center gap-1 rounded border px-1.5 py-1 text-xs font-medium ${
                scoreOpen
                  ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                  : "border-stone-700 bg-stone-900 text-stone-200 hover:border-stone-500"
              }`}
              title="Toggle Split-View Sheet Music Stand (N)"
            >
              <Music className="h-3.5 w-3.5" />
              <span>Score</span>
            </button>

            <button
              type="button"
              data-testid="copy-layout-json"
              onClick={handleCopyLayout}
              className="flex items-center gap-1 rounded border border-stone-700 bg-stone-900 px-1.5 py-1 text-xs font-medium text-stone-200 hover:border-stone-500"
              title="Copy current stage layout JSON"
            >
              {copiedLayout ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedLayout ? "Copied" : "JSON"}</span>
            </button>

            <button
              type="button"
              data-testid="toggle-cinema-mode"
              onClick={() => setCinemaMode(true)}
              className="flex items-center gap-1 rounded border border-stone-700 bg-stone-900 px-1.5 py-1 text-xs font-medium text-stone-300 hover:border-amber-400/50 hover:text-amber-100"
              title="Cinema Mode — Hide HUD (H)"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="text-[10px]">[H]</span>
            </button>
          </div>
        </footer>
        )}
      </div>

      {/* Docked Split-View VexFlow 5 / VexTab 7 Conductor's Score Stand (never covers the 3D stage) */}
      {!cinemaMode && scoreOpen && (
        <section
          data-testid="score-split-pane"
          className={`flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden bg-[#141210] shadow-2xl ${
            scoreDock === "bottom"
              ? "h-[42vh] min-h-[260px] w-full border-t border-amber-300/25"
              : "h-full w-[46vw] min-w-[340px] max-w-[680px] border-l border-amber-300/25"
          }`}
        >
          <div className="flex items-center justify-between border-b border-stone-800 px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <Music className="h-4 w-4 shrink-0 text-amber-300" />
              <span className="truncate text-xs font-semibold tracking-wide text-amber-100">
                Score Stand · {piece.title}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="toggle-score-dock"
                onClick={() => setScoreDock((d) => (d === "side" ? "bottom" : "side"))}
                title={scoreDock === "side" ? "Dock Score to Bottom Split" : "Dock Score to Side Split"}
                className="flex items-center gap-1 rounded border border-stone-700 bg-stone-900 px-2 py-0.5 text-[11px] font-medium text-stone-300 hover:border-amber-400/50 hover:text-amber-100"
              >
                {scoreDock === "side" ? (
                  <>
                    <Rows2 className="h-3 w-3" />
                    <span>Bottom</span>
                  </>
                ) : (
                  <>
                    <Columns2 className="h-3 w-3" />
                    <span>Side</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setScoreOpen(false)}
                className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
                aria-label="Close score stand"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col p-2">
            <ResponsiveSheetMusic />
          </div>
        </section>
      )}
    </div>
  );
}
