#!/usr/bin/env bun
/**
 * Builds the lightweight Studio 404 YouTube + CHIMERA Score Reader (`dist-reader/`)
 * for Vercel deployment (~4 MB total instead of the 328 MB local 3D asset build).
 *
 * Copies ONLY essential runtime static assets (`public/data`, `public/fonts`,
 * `favicon.svg`, `apple-touch-icon.png`) while skipping the ~300 MB 3D `.glb` and sprite directories.
 */
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");
const OUT = path.join(ROOT, "dist-reader");

const proc = Bun.spawnSync(["./node_modules/.bin/vite", "build", "--config", "vite.reader.config.ts"], {
  cwd: ROOT,
  stdout: "inherit",
  stderr: "inherit",
});

if (proc.exitCode !== 0) {
  process.exit(proc.exitCode ?? 1);
}

const readerHtml = path.join(OUT, "reader.html");
const indexHtml = path.join(OUT, "index.html");
if (existsSync(readerHtml)) {
  cpSync(readerHtml, indexHtml);
}

const CHIMERA_PUBLIC = path.join(ROOT, "node_modules", "chimera-voice", "public");

mkdirSync(OUT, { recursive: true });
for (const sub of ["data", "fonts"]) {
  const src = path.join(CHIMERA_PUBLIC, sub);
  if (existsSync(src)) {
    cpSync(src, path.join(OUT, sub), { recursive: true });
  }
}
for (const rel of ["favicon.svg", "apple-touch-icon.png"]) {
  const src = path.join(ROOT, "public", rel);
  if (existsSync(src)) {
    cpSync(src, path.join(OUT, rel), { recursive: true });
  }
}

console.log("Built lightweight Score Reader in dist-reader/ (index.html + reader.html + fonts + CMUdict).");
