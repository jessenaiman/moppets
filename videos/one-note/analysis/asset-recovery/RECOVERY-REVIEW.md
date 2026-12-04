# Asset recovery and personal visual review

## Scope and result

Jesse asked to retrieve the existing images and videos rather than generate replacements blindly. @Browser reported its access host unavailable. The Colab connector returned false and the Colab CLI found no Application Default Credentials; no remote runtime was allocated. Recovery instead used the installed gflow catalog and its credit-free existing-video download command. No new generation was submitted for this recovery.

The earlier six-image count applied only to the newest top-level production folder, not all assets made during this project. That was too narrow for the question.

- Earlier ONE NOTE project: 14 image records (11 prompt-bearing outputs, three imported references), three generated videos. Every recorded local file exists.
- Current directed-cut project: eight image records (four prompt-bearing outputs, four imported references), four generated videos. Every recorded local file exists.
- Jesse-linked Tabby project: the catalog had one video without a local copy. Successfully downloaded the original existing video, 2,478,947 bytes. Technical probe: 4.032 seconds, 720×1280, 24 fps, H.264, stereo AAC. This is portrait footage, not a landscape 720p take.
- Combined: eight generated videos are on disk. The public asset shelf has 41 still/layer files, 35 distinct byte hashes. These include generated artwork, converted copies, rough extracted layers and historical rejected candidates; they are not 41 independent shots.
- Broader local account catalog: 2,061 image records and 212 video records across 155 cataloged projects. After the Tabby download, 1,582 image copies and 164 video copies exist at the recorded paths. These account-wide counts include other productions and references. This was not a fresh remote enumeration or an account-wide download.

## Visual review

Personally inspected eight chronological samples for each of the three earlier production clips and the recovered Tabby clip. Also inspected four labeled still contact sheets covering all 41 shelf files. These are sampled visual inspections, not a claim of continuous playback or subjective audio audition. Earlier detailed reviews of ff01, ff02, ff03 and pp01 remain the current verdicts for those clips.

| Clip | Observation | Direction/use decision |
| --- | --- | --- |
| `performance.mp4` | Warm four-character performance, slight sway, late exchanged look. Earlier invented cast, not the established ensemble. | Historical motion reference only; not approved as current cast footage. |
| `friends-performance.mp4` | Clear cable giant/amp friend two-shot with inverted washtub. Old Fuzz smile has no current central LCD. | Preserve friendship staging reference; do not silently promote into current film. |
| `friends-lcd-performance.mp4` | Held two-shot and useful pauses. Rectangular display stays blank; amber tubes sit behind the grille rather than the current circular-speaker/crown-tube arrangement. | Potential repair study, not automatic acceptance. The file exists in 1280×720. |
| Recovered Tabby | Cracked tablet face, fabric ears, whiskers, patchwork coat, rainbow cable tail. Opens hands, bounces and settles against green. | Correctly label Tabby, never Fuzz. Candidate gesture insert; needs chroma key and moving-edge/feet/tail QA. No alpha has been made yet. |

The earlier character-rejection history remains intact. New production candidates, original outputs, rough extraction masks and duplicates are separately labeled on the shelf.

## Evidence and access

- Review shelf: `http://localhost:5329/recovered-assets.html`
- Original catalog snapshots: `catalog-images*.jsonl`, `catalog-videos.jsonl`, `catalog-projects.jsonl` in this folder.
- Scoped inventory with original paths, media/project IDs, dimensions and SHA256: `film-asset-inventory.json`.
- Download receipt: `tabby-download-result.json`.
- Chronological sheets: `out/qa/recovered-tabby-contact.png`, `recovered-friends-lcd-contact.png`, `recovered-friends-contact.png`, `recovered-quartet-contact.png`.
- Still sheets: `out/qa/recovered-stills-01.jpg` through `recovered-stills-04.jpg`.
- Repeatable local index builder: `tools/index_recovered_assets.py`. This builds the shelf from snapshots; it does not perform remote generation or retrieval.

The shelf and linked asset routes pass local HTTP checks. Browser-host unavailability prevents claiming a rendered browser UI test. The final episode is not completed by this recovery.
