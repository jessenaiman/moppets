/**
 * Lightweight Score Reader entry (`reader.html` & Vercel `dist-reader` build):
 * Initializes CHIMERA (`moppet.wasm`) + CMUdict (`g2p`), wires ports via `src/app/wire.ts`,
 * then mounts `ReaderApp` with zero Three.js / `.glb` / sprite-atlas bundle weight.
 */
import "../main.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initChimera } from "@chimera/wasm/chimera.ts";
import moppetWasm from "../audio/moppet.wasm?url";

const root = document.getElementById("root")!;

function isReviewRoute(): boolean {
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.replace(/\/+$/, "");
  return params.has("review") || path === "/review";
}

async function bootReader(): Promise<void> {
  if (isReviewRoute()) {
    const { ReviewScreeningView } = await import("./ReviewScreeningView.tsx");
    root.replaceChildren();
    createRoot(root).render(
      <StrictMode>
        <ReviewScreeningView />
      </StrictMode>,
    );
    return;
  }

  try {
    await initChimera(moppetWasm);
  } catch (err) {
    root.replaceChildren();
    const box = document.createElement("div");
    box.className = "boot-error";
    const msg = document.createElement("p");
    msg.textContent = `The voice engine could not load: ${err instanceof Error ? err.message : String(err)}`;
    const retry = document.createElement("button");
    retry.className = "primary";
    retry.textContent = "Try again";
    retry.onclick = () => void bootReader();
    box.append(msg, retry);
    root.append(box);
    return;
  }

  const g2pPromise = import("../audio/g2p.ts").then(({ g2p }) => g2p.load()).catch(() => undefined);
  if (import.meta.env.PROD) {
    await g2pPromise;
  }

  const act = new URLSearchParams(window.location.search).get("act");
  const [{ wireApp }, { useMoppet }, { buildCatalog }, { ReaderApp }] = await Promise.all([
    import("../app/wire.ts"),
    import("../ui/choirStores.ts"),
    import("../ui/SongNavigator.tsx"),
    import("./ReaderApp.tsx"),
  ]);

  wireApp({ requestedLesson: act || "found" });
  const state = useMoppet.getState();
  const defaultLesson =
    act && buildCatalog(state.studio404, state.freshSkit?.title).some((i) => i.id === act) ? act : "found";
  if (state.lesson !== defaultLesson) {
    state.setLesson(defaultLesson as Parameters<typeof state.setLesson>[0]);
  }

  root.replaceChildren();
  createRoot(root).render(
    <StrictMode>
      <ReaderApp />
    </StrictMode>
  );
}

void bootReader();
