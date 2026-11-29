import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAudio } from "../audio/audio.ts";
import { useMoppet, type Lesson } from "../choir/store.ts";
import { isStageWorldId } from "../stage/stageWorlds.ts";

const MoppetRight = lazy(() => import("./MoppetPanel.tsx").then((m) => ({ default: m.MoppetRight })));
const CastGallery = lazy(() => import("./CastGallery.tsx").then((m) => ({ default: m.CastGallery })));
const SizeComparisonPage = lazy(() => import("./SizeComparisonPage.tsx"));
const KidsFarmStagePage = lazy(() => import("../kids-farm/KidsFarmStagePage.tsx"));
const SongbookPage = lazy(() => import("./SongbookStoryboardView.tsx").then((m) => ({ default: m.SongbookPage })));
const CharacterInspectorPage = lazy(() =>
  import("./CharacterInspectorPage.tsx").then((m) => ({ default: m.CharacterInspectorPage })),
);
const ChimeraWorkbench = lazy(() => import("@chimera/ui/App.tsx").then((m) => ({ default: m.App })));

type Surface = "cast" | "scale" | "inspector" | "kids" | "songbook" | "chimera" | "live";

interface RouteState {
  surface: Surface;
  songbook: string;
  lessonParam: string | null;
}

function resolveRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  if (params.has("chimera") || params.has("show")) {
    return { surface: "chimera", songbook: "", lessonParam: null };
  }
  if (params.has("kids")) {
    return { surface: "kids", songbook: "", lessonParam: null };
  }
  if (params.has("scale")) {
    return { surface: "scale", songbook: "", lessonParam: null };
  }
  if (params.has("inspector")) {
    return { surface: "inspector", songbook: "", lessonParam: null };
  }
  if (params.has("cast")) {
    return { surface: "cast", songbook: "", lessonParam: null };
  }
  const songbook = params.get("songbook");
  if (songbook !== null) {
    return { surface: "songbook", songbook: songbook || "found", lessonParam: null };
  }
  return { surface: "live", songbook: "", lessonParam: params.get("watch") || params.get("act") };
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
        ) : route.surface === "inspector" ? (
          <CharacterInspectorPage />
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
