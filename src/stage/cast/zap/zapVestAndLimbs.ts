import * as T from 'three';
import {dress} from './wardrobe';
import {textile} from './fabric';
import {knit,sleeve} from './limbs';
import {part,seam} from './forms';

// Horizontal sections with an independent toe, heel and width. The sole lies on y=0.
type Section=[height:number,width:number,heel:number,toe:number];
function last(rows:Section[]){
  const n=64,vertices:number[]=[],uv:number[]=[],triangles:number[]=[];
  const power=(t:number)=>Math.sign(t)*Math.abs(t)**.81;
  rows.forEach(([y,w,heel,toe],j)=>{
    for(let k=0;k<=n;k++){
      const a=k/n*2*Math.PI;
      const u=power(Math.cos(a)), v=power(Math.sin(a));
      vertices.push(w*u*(1+.09*v),y,(heel+toe)*.5+(toe-heel)*v*.5);
      uv.push(k/n,j/(rows.length-1));
      const q=j*(n+1)+k;
      if(j&&k)triangles.push(q-n-2,q-1,q, q-n-2,q,q-n-1);
    }
  });
  const end=(rows.length-1)*(n+1);
  for(let k=1;k<n-1;k++)triangles.push(0,k,k+1,end,end+k+1,end+k);
  const g=new T.BufferGeometry();
  g.setIndex(triangles);g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  return g;
}
function buildLeg(pelvis:T.Group,side:-1|1,wireframe:boolean) {
  const s=side===1?'L':'R';
  const brown=textile('wrist',4,3,wireframe);brown.color.setHex(0xd6c2b2);
  const hip=new T.Group();hip.name='Hip'+s+'Bone';hip.position.set(.062*side,-.016,0);pelvis.add(hip);
  const leg=part(hip,'Wrapped leg '+s,knit([[0,-.125],[.028,-.124],[.026,-.078],[.027,-.043],[.027,0],[0,.01]],30,.015),brown);
  leg.rotation.z=.288*side;
  const shin=new T.Group();shin.name='Shin'+s+'Bone';shin.position.set(.028*side,-.098,0);hip.add(shin);
  const foot=new T.Group();foot.name='Trainer '+s;foot.position.y=-.126;foot.rotation.y=side*.365;shin.add(foot);
  const canvas=textile('canvas',9,2.6,wireframe);canvas.color.setHex(0x989da7);
  const gum=textile('cream-felt',12,1,wireframe);gum.color.setHex(0xe5d0b7);
  const cuffs=textile('cream-felt',6,1.4,wireframe);
  const eyelets=new T.MeshStandardMaterial({color:0x654533,metalness:.45,roughness:.6,wireframe});
  part(foot,'Crepe sole '+s,last([[0,.057,-.061,.133],[.002,.062,-.065,.14],[.008,.065,-.066,.143],[.022,.066,-.066,.143],[.029,.0655,-.065,.141],[.032,.064,-.064,.14],[.033,.061,-.062,.139]]),gum);
  part(foot,'Canvas upper '+s,last([[.03,.063,-.064,.14],[.038,.063,-.064,.138],[.047,.062,-.063,.13],[.055,.060,-.062,.117],[.063,.058,-.061,.095],[.071,.056,-.060,.078],[.079,.053,-.058,.067],[.093,.050,-.056,.053],[.105,.048,-.053,.048],[.122,.046,-.051,.045]]),canvas);
  part(foot,'Fleece collar '+s,knit([[0,-.014],[.042,-.013],[.050,-.009],[.052,-.003],[.051,.008],[.044,.014],[.03,.013],[0,.007]],28,.012,1.06),cuffs,0,.123,0);
  for(const [i,[y,z]] of [[.069,.083],[.08,.066],[.092,.054],[.104,.048]].entries()){
    const x=.030-.002*i;
    for(const sign of [-1,1]){
      const ring=part(foot,'Eyelet '+s+i+sign,new T.TorusGeometry(.006,.0017,7,18),eyelets,sign*x,y,z-.009);
      ring.rotation.set(-.65,.4*sign,0);
    }
    seam(foot,'Braided lace '+s+i,cuffs,[[-x,y,z-.011],[-x*.6,y+.003,z+.001],[0,y+.003,z+.005],[x*.6,y+.002,z+.001],[x,y,z-.011]],.0034);
  }
}
export function buildZapVestAndLimbs(pelvis:T.Group,cabinet:T.Group,wireframe=false){
  const drape=dress(cabinet,wireframe);
  const bends=([-1,1] as const).map(s=>{
    buildLeg(pelvis,s,wireframe);
    return sleeve(cabinet,s,wireframe);
  });
  return (...args:Parameters<typeof drape>)=>{
    drape(...args);
    for(const apply of bends)apply();
  };
}
