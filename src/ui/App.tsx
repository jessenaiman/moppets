/**
 * The Moppets app: Unified live interactive CHIMERA + true Three.js 2.5D/3D stage everywhere
 * (localhost AND Vercel), integrating Theater (default, YouTube-ready lyrics & 1080p export)
 * and Studio & MIDI (sheet music, knobs, scrolling MIDI, keyboard) in one seamless shell with
 * zero page reloads on view switching.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAudio } from "../audio/audio.ts";
import { useMoppet, type Lesson } from "../choir/store.ts";
import { isStageWorldId } from "../stage/stageWorlds.ts";
import { useStageView, type AppViewMode } from "../stage/stageViewStore.ts";

const MoppetRight = lazy(() => import("./MoppetPanel.tsx").then((m) => ({ default: m.MoppetRight })));
const CastGallery = lazy(() => import("./CastGallery.tsx").then((m) => ({ default: m.CastGallery })));
const SizeComparisonPage = lazy(() => import("./SizeComparisonPage.tsx"));
const KidsFarmStagePage = lazy(() => import("../kids-farm/KidsFarmStagePage.tsx"));
const SongbookPage = lazy(() => import("./SongbookStoryboardView.tsx").then((m) => ({ default: m.SongbookPage })));
const ChimeraWorkbench = lazy(() => import("@chimera/ui/App.tsx").then((m) => ({ default: m.App })));

type Surface = "cast" | "scale" | "kids" | "songbook" | "chimera" | "live";

interface RouteState {
  surface: Surface;
  viewMode: AppViewMode;
  songbook: string;
  lessonParam: string | null;
}

function resolveRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  if (params.has("chimera") || params.has("show")) {
    return { surface: "chimera", viewMode: "theater", songbook: "", lessonParam: null };
  }
  if (params.has("kids")) {
    return { surface: "kids", viewMode: "theater", songbook: "", lessonParam: null };
  }
  if (params.has("scale")) {
    return { surface: "scale", viewMode: "theater", songbook: "", lessonParam: null };
  }
  if (params.has("cast")) {
    return { surface: "cast", viewMode: "theater", songbook: "", lessonParam: null };
  }
  const songbook = params.get("songbook");
  if (songbook !== null) {
    return { surface: "songbook", viewMode: "theater", songbook: songbook || "found", lessonParam: null };
  }
  const watch = params.get("watch");
  if (watch !== null) {
    return { surface: "live", viewMode: "theater", songbook: "", lessonParam: watch || null };
  }
  const act = params.get("act");
  if (act !== null || params.get("view") === "studio") {
    return { surface: "live", viewMode: "studio", songbook: "", lessonParam: act || null };
  }
  return { surface: "live", viewMode: "theater", songbook: "", lessonParam: null };
}

export function App() {
  const [route, setRoute] = useState<RouteState>(resolveRoute);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRoute());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (route.surface !== "live") return;
    useStageView.getState().setAppView(route.viewMode);
    if (route.lessonParam && useMoppet.getState().lesson !== route.lessonParam) {
      useMoppet.getState().setLesson(route.lessonParam as Lesson);
    }
    const qWorld = new URLSearchParams(window.location.search).get("world");
    if (isStageWorldId(qWorld)) {
      useAudio.getState().setWorld(qWorld);
    }
  }, [route]);

  return (
    <TooltipProvider>
      <Suspense fallback={null}>
        {route.surface === "chimera" ? (
          <ChimeraWorkbench />
        ) : route.surface === "cast" ? (
          <CastGallery />
        ) : route.surface === "scale" ? (
          <SizeComparisonPage />
        ) : route.surface === "kids" ? (
          <KidsFarmStagePage />
        ) : route.surface === "songbook" ? (
          <SongbookPage id={route.songbook} />
        ) : (
          <div className="app text-colors mode-moppet">
            <MoppetRight />
          </div>
        )}
      </Suspense>
    </TooltipProvider>
  );
}
