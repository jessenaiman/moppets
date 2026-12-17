import * as T from 'three';
import {part} from './forms';
import {textile} from './fabric';

// A continuous turned profile. Y is measured from the attachment point.
export function knit(profile:number[][], ribs=0, amplitude=0, stretch=1) {
  const curve=new T.SplineCurve(profile.map(([r,y])=>new T.Vector2(r,y)));
  const g = new T.LatheGeometry(curve.getPoints((profile.length-1)*5),ribs ? ribs*8 : 48);
  const a=g.getAttribute('position'), uv=g.getAttribute('uv');
  for(let i=0;i<a.count;i++){
    const theta=uv.getX(i)*2*Math.PI;
    const f=1+amplitude*(Math.cos(ribs*theta)+.21*Math.cos(2*ribs*theta));
    a.setXYZ(i,a.getX(i)*f,a.getY(i),a.getZ(i)*f*stretch);
  }
  g.computeVertexNormals();
  return g;
}
function joint(parent:T.Object3D,name:string,x:number,y:number,z:number){
  const bone=new T.Bone();
  bone.name=name;bone.position.set(x,y,z);parent.add(bone);
  return bone;
}
export function sleeve(cabinet:T.Group,side:-1|1,wireframe:boolean) {
  const s=side===1?'L':'R', angle=side*.73;
  const cloth=textile('mustard-knit',5,4,wireframe);
  const wool=textile('glove',5,3,wireframe);
  const shoulder=joint(cabinet,'Shoulder'+s+'Bone',side*.149,.310,.004);
  const elbow=joint(shoulder,'Forearm'+s+'Bone',Math.sin(angle)*.095,-Math.cos(angle)*.095,0);
  const hand=joint(elbow,'Hand'+s+'Bone',Math.sin(angle)*.158,-Math.cos(angle)*.158,0);
  const tube=knit([[0,-.203],[.031,-.2],[.038,-.19],[.037,-.17],[.037,-.11],[.038,-.072],[.036,-.024],[.04,0],[.029,.019],[0,.026]],18,.055);
  // Five stations spread the bend over a 106 mm band. Each intermediate
  // joint follows the tangent of the sewn sleeve rather than a rigid hinge.
  const axis=elbow.position.clone().normalize();
  const span=.053;
  const helpers=[.25,.5,.75].map((t,i)=>{
    const q=elbow.position.clone().addScaledVector(axis,span*(2*t-1));
    return joint(shoulder,'Sleeve'+s+'Bend'+i,q.x,q.y,q.z);
  });
  const chain=[shoulder,...helpers,elbow];
  const weights=[],idx=[],pos=tube.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    const t=T.MathUtils.clamp((-pos.getY(i)-.095+span)*2/span,0,4);
    const j=Math.min(3,Math.floor(t));
    idx.push(j,j+1,0,0);weights.push(1-(t-j),t-j,0,0);
  }
  tube.rotateZ(angle).translate(...shoulder.position.toArray());
  tube.setAttribute('skinIndex',new T.Uint16BufferAttribute(idx,4));
  tube.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  const arm=new T.SkinnedMesh(tube,cloth);
  arm.name='Rib knit sleeve '+s; arm.frustumCulled=false;
  cabinet.add(arm);
  // Inverse binds are local to the cabinet. Use the cabinet as identity while binding.
  shoulder.updateMatrixWorld(true);
  const inv=chain.map(b=>b.matrixWorld.clone().invert().multiply(cabinet.matrixWorld));
  arm.bind(new T.Skeleton(chain,inv),new T.Matrix4());
  const lowerAxis=new T.Vector3();
  const bend=()=>{
    lowerAxis.copy(axis).applyQuaternion(elbow.quaternion);
    helpers.forEach((bone,i)=>{
      const u=(i+1)/4;
      bone.position.copy(elbow.position)
        .addScaledVector(axis,-span*(1-u)*(1-u))
        .addScaledVector(lowerAxis,span*u*u);
      bone.quaternion.identity().slerp(elbow.quaternion,u);
    });
  };
  const knitBrown=textile('wrist',4,1.3,wireframe);
  knitBrown.color.setHex(0xf7efe2);
  const wrist=part(elbow,'Wrist '+s,knit([[0,-.16],[.026,-.154],[.026,-.08],[0,-.07]],32,.008),knitBrown);
  wrist.rotation.z=angle;
  const glove=new T.Group();glove.name='Glove '+s;
  glove.rotation.order='ZXY';
  glove.rotation.z=angle+(side===1?.10:.21);glove.rotation.y=side===1?.10:1.07;
  glove.rotation.x=side===1?-.08:-.27;
  hand.add(glove);
  part(glove,'Rolled cuff '+s,knit([[0,-.015],[.034,-.014],[.040,-.009],[.041,0],[.039,.009],[.034,.013],[0,.014]],30,.015),wool);
  part(glove,'Knit palm '+s,knit([[0,-.087],[.028,-.083],[.043,-.068],[.044,-.042],[.04,-.023],[.031,-.01],[.027,.003],[0,.006]],36,.006,.60),wool);
  // Three separate rounded fingers and a short outward thumb, as in the exploded plate.
  const fingerMat=textile('glove',2.5,2.1,wireframe);
  for(let index=0;index<3;index++){
    const len=[.064,.077,.069][index], x=side*(index-1)*.027;
    const f=part(glove,['Little','Middle','Index'][index]+' finger '+s,
      knit([[0,-len],[.008,-len+.002],[.014,-len+.008],[.016,-len+.018],[.016,-.018],[.017,.001],[.012,.014],[0,.018]],16,.007,.95),fingerMat,x,-.061,.002);
    f.rotation.z=side*(index-1)*.067;
    f.rotation.x=side===1?-.09:-.28;
  }
  const thumb=part(glove,'Thumb '+s,knit([[0,-.083],[.008,-.081],[.014,-.069],[.017,-.053],[.021,-.023],[.023,.002],[0,.016]],16,.008),fingerMat,.017*side,-.039,.005);
  thumb.rotation.order='ZXY';
  thumb.rotation.z=side*1.04;
  thumb.rotation.x=side===1?-.25:-.49;
  return bend;
}
