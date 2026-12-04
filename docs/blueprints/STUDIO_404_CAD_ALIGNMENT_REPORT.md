# Studio 404 CAD & Papercraft Dimensional Alignment Report

## 1. Locked Scale Constant & Stage-World Visual Ratio

- **Locked CAD Scale Constant:** `1 DU = 2.54 mm` (`DU_TO_METERS = 0.00254`, `DU_TO_MILLIMETERS = 2.54`, `120 DU = 1'-0" = 304.8 mm`).
- **Source of Truth:** `src/stage/worlds/studio404DuMap.ts` exports `DU_TO_METERS`, `DU_TO_MILLIMETERS`, `DU_PER_FOOT`, `duToMeters(du)`, `STAGE_WORLD_VISUAL_SCALE_MULTIPLIER`, and `duToStageWorldMeters(du)`. Re-exported by `src/choir/castManifest.ts` and `src/stage/papercraft/castCutoutSpecs.ts`.
- **Stage-World Visual Scaling Ratio:** `STAGE_WORLD_VISUAL_SCALE_MULTIPLIER = 1.65 / 0.254` (approx. `6.496063x`), mapping `100 DU` (`0.254 m` true CAD tabletop height) to `1.65 m` on the playable Three.js soundstage deck (`LiveStage3D.tsx`). This keeps characters readable and proportional to the walkable `14.2 m x 7.6 m` soundstage deck instead of shrinking into tabletop miniatures.

---

## 2. Studio 404 Cast DU Height Reconciliation (25 Cast + Caretaker, Zero Pip)

| Cast ID | Canon DU | True CAD (mm) | True CAD (m) | Stage-World (m) | Status |
| --- | ---: | ---: | ---: | ---: | --- |
| `moonbell` | 70 | 177.80 | 0.1778 | 1.155 | Aligned automatically |
| `tracker` | 75 | 190.50 | 0.1905 | 1.238 | Aligned automatically |
| `click` | 82 | 208.28 | 0.2083 | 1.353 | Aligned automatically |
| `chip` | 84 | 213.36 | 0.2134 | 1.386 | Aligned automatically |
| `latch` | 84 | 213.36 | 0.2134 | 1.386 | Anchor added in `studio404DuMap.ts` |
| `splice` | 88 | 223.52 | 0.2235 | 1.452 | Anchor added in `studio404DuMap.ts` |
| `zap` | 92 | 233.68 | 0.2337 | 1.518 | **Adjusted** (`96 -> 92` in `manifest.json` & `castManifest.generated.json`) |
| `margin` | 92 | 233.68 | 0.2337 | 1.518 | Aligned in `STUDIO_404_CAST_SCALE_ANCHORS_DU` |
| `fuzz` | 94 | 238.76 | 0.2388 | 1.551 | Aligned automatically |
| `watt` | 95 | 241.30 | 0.2413 | 1.568 | **Adjusted** (`92 -> 95` in `manifest.json`, `castManifest.generated.json`, `createWattModel.ts`) |
| `cue` | 96 | 243.84 | 0.2438 | 1.584 | **Adjusted** (`88 -> 96` in `manifest.json` & `castManifest.generated.json`) |
| `duplex` | 96 | 243.84 | 0.2438 | 1.584 | Anchor added in `studio404DuMap.ts` |
| `folio` | 96 | 243.84 | 0.2438 | 1.584 | Aligned automatically |
| `kerning` | 96 | 243.84 | 0.2438 | 1.584 | Anchor added in `studio404DuMap.ts` |
| `clacker` | 98 | 248.92 | 0.2489 | 1.617 | Aligned automatically |
| `deck` | 98 | 248.92 | 0.2489 | 1.617 | Aligned automatically |
| `tabby` | 100 | 254.00 | 0.2540 | 1.650 | Aligned automatically (`76 DU` crouch) |
| `leadsinger` | 102 | 259.08 | 0.2591 | 1.683 | Aligned automatically (aliased to `neon` at runtime) |
| `thrum` | 106 | 269.24 | 0.2692 | 1.749 | Aligned automatically |
| `clank` | 108 | 274.32 | 0.2743 | 1.782 | Aligned automatically |
| `ozzi` | 108 | 274.32 | 0.2743 | 1.782 | Aligned automatically |
| `neon` | 112 | 284.48 | 0.2845 | 1.848 | Aligned automatically |
| `tally` | 112 | 284.48 | 0.2845 | 1.848 | Aligned automatically |
| `carbon` | 124 | 314.96 | 0.3150 | 2.046 | Anchor added in `studio404DuMap.ts` |
| `hertz` | 150 | 381.00 | 0.3810 | 2.475 | Aligned automatically |
| `gruff` | 200 | 508.00 | 0.5080 | 3.300 | Aligned automatically |
| `caretaker` | 220 | 558.80 | 0.5588 | 3.630 | Added to `STUDIO_404_CAST_SCALE_ANCHORS_DU` & `STUDIO_404_CAST_STATION_ANCHORS` |

- **External Isolation Confirmed:** `Pip` and all Old MacDonald Farm cast remain strictly isolated in `farmCastManifest.ts` (`0` Studio 404 entries for `Pip`). `Remi` and `Hype` remain excluded from Studio 404 canon.

---

## 3. Zone & Elevation Mapping (`Z-01..Z-11` vs `LOC-01..LOC-11`)

### Coordinate-Frame Mapping
- **CAD Blueprint (`studio-404-du-map.json`):** `+X` upstage (toward CRT Wall & Deep Stacks), `-X` audience/lobby, `-Z` stage-left (Control Booth & Quiet Box), `+Z` stage-right (Caretaker Workbench, Club 404, Spark Pit), `Y = 0` at L1 Soundstage Deck.
- **Three.js Playable Stage (`studio404WalkField.ts` / `studio404FullMap3D.ts` / `studio404PapercraftSet3D.ts`):** `-Z` upstage, `+Z` audience/lobby, `-X` stage-left, `+X` stage-right, `Y = 0` at `1F` Soundstage Deck (`2F` at `Y = +3.48 m`, `B1` at `Y = -0.86 m`, Riser top at `Y = +0.28 m`).

### Zone Reconciliation Table

| CAD Zone | Map LOC | CAD Level | Runtime Level | Alignment Notes |
| --- | --- | --- | --- | --- |
| `Z-01` | `LOC-01` | `L1` | `1F` | Main Broadcast Soundstage Vault (`0.00 m` deck) |
| `Z-02` | `LOC-02` | `L1` | `1F` | Stage-Left Control Booth & D-140 Bay (`boxFold` walk-in, `LOC-02-interior-floor` raised `+0.002 m` to prevent z-fighting) |
| `Z-03` | `LOC-03` | `L1` | `1F` | Rear CRT Wall & Drum Riser (`Y = +0.28 m` oak riser with 4-side ramps) |
| `Z-04` | `LOC-04` | `L1` | `1F` | Stage-Right Caretaker Workbench & AV Cart Wing |
| `Z-05` | `LOC-05` | `L1` | `1F` | Fan Auditorium, Raked Stalls & Threshold Doors (`LOC-05-brass-threshold` raised `+0.002 m` to prevent z-fighting) |
| `Z-06` | `LOC-06` | `L1` | `1F` | 1920s Semicircular Grand Theatre Lobby (`Y = -0.36 m` house back elevation) |
| `Z-07` | `LOC-07` | `L2` | `2F` | Club 404 Road-Case Sanctuary (`Y = +3.48 m` upper deck) |
| `Z-08` | `LOC-08` | `B1` | `B1` | Sub-Basement Spark Pit & Crawl Tunnel (`Y = -0.86 m` subterranean deck) |
| `Z-09` | `LOC-09` | `L1` | `1F` | The Quiet Box (`LOC-09-acoustic-mat` raised `+0.002 m` to prevent z-fighting) |
| `Z-10` | `LOC-10` | `L2/L3` | `2F` | 2F Makers' Bridge Spool Catwalk (`Y = +3.48 m` ring + 2F fly-loft steel girders) |
| `Z-11` | `LOC-11` | `L1` | `B1` | Deep Archive Rolling Stacks (connected to `LOC-08` B1 vault in walkable Three.js set) |
| `ACT-04` | `ACT-04` | `1F` | `1F` | **Adjusted** `level` from `B1` to `1F` (`centerM: [0, 0, 1.0]`) in `studio404FullMap3D.ts` to match `STUDIO_404_SPACE_SPAWNS["ACT-04"]` |

---

## 4. Preserved Walkaround Fixes & Verification

All seven verified walkaround fixes on `main` remain intact:
1. `LOC-08` Spark Pit hatch climb-out (`STUDIO_404_GEOM.stairsB1`).
2. `LOC-02` auto-parted red wing curtains & unobstructed doorway.
3. `B1` translucent `1F` floor cutaway (`deckCutawayProgress`).
4. `2F` fly-loft steel girders (`flyLoftGroup`, hidden on Pop-Up Fold).
5. `HootCinemaFlat3D` for `"Hoot, Take 404"`.
6. Flat `Pop-Up Fold` (`PaperFoldRig`).
7. Clean `bunx tsc --noEmit` TypeScript check with zero errors.
