# Songs Staging & Choreography Audit (Round 12)

Generated after enriching and rebalancing all `73` `.song` files in `songs/` with zero musical, lyric, chord, BPM, key, beat, rest, or `autocomplete.song` timing changes.

## Coverage Summary

| Metric | Before Round 11 | After Round 11 | After Round 12 |
| --- | ---: | ---: | ---: |
| `stage:` header | `54/73` | `72/73` | **`72/73`** |
| `; do` cues (files / total) | `72/73` (`774`) | `72/73` (`1058`) | **`72/73`** (`1058`) |
| `; react` cues (files / total) | `17/73` (`30`) | `72/73` (`474`) | **`72/73`** (`474`) |
| `; take` cues (files / total) | `63/73` (`637`) | `72/73` (`701`) | **`72/73`** (`701`) |
| `; cam` cues (files / total) | `70/73` (`1002`) | `71/73` (`1010`) | **`71/73`** (`1010`) |

### Verification Results

- `parseSongFile`: **`0` errors** across `73/73` files
- `buildSong` / `makeSkit`: **`61` songs + `11` skits + `1` round**, **`0` errors** (`1872` cues, `770` takes, `1197` camera cues)
- Cast IDs (`stage:`): **`0` unknown IDs** (pre-existing `band` riser slot preserved)
- Gesture tokens (`GestureName`): **`0` invalid gestures** (`macdonald-winter-bell.song:28` fixed `do clap` -> `do cheer`)
- Musical/timing diff vs pre-Round-11 baseline: **`0` diffs**
- Files missing `; cam`: `autocomplete.song`, `round.song` (both intentionally untouched: `autocomplete.song` for Godot 4.8 camera stability; `round.song` because `src/choir/songFile/parser.ts:83-92` only accepts lyrics on `kind: round`)

### Gesture Distribution

- **`; do` (`1058`):** `nod`: 248 · `cheer`: 202 · `laugh`: 158 · `bow`: 134 · `tilt`: 131 · `shrug`: 99 · `gasp`: 86
- **`; react` (`474`):** `cheer`: 106 · `tilt`: 82 · `laugh`: 80 · `nod`: 55 · `shrug`: 54 · `gasp`: 50 · `bow`: 47
  *(Pre-Round-11 `; react` cues from `HEAD` preserved untouched; Round 11 `; react` lines rebalanced across `55` files / `342` lines.)*

## All 73 `.song` Files

| Slug | Category | `stage:` | `; do` | `; react` | `; take` | `; cam` | `.mid` | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `askme` | `song` | 7 | 16 | 10 | 3 | 16 | yes |  |
| `autocomplete` | `song` | 6 | 20 | 8 | 10 | 0 | yes | Godot 4.8 timing/cam locked |
| `band-night` | `song` | 3 | 10 | 1 | 6 | 10 | yes |  |
| `borrowed-light` | `song` | 1 | 10 | 4 | 3 | 10 | yes | 6/8 |
| `broadcast-404-mayhem` | `song` | 6 | 19 | 12 | 14 | 16 | no |  |
| `cardboard-horse` | `song` | 4 | 16 | 10 | 2 | 13 | yes |  |
| `chip` | `song` | 5 | 8 | 4 | 1 | 2 | yes |  |
| `close-up` | `song` | 1 | 13 | 4 | 2 | 13 | yes |  |
| `cow-pasture-two-step` | `song` | 5 | 12 | 10 | 13 | 10 | no |  |
| `cue-blank` | `song` | 8 | 5 | 8 | 9 | 5 | yes |  |
| `cue-intro` | `song` | 8 | 9 | 2 | 9 | 16 | yes |  |
| `cue-pairs` | `song` | 8 | 11 | 11 | 12 | 11 | yes |  |
| `cue-playbook` | `song` | 8 | 19 | 2 | 21 | 32 | yes |  |
| `deck-audition` | `song` | 2 | 11 | 5 | 3 | 10 | yes |  |
| `every-socket` | `song` | 1 | 13 | 4 | 6 | 13 | yes |  |
| `found` | `song` | 7 | 28 | 11 | 8 | 32 | yes |  |
| `good-bit` | `song` | 2 | 17 | 11 | 2 | 16 | yes |  |
| `gruff` | `song` | 6 | 15 | 8 | 5 | 16 | yes | double:clank, figures |
| `hayley-winter-fiddle` | `song` | 3 | 27 | 9 | 27 | 22 | no |  |
| `hopper-winter-ska` | `song` | 3 | 21 | 10 | 29 | 20 | no | 5/4 |
| `hush-codebase` | `song` | 3 | 16 | 9 | 9 | 12 | yes |  |
| `intro` | `song` | 23 | 48 | 7 | 28 | 48 | yes |  |
| `jenny-penny-recess-bell` | `song` | 5 | 11 | 8 | 10 | 10 | no |  |
| `late-answer` | `song` | 1 | 14 | 4 | 2 | 14 | yes |  |
| `line` | `song` | 1 | 14 | 4 | 4 | 14 | yes |  |
| `loading` | `song` | 6 | 16 | 10 | 9 | 16 | yes |  |
| `lullaby` | `song` | 6 | 12 | 9 | 6 | 12 | yes |  |
| `macdonald-winter-bell` | `song` | 3 | 26 | 9 | 26 | 21 | no | `do clap` -> `do cheer` |
| `mainframe` | `song` | 5 | 12 | 11 | 5 | 12 | yes |  |
| `maisy-barn-hoedown` | `song` | 3 | 26 | 10 | 25 | 20 | no |  |
| `mr-pig-pocket-watch` | `song` | 4 | 12 | 7 | 9 | 10 | no | 5/4 |
| `neon-canon` | `song` | 5 | 6 | 1 | 7 | 7 | yes |  |
| `neon-duet` | `song` | 5 | 9 | 2 | 9 | 10 | yes |  |
| `neon-playbook` | `song` | 7 | 12 | 3 | 15 | 12 | yes |  |
| `one-more-thing` | `song` | 1 | 14 | 4 | 1 | 14 | yes |  |
| `one-tape` | `song` | 1 | 13 | 4 | 6 | 13 | yes |  |
| `overdrive-404` | `song` | 6 | 7 | 8 | 2 | 10 | yes |  |
| `ozzi-audition` | `song` | 5 | 15 | 8 | 4 | 13 | yes |  |
| `patchwork-storybook-jubilee` | `song` | 5 | 12 | 9 | 9 | 10 | no |  |
| `pip` | `song` | 6 | 20 | 13 | 10 | 20 | yes |  |
| `puddles-minnow-barcarolle` | `song` | 4 | 11 | 8 | 10 | 10 | no | 6/8 |
| `puddles-winter-pond` | `song` | 3 | 22 | 9 | 27 | 21 | no | 6/8 |
| `quiet-bar` | `song` | 4 | 17 | 8 | 3 | 16 | yes |  |
| `rafter-three-midnight-rag` | `song` | 5 | 11 | 9 | 10 | 10 | no |  |
| `rewind` | `song` | 6 | 15 | 10 | 7 | 15 | yes |  |
| `riff-clank-fuzz` | `song` | 2 | 7 | 5 | 3 | 7 | yes |  |
| `right-on-cue` | `song` | 2 | 14 | 8 | 7 | 14 | yes |  |
| `rock-royalty-404` | `song` | 7 | 22 | 2 | 7 | 24 | yes |  |
| `round` | `round` | 0 | 0 | 0 | 0 | 0 | n/a | lyrics-only (`kind: round`) |
| `rusty-winter-funk` | `song` | 3 | 23 | 9 | 30 | 21 | no |  |
| `sam-winter-porch` | `song` | 3 | 27 | 11 | 29 | 20 | no |  |
| `scout-winter-skiffle` | `song` | 5 | 25 | 12 | 32 | 22 | no |  |
| `skit-all-rise` | `skit` | 3 | 12 | 1 | 6 | 12 | n/a |  |
| `skit-cast-check-1` | `skit` | 7 | 7 | 1 | 7 | 7 | n/a |  |
| `skit-cast-check-2` | `skit` | 7 | 7 | 1 | 7 | 7 | n/a |  |
| `skit-cast-check-3` | `skit` | 9 | 9 | 1 | 9 | 9 | n/a |  |
| `skit-greenroom-toast` | `skit` | 5 | 7 | 1 | 1 | 8 | n/a |  |
| `skit-letter` | `skit` | 3 | 10 | 5 | 5 | 10 | n/a |  |
| `skit-pocket-watch-court` | `skit` | 4 | 7 | 1 | 2 | 8 | n/a |  |
| `skit-pond-judges` | `skit` | 4 | 6 | 1 | 3 | 8 | n/a |  |
| `skit-rerun` | `skit` | 4 | 10 | 1 | 5 | 10 | n/a |  |
| `skit-room-tone` | `skit` | 2 | 8 | 6 | 8 | 8 | n/a |  |
| `skit-toaster` | `skit` | 3 | 8 | 1 | 7 | 8 | n/a |  |
| `tabby-solo` | `song` | 1 | 13 | 4 | 6 | 13 | yes |  |
| `tabby` | `song` | 6 | 12 | 11 | 10 | 12 | yes |  |
| `take-two` | `song` | 1 | 12 | 4 | 2 | 12 | yes |  |
| `tally-audition` | `song` | 3 | 14 | 9 | 4 | 12 | yes |  |
| `toby-toasty-feathers-chrome` | `song` | 5 | 12 | 8 | 8 | 10 | no |  |
| `tracker-hertz-cart` | `song` | 2 | 12 | 8 | 2 | 12 | yes |  |
| `two-taps-for-a-stamp` | `song` | 3 | 10 | 8 | 1 | 10 | yes | 6/8 |
| `whiskers-winter-tango` | `song` | 3 | 20 | 10 | 27 | 19 | no |  |
| `woolly-winter-lullaby` | `song` | 3 | 22 | 9 | 27 | 21 | no | 3/4 |
| `zap` | `song` | 3 | 31 | 8 | 8 | 33 | yes |  |

## Top 10 CHIMERA Musical-Upgrade Ideas (Read-Only Discovery)

Grounded directly in `src/choir/songFile/`, `src/choir/cast/`, and `node_modules/chimera-voice/README.md`:

1. **Author companion `.mid` files for the 18 songs lacking one:** `broadcast-404-mayhem`, `cow-pasture-two-step`, `hayley-winter-fiddle`, `hopper-winter-ska`, `jenny-penny-recess-bell`, `macdonald-winter-bell`, `maisy-barn-hoedown`, `mr-pig-pocket-watch`, `patchwork-storybook-jubilee`, `puddles-minnow-barcarolle`, `puddles-winter-pond`, `rafter-three-midnight-rag`, `rusty-winter-funk`, `sam-winter-porch`, `scout-winter-skiffle`, `toby-toasty-feathers-chrome`, `whiskers-winter-tango`, and `woolly-winter-lullaby` have no matching `.mid` file in `songs/` (`55` total `.mid` files: `43` matching regular songs, `10` matching skits, `1` matching `round.song`, plus standalone `pig-went-out-to-dig.mid`).
2. **Expand `double:` harmony lines beyond 1 song:** only `gruff.song` uses `double: clank ...`; adding `double:` thirds/octaves to chorus anthems (`broadcast-404-mayhem`, `overdrive-404`, `rock-royalty-404`, `cardboard-horse`) gives instant vocal thickness with zero extra parts.
3. **Add `figure` backing ostinatos beyond `gruff.song`:** `figure <name> = ...` is only used in `gruff.song`, yet lets backing voices sing rhythmic riffs on chords (`cow-pasture-two-step`, `whiskers-winter-tango`, `rusty-winter-funk`).
4. **Use vocal `fry` and `ventricular` character contrast deliberately:** only `carbon.ts` explicitly sets `fry: 0.18`, while CHIMERA's `VoiceSource` and `HumanArtic` support per-character `fry` and `ventricular` (already used in `fuzz.ts`, `cue.ts`, `carbon.ts`, `moonbell.ts`, `hertz.ts`, `tally.ts`, `thrum.ts`, `chip.ts`) — ideal for gravelly intros, comic gasps, or whispered skits.
5. **Add articulatory `beat:` groove lines to the 26 songs currently missing `beat:`:** only `35/61` songs define `beat:`, so adding tailored swing/pattern grooves (CHIMERA beatbox drums are articulatory gestures!) would immediately energize `cardboard-horse`, `zap`, `mainframe`, `lullaby`, and `chip`.
6. **Showcase CHIMERA's Bestiary two-voice songbird syrinx:** `node_modules/chimera-voice/README.md` documents songbird (two-voice syrinx), seal, alligator, and elephant models — a future cameo song featuring `chip` or `moonbell` with two-voice syrinx counterpoint would showcase CHIMERA uniquely.
7. **Experiment with multilingual `lang:` songs/skits:** `0/73` files currently set `lang:`, even though `parser.ts` accepts `en`, `tr`, `fi` (and `ipa` on skits) and upstream CHIMERA also supports Spanish (`es`), Korean, Japanese, and Russian singing front-ends.
8. **Broaden non-4/4 meter variety:** only `7/61` songs leave `4/4` (`borrowed-light`, `puddles-minnow-barcarolle`, `puddles-winter-pond`, `two-taps-for-a-stamp` in `6/8`; `hopper-winter-ska`, `mr-pig-pocket-watch` in `5/4`; `woolly-winter-lullaby` in `3/4`); adding a `7/8` or second `3/4` waltz skit/interlude expands Studio 404's musical range.
9. **Add subtle `breath:` & `registers:` tuning on crowded choir songs:** explicit `breath:` rests give cleaner consonant phrasing before chorus drops, and explicit `registers:` prevent wide-cast chords from crowding around one formant band.
10. **Extend `kind: round` parser/formatter in a future code task (not touched in Round 12):** enabling optional `stage:` and directive comments on `round.song` would bring the final `1/73` file up to `73/73` full stage choreography.
