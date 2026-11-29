/**
 * Deterministic CLI batch exporter for Studio 404 stage videos.
 *
 * Spins up an in-process Vite dev server (with `songBridge()` FFmpeg pipe endpoints)
 * or connects to `--url`, opens headless Chromium with WebGL enabled, waits for
 * CHIMERA + 3D GLB actors to settle, then runs `window.__moppetOfflineExport()`
 * frame-by-frame at exact 30.000 fps CFR synced to the 48 kHz offline CHIMERA WAV mix.
 *
 * Usage:
 *   node tools/export-stage-video.ts found autocomplete chip
 *   node tools/export-stage-video.ts chip --url http://127.0.0.1:5317
 */
import { existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";

interface ExportTarget {
  readonly act: string;
  readonly fileBase: string;
  readonly title: string;
  readonly eyebrow: string;
  readonly subtitle: string;
  readonly credits: string;
}

const CATALOG: Record<string, ExportTarget> = {
  found: {
    act: "found",
    fileBase: "found-things-1080p",
    title: "Found Things",
    eyebrow: "ACT I · THE MOPPETS",
    subtitle: "Studio 404 Ensemble · Workshop Bench",
    credits: "Zero-drift offline 48 kHz CHIMERA mix · 30 fps WebGL",
  },
  autocomplete: {
    act: "autocomplete",
    fileBase: "autocomplete-1080p",
    title: "Autocomplete",
    eyebrow: "THE MOPPETS · MAKER'S BRIDGE",
    subtitle: "Studio 404 Vocal Ensemble",
    credits: "Zero-drift offline 48 kHz CHIMERA mix · 30 fps WebGL",
  },
  chip: {
    act: "chip",
    fileBase: "chip-reads-the-manual-1080p",
    title: "Chip Reads the Manual",
    eyebrow: "STUDIO 404 · THE MOPPETS",
    subtitle: "Chip, Tabby, Gruff & Full Ensemble",
    credits: "Zero-drift offline 48 kHz CHIMERA mix · 30 fps WebGL",
  },
};

function findChromeExecutable(): string {
  for (const p of [
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    existsSync("/opt/google/chrome/google-chrome") ? "/usr/bin/google-chrome-stable" : undefined,
  ]) {
    if (p && existsSync(p)) return p;
  }
  throw new Error("No working Chromium/Chrome binary found");
}

function verifyMp4(mp4Path: string): void {
  const probe = execFileSync(
    "/usr/bin/ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,duration",
      "-of",
      "json",
      mp4Path,
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(probe) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      avg_frame_rate?: string;
      duration?: string;
    }>;
  };
  const v = parsed.streams?.find((s) => s.codec_type === "video");
  const a = parsed.streams?.find((s) => s.codec_type === "audio");
  if (!v || !a) throw new Error(`Missing A/V streams in ${mp4Path}: ${probe}`);
  const vDur = Number(v.duration ?? 0);
  const aDur = Number(a.duration ?? 0);
  const driftMs = Math.abs(vDur - aDur) * 1000;
  console.log(
    `[verified] ${mp4Path}: video=${v.codec_name} ${v.width}x${v.height} r=${v.r_frame_rate} avg=${v.avg_frame_rate} (${vDur.toFixed(3)}s) | audio=${a.codec_name} (${aDur.toFixed(3)}s) | |Δ|=${driftMs.toFixed(1)} ms`,
  );
  if (driftMs > 100) {
    throw new Error(`A/V duration mismatch (${driftMs.toFixed(1)} ms > 100 ms) in ${mp4Path}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  let baseUrl = "";
  let useSwiftshader = false;
  const slugs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--url" && args[i + 1]) {
      baseUrl = args[++i]!;
    } else if (args[i] === "--swiftshader") {
      useSwiftshader = true;
    } else if (!args[i]!.startsWith("--")) {
      slugs.push(args[i]!);
    }
  }
  const targets = (slugs.length ? slugs : ["found", "autocomplete", "chip"]).map((slug) => {
    const entry = CATALOG[slug];
    if (entry) return entry;
    return {
      act: slug,
      fileBase: `${slug}-1080p`,
      title: slug,
      eyebrow: "STUDIO 404 · THE MOPPETS",
      subtitle: "Studio 404 Vocal Ensemble",
      credits: "Zero-drift offline 48 kHz CHIMERA mix · 30 fps WebGL",
    };
  });

  let ownServer: ViteDevServer | null = null;
  if (!baseUrl) {
    ownServer = await createServer({
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "warn",
    });
    await ownServer.listen();
    const addr = ownServer.httpServer?.address() as AddressInfo | null;
    if (!addr) throw new Error("Failed to bind local Vite export server");
    baseUrl = `http://127.0.0.1:${addr.port}`;
    console.log(`[export] In-process Vite bridge listening at ${baseUrl}`);
  }

  mkdirSync("/tmp/pw-cfg", { recursive: true });
  mkdirSync("/tmp/pw-cache", { recursive: true });

  const executablePath = findChromeExecutable();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: "/tmp/pw-cfg",
      XDG_CACHE_HOME: "/tmp/pw-cache",
    },
    args: [
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      ...(useSwiftshader
        ? ["--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader"]
        : ["--use-angle=gl-egl"]),
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
    ],
  });

  try {
    for (const target of targets) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
      });
      page.on("pageerror", (err) => console.error(`[pageerror ${target.act}]`, err.message));
      page.on("console", (msg) => {
        if (msg.text().startsWith("[stage:")) console.log(msg.text());
      });
      const url = `${baseUrl}/?act=${encodeURIComponent(target.act)}`;
      console.log(`[export] Opening ${url} ...`);
      await page.goto(url, { waitUntil: "networkidle", timeout: 90_000 });

      await page.waitForFunction(
        () => typeof window.__moppetOfflineExport === "function" && !!document.querySelector("canvas"),
        { timeout: 60_000 },
      );
      await page.waitForTimeout(3500);

      console.log(`[export] Rendering 1080p 30fps zero-drift video for "${target.title}" -> out/export/${target.fileBase}.mp4 ...`);
      const t0 = Date.now();
      const result = await page.evaluate(async (t) => {
        if (!window.__moppetOfflineExport) throw new Error("Missing __moppetOfflineExport");
        let lastBucket = -1;
        return await window.__moppetOfflineExport({
          fileBase: t.fileBase,
          titleCards: true,
          titleMeta: {
            eyebrow: t.eyebrow,
            title: t.title,
            subtitle: t.subtitle,
            credits: t.credits,
          },
          onProgress: ({ phase, frame, totalFrames, message }) => {
            if (phase !== "frames") {
              console.log(`[stage:${t.act}] ${message}`);
              return;
            }
            if (frame && totalFrames) {
              const bucket = Math.floor(frame / 150);
              if (bucket !== lastBucket || frame === totalFrames) {
                lastBucket = bucket;
                console.log(`[stage:${t.act}] ${message}`);
              }
            }
          },
        });
      }, target);

      const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(
        `[done] ${target.fileBase}.mp4 in ${elapsedSec}s (${result.frames} frames @ ${result.fps}fps, ${result.durationSec.toFixed(2)}s)`,
      );
      verifyMp4(resolve(result.path));
      await page.close();
    }
  } finally {
    await browser.close();
    if (ownServer) await ownServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
