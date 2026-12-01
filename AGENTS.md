# Agent Index — Always read the linked canonical external docs FIRST before trusting any summary or code in this repository

Every rule is a single-line link to its canonical source; when a link breaks or a source changes, fix the link immediately.

## Canonical External Documentation (Read First)
- CHIMERA README, vision, scope, and run/test commands: https://github.com/jamesondh/chimera-vocal-synth/blob/main/README.md
- CHIMERA agent workflow and engine invariants: https://github.com/jamesondh/chimera-vocal-synth/blob/main/AGENTS.md
- CHIMERA contributing, evidence, and copyright rules: https://github.com/jamesondh/chimera-vocal-synth/blob/main/CONTRIBUTING.md
- CHIMERA physical airway acoustic model: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/architecture.md
- CHIMERA Rust/WASM determinism and browser boundary: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/rust-engine.md
- CHIMERA CLAP/VST3/AU plugin, MIDI, MPE, Sing, Speak, and Beatbox `drum_pad`/`CloseMic` spec: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/plugin.md
- CHIMERA language front ends, `fitLine`, G2P, and syllables: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/language-front-ends.md
- CHIMERA hill-climb voice tuning and golden re-blessing: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/hill-climb/README.md
- CHIMERA singing and speech judges: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/csd-comparison.md · https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/speech-comparison.md
- CHIMERA vector UI and 3D head/body rig: https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/ui-redesign.md · https://github.com/jamesondh/chimera-vocal-synth/blob/main/docs/rig.md
- VexFlow 5 notation guide: https://vexflow.com/guide/
- Three.js documentation: https://threejs.org/docs/
- MDN Web MIDI API specification: https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API
- img2threejs installation, GLB-preserving workflow, and showcase: https://github.com/img2threejs/img2threejs#quick-start · https://github.com/img2threejs/img2threejs/blob/HEAD/docs/INSTALL.md · https://github.com/img2threejs/img2threejs-showcase#readme
- video-shotcraft installation: https://github.com/Vincentwei1021/video-shotcraft#install

## Local Workspace Sources
- Workspace overview, scripts, and docs index: [README.md](README.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [package.json](package.json) · [.gitignore](.gitignore)
- Golden fixtures and low-rate voice tests: [crates/chimera/tests/golden/README.md](crates/chimera/tests/golden/README.md) · [crates/chimera/tests/engine.rs](crates/chimera/tests/engine.rs)
- Gesture wire layout (`LAYOUT_VERSION`): [crates/chimera-wasm/src/lib.rs](crates/chimera-wasm/src/lib.rs) · [src/chimera/wasm/wire.ts](src/chimera/wasm/wire.ts)
- Layout lint and rig playground: [tools/layout-lint.ts](tools/layout-lint.ts) · [docs/rig.md](docs/rig.md) · [rig.html](rig.html)
- Studio 404 World Bible, songs, skits, and MIDI editing: [docs/world-bible.md](docs/world-bible.md) · [docs/writing-songs.md](docs/writing-songs.md)
- Cast manifest, 3D stage actor tiers, and Kimodo retargeting: [public/cast/manifest.json](public/cast/manifest.json) · [src/choir/castManifest.ts](src/choir/castManifest.ts) · [src/stage/actors/stageActorsManager.ts](src/stage/actors/stageActorsManager.ts) · [tools/retarget-kimodo-cast.py](tools/retarget-kimodo-cast.py)
