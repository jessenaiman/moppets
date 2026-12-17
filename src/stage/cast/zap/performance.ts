import * as T from 'three';
import {V} from './forms';
import {display,expressionRoll,type Face} from './faces';
import {chassisView} from './undressed';
import type {ZapChassisHandles} from './zapChassisAndLcd';

const step=(t:number,a:number,b:number)=>T.MathUtils.smoothstep(t,a,b);
const beat=(t:number,a:number,b:number,c:number,d:number)=>step(t,a,b)*(1-step(t,c,d));
const tau=Math.PI*2;
const actionLabels=[
  ['show','NeDO · wave & press'],['bare','Bare rig · wave & press'],['wave','Wave hello'],['press','Press red key'],
  ['hands','Open · fist · point'],['faces','LCD expressions'],['cloth','NeDO · fabric test'],
  ['signal','IR light & screen'],['still','Stand still']
];
type View={renderer:T.WebGLRenderer;camera:T.Camera};
function rigArm(root:T.Group,s:'L'|'R'){
  const node=(name:string)=>root.getObjectByName(name)!;
  const shoulder=node('Shoulder'+s+'Bone'),elbow=node('Forearm'+s+'Bone'),wrist=node('Hand'+s+'Bone');
  const glove=node('Glove '+s),rest=glove.quaternion.clone();
  const fingers=['Little','Middle','Index'].map(n=>node(n+' finger '+s) as T.Mesh);
  const thumb=node('Thumb '+s), thumbRest=thumb.quaternion.clone();
  const curls=fingers.map(f=>{
    const a=f.geometry.getAttribute('position') as T.BufferAttribute;
    const target=a.clone();
    for(let k=0;k<a.count;k++){
      // Bend around a fixed-radius knuckle. The proximal end stays sewn into the palm.
      const d=-a.getY(k),r=.030,z=a.getZ(k),q=Math.max(0,d)/r;
      if(d>0)target.setXYZ(k,a.getX(k),-(r-z)*Math.sin(q),r-(r-z)*Math.cos(q));
    }
    f.geometry.morphAttributes.position=[target];f.updateMorphTargets();
    return f.quaternion.clone();
  });
  function grip(close:number,point:number){
    fingers.forEach((f,i)=>{
      const c=i===2?close:Math.max(close,point);
      f.morphTargetInfluences![0]=c;
      f.quaternion.copy(curls[i]).multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),-.58*c));
    });
    thumb.quaternion.copy(thumbRest).slerp(new T.Quaternion().setFromEuler(new T.Euler(-.78,0,s==='L'?-.38:.38)),Math.max(close,.58*point));
  }
  function reset(){
    shoulder.rotation.set(0,0,0);elbow.rotation.set(0,0,0);wrist.rotation.set(0,0,0);glove.quaternion.copy(rest);grip(0,0);
  }
  return {glove,shoulder,elbow,wrist,rest,fingers,grip,reset};
}

export function directZap(root:T.Group,handles:ZapChassisHandles,drape:(l:number,r:number,hemL:number,hemR:number,take:string,seconds:number)=>void){
  const node=(s:string)=>root.getObjectByName(s)!;
  const left=rigArm(root,'L'),right=rigArm(root,'R');
  const body=node('CabinetBone'),red=node('Key 1') as T.Mesh;
  const show=display(handles.face);
  const expose=chassisView(root);
  const keys=body.children.filter(o=>!o.name.endsWith(' seat')&&/^(Key |Power|Volume|Channel|Green cue|Yellow cue|Select|.* rocker)/.test(o.name)) as T.Mesh[];
  const depths=keys.map(k=>k.position.z);
  let active='still',time=0,tapTime=0,tapped:T.Mesh|undefined;
  const listeners=new Set<(id:string)=>void>();
  function play(id:string){
    if(!actionLabels.some(([key])=>key===id))return;
    active=id;time=0;tapped=undefined;
    for(const f of listeners)f(active);
    pose(0);
  }
  function pose(t:number){
    const full=active==='show'||active==='bare';
    expose(active==='bare');
    const cycle=full?t%8:active==='wave'?t%4:active==='press'?4+t%4:0;
    const wave=beat(cycle,.42,1.19,2.9,3.73),reach=beat(cycle,4.28,5.16,5.91,6.88);
    const hit=beat(cycle,5.18,5.31,5.56,5.79);
    const demo=active==='hands'?t%6:0;
    const fist=beat(demo,.95,1.55,2.45,3.05),point=beat(demo,2.48,3.15,4.98,5.72);
    const handUp=beat(demo,.04,.85,5.2,5.96);
    const moving=full||active==='press'||active==='wave'||active==='hands';
    const breath=moving?Math.sin(tau*cycle/4):0;
    const high=Math.max(wave,handUp);
    const follow=beat(cycle,.55,1.31,3.02,3.96)+beat(demo,.15,1.05,5.34,5.99);
    const rebound=beat(cycle,4.45,5.4,6.05,7.18);
    left.reset();right.reset();
    body.rotation.set(-.04*reach,.08*wave-.065*reach,.052*wave-.028*reach+.009*breath);
    body.position.y=.020+.002*breath-.005*hit;
    if(full){
      const cue=beat(cycle,.12,.41,.54,.96)-beat(cycle,.63,1.08,1.22,1.83);
      const recoil=beat(cycle,5.44,5.65,5.80,6.38);
      body.rotation.x+=.085*cue-.14*recoil;
      body.rotation.y+=.12*cue+.14*recoil;
      body.rotation.z+=.045*cue+.04*recoil;
    }
    left.shoulder.rotation.set(.36*high,-.49*high,.015*breath+.81*high-.134*(1-high));
    left.wrist.rotation.y=.06*(1-high);
    left.elbow.rotation.z=high*(1.23+wave*.135*Math.sin(9*cycle));
    left.wrist.rotation.z=high*(.075+wave*.32*Math.sin(9*cycle-.78));
    left.glove.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(0,0,.9)),high);
    left.grip(fist,point);
    right.shoulder.rotation.z=.057+.093*wave;
    // The right index tip lands on the key in cabinet space, independent of body sway.
    if(reach>0){
      const {shoulder,elbow,wrist,glove,fingers}=right;
      const upper=elbow.position.length(),lower=wrist.position.length();
      const axis=elbow.position.clone().normalize();
      const finger=fingers[2];
      const facing=new T.Quaternion().setFromEuler(new T.Euler(0,.66,Math.PI/2,'YXZ'));
      const tip=V(0,-.069,0).applyQuaternion(finger.quaternion).add(finger.position).applyQuaternion(facing);
      const key=red.position.clone();key.z=depths[keys.indexOf(red)]+.0206-.006*hit;
      const dest=key.sub(tip).sub(shoulder.position);
      const dir=dest.clone().normalize(),dist=dest.length();
      const along=(upper*upper+dist*dist-lower*lower)/(2*dist);
      const pole=V(-1,0,.45);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
      const joint=dir.multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
      const q1=new T.Quaternion().setFromUnitVectors(axis,joint.clone().normalize());
      const q2=new T.Quaternion().setFromUnitVectors(axis,dest.sub(joint).normalize());
      shoulder.quaternion.slerp(q1,reach);
      elbow.quaternion.slerp(q1.clone().invert().multiply(q2),reach);
      glove.quaternion.slerp(q2.clone().invert().multiply(facing),reach);
      right.grip(0,reach);
    }
    if(active==='cloth'){
      // Raise each sleeve in turn. Hold the housing fixed so the hem lag is visible.
      const fold=(side:number,arm:typeof left,phase:number)=>{
        const lift=beat(phase,.1,.95,1.48,2.15);
        arm.shoulder.rotation.set(-.30*lift,-side*.25*lift,side*.68*lift);
        arm.elbow.rotation.set(-.86*lift,0,side*.55*lift);
        arm.grip(.35*lift,0);
        const release=Math.max(0,phase-1.5);
        const sway=beat(phase,.32,1.18,1.62,2.54);
        const ripple=.23*Math.sin(release*12)*Math.exp(-4*release);
        return [lift,1.65*sway+ripple];
      };
      const l=fold(1,left,t%5.6),r=fold(-1,right,(t+2.8)%5.6);
      drape(l[0],r[0],l[1],r[1],active,t);
    }else drape(high,.73*reach,follow*(.54+.14*Math.sin(9*cycle-1.3)),rebound*.7+.13*wave,active,t);
    let face:Face='happy';
    if(active==='signal')face=t%3.2<.45?'snow':t%3.2<1.36?'shock':'happy';
    else if(active==='faces')face=expressionRoll[Math.floor(t*1.3)%expressionRoll.length];
    else if(moving){
      if(wave>.2)face=cycle>1.8&&cycle<2.16?'wink':'happy';
      else if(cycle>=5.27&&cycle<5.55)face='snow';
      else if(cycle>=5.55&&cycle<6.25)face='shock';
      else if(cycle>=6.25&&cycle<6.88)face='wink';
      else if(reach>.09)face='puzzled';
      else if(fist>.3)face='squint';
      else if(point>.3)face='oh';
      else if(cycle>3.50&&cycle<3.70)face='flat';
    }
    const age=t-tapTime;
    if(age>1.35)tapped=undefined;
    keys.forEach((k,i)=>{k.position.z=depths[i]-.006*Math.max(k===red?hit:0,k===tapped?beat(age,0,.055,.15,.32):0)});
    if(tapped)face=expressionRoll[1+keys.indexOf(tapped)%(expressionRoll.length-1)];
    show(face);
    const s=t%3.2;
    const signal=active==='signal'?beat(s%.8,.025,.12,.41,.74):0;
    const flash=Math.max(hit,signal,tapped?1-step(age,.10,.48):0);
    const dim=active==='signal'?beat(s,1.96,2.18,2.71,3.0):beat(cycle,5.56,5.63,5.78,5.92);
    const colour=active==='signal'?[0xff2012,0xffab14,0x08ebff,0x4dff7d][Math.floor(s/.8)%4]
      :tapped?[0x28eeff,0xffb32c,0x5eff7d,0xb681ff][keys.indexOf(tapped)%4]
      :hit>.01?0xffb114:face==='shock'?0x27ccff:face==='wink'?0x34ff95:wave>.2?0x47ff93:0xff2012;
    handles.lens.emissive.setHex(colour);
    handles.lens.color.setHex(colour).multiplyScalar(.38);
    handles.lens.emissiveIntensity=(active==='signal'?.01:.12+.33*(1+breath))+2.4*flash;
    handles.face.color.setScalar(1-.8*dim+.13*flash);
  }
  const controller={
    actions:actionLabels.map(([id,label])=>({id,label,loop:true})),
    get active(){return active},play,stop:()=>play('still'),
    subscribe(f:(id:string)=>void){listeners.add(f);f(active);return ()=>listeners.delete(f)}
  };
  pose(0);
  root.userData.sculptRuntime={animationController:controller};
  root.userData.tick=(dt:number)=>{time+=Math.min(dt,.1);pose(time)};
  root.userData.mountViewerInteraction=({camera,renderer}:View)=>{
    const el=renderer.domElement,ray=new T.Raycaster(),down=new T.Vector2();
    const start=(e:PointerEvent)=>{down.set(e.clientX,e.clientY)};
    const release=(e:PointerEvent)=>{
      if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>4||e.button!==0)return;
      const r=el.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
      const first=ray.intersectObject(root,true)[0]?.object as T.Mesh;
      if(keys.includes(first)){tapped=first;tapTime=time}
    };
    el.addEventListener('pointerdown',start);el.addEventListener('pointerup',release);
    return ()=>{el.removeEventListener('pointerdown',start);el.removeEventListener('pointerup',release)};
  };
}
