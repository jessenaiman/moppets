# ONE NOTE. EVERYBODY IN.

## Current production tracking

The extended skit is in development; the 30-second exports described below are historical prototypes, not the finished new cut. Current source timing, selected songs and replacement character assets have diverged from those export instructions. Do not run the old rebuild pipeline unchanged.

- Latest storyboard: http://localhost:5329/storyboard.html — all 25 detailed shot plans, 2:42 provisional budget, three fresh anchor compositions and the 19s scratch listening audition against static references. Full shot document: `STORYBOARD-R3.md`; rebuild metadata with `python3 tools/build_storyboard.py`. Not a finished film or an audio lock.
- Recipe reference review: http://localhost:5329/direction-review.html — accepted A → B opening and five selected pairings, original motion references and camera/comedy intent. Not production release or a finished scene.
- Current scene timeline / reference slideshow: http://localhost:5329/scene-preview.html — 25 clickable shots, 2:36 working budget, script revision 2, labeled still provenance and sound/directing notes.
- Editable Shotcraft workbench: http://localhost:5198/?import=project — the current silent `EpisodeBlocking` draft, not the old 43.2-second film. Dialogue and action text are editable per shot. Four sampled imported/original frames match pixel-for-pixel.
- Read the current script: http://localhost:5329/api/episode-script . Start the local review server with `python3 tools/review_server.py` if port 5329 is not running.
- Shotcraft uses a Remotion workbench; this project has not been migrated to HyperFrames. The slideshow is a review interface, not a finished film, a generated storyboard or an audio-locked performance.
- [Installation plan](INSTALLATION-PLAN.md): upstream README-based setup routes, local inventory, compatibility and license gates.
- [Director's call](DIRECTOR-CALL.md): selected production route, exactly two source songs, new autocomplete lyrics and a replacement vocal direction; no new final render claimed.
- [Film direction](FILM-DIRECTION.md): current directing priorities and the separate `EpisodeBlocking` silent 25-shot, 156-second timing study. Thrum is keys; Clacker is metronome. Visual perfection is not the current gate.
- [Longer episode plan](EPISODE-PLAN.md): current flexible2–3-minute direction; the60-second script/audio is a superseded duration study, not the production target.
- [Longer performance script](EPISODE-SCRIPT.md): revision 2, approximately 2½ minutes, the404→200 misunderstanding, wrong-socket reveal, paper-plan takeover and explicit new autocomplete ending. Jesse owns final visual approval; Tally review is not acceptance evidence.
- [Song cut and CHIMERA plan](SONG-CUT-PLAN.md): two selected source songs; the verified18.85-second CHIMERA route test is rejected as the final performance and retained for comparison.
- [Shotcraft restart audit](SHOTCRAFT-RESTART-AUDIT.md): actual source/render discrepancies and exact recipe findings before the rebuild.
- Dedicated Spill board: **Studio 404 — Production Lab**, served at `http://localhost:4750` while its server is running. The choir application's existing board remains separate.
- Canonical board files: `/home/jesse/main-vault/Projects/Boards/studio404-production`; local `.spill` is a symlink there, and `.spill.json` records the vault location.
- Restart the production board from this directory with `spill serve 4750`. Use `spill board` and `spill focus` here to inspect it from the source-installed CLI.
- `EPISODE-PLAN.md`, `EPISODE-SCRIPT.md`, `SONG-CUT-PLAN.md` and the updated board brief hold the latest direction. Preserve full song masters for later videos; short C excerpts are now permitted in the skit alongside Four-Oh-Five after1:00 and an optional third source.

## Historical prototype

Original 30-second musical short, 1920×1080, 30 fps. Five paired Shotcraft recipe combinations, ten distinct recipes. New text-generated cast art and newly generated Flow performance footage; no existing images or footage.

The final export uses newly generated Suno candidate 03, selected from four original candidates. Its friendship hook is “I came in wrong / We came in with you.” Generation records and editorial limitations are in SONG.md and AUDIO.md.

## Files

- `out/one-note.mp4`: normalized, BT.709, stereo final film.
- `out/one-note-no-music.mp4`: identical picture with action effects only; Suno's combined vocals/music are removed together.
- `public/review.html`: local film player and four-song audition page.
- `src/Film.tsx`: editable motion composition.
- `src/legacyWorkbench.ts`: preserved historical scene/audio manifest. `src/workbench.ts` now exposes the longer silent blocking draft.
- `DIRECTION.md`: approved story, exact timing and recipe mapping.
- `SONG.md`: original lyrics, style brief and song edit targets.
- `SOURCES.md`, `AUDIO.md`, `asset-hashes.json`: provenance and processing records.

## Rebuild

```sh
npm install
python3 tools/finish_song.py
npx remotion render src/index.ts OneNote out/picture-suno-final.mp4 --props='{"bgm":false}' --browser-executable=/usr/sbin/chromium --concurrency=4 --crf=18
python3 /home/jesse/.agents/skills/ffmpeg-skill/scripts/render.py finish.json --overwrite --json
python3 /home/jesse/.agents/skills/ffmpeg-skill/scripts/export.py out/one-note-master.mp4 --preset youtube --no-normalize --duration 30 -o out/one-note.mp4 --overwrite --json
python3 tools/record_sources.py
```

An isolated Shotcraft workbench is running from `/tmp/one-note-shotcraft/workbench` at `http://localhost:5198/?import=project`; the installed skill itself was not modified. Source composition is 30 seconds. The workbench adds a one-second editable timeline tail, which is not part of the exported MP4.

Visual inspection includes key frames, source-video chronological sampling, a full-film contact sheet and independent review. Audio is measured for loudness and peak; subjective listening, measured beat-perfect cutting and exact sung-word lip synchronization are not claimed. New generated performance footage is 720p embedded in the 1080p graphic composition. NumPy and SciPy are required by the audio preparation script.
