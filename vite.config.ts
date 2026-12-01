import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { songBridge } from "./tools/song-bridge.ts";
import { cpSync, createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const srcRoot = fileURLToPath(new URL("./src", import.meta.url));
/** Upstream CHIMERA installed via package.json (`node_modules/chimera-voice` from github:jamesondh/chimera-vocal-synth) */
const chimeraPkg = fileURLToPath(new URL("./node_modules/chimera-voice", import.meta.url));
const chimeraSrc = path.join(chimeraPkg, "src");
const chimeraPublic = path.join(chimeraPkg, "public");
/** Moppet sized-airway WASM built over upstream CHIMERA (`crates/moppet-wasm`) */
const moppetWasm = fileURLToPath(new URL("./src/audio/moppet.wasm", import.meta.url));

/** Serve /data/* and /fonts/* directly from node_modules/chimera-voice/public (zero copied files in public/). */
function chimeraPackageAssets(): Plugin {
  const mimeFor = (file: string) =>
    file.endsWith(".woff2")
      ? "font/woff2"
      : file.endsWith(".ttf") || file.endsWith(".otf")
        ? "font/otf"
        : file.endsWith(".gz")
          ? "application/gzip"
          : "text/plain; charset=utf-8";

  const attachStatic = (middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void }) => {
    middlewares.use((req, res, next) => {
      const urlPath = (req.url ?? "").split("?")[0] ?? "";
      if (!urlPath.startsWith("/data/") && !urlPath.startsWith("/fonts/")) return next();
      const target = path.resolve(chimeraPublic, "." + urlPath);
      if (!target.startsWith(chimeraPublic) || !existsSync(target) || !statSync(target).isFile()) return next();
      res.setHeader("Content-Type", mimeFor(target));
      createReadStream(target).pipe(res);
    });
  };

  let outDir = "dist";
  return {
    name: "chimera-package-assets",
    configResolved(cfg) {
      outDir = cfg.build.outDir;
    },
    configureServer(server) {
      attachStatic(server.middlewares);
    },
    configurePreviewServer(server) {
      attachStatic(server.middlewares);
    },
    closeBundle() {
      for (const sub of ["data", "fonts"]) {
        const src = path.join(chimeraPublic, sub);
        if (existsSync(src)) {
          cpSync(src, path.resolve(outDir, sub), { recursive: true });
        }
      }
    },
  };
}

/** songs/*.song lead sheets import as their text (matching bunfig.toml's loader). */
const songText = {
  name: "song-text",
  load: (id: string) => (id.endsWith(".song") ? `export default ${JSON.stringify(readFileSync(id, "utf8"))};` : null),
};

export default defineConfig({
  plugins: [tailwindcss(), chimeraPackageAssets(), songText, react(), songBridge()],
  resolve: {
    dedupe: ["react", "react-dom", "three", "zustand"],
    alias: [
      { find: /^@\//, replacement: `${srcRoot}/` },
      { find: /^@chimera\//, replacement: `${chimeraSrc}/` },
      { find: /^\.\/chimera\.wasm\?url$/, replacement: `${moppetWasm}?url` },
    ],
  },
  optimizeDeps: {
    exclude: [
      "chimera-voice",
      "@chimera/ui",
      "@chimera/wasm",
      "@chimera/worklet",
      "@chimera/audio",
      "@chimera/rig",
      "@chimera/show",
      "@chimera/song",
    ],
  },
  worker: { format: "es" },
  build: {
    target: "es2022",
    sourcemap: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        reader: fileURLToPath(new URL("./reader.html", import.meta.url)),
        vfx: fileURLToPath(new URL("./vfx.html", import.meta.url)),
        procedural: fileURLToPath(new URL("./procedural.html", import.meta.url)),
      },
    },
  },
  server: { host: "127.0.0.1", port: 5317, strictPort: true, allowedHosts: true },
  preview: { host: "127.0.0.1", port: 5418, strictPort: true, allowedHosts: true },
});
