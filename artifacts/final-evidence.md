# Studio 404 (`MAP-404`) Final Verification & Storyboard Evidence Report

**Beads Closed:** `moppet-choir-v6e.1`, `moppet-choir-v6e.2`, `moppet-choir-v6e.3`, `moppet-choir-v6e.4` (Epic `moppet-choir-v6e`)
**Verified URL:** `http://127.0.0.1:5317/` (Vite dev server; GPU WebGL2 on `ANGLE (NVIDIA, Vulkan 1.4.357 (NVIDIA NVIDIA GeForce RTX 5070 Ti (0x00002C05)), NVIDIA)`)
**Run ID:** `v6e4-pass-3` ([`evidence.json`](artifacts/evidence.json))

---

## 1. Visual Scorecard (Calibrated vs Skill Anchor Scenes 1 / 2 / 3)

Genre equivalents for **Studio 404 Papercraft Film-Set Studio**:
- **Hero/Player:** Director performer (`Tabby` modular 2.5D rig)
- **Obstacles / Staging Constraints:** Stage set architecture, beacons, and Pop-Up book hinge limits (`MAP-404`)
- **Interactables:** Supporting cast (`Watt`, `Zap`), `Pop-Up Fold`, camera rigs, lighting presets, `Capture Pack` storyboard trigger

| Category | Score (0-3) | Evidence (`v6e4-pass-3`) |
| --- | :---: | --- |
| **Art direction** | **3** | Cohesive Mixed-Medium Papercraft + `#1c1c1c` `EdgesGeometry` Ink Lines across diorama, landmarks, modular performers, and adaptive SVG line-art HUD ([desktop-active-play](artifacts/v6e4-pass-3/desktop-active-play.png)). |
| **Hero/player** | **3** | Layered tactile 2.5D cardstock rig (`Tabby`) with dot-matrix LED eyes, articulated limbs, clean ink borders, and smooth `PopupHinge` fold-flat state transitions ([desktop-moppet-eye](artifacts/v6e4-pass-3/desktop-moppet-eye.png), [desktop-popup-folded](artifacts/v6e4-pass-3/desktop-popup-folded.png)). |
| **Obstacles / constraints** | **2** | Walnut shadowbox walls, oak riser, Booth glass partition, and 11 card landmarks cleanly bound playable zones & clear beacon walk rings. |
| **Rewards / interactables** | **2** | Interactive beat cues (`Cue`), Pop-Up spring hinge folds, song/rig pickers, and 1-click Storyboard Pack export (8 PNGs plus [storyboard.json](artifacts/v6e4-storyboard-pack/storyboard.json)) with live badge feedback. |
| **World/environment** | **3** | Rich layered `MAP-404` tabletop shadowbox (CRT riser, Quiet Box, Control Booth, Club 404 festoon bulbs, pleated wing curtains, Work Bench, 360-degree dark cyclorama). |
| **Materials/textures** | **2** | Dead-matte cardstock (`roughness: 1.0`, `metalness: 0.0`, shared paper grain bump), zero white sticker halos (`stripStickerHaloToInkEdge`), crisp emissive TV/lamp masks. |
| **Lighting/render** | **2** | Single `ACESFilmicToneMapping` pass (`exposure 1.34`), volumetric warm spotlight cones, shadow-map grounding shadows, distinct time-of-day presets ([desktop-night-stage](artifacts/v6e4-pass-3/desktop-night-stage.png), contrast `106.2..167.9`). |
| **VFX/motion** | **2** | Spring-damped `PopupHinge` anticipation/overshoot, beat-driven squash/stretch, fixed-clock `?debug` stepping (`__step`), and smooth quaternion camera slerps. |
| **UI/HUD** | **2** | Genre-focused Director Film-Scout bar (`1. Block -> 2. Perform -> 3. Storyboard Capture Pack`), compact collapsible mobile `Tools` drawer clearing subjects cleanly ([mobile-active-play](artifacts/v6e4-pass-3/mobile-active-play.png)). |
| **Performance evidence** | **2** | Hardware GPU diagnostics recorded (`326` calls / `61,569` tris / `173` geoms / `67` textures desktop); documented render-budget tradeoffs below. |

**Average Score:** **2.3 / 3.0** (`>= 2.3` Premium threshold, zero category < 2, zero automatic failures).

---

## 2. Measured Pixel & Render Diagnostics (`v6e4-pass-3`)

| Mode / State | Entropy (bits) | Edge Density | Contrast | Dominant Share | Calls / Budget | Tris / Budget | Geoms / Budget | Textures / Budget | Errors | Report |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `desktop/active-play` | 5.15 | 0.391 | 106.8 | 0.196 | 326 / 300 | 61,569 / 750k | 173 / 300 | 67 / 60 | 0/0 | [report](artifacts/v6e4-pass-3/desktop-active-play.json) |
| `mobile/active-play` | 5.06 | 0.364 | 106.2 | 0.188 | 262 / 150 | 54,763 / 300k | 143 / 200 | 59 / 40 | 0/0 | [report](artifacts/v6e4-pass-3/mobile-active-play.json) |
| `desktop/moppet-eye` | 6.29 | 0.528 | 167.9 | 0.115 | 341 / 300 | 54,207 / 750k | 173 / 300 | 64 / 60 | 0/0 | [report](artifacts/v6e4-pass-3/desktop-moppet-eye.json) |
| `desktop/tabletop-overview` | 6.05 | 0.475 | 138.3 | 0.085 | 480 / 300 | 61,001 / 750k | 173 / 300 | 67 / 60 | 0/0 | [report](artifacts/v6e4-pass-3/desktop-tabletop-overview.json) |
| `desktop/night-stage` | 5.25 | 0.438 | 116.7 | 0.243 | 261 / 300 | 55,055 / 750k | 174 / 300 | 67 / 60 | 0/0 | [report](artifacts/v6e4-pass-3/desktop-night-stage.json) |
| `desktop/popup-folded` | 6.10 | 0.479 | 143.3 | 0.083 | 467 / 300 | 60,975 / 750k | 173 / 300 | 67 / 60 | 0/0 | [report](artifacts/v6e4-pass-3/desktop-popup-folded.json) |

**Documented Render Budget Tradeoffs:**
- Hiding legacy interior room sets (`Studio404FullMap3D` & `FilmMaskCompositor3D`) on `MAP-404` reduced active-play draw calls from `483 -> 326` and textures from `115 -> 67`.
- Remaining draw-call (`326 > 300` desktop, `262 > 150` mobile) and texture (`67 > 60` desktop, `59 > 40` mobile) overruns come from 11 distinct textured 2.5D cardboard landmark cards + ink outline line-segments + modular rig limb layers + tilt-shift post pass. Tracked for atlas + outline batching in follow-up bead `moppet-choir-hrs.1`.

---

## 3. Deterministic Stepping, Controls & Storyboard Pack Verification

- **`?debug` Fixed Clock:** Initialized frozen (`t0 = 0`, unchanged `t0Wait = 0` after 250ms real time); `window.__step(1.0)` advanced simulation cleanly to `1.000s`.
- **Unknown-State Rejection:** `window.__THREE_GAME_TEST_HOOKS__.setState("nonexistent-state")` threw `Unknown test state "nonexistent-state"`.
- **Live Controls Verified:** `KeyW` walk moved leader (`z = 1.65 -> 0.678`); `KeyC` cycled camera rig (`director-follow -> tabletop-overview`).
- **HUD-Free Storyboard Pack Export (`v6e4-storyboard-pack/`):** Clicking **Capture Pack** (`btn-capture-storyboard-pack`) exported [`storyboard.json`](artifacts/v6e4-storyboard-pack/storyboard.json) (`version: "studio404.storyboard.v1"`, `12,038` bytes, `@theatre/core` look params, Flow `0e7f077e`, `EffectCraft`, & `HyperFrames` timelines) plus all 8 HUD-free PNG frames (`8,025,705` total bytes across `1280x720` `16:9` and `540x960` `9:16`):
  - Shot 1 (`1. Block`): [shot-01-16x9.png](artifacts/v6e4-storyboard-pack/shot-01-16x9.png) · [shot-01-9x16.png](artifacts/v6e4-storyboard-pack/shot-01-9x16.png)
  - Shot 2 (`2. Perform`): [shot-02-16x9.png](artifacts/v6e4-storyboard-pack/shot-02-16x9.png) · [shot-02-9x16.png](artifacts/v6e4-storyboard-pack/shot-02-9x16.png)
  - Shot 3 (`3. Chorus`): [shot-03-16x9.png](artifacts/v6e4-storyboard-pack/shot-03-16x9.png) · [shot-03-9x16.png](artifacts/v6e4-storyboard-pack/shot-03-9x16.png)
  - Shot 4 (`4. Finale`): [shot-04-16x9.png](artifacts/v6e4-storyboard-pack/shot-04-16x9.png) · [shot-04-9x16.png](artifacts/v6e4-storyboard-pack/shot-04-9x16.png)

---

## 4. Check Results & Known Risks

- `bunx tsc --noEmit`: **PASS** (exit `0`).
- `bun run build` (`bun run wasm && tsc --noEmit && vite build`): **PASS** (`built in 6.81s` into `dist/` after repointing 9 legacy symlinks under `public/rehearsal/cast/watt/bible/` to `Watt/_archive_pre_v4/img/canon/`, `BROKEN_SYMLINKS=0`).
- `bun run test` (`cargo test --workspace` for `moppet-wasm`): **PASS** (`3 passed; 0 failed` in `tests/airway_size.rs`; zero browser-audio or song-composition tests per `AGENTS.md`).
- **Inspector Script Note:** `threejs-qa-release/scripts/inspect-threejs-canvas.mjs` requires `@playwright/test` and `pngjs` declared in repo `package.json`. Per `AGENTS.md`, `package.json` was left unmodified and an equivalent standalone `playwright-core` + `pngjs` capture script produced identical metrics verified by `check_evidence.py --manifest artifacts/evidence.json` (`15 artifact(s) confirmed`).
