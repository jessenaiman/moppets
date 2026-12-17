import * as T from 'three';
import {part,V} from './forms';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export function chassisView(root:T.Group) {
  const hard=new T.MeshStandardMaterial({color:0x3a3430,roughness:.69});
  const brass=new T.MeshStandardMaterial({color:0xa27a4b,roughness:.38,metalness:.58});
  const socket=new T.MeshStandardMaterial({color:0x1b1916,roughness:.68});
  const exposed:T.Object3D[]=[],costume:T.Object3D[]=[],hands:T.Mesh[]=[];
  const node=(id:string)=>root.getObjectByName(id)!;
  const cabinet=node('CabinetBone');
  for (const c of cabinet.children) {
    if(c.userData.garment || c.name.startsWith('Rib knit sleeve'))costume.push(c);
  }
  for(const s of ['L','R']){
    const shoulder=node('Shoulder'+s+'Bone'),elbow=node('Forearm'+s+'Bone'),hand=node('Hand'+s+'Bone');
    for(const [a,b,r] of [[shoulder,elbow,.022],[elbow,hand,.021]] as const) {
      const len=b.position.length();
      const rod=part(a,'Wrapped strut '+a.name,new T.CylinderGeometry(r,r,len,24),hard);
      rod.quaternion.setFromUnitVectors(V(0,1,0),b.position.clone().normalize());
      rod.position.copy(b.position).multiplyScalar(.5);
      exposed.push(rod);
    }
    for(const [a,r] of [[shoulder,.038],[elbow,.027],[hand,.025]] as const) {
      exposed.push(part(a,'Bearing '+a.name,new T.SphereGeometry(r,28,14),socket));
      exposed.push(part(a,'Brass pin '+a.name,new T.CylinderGeometry(r*.48,r*.48,r*2.04,20),brass));
      exposed[exposed.length-1].rotation.x=Math.PI/2;
    }
    const shoe=node('Trainer '+s);
    costume.push(shoe,node('Rolled cuff '+s),node('Wrist '+s));
    const foot=part(node("Shin"+s+"Bone"),"Foot mount "+s,new RoundedBoxGeometry(.086,.045,.13,3,.012),hard,0,-.1035,.016);
    exposed.push(part(node("Shin"+s+"Bone"),"Ankle post "+s,new T.CylinderGeometry(.023,.025,.103,24),brass,0,-.052,0));
    exposed.push(foot);
    for(const id of ['Knit palm ','Little finger ','Middle finger ','Index finger ','Thumb ','Wrapped leg '])hands.push(node(id+s) as T.Mesh);
  }
  const original=hands.map(o=>o.material);
  let current:boolean|undefined;
  return (bare:boolean)=>{
    if(bare===current)return;
    current=bare;
    exposed.forEach(m=>m.visible=bare);
    costume.forEach(m=>m.visible=!bare);
    hands.forEach((m,i)=>{m.material=bare?hard:original[i]});
  };
}
