import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {direct} from './performance'
import {surface} from './finishes'
import {buildBoot} from './boots'
import {dress} from './wardrobe'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {parts, pigments} from './measurements.json'

export const V = T.Vector3
const pi = Math.PI
type Parent = T.Object3D
export function group(p:Parent,name:string,x=0,y=0,z=0){
 const g=new T.Group()
 g.name=name; g.position.set(x,y,z); p.add(g); return g
}
export function createMidgeModel(){
 const root=new T.Group()
 root.name='Midge'
 const n:Record<string,T.Group>={}
 const paints:Record<string,T.MeshStandardMaterial>={}
 for(const [name,[color,r,m]] of Object.entries(pigments)){
  paints[name]=new T.MeshStandardMaterial({name,color:String(color),roughness:+r,metalness:+m})
 }
 for(const [id,c,r] of [
  ['chocolate','#552e20',.51],['thread','#dfa75c',.77],['sole','#292223',.72],
  ['vermilion','#bf3d23',.32],['glint','#fffaf3',.18],['cavity','#281015',.95],['lip','#db6654',.66],
  ['yarn','#cf352b',.89],['yarnShade','#8c171e',.91],['denimEdge','#495776',.75]
 ] as const)paints[id]=new T.MeshStandardMaterial({color:c,roughness:r,name:id})
 paints.glint.emissive.setHex(0xfff9ea)
 surface(paints)
 // Forge's emitted component pivots, in decimetres. Scene units are metres.
 root.scale.setScalar(.1)
 for(const [id,{parent,p}] of Object.entries(parts)){
  n[id]=group(parent?n[parent]:root,id,...p)
 }
 function put(p:Parent,g:T.BufferGeometry,m:string,x=0,y=0,z=0){
  const obj=new T.Mesh(g,paints[m])
  obj.name=p.name+'_'+m+'_'+p.children.length
  obj.position.set(x,y,z)
  obj.castShadow=obj.receiveShadow=true
  obj.userData.explodeWithParent=true
  p.add(obj);return obj
 }
 function egg(p:Parent,m:string,x:number,y:number,z:number,a:number,b=a,c=a){
  return put(p,new T.SphereGeometry(1,36,24).scale(a,b,c),m,x,y,z)
 }
 function box(p:Parent,m:string,x:number,y:number,z:number,w:number,h:number,d:number,r=.04){
  return put(p,new RoundedBoxGeometry(w,h,d,4,r),m,x,y,z)
 }
 function drum(p:Parent,m:string,x:number,y:number,z:number,a:number,b:number,h:number){
  return put(p,new T.CylinderGeometry(a,b,h,48).translate(0,0,0),m,x,y,z)
 }
 function tube(p:Parent,m:string,path:number[][],r:number,steps=24,segments=10){
  return put(p,new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v=>new V(...v))),steps,r,segments),m)
 }
 // Closed ribbons and panels sampled along two parameter axes.
 function panel(p:Parent,m:string,U:number,H:number,point:(u:number,v:number)=>number[],thick:number){
  const pos:number[]=[],uv:number[]=[],ix:number[]=[]
  const side=(U+1)*(H+1)
  for(let j=0;j<=H;j++)for(let i=0;i<=U;i++){
   const u=i/U,v=j/H
   pos.push(...point(u,v));uv.push(u,v)
   const a=j*(U+1)+i,b=a+1,c=a+U+1,d=c+1
   if(i<U&&j<H)ix.push(a,b,c,b,d,c)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(ix);geo.computeVertexNormals()
  const norm=geo.getAttribute('normal')
  for(let i=0;i<side;i++)for(let k=0;k<3;k++)pos.push(pos[3*i+k]-norm.getComponent(i,k)*thick)
  for(let j=ix.length-3;j>=0;j-=3)ix.push(ix[j]+side,ix[j+2]+side,ix[j+1]+side)
  function cap(a:number,b:number){ix.push(a,a+side,b,b,a+side,b+side)}
  for(let i=0;i<U;i++){cap(i,i+1);cap(side-i-1,side-i-2)}
  for(let j=0;j<H;j++){cap((j+1)*(U+1),j*(U+1));cap(j*(U+1)+U,(j+1)*(U+1)+U)}
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.deleteAttribute('normal');geo.setAttribute('uv',new T.Float32BufferAttribute([...uv,...uv],2));geo.setIndex(ix);geo.computeVertexNormals()
  return put(p,geo,m)
 }
 // Profile stations describe height, half width, half depth and toe offset.
 function loft(p:Parent,m:string,profile:number[][],exponent=1){
  const N=48,xyz:number[]=[],uv:number[]=[],indices:number[]=[]
  const f=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),exponent)
  for(const [j,[y,rx,rz,off=0]] of profile.entries())for(let i=0;i<N;i++){
   const a=i*2*pi/N+pi
   xyz.push(rx*f(Math.sin(a)),y,off+rz*f(Math.cos(a)));uv.push(i/N,m==='mint'?y/1.65+.5:j/(profile.length-1))
   const k=j*N+i,l=j*N+(i+1)%N
   if(j)indices.push(k-N,l-N,k,l-N,l,k)
  }
  const end=(profile.length-1)*N
  for(let i=1;i<N-1;i++)indices.push(0,i+1,i,end,end+i,end+i+1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices);g.computeVertexNormals()
  return put(p,g,m)
 }
 function outline(w:number,h:number,r:number,x=0,y=0){
  const q=new T.Shape(),cx=w/2-r,cy=h/2-r
  // One vertex per corner station, including each tangent exactly once.
  for(let j=0;j<4;j++) for(let i=0;i<=12;i++){
   const angle=(j+i/12)*pi/2
   const px=x+(j===0||j===3?cx:-cx)+r*Math.cos(angle)
   const py=y+(j<2?cy:-cy)+r*Math.sin(angle)
   if(!i&&!j)q.moveTo(px,py);else q.lineTo(px,py)
  }
  q.closePath();return q
 }
 function cast(p:Parent,m:string,path:T.Shape,depth:number,bevel:number,z=0){
  const geo=new T.ExtrudeGeometry(path,{depth:depth-2*bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:5,curveSegments:10})
  geo.translate(0,0,bevel-depth/2)
  if(m==='face'||m==='rear'||m==='paper'){
   const uv=geo.getAttribute('uv'),pos=geo.getAttribute('position')
   for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/2.67+.5,pos.getY(i)/1.72+.5)
  }
  return put(p,geo,m,0,0,z)
 }
 function rim(p:Parent,m:string,r:number,t:number,x:number,y:number,z:number,axis='y'){
  const ring=put(p,new T.TorusGeometry(r,t,8,40),m,x,y,z)
  if(axis==='y')ring.rotation.x=pi/2
  if(axis==='x')ring.rotation.y=pi/2
  return ring
 }
 function pin(p:Parent,x:number,y:number,z:number,r:number,angle:number,side=1){
  const bolt=group(p,p.name+'Bolt'+p.children.length,x,y,z)
  bolt.rotation.set(0,side<0?pi:0,angle)
  put(bolt,new T.SphereGeometry(1,16,10).scale(r,r,r*.48),'brass')
  put(bolt,new T.BoxGeometry(r*1.82,r*.205,r*.16),'carbon',0,0,r*.407)
 }
 function lines(p:Parent,m:string,path:number[][],r:number){
  for(let i=1;i<path.length;i++){
   const a=new V(...path[i-1]),b=new V(...path[i]),mid=a.clone().lerp(b,.5)
   const rod=put(p,new T.CylinderGeometry(r,r,a.distanceTo(b)+r*.6,7),m)
   rod.position.copy(mid);rod.quaternion.setFromUnitVectors(new V(0,1,0),b.sub(a).normalize())
  }
 }
 const {chest,shell,back,sensor,ferrule,nose,scarf,tail,vest,scale,pointer,mouth}=n
 const [w,h,d]=parts.shell.d
 cast(shell,'face',outline(w-.205,h-.205,.269),d,.102)
 const housing=outline(w-.272,h-.272,.242)
 cast(back,'petrol',housing,.827,.135,.032)
 const plate=outline(w-.282,h-.282,.259)
 for(let i=-2;i<=2;i++)plate.holes.push(outline(.102,.434,.048,i*.208,.134))
 cast(back,'rear',plate,.082,.011,-.404)
 cast(back,'ink',outline(1.2,.62,.075,0,.14),.017,.004,-.38)
 cast(back,'brass',outline(.677,.245,.044,0,-.443),.057,.019,-.47)
 for(const x of [-.17,.17]){
  lines(back,'ink',[[x-.034,-.516,-.5],[x-.034,-.366,-.5],[x+.053,-.47,-.5],[x-.058,-.47,-.5]],.012)
 }
 rim(back,'ink',.054,.012,0,-.444,-.5,'z').scale.y=1.35
 for(const s of [-1,1]){
  pin(back,.293*s,-.444,-.495,.023,s,-1)
  for(const v of [-1,1]){
   pin(shell,1.034*s,.61*v,.255,.059,s*v*1.39+s*.42)
   pin(back,1.02*s,.59*v,-.45,.062,s*v*.7,-1)
  }
  for(const [r,depth,x,m] of [[.202,.085,1.345,'brass'],[.163,.037,1.403,'carbon'],[.139,.078,1.442,'brass']] as const)
   drum(back,m,s*x,-.046,.168,r,r,depth).rotation.z=pi/2
  rim(back,'brass',.176,.019,1.384*s,-.046,.168,'x')
 }
 cast(shell,'carbon',outline(w-.055,h-.055,.35),.076,.024,-.248)
 drum(ferrule,'carbon',0,.026,0,.606,.652,.193)
 for(let i=0;i<44;i++){
  const a=2*pi*i/44
  const flute=put(ferrule,new T.BoxGeometry(.048,.164,.038),'sole',Math.sin(a)*.637,.023,Math.cos(a)*.637)
  flute.rotation.order='YXZ';flute.rotation.y=a;flute.rotation.x=-.216
 }
 drum(ferrule,'brass',0,.126,0,.574,.593,.055)
 rim(ferrule,'brass',.572,.012,0,.151,0)
 egg(sensor,'opal',0,0,0,.52)
 nose.position.set(0,-.286,.424)
 egg(nose,'vermilion',0,0,0,.145,.135,.148)
 mouth.position.set(0,-.535,.251)
 const smile=new T.Shape()
 smile.moveTo(-.194,.042)
 smile.bezierCurveTo(-.14,-.046,.108,-.079,.19,.057)
 smile.quadraticCurveTo(.22,.067,.198,.018)
 smile.bezierCurveTo(.094,-.16,-.112,-.156,-.204,.015)
 smile.quadraticCurveTo(-.227,.063,-.194,.042)
 cast(mouth,'cavity',smile,.021,.005)
 const tongue=group(mouth,'Tongue',0,-.076,.012)
 egg(tongue,'lip',0,0,0,.081,.021,.004)
 loft(chest,'mint',[[-.82,.84,.57],[-.807,.975,.67],[-.75,1.02,.695],[-.67,1.027,.7],[.59,.78,.548],[.78,.724,.526],[.82,.65,.5]],.86)
 shell.rotation.z=.048
 function seam(a:number,v:number,lift=0){
  const r=1.202-.371*v+.051*Math.cos(5*v+a*3)*(1-v)+lift
  return [r*Math.sin(a),-.75+v*1.49+.036*Math.cos(3*a+.25),(.703*r+.053)*Math.cos(a)]
 }
 const lap=(v:number)=>.548-.047*v
 panel(vest,'indigo',74,15,(u,v)=>seam(lap(v)+u*(2*pi-2*lap(v)),v),.051)
 dress(vest,scarf,tail,paints,seam,lap)
 for(const s of [-1,1]){
  const a=(k:string)=>n[k+(s===1?'':'-right')]
  const eye=a('optics'),pupil=a('pupil'),brow=a('brow')
  eye.position.set(.409*s,.013,.204)
  brow.position.set(.509*s,.546+(s<0?.022:0),.277)
  const optics=group(eye,'Lens'+s,0,0,.024)
  optics.scale.z=.72
  egg(optics,'ivory',0,0,0,.394)
  rim(eye,'chocolate',.393,.033,0,0,.065,'z')
  rim(eye,'brass',.397,.021,0,0,.092,'z')
  rim(eye,'brass',.384,.008,0,0,.104,'z')
  optics.add(pupil);pupil.position.set(0,0,0)
  pupil.rotation.set(-.38,.354,0,'YXZ')
  put(pupil,new T.SphereGeometry(.399,40,12,0,2*pi,0,.372).rotateX(pi/2),'ink')
  egg(pupil,'glint',.034,.06,.393,.021,.022,.012)
  const lids=group(optics,'Lid'+s)
  put(lids,new T.SphereGeometry(.407,40,20,0,2*pi,0,pi/2),'mint')
  rim(lids,'chocolate',.406,.013,0,0,0)
  lids.rotation.x=-1.47
  tube(brow,'chocolate',[[-.18,-.017,0],[0,.019,.009],[.18,-.017,0]],.048)
  for(const x of [-.18,.18])egg(brow,'chocolate',x,-.017,0,.048)
  brow.rotation.z=-s*(s===1?.236:.54)
  const arm=a('conduit'),mitten=a('glove'),leg=a('leg'),boot=a('boot')
  arm.position.set(.823*s,.627,0);arm.rotation.z=s*.682
  egg(arm,'carbon',0,0,0,.183)
  rim(arm,'brass',.151,.021,0,-.091,0)
  mitten.position.set(0,-1.048,.06)
  drum(arm,'carbon',0,-.49,.03,.112,.11,1.105)
  for(let i=0;i<12;i++)rim(arm,'carbon',.11,.036,0,-.105-i*.075,.03)
  drum(mitten,'brass',0,.02,0,.166,.18,.19)
  for(const j of [-1,1])rim(mitten,'brass',.175-.007*j,.015,0,.02+.082*j,0)
  for(let j=0;j<8;j++){
   const t=j*pi/4
   put(mitten,new T.SphereGeometry(.012,8,6),'chocolate',.173*Math.sin(t),.02,.173*Math.cos(t))
  }
  tube(mitten,'thread',[[s*.106,-.122,.067],[s*.185,-.283,.11],[s*.144,-.532,.083],[0,-.649,.018],[-s*.151,-.54,.072],[-s*.207,-.36,.072],[-s*.134,-.118,.081]],.009,32,6)
  egg(mitten,'ochre',0,-.318,0,.23,.336,.19)
  egg(mitten,'ochre',s*.195,-.216,.08,.114,.16,.11).rotation.z=.5*s
  leg.position.y=-.65
  leg.rotation.z=.19*s
  drum(leg,'carbon',0,-.35,0,.164,.16,.68)
  for(let i=0;i<8;i++)rim(leg,'carbon',.167,.033,0,-.17-i*.069,0)
  root.attach(boot)
  boot.position.set(.679*s,.51,.125);boot.rotation.set(0,.19*s,0)
  buildBoot(boot,s,paints)
 }
 scale.position.set(0,-.056,.729)
 const arch=(r:number)=>{const path=new T.Shape()
  path.moveTo(-r,-.31);path.lineTo(r,-.31);path.lineTo(r,-.172)
  path.bezierCurveTo(r,.51,-r,.51,-r,-.172);path.closePath();return path}
 cast(scale,'brass',arch(.524),.208,.025,-.075)
 cast(scale,'paper',arch(.518),.069,.012,.003)
 pointer.position.set(0,-.264,.068)
 box(pointer,'vermilion',0,.244,0,.026,.494,.021,.008);pointer.rotation.z=-.62
 for(let i=-16;i<=16;i++){
  const a=i*.054, l=i%4===0?.108:i%2===0?.064:.034
  const t=put(scale,new T.BoxGeometry(i%4===0?.009:.005,l,.008),'carbon',Math.sin(a)*(.411+l/2),Math.cos(a)*(.411+l/2)-.264,.043)
  t.rotation.z=-a
 }
 tube(scale,'carbon',Array.from({length:29},(_,i)=>[.43*Math.sin((i-14)*.061),-.264+.43*Math.cos((i-14)*.061),.045]),.004,34,6)
 for(const s of [-1,1])pin(scale,s*.426,-.224,.046,.045,s*1.1)
 pin(scale,0,-.264,.089,.068,-.7)
 const colliders:Record<string,number[]>={},sockets:Record<string,T.Object3D>={}
 for(const [id,data] of Object.entries(parts)){
  colliders[id]=data.d;sockets[id]=n[id]
 }
 // A picking group owns its integral relief. Its animated parent stays free
 // when the inspector offsets the assembly for an exploded view.
 const controls=direct(root,n)
 const owners=new Set<T.Object3D>([...Object.values(n),...controls.actuators])
 const batches=new Map<T.Object3D,T.Mesh[]>()
 const pieces:T.Mesh[]=[]
 root.traverse(o=>{if(o instanceof T.Mesh)pieces.push(o)})
 for(const mesh of pieces){
  let owner=mesh.parent!
  while(!owners.has(owner)&&owner.parent)owner=owner.parent
  if(!batches.has(owner))batches.set(owner,[])
  batches.get(owner)!.push(mesh)
 }
 for(const [part,meshes] of batches){
  const packet=group(part,part.name.replace(/-right$/, " · R").replace(/^[a-z]/,c=>c.toUpperCase())+" assembly")
  const repetitions=new Map<string,T.Mesh[]>()
  for(const mesh of meshes){
   packet.attach(mesh)
   mesh.userData.relief=mesh.name
   mesh.name='';mesh.userData.explodeWithParent=false
   // Only batch disjoint repeated hardware. Preserve the visual joint as a pickable part.
   const type=mesh.geometry.type,material=(mesh.material as T.Material).name
   const key=type+'_'+material
   if((type==='TorusGeometry'&&(part.name.startsWith('conduit')||part.name.startsWith('leg')))||
      (type==='BoxGeometry'&&(part===ferrule||part===scale))||
      (type==='SphereGeometry'&&part.name.startsWith('glove')&&material==='chocolate')){
    if(!repetitions.has(key))repetitions.set(key,[])
    repetitions.get(key)!.push(mesh)
   }
  }
  for(const [key,list] of repetitions){
   const baked=list.map(mesh=>{mesh.updateMatrix();return mesh.geometry.clone().applyMatrix4(mesh.matrix)})
   const unit=new T.Mesh(mergeGeometries(baked),list[0].material)
   unit.castShadow=unit.receiveShadow=true
   unit.userData.relief=part.name+'_'+key
   for(const mesh of list){mesh.removeFromParent();mesh.geometry.dispose()}
   for(const g of baked)g.dispose()
   packet.add(unit)
  }
  batches.set(part,packet.children as T.Mesh[])
 }
 Object.defineProperty(root.userData,'sculptRuntime',{value:{nodes:n,colliders,sockets,...controls,batches}})
 return root
}
