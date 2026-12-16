# Studio 404 · Moppet Choir

Found objects that sing: Studio 404 characters (see [the crew list in AGENTS.md](AGENTS.md)), each synthesized live through upstream [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)'s physically modeled vocal-tract engine (`crates/moppet-wasm` -> `src/audio/moppet.wasm`), paired with a Three.js 3D stage, connected speech bubbles, VexTab 7 / VexFlow 5 sheet music, and Web MIDI controls.

## Run & Test

Requires Bun and Rust with the `wasm32-unknown-unknown` target:

```sh
bun install
bun run dev        # builds moppet.wasm, then starts Vite on 127.0.0.1:5317
bun run test       # builds moppet.wasm and runs cargo test --workspace
```

To pull the latest upstream `chimera-vocal-synth` (`main`) in both JS and Rust (no locked versions):

```sh
bun run chimera:update
```

## How It Consumes Upstream CHIMERA

- **`package.json` (`"chimera-voice": "github:jamesondh/chimera-vocal-synth"`)**: Installs upstream CHIMERA directly from GitHub into `node_modules/chimera-voice`. Vite serves `/data/*` and `/fonts/*` straight from `node_modules/chimera-voice/public` without copying files into `public/`.
- **`crates/moppet-wasm/Cargo.toml`**: Links `chimera` and `chimera-wasm` directly from `https://github.com/jamesondh/chimera-vocal-synth.git` (`branch = "main"`), adding only sized Moppet airways (`moppet_*`).
- **TypeScript (`@chimera/*`)**: Imports upstream CHIMERA's engine facade, wire layout, types, and UI directly from `node_modules/chimera-voice/src/*`.

## Live Studio 404 Soundstage (`v8-rooms`)

Launch `http://127.0.0.1:5317/` (defaults to `/worlds/studio-404/world.json`; optional `?world=<id>` or `?cinema=1`) to explore the contiguous 4-level T-shaped Studio 404 warehouse across all 11 connected zones (`Z-01`..`Z-11`) at **1:1 Real-World Found Hardware** scale (`Caretaker 404 = 1.75 m`):

- **Controls**:
  - `WASD` / Arrow keys / Left Gamepad Stick / Click floor — Walk the hero across connected navmesh zones
  - Left-Drag / Right Gamepad Stick — Orbit camera
  - `Space` / `Sing` / Gamepad `A` (`B` stops) — Stop & spawn the selected song's cast (`Paper` pop-up cardstock or `3D GLB` via the `Hero` drawer)
  - `M` — Toggle the 11-zone Studio 404 map radar (`Z-01`..`Z-11` warp)
  - `N` — Toggle the Split-View Conductor's Score Stand (`VexFlow 5` / `VexTab 7`)
  - `F` — Fold-flat cardstock proof
  - `H` — Cinema Mode (hide/show HUD)
- **Stage Dock & Drawers**: Song picker (universe-filtered via `world.json` + `.song` `world:` metadata), Room warp, Camera presets (`Follow`, `Wide`, `Apron`, `Stage L`, `Stage R`, `Macro Top`), 1979 lighting presets (`2900K Arena`, `5600K Standby`, `0% Blackout`, `2800K Lobby`), `Pin`, `MIDI` (live C4–C5 keybed, Web MIDI I/O, `.mid` import/export), `Hero` (`All Paper` / `All 3D GLB` / hero swap), `Score`, and Layout `JSON` export.

## Visual & Diagnostics QA

Run the automated 11-zone + HUD + Split Score + Sing + All-3D-GLB + `__THREE_GAME_DIAGNOSTICS__` QA sweep using the installed `playwright-core` dependency (with `bun run dev` running on `http://127.0.0.1:5317/`):

```sh
node scripts/qa/verify-studio404.mjs --url http://127.0.0.1:5317/ --manifest artifacts/evidence.json
```

For interactive headed inspection on a dedicated Hyprland workspace via `agent-browser --cdp 9333`:

```sh
scripts/qa-browser.sh --url http://127.0.0.1:5317/
```

## Services, Design Docs & Tooling

- **Moppet Choir 3D Stage App (`:5317`):** `bun run dev` -> `http://127.0.0.1:5317/` (`?play&world=theater` or `?play&world=winter-farm`), `bun run build:reader` for reader build.
- **Live Design Docs & Bible Hub (`:5173`):** `cd /run/media/jesse/Speedy/magic-studio-assets/design-docs && bun run dev`
  - Portal: `http://127.0.0.1:5173/`
  - Studio 404 Hub & QC Board: `http://127.0.0.1:5173/studio404/bibles/index.html` · `http://127.0.0.1:5173/studio404/bibles/qc-board.html`
  - Farm School Hub & QC Board: `http://127.0.0.1:5173/farm/bibles/index.html` · `http://127.0.0.1:5173/farm/bibles/qc-board.html`
  - Live Entity Spec API (Character/Location/Scene/Prop/Asset + NB3 Preset Matrix): `http://127.0.0.1:5173/api/entity-spec?universe=<studio404|farm>&id=<slug>`
- **Scotty Task & Review Board (`:34111`):** `http://localhost:34111/p/moppet-choir` (backed by `bd`; control panel rule sheet `moppet-choir-lqs`)
- **404-Studio Episode Workspace:** `/run/media/jesse/Speedy/magic-studio-assets/projects/404-studio/`
- **Repo Tooling (`tools/`, `scripts/nedo/`):** [tools/](tools/) (`22` scripts incl. `build-reader.ts`, `character-pack-factory.mjs`, `render-blender-cutouts.py`, `song-bridge.ts`, `moppet-flow-roster.json`) and [scripts/nedo/](scripts/nedo/) (`prepare_garment.py`, `apply_and_render_qa.py`)

## Documentation

- Canonical external references & Studio 404 World/Character Bibles: [AGENTS.md](AGENTS.md)
- Flow Character & World Production Tool Specs (`version: 1`, 1:1 Real-World Scale `cm`/`m`/`ft'in"` / NB3 & Omni 1.2 Flash specs): [`FLOW_CHARACTER_TOOL_SPEC.md`](/run/media/jesse/Speedy/magic-studio-assets/bibles/_shared/FLOW_CHARACTER_TOOL_SPEC.md) · [`FLOW_WORLD_TOOL_SPEC.md`](/run/media/jesse/Speedy/magic-studio-assets/bibles/_shared/FLOW_WORLD_TOOL_SPEC.md)
- Design Docs live Markdown server guide: [`design-docs/README.md`](/run/media/jesse/Speedy/magic-studio-assets/design-docs/README.md)
- Upstream CHIMERA vocal-tract engine, song & language front-end docs: [CHIMERA README](https://github.com/jamesondh/chimera-vocal-synth/blob/main/README.md) (installed locally at [node_modules/chimera-voice/README.md](node_modules/chimera-voice/README.md) & `node_modules/chimera-voice/docs/`)

## License

[MIT](LICENSE).
