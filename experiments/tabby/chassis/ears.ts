import * as T from 'three'
import {pi,V,add,egg,join,loft,tube,type Node,type Finishes} from './parts'
import {pin} from './hardware'

export function earShape(head:Node,m:Finishes,s:number){
 const upright=s===1
 const ear=join(head,upright?'UprightEar':'CurledEar',s*92,75,-8)
 if(upright){
  loft(ear,'Upright wing',m.blank,[[0,24,9],[19,37,16,0,9],[47,35,15,-1,22],[82,27,13,-4,33],[110,18,10,-7,41],[135,7,6,-9,47],[139,2,2,-10,48]])
 }else{
  loft(ear,'Folded wing',m.blank,[[0,23,9],[23,35,15,0,-7],[55,33,14,-1,-18],[76,24,12,3,-26],[80,14,7,5,-27]])
 }
 const sides=upright?
  [[[ -20,20,12],[3,62,12],[22,96,7],[44,128,-3]],[[32,11,10],[51,49,7],[53,99,2],[48,128,-4]]]:
  [[[-37,14,11],[-42,41,12],[-41,62,13],[-33,72,12]],[[19,19,12],[7,43,12],[-6,61,14],[-26,73,14]]]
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
 tube(ear,'Rounded piping',m.trim,curve.getPoints(64).map(v=>v.toArray()),6.6,80,12)
 for(let i=0;i<(upright?13:8);i++){
  const count=upright?13:8
  tube(ear,'Tabby band',m.blank,[0,.27,.57].map(q=>curve.getPointAt((i+q)/count).toArray()),6.85,7,12)
 }
 if(!upright){
  const path=new T.CatmullRomCurve3([[-3,57,11],[-16,75,11],[-38,80,15],[-58,69,22],[-69,48,28]].map(v=>new V(...v)))
  tube(ear,'Curled tip',m.trim,path.getPoints(32).map(v=>v.toArray()),12.5)
  for(let i=0;i<5;i++)tube(ear,'Fold stripe',m.blank,[0,.3,.59].map(t=>path.getPointAt((i+t)/5).toArray()),12.8,12,14)
  egg(ear,'Curl end',m.blank,-69,48,28,12.5)
 }
 pin(ear,m,upright?32:-20,upright?76:43,upright?14:20,upright?-.38:.29)
}
