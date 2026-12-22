"""NeDO garment/body sequence for Midge, sampled in the same take order as the gallery."""
import json, sys
from pathlib import Path

import numpy as np
import trimesh
import yaml

source, dst, engine = map(Path, sys.argv[1:4])
bend = float(sys.argv[4])
supported = "--support" in sys.argv
dst.mkdir(parents=True, exist_ok=False)
sample = json.loads(source.read_text())
grid = np.array(sample["grid"]) * .1
nc, nr, _ = grid.shape
X = grid.reshape(-1, 3)
tri = []
for i in range(nc-1):
    for j in range(nr-1):
        a = i*nr+j
        tri.extend([(a,a+1,a+nr), (a+nr,a+1,a+nr+1)])
# The inner garment support is recessed 12 mm from the knot. Its orientation
# provides the attachment frame. Free cloth has no artificial wind or tip pin.
support = trimesh.creation.box([.100,.080,.100])
support.apply_translation([.138,0.,0.])
seq, ranges = [], {}
for take in sample["samples"]:
    m = np.array(take["frames"]).reshape(-1,4,4).transpose(0,2,1)
    m[:,:3,:3] *= 10
    seq.extend([m[0]]*45)
    ranges[take["id"]] = [len(seq),len(seq)+len(m)]
    seq.extend(m)
seq.extend([seq[0]]*30)
seq = np.stack(seq)
body = (support.vertices @ seq[:,:3,:3].transpose(0,2,1) + seq[:,None,:3,3]).astype('f')
cloth = (X @ seq[0,:3,:3].T + seq[0,:3,3]).astype('f')
pins = np.arange(4*nr,dtype=np.int32)
anchors = np.tile(support.faces[0],(len(pins),1)).astype(np.int32)
faces = support.faces.astype(np.int32)
if supported:
    # Internal flexible stays. Each guide is driven by the lag of the cuff's
    # free end in world space. Carry its attachment in the same local basis
    # as the knot. The carrier triangles are inside the recessed support.
    tip = grid[-1,nr//2]
    target = seq[:,:3,:3] @ tip + seq[:,:3,3]
    follow = target[0].copy()
    speed = np.zeros(3)
    lag = [np.zeros(3)]
    dt = 1/600
    omega = 26.
    for start, end in zip(target[:-1],target[1:]):
        for k in range(20):
            aim = start + (end-start)*((k+1)/20.)
            speed += ((aim-follow)*omega**2 - 1.6*omega*speed)*dt
            follow += speed*dt
        lag.append(follow-end)
    shift = np.einsum('fi,fij->fj',lag,seq[:,:3,:3])
    axis = (tip-grid[0,nr//2])
    axis /= np.linalg.norm(axis)
    shift -= (shift @ axis)[:,None]*axis
    shift *= np.minimum(1,.018/np.maximum(np.linalg.norm(shift,axis=1),1e-8))[:,None]
    for i in ([8,12,16,18] if "--hem" in sys.argv else [8,12,16]):
        guide = np.array([[.13,-.015,-.012],[.146,-.015,-.012],[.13,.001,-.012]])
        v = guide[None,:,:] + shift[:,None,:]*(i/(nc-1))**1.7
        extra = v @ seq[:,:3,:3].transpose(0,2,1) + seq[:,None,:3,3]
        face = np.arange(3,dtype=np.int32)+body.shape[1]
        body = np.concatenate([body,extra.astype('f')],axis=1)
        faces = np.vstack([faces,face])
        pins = np.r_[pins,np.arange(i*nr+1,(i+1)*nr-1,dtype=np.int32)]
        anchors = np.vstack([anchors,np.tile(face,(nr-2,1))])
a,b,c = body[0,anchors].transpose(1,0,2)
u = (b-a)/np.linalg.norm(b-a,axis=1,keepdims=True)
n = np.cross(u,c-a)
n /= np.linalg.norm(n,axis=1,keepdims=True)
basis = np.stack((u,np.cross(n,u),n),axis=1)
local = np.einsum("ni,nji->nj",cloth[pins]-a,basis)
bary = np.zeros(anchors.shape,'f')
bary[:,0] = 1
np.savez(dst/'garment.npz',cloth_positions=cloth,cloth_velocities=np.zeros_like(cloth),rest=cloth,
    triangles=np.array(tri,np.int32),component_id=np.zeros(len(X),np.int32),cloth_vertex_ids=pins,
    body_vertex_ids=anchors,barycentric=bary,local_offset=local)
np.savez(dst/'body.npz',vertices=body,timestamps=np.arange(len(seq))/30.,
    body_triangles=faces)
np.savez(dst/'pattern.npz',frames=seq,grid=grid)
(dst/'takes.json').write_text(json.dumps(ranges,indent=2))
settings=dict(base_config=str(engine/'config.yaml'),sequence=str(dst.resolve()),
    attachment_stiffness=2200.,
    material=dict(density=.43,tri_ke=70.,tri_ka=90.,edge_ke=bend,friction=.6,cloth_friction=.65),
    physics=dict(dt=1/600,body_contact_radius=.002,body_contact_stiffness=2000.,cloth_contact_radius=.001),
    solver=dict(iterations=15,query_radius=.004,filter_rings=1),save_stride=20,check_stride=20)
(dst/'scarf.yaml').write_text(yaml.safe_dump(settings))
print('cloth nodes',len(X),'triangles',len(tri),'pins',len(pins),'body frames',len(body))
