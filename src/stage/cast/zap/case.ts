import * as T from 'three';
import {part,panel,raised} from './forms';
import {optics} from './optics';

// Map HD silhouette rows (floor 5809, crown 326) to metres. The cabinet sits .26 m above Y=0.
export const row = (y:number)=>(5809-y)*.88/5483-.26;
function outline(inset:number){
  const a=.158-inset,b=.138-inset,t=.620-inset,d=-.062+inset;
  const s=new T.Shape();
  s.moveTo(0,t);
  s.bezierCurveTo(.116,t,a,t-.022,a,t-.096);
  s.bezierCurveTo(a,.457,b,.391,b,.30);
  s.bezierCurveTo(b,.18,b+.002,.099,b+.002,.030);
  s.bezierCurveTo(b+.002,d+.018,.102,d,0,d);
  s.bezierCurveTo(-.102,d,-b-.002,d+.018,-b-.002,.030);
  s.bezierCurveTo(-b-.002,.099,-b,.18,-b,.30);
  s.bezierCurveTo(-b,.391,-a,.457,-a,t-.096);
  s.bezierCurveTo(-a,t-.022,-.116,t,0,t);
  return s;
}
function caseMaterial(wireframe:boolean){
  const c=document.createElement('canvas'); c.width=768;c.height=1536;
  const ctx=c.getContext('2d')!;
  let seed=404;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  ctx.fillStyle='#302d2a';ctx.fillRect(0,0,c.width,c.height);
  const edge=outline(.011).getSpacedPoints(880);
  for(let i=0;i<85000;i++){
    const p=edge[Math.floor(rand()*edge.length)], t=rand();
    const worn=i<20000;
    const x=worn?(p.x+.17)*2200+(rand()-.5)*25:rand()*768;
    const y=worn?(.63-p.y)*2200+(rand()-.5)*24:rand()*1536;
    ctx.fillStyle=worn?'rgba(197,139,85,'+(.04+t*.42)+')':rand()>.5?'#ac958421':'#09050357';
    ctx.fillRect(x,y,1+rand()*3,1+rand()*3);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return new T.MeshStandardMaterial({map,roughness:.74,wireframe});
}
function skin(s:T.Shape,z:number,depth:number,bevel:number,parent:T.Group,m:T.Material,label:string){
  const g=raised(s,depth,bevel), pos=g.getAttribute('position'),uv=g.getAttribute('uv');
  for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)+.17)*2200/768,1-(.63-pos.getY(i))*2200/1536);
  return part(parent,label,g,m,0,0,z);
}
export function buildCase(p:T.Group,wireframe:boolean){
  const mat=caseMaterial(wireframe), black=new T.MeshStandardMaterial({color:0x151210,roughness:.78,wireframe});
  const displayY=row(1167),irY=row(580);
  const front=outline(.011);
  front.holes.push(panel(.230,.108,.024,0,displayY),panel(.178,.057,.019,0,irY));
  skin(front,.014,.046,.011,p,mat,'Front shell');
  skin(outline(.004),-.004,.009,.002,p,black,'Case gasket');
  skin(outline(.014),-.057,.040,.014,p,mat,'Battery shell');
  return optics(p,displayY,irY,wireframe);
}
export function pad(p:T.Group,m:T.Material){
  const y=row(2314);
  for(let i=0;i<4;i++){
    const s=new T.Shape();
    s.moveTo(-.038,.046);
    s.quadraticCurveTo(0,.074,.038,.046);
    s.quadraticCurveTo(.043,.042,.037,.035);
    s.lineTo(.017,.015);
    s.quadraticCurveTo(.013,.011,.007,.013);
    s.quadraticCurveTo(0,.016,-.007,.013);
    s.quadraticCurveTo(-.013,.011,-.017,.015);
    s.lineTo(-.037,.035);
    s.quadraticCurveTo(-.043,.042,-.038,.046);
    const petal=part(p,['Up','Left','Down','Right'][i]+' rocker',raised(s,.010,.002),m,0,y,.071);
    petal.scale.set(.805,1.02,1);
    petal.rotation.z=i*Math.PI/2;
  }
  part(p,'Select',raised(panel(.023,.016,.006),.009,.002),m,0,y,.071);
}
