# Zap’s vest

[Open the inspector](http://127.0.0.1:5174/#/demo/zap) or [compare it with Jesse’s artwork](http://127.0.0.1:5174/zap-compare.html). Under Motion, compare **Bare rig · wave & press** and **NeDO · wave & press**. They use the same eight seconds of cabinet, shoulder, elbow and wrist motion. The IR light switches between red, green, amber and cyan. **NeDO · fabric test** isolates shoulder lift on the fixed case.

[Review film](../../../.beads/attachments/zap-hd-01a28219/vest-final/Zap-NeDO.mp4) · [Solver checks](../../../.beads/attachments/zap-hd-01a28219/vest-final/solver-checks.json) · [Renderer source](/run/media/jesse/Speedy/img2threejs-showcase/src/demos/zap/) · [Local NeDO instructions](/run/media/jesse/Speedy/tools/nedo/README.md)

## Construction

The front panels use the local NeDO solver. Two 26 × 10 surface grids have 66 pinned vertices in total. The upper edge follows a fraction of each shoulder’s displacement and the outer seam is fixed to the cabinet. The full take starts with a warm-up cycle. Playback uses the next cycle in cabinet coordinates with the end residual removed across the last four frames. The front seams, patches and stitches use the same deformation field. The sleeves use five weighted joints per arm. The collar and back use driven deformation. Body collision uses a padded case approximation. The solve excludes detailed contact with individual keys and the fingers.

## Reproduce one take

Use a new empty output directory. The table gives the sampled movement directory under [.beads/attachments/zap-hd-01a28219](../../../.beads/attachments/zap-hd-01a28219/) and the matching output basename.

| Motion | Pose folder | Runtime asset |
| --- | --- | --- |
| Wave and press | body-motion | vest-motion.bin |
| Sleeve lift | sleeve-motion | vest-lift.bin |
| Wave | sim-wave | vest-wave.bin |
| Press | sim-press | vest-press.bin |
| Hand poses | sim-hands | vest-hands.bin |

From the project root, use the installed GPU environment. For example, the following runs the wave and press. Recheck the front panel pattern and timing if the rig changes.

```bash
engine=/run/media/jesse/Speedy/tools/nedo
study="$PWD/experiments/zap/nedo"
sample="$PWD/.beads/attachments/zap-hd-01a28219/body-motion/sampled-rig.json"
target=$(mktemp -d)
cd "$engine"
.venv/bin/python "$study/prepare.py" "$sample" "$target" "$engine"
.venv/bin/python infer.py --config "$target/vest.yaml" --weights checkpoints/2026-12-05.pt --output "$target/out"
.venv/bin/python "$study/bake.py" "$target" "$target/vest-motion.bin"
```

The stored hand take passed the edge checks. Its maximum contact depth into the padded collider was 1.19 mm. Two subsequent test solves produced bad edges and are excluded. Inspect the clearance against real geometry when the rig changes. The demo runs in the native browser and the physics is precomputed. It has no independent release approval or stage replacement.
