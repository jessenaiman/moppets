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
 *   node tools/film-mask-video-composite.mjs --studio-demo exports/s49-film-mask-composite.mp4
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
  // Key outer #00FF00/#0000FF FIRST (and despill), extract pure #FF00FF socket mask,
  // and overlay the animated emissive socket stream ONLY inside the socket mask so
  // #34D399 emerald CRT displays are NEVER despilled or keyed out!
  return [
    `[0:v]format=rgba,split=2[fg_a][fg_b]`,
    `[fg_a]chromakey=${chromaHex}:${similarity}:${blend},despill=type=${despillType},colorkey=0xFF00FF:0.24:0.06[fg_clean]`,
    `[fg_b]colorkey=0xFF00FF:0.24:0.06,alphaextract,negate[sock_mask]`,
    `[2:v]format=rgba[sock_rgba]`,
    `[sock_rgba][sock_mask]alphamerge[sock_masked]`,
    `[1:v][fg_clean]overlay=shortest=1:format=auto[bg_with_fg]`,
    `[bg_with_fg][sock_masked]overlay=shortest=1:format=auto,format=yuv420p[out]`,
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
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x00FF00:s=320x240:d=1:r=24",
      "-vf",
      "drawbox=x=40:y=30:w=240:h=180:color=0x2A2420:t=fill,drawbox=x=70:y=60:w=180:h=120:color=0xFF00FF:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fgPath,
    ]);
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x1D1A18:s=320x240:d=1:r=24",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", bgPath,
    ]);
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x102E22:s=320x240:d=1:r=24",
      "-vf", "drawbox=x=70:y=114:w=180:h=12:color=0x34D399:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", sockPath,
    ]);

    const filterComplex = buildFilterGraph({ chromaMode: "green" });
    runFfmpeg([
      "-i", fgPath, "-i", bgPath, "-i", sockPath,
      "-filter_complex", filterComplex, "-map", "[out]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", outPath,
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
    console.log(JSON.stringify({ ok: true, selfTest: true, codec: stream.codec_name, width: stream.width, height: stream.height }));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function runStudioDemo(outPathRaw) {
  const manifestPath = path.resolve("public/worlds/studio-404/sockets.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const sockets = manifest.sockets ?? [];
  const outPath = path.resolve(outPathRaw);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "s49-studio-demo-"));
  const fgPath = path.join(tmpDir, "studio_fg.mp4");
  const bgPath = path.join(tmpDir, "studio_bg.mp4");
  const sockPath = path.join(tmpDir, "studio_sockets.mp4");

  try {
    // Project 3D socket coords into 1280x720 plate layout with time-animated socket graphics
    const fgBoxes = [];
    const sockBoxes = [];
    for (const s of sockets) {
      const cx = Math.round(640 + s.pos[0] * 105);
      const cy = Math.round(520 - s.pos[1] * 135);
      const w = Math.max(96, Math.min(540, Math.round(s.size[0] * 130)));
      const h = Math.max(48, Math.min(180, Math.round(s.size[1] * 155)));
      const x0 = Math.max(20, Math.min(1260 - w, cx - Math.round(w / 2)));
      const y0 = Math.max(20, Math.min(700 - h, cy - Math.round(h / 2)));

      fgBoxes.push(`drawbox=x=${x0 - 8}:y=${y0 - 8}:w=${w + 16}:h=${h + 16}:color=0x2B231E:t=fill`);
      fgBoxes.push(`drawbox=x=${x0}:y=${y0}:w=${w}:h=${h}:color=0xFF00FF:t=fill`);

      const hex = `0x${String(s.colorHex ?? "#34D399").replace("#", "")}`;
      sockBoxes.push(`drawbox=x=${x0}:y=${y0}:w=${w}:h=${h}:color=0x0E1A16:t=fill`);
      if (s.kind === "crt_screen") {
        // 3-phase animated emerald oscilloscope waveform across t
        const segs = 6;
        const sw = Math.max(10, Math.floor((w - 16) / segs));
        for (let phase = 0; phase < 3; phase++) {
          const en = `eq(floor(mod(t*2,3)),${phase})`;
          for (let i = 0; i < segs; i++) {
            const sx = x0 + 8 + i * sw;
            const py = y0 + Math.round(h * (0.45 + 0.28 * Math.sin(i * 1.05 + phase * 2.1)));
            sockBoxes.push(`drawbox=x=${sx}:y=${py}:w=${sw - 3}:h=9:color=0x34D399:t=fill:enable='${en}'`);
          }
        }
      } else if (s.kind === "eq_visor" || s.kind === "vu_meter") {
        // 3-phase animated multi-bar equalizer / VU columns driven by t
        const bars = s.kind === "vu_meter" ? 4 : 6;
        const bw = Math.max(8, Math.floor((w - 16) / bars));
        for (let phase = 0; phase < 3; phase++) {
          const en = `eq(floor(mod(t*2,3)),${phase})`;
          for (let i = 0; i < bars; i++) {
            const bx = x0 + 8 + i * bw;
            const frac = 0.25 + 0.65 * Math.abs(Math.sin(i * 1.2 + phase * 1.7 + 0.4));
            const bh = Math.max(8, Math.round((h - 14) * frac));
            const by = y0 + h - 6 - bh;
            sockBoxes.push(`drawbox=x=${bx}:y=${by}:w=${bw - 4}:h=${bh}:color=${hex}:t=fill:enable='${en}'`);
          }
        }
      } else if (s.kind === "on_air_box") {
        // Pulsing crimson broadcast beacon
        sockBoxes.push(`drawbox=x=${x0 + 4}:y=${y0 + 4}:w=${w - 8}:h=${h - 8}:color=0xDC2626:t=fill`);
        sockBoxes.push(`drawbox=x=${x0 + 12}:y=${y0 + 10}:w=${w - 24}:h=${h - 20}:color=0xFCA5A5:t=fill:enable='lt(mod(t,1.6),0.8)'`);
      } else if (s.kind === "led_7seg") {
        // Alternating crimson STANDBY (left) & emerald GO (right) lamps across 2.0s cycle
        const halfW = Math.floor((w - 16) / 2);
        sockBoxes.push(`drawbox=x=${x0 + 6}:y=${y0 + 8}:w=${halfW - 4}:h=${h - 16}:color=0xEF4444:t=fill:enable='lt(mod(t,2.0),1.0)'`);
        sockBoxes.push(`drawbox=x=${x0 + 10 + halfW}:y=${y0 + 8}:w=${halfW - 4}:h=${h - 16}:color=0x34D399:t=fill:enable='gte(mod(t,2.0),1.0)'`);
      } else {
        // Chasing warm amber footlight filaments
        const bulbs = 7;
        const bw = Math.floor((w - 24) / bulbs);
        for (let i = 0; i < bulbs; i++) {
          const bx = x0 + 12 + i * bw;
          sockBoxes.push(`drawbox=x=${bx}:y=${y0 + Math.round(h * 0.25)}:w=${Math.max(16, bw - 14)}:h=${Math.max(12, Math.round(h * 0.45))}:color=0xD97706:t=fill`);
          sockBoxes.push(`drawbox=x=${bx}:y=${y0 + Math.round(h * 0.18)}:w=${Math.max(16, bw - 14)}:h=${Math.max(14, Math.round(h * 0.56))}:color=0xFDE68A:t=fill:enable='eq(mod(floor(t*3)+${i},3),0)'`);
        }
      }
    }

    // 1. 3s 1280x720 24fps #00FF00 + #FF00FF Studio 404 plate
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x00FF00:s=1280x720:d=3:r=24",
      "-vf", fgBoxes.join(","),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", fgPath,
    ]);

    // 2. Dark walnut/slate Studio 404 stage background
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x141110:s=1280x720:d=3:r=24",
      "-vf", "drawbox=x=120:y=460:w=1040:h=220:color=0x2E241E:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", bgPath,
    ]);

    // 3. Animated emissive socket stream
    runFfmpeg([
      "-f", "lavfi", "-i", "color=c=0x090A0C:s=1280x720:d=3:r=24",
      "-vf", sockBoxes.join(","),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", sockPath,
    ]);

    const filterComplex = buildFilterGraph({ chromaMode: "green" });
    runFfmpeg([
      "-i", fgPath, "-i", bgPath, "-i", sockPath,
      "-filter_complex", filterComplex, "-map", "[out]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", outPath,
    ]);

    const probe = execFileSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "stream=width,height,codec_name,duration", "-of", "json", outPath],
      { encoding: "utf8" },
    );
    const parsed = JSON.parse(probe);
    const stream = parsed.streams?.[0];
    console.log(
      JSON.stringify({
        ok: true,
        studioDemo: true,
        outPath,
        socketCount: sockets.length,
        codec: stream?.codec_name,
        width: stream?.width,
        height: stream?.height,
      }),
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const args = parseArgs(process.argv);
if (args.selfTest) {
  runSelfTest();
} else if (args["studio-demo"]) {
  runStudioDemo(args["studio-demo"]);
} else if (args.fg && args.bg && args.socket && args.out) {
  const filterComplex = buildFilterGraph({
    chromaMode: args.chroma === "blue" ? "blue" : "green",
    similarity: args.similarity ?? "0.28",
    blend: args.blend ?? "0.08",
  });
  runFfmpeg([
    "-i", args.fg, "-i", args.bg, "-i", args.socket,
    "-filter_complex", filterComplex, "-map", "[out]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", args.out,
  ]);
  console.log(`Composited film-mask video written to ${args.out}`);
} else {
  console.error(
    "Usage: node tools/film-mask-video-composite.mjs --fg <fg.mp4> --bg <bg.mp4> --socket <socket.mp4> --out <out.mp4> [--chroma green|blue] | --studio-demo <out.mp4> | --self-test",
  );
  process.exit(1);
}
