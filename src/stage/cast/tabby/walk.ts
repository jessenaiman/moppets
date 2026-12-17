import {shortLegs,crossing} from './stride'
import * as T from 'three'

const up=new T.Vector3(0,1,0)
const down=new T.Vector3(0,-1,0)
const turn=2*Math.PI
const strides=8
const arc=turn/strides

// The courier turns in a small circle. Each support paw is fixed at the
// midpoint of its step in stage space. The inside paw covers less ground.
export function walkClip(root:T.Group,loopPath:boolean,earMeshes:{mesh:T.Mesh,fold:boolean}[],travel=false){
 const get=(name:string)=>root.getObjectByName(name)!
 const fit=shortLegs(get('KneeL').position.length(),96,get('FootL').position.x)
 const {reach:radius,contact,thigh:upper,shin:lower}=fit
 const speed=travel?crossing.period:fit.period
 const advance=travel?crossing.distance/root.scale.x:arc*radius
 const names=['Chassis','UpperFrame','Neck','RibbonTail','CurledEar','UprightEar','TailMiddle','TailEnd']
 for(const side of ['L','R'])for(const name of ['Hip','Knee','Foot','Shoulder','Elbow','Wrist','Clavicle','UpperRoll','ForearmRoll','Paw','Thumb'])names.push(name+side)
 const joints=names.map(get)
 const rest=joints.map(o=>({p:o.position.clone(),q:o.quaternion.clone()}))
 const positions=joints.map(()=>[] as number[]),rotations=joints.map(()=>[] as number[])
 const times:number[]=[],weights=[[] as number[],[] as number[]]
 const reset=()=>joints.forEach((o,i)=>{o.position.copy(rest[i].p);o.quaternion.copy(rest[i].q)})
 const [chassis,torso,neck,tail,curl,ear]=joints
 const cycles=loopPath?strides:1
 const start=.53
 const heading=(step:number)=>loopPath?start+step*arc:0
 const center=(step:number)=>loopPath
  ?new T.Vector3(-radius*Math.cos(heading(step)),0,radius*Math.sin(heading(step)))
  :new T.Vector3(0,0,step*advance)
 const steps=Math.round(cycles*speed*60)
 for(let frame=0;frame<=steps;frame++){
  reset()
  const progress=cycles*frame/steps
  const phase=turn*progress,bob=-fit.drop-fit.rise*Math.cos(2*phase-.18)-(travel?18:0),sway=fit.shift*Math.sin(phase-.09)
  const yaw=heading(progress),path=center(progress)
  if(loopPath){chassis.position.copy(path);chassis.rotation.y=yaw}
  torso.position.add(new T.Vector3(sway,bob,0))
  torso.rotation.set(.04-.023*Math.sin(phase*2),-.105*Math.cos(phase),-.047*Math.sin(phase))
  neck.rotation.set(.038*Math.cos(phase*2-.72),.09*Math.cos(phase-.19)+(loopPath?.18:0),.055*Math.sin(phase-.28))
  tail.position.add(new T.Vector3(sway,bob,0))
  tail.rotation.set(.085*Math.sin(phase*2-1.07),.29*Math.sin(phase-.84),-.08*Math.cos(phase))
  curl.rotation.z=.09*Math.sin(phase*2-.77)
  ear.rotation.z=.044*Math.sin(phase*2-.31)
  get('TailMiddle').rotation.set(.09*Math.sin(phase*2-1.52),.19*Math.sin(phase-1.38),.05*Math.sin(phase-.63))
  get('TailEnd').rotation.set(.11*Math.sin(phase*2-2.21),.22*Math.sin(phase-2.1),.09*Math.sin(phase-1.1))
  for(const [index,list] of weights.entries()){
   const v=(index?.18:.32)*Math.sin(2*phase-(index?.31:1.1))
   list.push(Math.max(0,v),Math.max(0,-v))
  }
  for(const s of [1,-1]){
   const id=s===1?'L':'R'
   const hip=get('Hip'+id),knee=get('Knee'+id),foot=get('Foot'+id)
   const offset=s===1?0:.5,cycle=Math.floor(progress+offset),step=progress+offset-cycle
   const startStep=cycle-offset+contact/2
   const target=(u:number)=>center(u).add(new T.Vector3(fit.stance*s,0,12).applyAxisAngle(up,heading(u)))
   const swing=T.MathUtils.clamp((step-contact)/(1-contact),0,1)
   const blend=swing*swing*(3-2*swing)
   const lift=Math.sin(Math.PI*swing)**2
   const footYaw=heading(startStep+blend)-yaw
   const goal=target(startStep).lerp(target(startStep+1),blend).sub(path).applyAxisAngle(up,-yaw)
   goal.y=fit.lift*lift
   foot.position.copy(goal)
   foot.rotation.set(.17*lift*Math.cos(Math.PI*swing),footYaw+.056*s,.032*s*lift,'YXZ')
   // Solve the two rigid segments toward the actual ankle, bending the knee forwards.
   hip.position.add(new T.Vector3(sway,bob,0))
   const ankle=new T.Vector3(0,46,-12).applyQuaternion(foot.quaternion).add(goal)
   const axis=ankle.clone().sub(hip.position),distance=axis.length()
   axis.normalize()
   const along=Math.min(upper,(upper*upper-lower*lower+distance*distance)/(2*distance))
   const bend=new T.Vector3(.06*s,0,1)
   bend.addScaledVector(axis,-axis.dot(bend)).normalize()
   const upperVector=axis.clone().multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)))
   hip.quaternion.setFromUnitVectors(down,upperVector.clone().normalize())
   const lowerVector=ankle.sub(hip.position).sub(upperVector).normalize()
   knee.quaternion.setFromUnitVectors(down,lowerVector).premultiply(hip.quaternion.clone().invert())
   get('Clavicle'+id).rotation.z=.035*Math.sin(phase-.11)
   get('UpperRoll'+id).rotation.y=s*.065*Math.cos(phase-.23)
   get('ForearmRoll'+id).rotation.y=s*.11*Math.sin(phase-.41)
   get('Paw'+id).rotation.x=.048*s*Math.sin(phase-.75)
   get('Thumb'+id).rotation.z=.056*Math.cos(phase-.79)
   get('Shoulder'+id).rotation.set(s*.39*Math.cos(phase-.15),0,s*(.43+.044*Math.sin(phase*2)))
   get('Elbow'+id).rotation.x=-.19+.093*s*Math.cos(phase-.5)
   get('Wrist'+id).rotation.x=-.11*s*Math.sin(phase-.56)
  }
  // Convert the planted paw target to its final knee-local pose.
  for(const side of ['L','R']){
   const hip=get('Hip'+side),knee=get('Knee'+side),foot=get('Foot'+side)
   const k=knee.position.clone().applyQuaternion(hip.quaternion).add(hip.position)
   const inv=hip.quaternion.clone().multiply(knee.quaternion).invert()
   foot.position.sub(k).applyQuaternion(inv)
   foot.quaternion.premultiply(inv)
  }
  times.push(frame/60)
  joints.forEach((o,i)=>{
   positions[i].push(...o.position.toArray())
   const values=o.quaternion.toArray(),rot=rotations[i]
   // Keep adjacent quaternion samples on the same hemisphere through the turn.
   if(rot.length&&values.reduce((dot,x,j)=>dot+x*rot[rot.length-4+j],0)<0)
    for(let k=0;k<4;k++)values[k]*=-1
   rot.push(...values)
  })
 }
 reset()
 const tracks:T.KeyframeTrack[]=[]
 joints.forEach((o,i)=>{
  if(positions[i].some((x,j)=>Math.abs(x-positions[i][j%3])>1e-7))
   tracks.push(new T.VectorKeyframeTrack(o.name+'.position',times,positions[i]))
  if(rotations[i].some((x,j)=>Math.abs(x-rotations[i][j%4])>1e-7))
   tracks.push(new T.QuaternionKeyframeTrack(o.name+'.quaternion',times,rotations[i]))
 })
 for(const {mesh,fold} of earMeshes)
  tracks.push(new T.NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',times,weights[fold?0:1]))
 return new T.AnimationClip(travel?'Stage walk':loopPath?'Walk around':'Walk in place',cycles*speed,tracks)
}
