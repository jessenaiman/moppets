#!/usr/bin/env node
/**
 * S-49: Local FFmpeg Film-Mask Video Compositor (`#00FF00`/`#0000FF` Chroma Key + `#FF00FF` Pink Socket Replacement).
 *
 * Uses standard local `ffmpeg` (`chromakey`, `despill`, `colorkey=0xFF00FF`, `overlay`) to composite
 * a foreground plate with Mode G (`#00FF00`) or Mode B (`#0000FF`) chroma key AND replace `#FF00FF`
 * magenta socket regions with an animated emissive video/stream, matching `filmMaskCompositor3D.ts`.
 *
 * Usage:
 *   node tools/film-mask-video-composite.mjs --fg fg.mp4 --bg bg.mp4 --socket socket.mp4 --out out.mp4
 *   node tools/film-mask-video-composite.mjs --self-test
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--self-test") {
      args.selfTest = true;
    } else if (k.startsWith("--") && i + 1 < argv.length) {
      args[k.slice(2)] = argv[++i];
    }
  }
  return args;
}

export function buildFilterGraph({
  chromaMode = "green",
  similarity = "0.28",
  blend = "0.08",
} = {}) {
  const chromaHex = chromaMode === "blue" ? "0x0000FF" : "0x00FF00";
  const despillType = chromaMode === "blue" ? "blue" : "green";
  // 1. Key out #FF00FF pink sockets from foreground, place animated socket stream behind it
  // 2. Key out primary #00FF00/#0000FF chroma from foreground + despill, overlay over background
  return [
    `[0:v]format=rgba,colorkey=0xFF00FF:0.25:0.06[fg_sock_hole]`,
    `[2:v][fg_sock_hole]overlay=shortest=1:format=auto[fg_with_sockets]`,
    `[fg_with_sockets]chromakey=${chromaHex}:${similarity}:${blend},despill=type=${despillType}[fg_keyed]`,
    `[1:v][fg_keyed]overlay=shortest=1:format=auto,format=yuv420p[out]`,
  ].join(";");
}

function runFfmpeg(args) {
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

function runSelfTest() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "s49-film-mask-"));
  const fgPath = path.join(tmpDir, "fg.mp4");
  const bgPath = path.join(tmpDir, "bg.mp4");
  const sockPath = path.join(tmpDir, "socket.mp4");
  const outPath = path.join(tmpDir, "composite.mp4");

  try {
    // 1. Synthesize foreground: #00FF00 green backdrop, dark slate housing, #FF00FF pink socket center
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x00FF00:s=320x240:d=1:r=24",
      "-vf",
      "drawbox=x=40:y=30:w=240:h=180:color=0x2A2420:t=fill,drawbox=x=70:y=60:w=180:h=120:color=0xFF00FF:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fgPath,
    ]);

    // 2. Synthesize dark slate studio background
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x1D1A18:s=320x240:d=1:r=24",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", bgPath,
    ]);

    // 3. Synthesize animated emerald #34D399 oscilloscope-style socket video
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x102E22:s=320x240:d=1:r=24",
      "-vf", "drawbox=x=70:y=114:w=180:h=12:color=0x34D399:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", sockPath,
    ]);

    // 4. Composite via buildFilterGraph
    const filterComplex = buildFilterGraph({ chromaMode: "green" });
    runFfmpeg([
      "-i", fgPath,
      "-i", bgPath,
      "-i", sockPath,
      "-filter_complex", filterComplex,
      "-map", "[out]",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      outPath,
    ]);

    const probe = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "stream=width,height,codec_name", "-of", "json", outPath],
      { encoding: "utf8" },
    );
    const parsed = JSON.parse(probe);
    const stream = parsed.streams?.[0];
    if (!stream || stream.width !== 320 || stream.height !== 240) {
      throw new Error(`Unexpected ffprobe output: ${probe}`);
    }
    console.log(
      JSON.stringify({
        ok: true,
        selfTest: true,
        codec: stream.codec_name,
        width: stream.width,
        height: stream.height,
      }),
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const args = parseArgs(process.argv);
if (args.selfTest) {
  runSelfTest();
} else if (args.fg && args.bg && args.socket && args.out) {
  const filterComplex = buildFilterGraph({
    chromaMode: args.chroma === "blue" ? "blue" : "green",
    similarity: args.similarity ?? "0.28",
    blend: args.blend ?? "0.08",
  });
  runFfmpeg([
    "-i", args.fg,
    "-i", args.bg,
    "-i", args.socket,
    "-filter_complex", filterComplex,
    "-map", "[out]",
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    args.out,
  ]);
  console.log(`Composited film-mask video written to ${args.out}`);
} else {
  console.error(
    "Usage: node tools/film-mask-video-composite.mjs --fg <fg.mp4> --bg <bg.mp4> --socket <socket.mp4> --out <out.mp4> [--chroma green|blue] | --self-test",
  );
  process.exit(1);
}
