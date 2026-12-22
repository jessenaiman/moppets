"""Extract garment-local motion, pin the seam exactly and encode the take as Three morph weights."""
import hashlib, json, sys
from pathlib import Path
import numpy as np
import yaml
from scipy.ndimage import gaussian_filter1d

folder = Path(sys.argv[1])
out = folder/'out'
plan = yaml.safe_load((folder/'scarf.yaml').read_text())
result = json.loads((out/'result.json').read_text())
checks = [json.loads(line) for line in (out/'metrics.jsonl').read_text().splitlines()]
assert result['status']=='complete' and max(m['bad_edge_fraction'] for m in checks)==0
p = np.load(folder/'pattern.npz')
frames, grid = p['frames'],p['grid']
nc,nr = grid.shape[:2]
ranges = json.loads((folder/'takes.json').read_text())
X = np.load(out/'rollout.npz')['positions']
assert len(X)==len(frames) and np.isfinite(X).all()
local = ((X-frames[:,None,:3,3])@frames[:,:3,:3]).reshape(-1,nc,nr,3)
settled = local[40:45].mean(axis=0)
metrics = dict(bend=plan['material']['edge_ke'], steps=result['steps'], checks=len(checks),
    carrierDepthMm=max(m['body_max_depth_mm'] for m in checks),
    worstEdgeRatio=max(m['edge_max'] for m in checks),badEdgeFraction=max(m['bad_edge_fraction'] for m in checks),
    restDropMm=1000*(grid[-1,nr//2,1]-settled[-1,nr//2,1]),
    sha256=hashlib.sha256((out/'rollout.npz').read_bytes()).hexdigest(),takes={})
# Preserve the authored curled rest silhouette; transfer *changes* from equilibrium.
# Smooth residual solver buzz over a fraction of a second, then taper at the seam and cuts.
parts=[]
for name,(a,b) in ranges.items():
    d = local[a:b]-settled
    raw = np.linalg.norm(d[:,-1,nr//2],axis=-1)
    d = gaussian_filter1d(d,1.35,axis=0,mode='nearest')
    d[:,:4]=0
    u=np.clip(np.minimum(np.arange(b-a),np.arange(b-a)[::-1])/6,0,1)
    d *= (u**2*(3-2*u))[:,None,None,None]
    tip = d[:,-1,nr//2]
    stats = dict(rawPeakMm=raw.max()*1000, filteredPeakMm=np.linalg.norm(tip,axis=-1).max()*1000,
        maxStepMm=np.linalg.norm(np.diff(tip,axis=0),axis=-1).max()*1000,
        endGapMm=np.linalg.norm(d[0]-d[-1],axis=-1).max()*1000)
    metrics['takes'][name]=stats
    parts.append(d)
    print(name, *(round(x,3) for x in stats.values()))
print('rest drop mm',metrics['restDropMm'],'worst edge ratio',metrics['worstEdgeRatio'])
if len(sys.argv)>2:
    # PCA preserves local variation in the cloth. Each target is scaled to peak weight 1.
    D = np.concatenate(parts).reshape(-1,nc*nr*3)
    L,S,R=np.linalg.svd(D,full_matrices=False)
    count=8
    amplitude=np.abs(L[:,:count]).max(axis=0)
    modes=R[:count]*(S[:count]*amplitude)[:,None]
    # Store each displacement in micrometres, convert to dm when creating the mesh.
    basis=np.rint(modes*1e6).astype(int)
    weights=np.round(L[:,:count]/amplitude,5)
    err=np.linalg.norm((D-weights@basis*1e-6).reshape(-1,3),axis=1)
    metrics.update(maxErrorMm=float(err.max()*1000),rmsErrorMm=float(np.sqrt((err**2).mean())*1000))
    print('peak/rms compression error mm',metrics['maxErrorMm'],metrics['rmsErrorMm'])
    chunks=np.split(weights,np.cumsum([len(d) for d in parts])[:-1])
    assert all(np.all(v[[0,-1]]==0) for v in chunks)
    motion=dict(cols=nc,rows=nr,basis=basis.tolist(),weights={n:v.ravel().tolist() for n,v in zip(ranges,chunks)})
    Path(sys.argv[2]).write_text(json.dumps(motion,separators=(',',':'))+'\n')
(folder/'motion-checks.json').write_text(json.dumps(metrics,indent=2)+'\n')
