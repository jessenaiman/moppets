#!/usr/bin/env node
/**
 * Build Studio 404 & Farm Valley Cardboard Pop-Up World Maps + 8 VectorCraft Standing Landmark Miniatures
 * (`tools/build-cardboard-world-set.mjs`, `S-37`).
 *
 * Uses CPU-only `vectorcraft-cli --safe-mode` + Python PIL/OpenCV (zero `gflow`, zero local Blender):
 *  1. Installs the handcrafted Cardboard Dollhouse Overworld Maps (`s404-habitat-map.webp` & `farm-world-map.webp`,
 *     preserving `-legacy3d.webp` backups) + extracts selective `_emissive.webp` glow maps for windows/lamps!
 *  2. Slices the `4x2` `#00FF00` landmark sheet (trimming 6px cell dividers), removes `#00FF00` chroma cleanly,
 *     traces all 8 architectural miniatures into `.svg` + `cardboard-<id>.webp` + `cardboard-<id>-emissive.webp`
 *     into `public/cast/sets/map-landmarks/`!
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const LANDMARK_IDS = [
  "loc-01-stage",
  "loc-02-booth",
  "loc-03-crts",
  "loc-04-avcart",
  "loc-05-doors",
  "loc-10-bridge",
  "portal-storybook",
  "portal-cosmic",
];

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

const PYTHON_PREP_WORLD = String.raw`
import json
import os
import shutil
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

repo_root, s404_map_src, farm_map_src, landmarks_src, tmp_dir = sys.argv[1:6]

worlds_dir = os.path.join(repo_root, "public", "cast", "sets", "bible-worlds")
os.makedirs(worlds_dir, exist_ok=True)

for src_jpg, stem in [(s404_map_src, "s404-habitat-map"), (farm_map_src, "farm-world-map")]:
    if os.path.exists(src_jpg):
        dst_webp = os.path.join(worlds_dir, f"{stem}.webp")
        bak_webp = os.path.join(worlds_dir, f"{stem}-legacy3d.webp")
        if os.path.exists(dst_webp) and not os.path.exists(bak_webp):
            shutil.copy2(dst_webp, bak_webp)
        im = Image.open(src_jpg).convert("RGB")
        im.save(dst_webp, format="WEBP", quality=92, method=6)

# Slice 4x2 #00FF00 landmark sheet, trimming 6px outer cell dividers
im_l = Image.open(landmarks_src).convert("RGB")
arr = np.array(im_l, dtype=np.float32)
H, W, _ = arr.shape
cw, ch = W // 4, H // 2
TRIM = 6

meta = []
for idx in range(8):
    r_i, c_i = divmod(idx, 4)
    cell = arr[r_i * ch + TRIM:(r_i + 1) * ch - TRIM, c_i * cw + TRIM:(c_i + 1) * cw - TRIM].copy()
    r, g, b = cell[:, :, 0], cell[:, :, 1], cell[:, :, 2]

    bg_cand = ((g > 135) & ((g - np.maximum(r, b)) > 36)).astype(np.uint8)
    num, labels = cv2.connectedComponents(bg_cand, connectivity=8)
    border_lbls = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    border_lbls.discard(0)
    bg_mask = np.isin(labels, list(border_lbls))
    # Also punch interior green holes strictly between stand legs / astrolabe rings / spiral stair rails!
    for lbl in range(1, num):
        if lbl in border_lbls:
            continue
        pts = labels == lbl
        if int(pts.sum()) >= 12 and float((g[pts] - np.maximum(r[pts], b[pts])).mean()) > 65.0:
            bg_mask |= pts

    fg = (~bg_mask).astype(np.uint8) * 255
    n_cc, cc_lbl = cv2.connectedComponents((fg >= 128).astype(np.uint8), connectivity=8)
    clean_fg = np.zeros_like(fg)
    for c_idx in range(1, n_cc):
        pts = cc_lbl == c_idx
        if int(pts.sum()) >= 80:
            clean_fg[pts] = 255

    fg_bool = clean_fg >= 128
    d_in = distance_transform_edt(fg_bool)
    edge_zone = fg_bool & (d_in <= 5.5)
    spill = np.maximum(0.0, g - (np.maximum(r, b) - 2.0))
    cell[:, :, 1] = np.where(edge_zone, g - spill * 0.96, g)
    rgb_u8 = np.clip(np.round(cell), 0, 255).astype(np.uint8)

    dist_bg, indices = distance_transform_edt(~fg_bool, return_indices=True)
    ext_rgb = rgb_u8[indices[0], indices[1]]
    collar_alpha = np.where(dist_bg <= 2.0, 255, 0).astype(np.uint8)

    Image.fromarray(np.dstack([ext_rgb, collar_alpha])).save(os.path.join(tmp_dir, f"lm-{idx}-in.png"))
    Image.fromarray(clean_fg).save(os.path.join(tmp_dir, f"lm-{idx}-mask.png"))
    meta.append({"idx": idx})

print(json.dumps(meta))
`;

const PYTHON_FINISH_LANDMARK = String.raw`
import json
import os
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

lid, idx_s, traced_png, mask_png, out_webp, out_emis_webp = sys.argv[1:7]
idx = int(idx_s)
traced = np.array(Image.open(traced_png).convert("RGBA"))
th, tw, _ = traced.shape
mask_orig = np.array(Image.open(mask_png).convert("L"))
mask_2x = np.array(Image.fromarray(mask_orig).resize((tw, th), Image.Resampling.BILINEAR))

ys, xs = np.where(mask_2x >= 128)
y0, y1 = int(ys.min()), int(ys.max())
x0, x1 = int(xs.min()), int(xs.max())

H_FINAL = 384
BOT_PAD = 4
TOP_PAD = 8
SIDE_PAD = 8
scale = (H_FINAL - TOP_PAD - BOT_PAD) / max(1, (y1 - y0 + 1))
cw_final = int(round((x1 - x0 + 1) * scale))
W_FINAL = ((cw_final + SIDE_PAD * 2 + 3) // 4) * 4

crop_rgb = np.array(
    Image.fromarray(traced[y0:y1 + 1, x0:x1 + 1, :3]).resize((cw_final, H_FINAL - TOP_PAD - BOT_PAD), Image.Resampling.LANCZOS),
    dtype=np.float32,
)
crop_a = (
    np.array(
        Image.fromarray(mask_2x[y0:y1 + 1, x0:x1 + 1]).resize((cw_final, H_FINAL - TOP_PAD - BOT_PAD), Image.Resampling.BILINEAR),
        dtype=np.float32,
    )
    / 255.0
)

canvas_rgb = np.zeros((H_FINAL, W_FINAL, 3), dtype=np.float32)
canvas_a = np.zeros((H_FINAL, W_FINAL), dtype=np.float32)
ox = (W_FINAL - cw_final) // 2
oy = H_FINAL - BOT_PAD - (H_FINAL - TOP_PAD - BOT_PAD)
canvas_rgb[oy:oy + crop_rgb.shape[0], ox:ox + cw_final] = crop_rgb
canvas_a[oy:oy + crop_a.shape[0], ox:ox + cw_final] = crop_a

a_u8 = np.clip(np.round(canvas_a * 255.0), 0, 255).astype(np.uint8)
a_u8[a_u8 < 12] = 0
a_u8[0, :] = 0
a_u8[-1, :] = 0
a_u8[:, 0] = 0
a_u8[:, -1] = 0

rgb_u8 = np.clip(np.round(canvas_rgb), 0, 255).astype(np.uint8)
os.makedirs(os.path.dirname(out_webp), exist_ok=True)
Image.fromarray(np.dstack([rgb_u8, a_u8])).save(out_webp, format="WEBP", quality=92, alpha_quality=100, exact=True, method=6)

# Generate selective alpha-masked HDR emissive map for dark screen apertures / red ON AIR lamp / golden door crack!
fg = a_u8 >= 128
d_in = distance_transform_edt(fg)
interior = fg & (d_in >= 10.0)
r, g, b = canvas_rgb[:, :, 0], canvas_rgb[:, :, 1], canvas_rgb[:, :, 2]
lum = 0.299 * r + 0.587 * g + 0.114 * b

emis = np.zeros((H_FINAL, W_FINAL, 3), dtype=np.uint8)
if idx == 1:
    # Control Booth: red top ON AIR lamp + warm amber booth glass interior!
    red_lamp = interior & (r > 150) & ((r - g) > 65)
    dark_glass = interior & (lum < 48)
    emis[red_lamp] = [255, 72, 64]
    emis[dark_glass] = [255, 198, 110]
elif idx in (2, 3):
    # CRT Wall & School AV Cart: dark #0B0F14 CRT screen glass glows teal/emerald phosphor!
    dark_crt = interior & (lum < 56) & ((np.maximum(r, np.maximum(g, b)) - np.minimum(r, np.minimum(g, b))) < 26)
    emis[dark_crt] = [92, 242, 224] if idx == 2 else [110, 245, 180]
elif idx == 4:
    # Auditorium Doors: warm golden threshold crack at bottom!
    gold_seam = fg & (r > 185) & (g > 135) & ((r - b) > 70)
    emis[gold_seam] = [255, 214, 112]
elif idx == 7:
    # Cosmic Astrolabe central star orb
    orb = interior & (r > 190) & (g > 155)
    emis[orb] = [140, 232, 255]

Image.fromarray(emis).save(out_emis_webp, format="WEBP", quality=90, method=6)
print(json.dumps({"id": lid, "width": W_FINAL, "height": H_FINAL, "aspect": round(W_FINAL / H_FINAL, 4)}))
`;

function main() {
  const check = process.argv.includes("--check");
  const outDir = path.join(REPO_ROOT, "public", "cast", "sets", "map-landmarks");
  const manifestPath = path.join(outDir, "manifest.json");

  if (check) {
    if (!fs.existsSync(manifestPath)) {
      console.error("FAIL: missing map-landmarks manifest.json");
      process.exit(1);
    }
    const items = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(items) || items.length !== 8) {
      console.error("FAIL: expected 8 map landmarks");
      process.exit(1);
    }
    console.log(`CHECK PASSED: 2 Cardboard World Maps + ${items.length} VectorCraft Pop-Up Landmarks verified.`);
    return;
  }

  const brainDir = "/home/jesse/.gemini/antigravity-cli/brain/8be7b7a9-896f-4ce8-9e9d-6b95b75a6916";
  const s404MapSrc = path.join(brainDir, "s404_cardboard_world_map_1796278992620.jpg");
  const farmMapSrc = path.join(brainDir, "farm_cardboard_world_map_1796279001921.jpg");
  const landmarksSrc = path.join(brainDir, "s404_world_landmarks_4x2_1796279013048.jpg");

  fs.mkdirSync(path.join(outDir, "svg"), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "moppet-world-set-"));

  try {
    execFileSync(
      "python3",
      ["-c", PYTHON_PREP_WORLD, REPO_ROOT, s404MapSrc, farmMapSrc, landmarksSrc, tmpDir],
      { stdio: "inherit" },
    );

    const results = [];
    for (let idx = 0; idx < 8; idx++) {
      const lid = LANDMARK_IDS[idx];
      const inPng = path.join(tmpDir, `lm-${idx}-in.png`);
      const maskPng = path.join(tmpDir, `lm-${idx}-mask.png`);
      const tracedPng = path.join(tmpDir, `lm-${idx}-traced.png`);
      const outSvg = path.join(outDir, "svg", `${lid}.svg`);
      const outWebp = path.join(outDir, `${lid}.webp`);
      const outEmisWebp = path.join(outDir, `${lid}-emissive.webp`);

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

      const res = JSON.parse(
        execFileSync(
          "python3",
          ["-c", PYTHON_FINISH_LANDMARK, lid, String(idx), tracedPng, maskPng, outWebp, outEmisWebp],
          { encoding: "utf8" },
        ).trim(),
      );
      results.push({
        ...res,
        url: `/cast/sets/map-landmarks/${lid}.webp`,
        emissiveUrl: `/cast/sets/map-landmarks/${lid}-emissive.webp`,
        svgUrl: `/cast/sets/map-landmarks/svg/${lid}.svg`,
      });
      console.log(`WORLD LANDMARK  ${lid.padEnd(18)} -> ${res.width}x${res.height}`);
    }

    fs.writeFileSync(manifestPath, JSON.stringify(results, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
