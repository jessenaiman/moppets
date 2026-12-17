import {walkClip} from './walk'
import {expressionRig} from './expressions'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Batch fixed hardware by finish within each independent joint. The named
// carrier lets the native parts inspector move the whole piece as one.
export function finishAssembly(root:T.Group){
 const assemblies=new Set<string>(['UpperFrame','Tablet','Neck','EyeR','EyeL','UprightEar','CurledEar','RibbonTail','RibbonPlug'])
 for(const prefix of ['Hip','Knee','Foot','Shoulder','Elbow','Wrist','Paw','Thumb'])for(const side of ['L','R'])assemblies.add(prefix+side)
 const sources=new Map<T.Object3D,T.Mesh[]>()
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return
  let part=o.parent!
  while(part.parent&&part!==root&&!assemblies.has(part.name))part=part.parent
  if(!sources.has(part))sources.set(part,[])
  sources.get(part)!.push(o)
 })
 root.updateMatrixWorld(true)
 const parts:T.Object3D[]=[]
 for(const [joint,pieces] of sources){
  const inv=joint.matrixWorld.clone().invert()
  const group=new T.Group()
  group.name=joint.name.replace(/([a-z])([A-Z])/g,'$1 $2')+' assembly'
  joint.add(group);parts.push(group)
  const finishes=new Map<T.Material,T.BufferGeometry[]>()
  for(const piece of pieces){
   if(Array.isArray(piece.material))throw Error('Each part needs a single finish.')
   const g=piece.geometry.clone().applyMatrix4(inv.clone().multiply(piece.matrixWorld))
   if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
   if(!finishes.has(piece.material))finishes.set(piece.material,[])
   finishes.get(piece.material)!.push(g)
   piece.removeFromParent();piece.geometry.dispose()
  }
  for(const [m,geo] of finishes){
   const piece=new T.Mesh(mergeGeometries(geo),m)
   piece.castShadow=piece.receiveShadow=!m.transparent
   group.add(piece)
   geo.forEach(g=>g.dispose())
  }
 }
 return parts
}
// Keep the mounting saddle fixed. Bend the rolled fabric toward the lens,
// weighting the hanging end of the curl by its distance from the pin.
// Baking the same displacement for the seam and trim keeps them together.
function earTargets(root:T.Group){
 const slots:{mesh:T.Mesh,fold:boolean}[]=[]
 for(const name of ['CurledEar','UprightEar']){
  const fold=name==='CurledEar'
  root.getObjectByName(name)!.traverse(o=>{
   if(!(o instanceof T.Mesh))return
   const g=o.geometry,base=g.attributes.position
   o.name=name+'Fabric'+slots.length
   const axis=new T.Vector3(1,0,fold?.49:-.44).normalize()
   const pivot=new T.Vector3(fold?-19:25,fold?51:66,7)
   const target=(sign:number)=>{
    const delta=new Float32Array(base.count*3)
    for(let i=0;i<base.count;i++){
     const p=new T.Vector3().fromBufferAttribute(base,i)
     const weight=fold?Math.max(T.MathUtils.smoothstep(p.y,34,91)*.56,
       T.MathUtils.smoothstep(-p.x,36,73)*T.MathUtils.smoothstep(p.z,1,22)):
       T.MathUtils.smoothstep(p.y,56,143)
     const bent=p.clone().sub(pivot).applyAxisAngle(axis,sign*weight*(fold?.51:.39)).add(pivot)
     if(fold)bent.y-=sign*5*weight
     bent.sub(p).toArray(delta,i*3)
    }
    return new T.BufferAttribute(delta,3)
   }
   g.morphTargetsRelative=true
   g.morphAttributes.position=[target(1),target(-1)]
   o.updateMorphTargets()
   o.morphTargetDictionary={Dip:0,Lift:1}
   slots.push({mesh:o,fold})
  })
 }
 return slots
}

export function performances(root:T.Group,parts:T.Object3D[]){
 const get=(id:string)=>root.getObjectByName(id)!
 const joints=['Neck','ShoulderL','ShoulderR','ElbowL','ElbowR','WristL','WristR','CurledEar','UprightEar','UpperFrame','RibbonTail','TailMiddle','TailEnd','ClavicleL','UpperRollL','ForearmRollL','PawL','ThumbL','ClavicleR','UpperRollR','ForearmRollR','PawR','ThumbR'].map(get)
 const rest=joints.map(o=>o.rotation.clone())
 const ears=earTargets(root)
 const addExpression=expressionRig(root)
 const takes:[string,string,number][]=[['listen','Listen',3.4],['reach','Cuff reach',3.2],['bow','Curtain bow',3.8],['flick','Ear flick',2.4],['tail','Tail swish',3.2],['wave','Paw wave',3.6]]
 takes.push(['startle','Double take',2.6],['delight','Delighted',2.8],['doubt','Doubtful',3],['visemes','Speech shapes',3.6])
 function phase(t:number,start:number,end:number){
  const u=T.MathUtils.clamp((t-start)/(end-start),0,1);return u*u*(3-2*u)
 }
 function apply(action:string,t:number){
  joints.forEach((j,i)=>j.rotation.copy(rest[i]))
  const [neck,l,r,el,er,wl,wr,earR,earL,top,tail]=joints
  const hold=(a:number,b:number,c:number,d:number)=>phase(t,a,b)-phase(t,c,d)
  if(action==='startle'){
   const peek=hold(.12,.26,.34,.53),jump=hold(.32,.48,.81,1.76)
   neck.rotation.y=-.34*peek+.25*hold(.74,.94,1.12,1.7)
   neck.rotation.x=.14*peek-.19*jump
   top.rotation.x=-.15*jump+.035*hold(1.28,1.65,1.82,2.2)
   l.rotation.z+=.34*jump;r.rotation.z-=.47*jump
   el.rotation.x-=.62*jump;er.rotation.x-=.45*jump
   tail.rotation.x+=.34*hold(.49,.87,1,2.17)
  }else if(action==='delight'){
   const lift=hold(.28,.61,1.49,2.26),settle=hold(.92,1.1,1.2,1.48)
   neck.rotation.z=.145*lift;neck.rotation.x=.095*settle-.12*lift
   top.rotation.x=.1*hold(.08,.22,.28,.51)-.06*lift
   l.rotation.z+=.55*lift;r.rotation.z-=.55*lift
   el.rotation.x-=1.04*lift;er.rotation.x-=.98*lift
   wl.rotation.z+=.31*lift;wr.rotation.z-=.29*lift
   tail.rotation.y=.27*lift*Math.sin(7*t)
  }else if(action==='doubt'){
   const tilt=hold(.28,.77,1.86,2.53)
   neck.rotation.z=.216*tilt;neck.rotation.y=-.28*tilt
   top.rotation.z=-.061*tilt
   earR.rotation.z+=.24*tilt;earL.rotation.z-=.14*tilt
   r.rotation.z-=.16*tilt;er.rotation.x-=.73*tilt;wr.rotation.z-=.19*tilt
   tail.rotation.y=-.25*hold(.61,.96,1.77,2.76)
  }else if(action==='wave'){
   const raise=hold(.18,.86,2.53,3.35)
   const turn=hold(.43,1.05,2.67,3.46)
   const fan=hold(.82,1.06,2.23,2.68)*Math.sin((t-1)*8.7)
   joints[13].rotation.z=.21*raise
   l.rotation.z+=.58*raise;l.rotation.x-=.27*raise
   joints[14].rotation.y=-.22*turn
   el.rotation.z+=1.04*turn+.14*fan
   joints[15].rotation.y=.82*turn+.28*fan
   wl.rotation.z+=.33*fan+.15*turn
   joints[16].rotation.x=.20*fan
   joints[17].rotation.z=-.52*turn+.24*fan
   neck.rotation.z=-.115*raise;tail.rotation.y=.2*turn
  }else if(action==='listen'){
   const notice=hold(.21,.49,1.83,2.66),tilt=hold(.44,.91,2,2.62)
   earR.rotation.z+=.14*notice-.046*hold(.52,.66,.75,.95)
   earL.rotation.z-=.115*hold(.3,.65,1.93,2.7)
   neck.rotation.y+=.285*tilt-.072*hold(1.07,1.32,1.53,1.72)
   neck.rotation.z+=.093*tilt;neck.rotation.x-=.071*notice
   l.rotation.z+=.12*tilt;er.rotation.x-=.21*tilt
   tail.rotation.y+=.23*hold(.72,1.38,2.3,3.27)
  }else if(action==='reach'){
   const offer=hold(.37,.91,2.14,2.98),curl=hold(.56,1.16,2.28,3.13)
   l.rotation.z+=1.05*offer-.147*hold(.06,.29,.36,.6)
   l.rotation.y-=.31*offer
   joints[13].rotation.z=.105*offer
   joints[14].rotation.y=-.23*offer
   el.rotation.x-=.59*curl;wl.rotation.z+=.28*curl
   joints[15].rotation.y=.54*curl
   joints[16].rotation.x=.21*curl;joints[17].rotation.z=-.4*curl
   r.rotation.z-=.14*curl;wr.rotation.z-=.13*curl
   neck.rotation.y+=.33*hold(.18,.69,2.32,2.88)
   neck.rotation.z-=.064*offer
   tail.rotation.y-=.28*hold(.52,1.22,2.38,3.12)
  }else if(action==='flick'){
   const perk=hold(.24,.5,.94,1.38)-.2*hold(.04,.22,.26,.45)
   earR.rotation.z-=.19*perk
   earL.rotation.z+=.11*hold(.48,.69,1.12,1.5)
   neck.rotation.z+=.048*hold(.46,.83,1.19,1.61)
  }else if(action==='tail'){
   const sweep=(delay:number)=>hold(.22+delay,.82+delay,.89+delay,1.53+delay)-.65*hold(1.03+delay,1.63+delay,1.77+delay,2.46+delay)
   tail.rotation.y=.36*sweep(0)
   joints[11].rotation.set(.18*sweep(.11),.48*sweep(.14),.11*sweep(.12))
   joints[12].rotation.set(.32*sweep(.24),.49*sweep(.28),.28*sweep(.32))
  }else if(action==='bow'){
   const bend=hold(.7,1.51,2.21,3.14)-.17*hold(.14,.43,.62,1)-.09*hold(2.92,3.18,3.27,3.69)
   const flourish=hold(.17,.66,1,1.69)+.26*hold(2.3,2.85,2.93,3.42)
   top.rotation.x+=.4*bend;neck.rotation.x+=.13*bend
   l.rotation.z+=.84*flourish;r.rotation.z-=.84*flourish
   el.rotation.x+=.34*bend;er.rotation.x+=.34*bend
   earR.rotation.x+=.16*hold(1.04,1.76,2.4,3.43)
   tail.rotation.x+=.2*bend
  }
 }
 const clips=takes.map(([id,title,duration])=>{
  const times:number[]=[],values=joints.map(()=>[] as number[])
  for(let f=0;f<=Math.round(duration*30);f++){
   const t=f/30;apply(id,t);times.push(t)
   joints.forEach((n,i)=>values[i].push(...n.quaternion.toArray()))
  }
  const tracks:T.KeyframeTrack[]=values.flatMap((data,i)=>data.some((x,j)=>Math.abs(x-data[j%4])>1e-6)?
   [new T.QuaternionKeyframeTrack(joints[i].name+'.quaternion',times,data)]:[])
  // Use a damped spring driven by the pose changes. Each ear has its
  // own reaction time, and the bend runs out before the loop boundary.
  for(const fold of [true,false]){
   const weights:number[]=[]
   const pulses:Record<string,number[][]>={
    listen:[[.27,-.49],[.54,.24],[1.93,.37],[2.34,-.18]],
    reach:[[.36,-.44],[.89,.34],[2.19,.41],[2.55,-.14]],
    bow:[[.22,-.31],[.83,.59],[1.36,.53],[2.32,-.61],[2.86,.39]],
    flick:fold?[[.28,-1],[.67,.68],[1.52,-.56]]:[[.05,1],[.35,-.7],[1.07,.9]],
    startle:fold?[[.29,-.72],[.52,1.1],[1.12,-.48]]:[[.11,.62],[.41,-1.22],[.93,.36]],
    delight:fold?[[.28,.82],[.8,-.67],[1.76,.58]]:[[.2,-.81],[.66,1.07],[1.24,-.69]],
    doubt:fold?[[.3,.64],[1.54,-1]]:[[.03,-.56],[.74,.86],[2.1,.41]]
   }
   if(!pulses[id])continue
   for(const t of times){
    let amount=0
    for(const [start,power] of pulses[id]){
     const q=t-start-(fold?.064:0)
     if(q>0)amount+=power*Math.sin(q*(fold?11:16))*Math.exp(-q*(fold?4.1:5.5))
    }
    amount=T.MathUtils.clamp(amount*(fold?1.42:1.19)*(1-phase(t,duration-.25,duration)),-1,1)
    weights.push(Math.max(0,amount),Math.max(0,-amount))
   }
   for(const e of ears)if(e.fold===fold)tracks.push(new T.NumberKeyframeTrack(e.mesh.name+'.morphTargetInfluences',times,weights))
  }
  return new T.AnimationClip(title,duration,tracks)
 })
 apply('',0)
 // A held pose is a constant clip, so the inspector, exported GLB and
 // local study all use the same shoulder, elbow and wrist rotations.
 function standing(armsOut:boolean){
  const tracks:T.KeyframeTrack[]=[]
  for(const [side,sign] of [['L',1],['R',-1]] as const){
   const pose={Shoulder:armsOut?Math.PI/2:.34, Elbow:armsOut?0:-.045, Wrist:armsOut?0:-.22}
   for(const [name,angle] of Object.entries(pose)){
    const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),sign*angle).toArray()
    tracks.push(new T.QuaternionKeyframeTrack(name+side+'.quaternion',[0,1],[...q,...q]))
   }
  }
  return new T.AnimationClip(armsOut?'Arms out':'Stand',1,tracks)
 }
 const held=['stand','arms']
 const loops=['walk','stride','crossing',...held]
 clips.push(walkClip(root,false,ears,true))
 takes.push(['crossing','Stage walk',clips[clips.length-1].duration])
 clips.unshift(walkClip(root,true,ears),walkClip(root,false,ears))
 takes.unshift(['walk','Walk around',clips[0].duration],['stride','Walk in place',clips[1].duration])
 clips.unshift(standing(false),standing(true))
 takes.unshift(['stand','Stand',1],['arms','Arms out',1])
 clips.forEach((clip,i)=>addExpression(clip,takes[i][0]))
 root.updateMatrixWorld(true)
 for(const side of ['L','R'])get('Knee'+side).attach(get('Foot'+side))
 root.animations=clips
 const mixer=new T.AnimationMixer(root)
 const observers=new Set<(id:string)=>void>()
 let active='idle',remaining=0,clothTime=0
 function stop(){
  mixer.stopAllAction();apply('',0);remaining=0;active='idle';observers.forEach(fn=>fn(active))
 }
 function play(id:string){
  stop()
  if(id==='cloth'){
   const test=clips.find(c=>c.name==='Coat pull')
   if(!test)return
   mixer.clipAction(test).reset().setLoop(T.LoopOnce,1).play()
   mixer.update(0)
   active=id;remaining=test.duration;clothTime=0;observers.forEach(fn=>fn(id))
   return
  }
  const target=id==='rigArm'?'wave':id==='rigLeg'?'stride':id
  const i=takes.findIndex(t=>t[0]===target);if(i<0)return
  const loop=loops.includes(id)||target!==id
  active=id;remaining=loop?Infinity:clips[i].duration
  mixer.clipAction(clips[i]).reset().setLoop(loop?T.LoopRepeat:T.LoopOnce,loop?Infinity:1).play()
  mixer.update(0)
  observers.forEach(fn=>fn(active))
 }
 const stride=clips[takes.findIndex(([id])=>id==='stride')]
 const controller={
  actions:takes.map(([id,label])=>({id,label,loop:loops.includes(id)})),play,stop,
  get active(){return active},
  get clothTime(){return clothTime},
  seekPull(t:number){
   if(active!=='cloth')play('cloth')
   const test=clips.find(c=>c.name==='Coat pull')
   if(!test)return
   clothTime=T.MathUtils.clamp(t,0,2.4)
   remaining=test.duration-clothTime
   mixer.clipAction(test).time=clothTime
   mixer.update(0)
  },
  get phase(){return (active==='stride'||active==='rigLeg')?mixer.clipAction(stride).time/stride.duration:0},
  seekStride(fraction:number){
   if(active!=='stride'&&active!=='rigLeg')play('rigLeg')
   const action=mixer.clipAction(stride)
   action.time=T.MathUtils.clamp(fraction,0,1)*stride.duration
   mixer.update(0)
  },
  subscribe(fn:(id:string)=>void){observers.add(fn);fn(active);return ()=>observers.delete(fn)}
 }
 root.userData.tick=(dt:number)=>{
  if(active==='idle'||held.includes(active))return
  mixer.update(dt);remaining-=dt
  if(active==='cloth')clothTime+=dt
  if(remaining<=0){
   if(active==='cloth')play('arms')
   else stop()
  }
 }
 function setClothClip(clip:T.AnimationClip){
  clip.tracks.push(...clips[1].tracks.map(track=>track.clone()))
  clips.push(clip)
  controller.actions.push({id:'rigArm',label:'Arm rig',loop:true},{id:'rigLeg',label:'Leg rig',loop:true})
  controller.actions.splice(2,0,{id:'cloth',label:'Coat pull',loop:false})
 }
 Object.defineProperty(root.userData,'sculptRuntime',{value:{animationController:controller,parts,setClothClip}})
}
