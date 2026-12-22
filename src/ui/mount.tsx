import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useMoppet } from "./choirStores.ts";
import { buildCatalog } from "./SongNavigator";
import { App } from "./App.tsx";

export function mount(root: HTMLElement): void {
  const act = new URLSearchParams(location.search).get("act");
  const state = useMoppet.getState();
  const catalog = buildCatalog(state.studio404, state.freshSkit?.title);
  const linked = act && catalog.some((item) => item.id === act);
  if (act && !linked) console.warn(`[studio404] Unknown ?act="${act}" (keeping "${state.lesson}").`);
  state.setLesson(linked ? act : state.lesson);
  root.replaceChildren();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
