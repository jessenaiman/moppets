import * as T from 'three'

// Render the actual bone transforms in the host scene, outside the asset so
// diagnostics never become part of the exported character.
export function rigGuides(scene:T.Scene,root:T.Group){
 const runtime=root.userData.sculptRuntime
 const controller=runtime.animationController
 const joints:T.Bone[]=[]
 root.traverse(o=>{if(o instanceof T.Bone&&!o.name.startsWith('Button')&&o.name!=='Bust')joints.push(o)})
 const points=new T.BufferGeometry()
 points.setAttribute('position',new T.BufferAttribute(new Float32Array(3*joints.length),3))
 const edges:number[]=[]
 for(const [i,j] of joints.entries()){
  let p=j.parent
  while(p&&p!==root&&!joints.includes(p as T.Bone))p=p.parent
  if(p&&p!==root)edges.push(joints.indexOf(p as T.Bone),i)
 }
 const links=new T.BufferGeometry()
 links.setAttribute('position',points.getAttribute('position'))
 links.setIndex(edges)
 const style={depthTest:false,depthWrite:false,toneMapped:false,transparent:true}
 const bones=new T.LineSegments(links,new T.LineBasicMaterial({...style,color:0x271b18}))
 const outline=new T.Points(points,new T.PointsMaterial({...style,color:0x13201f,size:10,sizeAttenuation:false}))
 const markers=new T.Points(points,new T.PointsMaterial({...style,color:0x67ffdc,size:6,sizeAttenuation:false}))
 const helper=new T.Group()
 helper.name='Joint overlay';helper.visible=false
 for(const [i,part] of [bones,outline,markers].entries()){
  part.renderOrder=900+i;part.frustumCulled=false
  part.raycast=()=>{}
  helper.add(part)
 }
 scene.add(helper)
 controller.subscribe((action:string)=>{helper.visible=action==='rigArm'||action==='rigLeg'})
 const tick=root.userData.tick
 root.userData.tick=(dt:number)=>{
  tick(dt)
  if(!helper.visible)return
  root.updateWorldMatrix(true,true)
  const p=points.getAttribute('position')
  joints.forEach((bone,i)=>{
   const m=bone.matrixWorld.elements
   p.setXYZ(i,m[12],m[13],m[14])
  })
  p.needsUpdate=true
 }
}
