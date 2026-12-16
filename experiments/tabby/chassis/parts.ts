import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
export const V=T.Vector3
export type Node=T.Object3D
export type Coat=T.Material
export const pi=Math.PI
const pivots=new Set(['Chassis','UpperFrame','Bust','Neck','Tablet','CurledEar','UprightEar','EyeL','EyeR','RibbonTail','TailMiddle','TailEnd','RibbonPlug','Button 1','Button 2'])
for(const s of ['L','R'])for(const j of ['Hip','Knee','Foot','Clavicle','Shoulder','UpperRoll','Elbow','ForearmRoll','Wrist','Paw','Thumb'])pivots.add(j+s)
export function join(p:Node,name:string,x=0,y=0,z=0){
 const n=pivots.has(name)?new T.Bone():new T.Group()
 n.name=name;n.position.set(x,y,z);p.add(n);return n
}
export function add(p:Node,name:string,m:Coat,g:T.BufferGeometry,x=0,y=0,z=0){
 const part=new T.Mesh(g,m);part.name=name;part.position.set(x,y,z)
 part.castShadow=part.receiveShadow=true;p.add(part);return part
}
export function egg(p:Node,name:string,m:Coat,x:number,y:number,z:number,w:number,h=w,d=w){
 return add(p,name,m,new T.SphereGeometry(1,36,24).scale(w,h,d),x,y,z)
}
export function box(p:Node,name:string,m:Coat,x:number,y:number,z:number,w:number,h:number,d:number,r:number){
 return add(p,name,m,new RoundedBoxGeometry(w,h,d,3,r),x,y,z)
}
export function disc(p:Node,name:string,m:Coat,x:number,y:number,z:number,r:number,length:number,axis='z'){
 const g=new T.CylinderGeometry(r,r,length,40)
 if(axis==='z')g.rotateX(pi/2)
 if(axis==='x')g.rotateZ(pi/2)
 return add(p,name,m,g,x,y,z)
}
export function ring(p:Node,name:string,m:Coat,x:number,y:number,z:number,r:number,t:number,axis='z'){
 const g=new T.TorusGeometry(r,t,10,44)
 if(axis==='y')g.rotateX(pi/2)
 if(axis==='x')g.rotateY(pi/2)
 return add(p,name,m,g,x,y,z)
}
export function rounded(w:number,h:number,r:number){
 const path=new T.Shape(),dx=w/2-r,dy=h/2-r
 for(let q=0;q<4;q++)for(let j=0;j<=12;j++){
  const a=(q+j/12)*pi/2,x=(q===0||q===3?dx:-dx)+r*Math.cos(a),y=(q<=1?dy:-dy)+r*Math.sin(a)
  if(q+j===0)path.moveTo(x,y);else path.lineTo(x,y)
 }
 path.closePath();return path
}
export function cast(p:Node,name:string,m:Coat,shape:T.Shape,z:number,d:number,r:number){
 const g=new T.ExtrudeGeometry(shape,{depth:d-2*r,bevelThickness:r,bevelSize:r,bevelSegments:5,curveSegments:16})
 g.translate(0,0,-d/2+r)
 return add(p,name,m,g,0,0,z)
}
export function tube(p:Node,name:string,m:Coat,pts:number[][],r:number,N=28,sides=9,loop=false){
 const path=new T.CatmullRomCurve3(pts.map(v=>new V(...v)),loop)
 const geo=new T.TubeGeometry(path,N,r,sides,loop)
 if(!loop){
  const indices=Array.from(geo.index!.array),end=N*(sides+1)
  for(let i=1;i<sides-1;i++)indices.push(0,i+1,i,end,end+i,end+i+1)
  geo.setIndex(indices)
 }
 return add(p,name,m,geo)
}
type Row=[number,number,number,number?,number?]
// Horizontal cross sections: elevation, x and z radii, forward and side offsets.
export function loft(p:Node,name:string,m:Coat,stations:Row[],power=1,shape?:(point:T.Vector3,a:number,v:number)=>void){
 const f=(q:number)=>Math.sign(q)*Math.pow(Math.abs(q),power)
 const N=64,xyz:number[]=[],uv:number[]=[],tri:number[]=[]
 const spine=new T.CatmullRomCurve3(stations.map(([y,x,z])=>new V(y,x,z)),false,'catmullrom',.35)
 const shifts=new T.CatmullRomCurve3(stations.map(([y,,,z=0,x=0])=>new V(x,y,z)),false,'catmullrom',.35)
 const H=(stations.length-1)*3
 for(let j=0;j<=H;j++){
  const v=j/H,s=spine.getPoint(v),shift=shifts.getPoint(v)
  for(let i=0;i<=N;i++){
   const a=2*pi*(i/N-.5)
   const pt=new V(s.y*f(Math.sin(a))+shift.x,s.x,s.z*f(Math.cos(a))+shift.z)
   if(shape)shape(pt,a,v)
   xyz.push(...pt.toArray());uv.push(i/N,v)
   if(j&&i<N){const b=j*(N+1)+i;tri.push(b-N-1,b-N,b,b-N,b+1,b)}
  }
 }
 const last=H*(N+1)
 for(let i=1;i<N-1;i++)tri.push(0,i+1,i,last,last+i,last+i+1)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(tri);g.computeVertexNormals()
 const normals=g.attributes.normal
 for(let a=0;a<=last;a+=N+1){
  const n=new V().fromBufferAttribute(normals,a).add(new V().fromBufferAttribute(normals,a+N)).normalize()
  normals.setXYZ(a,n.x,n.y,n.z);normals.setXYZ(a+N,n.x,n.y,n.z)
 }
 return add(p,name,m,g)
}
export const finish=(name:string,color:number,roughness=.76,metalness=0)=>new T.MeshStandardMaterial({name,color,roughness,metalness})
export function surfaces(){
 return {
  blank:finish('Unpainted shell',0xc3a48c,.84), trim:finish('Joint seats',0x795843),
  bronze:finish('Brushed bronze',0x8e705a,.42,.78), metal:finish('Backplate',0x8d837b,.51,.74),
  brass:finish('Pivot brass',0xba8850,.39,.76),dark:finish('Gasket',0x302928,.57,.21),
  rose:finish('Rose insert',0xb06165),pink:finish('Heart',0xd97083,.48),
  ivory:finish('Muzzle',0xe3c4a5),cable:finish('Cord',0x817971,.76),
  glass:finish('Screen',0x181c1c,.245,.24),
  led:new T.MeshStandardMaterial({name:'Matrix light',color:0x68ffd9,emissive:0x21ffc1,emissiveIntensity:1.55,roughness:.33})
 }
}
export type Finishes=ReturnType<typeof surfaces>
