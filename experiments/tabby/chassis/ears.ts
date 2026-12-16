import * as T from 'three'
import {pi,V,add,egg,join,loft,tube,type Node,type Finishes} from './parts'
import {pin} from './hardware'

export function earShape(head:Node,m:Finishes,s:number){
 const upright=s===1
 const ear=join(head,upright?'UprightEar':'CurledEar',s*92,75,-8)
 if(upright){
  loft(ear,'Upright wing',m.blank,[[0,18,9,0,-3],[19,33,16,0,6],[47,35,15,-1,22],[82,27,13,-4,33],[110,18,10,-7,41],[135,7,6,-9,47],[139,2,2,-10,48]])
 }else{
  loft(ear,'Folded wing',m.blank,[[0,17,9,0,3],[23,34,15,0,-7],[55,33,14,-1,-18],[76,24,12,3,-26],[80,14,7,5,-27]])
 }
 const sides=upright?
  [[[ -20,20,12],[3,62,12],[22,96,7],[44,128,-3]],[[21,4,10],[51,49,7],[53,99,2],[48,128,-4]]]:
  [[[-16,3,9],[-36,25,12],[-42,41,12],[-41,62,13],[-33,72,12]],[[20,5,12],[7,43,12],[-6,61,14],[-26,73,14]]]
 const [l,r]=sides.map(pts=>new T.CatmullRomCurve3(pts.map(v=>new V(...v))))
 const verts:number[]=[],uv:number[]=[],indices:number[]=[]
 for(let i=0;i<=22;i++)for(let j=0;j<=10;j++){
  const t=i/22,u=j/10,v=l.getPoint(t).lerp(r.getPoint(t),u)
  v.z+=(upright?9.8:5.5)*Math.sin(pi*u)*(1-t*t)+1.8
  verts.push(...v.toArray());uv.push(u,t)
  const k=i*11+j
  if(i>0&&j<10)indices.push(k-11,k-10,k,k-10,k+1,k)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals()
 add(ear,'Ear inset',m.rose,g)
 const rimpoints=[...sides[0],...sides[1].slice().reverse()]
 const curve=new T.CatmullRomCurve3(rimpoints.map(([x,y,z])=>new V(x,y,z+2)))
 // One continuous swept surface. Adjacent colours share the same
 // circumference, including the end of the curl.
 function binding(path:T.CatmullRomCurve3,r:number,bands:number){
  const g=new T.TubeGeometry(path,bands*16,r,16)
  const runs:number[][]=[[],[]],idx=g.index!
  for(let a=0;a<idx.count;a++)runs[(Math.floor(a/(16*6))+2)%16<11?0:1].push(idx.getX(a))
  runs.forEach((ids,i)=>add(ear,'Tabby binding',i?m.trim:m.blank,g.clone().setIndex(ids)))
  g.dispose()
 }
 binding(curve,6.65,upright?13:8)
 if(!upright){
  const path=new T.CatmullRomCurve3([[-3,60,13],[-18,76,15],[-38,81,18],[-57,72,24],[-69,52,31]].map(v=>new V(...v)))
  binding(path,12.65,4)
  egg(ear,'Curl end',m.blank,-69,52,31,12.65)
  egg(ear,'Fold root',m.blank,-3,60,13,12.65)
 }
 // A soft, rolled hem at the point where the ear enters the casing.
 const edge=upright?[[ -19,18,13],[0,19,20],[19,16,17],[28,12,12]]:
  [[-32,15,13],[-19,19,17],[1,19,18],[18,19,14]]
 tube(ear,'Ear hem',m.trim,edge,2.7)
 const hem=new T.CatmullRomCurve3(edge.map(v=>new V(...v)))
 for(let i=0;i<8;i++){
  const p=hem.getPointAt((i+.5)/8)
  tube(ear,'Ear hem stitches',m.blank,[[p.x-1,p.y-2,p.z+2],[p.x,p.y,p.z+3],[p.x+.3,p.y+2,p.z+2]],.67,5,5)
 }
 pin(ear,m,upright?34:-20,upright?80:44,20,upright?-.38:.29)
}
