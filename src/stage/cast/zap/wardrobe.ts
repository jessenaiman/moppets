import * as T from "three";
import {textile} from "./fabric";
import {part,raised,panel,seam} from "./forms";
import {bindFrontPanels} from './vestDynamics';
import {TessellateModifier} from 'three/examples/jsm/modifiers/TessellateModifier.js';

function sideOffset(y:number,z:number) {
  const profile=.009*(1-(z/.08)**2)+.013*(1-T.MathUtils.smoothstep(y,.13,.32));
  return .139+profile+.0018*Math.cos(122*y+38*z)*Math.sin(z*42);
}

export function dress(p:T.Group,wireframe=false) {
  const firstPanel=p.children.length;
  const cloth=textile("suede-vest",1,1,wireframe);
  const thread=new T.MeshStandardMaterial({color:0xf0c495,roughness:.87,wireframe});
  function stitch(a:number[],b:number[],count:number,label:string) {
    const at=(u:number)=>a.map((x,j)=>x+(b[j]-x)*u);
    for(let i=0;i<count;i++){
      const mid=at((i+.5)/count);
      mid[2]+=a[2]<0&&b[2]<0?-.001:.001;
      const t=seam(p,label+' '+i,thread,[at((i+.13)/count),mid,at((i+.84)/count)],.00115);
      t.userData.explodeWithParent=true;
    }
  }
  function sew(shape:T.Shape,z:number,d:number,b:number,name:string){
    const g=raised(shape,d,b),uv=g.getAttribute('uv'),a=g.getAttribute('position'),n=g.getAttribute('normal');
    for(let i=0;i<a.count;i++){
      // Follow the turn around the side seam without projecting the arm onto the vest.
      const side=Math.abs(n.getX(i))>.72,cap=Math.abs(n.getY(i))>.72;
      uv.setXY(i,(side?a.getZ(i):a.getX(i))/.044,(cap?a.getZ(i):a.getY(i))/.044);
    }
    return part(p,name,g,cloth,0,0,z);
  }
  const back=new T.Shape();
  back.moveTo(-.162,.119);back.lineTo(-.092,.119);back.lineTo(-.092,.27);
  back.quadraticCurveTo(-.092,.294,-.069,.294);back.lineTo(.069,.294);
  back.quadraticCurveTo(.092,.294,.092,.27);back.lineTo(.092,.119);
  back.lineTo(.162,.119);back.lineTo(.145,.354);
  back.quadraticCurveTo(0,.375,-.145,.354);back.closePath();
  sew(back,-.084,.01,.004,'Vest back • hatch opening');
  sew(panel(.292,.036,.011,0,.357),-.093,.018,.004,'Turned back collar');
  for(const sign of [-1,1]){
    const s=sign===1?'L':'R';
    const panelShape=new T.Shape();
    panelShape.moveTo(.097,.117);
    panelShape.quadraticCurveTo(.099,.118,.101,.13);
    panelShape.lineTo(.094,.309);panelShape.lineTo(.138,.368);
    panelShape.quadraticCurveTo(.16,.353,.147,.295);
    panelShape.quadraticCurveTo(.145,.245,.17,.138);
    panelShape.quadraticCurveTo(.173,.129,.164,.128);panelShape.closePath();
    const body=sew(panelShape,.065,.016,.005,'Open vest '+s);
    const side=panel(.152,.231,.016,0,.244);
    const opening=new T.Path();
    opening.absellipse(0,.307,.046,.045,0,2*Math.PI,true,0);
    side.holes.push(opening);
    const gusset=sew(side,0,.011,.003,'Side seam '+s);
    const geo=new TessellateModifier(.014,9).modify(gusset.geometry);
    gusset.geometry=geo;
    geo.rotateY(Math.PI/2);
    const pos=geo.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),z=pos.getZ(i);
      pos.setX(i,pos.getX(i)+sideOffset(y,z));
    }
    geo.computeVertexNormals();
    const rim=(a:number,r:number)=>[sign*(.160+.007*Math.sin(a)**2),.307+r*Math.sin(a),r*Math.cos(a)];
    seam(p,'Bound armhole '+s,cloth,Array.from({length:33},(_,i)=>rim(i*Math.PI/16,.046)),.0048);
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10;
      seam(p,'Armhole stitch '+s+i,thread,[rim(a,.045),rim(a+.018,.049),rim(a+.04,.053)],.00095);
    }
    for(let j=0;j<12;j++){
      const z=(j-5.5)*.011;
      const stitchAt=(a:number,depth:number)=>[sign*(sideOffset(.138,a)+depth),.138,a];
      seam(p,'Side hem '+s+j,thread,[stitchAt(z-.004,.013),stitchAt(z,.015),stitchAt(z+.004,.013)],.0012);
    }
    const collar=new T.Shape();
    collar.moveTo(.079,.316);collar.quadraticCurveTo(.08,.331,.141,.373);
    collar.quadraticCurveTo(.149,.378,.152,.36);collar.lineTo(.164,.32);
    collar.lineTo(.118,.284);collar.closePath();
    const fold=sew(collar,.083,.015,.006,'Folded lapel '+s);
    if(sign<0)for(const o of [body,gusset,fold]){
      const g=o.geometry;g.scale(-1,1,1);
      const attr=g.attributes;
      for(let j=0;j<attr.position.count;j+=3)for(const a of Object.values(attr)){
        for(let k=0;k<a.itemSize;k++){
          const val=a.getComponent(j,k);
          a.setComponent(j,k,a.getComponent(j+1,k));a.setComponent(j+1,k,val);
        }
      }
    }
    stitch([sign*.106,.123,.086],[sign*.097,.313,.086],15,'Whip stitch '+s);
    stitch([sign*.103,.123,.086],[sign*.165,.134,.086],6,'Hem '+s);
    stitch([sign*.12,.29,.104],[sign*.162,.323,.104],5,'Lapel seam '+s);
    const x=sign*.131, y=sign===1?.194:.254;
    const patch=textile('cream-felt',1.7,2,wireframe);
    patch.color.setHex(sign===1?0xc4a582:0x77503a);
    const square=part(p,'Repair '+s,raised(panel(.045,.056,.003),.004,.0015),patch,x,y,.086);
    square.rotation.z=sign*.094;
    stitch([sign*.097,.132,-.088],[sign*.098,.27,-.088],11,'Hatch edging '+s);
    stitch([sign*.098,.125,-.088],[sign*.156,.125,-.088],5,'Back hem '+s);
    stitch([sign*.008,.345,-.097],[sign*.142,.345,-.097],12,'Back collar '+s);
    const mended=part(p,'Back repair '+s,raised(panel(.030,.025,.003),.004,.0015),patch,sign*.113,.311,-.09);
    mended.rotation.z=sign*.23;
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      seam(p,'Darning '+s+i,thread,[[sign*.113+.010*Math.cos(a),.311+.009*Math.sin(a),-.091],
        [sign*.113+.015*Math.cos(a),.311+.014*Math.sin(a),-.093],
        [sign*.113+.020*Math.cos(a),.311+.018*Math.sin(a),-.087]],.0012);
    }
    for(const v of [-1,1]){
      for(let i=-1;i<=1;i++){
        const dx=i*.014,dy=i*.018;
        seam(p,'Patch hem '+s+v+i,thread,[[x+dx-.002,y+.023*v,.091],[x+dx,y+.028*v,.094],[x+dx+.001,y+.035*v,.086]],.00145);
        seam(p,'Patch loop '+s+v+i,thread,[[x+.017*v,y+dy,.091],[x+.023*v,y+dy+.001,.094],[x+.029*v,y+dy+.002,.086]],.00145);
      }
    }
  }
  // Two independent drape shapes in cabinet coordinates. Stitch vertices share
  // the fabric displacement so the patch edges follow the panel under load.
  const pieces=p.children.slice(firstPanel) as T.Mesh[];
  const applySolver=bindFrontPanels(pieces);
  for(const mesh of pieces){
    mesh.userData.garment=true;
    const g=mesh.geometry;
    const pos=g.getAttribute('position') as T.BufferAttribute;
    const gather=pos.clone(),swing=pos.clone();
    const point=new T.Vector3();
    for(let i=0;i<pos.count;i++){
      point.fromBufferAttribute(pos,i).applyQuaternion(mesh.quaternion).add(mesh.position);
      const {x,y,z}=point,sign=Math.sign(x);
      const outer=T.MathUtils.smoothstep(Math.abs(x),.056,.154);
      const front=T.MathUtils.smoothstep(z,-.06,.06);
      const lift=outer*T.MathUtils.smoothstep(y,.14,.34);
      const edge=front*(1-T.MathUtils.smoothstep(y,.122,.288));
      const u=pos.getX(i),v=pos.getY(i),w=pos.getZ(i);
      gather.setXYZ(i,u+.004*sign*lift,v+.013*lift,w+.006*lift*front);
      swing.setXYZ(i,u+.009*sign*edge,v+.003*edge,w+.017*edge*(.8+.2*Math.cos(x*94)));
    }
    g.morphAttributes.position=[gather,swing];
    mesh.updateMorphTargets();
  }
  return (liftL:number,liftR:number,hemL:number,hemR:number,take:string,seconds:number)=>{
    const simulated=applySolver(take,seconds);
    for (const m of pieces){
      if(simulated && /^(Open vest|Whip stitch|Hem |Patch |Repair )/.test(m.name)){
        m.morphTargetInfluences![0]=m.morphTargetInfluences![1]=0;
        continue;
      }
      const l=m.name.endsWith(' L') || m.position.x>0 || (m.position.x===0 && m.geometry.attributes.position.getX(0)>0);
      const back=m.name.includes('back');
      m.morphTargetInfluences![0]=back?(liftL+liftR)*.5:l?liftL:liftR;
      m.morphTargetInfluences![1]=l?hemL:hemR;
    }
  };
}
