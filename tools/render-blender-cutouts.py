#!/usr/bin/env python3
"""
Batch-render orthographic Freestyle comic paper cutouts from `.blend` (preferred) or `.glb` rigs.

Usage:
  blender --factory-startup --background --python tools/render-blender-cutouts.py -- --remote-gpu-ok [--only id1,id2] [--skip-existing]
"""
import math
import os
import sys

try:
    import bpy
    from mathutils import Matrix, Vector
except ImportError:
    bpy = None  # type: ignore[assignment]
    Matrix = None  # type: ignore[assignment]
    Vector = None  # type: ignore[assignment]

REPO = "/run/media/jesse/Speedy/Work/moppet-choir"
SPEEDY = "/run/media/jesse/Speedy/magic-studio-assets"
RAW_OUT = "/run/media/jesse/Speedy/magic-studio-assets/moppet-choir-media/cast/cutouts-raw"

CHARACTERS = [
    # Studio 404 (19)
    ("chip", None, f"{REPO}/public/cast/chip/chip-3d.glb"),
    ("clacker", f"{SPEEDY}/animations/colab-3d-pilot/rigged/clacker-rig-v3.blend", f"{REPO}/public/cast/clacker/clacker-3d.glb"),
    ("clank", None, f"{REPO}/public/cast/clank/clank-3d.glb"),
    ("click", f"{SPEEDY}/animations/colab-3d-pilot/rigged/click-rig-v3.blend", f"{REPO}/public/cast/click/click-3d.glb"),
    ("cue", None, f"{REPO}/public/cast/cue/cue-3d.glb"),
    ("deck", f"{SPEEDY}/animations/colab-3d-pilot/rigged/deck-rig-v3.blend", f"{REPO}/public/cast/deck/deck-3d.glb"),
    ("folio", f"{SPEEDY}/animations/colab-3d-pilot/rigged/folio-rig-v3.blend", f"{REPO}/public/cast/folio/folio-3d.glb"),
    ("fuzz", f"{SPEEDY}/animations/colab-3d-pilot/rigged/fuzz-rig-v3.blend", f"{REPO}/public/cast/fuzz/fuzz-3d.glb"),
    ("gruff", f"{SPEEDY}/animations/colab-3d-pilot/rigged/gruff-rig-v3.blend", f"{REPO}/public/cast/gruff/gruff-3d.glb"),
    ("hertz", f"{SPEEDY}/assets/characters/moppets/3d/hertz/hertz-reskin-v3.blend", f"{REPO}/public/cast/hertz/hertz-3d.glb"),
    ("moonbell", f"{SPEEDY}/animations/colab-3d-pilot/rigged/moonbell-rig-v3.blend", f"{REPO}/public/cast/moonbell/moonbell-3d.glb"),
    ("neon", None, f"{REPO}/public/cast/neon/neon-3d.glb"),
    ("ozzi", f"{SPEEDY}/animations/colab-3d-pilot/rigged/ozzi-rig-v3.blend", f"{REPO}/public/cast/ozzi/ozzi-3d.glb"),
    ("tabby", None, f"{REPO}/public/cast/tabby/tabby-3d.glb"),
    ("tally", f"{SPEEDY}/animations/colab-3d-pilot/rigged/tally-rig-v3.blend", f"{REPO}/public/cast/tally/tally-3d.glb"),
    ("thrum", None, f"{REPO}/public/cast/thrum/thrum-3d.glb"),
    ("tracker", f"{SPEEDY}/assets/characters/moppets/3d/tracker/tracker-reskin-v3.blend", f"{REPO}/public/cast/tracker/tracker-3d.glb"),
    ("watt", None, f"{REPO}/public/cast/watt/watt-3d.glb"),
    ("zap", f"{SPEEDY}/projects/moppet-choir/moppets/zap/zap.blend", f"{REPO}/public/cast/zap/zap-3d.glb"),
    # Farm / Guest (24)
    ("root", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/old-macdonald/old-macdonald.blend", f"{REPO}/public/cast/farm/old-macdonald.glb"),
    ("miss-hayley", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/miss-hayley/miss-hayley.blend", f"{REPO}/public/cast/farm/miss-hayley.glb"),
    ("maisy", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/maisy-cow/maisy-cow.blend", f"{REPO}/public/cast/farm/maisy.glb"),
    ("rusty", f"{SPEEDY}/assets/exports/farm_school_milestone/characters/rusty/rusty_rig.blend", f"{REPO}/public/cast/farm/rusty.glb"),
    ("sam", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/sam-pig/sam-pig.blend", f"{REPO}/public/cast/farm/sam.glb"),
    ("puddles", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/puddles-drake/puddles-drake.blend", f"{REPO}/public/cast/farm/puddles.glb"),
    ("scout", None, f"{REPO}/public/cast/farm/scout.glb"),
    ("whiskers", f"{SPEEDY}/assets/exports/farm_school_milestone/characters/whiskers/whiskers_rig.blend", f"{REPO}/public/cast/farm/whiskers.glb"),
    ("hopper", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/hopper-bunny/hopper-bunny.blend", f"{REPO}/public/cast/farm/hopper.glb"),
    ("woolly", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/woolly-sheep/woolly-sheep.blend", f"{REPO}/public/cast/farm/woolly.glb"),
    ("corbie", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/corbie-crow/corbie-crow.blend", f"{REPO}/public/cast/farm/corbie.glb"),
    ("silver-minnow", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/silver-minnow/silver-minnow.blend", f"{REPO}/public/cast/farm/silver-minnow.glb"),
    ("pip", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/pip-sparrow/pip-sparrow.blend", f"{REPO}/public/cast/farm/pip.glb"),
    ("mr-cow", None, f"{REPO}/public/cast/farm/mr-cow.glb"),
    ("mrs-cow", None, f"{REPO}/public/cast/farm/mrs-cow.glb"),
    ("mr-pig", None, f"{REPO}/public/cast/farm/mr-pig.glb"),
    ("mr-puddles", None, f"{REPO}/public/cast/farm/mr-puddles.glb"),
    ("plush-puppet", None, f"{REPO}/public/cast/farm/plush-puppet.glb"),
    ("jenny", f"{SPEEDY}/assets/exports/farm_school_milestone/characters/jenny/jenny_rig.blend", f"{REPO}/public/cast/farm/jenny.glb"),
    ("penny", f"{SPEEDY}/projects/moppet-choir/penny_chick_work.blend", f"{REPO}/public/cast/farm/penny.glb"),
    ("toby-turkey", f"{SPEEDY}/projects/sing-the-cold-winter-away/3d/characters/toby-turkey/toby-turkey.blend", f"{REPO}/public/cast/farm/toby-turkey.glb"),
    ("barn-mouse", None, f"{REPO}/public/cast/farm/barn-mouse.glb"),
    ("colorful-bird", None, f"{REPO}/public/cast/farm/colorful-bird.glb"),
    ("toasty", f"{SPEEDY}/projects/just-a-few-minutes-of-magic/3d/toasty-actor/toasty-rigged.blend", f"{REPO}/public/cast/props/toasty-guest-3d.glb"),
]

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = None
    skip_existing = "--skip-existing" in argv
    if "--only" in argv:
        idx = argv.index("--only")
        if idx + 1 < len(argv):
            only = {s.strip() for s in argv[idx + 1].split(",") if s.strip()}
    return only, skip_existing

def apply_idle_and_freeze(scene, arm_obj, char_id):
    ad = arm_obj.animation_data or arm_obj.animation_data_create()
    ad.use_nla = False
    chosen_act = None
    chosen_slot = None
    idle_acts = [
        a for a in bpy.data.actions
        if "idle" in a.name.lower() and "sleep" not in a.name.lower() and "sit" not in a.name.lower()
    ]
    for act in idle_acts:
        for s in getattr(act, "slots", []):
            if s.name_display == arm_obj.name:
                chosen_act, chosen_slot = act, s
                break
        if chosen_act:
            break
    if not chosen_act and idle_acts:
        for pref in (f"{char_id}_idle", "idle", "happy-idle"):
            for act in idle_acts:
                if act.name.lower().startswith(pref.lower()):
                    chosen_act = act
                    break
            if chosen_act:
                break
        if not chosen_act:
            chosen_act = idle_acts[0]
        slots = list(getattr(chosen_act, "slots", []))
        chosen_slot = slots[0] if slots else None

    if chosen_act:
        ad.action = chosen_act
        if chosen_slot is not None:
            try:
                ad.action_slot = chosen_slot
            except Exception:
                pass
        mid = int((chosen_act.frame_range[0] + chosen_act.frame_range[1]) * 0.5)
        scene.frame_set(max(1, mid))
    bpy.context.view_layer.update()

    # Freeze evaluated bone transforms and unbind Action so render_frame never snaps arms back
    frozen = {}
    for pb in arm_obj.pose.bones:
        frozen[pb.name] = (
            pb.rotation_mode,
            pb.rotation_quaternion.copy(),
            pb.rotation_euler.copy(),
            pb.location.copy(),
            pb.scale.copy(),
        )
    ad.action = None
    for pb in arm_obj.pose.bones:
        rm, rq, re, loc, sc = frozen[pb.name]
        pb.rotation_mode = rm
        pb.rotation_quaternion = rq
        pb.rotation_euler = re
        pb.location = loc
        pb.scale = sc
    bpy.context.view_layer.update()

def relax_stuck_tpose_arms(arm_obj):
    arm_w3 = arm_obj.matrix_world.to_3x3()
    for pb in arm_obj.pose.bones:
        lo = pb.name.lower()
        is_upper = ("upper_arm" in lo or "upperarm" in lo or "leftarm" in lo or "rightarm" in lo or lo in ("arm_l", "arm_r", "arm.l", "arm.r"))
        is_lower = ("forearm" in lo or "lowerarm" in lo or "leftforearm" in lo or "rightforearm" in lo)
        if not (is_upper or is_lower):
            continue
        pb_mat_w = arm_w3 @ pb.matrix.to_3x3()
        w_dir = arm_w3 @ (pb.tail - pb.head)
        if w_dir.length < 1e-4:
            continue
        w_dir.normalize()
        if is_upper and w_dir.z > -0.82:
            side_x = 1.0 if w_dir.x >= 0 else -1.0
            target_w = Vector((side_x * 0.24, -0.06, -0.97)).normalized()
            q_world = w_dir.rotation_difference(target_w)
            ang = min(q_world.angle, math.radians(65.0))
            if ang > 0.02:
                inv_pb = pb_mat_w.inverted_safe()
                axis_local = (inv_pb @ q_world.axis.normalized()).normalized()
                delta_q = Matrix.Rotation(ang, 3, axis_local).to_quaternion()
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = (pb.rotation_quaternion @ delta_q).normalized()
        elif is_lower and w_dir.y > -0.1:
            inv_pb = pb_mat_w.inverted_safe()
            axis_w = Vector((0.0, 0.0, 1.0)).cross(w_dir)
            if axis_w.length > 0.08:
                axis_local = (inv_pb @ axis_w.normalized()).normalized()
                delta_q = Matrix.Rotation(math.radians(14.0), 3, axis_local).to_quaternion()
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = (pb.rotation_quaternion @ delta_q).normalized()
    bpy.context.view_layer.update()

def is_helper_mesh(obj):
    lo = obj.name.lower()
    if any(k in lo for k in ("mount", "helper", "backdrop", "cyclorama", "floor_grid", "camera_rig", "prop_stage")):
        return True
    if lo in ("plane", "floor", "ground", "stage", "cube_helper"):
        return True
    return False

def lift_materials_for_cutout():
    for mat in bpy.data.materials:
        if not mat or not mat.use_nodes or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                if "Roughness" in node.inputs:
                    node.inputs["Roughness"].default_value = max(node.inputs["Roughness"].default_value, 0.56)
                if "Metallic" in node.inputs and node.inputs["Metallic"].default_value > 0.45:
                    node.inputs["Metallic"].default_value = 0.22

def tight_mesh_bounds(scene):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in scene.objects:
        if obj.type != "MESH" or obj.hide_render:
            continue
        ev = obj.evaluated_get(depsgraph)
        mesh = ev.to_mesh()
        if not mesh or len(mesh.vertices) == 0:
            ev.to_mesh_clear()
            continue
        mw = ev.matrix_world
        step = max(1, len(mesh.vertices) // 1500)
        for idx in range(0, len(mesh.vertices), step):
            wc = mw @ mesh.vertices[idx].co
            min_v.x = min(min_v.x, wc.x); min_v.y = min(min_v.y, wc.y); min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x); max_v.y = max(max_v.y, wc.y); max_v.z = max(max_v.z, wc.z)
            found = True
        ev.to_mesh_clear()
    return found, min_v, max_v

def render_one(char_id, blend_path, glb_path):
    src = blend_path if (blend_path and os.path.exists(blend_path)) else glb_path
    if not os.path.exists(src):
        print("MISSING SOURCE:", char_id)
        return False

    if src.endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=src)
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)

    scene = bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "MESH" and is_helper_mesh(obj):
            obj.hide_render = True

    if scene.world is None:
        scene.world = bpy.data.worlds.new("CutoutWorld")
    scene.world.use_nodes = False
    scene.world.color = (0.76, 0.73, 0.69)

    for obj in scene.objects:
        if obj.type == "ARMATURE":
            apply_idle_and_freeze(scene, obj, char_id)
            relax_stuck_tpose_arms(obj)

    lift_materials_for_cutout()

    found, min_v, max_v = tight_mesh_bounds(scene)
    if not found:
        print("EMPTY MESH:", char_id)
        return False

    center = (min_v + max_v) * 0.5
    size = max_v - min_v
    span = max(size.x, size.y, size.z, 0.2)

    cam_data = bpy.data.cameras.new("CutoutCam")
    cam_obj = bpy.data.objects.new("CutoutCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(size.z * 1.18, size.x * 1.24)
    cam_obj.location = Vector((center.x + span * 0.14, min_v.y - span * 3.5, center.z + span * 0.03))
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()

    # Clean outer silhouette + contour ink (no interior polygon wireframe noise!)
    scene.render.use_freestyle = True
    view_layer = scene.view_layers[0]
    view_layer.use_freestyle = True
    ls = view_layer.freestyle_settings.linesets[0] if view_layer.freestyle_settings.linesets else view_layer.freestyle_settings.linesets.new("InkOutline")
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new("InkStyle")
    ls.select_silhouette = True
    ls.select_crease = False
    ls.select_border = True
    ls.select_external_contour = True
    ls.linestyle.thickness = 2.6
    ls.linestyle.color = (0.09, 0.06, 0.04)

    for lname, loc, energy, col in [
        ("Key", (center.x - span * 1.1, min_v.y - span * 2.5, center.z + span * 1.2), 68.0 * span * span, (1.0, 0.96, 0.9)),
        ("FillFront", (center.x + span * 0.9, min_v.y - span * 2.8, center.z + span * 0.2), 56.0 * span * span, (0.98, 0.96, 0.92)),
        ("Rim", (center.x, max_v.y + span * 1.6, center.z + span * 1.5), 42.0 * span * span, (1.0, 0.9, 0.78)),
    ]:
        ldata = bpy.data.lights.new(lname, type="AREA")
        ldata.energy = energy
        ldata.color = col
        ldata.size = span * 1.8
        lobj = bpy.data.objects.new(lname, ldata)
        lobj.location = Vector(loc)
        lobj.rotation_euler = (center - lobj.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lobj)

    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 560
    scene.render.resolution_y = 720
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.75
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(RAW_OUT, f"{char_id}.png")
    bpy.ops.render.render(write_still=True)
    return True

def main():
    if not (os.environ.get("COLAB_RELEASE_TAG") or "--remote-gpu-ok" in sys.argv):
        print(
            "ERROR: Refusing local Blender/BLENDER_EEVEE GPU run! "
            "Local BLENDER_EEVEE crashes the Linux desktop GPU. "
            "Use headless CPU tools/flatten-cast-vectorcraft.mjs locally, or run on remote Colab A100 "
            "(Drive suite 1cWnkQCsJdPbIrCPT1Ju4-jQGGLLWN13Y / COLAB_RELEASE_TAG / --remote-gpu-ok).",
            file=sys.stderr,
        )
        sys.exit(1)
    if bpy is None:
        print("ERROR: Must be executed inside Blender Python environment.", file=sys.stderr)
        sys.exit(1)
    os.makedirs(RAW_OUT, exist_ok=True)
    only, skip_existing = parse_args()
    rendered = 0
    for cid, bpath, gpath in CHARACTERS:
        if only is not None and cid not in only:
            continue
        raw_p = os.path.join(RAW_OUT, f"{cid}.png")
        if skip_existing and os.path.exists(raw_p):
            continue
        ok = render_one(cid, bpath, gpath)
        if ok:
            rendered += 1
            print(f"RENDERED:{cid}")
    print(f"DONE rendered={rendered}")

if __name__ == "__main__":
    main()
