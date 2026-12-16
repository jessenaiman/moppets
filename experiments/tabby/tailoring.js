import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {measure} from './surface.js'
import {randomSource,wardrobeMaterials} from './textiles.js'

const pi=Math.PI,V=T.Vector3,lerp=T.MathUtils.lerp
export function tailor(tabby){
 const mesh=tabby.getObjectByProperty('isSkinnedMesh',true)
 mesh.updateWorldMatrix(true,false)
 const castGeometry=mesh.geometry
 // A reconstruction spur projects through the lower button. Seat it behind
 // the new placket on the study copy only. Original always uses the source.
 const fittedGeometry=castGeometry.clone(),pos=fittedGeometry.attributes.position
 const inv=mesh.matrixWorld.clone().invert()
 for(let i=0;i<pos.count;i++){
  const p=new V().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)
  const x=p.x*1000+280,y=730-p.y*1000
  if(x>164&&x<194&&y>384&&y<434&&p.z>.077){
   p.z=.073+(p.z-.077)*.02
   p.applyMatrix4(inv);pos.setXYZ(i,p.x,p.y,p.z)
  }
 }
 mesh.geometry=fittedGeometry
 const {front,back,bind}=measure(mesh)
 const {cloth,settings,refresh}=wardrobeMaterials()
 const pieces=[],patches=[],threadParts=[[],[]],shadowParts=[[],[]]
 const rnd=randomSource(321)
 const thread=new T.MeshStandardMaterial({name:'Honey cotton',color:0xc39161,roughness:.86})
 const seam=new T.MeshStandardMaterial({name:'Seam shadow',color:0x513025,roughness:1})
 const button=new T.MeshStandardMaterial({name:'Tagua button',color:0x955d34,roughness:.48})
 const edge=new T.MeshStandardMaterial({name:'Turned lip',color:0xc3935a,roughness:.49})
 function add(name,g,m,rear=false){
  const piece=bind(name,g,m,rear);pieces.push(piece);return piece
 }
 function cord(points,r,steps=12,segments=7){
  return new T.TubeGeometry(new T.CatmullRomCurve3(points),steps,r,segments)
 }
 function stitch(path,count,rear=false,r=.7){
  const threadSet=threadParts[+rear]
  for(let i=0;i<count;i++){
   const u=(i+.08+.055*rnd())/count,v=(i+.8+.12*rnd())/count
   const a=path(u),b=path(v),mid=path((u+v)*.5)
   const dir=rear?-1:1
   a.z-=.75*dir;b.z-=.75*dir;mid.z+=.66*dir
   mid.x+=(rnd()-.5)*.5;mid.y+=(rnd()-.5)*.36
   threadSet.push(cord([a,mid,b],r*(.88+.24*rnd()),5,6))
  }
 }
 // corners clockwise from upper left in the measured front or rear image
 function patch(name,fabric,corners,options={}){
  const {lift=2,thickness=2.25,sewn='tblr',rear=false,pocket=false,smooth=false}=options
  const [a,b,c,d]=corners
  const metric=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])
  const width=(metric(a,b)+metric(d,c))/2,height=(metric(a,d)+metric(b,c))/2
  const U=Math.ceil(width/2.1),H=Math.ceil(height/2.1)
  const get=rear?back:front,sign=rear?-1:1
  const verts=[],uv=[],index=[]
  const phase=rnd()*9
  function at(u,v){
   let x=lerp(lerp(a[0],b[0],u),lerp(d[0],c[0],u),v)
   let y=lerp(lerp(a[1],b[1],u),lerp(d[1],c[1],u),v)
   x+=.55*Math.sin(v*10+phase)+.27*Math.sin(30*v+phase)
   y+=.45*Math.sin(13*u+phase)+.33*Math.sin(21*u)
   const p=get(x,y)
   if(name==='Olive insert'||name==='Sash'){
    const midpoint=get(217,y)
    p.z=Math.min(p.z,midpoint.z+.3)
   }
   if(smooth){
    let z=0
    for(const t of [-6,-3,0,3,6])z+=get(x+t,y).z
    p.z=lerp(p.z,z/5,.45)
   }
   const bulge=pocket?Math.sin(pi*u)*(1.7+1.9*(1-v)**6):0
   const ripple=.27*Math.sin(u*14+v*5+phase)+.23*Math.sin(6*v-8*u)
   p.z+=sign*(lift+bulge+ripple)
   return p
  }
  const n=(U+1)*(H+1)
  for(let j=0;j<=H;j++)for(let i=0;i<=U;i++){
   const u=i/U,v=j/H,p=at(u,v)
   verts.push(...p.toArray());uv.push(u*width/100,v*height/100)
   if(i<U&&j<H){
    const k=j*(U+1)+i,l=k+U+1
    index.push(k,l,k+1,k+1,l,l+1)
   }
  }
  for(let i=0;i<n;i++)verts.push(verts[3*i],verts[3*i+1],verts[3*i+2]-sign*thickness)
  for(let i=index.length-3;i>=0;i-=3)index.push(n+index[i],n+index[i+2],n+index[i+1])
  function close(a,b){index.push(a,a+n,b,b,a+n,b+n)}
  for(let i=0;i<U;i++){close(i+1,i);close(n-2-i,n-1-i)}
  for(let i=0;i<H;i++){close(i*(U+1),(i+1)*(U+1));close((i+1)*(U+1)+U,i*(U+1)+U)}
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  g.setAttribute('uv',new T.Float32BufferAttribute([...uv,...uv],2))
  g.setIndex(index);g.computeVertexNormals()
  const p=add(name,g,cloth[fabric],rear)
  p.userData.panel=fabric;patches.push(p)
  const xPad=Math.min(.22,3.6/width),yPad=Math.min(.22,3.6/height)
  for(const which of sewn){
   const horizontal=which==='t'||which==='b'
   const path=t=>horizontal?at(lerp(xPad,1-xPad,t),which==='t'?yPad:1-yPad):at(which==='l'?xPad:1-xPad,lerp(yPad,1-yPad,t))
   stitch(path,Math.max(2,Math.round(((horizontal?width:height)-6)/6.1)),rear,.69)
  }
  if(pocket){
   const rim=cord(Array.from({length:24},(_,i)=>at(i/23,.01)),1.52,30,8)
   add(name+' binding',rim,cloth[fabric],rear)
   shadowParts[+rear].push(cord(Array.from({length:21},(_,i)=>{const p=at(i/20,.01);p.z-=sign*2.1;return p}),1.56,23))
  }
 }
 patch('Rose front','rose',[[106,312],[177,293],[154,450],[83,448]],{sewn:'t'})
 patch('Slate front','slate',[[245,338],[313,340],[321,440],[255,443]],{sewn:'t'})
 patch('Mustard shoulder','gold',[[243,282],[304,257],[313,338],[244,339]],{sewn:'tbl'})
 patch('Olive insert','olive',[[208,266],[231,251],[231,372],[197,388]],{sewn:'b'})
 patch('Sash','gold',[[198,389],[232,373],[237,420],[192,431]],{sewn:'tb'})
 patch('Rose pocket','rose',[[94,365],[162,367],[152,449],[82,445]],{lift:4.6,thickness:4.8,pocket:true})
 patch('Denim pocket','slate',[[254,372],[313,368],[322,440],[259,441]],{lift:4.8,thickness:5.1,pocket:true})
 patch('Button stand','fawn',[[176,300],[207,313],[182,473],[151,471]],{lift:3.65,thickness:4.1,sewn:'lr',smooth:true})
 patch('Rose collar','rose',[[183,220],[224,220],[205,262],[200,265]],{sewn:'r',lift:2.5,thickness:3})
 patch('Folded lapel','cream',[[149,263],[177,222],[208,309],[195,298]],{lift:3.25,thickness:4,sewn:'tl'})
 patch('Left collar','slate',[[110,205],[175,217],[151,244],[120,253]],{sewn:'bl',lift:2.4,thickness:3})
 patch('Right collar','slate',[[244,219],[299,208],[305,227],[235,280]],{sewn:'b',lift:2.5,thickness:3})
 patch('Lower binding','fawn',[[80,451],[154,455],[151,471],[72,467]],{sewn:'b'})
 patch('Opposite binding','fawn',[[245,451],[324,447],[333,465],[244,472]],{sewn:'b'})
 // Rear pattern is asymmetric. Leave the ribbon opening and its attachment clear.
 patch('Rose shoulder','rose',[[107,219],[195,202],[198,277],[109,266]],{rear:true,sewn:'br'})
 patch('Denim shoulder','slate',[[198,201],[285,204],[283,303],[198,278]],{rear:true,sewn:'br'})
 patch('Mustard back','gold',[[107,269],[170,278],[155,350],[94,341]],{rear:true,sewn:'bl'})
 patch('Olive back','olive',[[170,279],[235,294],[227,380],[149,397]],{rear:true,sewn:'lrb'})
 patch('Rose back','rose',[[232,296],[284,308],[317,458],[212,465]],{rear:true,sewn:'lb'})
 patch('Back pocket','slate',[[97,365],[153,366],[144,439],[87,437]],{rear:true,pocket:true,lift:3,thickness:3.7})

 for(const [id,x,y] of [[1,186,326],[2,176,401]]){
  const p=front(x,y)
  // Four recessed holes and the cross-thread on a rolled rim.
  const face=new T.Shape()
  face.absarc(0,0,10,0,2*pi,false)
  for(const a of [-1,1])for(const b of [-1,1]){
   const hole=new T.Path()
   hole.absarc(a*2.5,b*2.5,1.29,0,2*pi,true);face.holes.push(hole)
  }
  const rz=id===1?.26:-.17
  const g=new T.ExtrudeGeometry(face,{depth:2.4,bevelThickness:.45,bevelSize:.36,bevelSegments:3,curveSegments:18})
  const z=p.z+6.7
  const place=(geo,dz)=>geo.rotateZ(rz).translate(p.x,p.y,z+dz)
  add('Button '+id,place(g,0),button)
  add('Button '+id+' rim',place(new T.TorusGeometry(9.4,1.05,9,42),2.73),edge)
  add('Button '+id+' shank',place(new T.CylinderGeometry(9.3,9.6,4.9,32).rotateX(pi/2),-2.43),seam)
  for(const dy of [-2.5,2.5])threadParts[0].push(place(cord([[-2.5,dy,1.5],[0,dy,3.5],[2.5,dy,1.5]].map(q=>new V(...q)),.59,10),0))
 }
 for(const side of [0,1])for(const [table,mat,label] of [[threadParts,thread,'Stitches'],[shadowParts,seam,'Pocket lining']]){
  const source=table[side]
  if(source.length){
   add(label+(side?' rear':' front'),mergeGeometries(source),mat,!!side)
   source.forEach(g=>g.dispose())
  }
 }
 function fitted(value){
  mesh.geometry=value?fittedGeometry:castGeometry
  for(const p of pieces)p.visible=value
 }
 return {pieces,patches,settings,refresh,cloth,fitted}
}
