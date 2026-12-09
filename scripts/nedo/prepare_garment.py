"""Prepare a single-sided 2-manifold cloth shell + 2K baked texture + NeDO sequence."""

import argparse
import json
import math
import os
import sys
import numpy as np
import bpy
import bmesh
import mathutils

PRESETS = {
    "velvet": dict(density=0.25, tri_ke=15.0, tri_ka=25.0, edge_ke=0.0012, friction=0.75, cloth_friction=0.80),
    "patchwork_canvas": dict(density=0.35, tri_ke=22.0, tri_ka=38.0, edge_ke=0.0025, friction=0.70, cloth_friction=0.75),
    "suede_felt": dict(density=0.30, tri_ke=18.0, tri_ka=30.0, edge_ke=0.0018, friction=0.80, cloth_friction=0.75),
    "knit_scarf": dict(density=0.18, tri_ke=10.0, tri_ka=20.0, edge_ke=0.0003, friction=0.60, cloth_friction=0.65),
    "silk_scarf": dict(density=0.11, tri_ke=8.0, tri_ka=16.0, edge_ke=0.0002, friction=0.35, cloth_friction=0.40),
    "denim_coat": dict(density=0.42, tri_ke=28.0, tri_ka=45.0, edge_ke=0.0032, friction=0.78, cloth_friction=0.82),
    "wool_coat": dict(density=0.34, tri_ke=20.0, tri_ka=34.0, edge_ke=0.0020, friction=0.82, cloth_friction=0.85),
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--body", required=True)
    p.add_argument("--garment", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--height-m", type=float, default=0.28448)
    p.add_argument("--preset", default="velvet", choices=list(PRESETS))
    p.add_argument("--collar-z-frac", type=float, default=0.59)
    p.add_argument("--cloak-height-frac", type=float, default=0.46)
    p.add_argument("--clearance", type=float, default=0.022)
    p.add_argument("--frames", type=int, default=60)
    return p.parse_args(argv)


def import_clean_mesh(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes, armatures, to_drop = [], [], []
    for o in added:
        if o.type == "MESH" and o.name.startswith("Icosphere"):
            to_drop.append(o)
        elif o.type == "MESH":
            meshes.append(o)
        elif o.type == "ARMATURE":
            armatures.append(o)
    for o in to_drop:
        bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        if o.parent:
            bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        o.modifiers.clear()
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in armatures:
        bpy.data.objects.remove(o, do_unlink=True)
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = meshes[0]
    obj.name = name
    return obj


def extract_cylindrical_shell(src, nu=96, nv=40):
    deps = bpy.context.evaluated_depsgraph_get()
    bvh = mathutils.bvhtree.BVHTree.FromObject(src, deps)
    pts = np.array([v.co[:] for v in src.data.vertices])
    cx, cy = 0.5 * (pts[:, 0].min() + pts[:, 0].max()), 0.5 * (pts[:, 1].min() + pts[:, 1].max())
    zmin, zmax = float(pts[:, 2].min()), float(pts[:, 2].max())
    r_out = max(float(np.ptp(pts[:, 0])), float(np.ptp(pts[:, 1]))) * 1.6 + 0.5

    # Sample top collar Z, bottom scalloped hem Z, and outer radius profile per angle
    nz_scan = 64
    z_lo = np.full(nu, zmin, dtype=np.float32)
    z_hi = np.full(nu, zmax, dtype=np.float32)
    r_prof = np.zeros((nu, nz_scan), dtype=np.float32)
    for i in range(nu):
        th = 2.0 * math.pi * i / nu
        hit_zs = []
        for k in range(nz_scan):
            z = zmin + (zmax - zmin) * (k + 0.5) / nz_scan
            orig = mathutils.Vector((cx + r_out * math.cos(th), cy + r_out * math.sin(th), z))
            direc = mathutils.Vector((-math.cos(th), -math.sin(th), 0.0))
            loc, _, _, _ = bvh.ray_cast(orig, direc, r_out * 1.05)
            if loc is not None:
                hit_zs.append(z)
                r_prof[i, k] = math.hypot(loc.x - cx, loc.y - cy)
        if hit_zs:
            z_lo[i] = min(hit_zs)
            z_hi[i] = max(hit_zs)
    # Smooth scalloped hem & collar gently around circle (preserves owl-feather points, removes single-ray spikes)
    def circ_smooth(a, passes=2):
        out = a.copy()
        for _ in range(passes):
            out = 0.25 * np.roll(out, -1) + 0.5 * out + 0.25 * np.roll(out, 1)
        return out
    z_lo = circ_smooth(z_lo, 2)
    z_hi = circ_smooth(z_hi, 3)

    # Build a 100% hole-free, pure 2-manifold single-sided open poncho shell
    bm = bmesh.new()
    vgrid = [[None] * nu for _ in range(nv)]
    for i in range(nu):
        th = 2.0 * math.pi * i / nu
        # Interpolate smooth outer radius along height
        valid_r = r_prof[i]
        nonzero = np.where(valid_r > 0.05)[0]
        for j in range(nv):
            t = j / (nv - 1)
            z = float(z_lo[i] * (1.0 - t) + z_hi[i] * t)
            if len(nonzero) > 0:
                zf = (z - zmin) / max(zmax - zmin, 1e-6) * (nz_scan - 1)
                idx = int(np.clip(round(zf), 0, nz_scan - 1))
                r = float(valid_r[idx]) if valid_r[idx] > 0.05 else float(np.median(valid_r[nonzero]))
            else:
                r = 0.25 * (1.0 - 0.4 * t)
            vgrid[j][i] = bm.verts.new((cx + r * math.cos(th), cy + r * math.sin(th), z))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for j in range(nv - 1):
        for i in range(nu):
            ni = (i + 1) % nu
            f = bm.faces.new([vgrid[j][i], vgrid[j][ni], vgrid[j + 1][ni], vgrid[j + 1][i]])
            u0, u1 = i / nu, (i + 1) / nu
            v0, v1 = j / (nv - 1), (j + 1) / (nv - 1)
            for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv_layer].uv = uv
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("ClothMesh")
    bm.to_mesh(me)
    bm.free()
    cloth = bpy.data.objects.new("Cloth", me)
    bpy.context.collection.objects.link(cloth)
    bpy.context.view_layer.objects.active = cloth
    # Smooth + shrinkwrap onto outer surface + gentle smooth for silky 2-manifold folds
    sm0 = cloth.modifiers.new("Smooth0", "SMOOTH")
    sm0.factor, sm0.iterations = 0.5, 4
    bpy.ops.object.modifier_apply(modifier=sm0.name)
    sw = cloth.modifiers.new("Shrinkwrap", "SHRINKWRAP")
    sw.target = src
    sw.wrap_method = "NEAREST_SURFACEPOINT"
    sw.wrap_mode = "ON_SURFACE"
    bpy.ops.object.modifier_apply(modifier=sw.name)
    sm1 = cloth.modifiers.new("Smooth1", "SMOOTH")
    sm1.factor, sm1.iterations = 0.5, 12
    bpy.ops.object.modifier_apply(modifier=sm1.name)
    for p in cloth.data.polygons:
        p.use_smooth = True
    return cloth


def bake_albedo(src, cloth, out_path):
    # Temporarily route src Base Color texture straight into Emission so bake is immune to normals/metallic!
    for mat_s in src.data.materials:
        if mat_s and mat_s.node_tree:
            nt_s = mat_s.node_tree
            out_n = next((n for n in nt_s.nodes if n.type == "OUTPUT_MATERIAL"), None)
            bsdf_s = next((n for n in nt_s.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if out_n and bsdf_s and bsdf_s.inputs["Base Color"].is_linked:
                src_sock = bsdf_s.inputs["Base Color"].links[0].from_socket
                em = nt_s.nodes.new("ShaderNodeEmission")
                em.inputs["Strength"].default_value = 1.0
                nt_s.links.new(src_sock, em.inputs["Color"])
                nt_s.links.new(em.outputs["Emission"], out_n.inputs["Surface"])

    img = bpy.data.images.new("CloakAlbedo2K", width=2048, height=2048)
    img.filepath_raw = out_path
    img.file_format = "PNG"
    mat = bpy.data.materials.new("ClothMat")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.92
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.45
    if "Sheen Roughness" in bsdf.inputs:
        bsdf.inputs["Sheen Roughness"].default_value = 0.65
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = (0.55, 0.22, 0.42, 1.0)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = 1.15
    hsv.inputs["Value"].default_value = 0.62
    nt.nodes.active = tex
    cloth.data.materials.clear()
    cloth.data.materials.append(mat)

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 4
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.12
    sc.render.bake.max_ray_distance = 0.25
    sc.render.bake.margin = 16
    bpy.ops.object.select_all(action="DESELECT")
    src.select_set(True)
    cloth.select_set(True)
    bpy.context.view_layer.objects.active = cloth
    bpy.ops.object.bake(type="EMIT")
    nt.links.new(tex.outputs["Color"], hsv.inputs["Color"])
    nt.links.new(hsv.outputs["Color"], bsdf.inputs["Base Color"])
    img.save()
    img.pack()


def build_collider(body, voxel_size=0.015, inflate=0.016):
    col = body.copy()
    col.data = body.data.copy()
    col.name = "BodyCollider"
    bpy.context.collection.objects.link(col)
    col.data.materials.clear()
    bpy.context.view_layer.objects.active = col
    rm = col.modifiers.new("Remesh", "REMESH")
    rm.mode, rm.voxel_size = "VOXEL", voxel_size
    bpy.ops.object.modifier_apply(modifier=rm.name)
    disp = col.modifiers.new("Inflate", "DISPLACE")
    disp.strength = inflate
    disp.mid_level = 0.0
    bpy.ops.object.modifier_apply(modifier=disp.name)
    tr = col.modifiers.new("Tri", "TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=tr.name)
    col.hide_render = True
    col.hide_viewport = True
    return col


def bvh_from_mesh(obj):
    return mathutils.bvhtree.BVHTree.FromPolygons(
        [v.co.copy() for v in obj.data.vertices],
        [tuple(p.vertices) for p in obj.data.polygons],
    )


def push_out_penetrations(cloth, collider, clearance, torso_center=(0.0, 0.0)):
    bvh = bvh_from_mesh(collider)
    cx, cy = torso_center
    for _ in range(4):
        for v in cloth.data.vertices:
            p = v.co.copy()
            # Ensure radial distance outside collider along ray from torso centerline
            rad = mathutils.Vector((p.x - cx, p.y - cy, 0.0))
            if rad.length > 1e-4:
                rdir = rad.normalized()
                far = mathutils.Vector((cx, cy, p.z)) + rdir * 1.5
                loc_r, _, _, _ = bvh.ray_cast(far, -rdir, 1.5)
                if loc_r is not None:
                    r_body = math.hypot(loc_r.x - cx, loc_r.y - cy)
                    if rad.length < r_body + clearance:
                        v.co.x = cx + rdir.x * (r_body + clearance)
                        v.co.y = cy + rdir.y * (r_body + clearance)
                        p = v.co.copy()
            loc, norm, _, _ = bvh.find_nearest(p)
            if loc is not None:
                delta = p - loc
                if delta.dot(norm) < clearance:
                    v.co = loc + norm * clearance
    cloth.data.update()


def to_yup(arr):
    out = np.empty_like(arr)
    out[..., 0] = arr[..., 0]
    out[..., 1] = arr[..., 2]
    out[..., 2] = -arr[..., 1]
    return out


def compute_collar_pins(cloth, collider, top_frac=0.07):
    zs = np.array([v.co.z for v in cloth.data.vertices])
    z_thresh = zs.max() - (zs.max() - zs.min()) * top_frac
    pin_ids = np.where(zs >= z_thresh)[0].astype(np.int32)
    bvh = bvh_from_mesh(collider)
    b_verts = np.array([v.co[:] for v in collider.data.vertices], dtype=np.float32)
    b_tris = np.array([[p.vertices[0], p.vertices[1], p.vertices[2]] for p in collider.data.polygons], dtype=np.int32)
    body_vids, barys, offsets = [], [], []
    for vid in pin_ids:
        p = cloth.data.vertices[int(vid)].co
        loc, _, fidx, _ = bvh.find_nearest(p)
        tri = b_tris[fidx]
        a, b, c = [mathutils.Vector(b_verts[k]) for k in tri]
        bc = mathutils.geometry.barycentric_transform(loc, a, b, c, mathutils.Vector((1, 0, 0)), mathutils.Vector((0, 1, 0)), mathutils.Vector((0, 0, 1)))
        w = np.clip(np.array([bc.x, bc.y, bc.z], dtype=np.float32), 0.0, 1.0)
        w = w / max(w.sum(), 1e-6)
        surf = w[0] * b_verts[tri[0]] + w[1] * b_verts[tri[1]] + w[2] * b_verts[tri[2]]
        v0, v1, v2 = to_yup(b_verts[tri[0]]), to_yup(b_verts[tri[1]]), to_yup(b_verts[tri[2]])
        e1 = v1 - v0
        e2 = v2 - v0
        n = np.cross(e1, e2)
        n = n / max(np.linalg.norm(n), 1e-8)
        t1 = e1 / max(np.linalg.norm(e1), 1e-8)
        t2 = np.cross(n, t1)
        diff_yup = to_yup(np.array(p[:], dtype=np.float32) - surf)
        off_local = np.array([np.dot(diff_yup, t1), np.dot(diff_yup, t2), np.dot(diff_yup, n)], dtype=np.float32)
        body_vids.append(tri)
        barys.append(w)
        offsets.append(off_local)
    return pin_ids, np.array(body_vids, dtype=np.int32), np.array(barys, dtype=np.float32), np.array(offsets, dtype=np.float32)


def render_4views(out_png, center_z=0.75, dist=2.8):
    sc = bpy.context.scene
    w = bpy.data.worlds.new("Studio")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.35, 0.35, 0.38, 1.0)
    bg.inputs[1].default_value = 1.2
    for name, loc, energy in [("Key", (2.5, -3.5, 3.0), 260), ("Fill", (-3.0, -2.5, 2.0), 120), ("Rim", (0.0, 3.5, 2.8), 180)]:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy, ld.size = energy, 2.5
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (mathutils.Vector((0, 0, center_z)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("Cam")
    cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = sc.render.resolution_y = 512
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"
    base = os.path.dirname(out_png)
    paths = []
    for vn, loc in [("f", (0, -dist, center_z)), ("q", (dist * 0.72, -dist * 0.72, center_z + 0.25)), ("s", (dist, 0, center_z)), ("b", (0, dist, center_z))]:
        cam.location = loc
        cam.rotation_euler = (mathutils.Vector((0, 0, center_z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        fp = os.path.join(base, f"_tmp_{vn}.png")
        sc.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        paths.append(fp)
    os.system(f'ffmpeg -y -i "{paths[0]}" -i "{paths[1]}" -i "{paths[2]}" -i "{paths[3]}" -filter_complex "[0:v][1:v]hstack=inputs=2[t];[2:v][3:v]hstack=inputs=2[b];[t][b]vstack=inputs=2" -frames:v 1 -update 1 "{out_png}" >/dev/null 2>&1')
    for fp in paths:
        if os.path.exists(fp):
            os.remove(fp)


def main():
    args = parse_args()
    seq_dir = os.path.join(args.out, "sequence")
    os.makedirs(seq_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    body = import_clean_mesh(args.body, "Body")
    src = import_clean_mesh(args.garment, "SrcGarment")
    cloth = extract_cylindrical_shell(src)
    bake_albedo(src, cloth, os.path.join(args.out, "cloak_albedo_2k.png"))
    bpy.data.objects.remove(src, do_unlink=True)

    # Normalize body to 1.50 m solver height, feet on Z=0, centered X/Y
    bpts = np.array([v.co[:] for v in body.data.vertices])
    bmin, bmax = bpts.min(0), bpts.max(0)
    solver_scale = 1.50 / float(bmax[2] - bmin[2])
    bcx, bcy = 0.5 * (bmin[0] + bmax[0]), 0.5 * (bmin[1] + bmax[1])
    for v in body.data.vertices:
        v.co = mathutils.Vector(((v.co.x - bcx) * solver_scale, (v.co.y - bcy) * solver_scale, (v.co.z - bmin[2]) * solver_scale))
    body.data.update()

    # Find torso X/Y center (between 22% and 55% of body height, ignoring camera head/antennas)
    bpts_n = np.array([v.co[:] for v in body.data.vertices])
    torso_mask = (bpts_n[:, 2] >= 0.22 * 1.50) & (bpts_n[:, 2] <= 0.55 * 1.50)
    tpts = bpts_n[torso_mask] if torso_mask.any() else bpts_n
    tcx = float(0.5 * (tpts[:, 0].min() + tpts[:, 0].max()))
    tcy = float(0.5 * (tpts[:, 1].min() + tpts[:, 1].max()))

    # Scale & align cloth onto Tally's torso/neck (slightly roomier Y depth so zero ribcage clipping)
    cpts = np.array([v.co[:] for v in cloth.data.vertices])
    cmin, cmax = cpts.min(0), cpts.max(0)
    c_scale = (args.cloak_height_frac * 1.50) / float(cmax[2] - cmin[2])
    ccx, ccy = 0.5 * (cmin[0] + cmax[0]), 0.5 * (cmin[1] + cmax[1])
    target_top_z = args.collar_z_frac * 1.50
    for v in cloth.data.vertices:
        v.co = mathutils.Vector((
            tcx + (v.co.x - ccx) * c_scale * 1.05,
            tcy + (v.co.y - ccy) * c_scale * 1.28,
            target_top_z - (cmax[2] - v.co.z) * c_scale,
        ))
    cloth.data.update()

    collider = build_collider(body, voxel_size=0.015)
    push_out_penetrations(cloth, collider, args.clearance, torso_center=(tcx, tcy))
    # One gentle smooth pass + final safety clearance so pushed ribs stay silky smooth
    bpy.context.view_layer.objects.active = cloth
    sm_f = cloth.modifiers.new("SmoothFit", "SMOOTH")
    sm_f.factor, sm_f.iterations = 0.35, 3
    bpy.ops.object.modifier_apply(modifier=sm_f.name)
    push_out_penetrations(cloth, collider, args.clearance, torso_center=(tcx, tcy))
    # Ensure strictly positive triangle areas (no collapsed verts after shrinkwrap/pushout)
    bm_chk = bmesh.new()
    bm_chk.from_mesh(cloth.data)
    bmesh.ops.dissolve_degenerate(bm_chk, dist=5e-4, edges=bm_chk.edges)
    bmesh.ops.triangulate(bm_chk, faces=bm_chk.faces)
    zero_f = [f for f in bm_chk.faces if f.calc_area() < 1e-6]
    if zero_f:
        bmesh.ops.delete(bm_chk, geom=zero_f, context="FACES")
    loose_v = [v for v in bm_chk.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm_chk, geom=loose_v, context="VERTS")
    bm_chk.to_mesh(cloth.data)
    bm_chk.free()
    cloth.data.update()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(args.out, "prep_scene.blend"))

    # Export NeDO body.npz & garment.npz (Y-up)
    b0 = np.array([v.co[:] for v in collider.data.vertices], dtype=np.float32)
    b_tris = np.array([[p.vertices[0], p.vertices[1], p.vertices[2]] for p in collider.data.polygons], dtype=np.int32)
    nf = args.frames
    frames = np.zeros((nf, len(b0), 3), dtype=np.float32)
    for fi in range(nf):
        ang = math.radians(10.0) * math.sin(2.0 * math.pi * fi / nf)
        ca, sa = math.cos(ang), math.sin(ang)
        rot = np.empty_like(b0)
        rot[:, 0] = b0[:, 0] * ca - b0[:, 1] * sa
        rot[:, 1] = b0[:, 0] * sa + b0[:, 1] * ca
        rot[:, 2] = b0[:, 2]
        frames[fi] = to_yup(rot)
    np.savez(os.path.join(seq_dir, "body.npz"), vertices=frames, timestamps=np.arange(nf, dtype=np.float64) / 30.0, body_triangles=b_tris)

    c0_yup = to_yup(np.array([v.co[:] for v in cloth.data.vertices], dtype=np.float32))
    c_tris = np.array([[p.vertices[0], p.vertices[1], p.vertices[2]] for p in cloth.data.polygons], dtype=np.int32)
    pin_ids, body_vids, barys, offsets = compute_collar_pins(cloth, collider)
    np.savez(
        os.path.join(seq_dir, "garment.npz"),
        cloth_positions=c0_yup, cloth_velocities=np.zeros_like(c0_yup), rest=c0_yup,
        triangles=c_tris, component_id=np.zeros(len(c0_yup), dtype=np.int32),
        cloth_vertex_ids=pin_ids, body_vertex_ids=body_vids, barycentric=barys, local_offset=offsets,
    )

    pr = PRESETS[args.preset]
    cfg = (
        f"base_config: /run/media/jesse/Speedy/tools/nedo/config.yaml\nsequence: {seq_dir}\n"
        f"material:\n  density: {pr['density']}\n  tri_ke: {pr['tri_ke']}\n  tri_ka: {pr['tri_ka']}\n"
        f"  edge_ke: {pr['edge_ke']}\n  friction: {pr['friction']}\n  cloth_friction: {pr['cloth_friction']}\n"
        f"physics:\n  body_contact_radius: 0.012\n  body_contact_stiffness: 2500.0\n"
        f"solver:\n  iterations: 15\n  query_radius: 0.01\n  filter_rings: 1\nsave_stride: 10\ncheck_stride: 30\n"
    )
    with open(os.path.join(args.out, "nedo_config.yaml"), "w") as f:
        f.write(cfg)
    with open(os.path.join(args.out, "scene_meta.json"), "w") as f:
        json.dump(dict(solver_height_m=1.50, target_height_m=args.height_m, fps=30, num_frames=nf, yaw_deg=10.0, cloth_verts=len(c0_yup), cloth_tris=len(c_tris), pins=len(pin_ids)), f, indent=2)

    render_4views(os.path.join(args.out, "02_pre_sim_fit.png"))
    print(f"PREPARED OK: cloth V={len(c0_yup)} F={len(c_tris)} pins={len(pin_ids)} collider V={len(b0)} F={len(b_tris)}")


if __name__ == "__main__":
    main()
