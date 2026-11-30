/**
 * Lightweight Studio 404 YouTube + CHIMERA Score Reader App (`reader.html` / Vercel target).
 *
 * Mounts the exact desktop `LiveConsole` (`VintageConsoleHeader`, `VintageControlStrip`,
 * `ResponsiveSheetMusic` / `ChoirScore`, `ScrollingMidiMiniNav`, and `ChimeraMidiKeys`)
 * with `YouTubeReaderStage` instead of the `305 MB` Three.js `.glb`/`.webp` stage assets.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useMoppet, type Lesson } from "../choir/store.ts";
import { buildCatalog } from "../ui/SongNavigator.tsx";
import { LiveConsole } from "../ui/LiveConsole.tsx";
import "../ui/moppet.css";
import { YouTubeReaderStage } from "./YouTubeReaderStage.tsx";

const ChimeraWorkbench = lazy(() => import("@chimera/ui/App.tsx").then((m) => ({ default: m.App })));
const ReviewScreeningView = lazy(() =>
  import("./ReviewScreeningView.tsx").then((m) => ({ default: m.ReviewScreeningView })),
);

function resolveReaderSurface(): { chimera: boolean; review: boolean; act: string | null } {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.replace(/\/+$/, "");
  return {
    chimera: params.has("chimera") || params.has("show"),
    review: params.has("review") || path === "/review",
    act: params.get("act"),
  };
}

export function ReaderApp() {
  const [route, setRoute] = useState(resolveReaderSurface);

  useEffect(() => {
    const onPopState = () => setRoute(resolveReaderSurface());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (route.review || !route.act) return;
    const state = useMoppet.getState();
    const valid = buildCatalog(state.studio404, state.freshSkit?.title).some((item) => item.id === route.act);
    if (valid && state.lesson !== route.act) {
      state.setLesson(route.act as Lesson);
    }
  }, [route.act, route.review]);

  return (
    <TooltipProvider>
      <Suspense fallback={null}>
        {route.review ? (
          <ReviewScreeningView />
        ) : route.chimera ? (
          <ChimeraWorkbench />
        ) : (
          <div className="app text-colors mode-moppet">
            <div className="w-full live-console-theme">
              <LiveConsole readerMode stageNode={<YouTubeReaderStage />} />
            </div>
          </div>
        )}
      </Suspense>
    </TooltipProvider>
  );
}
