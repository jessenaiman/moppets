#!/usr/bin/env node
/**
 * 4x2 Stop-Motion Cardboard Sprite-Sheet Tool & SVG Vectorizer (`tools/build-cardboard-sheets.mjs`, `S-38`).
 *
 * Slices a `4x2` character sprite sheet (`#00FF00` chroma green, `#FF00FF` chroma magenta,
 * or transparent alpha — zero `gflow` calls, zero local Blender GPU) into 8 cells, performs
 * border-seeded chroma keying + boundary despill (preserving interior greens like Chip's PCB crest),
 * traces each cel into a standalone editable `.svg` + 2x raster via CPU `vectorcraft-cli --safe-mode`,
 * locks ground-contact frames to a shared sole baseline (`bottomY = cellH - 5`) while preserving
 * vertical hop lift on mid-air frames, and writes:
 *   - `public/cast/<id>/cel-svg/<action>-cel-0.svg` .. `<action>-cel-7.svg`
 *   - `public/cast/<id>/cardboard-<action>-4x2.webp`
 *   - `public/cast/<id>/cardboard-<action>-4x2.json` (per-cel beak/mouth & eye anchors)
 *
 * Usage:
 *   node tools/build-cardboard-sheets.mjs [--cast chip] [--action acting] [--input path] [--air-frames 2,3]
 *   node tools/build-cardboard-sheets.mjs --check [--cast chip] [--action acting]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const TRACE_PARAMS = JSON.stringify({
  params: {
    mode: "color",
    palette: "limited",
    colors: 28,
    paths: 82,
    corners: 75,
    noise: 4,
    method: "overlapping",
    ignoreWhite: false,
  },
});

const PYTHON_SLICE_AND_KEY = String.raw`
import json
import os
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

sheet_path, out_dir = sys.argv[1:3]
im = Image.open(sheet_path).convert("RGBA")
arr = np.array(im)
H, W, _ = arr.shape
cw, ch = W // 4, H // 2

cells_meta = []

for idx in range(8):
    r_i, c_i = divmod(idx, 4)
    cell = arr[r_i * ch:(r_i + 1) * ch, c_i * cw:(c_i + 1) * cw].copy()
    rgb = cell[:, :, :3].astype(np.float32)
    a_orig = cell[:, :, 3].copy()

    corners_a = [int(a_orig[0, 0]), int(a_orig[0, cw - 1]), int(a_orig[ch - 1, 0]), int(a_orig[ch - 1, cw - 1])]
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    if max(corners_a) < 32:
        mode = "alpha"
        fg = (a_orig >= 80).astype(np.uint8) * 255
    else:
        c0 = rgb[0, 0]
        if c0[1] > 145 and (c0[1] - max(c0[0], c0[2])) > 40:
            mode = "chroma-green"
            bg_cand = ((g > 135) & ((g - np.maximum(r, b)) > 34)).astype(np.uint8)
        elif c0[0] > 145 and c0[2] > 145 and (min(c0[0], c0[2]) - c0[1]) > 40:
            mode = "chroma-magenta"
            bg_cand = ((r > 135) & (b > 135) & ((np.minimum(r, b) - g) > 34)).astype(np.uint8)
        else:
            mode = "alpha"
            fg = (a_orig >= 80).astype(np.uint8) * 255
            bg_cand = None

        if bg_cand is not None:
            num, labels = cv2.connectedComponents(bg_cand, connectivity=8)
            border_lbls = (
                set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
            )
            border_lbls.discard(0)
            bg_mask = np.isin(labels, list(border_lbls))
            # Also remove enclosed green/magenta holes strictly between legs/arms (not bright white-bordered interior LEDs)
            for lbl in range(1, num):
                if lbl in border_lbls:
                    continue
                pts = labels == lbl
                if int(pts.sum()) >= 14:
                    if mode == "chroma-green" and float((g[pts] - np.maximum(r[pts], b[pts])).mean()) > 95.0:
                        bg_mask |= pts
                    elif mode == "chroma-magenta" and float((np.minimum(r[pts], b[pts]) - g[pts]).mean()) > 95.0:
                        bg_mask |= pts
            fg = (~bg_mask).astype(np.uint8) * 255

    # Keep main connected character component(s) and strip tiny JPEG dust
    n_cc, cc_lbl = cv2.connectedComponents((fg >= 128).astype(np.uint8), connectivity=8)
    clean_fg = np.zeros_like(fg)
    for c_idx in range(1, n_cc):
        pts = cc_lbl == c_idx
        if int(pts.sum()) >= 64:
            clean_fg[pts] = 255

    fg_bool = clean_fg >= 128
    d_in = distance_transform_edt(fg_bool)

    # Boundary-only chroma despill (protects interior greens like Chip's PCB crest!)
    if mode == "chroma-green":
        edge_zone = fg_bool & (d_in <= 5.5)
        spill = np.maximum(0.0, g - (np.maximum(r, b) - 2.0))
        rgb[:, :, 1] = np.where(edge_zone, g - spill * 0.96, g)
    elif mode == "chroma-magenta":
        edge_zone = fg_bool & (d_in <= 5.5)
        spill_r = np.maximum(0.0, r - (g + 4.0))
        spill_b = np.maximum(0.0, b - (g + 4.0))
        rgb[:, :, 0] = np.where(edge_zone, r - spill_r * 0.92, r)
        rgb[:, :, 2] = np.where(edge_zone, b - spill_b * 0.92, b)

    rgb_u8 = np.clip(np.round(rgb), 0, 255).astype(np.uint8)

    # Detect whether source cel already carries a #FFF5E4 cream scissor-cut border
    outer_ring = fg_bool & (d_in >= 1.5) & (d_in <= 5.0)
    if int(outer_ring.sum()) > 40:
        ring_rgb = rgb_u8[outer_ring].astype(np.float32)
        ring_lum = (0.299 * ring_rgb[:, 0] + 0.587 * ring_rgb[:, 1] + 0.114 * ring_rgb[:, 2]).mean()
        ring_chroma = (np.max(ring_rgb, axis=1) - np.min(ring_rgb, axis=1)).mean()
        has_cream_rim = bool(ring_lum > 205.0 and ring_chroma < 46.0)
    else:
        has_cream_rim = False

    ys, xs = np.where(fg_bool)
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())

    # Extrapolate foreground RGB 3px outward so VectorCraft never blends edges with background
    dist_bg, indices = distance_transform_edt(~fg_bool, return_indices=True)
    ext_rgb = rgb_u8[indices[0], indices[1]]
    collar_alpha = np.where(dist_bg <= 2.0, 255, 0).astype(np.uint8)

    in_png = os.path.join(out_dir, f"cel-{idx}-in.png")
    mask_png = os.path.join(out_dir, f"cel-{idx}-mask.png")
    Image.fromarray(np.dstack([ext_rgb, collar_alpha])).save(in_png)
    Image.fromarray(clean_fg).save(mask_png)

    cells_meta.append({
        "idx": idx,
        "mode": mode,
        "hasCreamRim": has_cream_rim,
        "cellSize": [cw, ch],
        "bbox": [x0, y0, x1, y1],
    })

print(json.dumps(cells_meta))
`;

const PYTHON_ASSEMBLE_ATLAS = String.raw`
import json
import os
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

tmp_dir, cells_json, air_frames_json, cast_id, action_name, out_webp, out_json = sys.argv[1:8]
cells = json.loads(cells_json)
air_frames = set(json.loads(air_frames_json))

CELL_W = 416
CELL_H = 576
BOT_PAD = 5
TOP_PAD = 10
PAPER = np.array([255.0, 245.0, 228.0], dtype=np.float32)  # #FFF5E4
INK = np.array([34.0, 23.0, 18.0], dtype=np.float32)      # #221712

ground_heights = [c["bbox"][3] - c["bbox"][1] + 1 for c in cells if c["idx"] not in air_frames]
ref_src_h = float(np.median(ground_heights)) if ground_heights else float(cells[0]["bbox"][3] - cells[0]["bbox"][1] + 1)
ground_bots = [c["bbox"][3] for c in cells if c["idx"] not in air_frames]
ref_bot_y = float(np.median(ground_bots)) if ground_bots else float(cells[0]["bbox"][3])

target_ground_h = CELL_H - TOP_PAD - BOT_PAD - 8
uniform_scale = min(
    target_ground_h / max(1.0, ref_src_h),
    (CELL_W - 24) / max(1.0, max(c["bbox"][2] - c["bbox"][0] + 1 for c in cells)),
)

atlas_rgba = np.zeros((CELL_H * 2, CELL_W * 4, 4), dtype=np.uint8)
cels_out = []

for c in cells:
    idx = c["idx"]
    has_rim = c["hasCreamRim"]
    traced_png = os.path.join(tmp_dir, f"cel-{idx}-traced.png")
    mask_png = os.path.join(tmp_dir, f"cel-{idx}-mask.png")

    traced = np.array(Image.open(traced_png).convert("RGBA"))
    th, tw, _ = traced.shape
    mask_orig = np.array(Image.open(mask_png).convert("L"))
    mask_2x = np.array(Image.fromarray(mask_orig).resize((tw, th), Image.Resampling.BILINEAR))

    ys, xs = np.where(mask_2x >= 128)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())

    # 2x supersampled cel assembly
    SS = 2
    W_SS, H_SS = CELL_W * SS, CELL_H * SS
    sc_from_2x = uniform_scale * 0.5  # traced is 2x of source cell
    cw_ss = int(round((x1 - x0 + 1) * sc_from_2x * SS))
    ch_ss = int(round((y1 - y0 + 1) * sc_from_2x * SS))

    crop_rgb = np.array(
        Image.fromarray(traced[y0:y1 + 1, x0:x1 + 1, :3]).resize((cw_ss, ch_ss), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    crop_a = (
        np.array(
            Image.fromarray(mask_2x[y0:y1 + 1, x0:x1 + 1]).resize((cw_ss, ch_ss), Image.Resampling.BILINEAR),
            dtype=np.float32,
        )
        / 255.0
    )

    fg_c = crop_a >= 0.5
    _, idx_c = distance_transform_edt(~fg_c, return_indices=True)
    crop_rgb_filled = crop_rgb[idx_c[0], idx_c[1]]

    # Air-frame vertical lift (locked sole baseline at CELL_H - BOT_PAD for all ground-contact frames!)
    extra_lift_px = 0
    if idx in air_frames:
        natural_lift = max(0.0, (ref_bot_y - c["bbox"][3]) * uniform_scale)
        extra_lift_px = int(round(max(22.0 if idx == 2 else 30.0, natural_lift)))

    rim_pad = 0 if has_rim else 12
    ox = (W_SS - cw_ss) // 2
    oy = max(4 * SS, H_SS - (BOT_PAD + rim_pad + extra_lift_px) * SS - ch_ss)

    canvas_rgb = np.zeros((H_SS, W_SS, 3), dtype=np.float32)
    canvas_mask = np.zeros((H_SS, W_SS), dtype=np.float32)
    canvas_rgb[oy:oy + ch_ss, ox:ox + cw_ss] = crop_rgb_filled
    canvas_mask[oy:oy + ch_ss, ox:ox + cw_ss] = crop_a

    blur_m = cv2.GaussianBlur(canvas_mask, (7, 7), 1.5)
    fg_smooth = blur_m >= 0.48
    d_out = distance_transform_edt(~fg_smooth) / float(SS)
    d_in = distance_transform_edt(fg_smooth) / float(SS)
    d = d_out - d_in

    _, idx_full = distance_transform_edt(~fg_smooth, return_indices=True)
    char_ext = canvas_rgb[idx_full[0], idx_full[1]]

    if has_rim:
        # Source already has #FFF5E4 cream cardstock border; anti-alias cleanly at d = 0 with zero halo
        out_rgb = char_ext
        out_a = np.clip((0.55 - d) / 0.9, 0.0, 1.0)
    else:
        # Raw render without cardstock rim: composite #221712 sepia contour + #FFF5E4 12px scissor-cut rim
        out_rgb = np.broadcast_to(PAPER, (H_SS, W_SS, 3)).copy()
        t_ink = np.clip((4.5 + 0.45 - d) / 0.9, 0.0, 1.0)[:, :, None]
        out_rgb = out_rgb * (1.0 - t_ink) + INK * t_ink
        ink_in = np.minimum(0.9, np.maximum(0.0, d_in - 1.8))
        t_char = np.clip((-ink_in + 0.45 - d) / 0.9, 0.0, 1.0)[:, :, None]
        out_rgb = out_rgb * (1.0 - t_char) + char_ext * t_char
        out_a = np.clip((12.0 + 0.45 - d) / 0.9, 0.0, 1.0)

    rgb_pm = out_rgb * out_a[:, :, None]
    pm_r = cv2.resize(rgb_pm, (CELL_W, CELL_H), interpolation=cv2.INTER_AREA)
    a_r = cv2.resize(out_a, (CELL_W, CELL_H), interpolation=cv2.INTER_AREA)
    unpm = np.where(a_r[:, :, None] > 1e-3, pm_r / np.maximum(a_r[:, :, None], 1e-3), PAPER)
    a_u8 = np.clip(np.round(a_r * 255.0), 0, 255).astype(np.uint8)
    a_u8[a_u8 < 6] = 0
    a_u8[0, :] = 0
    a_u8[-1, :] = 0
    a_u8[:, 0] = 0
    a_u8[:, -1] = 0

    cel_u8 = np.dstack([np.clip(np.round(unpm), 0, 255).astype(np.uint8), a_u8])
    r_i, c_i = divmod(idx, 4)
    atlas_rgba[r_i * CELL_H:(r_i + 1) * CELL_H, c_i * CELL_W:(c_i + 1) * CELL_W] = cel_u8

    # Detect per-cel beak/mouth anchor automatically (warm yellow-gold beak on Chip, or head-third fallback)
    fg_cel = a_u8 >= 128
    fys, fxs = np.where(fg_cel)
    cy0, cy1 = int(fys.min()), int(fys.max())
    cx0, cx1 = int(fxs.min()), int(fxs.max())
    cr, cg, cb = cel_u8[:, :, 0].astype(np.float32), cel_u8[:, :, 1].astype(np.float32), cel_u8[:, :, 2].astype(np.float32)
    yy = np.arange(CELL_H)[:, None]
    head_band = fg_cel & (yy >= cy0 + int((cy1 - cy0) * 0.22)) & (yy <= cy0 + int((cy1 - cy0) * 0.37))
    beak_mask = head_band & (cr > 195) & (cg > 125) & (cb < 90) & ((cr - cb) > 105)
    bys, bxs = np.where(beak_mask)
    if len(bxs) >= 20:
        mcx = float(bxs.mean()) / CELL_W
        mcy = float(bys.mean()) / CELL_H
    else:
        mcx = float(cx0 + cx1) * 0.5 / CELL_W
        mcy = float(cy0 + (cy1 - cy0) * 0.348) / CELL_H

    cels_out.append({
        "cel": idx,
        "airborne": idx in air_frames,
        "bottomY": cy1,
        "mouthCenter": [round(mcx, 4), round(mcy, 4)],
        "eyeLineY": round(max(0.08, mcy - 0.052), 4),
        "eyeSpanX": 0.185,
        "svgUrl": f"/cast/{cast_id}/cel-svg/{action_name}-cel-{idx}.svg",
    })

os.makedirs(os.path.dirname(out_webp), exist_ok=True)
Image.fromarray(atlas_rgba).save(out_webp, format="WEBP", lossless=False, quality=92, alpha_quality=100, exact=True, method=6)

meta = {
    "castId": cast_id,
    "action": action_name,
    "grid": [4, 2],
    "cellWidth": CELL_W,
    "cellHeight": CELL_H,
    "atlasWidth": CELL_W * 4,
    "atlasHeight": CELL_H * 2,
    "fps": 12,
    "atlasUrl": f"/cast/{cast_id}/cardboard-{action_name}-4x2.webp",
    "cels": cels_out,
}
with open(out_json, "w", encoding="utf-8") as fh:
    json.dump(meta, fh, indent=2)
print(json.dumps({"atlas": out_webp, "meta": out_json, "cels": len(cels_out)}))
`;

const PYTHON_CHECK_ATLAS = String.raw`
import json
import os
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

repo_root, cast_id, action_name = sys.argv[1:4]
webp_p = os.path.join(repo_root, "public", "cast", cast_id, f"cardboard-{action_name}-4x2.webp")
json_p = os.path.join(repo_root, "public", "cast", cast_id, f"cardboard-{action_name}-4x2.json")

if not os.path.exists(webp_p) or not os.path.exists(json_p):
    print(f"FAIL: missing {webp_p} or {json_p}", file=sys.stderr)
    sys.exit(1)

meta = json.load(open(json_p, "r", encoding="utf-8"))
im = Image.open(webp_p).convert("RGBA")
arr = np.array(im)
cw, ch = meta["cellWidth"], meta["cellHeight"]
failures = []
ground_bots = []

for cel_info in meta["cels"]:
    idx = cel_info["cel"]
    svg_rel = cel_info["svgUrl"].lstrip("/")
    svg_p = os.path.join(repo_root, "public", svg_rel)
    if not os.path.exists(svg_p) or os.path.getsize(svg_p) < 256:
        failures.append(f"cel {idx}: missing/empty SVG {svg_p}")
        continue

    r_i, c_i = divmod(idx, 4)
    cel = arr[r_i * ch:(r_i + 1) * ch, c_i * cw:(c_i + 1) * cw]
    a = cel[:, :, 3]
    corners = [int(a[0, 0]), int(a[0, cw - 1]), int(a[ch - 1, 0]), int(a[ch - 1, cw - 1])]
    if any(c != 0 for c in corners):
        failures.append(f"cel {idx}: non-zero corner alpha={corners}")

    # Check zero outer chroma-green halo along the outer 3px silhouette rim
    fg = a >= 128
    d_in = distance_transform_edt(fg)
    outer_rim = fg & (d_in >= 1.0) & (d_in <= 2.5)
    r, g, b = cel[:, :, 0].astype(np.float32), cel[:, :, 1].astype(np.float32), cel[:, :, 2].astype(np.float32)
    green_excess = float((g[outer_rim] - np.maximum(r[outer_rim], b[outer_rim])).max()) if int(outer_rim.sum()) else 0.0
    if green_excess > 24.0:
        failures.append(f"cel {idx}: chroma-green halo detected on outer rim (max excess={green_excess:.1f})")

    ys, _ = np.where(fg)
    bot_y = int(ys.max())
    if not cel_info["airborne"]:
        ground_bots.append(bot_y)
    print(
        f"OK  {cast_id}:{action_name}[{idx}]  {cw}x{ch}  airborne={str(cel_info['airborne']):5s}  "
        f"bottomY={bot_y}/{ch}  rimGreenExcess={green_excess:4.1f}  mouth={cel_info['mouthCenter']}  svg={os.path.getsize(svg_p)//1024}KB"
    )

if ground_bots and (max(ground_bots) - min(ground_bots)) > 2:
    failures.append(f"ground-frame sole jitter > 2px: {ground_bots}")

if failures:
    for f in failures:
        print("FAIL:", f, file=sys.stderr)
    sys.exit(1)

print(f"CHECK PASSED: {cast_id} cardboard-{action_name}-4x2.webp + 8 SVGs verified (sole spread={max(ground_bots)-min(ground_bots)}px).")
`;

function parseArgs(argv) {
  let castId = "chip";
  let action = "acting";
  let inputPath = null;
  let check = false;
  let airFrames = [2, 3];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") check = true;
    else if (a === "--cast" && argv[i + 1]) castId = argv[++i];
    else if (a === "--action" && argv[i + 1]) action = argv[++i];
    else if (a === "--input" && argv[i + 1]) inputPath = path.resolve(argv[++i]);
    else if (a === "--air-frames" && argv[i + 1]) {
      const raw = argv[++i].trim();
      airFrames = raw === "none" ? [] : raw.split(",").map((n) => Number(n.trim())).filter(Number.isFinite);
    }
  }
  return { castId, action, inputPath, check, airFrames };
}

function main() {
  const { castId, action, inputPath, check, airFrames } = parseArgs(process.argv.slice(2));

  if (check) {
    execFileSync("python3", ["-c", PYTHON_CHECK_ATLAS, REPO_ROOT, castId, action], { stdio: "inherit" });
    return;
  }

  const castDir = path.join(REPO_ROOT, "public", "cast", castId);
  const resolvedInput =
    inputPath ??
    [
      path.join(castDir, "cardboard-source-4x2.jpg"),
      path.join(castDir, "cardboard-source-4x2.png"),
      path.join(castDir, "acting-sheet.webp"),
      path.join(castDir, "walk.webp"),
    ].find((p) => fs.existsSync(p));

  if (!resolvedInput || !fs.existsSync(resolvedInput)) {
    throw new Error(`No 4x2 source sheet found for ${castId} (looked in ${castDir})`);
  }

  const svgDir = path.join(castDir, "cel-svg");
  fs.mkdirSync(svgDir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `moppet-sheet-${castId}-`));

  try {
    const cellsJson = execFileSync("python3", ["-c", PYTHON_SLICE_AND_KEY, resolvedInput, tmpDir], {
      encoding: "utf8",
    }).trim();
    const cells = JSON.parse(cellsJson);

    for (const c of cells) {
      const idx = c.idx;
      const inPng = path.join(tmpDir, `cel-${idx}-in.png`);
      const tracedPng = path.join(tmpDir, `cel-${idx}-traced.png`);
      const outSvg = path.join(svgDir, `${action}-cel-${idx}.svg`);

      execFileSync(
        "vectorcraft-cli",
        [
          "--safe-mode",
          "run",
          "--in",
          inPng,
          "--cmd",
          "select.all",
          "--cmd",
          "imageTrace.makeAndExpand",
          "--params",
          TRACE_PARAMS,
          "--export",
          outSvg,
          "--export",
          tracedPng,
          "--scale",
          "2",
        ],
        { stdio: ["ignore", "pipe", "inherit"] },
      );
    }

    const outWebp = path.join(castDir, `cardboard-${action}-4x2.webp`);
    const outJson = path.join(castDir, `cardboard-${action}-4x2.json`);

    const summary = execFileSync(
      "python3",
      [
        "-c",
        PYTHON_ASSEMBLE_ATLAS,
        tmpDir,
        cellsJson,
        JSON.stringify(airFrames),
        castId,
        action,
        outWebp,
        outJson,
      ],
      { encoding: "utf8" },
    ).trim();

    console.log(`BUILT 4x2 CARDBOARD SHEET + 8 SVGs -> ${summary}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
