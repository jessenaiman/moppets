#!/usr/bin/env bun
/**
 * Deterministic Old MacDonald Winter Farm DU blueprint generator & clearance validator.
 *
 *   bun tools/render-farm-du-blueprint.mjs
 *
 * Reads `public/worlds/winter-farm/farm-du-map.json` (the canonical source of truth), runs the shared layout
 * validator from `src/stage/worlds/winterFarmWalkField.ts`, writes `farm-du-blueprint.svg`, rasterizes
 * `farm-du-blueprint.png` (1920x1200, via `rsvg-convert`) and exits non-zero if any clearance rule fails.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FARM_FENCE_RUNS,
  FARM_GATES,
  FARM_HEIGHTS_M,
  FARM_YARDS,
  BELL_HILL_SUMMIT_Y,
  bellHillProfile,
  validateFarmLayout,
} from "../src/stage/worlds/winterFarmWalkField.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public/worlds/winter-farm");
const map = JSON.parse(readFileSync(join(outDir, "farm-du-map.json"), "utf8"));

const W = 1920;
const H = 1200;
const S = 19; // px per metre
const X0 = 30;
const Y0 = 78;
const MIN_X = -38;
const MIN_Z = -28;
const H_M = map.scale.metersPerH;
const px = (x) => (X0 + (x - MIN_X) * S).toFixed(1);
const py = (z) => (Y0 + (z - MIN_Z) * S).toFixed(1);
const du = (m) => Math.round((m / H_M) * 100);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const issues = validateFarmLayout();
const out = [];
const add = (s) => out.push(s);

add(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans, Arial, sans-serif">`);
add(`<rect width="${W}" height="${H}" fill="#f4f0e6"/>`);
add(`<text x="30" y="34" font-size="24" font-weight="700" fill="#1f3a5c">OLD MACDONALD'S WINTER FARM VALLEY - DU BLUEPRINT (farm-du-map.json)</text>`);
add(`<text x="30" y="58" font-size="14" fill="#45566b">1.00H = 100 DU = 254 mm = ${H_M.toFixed(2)} m on stage | grid 5 m (${du(5)} DU) | north (-Z) up | all positions in metres, +X east, +Z south</text>`);

// Ground / walk bounds
const wb = map.footprint.walkBounds;
const gs = map.footprint.groundSizeM;
const gc = map.footprint.groundCenterM;
add(`<rect x="${px(gc[0] - gs[0] / 2)}" y="${py(gc[1] - gs[1] / 2)}" width="${gs[0] * S}" height="${gs[1] * S}" fill="#eef3f8" stroke="#aebfd2" stroke-width="1"/>`);
add(`<rect x="${px(wb.minX)}" y="${py(wb.minZ)}" width="${(wb.maxX - wb.minX) * S}" height="${(wb.maxZ - wb.minZ) * S}" fill="#f9fbfd" stroke="#1f3a5c" stroke-width="2" stroke-dasharray="10 6"/>`);

// Grid
for (let x = -35; x <= 35; x += 5) {
  add(`<line x1="${px(x)}" y1="${py(MIN_Z)}" x2="${px(x)}" y2="${py(30)}" stroke="${x === 0 ? "#7e93ad" : "#d3dde8"}" stroke-width="${x === 0 ? 1.4 : 0.8}"/>`);
  add(`<text x="${px(x)}" y="${Y0 - 6}" font-size="10" fill="#5b6e85" text-anchor="middle">${x}m</text>`);
  add(`<text x="${px(x)}" y="${Y0 - 17}" font-size="9" fill="#8a9bb0" text-anchor="middle">${du(x)}</text>`);
}
for (let z = -25; z <= 30; z += 5) {
  add(`<line x1="${px(MIN_X)}" y1="${py(z)}" x2="${px(38)}" y2="${py(z)}" stroke="${z === 0 ? "#7e93ad" : "#d3dde8"}" stroke-width="${z === 0 ? 1.4 : 0.8}"/>`);
  add(`<text x="${X0 - 4}" y="${Number(py(z)) + 3}" font-size="10" fill="#5b6e85" text-anchor="end">${z}m</text>`);
}
add(`<text x="${X0 - 4}" y="${Y0 - 4}" font-size="9" fill="#8a9bb0" text-anchor="end">DU</text>`);

// Hill contours (every 1 m of elevation) from the shared profile
const hill = map.hill;
for (let h = 1; h < BELL_HILL_SUMMIT_Y; h += 1) {
  const target = h / BELL_HILL_SUMMIT_Y;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const x = hill.centerM[0] + mid * hill.skirtX;
    if (bellHillProfile(x, hill.centerM[1]) > target) lo = mid;
    else hi = mid;
  }
  const d = (lo + hi) / 2;
  add(`<ellipse cx="${px(hill.centerM[0])}" cy="${py(hill.centerM[1])}" rx="${(d * hill.skirtX * S).toFixed(1)}" ry="${(d * hill.skirtZ * S).toFixed(1)}" fill="none" stroke="#7aa07a" stroke-width="1.1"/>`);
  add(`<text x="${(Number(px(hill.centerM[0])) + d * hill.skirtX * S).toFixed(1)}" y="${py(hill.centerM[1])}" font-size="9" fill="#4d7a4d">+${h}m</text>`);
}
add(`<ellipse cx="${px(hill.centerM[0])}" cy="${py(hill.centerM[1])}" rx="${(hill.skirtX * S).toFixed(1)}" ry="${(hill.skirtZ * S).toFixed(1)}" fill="none" stroke="#7aa07a" stroke-width="1.6" stroke-dasharray="4 3"/>`);

// Patches
for (const p of map.patches) {
  const fill = p.fill;
  if (p.kind === "ellipse") {
    add(`<ellipse cx="${px(p.center[0])}" cy="${py(p.center[1])}" rx="${p.rx * S}" ry="${p.rz * S}" fill="${fill}" fill-opacity="0.55" stroke="#8b6b45" stroke-width="1"/>`);
  } else if (p.kind === "diamond") {
    const hh = p.half * S;
    add(`<polygon points="${px(p.center[0])},${(Number(py(p.center[1])) - hh).toFixed(1)} ${(Number(px(p.center[0])) + hh).toFixed(1)},${py(p.center[1])} ${px(p.center[0])},${(Number(py(p.center[1])) + hh).toFixed(1)} ${(Number(px(p.center[0])) - hh).toFixed(1)},${py(p.center[1])}" fill="${fill}" fill-opacity="0.55" stroke="#8b6b45" stroke-width="1"/>`);
  } else {
    add(`<rect x="${(Number(px(p.center[0])) - (p.w * S) / 2).toFixed(1)}" y="${(Number(py(p.center[1])) - (p.d * S) / 2).toFixed(1)}" width="${p.w * S}" height="${p.d * S}" fill="${fill}" fill-opacity="0.55" stroke="#8b6b45" stroke-width="1"/>`);
  }
}

// Roads
for (const r of map.roads) {
  const pts = r.points.map((q) => `${px(q[0])},${py(q[1])}`).join(" ");
  add(`<polyline points="${pts}" fill="none" stroke="#e1c79c" stroke-width="${r.widthM * S}" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`);
}
for (const r of map.roads) {
  const pts = r.points.map((q) => `${px(q[0])},${py(q[1])}`).join(" ");
  add(`<polyline points="${pts}" fill="none" stroke="#a9835a" stroke-width="1" stroke-dasharray="5 4"/>`);
}

// Water
const sp = map.stream.points.map((q) => `${px(q[0])},${py(q[1])}`).join(" ");
add(`<polyline points="${sp}" fill="none" stroke="#9cc9e8" stroke-width="${map.stream.halfWidthM * 2 * S}" stroke-linecap="round" stroke-linejoin="round"/>`);
add(`<ellipse cx="${px(map.pond.centerM[0])}" cy="${py(map.pond.centerM[1])}" rx="${map.pond.iceRx * S}" ry="${map.pond.iceRz * S}" fill="#9cc9e8" stroke="#5f93bb" stroke-width="1.4"/>`);
const br = map.bridge;
add(`<rect x="${px(br.centerM[0] - br.halfSpanX)}" y="${py(br.centerM[1] - br.halfWidthZ)}" width="${br.halfSpanX * 2 * S}" height="${br.halfWidthZ * 2 * S}" fill="#b5743b" stroke="#6b4431" stroke-width="1.6"/>`);
add(`<text x="${px(br.centerM[0])}" y="${Number(py(br.centerM[1])) + 4}" font-size="10" fill="#fff" text-anchor="middle">ARCH +${map.bridge.crownDU}DU</text>`);

// Yards (filming areas)
for (const y of FARM_YARDS) {
  if (y.shape === "rect") {
    add(`<rect x="${(Number(px(y.center[0])) - (y.w * S) / 2).toFixed(1)}" y="${(Number(py(y.center[1])) - (y.d * S) / 2).toFixed(1)}" width="${y.w * S}" height="${y.d * S}" fill="none" stroke="#3b7a57" stroke-width="1.4" stroke-dasharray="3 3"/>`);
  } else {
    add(`<ellipse cx="${px(y.center[0])}" cy="${py(y.center[1])}" rx="${(y.w / 2) * S}" ry="${(y.d / 2) * S}" fill="none" stroke="#3b7a57" stroke-width="1.4" stroke-dasharray="3 3"/>`);
  }
}

// Fences
for (const run of FARM_FENCE_RUNS) {
  const pts = run.pts.map((q) => `${px(q[0])},${py(q[1])}`).join(" ");
  add(`<polyline points="${pts}" fill="none" stroke="${run.fenceId === "fence14" ? "#c0392b" : "#7d4925"}" stroke-width="${run.fenceId === "fence14" ? 3.4 : 2.6}"/>`);
}
for (const g of FARM_GATES) {
  const ex = g.x + Math.cos(g.yaw) * g.width;
  const ez = g.z - Math.sin(g.yaw) * g.width;
  add(`<line x1="${px(g.x)}" y1="${py(g.z)}" x2="${px(ex)}" y2="${py(ez)}" stroke="#2c8a4b" stroke-width="3" stroke-dasharray="2 3"/>`);
  add(`<circle cx="${px(g.x)}" cy="${py(g.z)}" r="3.5" fill="#2c8a4b"/>`);
}

// Buildings and props
for (const b of map.buildings) {
  add(`<rect x="${px(b.minX)}" y="${py(b.minZ)}" width="${(b.maxX - b.minX) * S}" height="${(b.maxZ - b.minZ) * S}" fill="#b8352c" fill-opacity="0.78" stroke="#5c1914" stroke-width="1.4"/>`);
  add(`<text x="${(Number(px((b.minX + b.maxX) / 2))).toFixed(1)}" y="${(Number(py((b.minZ + b.maxZ) / 2)) + 3).toFixed(1)}" font-size="8.5" fill="#fff" text-anchor="middle">${esc(b.label)}</text>`);
}
for (const c of map.circles) {
  add(`<circle cx="${px(c.x)}" cy="${py(c.z)}" r="${Math.max(2.5, c.r * S)}" fill="#6b4431" fill-opacity="0.8" stroke="#33200f" stroke-width="1"/>`);
}

// Zone markers
for (const z of map.zones) {
  add(`<circle cx="${px(z.centerM[0])}" cy="${py(z.centerM[1])}" r="${z.radiusM * S}" fill="none" stroke="#1f3a5c" stroke-width="0.9" stroke-dasharray="1 5" opacity="0.7"/>`);
  add(`<circle cx="${px(z.centerM[0])}" cy="${py(z.centerM[1])}" r="11" fill="#1f3a5c"/>`);
  add(`<text x="${px(z.centerM[0])}" y="${Number(py(z.centerM[1])) + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">${z.zoneNumber}</text>`);
  add(`<polygon points="${px(z.spawnM[0])},${(Number(py(z.spawnM[1])) - 5).toFixed(1)} ${(Number(px(z.spawnM[0])) + 4).toFixed(1)},${(Number(py(z.spawnM[1])) + 4).toFixed(1)} ${(Number(px(z.spawnM[0])) - 4).toFixed(1)},${(Number(py(z.spawnM[1])) + 4).toFixed(1)}" fill="#e6a100" stroke="#6b4a00" stroke-width="0.8"/>`);
}

// Scale bar (10 m)
const sbx = X0 + 10;
const sby = H - 22;
add(`<rect x="${sbx}" y="${sby}" width="${5 * S}" height="6" fill="#1f3a5c"/><rect x="${sbx + 5 * S}" y="${sby}" width="${5 * S}" height="6" fill="#fff" stroke="#1f3a5c"/>`);
add(`<text x="${sbx}" y="${sby - 4}" font-size="10" fill="#1f3a5c">0</text><text x="${sbx + 5 * S}" y="${sby + 18}" font-size="10" fill="#1f3a5c" text-anchor="middle">5 m = ${du(5)} DU</text><text x="${sbx + 10 * S + 6}" y="${sby + 6}" font-size="10" fill="#1f3a5c">10 m = ${du(10)} DU (${(10 / H_M).toFixed(1)}H)</text>`);

// Legend panel
const LX = 1500;
add(`<rect x="${LX}" y="70" width="400" height="1110" fill="#fbf8f0" stroke="#c9bfa8"/>`);
let ly = 94;
add(`<text x="${LX + 14}" y="${ly}" font-size="15" font-weight="700" fill="#1f3a5c">16 CANONICAL ZONES</text>`);
ly += 8;
for (const z of map.zones) {
  ly += 19;
  add(`<circle cx="${LX + 24}" cy="${ly - 4}" r="8.5" fill="#1f3a5c"/><text x="${LX + 24}" y="${ly - 0.5}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">${z.zoneNumber}</text>`);
  add(`<text x="${LX + 42}" y="${ly}" font-size="12" fill="#222">${esc(z.name)} (${z.centerM[0]}, ${z.centerM[1]})</text>`);
}
ly += 30;
add(`<text x="${LX + 14}" y="${ly}" font-size="15" font-weight="700" fill="#1f3a5c">PROPORTION LOCKS (H = ${H_M} m)</text>`);
const locks = [
  ["Signboard mount", map.heightsDU.signboardMount],
  ["Barn / school doorway lintel", map.heightsDU.doorLintel],
  ["Log cabin door", map.heightsDU.cabinDoor],
  ["Split-rail fence & X-gate", map.heightsDU.fence],
  ["Red mailbox", map.heightsDU.mailbox],
  ["Picnic table", map.heightsDU.picnicTable],
  ["Arched bridge crown", map.heightsDU.bridgeArch],
  ["Bell Pavilion hill", map.heightsDU.hillElevation],
];
for (const [label, d] of locks) {
  ly += 18;
  add(`<text x="${LX + 14}" y="${ly}" font-size="12" fill="#222">${esc(label)}: ${(d / 100).toFixed(2)}H = ${d} DU = ${((d / 100) * H_M).toFixed(2)} m</text>`);
}
ly += 30;
add(`<text x="${LX + 14}" y="${ly}" font-size="15" font-weight="700" fill="#1f3a5c">FILMING YARDS (min area)</text>`);
for (const y of FARM_YARDS) {
  ly += 17;
  add(`<text x="${LX + 14}" y="${ly}" font-size="11.5" fill="#222">${esc(y.label)}: ${y.areaM2.toFixed(0)} m2 (${(y.areaM2 / (H_M * H_M)).toFixed(0)} H2)</text>`);
}
ly += 30;
add(`<text x="${LX + 14}" y="${ly}" font-size="15" font-weight="700" fill="${issues.length ? "#b3261e" : "#2c8a4b"}">CLEARANCE VALIDATION: ${issues.length ? `${issues.length} ISSUE(S)` : "PASS"}</text>`);
for (const iss of issues.slice(0, 6)) {
  ly += 16;
  add(`<text x="${LX + 14}" y="${ly}" font-size="10.5" fill="#b3261e">${esc(iss)}</text>`);
}
ly += 26;
add(`<text x="${LX + 14}" y="${ly}" font-size="11" fill="#555">Legend: red = buildings, brown dots = props, brown line = 0.55H fence,</text>`);
add(`<text x="${LX + 14}" y="${ly + 15}" font-size="11" fill="#555">red thick = D-7 continuous pond fence (no gate), green dashes = X-gates,</text>`);
add(`<text x="${LX + 14}" y="${ly + 30}" font-size="11" fill="#555">orange triangles = zone spawns, green dashed = filming yards.</text>`);
add(`</svg>`);

const svgPath = join(outDir, "farm-du-blueprint.svg");
const pngPath = join(outDir, "farm-du-blueprint.png");
writeFileSync(svgPath, out.join("\n"));
execFileSync("rsvg-convert", ["-w", String(W), "-h", String(H), "-o", pngPath, svgPath]);
console.log(`wrote ${svgPath}\nwrote ${pngPath}`);
if (issues.length) {
  console.error(`CLEARANCE FAILED:\n- ${issues.join("\n- ")}`);
  process.exit(1);
}
console.log("clearance validation: PASS");
