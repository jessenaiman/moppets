# Studio 404 · Moppet Choir

Found objects that sing: the 19 Studio 404 characters, each synthesized live through upstream [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)'s physically modeled vocal-tract engine (`crates/moppet-wasm` -> `src/audio/moppet.wasm`), paired with a Three.js 3D stage, connected speech bubbles, VexTab 7 / VexFlow 5 sheet music, and Web MIDI controls.

## Run & Test

Requires Bun and Rust with the `wasm32-unknown-unknown` target:

```sh
bun install
bun run dev        # builds moppet.wasm, then starts Vite on 127.0.0.1:5317
bun run test       # builds moppet.wasm, runs cargo test --workspace and bun test tests
```

To pull the latest upstream `chimera-vocal-synth` (`main`) in both JS and Rust (no locked versions):

```sh
bun run chimera:update
```

## How It Consumes Upstream CHIMERA

- **`package.json` (`"chimera-voice": "github:jamesondh/chimera-vocal-synth"`)**: Installs upstream CHIMERA directly from GitHub into `node_modules/chimera-voice`. Vite serves `/data/*` and `/fonts/*` straight from `node_modules/chimera-voice/public` without copying files into `public/`.
- **`crates/moppet-wasm/Cargo.toml`**: Links `chimera` and `chimera-wasm` directly from `https://github.com/jamesondh/chimera-vocal-synth.git` (`branch = "main"`), adding only sized Moppet airways (`moppet_*`).
- **TypeScript (`@chimera/*`)**: Imports upstream CHIMERA's engine facade, wire layout, types, and UI directly from `node_modules/chimera-voice/src/*`.

## Documentation

- Canonical external references: [AGENTS.md](AGENTS.md)
- Studio 404 World Bible: [docs/world-bible.md](docs/world-bible.md)
- Authoring `.song` lead sheets, skits, and `.mid` scores: [docs/writing-songs.md](docs/writing-songs.md)

## License

[MIT](LICENSE).
