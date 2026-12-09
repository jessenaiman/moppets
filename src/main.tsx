/**
 * Entry: load the CHIMERA WASM engine first (`crates/moppet-wasm`), wire ports and state via
 * `src/app/wire.ts`, then mount the React app.
 */
import "./main.css";

const root = document.getElementById("root")!;

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);

  try {
    const [{ initChimera }, { default: moppetWasm }] = await Promise.all([
      import("@chimera/wasm/chimera.ts"),
      import("./audio/moppet.wasm?url"),
    ]);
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
    retry.onclick = () => void boot();
    box.append(msg, retry);
    root.append(box);
    return;
  }

  const g2pPromise = import("./audio/g2p.ts").then(({ g2p }) => g2p.load()).catch(() => undefined);
  if (import.meta.env.PROD) {
    await g2pPromise;
  }
  const requestedLesson = params.get("watch") || params.get("act");
  const { wireApp } = await import("./app/wire.ts");
  wireApp({ requestedLesson });
  const { mount } = await import("./ui/mount.tsx");
  mount(root);
}

void boot();
