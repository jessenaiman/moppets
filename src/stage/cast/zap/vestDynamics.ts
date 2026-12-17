import * as T from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';

// Sampled from the 2nd loop of Zap's NeDO solve. Body transforms are removed in bake.py.
const rows=26, cols=10, stride=2*rows*cols*3;
const takes=new Map<string,Int16Array>();
const files=[
  ['show',new URL('./samples/vest-motion.bin',import.meta.url),241],
  ['cloth',new URL('./samples/vest-lift.bin',import.meta.url),169],
  ['wave',new URL('./samples/vest-wave.bin',import.meta.url),121],
  ['press',new URL('./samples/vest-press.bin',import.meta.url),121],
  ['hands',new URL('./samples/vest-hands.bin',import.meta.url),181],
] as const;
export async function loadDrape() {
  await Promise.all(files.map(async ([id,url,count])=>{
    if(takes.has(id))return;
    const response=await fetch(url);
    if(!response.ok)throw Error('NeDO vest data unavailable for '+id);
    const data=new Int16Array(await response.arrayBuffer());
    if(data.length!==count*stride)throw Error('NeDO sample count mismatch for '+id);
    takes.set(id,data);
  }));
}
const clamp=(x:number)=>T.MathUtils.clamp(x,0,1);
// Locate a sewn point on the same garment pattern used by prepare.py.
function coord(x:number,y:number){
  const side=x>0?1:0;x=Math.abs(x);
  let v=clamp((y-.121)/.193),u=0;
  for(let n=0;n<3;n++){
    u=clamp((x-.101+.010*v)/(.067-.015*v));
    v=clamp((y-.121-.010*u)/(.193-.010*u));
  }
  u*=cols-1; v*=rows-1;
  const i=Math.min(cols-2,Math.floor(u)),j=Math.min(rows-2,Math.floor(v));
  return {a:((side*rows+j)*cols+i)*3,u:u-i,v:v-j};
}
export function bindFrontPanels(pieces:T.Mesh[]){
  const bindings=pieces.filter(m=>/^(Open vest|Whip stitch|Hem |Patch |Repair )/.test(m.name)).map(mesh=>{
    if(mesh.name.startsWith('Open vest')){
      const fine=new TessellateModifier(.012,9).modify(mesh.geometry);
      mesh.geometry=fine;
    }
    const pos=mesh.geometry.getAttribute('position') as T.BufferAttribute;
    const base=pos.clone(),point=new T.Vector3();
    const samples=Array.from({length:pos.count},(_,i)=>{
      point.fromBufferAttribute(pos,i).applyQuaternion(mesh.quaternion).add(mesh.position);
      return coord(point.x,point.y);
    });
    return {mesh,base,pos,samples,inverse:mesh.quaternion.clone().invert()};
  });
  const frame=new Float32Array(stride),delta=new T.Vector3();
  let previous=-1,lastTake='';
  return (take:string,seconds:number)=>{
    const motion=takes.get(take);
    if(lastTake===take && (previous===seconds||!motion))return !!motion;
    lastTake=take;
    if(!motion)frame.fill(0);
    else {
      const last=motion.length/stride-1;
      const phase=(seconds*30)%last,k=Math.floor(phase),lerp=phase-k;
      // Close the measured sub-frame residual over the last four samples.
      const closure=T.MathUtils.smoothstep(phase,last-4,last);
      for(let i=0;i<stride;i++){
        frame[i]=((1-lerp)*motion[k*stride+i]+lerp*motion[(k+1)*stride+i]
          +closure*(motion[i]-motion[last*stride+i]))*.00001;
      }
    }
    for(const {mesh,pos,base,samples,inverse} of bindings){
      for(let i=0;i<pos.count;i++){
        const {a,u,v}=samples[i];
        const b=a+cols*3;
        for(let c=0;c<3;c++){
          const lower=frame[a+c]*(1-u)+frame[a+3+c]*u;
          const upper=frame[b+c]*(1-u)+frame[b+3+c]*u;
          delta.setComponent(c,lower*(1-v)+upper*v);
        }
        delta.applyQuaternion(inverse);
        pos.setXYZ(i,base.getX(i)+delta.x,base.getY(i)+delta.y,base.getZ(i)+delta.z);
      }
      pos.needsUpdate=true;
      if(mesh.name.startsWith('Open vest'))mesh.geometry.computeVertexNormals();
    }
    previous=seconds;
    return !!motion;
  };
}
