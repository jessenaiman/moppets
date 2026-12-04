# Visual provenance

No pre-existing images, screenshots, cast portraits, stock footage or recipe demo videos are used in this film.

## New images

`public/art/original-cast.png`: generated from text in this session with built-in imagegen, no input images. Original output: `01a23973-ab52-7653-ae62-cc3847bb65f5/exec-54b52191-503b-4704-bd07-6c441e231961.png`. Prompt requested one transparent 2×2 casting sheet of four original found-object musical creatures: amber spool bird, burgundy tube-radio bass, teal desk-lamp singer, red mechanical metronome. Tactile miniature photography, warm upper-right light, brass and worn textiles, complete isolated bodies, no letters, labels or references to existing characters. Character quadrants are used as the film's newly created sprite assets.

`public/art/performance-start.jpg`: newly generated in Flow/Nano Banana 2 using only the above new casting sheet. Prompt moves the same quartet onto a dark wooden miniature rehearsal stage with burgundy velvet, warm upper-right amber light, all feet visible, no text, no grid, no extra characters. Flow project `69d92f2e-97bc-48d1-a181-c95c0e5fd300`; media `8f1fcb58-976d-4b21-8653-ce9bfb03894f`.

## New footage

`public/art/performance.mp4`: gflow image-to-video from the new stage image, model alias `omni-1.2`, eight seconds, landscape. Prompt requests a single locked-camera quartet performance with a soft ah, low bum, warm ooh, unexpected squeak, delighted reactions, small gestures, planted feet, unchanged identities and constant light. No cuts, camera shake, text or extra characters. Flow media `3b9d7dbc-6667-432f-9e3d-d35ce32fbf6b`, successful one submission, quoted cost 24 credits. Native video 1280×720 / 24 fps. It is embedded in a 1920×1080 / 30 fps motion composition. Generated clip audio is muted; soundtrack uses controlled local stems.

## Original motion and graphic design

Stage, score notation, lighting, framing, typography and new monogram are constructed for this film in `src/Film.tsx`. Brand colors derive from the local Studio 404 header. Geist font is redistributed from the project's installed font package; its license is copied alongside the font.

Motion recipe source: installed video-shotcraft. Ten named recipes are adapted, five paired combinations listed in DIRECTION.md. No demo images or video textures are incorporated. `speed-ramp-freeze` uses Gallery variant `freeze-annotate`; all other variants share their card name. Source recipe names are recorded for reviewers, not portrayed as original inventions.

Audio provenance is in AUDIO.md and the Freesound source/processed manifests. `asset-hashes.json` freezes exact local files used by the render.
