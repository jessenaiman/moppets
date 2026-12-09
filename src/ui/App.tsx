import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

const Studio404StagePage = lazy(() =>
  import("./Studio404StagePage.tsx").then((m) => ({ default: m.Studio404StagePage })),
);
const ChimeraWorkbench = lazy(() => import("@chimera/ui/App.tsx").then((m) => ({ default: m.App })));

type Surface = "stage" | "chimera";

function resolveSurface(): Surface {
  const params = new URLSearchParams(window.location.search);
  if (params.has("chimera") || params.has("show")) {
    return "chimera";
  }
  return "stage";
}

export function App() {
  const [surface, setSurface] = useState<Surface>(resolveSurface);

  useEffect(() => {
    const onPopState = () => setSurface(resolveSurface());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return (
    <TooltipProvider>
      <Suspense fallback={null}>
        {surface === "chimera" ? <ChimeraWorkbench /> : <Studio404StagePage />}
      </Suspense>
    </TooltipProvider>
  );
}
