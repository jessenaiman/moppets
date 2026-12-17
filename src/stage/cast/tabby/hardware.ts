import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {add,join,egg,disc,ring,box,tube,pi,V,finish,type Finishes,type Node,type Coat} from './parts'

// Screw axes are in panel space. Slots rotate with their knurled seats.
function screw(p:Node,m:Finishes,x:number,y:number,z:number,r:number,a:number,side=1){
 const seat=join(p,'Screw_'+p.children.length,x,y,z)
 seat.rotation.z=a
 ring(seat,'Socket',m.dark,0,0,0,r,.76)
 egg(seat,'Crown',m.bronze,0,0,0,r,r,r*.45)
 box(seat,'Slot',m.dark,0,0,side*r*.416,1.6*r,1.05,.52,.18)
}
export function hardware(p:Node,m:Finishes){
 box(p,'Lens recess',m.dark,-111,4,34,7,24,3,1.4)
 disc(p,'Pinhole',m.glass,-111,10,35.5,2.5,.9)
 ring(p,'Home socket',m.bronze,111,5,35,6,1.25)
 disc(p,'Home key',m.dark,111,5,34.8,4.8,1.7)
 egg(p,'Pilot dot',m.metal,111,5,35.8,1.6,1.6,.51)
 const glassEdge=finish('Fracture',0xbaa699,.37,.44),shadow=finish('Crack shadow',0x191514)
 const cracks=[
 [[-91,79],[-82,72],[-78,64],[-63,55],[-44,78]],
 [[-110,24],[-100,32],[-98,44],[-76,49],[-64,55],[-56,43],[-49,40]],
 [[-96,43],[-101,58],[-91,61],[-84,59],[-75,61],[-68,56]],
 [[-101,32],[-92,25],[-87,11],[-90,0],[-83,-12],[-88,-29]],
 [[-64,55],[-55,62],[-32,54],[-19,59],[-3,77]],
 [[-85,12],[-77,19],[-70,16]],[[-86,-11],[-99,-15],[-108,-25]],
 [[-42,80],[-49,68],[-45,60],[-54,53]],[[-33,54],[-30,45],[-19,41]],
 [[-19,59],[-14,52],[-7,49]],[[-78,63],[-83,64],[-87,70]]
 ]
 const flakes:T.BufferGeometry[]=[],lines:T.BufferGeometry[]=[]
 for(const path of cracks){
  for(let j=1;j<path.length;j++){
   const [ax,ay]=path[j-1],[bx,by]=path[j],r=Math.hypot(bx-ax,by-ay)
   const segment=new T.PlaneGeometry(r+.6,.63).rotateZ(Math.atan2(by-ay,bx-ax))
   lines.push(segment.clone().translate((ax+bx)/2,(ay+by)/2,34.57))
   flakes.push(segment.scale(1,.64,1).translate((ax+bx)/2+.34,(ay+by)/2+.29,34.61))
  }
 }
 add(p,'Impact fractures',shadow,mergeGeometries(lines))
 add(p,'Glass edges',glassEdge,mergeGeometries(flakes))
 for(const s of [-1,1])for(const j of [-1,1]){
  screw(p,m,53*s,47*j,-40.38,5.4,s*j*.8+.2,-1)
  screw(p,m,101*s,70*j,-34.1,3.7,s*.61+j*.7,-1)
 }
 for(const s of [-1,1]){
  const bracket=join(p,'Ear bracket '+s,s*91,88,-26);bracket.rotation.z=-s*.46
  box(bracket,'Antenna saddle',m.bronze,0,9,5,24,58,16,3)
  box(bracket,'Swivel strap',m.metal,0,15,-3.2,21,51,4,1.9)
  disc(bracket,'Boss',m.dark,0,29,-6,6,1.1)
  screw(bracket,m,0,29,-7,4.6,s*1.1,-1)
  for(let i=0;i<2;i++){
   const t=i*4
   const material=i?m.bronze:s===1?m.rose:finish('Blue wire',0x293352,.51)
   tube(p,'Twisted ear lead',material,[[s*(87-t),80,-30],[s*(83-t),62,-39],[s*(77-t),43-t,-36],[s*61,34-t,-35],[s*53,29-t,-36]],2,21)
  }
 }
 for(const s of [-1,1])tube(p,'Power return',s<0?m.bronze:m.dark,[[s*15,-42,-39],[s*15,-69,-42],[s*17,-87,-41],[s*21,-98,-29],[s*17,-99,-7]],2.65)
}
export function pin(p:Node,m:Finishes,x:number,y:number,z:number,rot:number){
 const base=join(p,'Safety pin',x,y,z);base.rotation.z=rot
 const wire=finish('Nickel',0xd0b493,.28,.86)
 ring(base,'Coil',wire,0,-14,0,2.9,.86)
 tube(base,'Bow',wire,[[-2.8,-14,0],[-3.6,9,.5],[-1.4,14,.5],[1.7,13.8,.5],[3.4,8,.5]],.98)
 tube(base,'Blade',m.brass,[[2.4,-13,.2],[2.2,0,-2],[2.2,11,0]],.75)
 box(base,'Clasp',m.brass,1.3,11,1,7.2,6,3.2,1.4)
 tube(base,'Loop',m.trim,[[-6,-5,-1],[0,-6,2.4],[7,-4,-1]],1.8)
}
export function joint(p:Node,m:Finishes,r:number,axis:'x'|'z'='z'){
 const hub=join(p,'Knuckle')
 if(axis==='x')hub.rotation.y=pi/2
 disc(hub,'Pivot',m.dark,0,0,0,r*.75,r*1.94)
 for(const s of [-1,1]){
  disc(hub,'Rivet',m.bronze,0,0,s*r*.84,r*.68,r*.33)
  ring(hub,'Bearing',m.brass,0,0,s*r,r*.54,r*.077)
  screw(hub,m,0,0,s*r*1.03,r*.32,s*.73,s)
 }
}

export function matrix(p:Node,m:Finishes){
 const diodes:T.BufferGeometry[]=[]
 for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++){
  const mag=Math.hypot(i,j)
  if(mag>6.8||mag<4.75)continue
  diodes.push(new T.SphereGeometry(1.57,9,6).scale(1,1,.49).translate(i*3.66,j*3.66,0))
 }
 add(p,'Cyan diodes',m.led,mergeGeometries(diodes))
 // The diffuse halo lives on the glass. Every lit diode above is geometry.
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128
 const ctx=canvas.getContext('2d')!,halo=ctx.createRadialGradient(64,64,0,64,64,64)
 for(const [t,a] of [[0,.006],[.31,.07],[.48,.25],[.58,.55],[.72,.16],[1,0]])
  halo.addColorStop(t,'rgba(16,241,178,'+a+')')
 ctx.fillStyle=halo;ctx.fillRect(0,0,128,128)
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
 const light=new T.MeshBasicMaterial({name:'LED diffusion',map,blending:T.AdditiveBlending,depthWrite:false,transparent:true,toneMapped:false})
 const glow=add(p,'Display bloom',light,new T.PlaneGeometry(74,74,22,4),0,0,-.21)
 glow.castShadow=glow.receiveShadow=false
}
export function tail(p:Node,m:Finishes){
 const root=join(p,'RibbonTail',0,244,-56)
 box(root,'Strain relief',m.dark,0,0,-1,51,20,19,4)
 // Drop below the hem before bending away from the back panel.
 const path=new T.CatmullRomCurve3([new V(0,0,0),new V(6,-30,-3),new V(15,-58,-12),new V(48,-86,-47),new V(95,-110,-72),new V(134,-119,-96),new V(160,-101,-112)])
 const point=(t:number)=>path.getPointAt(t)
 const axis=(t:number)=>{
  const tangent=path.getTangentAt(t)
  const b=new V(1,.06,.41*t).normalize()
  return b.addScaledVector(tangent,-tangent.dot(b)).normalize()
 }
 const guide=(u:number,t:number)=>point(t).addScaledVector(axis(t),u)
 const wire:Coat[]=[finish('Pin one',0xb13629),m.cable,finish('Coral',0xcf7660),finish('Gold',0xd4aa52),finish('Mint',0x63877a),finish('Blue',0x5c7286),finish('Violet',0x826782)]
 for(let j=0;j<16;j++){
  const pts=Array.from({length:35},(_,i)=>guide((j-7.5)*2.45,i/34).toArray())
  tube(root,'Conductor '+(j+1),wire[j===0?0:1+Math.floor((j-1)*6/15)],pts,1.34,48,7)
 }
 const mid=join(root,'TailMiddle')
 mid.position.copy(point(.36))
 const end=join(mid,'TailEnd')
 end.position.copy(point(.73)).sub(point(.36))
 const tip=join(end,'RibbonPlug')
 tip.position.copy(point(1)).sub(point(.73))
 const c=path.getTangentAt(1),a=axis(1),b=c.clone().cross(a)
 tip.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(a,b,c))
 box(tip,'IDC connector',m.dark,0,0,7,45,12,21,1.7)
 box(tip,'Retainer',m.bronze,0,0,-2,43,13,4,.85)
 for(let j=0;j<10;j++)for(const row of [-2.3,2.3]){
  box(tip,'Contact well',m.glass,j*4-18,row,17.5,2.8,2.8,.48,.23)
 }
}
