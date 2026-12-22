# Studio 404 · Starting the next character

## Copy into a new session

> Build Snowball in the existing img2threejs gallery, beside Midge and Caretaker. Resume the saved animated-character study and claim the open child task if still available. Keep the existing work intact. Show the first moving 3D model in the shared Motion panel. Start with the raised clamp opening and closing while the three casters stay planted. Check the clamp from the front and side, then add the reel motion and caster movement. Show me what you actually verified and link the evidence. Keep the production cast untouched until I ask for integration.

Snowball is a suggested starting point. For a different character, substitute the correct sheet, slug, state and Beads child throughout.

## Start the shared gallery

Use the existing checkout at [img2threejs-showcase](/run/media/jesse/Speedy/img2threejs-showcase). The Caretaker files and other people's edits are local and uncommitted. Check both working trees before editing. Leave existing changes in place.

```bash
cd /run/media/jesse/Speedy/img2threejs-showcase
git status --short --branch
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Keep that terminal open. Visit the [character archive](http://127.0.0.1:5174/#archive), [Midge](http://127.0.0.1:5174/#/demo/midge) and [Caretaker](http://127.0.0.1:5174/#/demo/caretaker). Try Motion, Show bare build, Parts, Explode and Export. Midge demonstrates the native animation controller. Caretaker adds a removable costume. Both use rigid pivots. Caretaker's [validation report](../../.beads/attachments/moppet-choir-x4u.3/native/README.md) explains limits of the skeletal checks.

## Resume Snowball in a second terminal

Read the [project instructions](../../AGENTS.md), [Beads skill](../../.agents/skills/beads/SKILL.md), [img2threejs skill](/home/jesse/.codex/skills/img2threejs/SKILL.md), [character plugin](/home/jesse/.img2/plugins/character/SKILL.md), [Snowball sheet](/run/media/jesse/Speedy/design-docs/bibles/characters/studio404/snowball/character-sheet.md) and [intake notes](../../experiments/snowball/reference-analysis.md).

```bash
repo=/run/media/jesse/Speedy/Work/moppet-choir
study="$repo/experiments/snowball"
cd "$repo"
git status --short --branch
bd prime
bd show moppet-choir-lqs --long
bd ready
bd show moppet-choir-5zy.1
```

If that child is still open and unassigned, choose your own Moppet name and claim it. Keep parent `moppet-choir-5zy` open.

```bash
read -rp "Your Moppet name > " moppet
actor="${moppet}@${CODEX_THREAD_ID:0:8}"
bd update moppet-choir-5zy.1 --claim --actor="$actor"
cd /home/jesse/.codex/skills/img2threejs
python3 forge/state.py init --help | grep -- --profile
python3 forge/next.py --state "$study/.img2threejs/state.json"
```

Follow the reported step. At handoff Snowball was at pre-spec assessment. The [four crops](../../experiments/snowball/views/), landmarks and an assessment draft already exist. Inspect them before generating more. Use explicit output paths inside the study and preserve previous drafts. For a genuinely new character without state, follow the skill's initialization command with `--profile animated-character` and that character's reference.

## Add the native character

Follow the shared gallery's [contribution guide](/run/media/jesse/Speedy/img2threejs-showcase/CONTRIBUTING.md). Once ready to build, check the catalog for the slug. Only scaffold a missing entry, once.

```bash
cd /run/media/jesse/Speedy/img2threejs-showcase
npm run new-demo -- snowball "Snowball" character
```

Complete the generated registry entry and model factory. Add the local catalog reference under 800 KiB. Use the existing viewer and its Motion, Parts and Export controls. The [Midge factory](/run/media/jesse/Speedy/img2threejs-showcase/src/demos/midge/) and [Caretaker factory](/run/media/jesse/Speedy/img2threejs-showcase/src/demos/caretaker/) show the expected structure. The [Snowball URL](http://127.0.0.1:5174/#/demo/snowball) becomes available after registration. No separate viewer or classifier service is needed.

## Review and hand off

- Compare each reference view against the matching camera. Check one feature at a time. Inspect every result visually. If using Decision 2 at Jesse's request, show the exact question, JSON, confidence and correction in chat. Reword ambiguous checks and keep the original result. Pause for joint review above roughly 60% observed errors.
- For missing artwork, follow Jesse's direction on SOL 6.2 and image_gen. Use PhotoCraft MCP for crops, VectorCraft MCP for SVG layers and EffectCraft MCP for compositing. Verify alpha over light and dark backdrops. Keep original plates and edits separate.
- Check actual playback at start, maximum reach, contact, release and loop boundary. Check all sides, part picking, costume changes where applicable and GLB reimport. Save inspected evidence under the matching child in `.beads/attachments/`. Report failed and unevaluated gates separately.
- In the gallery run `npm run build` and `node scripts/check-showcase-safety.mjs --base main`. In Moppet Choir run `bunx tsc --noEmit` and `bun run test`. Inspect the running build in headed Chrome. Keep songs and audio off.
- Close the sessions you started. Stop the gallery with Ctrl+C in its terminal. Leave the parent open. Keep Git and Dolt local unless Jesse expressly asks otherwise.
