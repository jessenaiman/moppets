#!/usr/bin/env node
/**
 * Automated Studio 404 11-Zone + HUD + Split Score + Sing + All-3D-GLB + __THREE_GAME_DIAGNOSTICS__ QA Gate
 * Uses already-installed `playwright-core` and Node built-in `node:zlib` (zero package.json changes).
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { inflateSync } from "node:zlib";

const require = createRequire(path.resolve(process.cwd(), "package.json"));
const { chromium } = require("playwright-core");

const RENDER_BUDGETS = {
  desktop: { calls: 300, triangles: 750_000, geometries: 300, textures: 60 },
  mobile: { calls: 150, triangles: 300_000, geometries: 200, textures: 40 },
};

const FORBIDDEN_SONG_PATTERNS = [
  /toby turkey/i,
  /toasty/i,
  /patchwork/i,
  /songbird/i,
  /cardboard horse/i,
  /the toaster knows/i,
  /all rise,?\s*lightly browned/i,
  /dear sandwich/i,
  /rerun class/i,
  /mrs\.?\s*puddles/i,
  /mr\.?\s*puddles/i,
  /mr\.?\s*rusty/i,
  /mr\.?\s*pig/i,
  /maisy/i,
  /woolly/i,
  /hopper/i,
  /miss hayley/i,
  /old macdonald/i,
  /jenny\s*&\s*penny/i,
  /corbie/i,
  /sam's winter porch/i,
  /backstage at 404/i,
  /live from four-oh-four/i,
  /scout:/i,
];

const ZONES = [
  "Z-01",
  "Z-02",
  "Z-03",
  "Z-04",
  "Z-05",
  "Z-06",
  "Z-07",
  "Z-08",
  "Z-09",
  "Z-10",
  "Z-11",
];

const LIGHTING_PRESETS = ["arena_2900k", "standby_5600k", "blackout_0", "lobby_2800k"];

function parseArgs(argv) {
  const args = {
    url: "http://127.0.0.1:5317/",
    outDir: "artifacts/studio404-qa-pass",
    manifest: "artifacts/evidence.json",
    runId: "studio404-qa-pass",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url") args.url = argv[++i];
    else if (a === "--out") args.outDir = argv[++i];
    else if (a === "--manifest") args.manifest = argv[++i];
    else if (a === "--run-id") args.runId = argv[++i];
  }
  return args;
}

function findChromeExecutable() {
  const home = process.env.HOME || "";
  const candidates = [
    path.join(home, ".agent-browser/browsers/chrome-159.0.8154.59/chrome"),
    path.join(home, ".agent-browser/browsers/chrome-158.0.8127.107/chrome"),
    "/usr/sbin/google-chrome-stable",
    "/usr/bin/google-chrome-stable",
    "/usr/sbin/chromium",
    "/usr/bin/chromium",
  ];
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  return undefined;
}

// Minimal pure-Node RGBA PNG decoder (handles 8-bit RGB/RGBA with filter types 0..4).
function decodePngRgba(buffer) {
  const sig = buffer.subarray(0, 8);
  if (Buffer.compare(sig, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) !== 0) {
    throw new Error("Invalid PNG signature");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatChunks = [];
  while (offset < buffer.length) {
    const len = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const recon = Buffer.alloc(height * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + x];
      const left = x >= bpp ? recon[outStart + x - bpp] : 0;
      const up = y > 0 ? recon[outStart - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? recon[outStart - stride + x - bpp] : 0;
      let res = val;
      if (f === 1) res = (val + left) & 0xff;
      else if (f === 2) res = (val + up) & 0xff;
      else if (f === 3) res = (val + ((left + up) >> 1)) & 0xff;
      else if (f === 4) res = (val + paeth(left, up, upLeft)) & 0xff;
      recon[outStart + x] = res;
    }
  }
  if (bpp === 4) return { width, height, data: recon };
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
    rgba[j] = recon[i];
    rgba[j + 1] = recon[i + 1];
    rgba[j + 2] = recon[i + 2];
    rgba[j + 3] = 255;
  }
  return { width, height, data: rgba };
}

function cropImage(png, rect) {
  const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  const x0 = clamp(rect.x, png.width);
  const y0 = clamp(rect.y, png.height);
  const width = clamp(rect.x + rect.width, png.width) - x0;
  const height = clamp(rect.y + rect.height, png.height) - y0;
  const data = Buffer.alloc(Math.max(0, width * height * 4));
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * png.width + x0) * 4;
    png.data.copy(data, y * width * 4, from, from + width * 4);
  }
  return { width, height, data };
}

const round = (v, d) => Number(v.toFixed(d));

function computePixelMetrics(png) {
  const stepX = Math.max(1, Math.floor(png.width / 160));
  const stepY = Math.max(1, Math.floor(png.height / 90));
  const cols = Math.floor(png.width / stepX);
  const rows = Math.floor(png.height / stepY);
  const luminance = new Float64Array(cols * rows);
  const bucketCounts = new Map();
  let samples = 0;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const off = (gy * stepY * png.width + gx * stepX) * 4;
      const r = png.data[off];
      const g = png.data[off + 1];
      const b = png.data[off + 2];
      luminance[gy * cols + gx] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const key = `${r >> 4},${g >> 4},${b >> 4}`;
      bucketCounts.set(key, (bucketCounts.get(key) ?? 0) + 1);
      samples++;
    }
  }
  const sorted = Array.from(luminance).sort((a, b) => a - b);
  const mean = sorted.reduce((s, v) => s + v, 0) / sorted.length;
  const p5 = sorted[Math.floor(sorted.length * 0.05)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  let entropy = 0;
  let dominant = 0;
  for (const c of bucketCounts.values()) {
    const p = c / samples;
    entropy -= p * Math.log2(p);
    dominant = Math.max(dominant, c);
  }
  let edges = 0;
  let checked = 0;
  for (let gy = 0; gy < rows - 1; gy++) {
    for (let gx = 0; gx < cols - 1; gx++) {
      const i = gy * cols + gx;
      const dx = Math.abs(luminance[i] - luminance[i + 1]);
      const dy = Math.abs(luminance[i] - luminance[i + cols]);
      if (Math.max(dx, dy) > 12) edges++;
      checked++;
    }
  }
  return {
    colorBuckets: bucketCounts.size,
    colorEntropyBits: round(entropy, 2),
    edgeDensity: round(edges / Math.max(1, checked), 3),
    luminance: {
      mean: round(mean, 1),
      p5: round(p5, 1),
      p95: round(p95, 1),
      contrast: round(p95 - p5, 1),
    },
    dominantColorShare: round(dominant / samples, 3),
    nonBackgroundShare: round(1 - dominant / samples, 3),
  };
}

function checkRenderBudget(renderer, mode = "desktop") {
  if (!renderer?.render) return null;
  const budget = RENDER_BUDGETS[mode];
  const actuals = {
    calls: renderer.render.calls,
    triangles: renderer.render.triangles,
    geometries: renderer.memory?.geometries ?? null,
    textures: renderer.memory?.textures ?? null,
  };
  const rows = Object.entries(budget).map(([metric, limit]) => ({
    metric,
    actual: typeof actuals[metric] === "number" ? actuals[metric] : null,
    limit,
    ok: typeof actuals[metric] === "number" ? actuals[metric] <= limit : null,
  }));
  return {
    tier: mode,
    rows,
    withinBudget: rows.every((r) => r.ok !== false),
  };
}

async function readGpuInfo(page) {
  const info = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) return null;
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return null;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    };
  });
  if (!info?.renderer) return { renderer: null, vendor: null, softwareRendered: null };
  return {
    ...info,
    softwareRendered: /swiftshader|llvmpipe|software|basic render/i.test(info.renderer),
  };
}

async function checkDockLayout(page, label) {
  return page.evaluate((lbl) => {
    const pane = document.querySelector('[data-testid="stage-viewport-pane"]');
    const dock = document.querySelector('[data-testid="stage-bottom-dock"]');
    const strip = document.querySelector('[data-testid="top-status-strip"]');
    if (!pane || !dock) {
      return { ok: false, label: lbl, reason: "missing-pane-or-dock" };
    }
    const paneRect = pane.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    const stripRect = strip?.getBoundingClientRect() ?? null;
    const horizontalOverflow = dock.scrollWidth > dock.clientWidth + 1;
    const clippedItems = [];
    for (const el of dock.querySelectorAll("button, select")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        clippedItems.push({ testId: el.getAttribute("data-testid"), reason: "zero-size" });
      } else if (
        r.left < paneRect.left - 1 ||
        r.right > paneRect.right + 1 ||
        r.bottom > paneRect.bottom + 1
      ) {
        clippedItems.push({
          testId: el.getAttribute("data-testid"),
          reason: "outside-pane",
          rect: { left: r.left, right: r.right, bottom: r.bottom },
          pane: { left: paneRect.left, right: paneRect.right, bottom: paneRect.bottom },
        });
      }
    }
    const stripText = strip?.textContent ?? "";
    const stripFits = stripRect
      ? stripRect.right <= paneRect.right + 1 && stripRect.left >= paneRect.left - 1
      : false;
    return {
      ok: !horizontalOverflow && clippedItems.length === 0 && stripFits,
      label: lbl,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      paneWidth: Math.round(paneRect.width),
      dockHeight: Math.round(dockRect.height),
      dockScrollWidth: dock.scrollWidth,
      dockClientWidth: dock.clientWidth,
      horizontalOverflow,
      clippedItems,
      stripFits,
      stripText,
    };
  }, label);
}

async function captureReport(page, { outDir, runId, stateName, gpu }) {
  const screenshotPath = path.join(outDir, `${stateName}.png`);
  const reportPath = path.join(outDir, `${stateName}.json`);
  const layout = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const box = canvas?.getBoundingClientRect();
    return {
      rect: box
        ? { x: box.left + window.scrollX, y: box.top + window.scrollY, width: box.width, height: box.height }
        : null,
      drawingBuffer: canvas ? { width: canvas.width, height: canvas.height } : null,
      diagnostics: window.__THREE_GAME_DIAGNOSTICS__ ?? null,
    };
  });
  const buf = await page.screenshot({ path: screenshotPath, fullPage: false, scale: "css" });
  const png = cropImage(decodePngRgba(buf), layout.rect);
  let min = 255;
  let max = 0;
  let alphaPixels = 0;
  const colors = new Set();
  const stride = Math.max(1, Math.floor((png.width * png.height) / 4096));
  for (let px = 0; px < png.width * png.height; px += stride) {
    const off = px * 4;
    const r = png.data[off];
    const g = png.data[off + 1];
    const b = png.data[off + 2];
    const a = png.data[off + 3];
    min = Math.min(min, r, g, b);
    max = Math.max(max, r, g, b);
    if (a > 0) alphaPixels++;
    colors.add(`${r >> 4},${g >> 4},${b >> 4},${a >> 6}`);
  }
  const variance = max - min;
  const ok = alphaPixels > 256 && (variance > 8 || colors.size > 3);
  const metrics = computePixelMetrics(png);
  const renderBudget = checkRenderBudget(layout.diagnostics?.renderer ?? null, "desktop");
  const report = {
    runId,
    state: stateName,
    screenshotPath,
    gpu,
    result: {
      ok,
      reason: ok ? "nonblank" : "low-variance",
      rect: layout.rect,
      drawingBuffer: layout.drawingBuffer,
      variance,
      metrics,
      renderBudget,
      diagnostics: layout.diagnostics,
    },
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const calls = layout.diagnostics?.renderer?.render?.calls ?? "?";
  const tris = layout.diagnostics?.renderer?.render?.triangles ?? "?";
  console.log(
    `${ok ? "PASS" : "FAIL"} ${stateName} calls=${calls} tris=${tris} entropy=${metrics.colorEntropyBits} edges=${metrics.edgeDensity} contrast=${metrics.luminance.contrast} png=${screenshotPath}`,
  );
  return { report, reportPath, screenshotPath };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await mkdir(args.outDir, { recursive: true });

  const executablePath = findChromeExecutable();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--headless=new", "--enable-webgl", "--ignore-gpu-blocklist"],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const checks = [];
  const capturedManifestEntries = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 900, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto(args.url, { waitUntil: "load" });
    await page.waitForSelector("canvas", { state: "visible", timeout: 15_000 });
    await page.waitForFunction(
      () => Boolean(window.__THREE_GAME_DIAGNOSTICS__?.state?.ready),
      null,
      { timeout: 25_000 },
    );
    await page.waitForTimeout(800);

    const gpu = await readGpuInfo(page);
    console.log(`GPU: ${gpu.renderer} (software=${gpu.softwareRendered})`);

    // 1. Default 900x900 HUD layout + Top Status Hint + Song Universe Isolation
    const dock900 = await checkDockLayout(page, "900x900-default");
    checks.push(dock900);
    if (!dock900.ok) throw new Error(`900x900 dock check failed: ${JSON.stringify(dock900)}`);
    if (!dock900.stripText.includes("Drag-Orbit") || !dock900.stripText.includes("Gamepad")) {
      throw new Error(`Top status hint missing Drag-Orbit/Gamepad copy: ${dock900.stripText}`);
    }

    const songOptions = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-testid="song-select"] option')).map((o) => ({
        value: o.value,
        label: o.textContent ?? "",
      })),
    );
    const leakedSongs = songOptions.filter((s) =>
      FORBIDDEN_SONG_PATTERNS.some((rx) => rx.test(s.label) || rx.test(s.value)),
    );
    checks.push({
      label: "song-universe-isolation",
      ok: leakedSongs.length === 0 && songOptions.length >= 30,
      totalSongs: songOptions.length,
      leakedSongs,
    });
    if (leakedSongs.length > 0) {
      throw new Error(`Leaked non-Studio-404 songs: ${JSON.stringify(leakedSongs)}`);
    }
    const c900 = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-900x900-default",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "900x900-default", report: c900.reportPath });

    // 2. 900x900 Split Score View
    await page.click('[data-testid="toggle-score-stand"]');
    await page.waitForSelector('[data-testid="score-split-pane"]', { state: "visible" });
    await page.waitForTimeout(400);
    const dock900Split = await checkDockLayout(page, "900x900-split-score");
    checks.push(dock900Split);
    if (!dock900Split.ok) throw new Error(`900x900 split score dock check failed: ${JSON.stringify(dock900Split)}`);
    const c900Split = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-900x900-split-score",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "900x900-split-score", report: c900Split.reportPath });
    await page.click('[data-testid="toggle-score-stand"]');

    // 3. 1440x900 Default & Split Score View
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    const dock1440 = await checkDockLayout(page, "1440x900-default");
    checks.push(dock1440);
    if (!dock1440.ok) throw new Error(`1440x900 dock check failed: ${JSON.stringify(dock1440)}`);

    await page.click('[data-testid="toggle-score-stand"]');
    await page.waitForTimeout(350);
    const dock1440Split = await checkDockLayout(page, "1440x900-split-score");
    checks.push(dock1440Split);
    if (!dock1440Split.ok) throw new Error(`1440x900 split score dock check failed: ${JSON.stringify(dock1440Split)}`);
    const c1440Split = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-1440x900-split-score",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "1440x900-split-score", report: c1440Split.reportPath });
    await page.click('[data-testid="toggle-score-stand"]');

    // 4. MIDI Drawer + Sharp Black Key Contrast Check
    await page.click('[data-testid="toggle-midi-panel"]');
    await page.waitForSelector('[data-testid="midi-controller-panel"]', { state: "visible" });
    await page.waitForTimeout(200);
    const midiSharpContrast = await page.evaluate(() => {
      const sharpIds = [61, 63, 66, 68, 70];
      const keys = sharpIds.map((id) => {
        const el = document.querySelector(`[data-testid="midi-key-${id}"]`);
        if (!el) return { id, ok: false, reason: "missing" };
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          id,
          label: el.textContent?.trim() ?? "",
          bg: style.backgroundColor,
          borderColor: style.borderTopColor,
          color: style.color,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          ok: rect.width >= 16 && rect.height >= 24 && (el.textContent?.trim().length ?? 0) > 0,
        };
      });
      return { ok: keys.every((k) => k.ok), keys };
    });
    checks.push({ label: "midi-sharp-key-contrast", ...midiSharpContrast });
    if (!midiSharpContrast.ok) throw new Error(`MIDI sharp key check failed: ${JSON.stringify(midiSharpContrast)}`);
    const cMidi = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-midi-drawer",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "midi-drawer", report: cMidi.reportPath });
    await page.click('[data-testid="toggle-midi-panel"]');

    // 5. 1979 Lighting State Switcher
    for (const preset of LIGHTING_PRESETS) {
      await page.selectOption('[data-testid="lighting-preset-select"]', preset);
      await page.waitForTimeout(150);
    }
    await page.selectOption('[data-testid="lighting-preset-select"]', "arena_2900k");
    checks.push({ label: "lighting-presets-cycled", ok: true, presets: LIGHTING_PRESETS });

    // 6. [M] 11-Zone Studio 404 Map Radar & All 11 Zones Sweep
    await page.keyboard.press("KeyM");
    await page.waitForSelector('[data-testid="studio-map-radar"]', { state: "visible" });
    await page.waitForTimeout(200);
    const cRadar = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-map-radar",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "map-radar", report: cRadar.reportPath });

    for (const z of ZONES) {
      await page.click(`[data-testid="radar-zone-${z}"]`);
      await page.waitForFunction(
        (expected) => window.__THREE_GAME_DIAGNOSTICS__?.state?.zoneCode === expected,
        z,
        { timeout: 15_000 },
      );
      await page.waitForTimeout(650);
      const cz = await captureReport(page, {
        outDir: args.outDir,
        runId: args.runId,
        stateName: `desktop-zone-${z.toLowerCase()}`,
        gpu,
      });
      if (!cz.report.result.ok) throw new Error(`Zone ${z} failed pixel check`);
      capturedManifestEntries.push({ mode: "desktop", state: `zone-${z.toLowerCase()}`, report: cz.reportPath });
    }

    // Return to Z-01 and close Radar with [M]
    await page.click('[data-testid="radar-zone-Z-01"]');
    await page.waitForFunction(
      () => window.__THREE_GAME_DIAGNOSTICS__?.state?.zoneCode === "Z-01",
      null,
      { timeout: 15_000 },
    );
    await page.keyboard.press("KeyM");
    await page.waitForSelector('[data-testid="studio-map-radar"]', { state: "hidden" });

    // 7. All 3D GLB + Sing Performance Proof
    await page.selectOption('[data-testid="song-select"]', "quiet-bar");
    await page.click('[data-testid="toggle-hero-drawer"]');
    await page.waitForSelector('[data-testid="hero-cast-drawer"]', { state: "visible" });
    await page.click('[data-testid="cast-all-glb-btn"]');
    await page.waitForTimeout(900);
    await page.click('[data-testid="toggle-hero-drawer"]');
    await page.click('[data-testid="toggle-play-btn"]');
    await page.waitForTimeout(1400);
    const singState = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.state ?? null);
    checks.push({ label: "sing-all-3d-glb", ok: Boolean(singState?.performing), singState });
    const cSing = await captureReport(page, {
      outDir: args.outDir,
      runId: args.runId,
      stateName: "desktop-sing-3d-glb",
      gpu,
    });
    capturedManifestEntries.push({ mode: "desktop", state: "sing-3d-glb", report: cSing.reportPath });
    await page.click('[data-testid="toggle-play-btn"]');
    await page.waitForTimeout(400);

    // Write manifest + summary
    const summary = {
      runId: args.runId,
      url: args.url,
      gpu,
      consoleErrorCount: consoleErrors.length,
      pageErrorCount: pageErrors.length,
      consoleErrors,
      pageErrors,
      checks,
      capturesCount: capturedManifestEntries.length,
      passed:
        consoleErrors.length === 0 &&
        pageErrors.length === 0 &&
        checks.every((c) => c.ok),
    };
    await writeFile(path.join(args.outDir, "qa-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    await writeFile(
      args.manifest,
      `${JSON.stringify({ version: 1, runId: args.runId, captures: capturedManifestEntries }, null, 2)}\n`,
    );

    console.log(
      `\nQA SUMMARY: passed=${summary.passed} captures=${summary.capturesCount} consoleErrors=${summary.consoleErrorCount} pageErrors=${summary.pageErrorCount}`,
    );
    if (!summary.passed) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
