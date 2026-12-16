import {coatClip} from './fabric-motion.js'
import * as T from 'three'
import {join,egg,loft,tube,ring,disc} from './chassis/parts.ts'
import {makeCoat} from './coat.js'
import atlas from './samples/weaves.png'
import {bindTabby} from './chassis/skin.ts'

// A central crop omits the seams between the four new reference fabrics.
// Local contrast is measured against a blurred copy so that dye stays editable.
function grain(img,x,y,contrast){
 const c=document.createElement('canvas');c.width=c.height=512
 const ctx=c.getContext('2d',{willReadFrequently:true})
 ctx.drawImage(img,x*627+34,y*627+34,559,559,0,0,512,512)
 const fibre=ctx.getImageData(0,0,512,512)
 ctx.filter='blur(11px)';ctx.drawImage(c,0,0)
 const base=ctx.getImageData(0,0,512,512).data,d=fibre.data
 for(let i=0;i<d.length;i+=4){
  const value=211+(d[i]+d[i+1]+d[i+2]-base[i]-base[i+1]-base[i+2])*contrast
  d[i]=d[i+1]=d[i+2]=value
 }
 ctx.putImageData(fibre,0,0)
 const tile=new T.CanvasTexture(c)
 tile.wrapS=tile.wrapT=T.RepeatWrapping
 tile.anisotropy=8;tile.colorSpace=T.SRGBColorSpace
 return tile
}
export async function prepareCostume(){
 const img=new Image()
 img.src=atlas;await img.decode()
 return [grain(img,0,1,.43),grain(img,1,0,.26),grain(img,1,1,.45),grain(img,0,0,.48)]
}
export function costume(body,[rose,slate,ochre,wool]){
 const {layers,cloth}=makeCoat(body)
 const groups=[...layers]
 function sample(material,tile,x,y){
  const m=material.clone()
  m.map=tile.clone()
  m.map.repeat.set(x,y)
  m.map.needsUpdate=true
  m.bumpMap=m.map;m.bumpScale=.00018
  return m
 }
 const fabrics=new Map()
 for(const [key,mat] of Object.entries(cloth)){
  const dye=key==='rose'?rose:key==='slate'?slate:key==='gold'?ochre:wool
  const cloth=sample(mat,dye,1.82,1.82)
  cloth.sheen=key==='slate'?.43:.72
  // Preserve the warp and weft on the denim. Felt has softer, random relief.
  cloth.normalScale.setScalar(key==='slate'?.97:.53)
  cloth.color.multiplyScalar(key==='fawn'?.81:.9)
  fabrics.set(mat,cloth)
 }
 for(const layer of layers)layer.traverse(o=>{
  if(!o.isMesh)return
  const finish=m=>fabrics.get(m)??m
  o.material=Array.isArray(o.material)?o.material.map(finish):finish(o.material)
  if(o.userData.lined){o.material=o.material.clone();o.material.vertexColors=true}
 })
 const thread=new T.MeshStandardMaterial({color:0xdfae78,name:'Hand stitching'})
 const brass=new T.MeshStandardMaterial({color:0xb38853,roughness:.34,metalness:.7,name:'Cuff brass'})
 const trim=cloth.fawn.clone(); trim.color.setHex(0x493138)
 function dye(name,base,color,map=rose){
  const mat=sample(base,map,5.5,1.25)
  mat.color.setHex(color);mat.sheenColor.setHex(color)
  mat.name=name
  return mat
 }
 const violet=dye('Plum felt',cloth.rose,0x694061)
 const dark=dye('Dark damson',cloth.rose,0x58364a)
 const pinkWrap=dye('Heather wrap',cloth.rose,0x9f506a)
 const coral=dye('Coral binding',cloth.rose,0x9f4645)
 const jeans=dye('Worn indigo',cloth.slate,0x36475e,slate)
 const sea=dye('Sea green',cloth.slate,0x21545c,slate)
 const flax=dye('Oat repair',cloth.cream,0xc5a384,ochre)
 const gold=dye('Ribbon keeper',cloth.gold,0xb17836,ochre)
 function attach(node,name){
  const g=join(body.getObjectByName(node),name)
  groups.push(g);return g
 }
 function wrap(g,mat,b,h,r,slant=0){
  const band=loft(g,mat.name,mat,[[b,r-3,r-2],[b+2,r,r+2],[b+h*.55,r-1,r+1],[b+h-1,r,r+2],[b+h,r-3,r-2]],.91,
   (p,a)=>{p.x+=.55*Math.sin(5*a);p.y+=1.13*Math.cos(a*3+.6)+slant*p.x})
  return band
 }
 for(const s of [-1,1]){
  const left=s===1,id=left?'L':'R'
  const high=attach('Hip'+id,'Trouser top '+id),low=attach('Knee'+id,'Leg wraps '+id)
  wrap(high,left?coral:dark,-123,103,37)
  wrap(high,left?pinkWrap:violet,-115,34,39,.04*s)
  if(!left){
   // A tan replacement panel on the upper inside leg.
   const patch=loft(high,'Knee darn',flax,[[-118,11,4,36,14],[-114,16,6,36,14],[-39,19,6,36,14],[-35,10,4,36,14]],.42)
   patch.rotation.y=-.05
  }
  // The soft overlap hides the hinge through the whole bend.
  egg(low,'Knee gusset',left?pinkWrap:dark,0,3,0,36,35,38)
  wrap(low,left?pinkWrap:dark,-92,108,35)
  if(left){
   wrap(low,sea,3,15,37,.083)
   wrap(low,gold,-6,11,40,.048)
   wrap(low,jeans,-81,42,39,.015)
   wrap(low,jeans,-51,15,41,.071)
   const loop=join(low,'Belt D ring',0,-12,40)
   tube(loop,'Half ring',brass,[[-11,3,0],[-10,-6,1],[-5,-11,2],[4,-11,2],[10,-6,1],[11,3,0],[-11,3,0]],2.25)
   for(let n=0;n<7;n++)tube(low,'Cuff seam',thread,[[10,-77+n*5,40],[10.2,-75+n*5,41],[10,-73+n*5,40]],.72,5,5)
  }else{
   wrap(low,violet,-38,42,37,-.11)
   wrap(low,pinkWrap,-86,29,38,-.065)
   wrap(low,coral,-62,24,39,-.123)
   wrap(low,violet,-26,13,38,.067)
  }
  const wrist=attach('Wrist'+id,'Wrist trim '+id)
  wrap(wrist,flax,-11,18,18)
  if(left){
   wrap(wrist,cloth.rose,-7,8,19)
   const spool=join(wrist,'Ribbon spool',11,0,15)
   disc(spool,'Spindle',brass,0,0,0,6.4,8)
   ring(spool,'Spool flange',trim,0,0,4,5.4,1)
   disc(spool,'Clasp',brass,0,0,5,2,3)
  }
 }
 const finishMap=new Map()
 body.traverse(o=>{
  if(!o.isMesh||Array.isArray(o.material))return
  const m=o.material
  if(m.name==='Wool cord'||m.name==='Heather thread'){
   const cord=sample(m,wool,42,.49)
   cord.bumpScale=.00033
   o.material=cord
   return
  }
  const tabby=o.name.includes('EarFabric')
  if(!['Unpainted shell','Muzzle','Rose insert','Heart'].includes(m.name)&&!(tabby&&m.name==='Joint seats'))return
  const type=m.name+'-'+tabby
  if(!finishMap.has(type)){
   const mat=sample(m,m.name==='Rose insert'||m.name==='Heart'?rose:wool,tabby?3:5,tabby?2:2.5)
   mat.color.multiplyScalar(tabby?.94:.89)
   if(tabby&&m.name==='Joint seats')mat.color.setHex(0x79503a)
   mat.roughness=.92
   finishMap.set(type,mat)
  }
  o.material=finishMap.get(type)
 })
 const runtime=body.userData.sculptRuntime
 runtime.setClothClip(coatClip(layers[0]))
 const items=bindTabby(body,groups)
 return {show(on){items.forEach(g=>g.visible=on)},groups:items}
}
