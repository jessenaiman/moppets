"""Prepare an independent copy of the fitted coat in NeDO example sequence format."""
import sys, json, struct
from pathlib import Path
import numpy as np
import trimesh
import yaml

source, target, engine = map(Path, sys.argv[1:4])
target.mkdir(exist_ok=True, parents=True)
with source.open('rb') as fp:
    size = struct.unpack('<5I', fp.read(20))[3]
    gltf = json.loads(fp.read(size))
    fp.read(8)
    panel = next(n for n in gltf['nodes'] if n.get('name') == 'Open stage coat')
    idx = gltf['meshes'][panel['mesh']]['primitives'][0]['attributes']['POSITION']
    pos = gltf['accessors'][idx]
    assert pos['count'] == 2 * 43 * 107
    view = gltf['bufferViews'][pos['bufferView']]
    fp.seek(view.get('byteOffset', 0) + pos.get('byteOffset', 0), 1)
    cloth = np.frombuffer(fp.read(43 * 107 * 12), '<f4').reshape(43, 107, 3)
    cloth = cloth[::2, ::2].copy() * (.96 / 757)
rows, cols = cloth.shape[:2]
cloth = cloth.reshape(-1, 3)
faces = []
for y in range(rows-1):
    for x in range(cols-1):
        a = y*cols+x
        faces.extend([[a,a+1,a+cols],[a+cols,a+1,a+cols+1]])
faces = np.asarray(faces, np.int32)
# The open front is one sheet. An inset surface stands in for the lining
# and waistcoat. Upper rows are attached to it with triangular anchors.
# A closed oval collision volume covers the torso from belt to neck.
profile = [[0,.204],[.125,.221],[.124,.28],[.106,.38],[.083,.495],[.074,.547],[0,.552]]
torso = trimesh.creation.revolve(profile, sections=56)
support = torso.vertices[:,[0,2,1]]*[1.,1.,-.78]
pins = np.arange(16*cols,len(cloth),dtype=np.int32)
tri = np.tile(torso.faces[0], (len(pins),1)).astype(np.int32)
weights = np.zeros_like(tri,dtype=np.float32)
weights[:,0] = 1.
a,b,c = support[tri[0]]
u = (b-a)/np.linalg.norm(b-a)
normal = np.cross(u,c-a)
normal /= np.linalg.norm(normal)
off = ((cloth[pins]-a) @ np.stack([u,np.cross(normal,u),normal]).T).astype(np.float32)
np.savez(target/'garment.npz',cloth_positions=cloth,cloth_velocities=np.zeros_like(cloth),rest=cloth,
         triangles=faces,component_id=np.zeros(len(cloth),np.int32), cloth_vertex_ids=pins,
         body_vertex_ids=tri,barycentric=weights,local_offset=off)
# Smooth push from below the left front hem. There is no hand-authored
# displacement of the free coat vertices.
ball = trimesh.creation.icosphere(subdivisions=2,radius=.028)
ts = np.arange(73,dtype=np.float64)/30
def smooth(t,lo,hi):
    t=np.clip((t-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)
frames=[]
for t in ts:
    push=smooth(t,.32,1.13)-smooth(t,1.32,1.76)
    center=[-.046-.02*push,.282+.021*push,.024+.062*push]
    frames.append(np.vstack([support,ball.vertices+center]))
np.savez(target/'body.npz',vertices=np.asarray(frames,np.float32),timestamps=ts,
         body_triangles=np.vstack([torso.faces,ball.faces+len(support)]).astype(np.int32))
config=dict(base_config=str((engine/'config.yaml').resolve()),sequence=str(target.resolve()),
            attachment_stiffness=1000.,
            material=dict(density=.27,tri_ke=38.,tri_ka=62.,edge_ke=.00135,friction=.38,cloth_friction=.5),
            physics=dict(dt=1/600,body_contact_radius=.0025,body_contact_stiffness=2200.,cloth_contact_radius=.0013),
            solver=dict(iterations=18,query_radius=.006,filter_rings=1),save_stride=20,check_stride=30)
(target/'coat.yaml').write_text(yaml.safe_dump(config))
print(len(cloth),'vertices',len(faces),'faces',len(pins),'anchors')
