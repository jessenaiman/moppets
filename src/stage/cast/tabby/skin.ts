import * as T from 'three'

// Weights stay local to the material construction. Casings and brass fittings
// follow a single pivot. The flat cable blends along its length, across all
// sixteen conductors, without ever picking up weights from a nearby leg.
export function bindTabby(root:T.Group,layers:T.Group[]){
 const garment=new Set<T.Object3D>()
 layers.forEach(layer=>layer.traverse(o=>garment.add(o)))
 const clothing:T.Group[]=[]
 // Keep the renderable parts in the identity frame for inspector explosion.
 // Only the armature is in pattern units. The surface is in metres.
 const scale=new T.Group()
 scale.name='Pattern scale'
 scale.scale.copy(root.scale)
 root.scale.setScalar(1)
 scale.add(...root.children.slice())
 root.add(scale)
 const pieces=new Map<T.Object3D,T.Group>()
 const parts:T.Object3D[]=root.userData.sculptRuntime.parts
 parts.length=0
 const list:T.Mesh[]=[],bones:T.Bone[]=[]
 root.traverse(o=>{
  if(o instanceof T.Mesh)list.push(o)
  if(o instanceof T.Bone)bones.push(o)
 })
 root.updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const cable=['RibbonTail','TailMiddle','TailEnd'].map(n=>bones.findIndex(b=>b.name===n))
 const inverse=new T.Matrix4().copy(bones[cable[0]].matrixWorld).invert()
 for(const original of list){
  let joint=original.parent
  while(joint&&!(joint instanceof T.Bone))joint=joint.parent
  if(!joint)throw Error('No pivot for '+original.name)
  const slot=bones.indexOf(joint as T.Bone)
  const g=original.geometry
  const v=g.attributes.position
  const indices=new Uint16Array(v.count*4)
  const weights=new Float32Array(v.count*4)
  const vec=new T.Vector3()
  const toTail=inverse.clone().multiply(original.matrixWorld)
  const arm=/^(Shoulder|Elbow)(L|R)$/.exec(joint.name)
  const upper=arm?.[1]==='Shoulder'
  const side=arm?.[2]
  const roll=bones.findIndex(b=>b.name===(upper?'UpperRoll':'ForearmRoll')+side)
  const next=bones.findIndex(b=>b.name===(upper?'Elbow':'Wrist')+side)
  const local=joint.matrixWorld.clone().invert().multiply(original.matrixWorld)
  const fabric=arm&&/sleeve|elbow|Turnback|wrist|Shoulder easing/i.test(original.name)
  for(let i=0;i<v.count;i++){
   indices[4*i]=slot;weights[4*i]=1
   if(arm){
    const distance=-vec.fromBufferAttribute(v,i).applyMatrix4(local).y
    const follow=T.MathUtils.smoothstep(distance,upper?12:2,upper?67:46)
    const hinge=fabric?(upper?.52:.23)*T.MathUtils.smoothstep(distance,upper?53:38,upper?90:63):0
    indices[4*i+1]=roll;indices[4*i+2]=next
    weights[4*i]=1-follow
    weights[4*i+1]=follow*(1-hinge);weights[4*i+2]=follow*hinge
    if(fabric&&!upper&&distance<12){
     const f=.48*(1-T.MathUtils.smoothstep(distance,-9,12))
     indices[4*i+3]=bones.findIndex(b=>b.name==='UpperRoll'+side)
     weights[4*i]-=f;weights[4*i+3]=f
    }
   }
   if(slot!==cable[0])continue
   vec.fromBufferAttribute(v,i).applyMatrix4(toTail)
   const u=T.MathUtils.clamp((vec.x*.46-vec.y*.28-vec.z*.38-12)/121,0,1)*2
   const k=u<1?0:1,f=T.MathUtils.smoothstep(u-k,0,1)
   indices[4*i]=cable[k];indices[4*i+1]=cable[k+1]
   weights[4*i]=1-f;weights[4*i+1]=f
  }
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  // Bake into world space once for a shared identity bind. Transform morph
  // deltas as directions, never translating a relative displacement.
  const bind=original.matrixWorld
  const linear=new T.Matrix3().setFromMatrix4(bind)
  const rot=new T.Matrix3().setFromMatrix4(new T.Matrix4().extractRotation(bind))
  for(const a of g.morphAttributes.position??[])if(a instanceof T.BufferAttribute)a.applyMatrix3(linear)
  for(const a of g.morphAttributes.normal??[])if(a instanceof T.BufferAttribute)a.applyMatrix3(rot)
  g.applyMatrix4(bind)
  const mesh=new T.SkinnedMesh(g,original.material)
  mesh.name=original.name
  mesh.userData=original.userData
  mesh.castShadow=original.castShadow;mesh.receiveShadow=original.receiveShadow
  mesh.frustumCulled=false
  mesh.bind(skeleton,new T.Matrix4())
  const owner=original.name?original:original.parent!
  let part=pieces.get(owner)
  if(!part){
   part=new T.Group()
   part.name=owner===original?original.name+' unit':owner.name
   pieces.set(owner,part)
   if(garment.has(original))clothing.push(part)
   root.add(part);parts.push(part)
  }
  part.add(mesh)
  original.removeFromParent()
 }
 root.updateMatrixWorld(true)
 skeleton.update()
 return clothing
}
