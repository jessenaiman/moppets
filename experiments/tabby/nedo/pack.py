"""Compress a real NeDO rollout to eight signed garment shapes for Three.js."""
import json, sys
from pathlib import Path
import numpy as np

roll = Path(sys.argv[1])
out = np.load(roll / 'rollout.npz',allow_pickle=False)
metrics = [json.loads(s) for s in (roll / 'metrics.jsonl').read_text().splitlines()]
assert json.loads((roll/'result.json').read_text())['status']=='complete'
x=out['positions'].astype('float64')
delta=x-x[0]
assert np.isfinite(x).all() and x.shape[1:]==(22*54,3)
assert np.linalg.norm(delta[:,864:],axis=2).max()<.0001
assert max(row['bad_edge_fraction'] for row in metrics)==0
matrix=delta.reshape(len(x),-1)
u,s,v=np.linalg.svd(matrix,full_matrices=False)
basis=s[:8,None]*v[:8]
# 10 micrometre increments. Weights and signed offsets retain the original scale.
q=np.rint(basis*100000).astype(np.int32)
diff=(matrix-u[:,:8]@(q/100000)).reshape(-1,3)
assert np.sqrt(np.mean(diff**2))<.0005
data={'columns':54,'rows':22,'times':out['times'].round(6).tolist(),
      'basis':q.tolist(),'weights':u[:,:8].round(7).tolist()}
Path(sys.argv[2]).write_text(json.dumps(data,separators=(',',':'))+'\n')
print('RMS per axis (mm)',1000*np.sqrt(np.mean(diff**2)),'peak (mm)',1000*np.linalg.norm(diff,axis=1).max())
