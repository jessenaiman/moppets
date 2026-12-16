import * as T from 'three'
import motion from './samples/coat-motion.json'
import {unit} from './chassis/createTabbyModel.ts'

// Locate a sewn detail on the same tapered pattern as the outer shell.
// The control grid is open at the placket, so opposite edges never blend.
function locate(x,y,z){
 let t=T.MathUtils.clamp((y-207)/211,0,1),angle=0
 for(let i=0;i<3;i++){
  angle=Math.atan2(x/(73+35*(1-t)**1.35),z/(55+29*(1-t)))
  if(angle<0)angle+=Math.PI*2
  const ripple=(1-t)*(2.1*Math.sin(3*angle+.4)+1.1*Math.cos(7*angle))
  t=T.MathUtils.clamp((y-207-ripple+10*t*t*Math.abs(Math.sin(angle)))/211,0,1)
 }
 const gap=.19+.054*(1-t)+.356*Math.max(0,t-.72)
 const u=T.MathUtils.clamp((angle-gap)/(Math.PI*2-2*gap),0,1)*(motion.columns-1),v=t*(motion.rows-1)
 const i=Math.min(Math.floor(u),motion.columns-2),j=Math.min(Math.floor(v),motion.rows-2)
 return [3*(i+j*motion.columns),u-i,v-j]
}
function shift(field,[i,u,v],axis){
 const a=i+axis,b=a+3*motion.columns
 return ((1-v)*((1-u)*field[a]+u*field[a+3])+v*((1-u)*field[b]+u*field[b+3]))/(100000*unit)
}

export function coatClip(root){
 const tracks=[],times=[...motion.times,2.9]
 const weights=[...motion.weights,motion.weights[0]].flat()
 for(const mesh of root.children){
  if(mesh.isBone&&mesh.name.startsWith('Button ')){
   // Rigid buttons travel with the placket rather than shearing with it.
   const uv=locate(...mesh.position.toArray())
   const points=[...motion.weights,motion.weights[0]].flatMap(w=>mesh.position.toArray().map((x,k)=>
    x+w.reduce((v,t,i)=>v+t*shift(motion.basis[i],uv,k),0)))
   tracks.push(new T.VectorKeyframeTrack(mesh.name+'.position',times,points))
   continue
  }
  if(!mesh.isMesh||mesh.name.startsWith('Waistcoat'))continue
  const g=mesh.geometry,base=g.attributes.position
  if(g.boundingBox===null)g.computeBoundingBox()
  if(g.boundingBox.min.y>372)continue
  const bind=Array.from({length:base.count},(_,i)=>locate(base.getX(i),base.getY(i),base.getZ(i)))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[]
  g.morphAttributes.normal=[]
  const temp=new T.BufferGeometry()
  temp.setIndex(g.index)
  for(const field of motion.basis){
   const offset=new Float32Array(base.array.length)
   for(let i=0;i<base.count;i++)for(let k=0;k<3;k++)offset[3*i+k]=shift(field,bind[i],k)
   const posed=base.clone()
   for(let i=0;i<offset.length;i++)posed.array[i]+=offset[i]
   temp.setAttribute('position',posed)
   temp.computeVertexNormals()
   const normal=temp.attributes.normal.clone()
   for(let i=0;i<offset.length;i++)normal.array[i]-=g.attributes.normal.array[i]
   g.morphAttributes.position.push(new T.BufferAttribute(offset,3))
   g.morphAttributes.normal.push(normal)
  }
  temp.dispose()
  mesh.updateMorphTargets()
  mesh.frustumCulled=false
  tracks.push(new T.NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',times,weights))
 }
 return new T.AnimationClip('Coat pull',times.at(-1),tracks)
}
