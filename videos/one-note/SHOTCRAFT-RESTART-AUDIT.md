# Shotcraft restart audit — actual cut, not memory

Date: 2026-12-02 Toronto. Requested by Jesse after a workbench import error and concern that the production context had drifted.

## Review method and boundaries

- Re-read the complete installed Shotcraft skill, pipeline, guided-creation rules, aesthetic rules, final-review checklist, workbench contract, sound-design and SFX sourcing instructions.
- Re-read all current creative records and the complete actual `src/Film.tsx`, timeline and workbench manifest.
- Resolved all ten chosen cards and the `freeze-annotate` variant against the actual `gallery/api/library.json` records. A clean-context independent reviewer read every selected recipe and exact demo TSX in full.
- Probed both historical exports. Rendered the actual current 1296-frame source into `out/audit-source-43s.mp4` and `out/audit-source-43s-no-music.mp4`; these are half-resolution diagnostic proxies, not delivery files.
- Inspected chronological sheets: `out/qa/audit-old-cut-60frames.png` and `out/qa/audit-current-72frames.png`, plus full-size source frames `audit-cast-source-f370.png` and `audit-fuzz-source-f990.png`.
- Measured technical output using the FFmpeg skill. No subjective listening is claimed; this session cannot ingest audio. No art approvals were inferred from file existence or silence.
- Gallery motion previews are absent locally; code/card comparison is not a claim of having watched those previews. Any final fidelity claim requires reviewing the selected reference motion too.

## State separation

| Artifact | Actual state |
| --- | --- |
| `out/one-note.mp4`, `out/one-note-no-music.mp4` | Historical 900-frame / 30-second / 1920×1080 exports |
| Current `OneNote` composition | 1296 frames / 43.2 seconds; seven scenes of the earlier musical-short concept |
| `public/production/script.json` | New 60-second skit draft and reversible music/dialogue EDL; not yet bound to the film |
| New skit audio | Fourteen newly synthesized dialogue lines; separate 60-second dialogue, music, effects, no-music and mix WAVs; still a provisional edit |
| Corrected Fuzz assets | New LCD still/performance sources exist; the current film still uses old smile sources |
| LCD tracking experiment | 192 source frames at 24 fps; 149 accepted homographies, 43 held solutions; not final approved tracking |
| Cast review | Existing Tally in Herdr desktop has the new audit/regeneration assignment; approval remains separate |

## Must fix before release

1. **The skit does not exist in the actual composition yet.** Source frames 0–1295 still show the Spool introduction, cast deal, score, quartet, Patch insert, two friends and logo. The closed-curtain boast, revision chain, errand, long plan, shelf answer and collective repair are absent. Bind one current script/timeline to picture and sound before polishing inherited scenes.
2. **Fuzz's smile is still on screen.** At source frame 990, the actual repair shot visibly has the ordinary smile. Frames 909–1097 reference `fuzz-gruff-friends.png` and `friends-performance.mp4`, not the corrected LCD assets. New assets need central binding plus separate LCD/emission masks. The inspected frame does preserve the unstrung yardstick, body-to-prop cord, cable Gruff and inverted tub.
3. **Reactivity stops at frame 900.** The four old envelope arrays have only 900 entries. The 1296-frame composition reads beyond them and gets zero. The old effects stem is also only 30 seconds, while the source soundtrack is 43.2 seconds. Regenerate all cues from the actual final timeline; do not rerun the legacy finish script unchanged.
4. **Foley has drifted.** The legacy marker lands at global frame 612; annotation ink now starts at frame 644: 32 frames early. Ten-card legacy deal effects no longer match a 26-card deal. Rebuild a declarative relative-cue table and measure source-peak/output offsets.
5. **The ensemble cannot settle.** The 26th entrance begins at Curtain local 179/global 1277, ends local 195/global 1293, and the film ends at global 1295. Only three visible settled frames remain, not the required >=15-frame batch rest. Compress the entrance spread or budget a longer ending.
6. **Five names are not five compliant combinations.** In particular, a whole-mix equalizer is not the voice-waveform card's speech/listening causality, and four crops of the same performance are not the quad card's independent staggered micro-scenes.
7. **No proven three-frame beat sync.** Source analysis is not a rendered-output sync test. The legacy global grid's maximum residual is about 144 ms, already too large to certify a constant precise grid. The new Four-Oh-Five cut points are explicitly provisional and require phrase audition plus local transient measurements.
8. **Do not mistake proxies for masters.** The current half-resolution diagnostic has unfinalized color tags and measures -16.1 LUFS against the check's -14 ±2 target. Keep these findings attached to the proxy; finish a reconciled master later rather than normalizing the wrong film as a cosmetic fix.

## Exact recipe findings from independent review

| Recipe | Retained | Required correction |
| --- | --- | --- |
| spotlight-hero-card | Push40–58, rise56–66, two rim passes68–82/88–108, reseat124–142; full arc | Annotation must share the hero's camera/depth and reseat, not remain on screen glass; search interpolation should ease through stations |
| voice-waveform-live | 64 bars, history, central weighting, quiet baseline | Use the actual dry voice and make speech/pause/submission causality visible; do not label full-mix frequency bands as individual voices |
| deck-deal-flyin | 26 unique cards, accelerating cues, 8f flight, 4f settle, 110px arc | Establish a visible pile before dealing, preserve the reverse-pull anticipation, landing press and lagged shadows; camera needs an earned overhead view |
| title-demote-to-label | 27f opening hold, continuous26f demotion, exact asymmetric easing | Do not let the pile/cast movement compete on the title's flight path; introduce content below the landing slot |
| graze-face-tour | Tilted score, raised notes, same-shape height-dependent shadows, overlapping falls | Add actual grazing travel and a controlled focal plane; a tilt/scale alone is not the full card |
| line-carry-transition | One motivated staff-line carry,1920px continuous pan, coupled drawing, frame closure before content | Put the handoff in one coordinate/camera space; current carry appears while the score is still flattening; preserve a visible pen tip and speed-linked blur |
| quad-split-parallel-scenes | Four panels, separate entrances | Rebuild independent event chains with3–6f stagger; existing8/13/22f entrance gaps and same-video crops do not preserve its defining grammar |
| freeze-annotate | Exact60f freeze, pause signal, annotation and circle | Thaw must accelerate then brake into a final rest, not keep2.4× running to the cut; draw arrow shaft/head and rough ink intentionally |
| outro-group-photo-launch | 26cast, diagonal arrivals, true overshoot,4° crane, receding ensemble | Fix final batch rest; add contact/shadow settling and velocity-related flight blur; reserve one stage-light emphasis for the payoff |
| logo-shrink-wordmark-lockup | 5.4× contraction,6% brake, shift, staggered letters,72-frame wordmark hold | Preserve a meaningful performance-state→clean-mark change; simpler emblem is an adaptation, not full literal demo fidelity |

## What did pass, and what did not establish a pass

- The repaired workbench loads in a real browser without the missing `../analysis/beat_data.json` error. The source owns its frozen legacy cut list; `tools/link_workbench.mjs` also verifies source, analysis and public-asset links without overwriting real directories.
- There are 26 distinct named current cast cards, visible at frame370. This is a count/identity-slot check, not proof that the images match their bibles.
- Historical music/no-music exports have identical video: independent check SSIM1.0000/identical PSNR. This proves parity only for the old900-frame files.
- Freeze length60f passes its45f minimum. Wordmark hold72f passes its30f minimum. Neither fixes the separate final-cast-settle failure.
- The existing effects-only historical export measures -38.0LUFS/-22.6dBTP. It is intentionally quiet; these numbers are not an audition verdict.
- Full-size glyph clarity, current final dual-export parity, actual subtitle legibility, sung phrase boundaries, SFX audibility, perceptual mix balance and final mask tracking remain unverified.

## Correction order

1. Keep Jesse's confirmed premise, friendship and abstract satire; no new identity key or more song generation.
2. Reconcile a single current directing spec, shot timeline and reversible audio EDL. Preserve silence for the comedy.
3. Let Tally own design-document comparison and fresh asset corrections; central replacement paths keep that work independent from edit code.
4. Rebuild shots against the exact card/demo grammar, checking at least entrance/peak/settle frames per shot and both sides of every seam.
5. Bind reviewed display/light masks; repair or replace held tracking spans and inspect moving overlays chronologically.
6. Re-render both music/no-music variants, measure output cue alignment and loudness, inspect all shots and run a fresh independent final review. Only then describe it as a finished video.
