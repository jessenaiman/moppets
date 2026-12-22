# Handoff: link every new picture and model into DesignCraft

Written 2026-12-17 by TapeDeck for whichever agent added these pictures "for review". Jesse's rule (2026-12-17): **DesignCraft is the record.** New pictures land in `design-docs/bibles/img-triage-inbox/` first; a picture is done only when it is placed (linked) in the right DesignCraft document. A 3D model counts as done only when its DesignCraft page shows at least a few screenshots (front, side, back) plus the full path to the model code, the GLB and its README or bead, so anyone can find and review it.

## Rules for this job

- Place pictures with the DesignCraft app (`designcraft` MCP: `open_document`, `place_image`, `save_document`). Links stay absolute paths, as the existing documents use.
- Do not move, rename, crop, edit, resize or delete any file. Do not delete duplicate copies; Jesse is deciding storage separately.
- Do not touch `_archive*`, `*.pre-*` or `*.bak` DesignCraft files.
- Fix broken links by pointing them at the file's current location (search by file name); list any you cannot find instead of removing them.
- **Every picture goes in with its prompt.** Put the prompt in a text frame beside or under the picture on the same page. Where to find it:
  - Sol turnaround views: the `.prompt.md` file with the same name beside each `*_sol_*.png` (it also records the model, session id and Sol's own remark about where it differs from the reference).
  - Older Bible pictures: the `> **Prompt:**` line under that picture in the character's `design-docs/bibles/characters/studio404/<name>/character-sheet.md` (123 prompts for 276 pictures).
  - A picture with no prompt anywhere: write `Prompt: not recorded` in the frame and list it in your report. Do not invent one.
- Save, then `render_page` each changed page and look at it before reporting. Report counts placed, links fixed, and anything not found.
- Note: Beads memory `core-studio404-laws` still says DesignCraft is retired. Jesse's 2026-12-17 answer says the opposite; Jesse has not yet approved changing that memory, so ask before editing it.

## 1. Summary by character (Studio 404)

| Character | DesignCraft document | Links | Broken links | Unlinked pictures |
|---|---|---|---|---|
| carbon | `design-docs/bibles/worlds/studio404/characters/Carbon/Carbon.designcraft` | 26 | 14 | 11 |
| caretaker | `design-docs/bibles/worlds/studio404/characters/Caretaker/Caretaker.designcraft` | 17 | 0 | 4 |
| chip | `design-docs/bibles/worlds/studio404/characters/Chip/Chip.designcraft` | 72 | 4 | 6 |
| clacker | `design-docs/bibles/worlds/studio404/characters/Clacker/Clacker.designcraft` | 83 | 36 | 6 |
| clank | `design-docs/bibles/worlds/studio404/characters/Clank/Clank.designcraft` | 71 | 7 | 6 |
| click | `design-docs/bibles/worlds/studio404/characters/Click/Click.designcraft` | 127 | 47 | 10 |
| cue | `design-docs/bibles/worlds/studio404/characters/Cue/Cue.designcraft` | 89 | 10 | 9 |
| folio | `design-docs/bibles/worlds/studio404/characters/Folio/Folio.designcraft` | 26 | 5 | 1 |
| fuzz | `design-docs/bibles/worlds/studio404/characters/Fuzz/Fuzz.designcraft` | 104 | 1 | 14 |
| gruff | `design-docs/bibles/worlds/studio404/characters/Gruff/Gruff.designcraft` | 98 | 41 | 22 |
| hertz | `design-docs/bibles/worlds/studio404/characters/Hertz/Hertz.designcraft` | 8 | 6 | 9 |
| leadsinger | `design-docs/bibles/worlds/studio404/characters/LeadSinger/LeadSinger.designcraft` | 82 | 50 | 15 |
| neon | `design-docs/bibles/worlds/studio404/characters/Neon/Neon.designcraft` | 93 | 8 | 6 |
| snowball | `design-docs/bibles/worlds/studio404/characters/Snowball/Snowball.designcraft` | 23 | 0 | 4 |
| tabby | `design-docs/bibles/worlds/studio404/characters/Tabby/Tabby.designcraft` | 170 | 16 | 52 |
| tally | `design-docs/bibles/worlds/studio404/characters/Tally/Tally.designcraft` | 75 | 48 | 47 |
| thrum | `design-docs/bibles/worlds/studio404/characters/Thrum/Thrum.designcraft` | 81 | 23 | 10 |
| tracker | `design-docs/bibles/worlds/studio404/characters/Tracker/Tracker.designcraft` | 19 | 8 | 6 |
| watt | `design-docs/bibles/worlds/studio404/characters/Watt/Watt.designcraft` | 77 | 10 | 4 |
| zap | `design-docs/bibles/worlds/studio404/characters/Zap/Zap.designcraft` | 79 | 10 | 19 |

Midge has no Studio 404 DesignCraft document. Scout and Mr Sam belong to Old MacDonald (`design-docs/bibles/worlds/early-years/old-macdonald-had-a-school/characters/`).

## 2. Pictures to place (not linked in any of the 367 DesignCraft documents)

Checked by path and by byte-identical copy: a picture whose exact copy is already linked somewhere is left off this list. The `img-triage-inbox/` pictures are all already in `design-docs/bibles/Triage Inbox.designcraft`; they still need sorting into the character documents.

### carbon (11) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/candidates/sol-views/carbon_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/candidates/sol-views/carbon_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/candidates/sol-views/carbon_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/candidates/sol-views/carbon_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/carbon-front-2x.png` (Dec 09)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/img/carbon_cover_stage.png` (Dec 09)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/props/01_shotcraft_crate_open.png` (Nov 27)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/props/02_shotcraft_crate_remotion.png` (Nov 27)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/props/03_cast_iron_crowbar.png` (Nov 27)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/props/04_audit_clipboard.png` (Nov 27)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/carbon/props/05_winner_medal.png` (Nov 27)

### caretaker (4) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/caretaker/img/candidates/sol-views/caretaker_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/caretaker/img/candidates/sol-views/caretaker_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/caretaker/img/candidates/sol-views/caretaker_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/caretaker/img/candidates/sol-views/caretaker_sol_180-rear.png` (Dec 17)

### chip (6) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/_archived_unselected/chip_measured_spec_hero_v1.jpg` (Dec 10)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/_archived_unselected/chip_measured_spec_hero_v2.jpg` (Dec 10)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/_archived_unselected/chip_scale_lineup_1to1_v1.jpg` (Dec 10)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/img/chip_set_drawer.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/img/chip_staged_front.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/chip/img/chip_stamp_two_taps_v2.png` (Nov 24)

### clacker (6) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/candidates/sol-views/clacker_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/candidates/sol-views/clacker_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/candidates/sol-views/clacker_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/candidates/sol-views/clacker_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/clacker_staged-front.webp` (Dec 09)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clacker/img/video-upgrade/Turn360_01_Clacker_v2_98DU_BlueChroma_8View.jpg` (Nov 23)

### clank (6) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/flow-ready/clank_bare_chassis_symmetric_apose_4k.jpg` (Dec 08)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/img/Clank_CharcoalCoat_3View_Turnaround_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/img/Clank_CharcoalCoat_MechanicalCutouts_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/img/clank_01_hero_3x4_4k.png` (Nov 30)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/img/clank_02_turnaround_16x9_4k.png` (Nov 30)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/clank/img/clank_03_macro_borrowed_16x9_4k.png` (Nov 30)

### click (10) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/candidates/sol-views/click_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/candidates/sol-views/click_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/candidates/sol-views/click_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/candidates/sol-views/click_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_band_v2_scale_click_gruff.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_v3_battery_back.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_v3_clamps_boots.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_v3_dial_apron.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_v3_face_leds.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/click/img/crop_v3_led_strip_states.png` (Nov 21)

### cue (9) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_beat1.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_beat2.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_control_rig.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_hero_v2.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_mitt_letter_v2.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_reading_eight_poses.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_reading_ink_mouth.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_turn_four_views.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/cue/img/cue_v1_portrait.png` (Nov 21)

### fuzz (14) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/_archived_unselected/Cue — Character Bible-p1.png` (Nov 30)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/_archived_unselected/fuzz_exploded_rig_parts_kit_v2.jpg` (Dec 10)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/_archived_unselected/fuzz_v4_g1_scale_comparison_plate_v2.jpg` (Dec 10)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/Fuzz_D18_Hero_Portrait_3Prong_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/Macro_Fuzz_D18_AmpHead_404_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/prop_fuzz_ruler_guitar_stringless_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/sol-views/fuzz_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/sol-views/fuzz_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/sol-views/fuzz_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/candidates/sol-views/fuzz_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/canon/Macro_Fuzz_D18_AmpHead_404_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/canon/Macro_Fuzz_D18_CompactClamps_Coat_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/canon/fuzz_01_hero_3x4.jpg` (Dec 01)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/fuzz/img/codex-fuzz-b01-stage-beat.png` (Nov 23)

### gruff (22) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/candidates/sol-views/gruff_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/candidates/sol-views/gruff_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/candidates/sol-views/gruff_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/candidates/sol-views/gruff_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/codex-gruff-l04-bass-riser.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/conflicts/defect_flow_cel7_sideways_green_pan.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/conflicts/defect_flow_t13_fmvs_banjo_and_inverted_bucket.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/conflicts/defect_local_round_banjo_tub.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_mic_lean_noncontact_blocking.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_stage_pluck_mcu.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_staged_front_v3.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_back.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_bass_clean.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_detail_60s70s.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_detail_80s90s.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_detail_face.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_macro_chest_plugs.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_macro_cuff_hand.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_v3_washtub_pose.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/gruff_washtub_prop.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/set_gruff_bench_legacy.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/gruff/img/video-upgrade/PoseEmotions_02_Gruff_WashtubBass_GreenChroma_4Pose.jpg` (Nov 23)

### hertz (9) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/Hertz_90sCRTTV_MechanicalCutouts_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/Hertz_ConsoleTV_3View_Turnaround.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/Hertz_ConsoleTV_4Pose_ActingSheet.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/Hertz_ConsoleTV_Redesign_v2.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/Tracker_Hertz_AVCart_OldFriends_v2.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/candidates/sol-views/hertz_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/candidates/sol-views/hertz_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/candidates/sol-views/hertz_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/hertz/img/candidates/sol-views/hertz_sol_180-rear.png` (Dec 17)

### leadsinger (15) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/Robot_vocalist_facial_visemes_sheet_a8eb1a82.jpg` (Dec 09)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/beat1_popin.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/beat4_quick_change.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/beat5_red_diva.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/beat6_split_finale.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/candidates/sol-views/leadsinger_sol_000-front.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/candidates/sol-views/leadsinger_sol_045-three-quarter.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/candidates/sol-views/leadsinger_sol_090-profile-left.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/candidates/sol-views/leadsinger_sol_180-rear.png` (Dec 17)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/codex-leadsinger-b01-vocal-beat.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/codex-leadsinger-l04-mic-stage.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/macro_cassette_chest.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/macro_hand_mic.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/macro_head_eq.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/leadsinger/img/staged_front.png` (Nov 21)

### neon (2) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/Character_turnaround_model_sheet_48f7ef1d.jpg` (Dec 09)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/neon_scarf_mouths_rigreq1.png` (Nov 24)

### tally (43) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_01_Hero_Portrait.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_02_Turnaround_360_8View.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_03_PreRigged_Parts_Cutout.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_04_Mechanical_Blowout_6Panel.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_05_Emotions_Comedy_4Pose.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_06_Props_FlatLay.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_07_Studio404_Comedy_Beat.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_CANON_02_Turnaround_360.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_CANON_03_PreRigged_Parts.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_CANON_04_Blowout_6Panel.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_CANON_05_Comedy_4Pose.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_CANON_07_Studio404_Still.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_Hero_CANON.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_Hero_FINAL.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/Tally_Hero_HOOT_FINAL.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/CloakReveal_Mechanical.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/HeadA_ThermalReceipt.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/HeadB_Polaroid_Action.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/V1_GuitarPick_CharcoalWool.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/V2_MixerKnob_NavyCanvas.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/V3_BinderClip_VelvetCloak.jpg` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_diy_body.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_ears.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_hem_foot.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_iris.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_mouth_ticker.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_crop_tally.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_pose_01_hum.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_pose_02_panic.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_pose_03_reveal.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_pose_04_critic.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/canon_turn_back_180.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_beak.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_ears.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_iris.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_tally_dome.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_talon.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/crop_zoom.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/pose_01_framing.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/pose_02_panic.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/pose_03_zoom_fog.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/pose_04_wonder.png` (Nov 23)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/turn_back_180.png` (Nov 23)

### thrum (10) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/beat_echo_desk_action.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/macro_tape_chest.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/macro_trs_hand.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/macro_vu_face.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/prop_echo_desk.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/prop_vest_cable.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/stage_thrum_booth_ref.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/staged_front.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/v1_turnaround.png` (Nov 21)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/thrum/img/vu_expressions.png` (Nov 21)

### tracker (6) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_90sVHS_Redesign_CANON.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_Hertz_AVCart_OldFriends_v2.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_SlimVHS_3View_Turnaround.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_SlimVHS_4Pose_ActingSheet.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_SlimVHS_MechanicalCutouts.png` (Nov 24)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tracker/img/Tracker_SlimVHS_Redesign_v2.png` (Nov 24)

### zap (15) - from `assets-bible`

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/01_zap_crowned_hero_master.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/02_zap_bare_chassis_and_battery_apose.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/03_zap_rear_battery_compartment.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/04_zap_mitts_6pose_macro.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/05_zap_surprised_battery_pop.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/06_zap_keypad_and_vest_macro.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/07_zap_lcd_states_matrix.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/08_zap_ir_dome_and_lcd_crown.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/10_zap_singing_rig_sheet.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/flow-ready/11_zap_bare_remote_origin_and_door.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/01_zap_crowned_hero_master.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/03_zap_rear_battery_compartment.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/05_zap_surprised_battery_pop.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/07_zap_lcd_states_matrix.jpg` (Dec 06)
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/10_zap_singing_rig_sheet.jpg` (Dec 06)

### folio (1) - from `dc-world`

- `/run/media/jesse/Speedy/design-docs/bibles/worlds/studio404/characters/Folio/img/folio_expressions_8face_rgba_nb3.png` (Dec 17)

### tabby - new Dec 16 renders on the home drive (48)

These sit in `~/Downloads`, outside Speedy. Place them from where they are; Jesse decides separately whether they move.

- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-0A-Bare-upscale-8K.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-0B-Pieces-upscale-8K.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-3D-Beside-7680x4320.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-3D-Beside-alpha-7680x4320.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-3D-Coat-7680x4320.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-3D-Coat-alpha-7680x4320.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-3D-Stage-alpha-7680x4320.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-Coat-upscale-8K.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-Dressed-upscale-8K.png`
- `/home/jesse/Downloads/Tabby-8K-01a27f84/Tabby-Seams-upscale-8K.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/Tabby-wardrobe.vectorcraft`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/bare-back.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/bare-front.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/bare-profile.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/bare-reverse.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/body.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/bolt.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/coat.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/collar.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/d-ring.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/ear-curled.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/ear-tall.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/hand-cuff.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/hand-plug.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/jacket.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/lead.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/paw-denim.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/paw-purple.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/screw.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/seam.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/socket.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/stage-back.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/stage-front.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/stage-profile.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/stage-reverse.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/stitch-cuff.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/tabby-dressed.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/tabby-jacket.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/tabby-separate.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/toast-edge.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/toast-face.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/trousers.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/vest.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/washer.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/refined/bolt.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/refined/screw.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/refined/socket.png`
- `/home/jesse/Downloads/Tabby-pieces-01a27f84/refined/washer.png`

### Sol turnaround views (finished 2026-12-17)

All 56 are drawn: 4 views (000-front, 045-three-quarter, 090-profile-left, 180-rear) per character in `magic-studio-assets/bibles/characters/studio404/<name>/img/candidates/sol-views/`. Those for carbon, caretaker, clacker, click, fuzz, gruff, hertz and leadsinger are already listed above under each character. These 24 are new. Place every set as **candidates**; the side-by-side review sheet and drift notes are on each Beads task `moppet-choir-q30.1`-`.14`.

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/candidates/sol-views/neon_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/candidates/sol-views/neon_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/candidates/sol-views/neon_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/neon/img/candidates/sol-views/neon_sol_180-rear.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/snowball/img/candidates/sol-views/snowball_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/snowball/img/candidates/sol-views/snowball_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/snowball/img/candidates/sol-views/snowball_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/snowball/img/candidates/sol-views/snowball_sol_180-rear.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tabby/img/candidates/sol-views/tabby_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tabby/img/candidates/sol-views/tabby_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tabby/img/candidates/sol-views/tabby_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tabby/img/candidates/sol-views/tabby_sol_180-rear.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/sol-views/tally_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/sol-views/tally_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/sol-views/tally_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/tally/img/candidates/sol-views/tally_sol_180-rear.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/watt/img/candidates/sol-views/watt_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/watt/img/candidates/sol-views/watt_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/watt/img/candidates/sol-views/watt_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/watt/img/candidates/sol-views/watt_sol_180-rear.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/candidates/sol-views/zap_sol_000-front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/candidates/sol-views/zap_sol_045-three-quarter.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/candidates/sol-views/zap_sol_090-profile-left.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/characters/studio404/zap/img/candidates/sol-views/zap_sol_180-rear.png`

## 3. 3D models to give DesignCraft pages

No DesignCraft document links a GLB today. For each model below, add a page to that character's document with screenshots (front, side, back at least) and these paths written out in a text frame.

| Model | Code | GLB | Existing screenshots / video | Notes |
|---|---|---|---|---|
| Tabby (in the app) | `/run/media/jesse/Speedy/Work/moppet-choir/src/stage/cast/tabby/` | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/tabby/Tabby-bare.glb`<br>`/run/media/jesse/Speedy/Work/moppet-choir/experiments/tabby/Tabby-chassis.glb`<br>`/run/media/jesse/Speedy/Work/moppet-choir/experiments/tabby/Tabby-coat.glb`<br>`/run/media/jesse/Speedy/Work/moppet-choir/experiments/tabby/Tabby.glb` | 1 file(s) at `experiments/tabby/**/*.mp4` | experiments/tabby/README.md; the app copy is the one to use |
| Gruff (in the app) | `/run/media/jesse/Speedy/Work/moppet-choir/src/stage/cast/gruff/` | none | 0 file(s) | no screenshots exist yet; capture from the live stage |
| Watt (in the app) | `/run/media/jesse/Speedy/Work/moppet-choir/src/stage/cast/watt/` | none | 0 file(s) | no screenshots exist yet; capture from the live stage |
| Zap (in the app) | `/run/media/jesse/Speedy/Work/moppet-choir/src/stage/cast/zap/` | none | 12 file(s) at `src/stage/cast/zap/**/*.png` | experiments/zap/nedo/README.md |
| Midge | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/midge/src/` | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/midge/Midge.glb` | 1 file(s) at `experiments/midge/**/*.mp4` | byte-identical copy in img2threejs-showcase/src/demos/midge; no Studio 404 DesignCraft doc |
| Caretaker | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/caretaker/` | none | 2 file(s) at `experiments/caretaker/**/*.mp4` |  |
| Snowball | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/snowball/` | none | 15 file(s) at `experiments/snowball/**/*.png` | img2threejs stopped at pre-spec-assessment |
| Hertz | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/hertz/` | none | 1 file(s) at `experiments/hertz/**/*.png` | img2threejs stopped at spec-authoring |
| Scout (Old MacDonald) | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/scout/` | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/scout/Scout.glb`<br>`/run/media/jesse/Speedy/Work/moppet-choir/experiments/scout/original.glb` | 2 file(s) at `experiments/scout/**/*.png` |  |
| Mr Sam (Old MacDonald) | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/mr-sam/` | `/run/media/jesse/Speedy/Work/moppet-choir/experiments/mr-sam/original.glb` | 0 file(s) |  |

## 4. Broken links in the Studio 404 character documents

### Carbon.designcraft (14)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/cutouts/carbon-front-2x.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/cutouts/carbon-hammer-crate.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/cutouts/carbon-point-crowbar.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/cutouts/carbon-read-clipboard.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/cutouts/carbon-walk-right.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/props/01_shotcraft_crate_open.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/props/02_shotcraft_crate_remotion.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/props/03_cast_iron_crowbar.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/props/04_audit_clipboard.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/props/05_winner_medal.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/raw/carbon_cover_stage.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/raw/carbon_poses_2x2_green.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Carbon/raw/carbon_props_2x2_green.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/get-in-the-box-remi/plates/ep9_rainy_alley_curb.png`

### Chip.designcraft (4)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Chip/flow-ready/chip_bare_chassis_symmetric_apose_4k.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Chip/img/chip_set_drawer.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Moppets_Workshop_Roster_CANON.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Clacker.designcraft (36)

- `/run/media/jesse/Speedy/Work/moppet-choir/public/rehearsal/cast/clacker/exposures.webp`
- `/run/media/jesse/Speedy/Work/moppet-choir/public/rehearsal/cast/clacker/staged-front.webp`
- `/run/media/jesse/Speedy/Work/moppet-choir/public/rehearsal/cast/clacker/turnaround.webp`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/clacker_performance_preview.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/footage/clacker_hero_cutout.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/footage/clacker_idle_4x2_keyed.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/previews/clacker-play-mp4-mid.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/previews/clacker-puppet-rig-t0.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/stills/clacker-hero-puppet-t1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/stills/clacker-idle-blink.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/stills/clacker-jump-apex.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/clacker/stills/clacker-walk-01.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/ClackerV2HardwarePortrait_portrait.png_0d889b75.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_blink_strip.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_boots_legs.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_chest_404_macro.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_head_eyes.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_key_hammer_hand.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_on_stage.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_pose_glanceup.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_pose_hover.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_side_pitchbend.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/crops/clacker_v2_band_pose.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/flow-ready/clacker_wardrobe_velvet_bowtie.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clacker/img/Clacker_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/03_Characters_360_Turnarounds/Turn360_01_Clacker_v2_98DU_BlueChroma_8View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_clacker_bench_clavinet.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_01_Clacker_98DU_BlueChroma_3View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PoseEmotions_01_Clacker_Clavinet_BlueChroma_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Turn360_01_Clacker_v2_98DU_BlueChroma_8View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/newly_downloaded/Gemini_Generated_Image_k75r85k75r85k75r (11).jpeg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/newly_downloaded/Gemini_Generated_Image_k75r85k75r85k75r (3).jpeg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/newly_downloaded/Gemini_Generated_Image_k75r85k75r85k75r (7).jpeg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/newly_downloaded/Gemini_Generated_Image_k75r85k75r85k75r (8).jpeg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/newly_downloaded/Gemini_Generated_Image_qsv9zvqsv9zvqsv9.jpeg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/storyboard-frames/act05/clip19_kf04_click_clacker_thrum_cheer.jpg`

### Clank.designcraft (7)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/flow-ready/clank_bare_chassis_symmetric_apose_4k.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/img/Clank_CharcoalCoat_3View_Turnaround_CANON.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/img/Clank_CharcoalCoat_MechanicalCutouts_CANON.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/img/clank_01_hero_3x4_4k.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/img/clank_02_turnaround_16x9_4k.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Clank/img/clank_03_macro_borrowed_16x9_4k.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Click.designcraft (47)

- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/click_v3_performance_preview.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/footage/click_idle_4x2_keyed.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/previews/click-drum-mp4-end.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/previews/click-drum-mp4-f00.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/previews/click-drum-mp4-mid.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/previews/click-idle-f15.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/click/stills/click-idle-f00.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/Click_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_band_v2_scale_click_gruff.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_stage_left_drum_corner.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_v3_battery_back.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_v3_clamps_boots.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_v3_dial_apron.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_v3_face_leds.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/crop_v3_led_strip_states.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Click_v2_hardware_bible_hd.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Click_v3_hardware_bible_hd.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Click_v3_hardware_portrait.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_360-degree_mod_fb03f0e6.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_animation_turn_fef16ea7.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_idle_performan_ec6a36d4.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_object_interac_ca94a4a0.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_performance_cy_8d855ca3.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_rig_rigging_0f1870d8.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_rig_rigging_880399e6.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_walk_cycle_sprite_79a895be.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_walking_left_c_54cbd9d9.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_drummer_walking_rightw_a9a13f94.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Metronome_rig_walk_cycle_sheet_a4321363.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Quartz_metronome_drummer_charact_2c46c823.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/Quartz_metronome_drummer_reactio_9c51fdee.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/recovered/crop_v3_spring_clamp.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Click/img/staged_front_v3_rgba.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/04_Characters_Instrument_And_Emotions/PoseEmotions_04_Click_SuitcaseDrums_GreenChroma_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_click_suitcase_drumkit_canon_rgba.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Blowout_Ensemble_MechanicalStates.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_00_SpareParts_6Piece_DU_ScaleLineup.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_04_Click_82DU_GreenChroma_3View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_03_StageLeft_Corner.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_05_RhythmRiser_Back.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PropSheet_02_Rhythm_GruffClickThrum.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Turn360_04_Click_v3_82DU_GreenChroma_8View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/Grand_02_GoldenConcertHall_CANON.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/Studio404_Stage_CANON.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/assembled-sets/B02_04_Click_BoxSnareHit.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/assembled-sets/B12_04_Click_PointsClacker.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/assembled-sets/B22_04_Click_CordFreeze.png`

### Cue.designcraft (10)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/flow-ready/cue_bare_chassis_symmetric_apose_4k.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_beat1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_beat2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_control_rig.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_hero_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_reading_eight_poses.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_reading_ink_mouth.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_turn_four_views.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Cue/img/cue_v1_portrait.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Folio.designcraft (5)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Folio/img/Folio_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Folio/img/folio-closed-sheet.webp`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Folio/img/folio-idle-001.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Folio/img/folio-idle-sheet.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Fuzz.designcraft (1)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Fuzz/img/canon/fuzz_01_hero_3x4.jpg`

### Gruff.designcraft (41)

- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/previews/gruff-play-mp4-f00.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/previews/gruff-puppet-rig-t0.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-hero-puppet-t1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-hero-puppet-t3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-idle.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-performance.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-play-01.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/gruff/stills/gruff-sing.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/flow-ready/gruff_wardrobe_navy_denim_coat.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/codex-gruff-b01-washtub-beat.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/codex-gruff-l04-bass-riser.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/conflicts/defect_flow_cel7_sideways_green_pan.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/conflicts/defect_flow_t13_fmvs_banjo_and_inverted_bucket.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/conflicts/defect_local_round_banjo_tub.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_mic_lean_noncontact_blocking.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_stage_pluck_mcu.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_staged_front_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_back.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_bass_clean.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_detail_60s70s.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_detail_80s90s.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_detail_face.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_macro_chest_plugs.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_macro_cuff_hand.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_v3_washtub_pose.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/gruff_washtub_prop.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Gruff/img/set_gruff_bench_legacy.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/04_Characters_Instrument_And_Emotions/PoseEmotions_02_Gruff_WashtubBass_GreenChroma_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_gruff_washtub_bass_canon.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_shared_frontline_mics_standup_and_hanging.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Blowout_Ensemble_MechanicalStates.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Caretaker_BootsAndShadow_1to6Rig.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_00_SpareParts_6Piece_DU_ScaleLineup.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_02_Gruff_200DU_GreenChroma_3View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Gruff_cable_character_turnaround.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_03_StageLeft_Corner.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_05_RhythmRiser_Back.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PropSheet_02_Rhythm_GruffClickThrum.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/gruff_washtub_prop.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/rr404_06_v2_ruler_washtub.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/rr404_07_v2_audition_washtub.jpg`

### Hertz.designcraft (6)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Hertz/img/Hertz_90sCRTTV_MechanicalCutouts_CANON.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Hertz/img/Hertz_ConsoleTV_3View_Turnaround.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Hertz/img/Hertz_ConsoleTV_4Pose_ActingSheet.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Hertz/img/Hertz_ConsoleTV_Redesign_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Hertz/img/Tracker_Hertz_AVCart_OldFriends_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### LeadSinger.designcraft (50)

- `/run/media/jesse/Speedy/Work/moppet-choir/public/rehearsal/img/skip-rest.webp`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/footage/leadsinger_hero_cutout.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/footage/leadsinger_idle_4x2.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/footage/leadsinger_idle_4x2_keyed.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/stills/leadsinger-hero-t1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/stills/leadsinger-hero-t3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/stills/leadsinger-idle.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/stills/leadsinger-performance.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/leadsinger/stills/leadsinger-sing-01.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/LeadSinger_portrait.png_6504c6e3.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_lead_vocalist_character_sheet_7318ed3b.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_lead_vocalist_performance_…_e52a30b1.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_lead_vocalist_walk_cycle_0e534df8.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_animation_sequence_aa3530d7.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_athletic_jump_seq…_7c6d0188.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_character_model_r…_ed890f05.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_facial_expression…_0741bc0a.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_facial_visemes_sheet_a8eb1a82.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_looping_performan…_bafe46c7.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_reach_and_interac…_24a96ebd.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_turnaround_model_…_c51071ec.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/moppets-flow-export/Robot_vocalist_walking_leftward_7ec8c23a.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/LeadSinger_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/beat1_popin.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/beat4_quick_change.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/beat5_red_diva.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/beat6_split_finale.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/codex-leadsinger-b01-vocal-beat.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/codex-leadsinger-l04-mic-stage.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/macro_cassette_chest.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/macro_hand_mic.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/macro_head_eq.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/LeadSinger/img/staged_front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/clips/raw/Lead_singer_performing_on_stage_af6a1055.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_leadsinger_cassettes_AB.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_leadsinger_mic_stand.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_shared_frontline_mics_standup_and_hanging.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Blowout_Ensemble_MechanicalStates.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_00_SpareParts_6Piece_DU_ScaleLineup.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_03_LeadSinger_102DU_GreenChroma_3View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_01_StageDark_Off.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_02_StageArena_Lit.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_03_StageLeft_Corner.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_04_StageRight_Bench.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Loc_05_RhythmRiser_Back.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PoseEmotions_03_LeadSinger_MicAnd4Visors_GreenChroma_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PropSheet_01_Frontline_LeadAndClacker.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Turn360_03_LeadSinger_102DU_GreenChroma_8View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/leadsinger-puppet-rig-t0.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/storyboard-frames/act02/c07_03_leadsinger_vhs_boa_who_cares.jpg`

### Neon.designcraft (8)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/flow-ready/neon_bare_chassis_symmetric_apose_4k.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/archive-promoted/Stage Assets/Cast/sprites.webp`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/neon_scarf_mouths_rigreq1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/recovered/Character_turnaround_model_sheet_48f7ef1d.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/recovered/Performer_posing_on_white_backgr_9856d5ec.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/recovered/neon_macro_wardrobe.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Neon/img/recovered/neon_portrait.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Tabby.designcraft (16)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_beat1_listen_ears.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_beat2_walk_reach.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_beat3_sing_viseme.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_legacy_v1_rest.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_macro_face.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_macro_jacket_cuff.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_macro_legs_paws.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_macro_rear_head.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_props_craft_kit.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_set_backstage_rig.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_set_curtain_stage.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_set_stage_front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/_archive_pre_v4/crops/tabby_staged_front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/flow-ready/01_tabby_crowned_hero_master.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/flow-ready/tabby_bare_chassis_symmetric_apose.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tabby/flow-ready/tabby_prop_slatted_milk_crate.png`

### Tally.designcraft (48)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_01_Hero_Portrait.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_02_Turnaround_360_8View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_03_PreRigged_Parts_Cutout.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_04_Mechanical_Blowout_6Panel.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_05_Emotions_Comedy_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_06_Props_FlatLay.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_07_Studio404_Comedy_Beat.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_CANON_02_Turnaround_360.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_CANON_03_PreRigged_Parts.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_CANON_04_Blowout_6Panel.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_CANON_05_Comedy_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_CANON_07_Studio404_Still.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_Hero_CANON.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_Hero_FINAL.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/Tally_Hero_HOOT_FINAL.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/CloakReveal_Mechanical.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/HeadA_ThermalReceipt.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/HeadB_Polaroid_Action.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/V1_GuitarPick_CharcoalWool.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/V2_MixerKnob_NavyCanvas.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/candidates/V3_BinderClip_VelvetCloak.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_diy_body.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_ears.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_hem_foot.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_iris.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_mouth_ticker.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_crop_tally.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_pose_01_hum.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_pose_02_panic.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_pose_03_reveal.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_pose_04_critic.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/canon_turn_back_180.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_beak.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_ears.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_iris.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_tally_dome.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_talon.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/crop_zoom.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/exemplar/Tally_112DU_ExplodedRigKit_AssembledLegs_CANON.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/pose_01_framing.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/pose_02_panic.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/pose_03_zoom_fog.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/pose_04_wonder.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tally/img/turn_back_180.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/B09_GrandStage_WiredGruff_CANON.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/B23_FinalChorus_TallyOwlMegaBooth_CANON.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/keyframes/Studio404_Stage_CANON.png`

### Thrum.designcraft (23)

- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/thrum/footage/thrum_idle_4x2_keyed.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/thrum/stills/thrum-clap-t1.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/thrum/stills/thrum-idle.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/thrum/stills/thrum-play-01.png`
- `/run/media/jesse/Speedy/magic-studio-assets/animations/effectcraft/thrum/thrum_performance_preview.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/flow-ready/thrum_wardrobe_navy_vest_and_scarf.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/Thrum_3D_Rig_v3.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/beat_echo_desk_action.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/macro_tape_chest.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/macro_trs_hand.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/macro_vu_face.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/prop_echo_desk.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/prop_vest_cable.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/stage_thrum_booth_ref.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/staged_front.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/v1_turnaround.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Thrum/img/vu_expressions.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_shared_frontline_mics_standup_and_hanging.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/confirmed-props/prop_thrum_tape_loop_canon.png`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Char_05_Thrum_106DU_GreenChroma_3View.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PoseEmotions_05_Thrum_TapeEchoVU_GreenChroma_4Pose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/PropSheet_02_Rhythm_GruffClickThrum.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/projects/Rock Royalty 404/gate0-clean-assets/from_drive/Turn360_05_Thrum_v2_106DU_GreenChroma_8View.jpg`

### Tracker.designcraft (8)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/flow-ready/tracker_bare_chassis_symmetric_apose_4k.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Hertz_Tracker_OldFriends_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Tracker_Hertz_AVCart_OldFriends_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Tracker_SlimVHS_3View_Turnaround.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Tracker_SlimVHS_4Pose_ActingSheet.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Tracker_SlimVHS_MechanicalCutouts.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Tracker/img/Tracker_SlimVHS_Redesign_v2.png`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/img/Loc01_MainStage_Var1_ArenaLit_REC.jpg`

### Watt.designcraft (10)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/01_watt_crowned_hero_master.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/02_watt_bare_chassis_joints_apose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/03_watt_rear_back_grommet_view.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/04_watt_hand_v2_ring_lug_macro.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/05_watt_rainbow_tail_prop.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/06_watt_feet_sneakers_4view_sheet.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/07_watt_mouth_led_states_and_mask.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/08_watt_unplugged_adapter_head_and_socket.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/10_watt_detached_wardrobe_and_buckle_sheet.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Watt/flow-ready/11_watt_original_powerbar_unmodified.jpg`

### Zap.designcraft (10)

- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/01_zap_crowned_hero_master.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/02_zap_bare_chassis_and_battery_apose.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/03_zap_rear_battery_compartment.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/04_zap_mitts_6pose_macro.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/05_zap_surprised_battery_pop.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/06_zap_keypad_and_vest_macro.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/07_zap_lcd_states_matrix.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/08_zap_ir_dome_and_lcd_crown.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/10_zap_singing_rig_sheet.jpg`
- `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/Zap/flow-ready/11_zap_bare_remote_origin_and_door.jpg`

