# New image audit and regeneration requests — for Tally

Jesse requests that the **existing Tally in the Herdr desktop app** own cast image review and any needed regeneration while the video builder handles direction, editing and animation. This is not a new substitute reviewer. The desktop interface is `herdr-app` + `hc`, distinct from the older `herdr` terminal multiplexer.

## Production and authority

Video workspace: `/run/media/jesse/Speedy/Work/moppet-choir/videos/one-note`.
Spill: `/home/jesse/main-vault/Projects/Boards/studio404-production`; S-7 is cast review, S-6 masks, S-8 coverage.
Shared review/replacement contract: `public/production/cast-review.json`.
Fresh frame showing the entire current grid: `out/qa/audit-cast-source-f370.png`.
Fresh frame showing the actual wrong Fuzz currently rendered: `out/qa/audit-fuzz-source-f990.png`.

Read the actual character design documents under `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/<Name>/<Name>.designcraft`, not only a summary. They are ZIP containers with `document.json` and linked visual material. Read the source library's AGENTS.md before working there. The active world book is `bibles/worlds/Studio 404 World/Studio-404-World.dcbook`, which points to the actual World Bible document.

Jesse's explicit latest direction wins over an older bible where they differ. In particular **Fuzz has a wide central LCD where the generated smile was**. Do not reintroduce the smile merely because older Fuzz text still describes bent copper wire and an LED strip. Keep any unresolved discrepancy visible in the review report.

## Builder observations, not art approval

| Priority | Character | Observed evidence | Requested audit/regeneration |
| --- | --- | --- | --- |
| P0 | Fuzz | Current composition still renders ordinary smile in `friends-performance.mp4`, confirmed at global frame 990. Corrected `fuzz-lcd.png` and `friends-lcd-performance.mp4` exist but are not yet bound. The corrected isolated still appears to have two-prong boots, whereas actual Fuzz identity text requires three-prong AC-plug boots. | Verify chassis, tube placement/halo, LCD and boots against actual design plus Jesse's LCD override. If necessary make a new clean, large full-body alpha hero with blank LCD, rigid electronics, stringless yellow yardstick prop and body-to-prop cable. Do not approve old smile art. |
| P0 | Tally | Actual Id-1 text specifies asymmetric brass-iris left lens and black rubber right viewfinder; red ON-AIR dome; ticker slot; bent left antenna and snapped right stub with scorched C-47; plum-charcoal cloak and three-toed metal claws. Current atlas reads as two similar round owl eyes and needs close comparison. | Review the actual image against every signature feature, including >=25% crown clearance. Regenerate if these features are missing; do not replace the camera/ticker with a generic owl. |
| P1 | Remi | Actual Id-1 text specifies cobalt rectangular chassis, square engineering frames/cream eye panels/octagonal pupils, **four cyan mouth LEDs**, cyan chest core, lab coat and chain. Current cell is broadly blue but these details are not reliably legible. | Check close-up and full-body views; make a new higher-resolution image if necessary. Supply exact LED and chest-emission masks/locations with the approved version. |
| P1 | Hype | Actual Id-1 text permits the cream-wool ovoid bluff artist: handlebar moustache, dark button eyes, holographic Western fringe, aviators on brow, PLAY buckle, star boots and teal-stripe mug. | Do not reject the wool character simply because other cast members obey a one-device rule: this actual Hype identity text is more specific. Verify wardrobe, mug and silhouette against the actual pages, not generic assumptions. |
| P1 | Gruff | Current fresh still has cable tangle, indigo coat/ochre patch/mint cuffs, dark bead eyes and inverted conical washtub. Actual bible says 200 DU vs Fuzz 94 DU, no recessed LCD/LED displays. | Verify scale, cable varieties, connectors, sockets, coat and one twine/broomstick. Keep the broad rim down/closed bottom up. Do not invent a screen or neon eyes. Check headroom in required deliverables. |
| P1 | All 26 | Source has 26 distinct named cells, but uniqueness alone does not prove any cell matches its bible. | Audit all names/cells against actual documents. Flag misnames, duplicate identities, hardware/scale errors and omissions. Confirm Patch separately as a new fictional guest, not a real system identity. |

## Regeneration contract

- Use **`gflow:gflow-cli`** for newly generated image assets. The existing working profile is `mops-codex`; existing production project is `69d92f2e-97bc-48d1-a181-c95c0e5fd300`.
- Do not run that same browser profile concurrently with another generator. Coordinate a handoff first. No production generation is active from the builder at this handoff.
- Fresh original images/video only. Read legacy bible pictures for visual understanding, but do not copy legacy pictures, old show clips, stock, upstream demos or existing old production footage into this film. Prefer text-derived fresh generation; only new images from this production may seed follow-on generation.
- Start with the most important single-character correction and review it before batching. Record the prompt, model, project/media IDs, actual downloaded path, native dimensions and cost/error outcome. Do not assume requesting a PNG yields a PNG: the last Flow image was downloaded as JPEG with a corrected extension.
- A new location plate is `public/art/studio404-empty-master.jpg`, media `db230e2a-9750-4d3a-87c7-ad0a486c3aac`, native **1376×768**, not 4K. It supports limited reframing, not a true orbit. Review its geography against the location bible before approving.
- Save replacement cast files under `public/art/reviewed/` with new names. Set each approved character's `replacement` in `public/production/cast-review.json` to a path relative to `public/`, e.g. `art/reviewed/fuzz-v2.png`. Keep `status` pending/changes-requested/approved truthful; do not infer approval from a successful generation.
- Include full-body/crown clearance and no crop of plug feet. For side/rear coverage, make actually new matched angles rather than rotating a flat frontal card.
- LCD/light placement belongs to the specific approved image. Provide normalized screen/light polygons or mark them pending. Fuzz LCD and emissive spill must be separate masks; Gruff has no recessed display.
- Keep real model/person identities out of character descriptions, prompt text, lyrics, credits and metadata. The satire is affectionate and abstract; no correspondence key.

## Return to builder

Report **character / source page / mismatch / correction / new asset path / status / mask notes**. Update Spill S-7 and the shared review JSON, not the timing or composition code. Do not replace the existing 30-second film or alter the skit's dialogue/music EDL. The builder is reconciling an inherited 43.2-second composition with the current 60-second draft and will integrate approved art centrally.
