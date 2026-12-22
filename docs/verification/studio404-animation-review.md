# Studio 404 animation review

## Prompt to give the reviewer

You are the independent visual reviewer for Moppet Choir. Open the actual stage, exercise the animations and file reproducible visible defects under the matching character in Beads. Keep the review separate from implementation. Leave the model, viewer, source artwork and other agents’ assignments intact. Work through the 24 Studio 404 characters below. Midge has a separate study and is outside this cast.

### Start the session

1. Work in `/run/media/jesse/Speedy/Work/moppet-choir`. Read [AGENTS.md](../../AGENTS.md), [Beads](../../.agents/skills/beads/SKILL.md), [img2threejs](../../.agents/skills/img2threejs/SKILL.md), the [animation contract](/home/jesse/.img2/plugins/character/reference/animation-contract.md), the [visual validation skill](/home/jesse/.agents/skills/threejs-visual-validation/SKILL.md) and the [stage README](../../README.md). Introduce yourself and use your own Moppet name and first eight chat ID characters as the actor.
2. Run `bd prime`, `bd show moppet-choir-lqs --long`, `bd ready` and `bd list --label character-model --all --limit 0 --json`. Confirm each parent against the table. Run `bd show "$parent"` and `bd list --parent "$parent" --all --limit 0` before filing anything. Reuse a matching unclaimed review child or create a task under that parent for this review. Run `bd show "$review"`, then `bd update "$review" --claim --actor="$actor"`. Never claim or close the parent.
3. Reuse the [stage](http://127.0.0.1:5317/) if running. Otherwise run `bun run dev` in the repo. Use a dedicated headed Chromium session per the [agent-browser skill](/home/jesse/.agents/skills/agent-browser/SKILL.md) and README. Leave shared sessions alone. Do the visual review silently. Leave songs and audio tests off.

### Show what moved

Open the Hero drawer and choose the character in 3D. Check the character name, actual visible body, selected representation and asset URL or procedural model identity. Record the route, build revision and local modifications, camera, viewport, lighting and action. Compare with the character sheet. Use idle, start, sustained walk, turn, stop and every available silent gesture. Try WASD or arrows, orbit by dragging, and inspect front, profile, back and three-quarter views. Check the same move twice. Use full-speed playback and inspect frames at the start, contact, maximum bend and release. Include the loop seam.

Watch for foot sliding or hovering, detached hands, gaps in joints, flipped parts, clipping, disconnected leads, floating accessories, unreadable expressions and changes of scale. Check the shoulder seam, cuff, hem, pockets and any hanging textile through a change of direction. Look for a stable attachment and delayed settling. Check both sides and the ground shadow. A moving camera can mimic movement of a stationary model. Keep it still for the comparison.

Treat the [native inspector](http://127.0.0.1:5174/) as a separate comparison. For [Tabby](http://127.0.0.1:5174/#/demo/tabby), try Stand, Arms out, both walks, Coat pull, Paw wave and the remaining Motion clips. For [Watt](http://127.0.0.1:5174/#/demo/watt), check Point & Pinch, Bandleader 4-Count and the coil during Walk Cycle. The [dressed Tabby study](../../experiments/tabby/Tabby.glb) has 11 embedded clips. The [public GLB](../../public/cast/tabby/tabby-3d.glb) has zero embedded clips and could be driven at runtime. Verify which one you see. A clip name, inspector screenshot or a different build cannot certify stage playback.

### File one repair per observed defect

Save unedited screenshots or a short silent sequence under `.beads/attachments/<review-id>/` and inspect them. Use a sequence for timing issues. Include the character, clip, time or frame, observed effect, expected result, sheet URL and exact reproduction steps. Search existing children again and add new evidence to the matching issue if it already exists. Use a separate bug for each new reproducible problem. A shared camera or loading fault belongs on the stage issue with a link from each affected review. Leave an unavailable character or action marked **UNVERIFIED** and explain why.

Use this command after setting the variables to the actual observation. Set `parent` to the character task, never to the review child. Set `priority` to 1 for a broken performance or 2 for polish. Leave the repair open for its owner.

```bash
bd create "$name • $motion • $visible_defect" \
  --type=bug --priority="$priority" --parent="$parent" \
  --skills=img2threejs,character,threejs-visual-validation \
  --spec-id=character-sheet.md --actor="$actor" --validate \
  --description="$observed. Expected $expected.

## Steps to Reproduce
$build_and_route
$steps_camera_and_time
[Reference]($sheet) · [Evidence](attachment://$review/$capture)" \
  --acceptance="Replay $motion from the same camera at $time. $expected. Check the adjacent frames, opposite view and return to idle."
```

Report one row for each character with the build, motions actually seen, evidence, bug links, verdict and untested items. Close only completed review children with linked evidence. Keep every character parent and unresolved bug open. Celebrate a specific improvement and name the next check. Do not change the model, sign off unmeasured gates, edit instructions, push Git or sync Dolt.

## Character lookup

The parent stays open between assignments. Use the CLI for edits. Links below open the corresponding records for Jesse.

| Character | Open parent | Design Docs |
| --- | --- | --- |
| Carbon | [moppet-choir-mf0](http://localhost:34111/p/moppet-choir?bead=moppet-choir-mf0) | [carbon](http://127.0.0.1:5173/doc/characters/studio404/carbon/character-sheet.md) |
| Caretaker | [moppet-choir-x4u](http://localhost:34111/p/moppet-choir?bead=moppet-choir-x4u) | [caretaker](http://127.0.0.1:5173/doc/characters/studio404/caretaker/character-sheet.md) |
| Chip | [moppet-choir-0rf](http://localhost:34111/p/moppet-choir?bead=moppet-choir-0rf) | [chip](http://127.0.0.1:5173/doc/characters/studio404/chip/character-sheet.md) |
| Clacker | [moppet-choir-pal](http://localhost:34111/p/moppet-choir?bead=moppet-choir-pal) | [clacker](http://127.0.0.1:5173/doc/characters/studio404/clacker/character-sheet.md) |
| Clank | [moppet-choir-wyh](http://localhost:34111/p/moppet-choir?bead=moppet-choir-wyh) | [clank](http://127.0.0.1:5173/doc/characters/studio404/clank/character-sheet.md) |
| Click | [moppet-choir-y5h](http://localhost:34111/p/moppet-choir?bead=moppet-choir-y5h) | [click](http://127.0.0.1:5173/doc/characters/studio404/click/character-sheet.md) |
| Cue | [moppet-choir-veq](http://localhost:34111/p/moppet-choir?bead=moppet-choir-veq) | [cue](http://127.0.0.1:5173/doc/characters/studio404/cue/character-sheet.md) |
| Deck | [moppet-choir-2ul](http://localhost:34111/p/moppet-choir?bead=moppet-choir-2ul) | [deck](http://127.0.0.1:5173/doc/characters/studio404/deck/character-sheet.md) |
| Folio | [moppet-choir-suq](http://localhost:34111/p/moppet-choir?bead=moppet-choir-suq) | [folio](http://127.0.0.1:5173/doc/characters/studio404/folio/character-sheet.md) |
| Fuzz | [moppet-choir-1ih](http://localhost:34111/p/moppet-choir?bead=moppet-choir-1ih) | [fuzz](http://127.0.0.1:5173/doc/characters/studio404/fuzz/character-sheet.md) |
| Gruff | [moppet-choir-56d](http://localhost:34111/p/moppet-choir?bead=moppet-choir-56d) | [gruff](http://127.0.0.1:5173/doc/characters/studio404/gruff/character-sheet.md) |
| Hertz | [moppet-choir-dlw](http://localhost:34111/p/moppet-choir?bead=moppet-choir-dlw) | [hertz](http://127.0.0.1:5173/doc/characters/studio404/hertz/character-sheet.md) |
| Cass (LeadSinger) | [moppet-choir-8n4](http://localhost:34111/p/moppet-choir?bead=moppet-choir-8n4) | [leadsinger](http://127.0.0.1:5173/doc/characters/studio404/leadsinger/character-sheet.md) |
| Moonbell | [moppet-choir-kz0](http://localhost:34111/p/moppet-choir?bead=moppet-choir-kz0) | [moonbell](http://127.0.0.1:5173/doc/characters/studio404/moonbell/character-sheet.md) |
| Neon | [moppet-choir-yqg](http://localhost:34111/p/moppet-choir?bead=moppet-choir-yqg) | [neon](http://127.0.0.1:5173/doc/characters/studio404/neon/character-sheet.md) |
| Ozzi | [moppet-choir-v6f](http://localhost:34111/p/moppet-choir?bead=moppet-choir-v6f) | [ozzi](http://127.0.0.1:5173/doc/characters/studio404/ozzi/character-sheet.md) |
| Snowball | [moppet-choir-5zy](http://localhost:34111/p/moppet-choir?bead=moppet-choir-5zy) | [snowball](http://127.0.0.1:5173/doc/characters/studio404/snowball/character-sheet.md) |
| Splice | [moppet-choir-ho3](http://localhost:34111/p/moppet-choir?bead=moppet-choir-ho3) | [splice](http://127.0.0.1:5173/doc/characters/studio404/splice/character-sheet.md) |
| Tabby | [moppet-choir-lrw](http://localhost:34111/p/moppet-choir?bead=moppet-choir-lrw) | [tabby](http://127.0.0.1:5173/doc/characters/studio404/tabby/character-sheet.md) |
| Tally | [moppet-choir-u75](http://localhost:34111/p/moppet-choir?bead=moppet-choir-u75) | [tally](http://127.0.0.1:5173/doc/characters/studio404/tally/character-sheet.md) |
| Thrum | [moppet-choir-dew](http://localhost:34111/p/moppet-choir?bead=moppet-choir-dew) | [thrum](http://127.0.0.1:5173/doc/characters/studio404/thrum/character-sheet.md) |
| Tracker | [moppet-choir-vbr](http://localhost:34111/p/moppet-choir?bead=moppet-choir-vbr) | [tracker](http://127.0.0.1:5173/doc/characters/studio404/tracker/character-sheet.md) |
| Watt | [moppet-choir-8bd](http://localhost:34111/p/moppet-choir?bead=moppet-choir-8bd) | [watt](http://127.0.0.1:5173/doc/characters/studio404/watt/character-sheet.md) |
| Zap | [moppet-choir-9if](http://localhost:34111/p/moppet-choir?bead=moppet-choir-9if) | [zap](http://127.0.0.1:5173/doc/characters/studio404/zap/character-sheet.md) |
