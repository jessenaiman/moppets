# Agent index — read the linked source, never this file's summary ([README](README.md) first)

Every line points to its source; when a link breaks or a source changes, fix the link ([CONTRIBUTING](CONTRIBUTING.md)).

## [Scope and contributing](README.md#vision--scope)
- What is in and out of scope: [README → Vision & scope](README.md#vision--scope).
- How to work, commit, write a PR, and what may never enter git: [CONTRIBUTING.md](CONTRIBUTING.md).
- Copyright: [CONTRIBUTING → Nothing copyrighted](CONTRIBUTING.md#nothing-copyrighted); ignored paths: [.gitignore](.gitignore).
- This repo's commands: the `scripts` block of [package.json](package.json).
- Upstream engine commands (CLI, plugin builds): [README → Run it](README.md#run-it), [README → As a plugin](README.md#as-a-plugin).
- Full doc list: [README → Docs](README.md#docs).

## [Engine](docs/rust-engine.md)
- Engine contract, determinism, browser boundary, build: [docs/rust-engine.md](docs/rust-engine.md).
- Acoustic model and references: [docs/architecture.md](docs/architecture.md).
- Golden tests and re-blessing: [crates/chimera/tests/golden/README.md](crates/chimera/tests/golden/README.md).
- Voice tuning rules and judges: [docs/hill-climb/README.md](docs/hill-climb/README.md); history: [docs/hill-climb/log.md](docs/hill-climb/log.md).
- Low-sample-rate voice tests (`the_voice_holds_*`): [crates/chimera/tests/engine.rs](crates/chimera/tests/engine.rs).
- Gesture wire layout, defined in two places with `LAYOUT_VERSION`: [crates/chimera-wasm/src/lib.rs](crates/chimera-wasm/src/lib.rs), [src/chimera/wasm/wire.ts](src/chimera/wasm/wire.ts).
- Plugin (CLAP/VST3/AU, MIDI contract): [docs/plugin.md](docs/plugin.md).
- Languages: [docs/language-front-ends.md](docs/language-front-ends.md), [docs/russian.md](docs/russian.md), [docs/turkish.md](docs/turkish.md).
- Scoring against real voices: [docs/csd-comparison.md](docs/csd-comparison.md), [docs/speech-comparison.md](docs/speech-comparison.md).

## [UI](docs/ui-redesign.md)
- Vector-display look, type, layout, testing: [docs/ui-redesign.md](docs/ui-redesign.md).
- Layout checker and its usage (header comment): [tools/layout-lint.ts](tools/layout-lint.ts).
- Body rig and playground: [docs/rig.md](docs/rig.md), [rig.html](rig.html).

## [Moppets](docs/writing-songs.md)
- Songs, words, skits, MIDI editing: [docs/writing-songs.md](docs/writing-songs.md).
- Cast data: [public/cast/manifest.json](public/cast/manifest.json), typed by [src/choir/castManifest.ts](src/choir/castManifest.ts).
- Stage actor tiers (GLB / multiplane / atlas): [src/stage/actors/stageActorsManager.ts](src/stage/actors/stageActorsManager.ts).
- Cast motion retargeting and its usage (docstring): [tools/retarget-kimodo-cast.py](tools/retarget-kimodo-cast.py).
- Audio firewall check: [tools/verify-audio-firewall.ts](tools/verify-audio-firewall.ts).

## [Skills — install each exactly as its README says](https://github.com/img2threejs/img2threejs#quick-start)
- img2threejs (image or GLB → Three.js characters): [README → Quick start](https://github.com/img2threejs/img2threejs#quick-start), [docs/INSTALL.md](https://github.com/img2threejs/img2threejs/blob/HEAD/docs/INSTALL.md).
- img2threejs GLB-preserving character example (Man Robot): [showcase README](https://github.com/img2threejs/img2threejs-showcase#readme), [contract](https://github.com/img2threejs/img2threejs-showcase/blob/HEAD/pipelines/robot-showcase-contract.json).
- img2threejs GLB-reference prompts (build, polish, animation): [README → GLB-reference route](https://github.com/img2threejs/img2threejs#copy-paste-prompts-for-the-glb-reference-route).
- video-shotcraft: [README → Install](https://github.com/Vincentwei1021/video-shotcraft#install).
