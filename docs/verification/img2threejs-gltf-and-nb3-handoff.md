# Studio 404 Session Handoff — `img2threejs` glTF/GLB & Nano Banana 3 Pipeline + Review Status

## 1. Why `:5185` `watt` Looks Untextured / Programmatic Right Now
- **Observed live on `http://127.0.0.1:5185/#/demo/watt` (`step_40_shot_1`):** All 24 PBR texture URLs requested by `/run/media/jesse/Speedy/img2threejs-showcase/src/demos/watt/wattMaterials.ts` (`/studio404/watt/pbr/{bakelite_phenolic,cream_abs_aged,olive_chore_canvas,tan_collar_corduroy,indigo_selvedge_denim,aged_brass_copper}/{baseColor,normal,roughness,ao}.png`) return Vite's `index.html` (`200 text/html`, `11197` bytes) because `public/studio404/watt/pbr/` does not exist on disk. Without those image maps, Watt falls back to glossy metallic specular surfaces, and clicking **Export GLB** aborts with `Failed to execute 'getImageData' on 'CanvasRenderingContext2D': The source width is 0`.
- **What fixes this with Nano Banana 3 (`nano3`):** Follow **Step 2c (Projection-First Fidelity)** in `/home/jesse/skill-library/img2threejs/SKILL.md` so real NB3 / painted reference artwork is baked onto UV surfaces instead of relying on un-textured procedural geometry/materials (already started in `/run/media/jesse/Speedy/img2threejs-showcase/forge-workspaces/moppet-choir/hertz/`).

---

## 2. How to Load & Use glTF / GLB in `img2threejs`

Documented in `/home/jesse/skill-library/img2threejs/SKILL.md`, `grimoire/build/python_threejs_render_bridge.md`, `docs/GLB_CHARACTER_PROMPT.md`, and `docs/EMISSION_TARGET_SOCKET.md`:

### A. Loading an Existing `.glb` / `.gltf` as a Reference Input (GLB-Mediated Pipeline)
Use when you already have a GLB/glTF mesh (e.g., an intermediate NB3/Trellis/Blender mesh) and want `img2threejs` to measure it 1:1 and emit/verify procedural Three.js + material parity:

1. **Inspect & measure the GLB first (multipart GLB preferred):**
   ```bash
   python3 /home/jesse/skill-library/img2threejs/forge/stage1_intake/probe_glb.py /abs/path/to/model.glb
   ```
   *(If using the full GLB character route in `docs/GLB_CHARACTER_PROMPT.md`, ensure `uv sync --project /home/jesse/skill-library/img2threejs/integrations/glb_character_pipeline` and also check `label_glb_nodes.py` + `mesh_reference_compare.py --align landmarks`.)*

2. **Initialize the Python ↔ Three.js Render Bridge (`GLTFLoader` baseline):**
   ```bash
   python3 /home/jesse/skill-library/img2threejs/forge/stage4_review/render_bridge.py init \
     --reference-glb /abs/path/to/model.glb \
     --reference-browser-url /references/model.glb \
     --runtime-url http://127.0.0.1:5185/#/demo/<id> \
     --render-profile /home/jesse/skill-library/img2threejs/docs/specs/render-profile.v2.example.json \
     --out work/<id>/render-manifest.json
   ```
   - The target browser route exposes reference mode (`GLTFLoader`) so both the loaded GLB baseline and generated Three.js model render under identical `distance`, `fovDegrees`, `near`/`far`, lighting, and camera transforms.
   - Capture the reference passes (`beauty`, `alpha-silhouette`, `semantic-id`, `depth`, `normal`, `roughness-material-id`):
   ```bash
   python3 /home/jesse/skill-library/img2threejs/scripts/capture_threejs_playwright.py \
     --manifest work/<id>/render-manifest.json --mode reference
   ```
   - Record/compare passes with `forge/stage4_review/validate_render_profile.py`, `forge/stage4_review/render_bridge.py record-pass`, and `forge/stage4_review/compare_region_passes.py`.

### B. Driving Geometry + Nano Banana 3 Textures (`--profile animated-character` + Projection-First `2c`)
1. Generate clean reference & turnaround views with **Nano Banana 3 (`gemini-api image -m gemini-nano-banana-3`)** once quota resets.
2. Run the `img2threejs` local state gate and Stage 1–2 intake/projection tools:
   ```bash
   python3 /home/jesse/skill-library/img2threejs/forge/state.py init \
     --state .img2threejs/state.json --reference <nb3_front.png> --profile animated-character --spec character-sculpt-spec.json
   python3 /home/jesse/skill-library/img2threejs/forge/next.py --state .img2threejs/state.json character-sculpt-spec.json
   python3 /home/jesse/skill-library/img2threejs/forge/stage1_intake/solve_camera_pose.py ...
   python3 /home/jesse/skill-library/img2threejs/forge/stage1_intake/delight_albedo.py ...
   python3 /home/jesse/skill-library/img2threejs/forge/stage3_build/bake_projected_texture.py --mesh-id <id> ...
   ```
3. Verify turntable, geometry, and rigging gates (`turntable_gate.py`, `self_intersection.py`, `attachment_anchor.py`, `diagnose_render_multi_angle.py`, `check_part_coverage.py`, `validate_rig_payload.py`, and Stage R `gate_rigging.py`).

### C. Exporting `.glb` Out of `img2threejs` / Showcase
- Via `img2` emission socket (`docs/EMISSION_TARGET_SOCKET.md`):
  ```bash
  img2 capabilities --from-kind image --to-kind glb
  ```
  and pass `--target glb` at `emit_target.py` after all gates pass.
- Via Showcase exporter (requires all PBR PNGs present in `public/`):
  ```bash
  cd /run/media/jesse/Speedy/img2threejs-showcase
  node scripts/qa-export-matrix.mjs --base-url=http://127.0.0.1:5185 --only=<id> --formats=glb --output=/tmp/export-check
  ```

---

## 3. Attached Project Tools & Verification Artifacts
- **Stage Visual QA Harness:** `/run/media/jesse/Speedy/Work/moppet-choir/scripts/qa/verify-studio404.mjs`
- **Papercraft Cutout / Rotoscope Extractor:** `/run/media/jesse/Speedy/Work/moppet-choir/.agents/skills/papercraft/scripts/extract_cutouts.py`
- **Blender Room Export & Validation:** `/run/media/jesse/Speedy/Work/moppet-choir/scripts/blender/export_per_room_vcs.py` & `validate_and_export_room.py`
- **`img2threejs` GLB/Render Bridge & Showcase Exporter:**
  - `/home/jesse/skill-library/img2threejs/forge/stage1_intake/probe_glb.py`
  - `/home/jesse/skill-library/img2threejs/forge/stage4_review/render_bridge.py`
  - `/home/jesse/skill-library/img2threejs/scripts/capture_threejs_playwright.py`
  - `/run/media/jesse/Speedy/img2threejs-showcase/scripts/qa-export-matrix.mjs`
- **Verification Logs & Spreadsheets:**
  - `/run/media/jesse/Speedy/Work/moppet-choir/docs/verification/studio404-verification-log.md`
  - `/run/media/jesse/Speedy/Work/moppet-choir/docs/verification/studio404-locations-songs-beads.csv`
- **Pass #8 Visual Proofs:** `/run/media/jesse/Speedy/Work/moppet-choir/.beads/attachments/moppet-choir-e9b.66/`
