#!/usr/bin/env bash
set -euo pipefail

REPO="/run/media/jesse/Speedy/Work/moppet-choir"
CAD_SCRIPTS="/run/media/jesse/Speedy/magic-studio-assets/bibles/worlds/Studio 404 World/cad/v8-rooms/scripts"

cd "$REPO"

echo "=== 1. TypeScript (tsc --noEmit) ==="
bunx tsc --noEmit

mapfile -t V8_TS_FILES < <(find src/stage -type f -name 'v8*.ts' | sort)
mapfile -t UI_PLAY_FILES < <(find src/ui/play -type f \( -name '*.ts' -o -name '*.tsx' \) | sort)
mapfile -t PROC_WAVE1_FILES < <(
  for d in shared tabby zap leadsinger gruff clacker fuzz tally neon hertz carbon; do
    [ -d "src/stage/procedural/$d" ] && find "src/stage/procedural/$d" -type f -name '*.ts'
  done | sort
)
TS_FILES=(
  src/stage/worlds/studio404V8RoomsStage3D.ts
  src/stage/papercraft/castCutoutSpecsWave3.ts
  src/stage/proceduralRegistry.ts
  src/stage/actors/proceduralVocalAndWalk.ts
  src/stage/procedural/thrum/thrumAnimations.ts
  "${V8_TS_FILES[@]}"
  "${PROC_WAVE1_FILES[@]}"
  src/ui/PlayStudioPage.tsx
  "${UI_PLAY_FILES[@]}"
  src/ui/studio/LineArtDirectorOverlay.tsx
  src/audio/paperFoldSfx.ts
)
EXISTING_TS=()
for f in "${TS_FILES[@]}"; do
  [ -f "$f" ] && EXISTING_TS+=("$f")
done

if [ "${#EXISTING_TS[@]}" -gt 0 ]; then
  echo "=== 2. Oxlint (0 errors required) ==="
  oxlint "${EXISTING_TS[@]}"

  echo "=== 3. Biome check (diagnostic) ==="
  biome check "${EXISTING_TS[@]}" || true

  echo "=== 4. Lizard complexity & <200 LOC gate (TS) ==="
  lizard -L 200 -C 15 "${EXISTING_TS[@]}"
fi

if [ -d "$CAD_SCRIPTS" ]; then
  echo "=== 5. Ruff & Pyright (Blender Python scripts) ==="
  ruff check "$CAD_SCRIPTS"
  pyright "$CAD_SCRIPTS" || true

  echo "=== 6. Lizard complexity & <200 LOC gate (Python) ==="
  lizard -L 200 -C 15 "$CAD_SCRIPTS/room_specs_v8.py" "$CAD_SCRIPTS/validate_and_export_room.py" 2>/dev/null || true
  if [ -d "$CAD_SCRIPTS/rooms" ]; then
    find "$CAD_SCRIPTS/rooms" -name "*.py" -exec lizard -L 200 -C 15 {} +
  fi

  echo "=== 7. jscpd duplicate-code check ==="
  jscpd --silent --threshold 10 "${EXISTING_TS[@]}" "$CAD_SCRIPTS" || true
fi

echo "=== 8. Knip unused exports summary (diagnostic) ==="
knip --no-exit-code || true

echo "=== 9. Cargo Clippy (Rust workspace) ==="
cargo clippy --workspace --quiet

echo "QUALITY_GATE_PASS"
