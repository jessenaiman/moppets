"""Apply NeDO rollout.npz onto prepared UV-mapped cloth, export Alembic + .blend, and render 4-angle QA."""

import argparse
import json
import math
import os
import sys
import numpy as np
import bpy
import mathutils


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--name", default="tally-velvet-cloak")
    return p.parse_args(argv)


def to_zup(arr):
    out = np.empty_like(arr)
    out[..., 0] = arr[..., 0]
    out[..., 1] = -arr[..., 2]
    out[..., 2] = arr[..., 1]
    return out


def render_4views(out_png, center_z, dist):
    sc = bpy.context.scene
    w = bpy.data.worlds.new("StudioQA")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.35, 0.35, 0.38, 1.0)
    bg.inputs[1].default_value = 1.2
    for o in list(bpy.data.objects):
        if o.type in {"LIGHT", "CAMERA"}:
            bpy.data.objects.remove(o, do_unlink=True)
    s = dist / 2.8
    for name, loc, energy in [
        ("Key", (2.5 * s, -3.5 * s, center_z + 2.2 * s), 260 * s * s),
        ("Fill", (-3.0 * s, -2.5 * s, center_z + 1.2 * s), 120 * s * s),
        ("Rim", (0.0, 3.5 * s, center_z + 2.0 * s), 180 * s * s),
    ]:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy, ld.size = energy, 2.5 * s
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (mathutils.Vector((0, 0, center_z)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("CamQA")
    cd.lens = 50
    cd.clip_start = 0.005
    cam = bpy.data.objects.new("CamQA", cd)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = sc.render.resolution_y = 512
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"
    base = os.path.dirname(out_png)
    paths = []
    for vn, loc in [
        ("f", (0, -dist, center_z)),
        ("q", (dist * 0.72, -dist * 0.72, center_z + 0.12 * dist)),
        ("s", (dist, 0, center_z)),
        ("b", (0, dist, center_z)),
    ]:
        cam.location = loc
        cam.rotation_euler = (mathutils.Vector((0, 0, center_z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        fp = os.path.join(base, f"_qa_{vn}.png")
        sc.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        paths.append(fp)
    os.system(
        f'ffmpeg -y -i "{paths[0]}" -i "{paths[1]}" -i "{paths[2]}" -i "{paths[3]}" '
        f'-filter_complex "[0:v][1:v]hstack=inputs=2[t];[2:v][3:v]hstack=inputs=2[b];[t][b]vstack=inputs=2" '
        f'-frames:v 1 -update 1 "{out_png}" >/dev/null 2>&1'
    )
    for fp in paths:
        if os.path.exists(fp):
            os.remove(fp)


def main():
    args = parse_args()
    with open(os.path.join(args.out, "scene_meta.json")) as f:
        meta = json.load(f)
    rollout = np.load(os.path.join(args.out, "nedo_out", "rollout.npz"))
    positions = to_zup(rollout["positions"])
    times = rollout["times"]
    n_frames = positions.shape[0]

    bpy.ops.wm.open_mainfile(filepath=os.path.join(args.out, "prep_scene.blend"))
    if "BodyCollider" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["BodyCollider"], do_unlink=True)
    body = bpy.data.objects["Body"]
    cloth = bpy.data.objects["Cloth"]

    assert len(cloth.data.vertices) == positions.shape[1], (
        f"Vertex mismatch: blend={len(cloth.data.vertices)} vs rollout={positions.shape[1]}"
    )

    # Apply NeDO solved positions as frame-by-frame Shape Keys on UV-mapped Cloth
    cloth.shape_key_clear()
    cloth.shape_key_add(name="Basis", from_mix=False)
    for fi in range(n_frames):
        sk = cloth.shape_key_add(name=f"f_{fi:04d}", from_mix=False)
        sk.data.foreach_set("co", positions[fi].ravel())
        frame = fi + 1
        sk.value = 0.0
        if fi > 0:
            sk.keyframe_insert("value", frame=frame - 1)
        sk.value = 1.0
        sk.keyframe_insert("value", frame=frame)
        if fi < n_frames - 1:
            sk.value = 0.0
            sk.keyframe_insert("value", frame=frame + 1)

    # Sync gentle yaw rotation on high-res Body matching body.npz timestamps
    dur = float(meta["num_frames"]) / float(meta["fps"])
    yaw_rad = math.radians(float(meta.get("yaw_deg", 10.0)))
    for fi in range(n_frames):
        ang = yaw_rad * math.sin(2.0 * math.pi * float(times[fi]) / max(dur, 1e-6))
        body.rotation_euler = (0.0, 0.0, ang)
        body.keyframe_insert("rotation_euler", frame=fi + 1)

    # Scale cleanly to canonical character DU height (feet on Z = 0)
    final_scale = float(meta["target_height_m"]) / float(meta["solver_height_m"])
    body.scale = (final_scale, final_scale, final_scale)
    cloth.scale = (final_scale, final_scale, final_scale)

    sc = bpy.context.scene
    sc.frame_start = 1
    sc.frame_end = n_frames
    sc.render.fps = int(meta["fps"])

    abc_path = os.path.join(args.out, f"{args.name}_cloth.abc")
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    cloth.select_set(True)
    bpy.context.view_layer.objects.active = cloth
    bpy.ops.wm.alembic_export(
        filepath=abc_path, start=1, end=n_frames, selected=True, uvs=True, normals=True
    )

    # Jump to settled mid-late frame for 4-angle QA (neutral ~0 deg yaw near end)
    qa_frame = n_frames
    sc.frame_set(qa_frame)
    bpy.ops.file.pack_all()
    blend_path = os.path.join(args.out, f"{args.name}_final.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    qa_png = os.path.join(args.out, f"{args.name}_qa.png")
    h = float(meta["target_height_m"])
    render_4views(qa_png, center_z=0.5 * h, dist=h * 1.9)
    print(f"APPLIED & RENDERED OK: frames={n_frames}, height={h:.5f}m -> {qa_png}")


if __name__ == "__main__":
    main()
