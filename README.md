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

## Live 3-Option Stage Tiers

Launch `http://127.0.0.1:5317/?play&world=theater` and switch tiers live with `[T]` or URL query parameters:

- **`1 · Paper` (`?tier=papercraft`)**: 2D pop-up cardstock performers & hinged props (`[F]` fold-flat proof).
- **`2 · Code 3D` (`?tier=procedural-3d`)**: `/img2threejs` (`--profile animated-character`) procedural Three.js rigs with de-lit UV projection & 2-bone IK.
- **`3 · Blender` (`?tier=blender-glb`)**: Production 3D Blender GLBs with NeDO cloth morph/skin transfers.
- **Side-by-Side Trio (`?abc=1`)**: Renders all 3 tiers simultaneously on calibrated `0.635 m` (`100 DU @ 2.5x`) pedestals.

## Documentation

- Canonical external references & Studio 404 World/Character Bibles: [AGENTS.md](AGENTS.md)
- Authoring `.song` lead sheets, skits, and `.mid` scores: [docs/writing-songs.md](docs/writing-songs.md)
- Colab-First GPU → Local Fine-Tune & NeDO Cloth Workflow: [docs/colab-gpu-workflow.md](docs/colab-gpu-workflow.md)
- Clothing, Bare-Chassis & Prop Image Manifest: [docs/clothing-and-props-manifest.md](docs/clothing-and-props-manifest.md)

## License

[MIT](LICENSE).
