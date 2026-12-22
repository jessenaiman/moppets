"""Reduce the second physical cycle in cabinet-local metres, preserving per-vertex deltas."""
import sys,json,hashlib
from pathlib import Path
import numpy as np

seq=Path(sys.argv[1])
target=Path(sys.argv[2])
out=seq/'out'
result=json.loads((out/'result.json').read_text())
metrics=[json.loads(row) for row in (out/'metrics.jsonl').read_text().splitlines()]
assert result['status']=='complete' and all(m['bad_edge_fraction']==0 for m in metrics)
a=np.load(seq/'pattern.npz')
frames=a['frames']
raw=np.load(out/'rollout.npz')
X=raw['positions'][-len(frames):]
assert np.isfinite(X).all() and len(frames)==len(X) and len(frames)>1
# Undo the measured cabinet motion once. Retain only the solver's relative movement.
v=(X-frames[:,None,:3,3]) @ frames[:,:3,:3]
garment=np.load(seq/'garment.npz')
delta=v-(garment['rest']-frames[0,:3,3])
# Ten micrometre quantization. Store every simulated pose, including fast folds.
q=np.rint(delta*1e5)
assert np.max(np.abs(q))<32767
q=q.astype('<i2')
err=np.linalg.norm(delta-q/1e5,axis=-1)
r,c=int(a['rows']),int(a['cols'])
report=dict(steps=result['steps'],anchors=int(len(garment['cloth_vertex_ids'])),
            frames=len(X),vertices=X.shape[1],weight_kg_m2=.38,
            peakDisplacementMm=float(np.linalg.norm(delta,axis=-1).max()*1000),
            hemTravelMm=(np.ptp(delta[:,[0,r*c],2],axis=0)*1000).tolist(),
            sideSeamMotionMm=float(np.linalg.norm(delta[:,[c-1, r*c+c-1]],axis=-1).max()*1000),
            loopGapMm=float(np.linalg.norm(v[-1]-v[0],axis=-1).max()*1000),
            maxCompressionErrorMm=float(err.max()*1000),badEdgeFraction=max(m['bad_edge_fraction'] for m in metrics),
            maxDepthMm=max(m['body_max_depth_mm'] for m in metrics),
            rolloutSHA256=hashlib.sha256((out/'rollout.npz').read_bytes()).hexdigest())
assert report['maxCompressionErrorMm']<1
(seq/'metrics.json').write_text(json.dumps(report,indent=2))
target.write_bytes(q.tobytes())
print(report)
