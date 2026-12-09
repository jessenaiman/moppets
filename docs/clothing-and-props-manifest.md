# Studio 404 Clothing, Bare-Chassis & Prop Image Manifest (Pre-3D / NeDO Funnel)

> **Purpose:** Master checklist of standalone **bare-chassis A-pose**, **detachable clothing (ghost-mannequin)**, and **isolated prop** images for agents to generate in Google Flow (`gflow`) *before* feeding into our Colab A100 TRELLIS.2 → SkinTokens → NeDO cloth / Blender fine-tune pipeline ([`docs/colab-gpu-workflow.md`](colab-gpu-workflow.md)).

---

## Image Contract (Required Before Sending to Colab A100)

1. **One single item per image** — never multi-panel flat-lay or 4-view sheets (single-view 3D generators fuse panels together).
2. **Background:** Transparent RGBA PNG or flat neutral studio grey (`#808080`), soft even diffuse lighting, zero cast shadows on backdrop, zero character hands/bodies inside garments or holding props.
3. **Clothing (NeDO / 3D-Ready):** Render as an **open 3D ghost-mannequin shell** (matching the character's symmetric A-pose shoulder/torso opening, zero mannequin visible — *not* squashed flat on a table).
4. **Bare Chassis:** Clean symmetric front **A-pose** (arms out ~35°, legs slightly apart, zero vest/coat/cloak/hat/scarf/props).
5. **Props:** Clean unobstructed **3/4 studio hero view** on neutral grey/alpha.
6. **Naming & Landing Folder:**
   - Character clothing/bare plates → `/run/media/jesse/Speedy/magic-studio-assets/bibles/general/<Char>/flow-ready/`
   - Shared/hero props → `/run/media/jesse/Speedy/magic-studio-assets/bibles/assets/img/props_rgba/`
   - Update `<Char>.designcraft` + sibling `<Char>.pdf` after assets are promoted.

---

## NeDO (`Neural Deformable Optimizer`) Open Thin-Shell & Fabric Contract

- **Mesh Topology:** Before running `infer.py` (`/run/media/jesse/Speedy/tools/nedo`), Folio converts each 3D garment GLB in Blender 5.3 (`scripts/nedo/blender_extract_thin_shell.py`) into a **single-sided open triangle cloth manifold** (`2.5K–15K` tris, open neck/armhole/cuff/hem edges, preserved 2K/4K PBR UVs) fitted around the character's posed bare-chassis collider (`~1.5 m` solver normalization, then scaled back to exact `1 DU = 2.54 mm`).
- **Delivery Target:** Tier 3 (`3 · 3D BLENDER GLB` + Cycles/EEVEE film): full Alembic/MDD `MeshSequenceCache` in `.blend` + compressed loopable glTF morph/bone-transfer in `public/cast/<char>/<char>-3d.glb`.

| Studio 404 Fabric Preset | `density` | `tri_ke` | `tri_ka` | `edge_ke` | `friction` | `cloth_friction` | Target Wardrobe |
|---|---|---|---|---|---|---|---|
| `velvet` | `0.25` | `15.0` | `25.0` | `0.0012` | `0.75` | `0.80` | Tally plum velvet cloak, Ozzi bat-wing vest |
| `patchwork_canvas` | `0.35` | `22.0` | `38.0` | `0.0025` | `0.70` | `0.75` | Tabby mustard patchwork coat, Watt olive vest & jeans |
| `suede_felt` | `0.30` | `18.0` | `30.0` | `0.0018` | `0.80` | `0.75` | Zap burnt-orange vest |
| `knit_scarf` | `0.18` | `10.0` | `20.0` | `0.0003` | `0.60` | `0.65` | Tabby coiled cable scarf, Neon knit magenta scarf |
| `silk_scarf` | `0.11` | `8.0` | `16.0` | `0.0002` | `0.35` | `0.40` | Tabby crimson silk magician scarf |
| `elastoplastic_paper` | `0.12` | `35.0` | `50.0` | `0.0040` | `0.40` | `0.45` | Tally `HOOT. · TAKE 404` curling ticker ribbon |
| `denim_coat` | `0.42` | `28.0` | `45.0` | `0.0032` | `0.78` | `0.82` | Gruff weathered navy denim coat |
| `wool_coat` | `0.34` | `20.0` | `34.0` | `0.0020` | `0.82` | `0.85` | Fuzz tattered plum wool coat, Clank charcoal coat |

---

## Already Ready on Disk (Do NOT Regenerate — Ready for Colab 3D!)

### Shared Props (`bibles/assets/img/props_rgba/`)
- `01_fuzz_stompbox_overdrive_rgba.png` · `02_gruff_xlr_coil_rgba.png` · `03_gruff_washtub_bass_rgba.png`
- `04_fuzz_yardstick_guitar_rgba.png` · `05_fuzz_tube_amp_rgba.png` · `06_click_suitcase_drumkit_rgba.png`
- `07_clacker_bench_clavinet_rgba.png` · `08_thrum_tape_loop_rgba.png` · `09_leadsinger_cassettes_AB_rgba.png`
- `10_leadsinger_mic_stand_rgba.png` · `11_fuzz_crate_intact_rgba.png` · `12_fuzz_crate_smashed_rgba.png`

### Character Assets Already Isolated
- **Watt:** `Watt/flow-ready/02_watt_bare_chassis_joints_apose.jpg` *(already meshed on A100 as `watt_bare_trellis2_2k.glb`)*, `05_watt_rainbow_tail_prop.jpg`
- **Tally:** `Tally/img/exemplar/Prop_Tally_Clapperboard_Take404_Take2.jpg`
- **Tabby:** `Tabby/flow-ready/05_tabby_magic_toast_and_cuff_prop.jpg`
- **Cue:** `Cue/img/crops/{cue_prop_ac_cord,cue_prop_baton,cue_prop_cards,cue_prop_tuning_fork}.png`
- **Carbon:** `Carbon/cutouts/carbon-hammer-crate.png`, `Carbon/props/01_shotcraft_crate_open.png`

---

## Pipeline Progress Snapshot (36/39 Plates Ready on Disk)

- **Generated & Ready on Disk (`36/39`):** All Wave 1 (`1`–`14`), Wave 2 (`15`–`18`), and Wave 3 (`22`–`39`) wardrobe/bare/prop plates live in `bibles/general/<Char>/flow-ready/` and `Tally/img/exemplar/`, plus 4K bare-chassis symmetric A-pose plates for `Carbon`, `Chip`, `Clank`, `Cue`, `Hertz`, `Neon`, and `Tracker`.
- **3D & NeDO Completed:** Watt 4-view + SkinTokens + Lane-4 polish (`watt_bare_pixal3d_mv_skintokens_polished.glb`, Cue `t3r`); Tally E2E velvet cloak `.blend`/`.abc`/`.glb` (`1kt.10`, Folio `t27`).
- **Remaining Standalone Plates (`3/39`):** `#19` Click prop (`click_prop_mallets_and_filmcan_snare.png`), `#20` LeadSinger prop (`leadsinger_prop_chrome_headphones.png`), `#21` Chip prop (`chip_prop_taped_ram_chips.png`).

## Wave 1 — P1 Hero Priority (`Watt`, `Zap`, `Tally`, `Tabby`)

| # | Character | Asset Type | Target Filename | Visual Spec |
|---|---|---|---|---|
| 1 | **Watt** | Clothing (Hat) | `watt_wardrobe_olive_field_cap.png` | Weathered olive cloth field cap with twin ear cutouts (empty shell) |
| 2 | **Watt** | Clothing (NeDO) | `watt_wardrobe_olive_vest.png` | Open-front olive canvas vest, corduroy collar, yellow lightning chest patch (ghost-mannequin) |
| 3 | **Watt** | Clothing (NeDO) | `watt_wardrobe_cuffed_jeans_belt.png` | Cuffed indigo denim shorts + leather belt + glowing red rocker-switch buckle (ghost-mannequin) |
| 4 | **Zap** | Bare Chassis | `zap_bare_chassis_symmetric_apose.png` | Bare matte-black universal remote body, vest OFF, battery door closed, symmetric 35° A-pose arms (replaces bent-arm `02_zap_bare`) |
| 5 | **Zap** | Clothing (NeDO) | `zap_wardrobe_burnt_orange_vest.png` | Open-front stitched burnt-orange suede/felt vest with tan patches (ghost-mannequin) |
| 6 | **Zap** | Prop | `zap_prop_orange_aa_battery_and_door.png` | Watt's orange AA battery + detached sprung matte-black side battery door |
| 7 | **Tally** | Bare Chassis | `tally_bare_chassis_symmetric_apose.png` | Exposed DIY aluminum L-bracket + tripod legs + 1998 camera head, plum cloak OFF, symmetric A-pose |
| 8 | **Tally** | Clothing (NeDO Hero) | `tally_wardrobe_plum_velvet_cloak.png` | Hand-notched scalloped plum velvet owl cloak in open 3D cape drape (ghost-mannequin) |
| 9 | **Tally** | Prop | `tally_prop_ticker_paper_coil.png` | Curling white thermal receipt tape strip stamped `HOOT. · TAKE 404` |
| 10 | **Tabby** | Bare Chassis | `tabby_bare_chassis_symmetric_apose.png` | Cracked-tablet cat bare chassis, coat & scarf OFF, symmetric A-pose |
| 11 | **Tabby** | Clothing (NeDO Hero) | `tabby_wardrobe_mustard_patchwork_coat.png` | Oversized mustard patchwork magician coat with wide deep cuffs (ghost-mannequin) |
| 12 | **Tabby** | Clothing (NeDO) | `tabby_wardrobe_coiled_cable_scarf.png` | Coiled studio-cable knit scarf loop |
| 13 | **Tabby** | Prop | `tabby_prop_crimson_silk_scarf.png` | Flowing crimson silk magician scarf (standalone NeDO cloth prop) |
| 14 | **Tabby** | Prop | `tabby_prop_slatted_milk_crate.png` | Slatted wooden chorus milk crate + yellow gaffer tape roll |

---

## Wave 2 — Frontline & Rhythm Band (`Gruff`, `LeadSinger`, `Fuzz`, `Clacker`, `Click`, `Thrum`, `Chip`)

| # | Character | Asset Type | Target Filename | Visual Spec |
|---|---|---|---|---|
| 15 | **Gruff** | Clothing (NeDO) | `gruff_wardrobe_navy_denim_coat.png` | Weathered open-front navy denim coat with mint spiral phone-cord cuffs (ghost-mannequin) |
| 16 | **Fuzz** | Clothing (NeDO) | `fuzz_wardrobe_plum_wool_coat.png` | Tattered plum wool stage coat (ghost-mannequin) |
| 17 | **Clacker** | Clothing | `clacker_wardrobe_velvet_bowtie.png` | Worn crimson/burgundy velvet bow tie |
| 18 | **Thrum** | Clothing (NeDO) | `thrum_wardrobe_navy_vest_and_scarf.png` | Stitched navy vest + scarf (ghost-mannequin; orange braided loop separate) |
| 19 | **Click** | Prop | `click_prop_mallets_and_filmcan_snare.png` | Spring-clamp mallets + `404` film-can snare + tape-reel cymbal |
| 20 | **LeadSinger** | Prop | `leadsinger_prop_chrome_headphones.png` | Vintage chrome studio headphones (no glitter cape!) |
| 21 | **Chip** | Prop | `chip_prop_taped_ram_chips.png` | Unwired black DIP RAM chips with crooked gaffer tape strips |

---

## Wave 3 — Backstage, Tech & Booth Crew (`Neon`, `Hertz`, `Carbon`, `Clank`, `Ozzi`, `Deck`, `Cue`, `Folio`, `Splice`, `Latch`, `Moonbell`)

| # | Character | Asset Type | Target Filename | Visual Spec |
|---|---|---|---|---|
| 22 | **Neon** | Clothing (NeDO Hero) | `neon_wardrobe_knit_magenta_scarf.png` | Long knit magenta backstage scarf (ghost-mannequin loop + flowing tails) |
| 23 | **Neon** | Prop | `neon_prop_gaffer_roll_and_cstand_caster.png` | Snagged gaffer tape roll + brass C-stand caster foot |
| 24 | **Hertz** | Clothing (NeDO) | `hertz_wardrobe_patched_brown_vest.png` | Patched brown utility vest (ghost-mannequin) |
| 25 | **Hertz** | Prop | `hertz_prop_rolling_av_cart_and_sticky_notes.png` | Rolling steel AV cart + Caretaker sticky notes (`STOP BUFFERING!!!`) |
| 26 | **Carbon** | Prop | `carbon_prop_steel_clipboard.png` | Stamped `404 AUDIT · C-6` brushed steel clipboard |
| 27 | **Carbon** | Prop | `carbon_prop_forged_crowbar.png` | Matte-black forged steel crowbar |
| 28 | **Clank** | Clothing (NeDO) | `clank_wardrobe_tattered_charcoal_coat.png` | Tattered charcoal coat with Chip's borrowed jumper pin on lapel (ghost-mannequin) |
| 29 | **Ozzi** | Clothing (NeDO Hero) | `ozzi_wardrobe_velvet_batwing_vest.png` | Goth velvet bat-wing vest (ghost-mannequin) |
| 30 | **Ozzi** | Prop | `ozzi_prop_purple_wire_spectacles.png` | Purple wire-rim round spectacles |
| 31 | **Ozzi** | Prop | `ozzi_prop_alligator_probes.png` | Red & black oscilloscope alligator-clip test probes |
| 32 | **Deck** | Clothing (NeDO) | `deck_wardrobe_olive_cassette_vest.png` | Olive multi-pocket cassette logger vest (ghost-mannequin) |
| 33 | **Deck** | Prop | `deck_prop_orange_foam_headphones.png` | Retro 1990s orange-foam neck headphones + belt-clipped #2 pencil + `TAKE 404` cassette |
| 34 | **Cue** | Clothing (NeDO) | `cue_wardrobe_frayed_ochre_coat.png` | Frayed ochre theatre prompter coat (ghost-mannequin) |
| 35 | **Folio** | Clothing (NeDO) | `folio_wardrobe_herringbone_sleeves.png` | Crimson-patched herringbone sleeves/jacket (ghost-mannequin) |
| 36 | **Folio** | Prop | `folio_prop_bound_lead_sheets.png` | Bound Studio 404 lead-sheet folio & backlit parchment scroll |
| 37 | **Splice** | Prop | `splice_prop_jammed_canister_and_tape_tails.png` | Click's film canister + Tabby's yellow gaffer flag + coiled orphaned tape tails |
| 38 | **Latch** | Prop | `latch_prop_felt_washer_and_cable.png` | Gruff's borrowed felt hinge washer + heavy studio footswitch cable |
| 39 | **Moonbell** | Prop | `moonbell_prop_scenic_paintbrush.png` | Miniature tarnished-brass scenic paintbrush |
