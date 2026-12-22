# Studio 404 · Moppet Choir (Stage 1 Score & Vocal Desk)

Stage 1 score, vocal synthesis, and episode stem desk for the Studio 404 `24.0 FPS` / `48,000 Hz` digital film pipeline. Characters sing through upstream [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)'s physically modeled vocal-tract engine (`crates/moppet-wasm` -> `src/audio/moppet.wasm`) with editable [VexFlow `5.12.0`](https://github.com/vexflow/vexflow/releases/tag/5.12.0) / VexTab `7.2.0` sheet music, [`spessasynth_core`](https://spessasus.github.io/spessasynth_core/) MIDI I/O and SoundFont backing, Web MIDI / Launchkey Mini MK3 hardware controls, and a minimal Three.js `.glb` vocal audition viewport.

## Run, Lint & Export

Requires Bun and Rust with the `wasm32-unknown-unknown` target:

```sh
bun install
bun run dev            # builds moppet.wasm, then starts Vite on http://127.0.0.1:5317/
bun run lint:arch      # knip + oxlint (max 250 LOC/file, max 60 LOC/function)
bun run typecheck      # tsc --noEmit
bun run test           # builds moppet.wasm and runs cargo test --workspace
bun run export:episode -- --song songs/riff-clank-fuzz.song --episode riff-clank-fuzz
```

To pull the latest upstream `chimera-vocal-synth` (`main`) in both JS and Rust (no locked versions):

```sh
bun run chimera:update
```

## How It Consumes Upstream CHIMERA

- **`package.json` (`"chimera-voice": "github:jamesondh/chimera-vocal-synth"`)**: Installs upstream CHIMERA directly from GitHub into `node_modules/chimera-voice`. Vite serves `/data/*` and `/fonts/*` straight from `node_modules/chimera-voice/public` without copying files into `public/`.
- **`crates/moppet-wasm/Cargo.toml`**: Links `chimera` and `chimera-wasm` directly from `https://github.com/jamesondh/chimera-vocal-synth.git` (`branch = "main"`), adding sized Moppet airways (`moppet_*`).
- **TypeScript (`@chimera/*`)**: Imports upstream CHIMERA's engine facade, wire layout, types, and UI directly from `node_modules/chimera-voice/src/*`.

## Stage 1 Desk & Episode Export Contract

Open `http://127.0.0.1:5317/` (optional `?act=<song-slug>`, e.g. `?act=riff-clank-fuzz`):

- **Editable Sheet Music Stand (`VexFlow 5.12.0` / `VexTab 7.2.0`)**: Grab-and-drag note pitch editing, duration/lyric editing, part isolation, playhead cursor, and `.song` / `.mid` persistence.
- **Unique Character Vocal Profiles**: Per-character CHIMERA vocal-tract controls (`airwaySize`, `source`, articulator scaling, calibrated cast levels) in `src/choir/cast/*`.
- **Minimal `.glb` Vocal Audition Viewport**: Renders the active song's cast `public/cast/<id>/<id>-3d.glb` models over a static studio card or `.webm` backdrop, driving viseme morph targets when present with bone-pose fallback, plus live `24 FPS` `vocal_audition.webm` capture.
- **`48 kHz` / `24.0 FPS` Episode Export (`bun run export:episode`)**: Writes `audio/stem_band.wav`, `audio/stem_<cast>.wav` (`48,000 Hz` PCM), and `audio/cues_24fps.json` (`2,000` samples/frame @ `24.0 FPS`, phrase bars, `; cam` autocomplete hints, and `24 FPS` viseme/pose curves) into `/run/media/jesse/Speedy/magic-studio-assets/projects/404-studio/<episode-slug>/`.

## Services, Design Docs & Tooling

- **Moppet Choir Stage 1 Desk (`:5317`):** `bun run dev` -> `http://127.0.0.1:5317/`
- **Live Design Docs & Bible Hub (`:5173`):** `cd /run/media/jesse/Speedy/magic-studio-assets/design-docs && bun run dev`
- **Scotty Task & Review Board (`:34111`):** `http://localhost:34111/p/moppet-choir` (backed by `bd` in `.beads/`)
- **404-Studio Episode Workspace:** `/run/media/jesse/Speedy/magic-studio-assets/projects/404-studio/`
- **Repo Tooling (`tools/`):** [tools/](tools/) (`dev-song-routes.ts`, `export-episode-stems.ts`, `moppet-flow-roster.json`)
- **Archived Legacy 3D / Papercraft Snapshot:** `/run/media/jesse/Speedy/Work/moppet-choir-stage3d-archive-2026-12-21/`

## License

[MIT](LICENSE).
