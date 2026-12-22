"""Bake Zap's front vest panels from the same cabinet and shoulder transforms as the bare take.
Run under the installed NeDO environment. Uses the project garment/body NPZ convention.
"""
from pathlib import Path
import json, sys
import numpy as np
import trimesh
import yaml

src, dst, engine = map(Path, sys.argv[1:4])
shoulder_pull = float(sys.argv[4]) if len(sys.argv)>4 else .45
dst.mkdir(parents=True, exist_ok=True)
source = json.loads(src.read_text())
assert source["samePose"]
poses = source['bare']
def transforms(name):
    return np.array([p[name] for p in poses]).reshape(-1,4,4).transpose(0,2,1)
case = transforms("CabinetBone")
sides = [-1,1]
cols, rows = 10, 26
X, tri, pins, anchors = [], [], [], []
components = []
support = trimesh.creation.box([.32,.647,.154])
support.apply_translation([0,.275,.004])
body = [support.vertices @ a[:3,:3].T + a[:3,3] for a in case]
colliders = [support.faces]
# One local support triangle per shoulder. Its centre follows the upper
# arm's measured excursion at a point 21 mm beyond the shoulder pivot.
for panel,sign in enumerate(sides):
    arm = np.linalg.inv(case) @ transforms("Shoulder"+("L" if sign==1 else "R")+"Bone")
    eyelet = arm @ [sign*.014,-.016,0.,1.]
    shift = (eyelet - eyelet[0])[:,:3] * shoulder_pull
    carrier = np.array([[.115*sign,.29,.051],[.139*sign,.29,.051],[.115*sign,.314,.051]])
    offset = len(body[0])
    colliders.append(np.array([[offset,offset+1,offset+2]]))
    for k,a in enumerate(case):
        body[k]=np.vstack([body[k], (carrier+shift[k]) @ a[:3,:3].T + a[:3,3]])
    for j in range(rows):
        v = j/(rows-1)
        for i in range(cols):
            u = i/(cols-1)
            x = sign*((.101-.010*v)*(1-u)+(.168-.025*v)*u)
            y = .121+.193*v+.010*u*(1-v)
            z = .087+.004*np.sin(np.pi*u)+.005*(1-v)**2
            a=len(X)
            if j==rows-1 or (i==cols-1 and j<rows-3):
                pins.append(a)
                anchors.append(colliders[-1][0] if j==rows-1 else support.faces[0])
            X.append(np.array([x,y,z])+case[0,:3,3])
            components.append(panel)
            if i<cols-1 and j<rows-1:
                for f in [(a,a+1,a+cols),(a+1,a+cols+1,a+cols)]:
                    tri.append(f if sign>0 else f[::-1])
body = np.asarray(body,np.float32)
cloth = np.asarray(X,np.float32)
anchors = np.asarray(anchors,np.int32)
pins = np.asarray(pins,np.int32)
bary = np.zeros(anchors.shape,np.float32)
bary[:,0]=1.
a,b,c=body[0][anchors].transpose(1,0,2)
def unit(t): return t/np.linalg.norm(t,axis=1,keepdims=True)
u = unit(b-a)
n = unit(np.cross(u,c-a))
local = np.einsum("ni,nji->nj",cloth[pins]-a,np.stack((u,np.cross(n,u),n),axis=1))
np.savez(dst/'garment.npz',cloth_positions=cloth,cloth_velocities=np.zeros_like(cloth),rest=cloth,
    triangles=np.asarray(tri,np.int32),component_id=np.asarray(components,np.int32),cloth_vertex_ids=pins,
    body_vertex_ids=anchors,barycentric=bary,local_offset=local)
# Pre-roll through a full cycle so inertia from the last motion carries into the first.
motion=np.concatenate([body,body[1:]])
np.savez(dst/'body.npz',vertices=motion,timestamps=np.arange(len(motion))/30.,
    body_triangles=np.vstack(colliders).astype(np.int32))
np.savez(dst/'pattern.npz',frames=case,rows=rows,cols=cols)
settings=dict(base_config=str(engine/'config.yaml'),sequence=str(dst.resolve()),
    attachment_stiffness=1000.,
    material=dict(density=.38,tri_ke=40.,tri_ka=60.,edge_ke=.00075,friction=.38,cloth_friction=.5),
    physics=dict(dt=1/600,body_contact_radius=.0026,body_contact_stiffness=2200.,cloth_contact_radius=.0012),
    solver=dict(iterations=14,query_radius=.005,filter_rings=1),save_stride=20,check_stride=30)
(dst/'vest.yaml').write_text(yaml.safe_dump(settings))
print('cloth nodes',len(cloth),'triangles',len(tri),'sewn',len(pins),'body frames',len(motion))

