#!/usr/bin/env node
/**
 * Flatten all 19 Studio 404 canonical cast `bible-hero.webp` images into crisp
 * gouache/comic die-cut cardboard cutouts (`public/cast/<id>/cardboard-cutout.webp`)
 * using CPU-only `vectorcraft-cli --safe-mode` + smart border-seeded alpha cleanup +
 * Euclidean-distance sepia comic ink contour (`#221712`, ~4.5px) & cream scissor-cut
 * cardstock rim (`#FFF5E4`, ~12px).
 *
 * Usage:
 *   node tools/flatten-cast-vectorcraft.mjs [--only id1,id2] [--sheet /path/to/sheet.png]
 *   node tools/flatten-cast-vectorcraft.mjs --check
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

export const STUDIO_404_CAST_IDS = [
  "chip",
  "clacker",
  "clank",
  "click",
  "cue",
  "deck",
  "folio",
  "fuzz",
  "gruff",
  "hertz",
  "moonbell",
  "neon",
  "ozzi",
  "tabby",
  "tally",
  "thrum",
  "tracker",
  "watt",
  "zap",
];

const TRACE_PARAMS = JSON.stringify({
  params: {
    mode: "color",
    palette: "limited",
    colors: 26,
    paths: 80,
    corners: 74,
    noise: 4,
    method: "overlapping",
    ignoreWhite: false,
  },
});

const PYTHON_PREP_SCRIPT = String.raw`
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

cid, hero_path, out_in_png, out_mask_png = sys.argv[1:5]
im = Image.open(hero_path).convert("RGBA")
arr = np.array(im)
rgb = arr[:, :, :3].copy()
h, w, _ = rgb.shape

def filter_small_dust(fg_u8: np.ndarray, min_area: int = 26) -> np.ndarray:
    n_lbl, lbl = cv2.connectedComponents((fg_u8 >= 128).astype(np.uint8), connectivity=8)
    out = np.zeros_like(fg_u8)
    for idx in range(1, n_lbl):
        pts = lbl == idx
        if int(pts.sum()) >= min_area:
            out[pts] = 255
    return out

def keep_largest_component(fg_u8: np.ndarray) -> np.ndarray:
    n_lbl, lbl = cv2.connectedComponents((fg_u8 >= 128).astype(np.uint8), connectivity=8)
    best_l, best_area = 0, 0
    for idx in range(1, n_lbl):
        area = int((lbl == idx).sum())
        if area > best_area:
            best_area = area
            best_l = idx
    out = np.zeros_like(fg_u8)
    if best_l > 0:
        out[lbl == best_l] = 255
    return out

if cid == "tally":
    f = rgb.astype(np.float32)
    r, g, b = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    b_pixels = np.concatenate([f[:, :6, :], f[:, -6:, :]], axis=1)
    bg_row = np.median(b_pixels, axis=1)[:, None, :]
    dist = np.linalg.norm(f - bg_row, axis=2)
    max_rb = np.maximum(r, b)
    green_excess = g - max_rb
    yy = np.arange(h)[:, None]
    is_bg = (dist < 22.0) | ((green_excess > 26.0) & ~((yy < 150) & (dist >= 22.0)))
    is_bg = is_bg | ((yy > 345) & (green_excess > 17.5) & (g > 95.0))
    fg = (~is_bg).astype(np.uint8) * 255
    ant_box = cv2.morphologyEx(fg[:150, :150], cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    fg[:150, :150] = np.maximum(fg[:150, :150], ant_box)
    alpha = filter_small_dust(fg, min_area=18)
    spill = np.maximum(0.0, g - (max_rb + 3.0))
    f[:, :, 1] = g - spill * 0.92
    rgb = np.clip(f, 0, 255).astype(np.uint8)

elif cid == "watt":
    f = rgb.astype(np.float32)
    r, g, b = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    chroma = np.max(f, axis=2) - np.min(f, axis=2)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    border_cols = np.concatenate([lum[:, :10], lum[:, -10:]], axis=1)
    bg_row_lum = np.median(border_cols, axis=1)[:, None]
    lum_diff = np.abs(lum - bg_row_lum)
    yy = np.arange(h)[:, None]
    is_bg_cand = (chroma < 11.5) & (lum_diff < 19.0)
    is_floor_shadow = (yy >= 352) & (chroma < 11.0) & ((r - b) < 10.0) & (lum > 48.0) & (lum < bg_row_lum + 16.0)
    bg_like = (is_bg_cand | is_floor_shadow).astype(np.uint8)
    num, labels = cv2.connectedComponents(bg_like, connectivity=8)
    border_labels = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    border_labels.discard(0)
    bg_mask = np.isin(labels, list(border_labels))
    for lbl in range(1, num):
        if lbl in border_labels:
            continue
        pts = labels == lbl
        if int(pts.sum()) >= 6 and float(chroma[pts].mean()) < 7.5 and float(lum_diff[pts].mean()) < 12.0:
            bg_mask |= pts
    fg = (~bg_mask).astype(np.uint8) * 255
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    alpha = keep_largest_component(fg)

elif cid in ("hertz", "ozzi", "tracker"):
    f = rgb.astype(np.float32)
    r, g, b = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    chroma = np.max(f, axis=2) - np.min(f, axis=2)
    warmth = r - b
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    gx = cv2.Sobel(lum, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(lum, cv2.CV_32F, 0, 1, ksize=3)
    grad = np.sqrt(gx * gx + gy * gy)
    yy = np.arange(h)[:, None]

    if cid == "ozzi":
        is_white = (lum > 210.0) & (chroma < 13.0) & ~((yy < 135) & (grad > 70.0))
        is_shadow = ((yy >= 350) & (lum > 106.0) & (chroma < 14.0)) | ((yy >= 380) & (lum > 96.0) & (chroma < 16.0))
        bg_like = (is_white | is_shadow).astype(np.uint8)
    elif cid == "tracker":
        is_white = (lum > 224.0) & (chroma < 11.0)
        is_shadow = (yy >= 370) & (lum > 112.0) & (chroma < 12.0) & (warmth < 12.0)
        bg_like = (is_white | is_shadow).astype(np.uint8)
    else:  # hertz
        is_white = (lum > 230.0) & (chroma < 11.0) & ~((yy < 64) & (grad > 42.0))
        is_shadow = (yy >= 372) & (lum > 115.0) & (chroma < 25.0) & (warmth < 25.0)
        bg_like = (is_white | is_shadow).astype(np.uint8)

    num, labels = cv2.connectedComponents(bg_like, connectivity=8)
    border_labels = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    border_labels.discard(0)
    bg_mask = np.isin(labels, list(border_labels))

    for lbl in range(1, num):
        if lbl in border_labels:
            continue
        pts = labels == lbl
        area = int(pts.sum())
        ys_p, xs_p = np.where(pts)
        my, mx_x = float(ys_p.mean()), float(xs_p.mean())
        if cid == "tracker":
            if (14 <= my <= 56 and 95 <= mx_x <= 340) or (160 <= my <= 220 and 104 <= mx_x <= 132):
                continue
        elif cid == "hertz":
            if my > 335 or (58 <= my <= 198 and 115 <= mx_x <= 265):
                continue
        elif cid == "ozzi":
            if (95 <= my <= 235 and 125 <= mx_x <= 295) or (235 <= my <= 295 and 190 <= mx_x <= 230):
                continue
        if area >= 8 and float(lum[pts].mean()) > 228.0 and float(chroma[pts].mean()) < 8.5:
            bg_mask |= pts

    fg = (~bg_mask).astype(np.uint8) * 255
    alpha = keep_largest_component(fg)

else:
    alpha = arr[:, :, 3].copy()
    corners_a = [int(alpha[0, 0]), int(alpha[0, w - 1]), int(alpha[h - 1, 0]), int(alpha[h - 1, w - 1])]
    f = rgb.astype(np.float32)
    r, g, b = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    c0 = f[0, 0]
    is_custom = len(sys.argv) > 5 and sys.argv[5] == "custom"
    if is_custom and max(corners_a) >= 32 and c0[0] > 140 and c0[2] > 140 and (min(c0[0], c0[2]) - c0[1]) > 38:
        bg_cand = ((r > 130) & (b > 130) & ((np.minimum(r, b) - g) > 32)).astype(np.uint8)
        num, labels = cv2.connectedComponents(bg_cand, connectivity=8)
        border_lbls = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
        border_lbls.discard(0)
        bg_mask = np.isin(labels, list(border_lbls))
        fg = (~bg_mask).astype(np.uint8) * 255
        alpha = filter_small_dust(fg, min_area=20)
        rim_d = distance_transform_edt(alpha >= 128)
        rim_z = (alpha >= 128) & (rim_d <= 4.0)
        spill = np.maximum(0.0, np.minimum(r, b) - (g + 4.0))
        f[:, :, 0] = np.where(rim_z, r - spill * 0.88, r)
        f[:, :, 2] = np.where(rim_z, b - spill * 0.88, b)
        rgb = np.clip(f, 0, 255).astype(np.uint8)
    elif is_custom and max(corners_a) >= 32 and c0[1] > 140 and (c0[1] - max(c0[0], c0[2])) > 38:
        bg_cand = ((g > 130) & ((g - np.maximum(r, b)) > 32)).astype(np.uint8)
        num, labels = cv2.connectedComponents(bg_cand, connectivity=8)
        border_lbls = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
        border_lbls.discard(0)
        bg_mask = np.isin(labels, list(border_lbls))
        fg = (~bg_mask).astype(np.uint8) * 255
        alpha = filter_small_dust(fg, min_area=20)
        rim_d = distance_transform_edt(alpha >= 128)
        rim_z = (alpha >= 128) & (rim_d <= 4.0)
        spill = np.maximum(0.0, g - (np.maximum(r, b) + 4.0))
        f[:, :, 1] = np.where(rim_z, g - spill * 0.88, g)
        rgb = np.clip(f, 0, 255).astype(np.uint8)
    else:
        if cid == "gruff" and not is_custom:
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            chroma = np.max(f, axis=2) - np.min(f, axis=2)
            yy = np.arange(h)[:, None]
            xx = np.arange(w)[None, :]
            # Remove white studio floor shadow halo under/between coiled cable boots while preserving silver 1/4" jack plug at bottom-left
            halo = (yy >= 335) & ~((xx < 65) & (yy >= 378)) & (lum > 115.0) & (chroma < 22.0)
            alpha[halo] = 0
        alpha[alpha < 80] = 0
        alpha[alpha >= 80] = 255
        alpha = filter_small_dust(alpha, min_area=28)

# Extrapolate foreground RGB 8px outward so VectorCraft never blends silhouette edges with white canvas
fg_bool = alpha >= 128
dist_bg, indices = distance_transform_edt(~fg_bool, return_indices=True)
ext_rgb = rgb[indices[0], indices[1]]
collar_alpha = np.where(dist_bg <= 2.5, 255, 0).astype(np.uint8)

Image.fromarray(np.dstack([ext_rgb, collar_alpha])).save(out_in_png)
Image.fromarray(alpha).save(out_mask_png)
`;

const PYTHON_COMPOSITE_SCRIPT = String.raw`
import json
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

cid, traced_png, mask_png, out_webp = sys.argv[1:5]

traced_rgba = np.array(Image.open(traced_png).convert("RGBA"))
th, tw, _ = traced_rgba.shape
alpha_orig = np.array(Image.open(mask_png).convert("L"))
alpha_2x = np.array(Image.fromarray(alpha_orig).resize((tw, th), Image.Resampling.BILINEAR))

ys, xs = np.where(alpha_2x >= 128)
y0, y1 = int(ys.min()), int(ys.max())
x0, x1 = int(xs.min()), int(xs.max())

H_FINAL = 576
RIM_PX = 12.0
INK_OUT_PX = 4.5
TOP_PAD = 6
BOT_PAD = 4
SIDE_PAD = 6

char_h_final = H_FINAL - TOP_PAD - BOT_PAD - int(round(2 * RIM_PX))
scale = char_h_final / max(1, (y1 - y0 + 1))
char_w_final = int(round((x1 - x0 + 1) * scale))
W_FINAL = char_w_final + 2 * (SIDE_PAD + int(round(RIM_PX)))
W_FINAL = ((W_FINAL + 3) // 4) * 4

SS = 2
W_SS, H_SS = W_FINAL * SS, H_FINAL * SS

char_w_ss = int(round((x1 - x0 + 1) * scale * SS))
char_h_ss = int(round((y1 - y0 + 1) * scale * SS))
crop_rgb = Image.fromarray(traced_rgba[y0:y1 + 1, x0:x1 + 1, :3]).resize(
    (char_w_ss, char_h_ss), Image.Resampling.LANCZOS
)
crop_a = Image.fromarray(alpha_2x[y0:y1 + 1, x0:x1 + 1]).resize(
    (char_w_ss, char_h_ss), Image.Resampling.BILINEAR
)

canvas_rgb = np.zeros((H_SS, W_SS, 3), dtype=np.float32)
canvas_mask = np.zeros((H_SS, W_SS), dtype=np.float32)

ox = (W_SS - char_w_ss) // 2
oy = H_SS - (BOT_PAD + int(round(RIM_PX))) * SS - char_h_ss

c_rgb_arr = np.array(crop_rgb, dtype=np.float32)
c_a_arr = np.array(crop_a, dtype=np.float32) / 255.0
fg_c = c_a_arr >= 0.5
_, idx_c = distance_transform_edt(~fg_c, return_indices=True)
c_rgb_filled = c_rgb_arr[idx_c[0], idx_c[1]]

canvas_rgb[oy:oy + char_h_ss, ox:ox + char_w_ss] = c_rgb_filled
canvas_mask[oy:oy + char_h_ss, ox:ox + char_w_ss] = c_a_arr

fg_raw = canvas_mask >= 0.5
blur_m = cv2.GaussianBlur(canvas_mask, (7, 7), 1.6)
fg_smooth = (blur_m >= 0.48) | cv2.erode(fg_raw.astype(np.uint8), np.ones((2, 2), np.uint8)).astype(bool)
fg_final = fg_smooth | (fg_raw & (blur_m >= 0.22))

d_out = distance_transform_edt(~fg_final) / float(SS)
d_in = distance_transform_edt(fg_final) / float(SS)
d = d_out - d_in

PAPER = np.array([255.0, 245.0, 228.0], dtype=np.float32)  # #FFF5E4
INK = np.array([34.0, 23.0, 18.0], dtype=np.float32)      # #221712

out_rgb = np.broadcast_to(PAPER, (H_SS, W_SS, 3)).copy()

# Sepia comic ink contour (#221712, ~4.5px outside silhouette)
t_ink_outer = np.clip((INK_OUT_PX + 0.45 - d) / 0.9, 0.0, 1.0)[:, :, None]
out_rgb = out_rgb * (1.0 - t_ink_outer) + INK * t_ink_outer

# Adaptive inward ink overlap (0.9px on broad edges, tapering to 0 on thin <2px antennas/wires)
ink_in_eff = np.minimum(0.9, np.maximum(0.0, d_in - 1.8))
t_char = np.clip((-ink_in_eff + 0.45 - d) / 0.9, 0.0, 1.0)[:, :, None]
_, idx_full = distance_transform_edt(~fg_final, return_indices=True)
char_rgb_ext = canvas_rgb[idx_full[0], idx_full[1]]
out_rgb = out_rgb * (1.0 - t_char) + char_rgb_ext * t_char

# Cream scissor-cut cardstock rim (#FFF5E4, ~12px outside silhouette)
out_a = np.clip((RIM_PX + 0.45 - d) / 0.9, 0.0, 1.0)

rgb_pm = out_rgb * out_a[:, :, None]
pm_r = cv2.resize(rgb_pm, (W_FINAL, H_FINAL), interpolation=cv2.INTER_AREA)
a_r = cv2.resize(out_a, (W_FINAL, H_FINAL), interpolation=cv2.INTER_AREA)
unpm = np.where(a_r[:, :, None] > 1e-3, pm_r / np.maximum(a_r[:, :, None], 1e-3), PAPER)
a_u8 = np.clip(np.round(a_r * 255.0), 0, 255).astype(np.uint8)
a_u8[a_u8 < 6] = 0
# Guarantee strict zero alpha at outer 2px perimeter so corners and borders never leak
a_u8[0, :] = 0
a_u8[-1, :] = 0
a_u8[:, 0] = 0
a_u8[:, -1] = 0

final_im = Image.fromarray(np.dstack([np.clip(np.round(unpm), 0, 255).astype(np.uint8), a_u8]))
final_im.save(out_webp, format="WEBP", lossless=False, quality=92, alpha_quality=100, exact=True, method=6)

# Report exact crop transform so mouthPivot / eye coordinates map deterministically if needed
orig_h, orig_w = alpha_orig.shape
# Map normalized (u, v) in original bible-hero.webp -> normalized (u', v') in final cardboard-cutout.webp
# x_2x = u * tw; x_ss = ox + (x_2x - x0) * scale * SS; u_final = (x_ss / SS) / W_FINAL
print(json.dumps({
    "id": cid,
    "width": W_FINAL,
    "height": H_FINAL,
    "origSize": [orig_w, orig_h],
    "crop2x": [x0, y0, x1, y1],
    "tracedSize": [tw, th],
    "offsetFinal": [ox / SS, oy / SS],
    "scaleFrom2x": scale,
}))
`;

const PYTHON_CHECK_SCRIPT = String.raw`
import json
import os
import sys
import numpy as np
from PIL import Image

repo_root = sys.argv[1]
ids = json.loads(sys.argv[2])
failures = []

for cid in ids:
    p = os.path.join(repo_root, "public", "cast", cid, "cardboard-cutout.webp")
    if not os.path.exists(p):
        failures.append(f"{cid}: MISSING {p}")
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    arr = np.array(im)
    a = arr[:, :, 3]
    corners = [int(a[0, 0]), int(a[0, w - 1]), int(a[h - 1, 0]), int(a[h - 1, w - 1])]
    if any(c != 0 for c in corners):
        failures.append(f"{cid}: non-transparent corner alpha={corners}")
        continue
    # Check center region (35%..65% x, 25%..75% y) has solid opaque pixels
    cx0, cx1 = int(w * 0.35), int(w * 0.65)
    cy0, cy1 = int(h * 0.25), int(h * 0.75)
    center_box = a[cy0:cy1, cx0:cx1]
    opaque_frac = float((center_box == 255).mean())
    center_px = int(a[h // 2, w // 2])
    if opaque_frac < 0.35 or int(center_box.max()) < 255:
        failures.append(f"{cid}: center region insufficiently opaque (frac={opaque_frac:.2f})")
        continue
    ys, _ = np.where(a >= 128)
    bot_y = int(ys.max()) if len(ys) else 0
    if h - 1 - bot_y > 14:
        failures.append(f"{cid}: bottom sole/rim too high above floor (bot_y={bot_y}, h={h})")
        continue
    print(f"OK  {cid:10s}  {w:3d}x{h:3d}  aspect={w/h:.4f}  corners={corners}  centerAlpha={center_px:3d}  opaqueCenter={opaque_frac*100:5.1f}%  bottomY={bot_y}/{h}")

if failures:
    for f in failures:
        print("FAIL:", f, file=sys.stderr)
    sys.exit(1)
print(f"CHECK PASSED: all {len(ids)} Studio 404 cardboard-cutout.webp assets verified.")
`;

const PYTHON_SHEET_SCRIPT = String.raw`
import json
import os
import sys
from PIL import Image, ImageDraw

repo_root, out_png, ids_json = sys.argv[1:4]
ids = json.loads(ids_json)
cols, rows = 5, 4
cw, ch = 648, 620
sheet = Image.new("RGBA", (cols * cw, rows * ch), (36, 40, 50, 255))

for idx, cid in enumerate(ids):
    r_i, c_i = divmod(idx, cols)
    cell = Image.new("RGBA", (cw, ch), (46, 51, 64, 255))
    cd = ImageDraw.Draw(cell)
    tile = 20
    for y in range(28, ch, tile):
        for x in range(0, cw, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                cd.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(60, 66, 82, 255))
    # Stage floor reference line at y = ch - 6
    cd.line([(0, ch - 6), (cw, ch - 6)], fill=(232, 186, 84, 150), width=1)

    p = os.path.join(repo_root, "public", "cast", cid, "cardboard-cutout.webp")
    cut = Image.open(p).convert("RGBA")
    scale = min(1.0, (cw - 16) / cut.width, (ch - 34) / cut.height)
    if scale < 1.0:
        nw, nh = int(round(cut.width * scale)), int(round(cut.height * scale))
        disp = cut.resize((nw, nh), Image.Resampling.LANCZOS)
    else:
        disp = cut
    ox = (cw - disp.width) // 2
    oy = ch - disp.height - 2
    cell.alpha_composite(disp, (ox, oy))
    cd.rectangle([0, 0, cw, 28], fill=(18, 20, 26, 235))
    cd.text((10, 7), f"{cid}  ({cut.width}x{cut.height}, aspect={cut.width/cut.height:.3f})", fill=(255, 245, 228, 255))
    sheet.paste(cell, (c_i * cw, r_i * ch))

os.makedirs(os.path.dirname(out_png), exist_ok=True)
sheet.save(out_png)
print(f"Saved 5x4 contact sheet -> {out_png}")
`;

function parseArgs(argv) {
  let check = false;
  let includeFarm = false;
  let only = null;
  let sheetPath = null;
  let inputPath = null;
  let outPath = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      check = true;
    } else if (arg === "--include-farm") {
      includeFarm = true;
    } else if (arg === "--only" && argv[i + 1]) {
      only = new Set(
        argv[++i]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (arg === "--sheet" && argv[i + 1]) {
      sheetPath = path.resolve(argv[++i]);
    } else if (arg === "--input" && argv[i + 1]) {
      inputPath = path.resolve(argv[++i]);
    } else if (arg === "--out" && argv[i + 1]) {
      outPath = path.resolve(argv[++i]);
    }
  }
  return { check, includeFarm, only, sheetPath, inputPath, outPath };
}

function discoverFarmCutoutJobs() {
  const farmDir = path.join(REPO_ROOT, "public", "cast", "farm");
  if (!fs.existsSync(farmDir)) return [];
  return fs
    .readdirSync(farmDir)
    .filter((f) => f.endsWith("-cutout.png"))
    .sort()
    .map((file) => {
      const id = file.replace(/-cutout\.png$/, "");
      return {
        cid: id,
        heroPath: path.join(farmDir, file),
        outWebp: path.join(farmDir, `${id}-cardboard.webp`),
      };
    });
}

function main() {
  const { check, includeFarm, only, sheetPath, inputPath, outPath } = parseArgs(process.argv.slice(2));

  if (check) {
    execFileSync(
      "python3",
      ["-c", PYTHON_CHECK_SCRIPT, REPO_ROOT, JSON.stringify(STUDIO_404_CAST_IDS)],
      { stdio: "inherit" },
    );
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "moppet-vc-cutouts-"));
  const results = [];

  try {
    const jobs =
      inputPath && only && only.size === 1
        ? (() => {
            const [cid] = [...only];
            return [
              {
                cid,
                heroPath: inputPath,
                outWebp: outPath ?? path.join(REPO_ROOT, "public", "cast", cid, "cardboard-cutout.webp"),
                customInput: true,
              },
            ];
          })()
        : STUDIO_404_CAST_IDS.filter((cid) => !only || only.has(cid)).map((cid) => ({
            cid,
            heroPath: path.join(REPO_ROOT, "public", "cast", cid, "bible-hero.webp"),
            outWebp: path.join(REPO_ROOT, "public", "cast", cid, "cardboard-cutout.webp"),
            customInput: false,
          }));
    if (includeFarm && !inputPath) {
      for (const fj of discoverFarmCutoutJobs()) {
        if (!only || only.has(fj.cid)) jobs.push({ ...fj, customInput: false });
      }
    }
    for (const { cid, heroPath, outWebp, customInput } of jobs) {
      if (!fs.existsSync(heroPath)) {
        throw new Error(`Missing source hero image: ${heroPath}`);
      }

      const inPng = path.join(tmpDir, `${cid}-in.png`);
      const maskPng = path.join(tmpDir, `${cid}-mask.png`);
      const tracedPng = path.join(tmpDir, `${cid}-traced.png`);

      if (heroPath.toLowerCase().endsWith(".svg")) {
        execFileSync(
          "vectorcraft-cli",
          ["--safe-mode", "run", "--in", heroPath, "--export", tracedPng, "--scale", "2"],
          { stdio: ["ignore", "pipe", "inherit"] },
        );
        execFileSync(
          "python3",
          [
            "-c",
            "import sys, numpy as np; from PIL import Image; im=Image.open(sys.argv[1]).convert('RGBA'); a=np.array(im)[:,:,3]; Image.fromarray(np.where(a>=48,255,0).astype(np.uint8)).save(sys.argv[2])",
            tracedPng,
            maskPng,
          ],
          { stdio: ["ignore", "inherit", "inherit"] },
        );
      } else {
        execFileSync(
          "python3",
          [
            "-c",
            PYTHON_PREP_SCRIPT,
            customInput ? `${cid}:custom` : cid,
            heroPath,
            inPng,
            maskPng,
            ...(customInput ? ["custom"] : []),
          ],
          { stdio: ["ignore", "inherit", "inherit"] },
        );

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
            tracedPng,
            "--scale",
            "2",
          ],
          { stdio: ["ignore", "pipe", "inherit"] },
        );
      }

      const metaJson = execFileSync(
        "python3",
        ["-c", PYTHON_COMPOSITE_SCRIPT, cid, tracedPng, maskPng, outWebp],
        { encoding: "utf8" },
      ).trim();

      const meta = JSON.parse(metaJson);
      results.push(meta);
      console.log(`FLATTENED  ${cid.padEnd(10)} -> ${meta.width}x${meta.height} (${outWebp})`);
    }

    if (sheetPath) {
      execFileSync(
        "python3",
        ["-c", PYTHON_SHEET_SCRIPT, REPO_ROOT, sheetPath, JSON.stringify(STUDIO_404_CAST_IDS)],
        { stdio: "inherit" },
      );
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
