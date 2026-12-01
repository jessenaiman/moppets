import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const srcRoot = fileURLToPath(new URL("./src", import.meta.url));
const chimeraSrc = fileURLToPath(new URL("./node_modules/chimera-voice/src", import.meta.url));
const moppetWasm = fileURLToPath(new URL("./src/audio/moppet.wasm", import.meta.url));

const songText = {
  name: "song-text",
  load: (id: string) => (id.endsWith(".song") ? `export default ${JSON.stringify(readFileSync(id, "utf8"))};` : null),
};

export default defineConfig({
  plugins: [tailwindcss(), songText, react()],
  publicDir: false,
  resolve: {
    dedupe: ["react", "react-dom", "three", "zustand"],
    alias: [
      { find: /^@\//, replacement: `${srcRoot}/` },
      { find: /^@chimera\//, replacement: `${chimeraSrc}/` },
      { find: /^\.\/chimera\.wasm\?url$/, replacement: `${moppetWasm}?url` },
    ],
  },
  worker: { format: "es" },
  build: {
    outDir: "dist-reader",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      input: {
        reader: fileURLToPath(new URL("./reader.html", import.meta.url)),
      },
    },
  },
});
