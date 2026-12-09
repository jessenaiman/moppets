# Studio 404 Colab-First GPU → Local Fine-Tune Workflow

> **Purpose:** Use our Google Colab GPU compute-unit pool (`colab` CLI — `A100` / `G4` / `L4` / `T4`) for all heavy generation, high-resolution PBR baking, neural auto-rigging, Cycles rendering, and video/motion synthesis, then bring finished artifacts back to `/run/media/jesse/Speedy` for fast local fine-tuning (Blender 5.3, AssetFurnace, EffectCraft, ComfyUI) and canonical DesignCraft bible updates.

---

## Mandatory Guardrails (Every Agent, Every Run)

1. **LOCAL SPEEDY COMFYUI FIRST — ZERO BROWSER POPUPS & ZERO SINGLE-IMAGE FRONT-TO-BACK**:
   - **ComfyUI is installed locally at `/run/media/jesse/Speedy/ComfyUI`** (`.venv/bin/python main.py --listen 127.0.0.1 --port 8188`). Saved workflows live in `/run/media/jesse/Speedy/ComfyUI/user/default/workflows/` — including `test04b_mic_pixal3d_multiview.json` (**4-view turnaround sheet** → `Pixal3DMultiViewConditioning` + `pixal3d_multiview_int8_convrot.safetensors`), `amp_02_ultratex_4k_pbr.json`, `trellis2_image_to_3d_5070ti.json`, and `lesson_02*lora*.json`.
   - **NEVER skip ComfyUI**, **NEVER run unanchored single-image front-to-back 3D** (which hallucinates/melts backs), and **NEVER open a browser or call `colab-mcp/open_colab_browser_connection`**. Drive local Speedy ComfyUI headlessly via HTTP REST API (`POST http://127.0.0.1:8188/prompt` + `GET /history/<id>`) and drive remote Colab GPUs strictly via the `colab` CLI (`colab-operator` skill).
   - Required character 3D order: **Character LoRA Lock (`comfyui-lora-training` skill) → 4-View Turnaround Sheet → ComfyUI `test04b_mic_pixal3d_multiview.json` + `amp_02_ultratex_4k_pbr.json` → `SkinTokens --use_transfer`**.
2. **BARE-CHASSIS-FIRST RULE (No Clothing or Props on Base Rig)**:
   - **Models MUST be generated, rigged, and animated WITHOUT clothing and props first.** Always feed a clean, symmetric **bare-chassis A-pose** plate (e.g. `02_watt_bare_chassis_joints_apose.jpg`, no vest/coat/jeans/hat/clapperboard/instruments) into 3D + Auto-Rig so shoulders, hips, neck, and elbows deform cleanly without baked-in cloth stretching. Layer detachable clothing/wardrobe and props separately afterward in local Blender / AssetFurnace.
2. **HIGHEST-QUALITY FLOW 4-PACKS + UPSCALE-BEFORE-3D RULE (Never Skimp on Source Plates)**:
   - Always generate Flow concept/orthographic plates with `gflow_generate_image` (`profile="mops-codex"`, `count=4`, `model="nano2"` = **Nano Banana 2.1** or `model="nano-pro"` = **Nano Banana Pro** — never `nano2-lite` and never `count=1`), visually inspect all 4 candidates, and **upscale the chosen hero plate via `gflow_upscale_image` (`scale="4k"` on Ultra or `"2k"` max supported) BEFORE sending into Colab A100 TRELLIS.2 3D reconstruction**.
3. **Always check & report compute units (`colab usage`)**:
   - Check balance before/after heavy batches and post exact remaining compute units + estimated hours in `bd comments add <bead-id>` so Jesse always has a live GPU-hours ledger.
2. **Always pass `--timeout 0` on long `colab exec` calls**:
   - `colab exec` defaults to a 30s silence timeout; print periodic progress or pass `--timeout 0` so long downloads/renders never spuriously disconnect.
4. **Keep the VM Warm During Active Batching — Stop Only When Funnel Is Done**:
   - Once ComfyUI TRELLIS.2 + SkinTokens checkpoints (~15 GB) are cached on an A100, each new 2K PBR + rigged character only takes ~20–40 seconds! Keep the active session warm while Jesse or sibling agents are funneling models/shots, download verified outputs to Speedy after each pass, and only run `colab stop -s <session>` when the batch/work block is explicitly finished (never leave forgotten orphan VMs overnight).
4. **Never hand-roll custom glue when upstream tools exist**:
   - Use documented upstream workflows: native ComfyUI (`Comfy-Org` TRELLIS.2 / Pixal3D / UltraTex), `VAST-AI-Research/SkinTokens` (`--use_transfer`), and existing `colab-studio` recipes ([manifest.json](/run/media/jesse/Speedy/Work/colab-studio/recipes/manifest.json)).
6. **Blender 5.3 Crash Prevention (Diagnosed from `/tmp/prep_scene.crash.txt` & `/tmp/Studio404_v8_All11Spaces_Linked.crash.txt`)**:
   - **Headless `--factory-startup` Rule:** Always pass **`--factory-startup`** whenever running `blender --background` (or clear non-core `bpy.app.handlers.save_post` hooks before `bpy.ops.wm.save_as_mainfile`). Without `--factory-startup`, `~/.config/blender/5.3/scripts/addons/comfyui_blender/hooks.py` (`save_post_handler`) executes in background mode without a GUI window context and segfaults (`PyObject_GetAttr`).
   - **16 GB VRAM Isolation Rule:** Do not toggle `RENDERED` viewport shading on the full 11-space linked assembly (`Studio404_v8_All11Spaces_Linked`) while local GPU daemons (`ComfyUI` `:8188`, `NeDO`, `magnitude.service`) are holding VRAM on the RTX 5070 Ti; work in isolated per-character/per-room `.blend` files locally and use Lane 3 (`blender_cycles_gpu`) for heavy multi-room Cycles renders.
7. **Canonical DesignCraft Bible Handoff Gate**:
   - Never close a character/creative bead until local fine-tuned assets are in place **and** the canonical `<Char>.designcraft` bible + sibling `<Char>.pdf` are updated via headless `designcraft` MCP and visually verified.

## Live 3-Option Stage Contract

- **Tier 1 (`1 · Paper` / `?tier=papercraft`):** Pop-up cardstock performers & hinged props (`[F]` fold-flat proof).
- **Tier 2 (`2 · Code 3D` / `?tier=procedural-3d`):** Authentic `/img2threejs` `forge/next.py --profile animated-character` procedural Three.js rigs + de-lit UV projection ([projectedDelitMaterial.ts](file:///run/media/jesse/Speedy/Work/moppet-choir/src/stage/procedural/shared/projectedDelitMaterial.ts)). `img2glb` is permanently removed/banned.
- **Tier 3 (`3 · Blender` / `?tier=blender-glb`):** Production 3D Blender GLBs with Folio's `scripts/nedo/` Alembic/glTF morph bridge.
- **Trio Showcase (`?abc=1`):** Side-by-side pedestal comparison normalized to exact Studio 404 DU scale (`100 DU = 0.635 m @ 2.5x`).

---

## The 4 Studio GPU Lanes

### Lane 1 — 3D Hero Mesh + 2K/4K PBR + Neural Auto-Rig (Default: `A100` / `G4`)
- **Input (Bare Chassis First!):** Single unobstructed **bare-chassis symmetric A-pose** plate WITHOUT clothing or props (e.g., `bibles/general/<Char>/flow-ready/02_<char>_bare_chassis_*.jpg` or a clean Flow bare-chassis plate). Never feed multi-panel turnaround sheets into single-view 3D generators; generate detachable clothing/props as separate assets after the bare chassis rig animates cleanly.
- **Colab Heavy Pass:**
  1. Provision: `colab new -s <batch>-3d --gpu A100`
  2. Mesh + 2K PBR: Native ComfyUI + Comfy-Org TRELLIS.2 (`trellis_2_int8_convrot`, `dino_v3_L_naf_fp32`, `trellis_2_shape_vae_bf16`, `trellis_2_texture_vae_bf16`, `birefnet`) at `1024x1024` crop, `80k` tris, `2048` UV unwrap & voxel bake (optional UltraTex 4K PBR pass via `amp_02_ultratex_4k_pbr.json`).
  3. Neural Auto-Rig: Stop ComfyUI on the VM to free VRAM, run `VAST-AI-Research/SkinTokens` (`python download.py --model && python demo.py --input /content/in_glb/ --output /content/out_rigs/ --use_transfer`) so skeleton + skin weights preserve original 2K PBR textures and scale.
- **Landing Paths on Speedy:**
  - Raw mesh: `/run/media/jesse/Speedy/magic-studio-assets/animations/colab-3d-pilot/raw/<char>_trellis2_2k.glb`
  - Auto-rigged mesh: `/run/media/jesse/Speedy/magic-studio-assets/animations/colab-3d-pilot/rigged/<char>_skintokens.glb`
- **Local Fine-Tune (RTX 5070 Ti):**
  - Inspect & clean rigid hardware weights / Mixamo bone names / scale in Blender 5.3 (`blender` MCP) or AssetFurnace (`/run/media/jesse/Speedy/assetfurnace`) → save `<char>-rig-v3.blend` + export runtime GLB to `moppet-choir/public/cast/<char>/<char>-3d.glb` → update canonical `<Char>.designcraft` + `<Char>.pdf`.

### Lane 2 — Studio Video, Singing I2V & Lipsync (Default: `A100` for 14B / `L4` for 5B)
- **Colab Heavy Pass:** Use `colab-studio` recipes `comfyui_server` (`wan_ti2v_5b`, `wan_s2v_14b`, `ltx25`) or `wan2gp_studio`, or headless ComfyUI workflow JSONs on Colab GPU.
- **Landing Paths on Speedy:** `/run/media/jesse/Speedy/magic-studio-assets/projects/<Show>/`
- **Local Fine-Tune:** Cut, beat-sync, composite, and color-grade locally in EffectCraft, Remotion, or HyperFrames; log final clips in the project/character `.designcraft` bible.

### Lane 3 — Cycles GPU Renders, SOMA-77 Motion & Audio Analysis (Default: `L4` / `T4`)
- **Colab Heavy Pass:**
  - Heavy `.blend` Cycles OPTIX/CUDA turntable & beauty renders: `colab-studio` recipe `blender_cycles_gpu` (`L4` / `A100`).
  - SOMA-77 3D skeletal motion `.npz` packs: `colab-studio` recipe `kimodo_motion_gen` (`T4`).
  - Song BPM grid & Whisper word timing: `colab-studio` recipe `audio_beat_timestamps` (`T4`).
- **Local Fine-Tune:** Retarget motion onto character rigs in local Blender 5.3; verify audio with our ears (never automated audio tests).

### Lane 4 — Local AssetFurnace Polish → Folio (Blender Expert) → Bible Sync (RTX 5070 Ti)
- **Role Handoff (Studio 404 Crew):**
  - **Cue (Colab A100 3D Modeling & Auto-Rig Lead):** Owns all Colab A100 3D mesh generation (`TRELLIS.2` 2K PBR) and neural auto-rigging (`SkinTokens --use_transfer`) for bare-chassis characters, clothing shells, and props.
  - **AssetFurnace (`v0.7.0+` at `/run/media/jesse/Speedy/assetfurnace/lab`):** Local animation/skin/re-bake polish stage *before* moving into Blender directly.
  - **Folio (Designated Blender 5.3 Expert):** Receives polished models/rigs from AssetFurnace for final Blender look-dev, rigid hardware clamping, NeDO/wardrobe assembly, runtime export to `moppet-choir/public/cast/<char>/`, and canonical DesignCraft bible updates.
- Keep local RTX 5070 Ti (16 GB VRAM; note `magnitude.service` uses ~4 GiB when active) focused on AssetFurnace polish, interactive Blender 5.3 look-dev (Folio), EffectCraft `.ecproj` animation, `moppet-choir` app verification, and headless `designcraft` MCP bible updates.

### Lane 4B — Local RTX 5070 Ti NeDO (`Neural Deformable Optimizer`) Cloth & Fabric Pipeline
- **Local Runtime:** `/run/media/jesse/Speedy/tools/nedo/.venv` (`uv` + Python 3.14 + `torch==2.14.1+cu130` for RTX 5070 Ti `sm_120` + `warp-lang==1.18.0+cu12`, pretrained weights `checkpoints/2026-12-05.pt`).
- **Blender 5.3 Bridge (`moppet-choir-1kt.10`):** Shipped in `scripts/nedo/` (`fabric_presets.py`, `blender_extract_thin_shell.py`, `blender_apply_nedo_cache.py`, and 8 presets in `scripts/nedo/presets/*.yaml`).
- **Topology Rule (Open Thin-Shell):** Feed NeDO clean **single-sided open triangle cloth manifolds** (`2.5K–15K` tris, open neck/armhole/cuff/hem boundaries, preserving 2K/4K PBR UVs) extracted/retopologized in Blender 5.3 (`scripts/nedo/blender_extract_thin_shell.py`) from 4-view `Pixal3DMultiView` / ghost-mannequin garment meshes — never thick watertight statues.
- **Scale & Contact Calibration:** `checkpoints/2026-12-05.pt` was trained on human-meter (`~1.5 m`) garments (`body_contact_radius: 0.002–0.005`, `dt = 1/300 s`, `dat: true`, `5–20` iterations). Simulate Moppet wardrobe in normalized human-equivalent space (`~1.5 m`), then transform solved penetration-free rollouts back to exact Studio 404 DU meters (`1 DU = 2.54 mm`) in Blender 5.3 (`scripts/nedo/blender_apply_nedo_cache.py`).
- **Tier-3 & Film Delivery:** Export full Alembic / MDD `MeshSequenceCache` into `.blend` film assemblies for Cycles/EEVEE renders, and compressed loopable glTF morph-target / secondary-bone skin transfers into `moppet-choir/public/cast/<char>/<char>-3d.glb` for live WebGL2 `3 · 3D BLENDER GLB` (keeping Tier 1 `2D PAPERCRAFT` and Tier 2 `3D CODE [IMG2THREEJS]` lightweight).

---

## Standard Bead Close-Out Comment Format

Every agent finishing a Colab GPU bead posts a comment via `bd comments add <id> --actor=<Moppet>`:

```text
Colab GPU Pass Complete:
- Session & GPU: <session-name> (<GPU>, stopped cleanly)
- Outputs on Speedy: <exact paths + sizes>
- Compute Units Remaining: <X> CU (rate <R>/hr → ~<H> A100 hrs / ~<L> L4 hrs left)
- Local Fine-Tune / Bible Status: <Blender/EffectCraft/DesignCraft status>
```
