import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAudio } from "../audio/audio.ts";
import { useMoppet, type Lesson } from "./choirStores.ts";
import { isStageWorldId } from "../stage/stageWorlds.ts";
import { useStageWorld } from "../stage/stageWorldStore.ts";

const MoppetRight = lazy(() => import("./MoppetPanel.tsx").then((m) => ({ default: m.MoppetRight })));
const CastGallery = lazy(() => import("./CastGallery.tsx").then((m) => ({ default: m.CastGallery })));
const SizeComparisonPage = lazy(() => import("./SizeComparisonPage.tsx"));
const CharacterInspectorPage = lazy(() =>
  import("./CharacterInspectorPage.tsx").then((m) => ({ default: m.CharacterInspectorPage })),
);
const PlayStudioPage = lazy(() =>
  import("./PlayStudioPage.tsx").then((m) => ({ default: m.PlayStudioPage })),
);
const ChimeraWorkbench = lazy(() => import("@chimera/ui/App.tsx").then((m) => ({ default: m.App })));

type Surface = "play" | "cast" | "scale" | "inspector" | "chimera" | "live";

interface RouteState {
  surface: Surface;
  lessonParam: string | null;
}

function resolveRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  if (params.has("play")) {
    return { surface: "play", lessonParam: params.get("watch") || params.get("act") };
  }
  if (params.has("chimera") || params.has("show")) {
    return { surface: "chimera", lessonParam: null };
  }
  if (params.has("scale")) {
    return { surface: "scale", lessonParam: null };
  }
  if (params.has("inspector")) {
    return { surface: "inspector", lessonParam: null };
  }
  if (params.has("cast")) {
    return { surface: "cast", lessonParam: null };
  }
  return { surface: "live", lessonParam: params.get("watch") || params.get("act") };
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
      useStageWorld.getState().setWorld(qWorld);
    }
  }, [route]);

  return (
    <TooltipProvider>
      <Suspense fallback={null}>
        {route.surface === "play" ? (
          <PlayStudioPage />
        ) : route.surface === "chimera" ? (
          <ChimeraWorkbench />
        ) : route.surface === "cast" ? (
          <CastGallery />
        ) : route.surface === "scale" ? (
          <SizeComparisonPage />
        ) : route.surface === "inspector" ? (
          <CharacterInspectorPage />
        ) : (
          <div className="app text-colors mode-moppet">
            <MoppetRight />
          </div>
        )}
      </Suspense>
    </TooltipProvider>
  );
}
