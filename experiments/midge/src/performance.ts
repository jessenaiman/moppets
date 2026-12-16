import * as T from 'three'

export const takes = [
 ['idle','Watching the lights',6],
 ['discover','Excited discovery',3.6],
 ['double','Confused double take',3.8],
 ['proud','Proud introduction',4.5],
 ['fault','Malfunction & recovery',5.2]
] as const
export type Take=typeof takes[number][0]
export type Face='Acting'|'Curious'|'Delighted'|'Worried'|'Sleepy'
const pi=Math.PI
type Cue=[number,number]
function sample(t:number,keys:Cue[]){
 for(let i=1;i<keys.length;i++){
  const [b,y]=keys[i], [a,x]=keys[i-1]
  if(t<=b){
   const u=T.MathUtils.clamp((t-a)/(b-a),0,1)
   return T.MathUtils.lerp(x,y,u*u*(3-2*u))
  }
 }
 return keys[keys.length-1][1]
}

// Time in seconds. A glance leads a head turn. At the reversal the scarf
// trails the head, and the spring meter keeps moving past the stop.
function pose(id:Take,t:number){
 const key=(...k:Cue[])=>sample(t,[[0,0],...k])
 const blink=(...times:number[])=>Math.max(0,...times.map(b=>sample(t,[[b-.061,0],[b,.995],[b+.032,.995],[b+.119,0]])))
 let lift=0,yaw=0,pitch=0,tilt=0,sway=0,lean=0,gaze=0,look=0,lid=0,grin=0,surprise=0,arch=0,question=0
 let left=0,right=0,reach=0,wave=0,needle=0,flick=0,blinkR=0
 const cycle=Math.sin(pi*t/1.5)
 if(id==='idle'){
  const watch=(u:number)=>sample(u,[[0,0],[1.13,0],[1.47,-1],[2.65,-1],[3.02,-.3],[3.44,-.3],[3.77,.22],[5.1,.22],[5.65,0]])
  yaw=.31*watch(t-.15);gaze=.71*watch(t+.1)
  lift=.031*cycle;tilt=.044*Math.sin(pi*t/3);pitch=-cycle*.028
  sway=.033*Math.sin(pi*t/3);look=-.22*key([2,0],[2.4,1],[3.6,1],[4,0])
  left=cycle*.04;right=-cycle*.03;needle=.092*cycle+.09*watch(t-.28)
  lid=blink(1.24,4.29);arch=-watch(t)*.04;grin=.05*cycle
 }else if(id==='discover'){
  const pop=(u:number)=>sample(u,[[0,0],[.29,0],[.52,-.3],[.81,1.14],[1.04,.89],[1.31,1],[2.38,1],[2.93,.28],[3.31,-.04],[3.6,0]])
  const p=pop(t)
  lift=key([.27,0],[.51,-.173],[.79,.127],[1.02,-.069],[1.31,.063],[1.7,.028],[2.31,.061],[2.93,-.064],[3.6,0])
  gaze=key([.115,.27],[.44,.26],[.66,-.042],[2.46,.057],[3.6,0])
  yaw=.272*p;pitch=-.225*p;tilt=.14*p;lean=-.055*p;sway=.09*p
  left=1.47*pop(t-.07);right=.59*pop(t-.14);reach=.47*p
  wave=.2*Math.sin(12*t)*key([.79,0],[1.05,1],[1.98,1],[2.45,0])
  surprise=key([.19,1],[.59,1],[.92,0]);grin=1.18*p;arch=.096*p
  needle=.31*p+.17*Math.sin(t*23)*key([.65,0],[.85,1],[1.55,0])
  lid=blink(.5,2.66)
 }else if(id==='double'){
  const check=(u:number)=>sample(u,[[0,0],[.3,.18],[.6,.12],[.83,-.66],[1.12,-.55],[1.43,.49],[1.57,.4],[1.78,-.91],[2,-.71],[2.9,-.68],[3.32,.06],[3.8,0]])
  yaw=check(t)*.802;gaze=check(t+.142)*1.01
  const q=key([.6,0],[.88,.6],[1.37,0],[1.7,1],[2.18,1],[2.41,.64],[3,1],[3.69,0])
  question=q;arch=.057*q;surprise=q;look=-.27*q
  tilt=key([.7,-.042],[.9,.08],[1.46,-.137],[1.85,.07],[2.25,.19],[2.96,.19],[3.58,0],[3.8,0])
  lift=-.117*q;lean=.101*q;sway=.135*check(t-.09)
  left=.44*q;right=.2*q;reach=.5*q;lid=blink(.64,1.42,2.95);blinkR=.37*q;needle=1.23*check(t-.1)
 }else if(id==='proud'){
  const show=(u:number)=>sample(u,[[0,0],[.43,-.14],[.92,1.06],[1.25,.92],[1.63,1],[2.08,.98],[2.8,.2],[3.31,.22],[3.85,.71],[4.5,0]])
  const bow=key([2,0],[2.34,-.09],[2.87,1],[3.19,.99],[3.69,-.09],[4.25,0])
  const p=show(t)
  left=1.02*show(t-.05);right=.87*show(t-.15);reach=.49*p+.7*bow
  yaw=.261*p-.118*bow;tilt=-.1*p+.06*bow;lean=.33*bow-.057*p
  lift=.088*p-.168*bow;pitch=.194*bow-.168*p;arch=.035*p
  lid=Math.max(blink(.41,3.53),bow*.99);grin=.48*p-.2*bow;needle=.24*p-.84*bow
  gaze=-.34*p;look=-.192*p;wave=.22*show(t-.19)
 }else{
  const jam=key([.44,0],[.58,1],[.79,.42],[.92,1],[1.54,1],[1.66,0],[2.91,0],[3.13,.7],[3.4,0])
  const stop=key([1.41,0],[1.66,1.04],[1.83,.86],[2.08,1],[2.81,1],[3.04,.88],[3.23,-.35],[3.55,.18],[3.87,-.047],[4.18,0])
  const shudder=jam*Math.sin(34*t),rattle=jam*Math.sin(23*t+.7)
  lift=.072*shudder-.183*stop;lean=.156*stop-.039*shudder
  yaw=.241*rattle-.234*stop;tilt=.121*shudder-.227*stop;pitch=.187*stop+.109*rattle
  left=jam*(.96+.35*shudder)-.22*stop;right=jam*(.58-.27*rattle)-.24*stop;reach=.29*jam
  wave=.57*rattle;needle=-1.42*stop+.67*shudder-.32*jam
  flick=.23*rattle;lid=Math.max(blink(.29,3.37,3.66,4.69),stop,.57*jam);blinkR=.37*rattle
  surprise=jam+.4*stop;arch=.072*jam-.049*stop
  gaze=.29*rattle-.27*stop;look=-stop*.68;question=-jam
  grin=key([3.66,0],[4.1,.87],[4.56,.7],[5.2,0])
 }
 return {lift,yaw,pitch,tilt,sway,lean,gaze,look,lid,grin,surprise,arch,question,left,right,reach,wave,needle,flick,blinkR}
}
export function direct(root:T.Group,n:Record<string,T.Group>){
 const head=new T.Group()
 head.name='Neck';head.position.set(0,2.04,0);n.chest.add(head);head.add(n.shell)
 n.shell.position.set(0,0,.43)
 const knot=new T.Group();knot.name='Knot';knot.position.set(-.68,0,.09)
 n.scarf.add(knot);knot.add(n.tail);n.tail.position.sub(knot.position)
 const lid=[root.getObjectByName('Lid-1')!,root.getObjectByName('Lid1')!]
 const tongue=root.getObjectByName('Tongue')!
 const clamps=([-1,1] as const).map((s,i)=>{
  const part=(key:string)=>n[key+(s===1?'':'-right')]
  return {s,eye:part('pupil'),brow:part('brow'),arm:part('conduit'),hand:part('glove'),leg:part('leg'),lid:lid[i]}
 })
 const actuators=[head,knot,n.chest,n.pointer,n.mouth,n.sensor,tongue,...clamps.flatMap(c=>[c.eye,c.brow,c.arm,c.hand,c.leg,c.lid])]
 function apply(id:Take,t:number,face:Face='Acting'){
  const a=pose(id,t),lag=pose(id,Math.max(0,t-.133)),last=pose(id,Math.max(0,t-.273))
  if(face!=='Acting'){
   a.arch=face==='Delighted'?.077:face==='Curious'?.05:0
   a.question=face==='Worried'?1:face==='Curious'?-.72:0
   a.surprise=face==='Worried'?.86:0
   a.grin=face==='Delighted'?1.25:face==='Sleepy'?-.28:0
   a.lid=face==='Sleepy'?.67:0;a.blinkR=face==='Curious'?.24:0
   a.gaze=face==='Curious'?-.66:-.07;a.look=face==='Sleepy'?-.46:-.064
  }
  n.chest.position.set(a.sway,2.23+a.lift,.11*a.lean)
  n.chest.rotation.set(a.lean,0,-a.sway*.34)
  head.rotation.set(a.pitch,a.yaw,a.tilt,'YXZ')
  n.sensor.position.y=1+Math.max(-.04,Math.min(.048,a.lift-lag.lift))
  knot.rotation.set(.06*a.needle,lag.yaw*.41,.53*(lag.tilt-last.tilt)+.56*(lag.lift-last.lift)+lag.flick+.03*Math.sin(t*2*pi/1.5))
  n.pointer.rotation.z=T.MathUtils.clamp(-.62-a.needle,-.91,.91)
  n.mouth.scale.set(1-.49*a.surprise+.16*a.grin,1+.35*a.surprise+1.07*a.grin,1)
  n.mouth.position.y=-.535+.009*a.grin
  tongue.position.y=-.078+.004*a.grin
  for(const {s,eye,brow,arm,hand,leg,lid} of clamps){
   const raised=s===1?a.left:a.right,delayed=s===1?lag.left:lag.right
   arm.rotation.set(-a.reach*.59,-s*a.reach*.46,s*(.682+raised),'YZX')
   hand.rotation.set(-.14*delayed,.24*s*delayed,s*(a.wave+(delayed-raised)*.56))
   leg.rotation.z=.19*s-a.sway*1.16
   leg.rotation.x=-a.lean
   leg.position.y=-.65-a.lift*.43
   eye.rotation.set(-.38-a.look,.367+a.gaze,0,'YXZ')
   lid.rotation.x=-1.47+T.MathUtils.clamp(a.lid+(s<0?a.blinkR:0),0,1)*3.02
   brow.position.y=.546+(s<0?.022:0)+a.arch+s*.056*a.question
   brow.rotation.z=-s*(s===1?.236:.54)+a.question*.32
  }
 }
 // Bake the same authored performances for the native controller and glTF.
 // Overshoot and overlap are sampled here, never accumulated per render frame.
 const clips=takes.map(([id,label,duration])=>{
  const times:number[]=[],tracks:T.KeyframeTrack[]=[]
  const frames=Math.round(30*duration)
  const channels=actuators.flatMap(node=>(['position','quaternion','scale'] as const).map(prop=>({node,prop,values:[] as number[]})))
  for(let f=0;f<=frames;f++){
   const t=duration*f/frames;times.push(t)
   apply(id,f===frames?0:t)
   for(const ch of channels)ch.values.push(...ch.node[ch.prop].toArray())
  }
  for(const {node,prop,values} of channels){
   const size=prop==='quaternion'?4:3
   if(values.every((x,i)=>Math.abs(x-values[i%size])<1e-7))continue
   const Track=size===4?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
   tracks.push(new Track(node.name+'.'+prop,times,values))
  }
  return new T.AnimationClip(label,duration,tracks)
 })
 apply('idle',0)
 root.animations=clips
 const mixer=new T.AnimationMixer(root)
 const listeners=new Set<(id:string)=>void>()
 let active:Take='idle',time=0,face:Face='Acting',paused=false
 const controller={
  get active(){return active},get time(){return time},get paused(){return paused},
  actions:takes.map(([id,label])=>({id,label,loop:id==='idle'})),
  subscribe(cb:(id:string)=>void){listeners.add(cb);cb(active);return ()=>listeners.delete(cb)},
  play(id:Take){
   const j=takes.findIndex(x=>x[0]===id)
   if(j<0)return
   mixer.stopAllAction();apply('idle',0);active=id;time=0;paused=false
   const action=mixer.clipAction(clips[j]).reset()
   action.setLoop(j===0?T.LoopRepeat:T.LoopOnce,j===0?Infinity:1)
   action.clampWhenFinished=true;action.play();mixer.update(0)
   listeners.forEach(cb=>cb(id))
  },
  stop(){this.play('idle');paused=true},
  pause(value:boolean){paused=value},
  expression(value:Face){face=value;apply(active,time,face)},
  seek(id:Take,t:number){this.play(id);paused=true;time=t;mixer.setTime(t);if(face!=='Acting')apply(id,t,face);root.updateMatrixWorld(true)},
  advance(dt:number){
   if(paused)return
   time+=dt
   const duration=takes.find(x=>x[0]===active)![2]
   if(active!=='idle'&&time>=duration){controller.play('idle');return}
   time%=duration
   mixer.update(dt)
   if(face!=='Acting')apply(active,time,face)
  }
 }
 root.userData.tick=(dt:number)=>controller.advance(dt)
 return {animationController:controller,actuators,clips,apply,mixer}
}
