import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {wardrobeMaterials,randomSource} from './textiles.js'
import {unit} from './chassis/createTabbyModel.ts'
import {add,join,ring,disc,egg} from './chassis/parts.ts'

const {sin,cos,PI,abs}=Math
const lerp=T.MathUtils.lerp, V=T.Vector3

// Cutting patterns expand on a tapered elliptical form. They are not taken
// from the surface of another model. The opening is centred on positive Z.
export function makeCoat(body){
 const root=new T.Group()
 root.name='Patchwork coat'
 const fitted=Boolean(body)
 const layers=[root]
 if(fitted)body.getObjectByName('Bust').add(root)
 else root.scale.setScalar(unit)
 let carrier=root
 function mount(joint,name){
  carrier=join(body.getObjectByName(joint),name)
  layers.push(carrier)
  return carrier
 }
 const {cloth,settings,refresh}=wardrobeMaterials()
 const stitch=new T.MeshStandardMaterial({color:'#d09a64',name:'Cotton thread',roughness:.91})
 const dark=new T.MeshStandardMaterial({color:'#302322',name:'Recesses',roughness:.82})
 const button=new T.MeshStandardMaterial({color:'#935432',name:'Wooden button',roughness:.47})
 const edge=new T.MeshStandardMaterial({color:'#bc8154',name:'Button lip',roughness:.43})
 // Fine knit ribs inside the sleeve and back of the coat.
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=128
 const ctx=canvas.getContext('2d')
 const speckle=randomSource(127)
 for(let i=0;i<128;i++)for(let j=0;j<128;j++){
  const t=.5+.5*cos(i*PI/8+.4*sin(j*PI/8))
  const k=16+t*27+6*speckle()
  ctx.fillStyle='rgb('+k+','+k*.85+','+k*.81+')'
  ctx.fillRect(i,j,1,1)
 }
 const ribs=new T.CanvasTexture(canvas)
 ribs.colorSpace=T.SRGBColorSpace;ribs.wrapS=ribs.wrapT=T.RepeatWrapping
 ribs.anisotropy=8;ribs.repeat.setScalar(4)
 const lining=new T.MeshStandardMaterial({map:ribs,name:'Lining',roughness:.88})
 const seed=randomSource(408)
 const threads=new Map(),patches=[]
 function sew(fn,num,r=.8){
  for(let i=0;i<num;i++){
   const a=(i+.075+.1*seed())/num,b=(i+.79+.09*seed())/num
   const path=new T.CatmullRomCurve3([fn(a,-.34),fn((a+b)/2,.52),fn(b,-.34)])
   const geo=new T.TubeGeometry(path,5,r*(.89+.2*seed()),6)
   const ix=Array.from(geo.index.array)
   for(let j=1;j<5;j++)ix.push(0,j+1,j,35,35+j,36+j)
   geo.setIndex(ix);if(!threads.has(carrier))threads.set(carrier,[])
   threads.get(carrier).push(geo)
  }
 }
 // Build two cloth faces and close each cut edge. UV distances approximate
 // the width and length in millimetres, so smaller pieces retain the weave.
 function panel(name,key,w,h,point,{seams='',thickness=2.9,backing=false,r=.79}={}){
  const U=Math.max(8,Math.ceil(w/5)),H=Math.max(6,Math.ceil(h/5)),N=(U+1)*(H+1)
  const pos=[],uv=[],ix=[]
  const A=point(.5,.5,0),du=point(.51,.5,0).sub(A),dv=point(.5,.51,0).sub(A)
  const reverse=du.cross(dv).dot(point(.5,.5,1).sub(A))<0
  for(let layer=0;layer<2;layer++)for(let j=0;j<=H;j++)for(let i=0;i<=U;i++){
   const u=i/U,v=j/H
   pos.push(...point(u,v,layer?-thickness:0).toArray())
   uv.push(u*w/80,v*h/80)
   if(i<U&&j<H){
    const a=layer*N+j*(U+1)+i,b=a+1,c=a+U+1,d=c+1
    if(layer)ix.push(a,c,b,c,d,b)
    else ix.push(a,b,c,c,b,d)
   }
  }
  const panelFaces=ix.length
  const bridge=(a,b)=>ix.push(a,a+N,b,b,a+N,b+N)
  for(let i=0;i<U;i++){bridge(i,i+1);bridge(N-1-i,N-2-i)}
  for(let j=0;j<H;j++){bridge((j+1)*(U+1),j*(U+1));bridge(j*(U+1)+U,(j+1)*(U+1)+U)}
  if(reverse)for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]]
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(ix);g.computeVertexNormals()
  const obj=add(carrier,name,cloth[key],g)
  if(backing){
   g.addGroup(0,panelFaces/2,0);g.addGroup(panelFaces/2,panelFaces/2,1)
   g.addGroup(panelFaces,ix.length-panelFaces,0);obj.material=[cloth[key],lining]
  }
  obj.userData.panel=key
  patches.push(obj)
  const padX=Math.min(.205,3.6/w),padY=Math.min(.205,3.5/h)
  for(const k of seams){
   const horiz=k==='t'||k==='b'
   sew((t,offset)=>horiz?point(lerp(padX,1-padX,t),k==='t'?1-padY:padY,.54+offset):point(k==='l'?padX:1-padX,lerp(padY,1-padY,t),.5+offset),Math.max(2,Math.floor((horiz?w-6:h-6)/6.6)),r)
  }
 }
 function form(a,t,lift=0){
  const edge=Math.max(0,1-t)
  const wrinkle=sin(6*a+t*3+1.3)*1.5+sin(a*10-t*2)*1.1+sin(17*a+4*t)*.6
  const drape=lift+wrinkle*(.38+.62*edge)
  const x=(73+35*edge**1.35+drape)*sin(a)
  const y=207+211*t+edge*(2.1*sin(3*a+.4)+1.1*cos(7*a))-10*t*t*abs(sin(a))
  const z=(55+29*edge+drape)*cos(a)
  return new V(x,y,z)
 }
 function opening(v){return .19+.054*(1-v)+.1*Math.max(0,v-.72)*3.56}
 const shell=fitted?'fawn':'gold'
 if(fitted){
  // Overlapped waistcoat panels sit inside the open placket.
  for(const [i,[key,low,high]] of [['fawn',.02,.21],['gold',.205,.36],['olive',.355,.795],['rose',.79,1.01]].entries()){
   panel('Waistcoat '+i,key,81,(high-low)*210,(u,v,z)=>{
    const t=lerp(low,high,v)+.117*(u-.5)*(1-.6*v)*sin(PI*lerp(low,high,v))
    return form((u-.5)*1.11,t,z-2.6+.36*sin(12*t))
   },{seams:'t',thickness:2})
  }
 }
 panel('Open stage coat',shell,528,210,(u,v,z)=>form(lerp(opening(v),2*PI-opening(v),u),v,z),{seams:'lrb',backing:true,thickness:5})
 function block(name,key,a,b,minV,maxV,lift=2.4,seams='bl',pocket=false){
  const h=200*((maxV[0]+maxV[1]-minV[0]-minV[1])/2),w=abs(b-a)*90
  const shape=(u,v,z)=>{
   const t=lerp(lerp(...minV,u),lerp(...maxV,u),v)
   const angle=lerp(a,b,u)+.006*sin(v*4+5*a)+.004*sin(21*v)
   const wave=sin(u*7+a)*.004+sin(17*u)*.0019
   return form(angle,Math.min(.999,t+wave),lift+z+(pocket?sin(PI*u)*(1.8+4*v**4):.28*sin(11*v+7*u)))
  }
  panel(name,key,w,h,shape,{seams,thickness:pocket?6.1:3})
  if(pocket){
   const pts=Array.from({length:25},(_,i)=>shape(i/24,.99,.1))
   const welt=add(root,name+' rolled edge',cloth[key],new T.TubeGeometry(new T.CatmullRomCurve3(pts),28,1.61,9))
   welt.userData.panel=key;patches.push(welt)
  }
 }
 block('Rose field','rose',-1.36,-.413,[.076,.09],[.555,.638],2.7,'tr')
 block('Mustard shoulder','gold',.35,1.29,[.482,.48],[.835,.791],2.65,'blt')
 block('Slate field','slate',.35,1.37,[.07,.08],[.48,.478],2.59,'bl')
 block('Rose pocket','rose',-1.21,-.461,[.117,.114],[.425,.425],7.7,'tblr',true)
 block('Slate pocket','slate',.418,1.136,[.116,.12],[.411,.412],7.6,'tblr',true)
 block('Button band',shell,-.42,-.237,[.051,.047],[.717,.69],3.9,'lr')
 block('Back yoke • rose','rose',1.85,3.24,[.74,.694],[.978,.984],2.5,'bl')
 block('Back yoke • denim','slate',3.24,4.45,[.694,.58],[.988,.98],2.64,'blr')
 block('Mustard back','gold',1.85,2.766,[.38,.359],[.736,.709],2.52,'blr')
 block('Olive back','olive',2.769,3.57,[.31,.37],[.707,.66],2.39,'bl')
 block('Rose back','rose',3.57,4.501,[.054,.046],[.657,.575],2.62,'lbr')
 block('Back pocket','slate',2.09,2.768,[.09,.087],[.351,.346],5.6,'tblr',true)
 // A stand collar and two turning lapels. The lapel furthest from the
 // opening rolls up off the shell. Its underside is part of the solid.
 panel('Stand collar',fitted?'fawn':'cream',328,41,(u,v,z)=>{
  const a=lerp(.421,PI*2-.421,u)
  return new V((59+3*v+z)*sin(a),403+(fitted?18:45)*v-5*cos(a),(46+6*v+z)*cos(a))
 },{seams:'lrt',backing:true,thickness:4})
 for(const side of [-1,1]){
  if(!fitted)panel(side<0?'Rose stand':'Mustard stand',side<0?'rose':'gold',80,38,(u,v,z)=>{
   const a=side*lerp(.426,1.96,u)
   return new V((61.2+3*v+z)*sin(a),409+(fitted?12:38)*v-5*cos(a),(48.4+6*v+z)*cos(a))
  },{seams:'rtb'})
  panel('Falling collar '+side,'slate',56,47,(u,v,z)=>{
   const a=side*lerp(.406-.08*v,1.42+.365*v,u)
   const q=form(a,.994,2.6)
   const fall=side<0?39:47
   return new V(q.x*(1+.106*(1-v)),q.y-(1-v)*(fall-27*u)+3.1*sin(u*PI)-7.6*sin(u*PI)*(1-v),q.z+z+9+(1-v)*(19-7*u)+9*sin(v*PI)*(1-u))
  },{seams:'lb',thickness:4.2})
  panel('Turned lapel '+side,side<0?(fitted?'cream':'gold'):'slate',45,65,(u,v,z)=>{
   const a=side*lerp(.193+.188*v,.228+.531*Math.sin(v*PI*.77),u)
   const q=form(a,.585+.364*v+.118*u*(1-v),7+z+7.7*sin(v*PI)+u*2.4)
   q.z+=3*sin(u*PI)*v-4*v*v
   return q
  },{seams:'br',thickness:3.8})
  if(fitted){
   const suffix=side===1?'L':'R'
   const upper=mount('Shoulder'+suffix,'Upper sleeve '+suffix)
   egg(upper,'Shoulder easing',cloth.fawn,-side*2,-3,0,30,27,29)
   function sleeve(name,key,base,top,width,seams){
    panel(name+' '+suffix,key,2*PI*width,top-base,(u,v,z)=>{
     const a=2*PI*u
     const radius=width+z+1.05*sin(a*5+v*1.7)+.58*sin(9*a+3*v)+1.7*(1-v)
     return new V(radius*sin(a),lerp(base,top,v)+.94*cos(3*a+.3),radius*cos(a))
    },{seams,backing:true,thickness:4})
   }
   sleeve('Outer sleeve','fawn',-83,1,28,'bl')
   egg(upper,'Ease at elbow',cloth.fawn,0,-78,0,28,26,28)
   mount('Elbow'+suffix,'Lower sleeve '+suffix)
   sleeve('Rolled sleeve',side<0?'rose':'fawn',-45,9,30,'tb')
   sleeve('Turnback','fawn',-49,-38,32.5,'b')
   carrier=root
   continue
  }
  const angle=side*.672,sleeveAxis=new V(sin(angle),-cos(angle),.275).normalize(),sideways=new V(cos(angle),sin(angle),0)
  const forward=sleeveAxis.clone().cross(sideways)
  const sleeve=(a,t,z)=>{
   const rolled=4*Math.exp(-((t-.055)**2)/.003)
   const radius=32-2.4*sin(t*4)+rolled+z+.91*cos(a*4+t*4)-4.3*t*t
   return new V(side*60.5,389,0).addScaledVector(sleeveAxis,(1-t)*119-3).addScaledVector(sideways,Math.sin(a)*radius).addScaledVector(forward,cos(a)*radius)
  }
  panel('Sleeve '+side,'gold',188,112,(u,v,z)=>sleeve(u*2*PI,v,z),{seams:'bl',backing:true,thickness:4.1})
  panel('Sleeve facing '+side,side<0?'rose':'fawn',183,32,(u,v,z)=>sleeve(u*2*PI,.072+v*.283,z+2.35),{seams:'tb'})
  panel('Cuff '+side,'gold',179,15,(u,v,z)=>sleeve(u*2*PI,.002+v*.094,z+3.3),{seams:'b'})
 }
 for(const [i,t] of [.509,.266].entries()){
  const pos=form(-.324,t,5.4),g=join(root,'Button '+(i+1),pos.x,pos.y,pos.z)
  g.rotation.y=-.24
  disc(g,'Button shank',dark,0,0,0,8,5)
  disc(g,'Button face',button,0,0,3,8.05,3.7)
  ring(g,'Button rim',edge,0,0,4.9,7.26,1.1)
  for(const a of [-2.4,2.4])for(const b of [-2.4,2.4])egg(g,'Piercing',dark,a,b,4.91,1.27,1.27,.46)
  for(const y of [-2.4,2.4]){
   const pts=[new V(-2.4,y,5),new V(0,y,6),new V(2.4,y,5)]
   add(g,'Button stitch',stitch,new T.TubeGeometry(new T.CatmullRomCurve3(pts),8,.48,6))
  }
 }
 for(const [piece,stitches] of threads){
  add(piece,'Topstitching',stitch,mergeGeometries(stitches))
  stitches.forEach(g=>g.dispose())
 }
 return {root,layers,patches,cloth,settings,refresh}
}
