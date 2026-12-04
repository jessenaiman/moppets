# Tally + Jesse — cast image review handoff

**Superseded review authority:** Jesse reports the image reviews failed and rejects all current production character images. Tally's reports/replacements are not acceptance evidence. The production director must personally open and visually inspect the actual Designcraft documents and compare the proposed images. Ask Jesse about unresolved canon rather than inventing it. Current art is quarantined from final use, not deleted. See `PERSONAL-CANON-REVIEW.md` for the limited direct inspection actually completed; it is not a full-cast sign-off.

Requested by Jesse: review the generated images against the actual character design documents while the video is built. **Tally means the existing reviewer in the Herdr desktop app, not a newly spawned substitute.**

**Delivery update:** the desktop app is a different program from the older `herdr` multiplexer. Its installed `herdr-app --skill` and `hc --skill` identify the correct interface. The existing Tally tab was located with `herdr-app ls`, verified with `hc get t1m`, and sent the audit/regeneration assignment with `hc send t1m`; the response reported `started: true`. No new agent or pane was created. The earlier absence of `HERDR_ENV` blocked the old multiplexer route, not the desktop interface. See `TALLY-IMAGE-AUDIT.md` for the new prioritized requests. The `mops-codex` gflow profile is handed to Tally; the builder must not generate concurrently.

## Review inputs

- Actual source design library: `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/<Character>/<Character>.designcraft`.
- Actual world book: `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/Studio-404-World.dcbook`.
- Text canon: `/run/media/jesse/Speedy/Work/moppet-choir/docs/world-bible.md`.
- Cast manifest: `/run/media/jesse/Speedy/Work/moppet-choir/public/cast/manifest.json`.
- New production images only: `public/art/ensemble-a.png`, `ensemble-b.png`, `original-cast.png`, `fuzz-lcd.png`, `gruff-washtub.png`, `friends-lcd-start.jpg`.
- Moving-image check: `public/art/friends-lcd-performance.mp4`; chronological sheet `out/qa/friends-lcd-sheet.png`.
- Live review page: `http://localhost:5329/cast-review.html` while the production review server runs.

The source bibles are reference-only: do not copy their existing pictures or clips into the video. All production visuals must remain newly authored/generated. Check the source library's AGENTS.md before working there.

## Priority checks

1. Device **is** the character's head/body, not a handheld accessory. Preserve silhouette, borrowed parts, hands, joints and exact hardware.
2. Fuzz: central LCD, tube eyes, amplifier sound source, stringless yellow yardstick guitar prop; body-to-prop cord; verify plug boots against his bible. No drawn mouth substituted for the LCD.
3. Gruff: tangled broadcast cords, indigo coat, ochre patch, mint cuffs, dark bead eyes. Conical galvanized tub bass inverted with wide rim down, closed bottom up, one twine and broomstick. No upright bass/banjo.
4. Review Hype, Remi and Tally particularly closely: these are existing characters, not interchangeable generic puppets. Patch is a new fictional guest; flag any design conflict rather than assigning a real identity.
5. Review all 26 distinct atlas cells. Record duplicate-looking, off-model, misnamed or unrecognizable cells. The four original guests are not substitutes for the full cast.
6. Check every actual display/light location before approving masks. Do not add LEDs to characters whose design does not have them.

## Shared replacement contract

Edit `public/production/cast-review.json` only for review status, notes and replacement paths. Each character may set `replacement` to a **new production image**, relative to `public/`, or leave it null to use the current atlas. Set status to `approved` only after actual review; use `changes-requested` for a known mismatch. Preserve character names.

Do not edit timing, audio or composition code for an art correction. The renderer resolves replacement paths centrally. New proportions need a matching mask revision before final export. Patch's provisional design must be explicitly approved too. Post a short result on Spill S-7, with S-6 for light/display issues. The final release gate checks this file; a review export is not approval.

Suggested report: **Character / source page / mismatch / required correction / replacement file / status**. This report and the JSON are the handoff; the builder must not infer approval from silence.
