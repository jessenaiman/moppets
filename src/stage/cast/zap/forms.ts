import * as T from 'three';
export const V = (x:number,y:number,z:number)=>new T.Vector3(x,y,z);
export function part(p:T.Object3D,name:string,g:T.BufferGeometry,m:T.Material,x=0,y=0,z=0){
  const mesh=new T.Mesh(g,m);
  mesh.name=name;mesh.position.set(x,y,z);
  mesh.castShadow=mesh.receiveShadow=true;
  p.add(mesh);
  return mesh;
}
export function seam(p:T.Object3D,name:string,m:T.Material,points:number[][],radius:number){
  const path = new T.CatmullRomCurve3(points.map(([x,y,z])=>V(x,y,z)));
  return part(p,name,new T.TubeGeometry(path,Math.max(10,points.length*4),radius,7,false),m);
}
export function panel(w:number,h:number,r:number,cx=0,cy=0) {
  const a=cx-w/2,b=cx+w/2,l=cy-h/2,t=cy+h/2;
  const s=new T.Shape();
  s.moveTo(a+r,l); s.lineTo(b-r,l);
  s.quadraticCurveTo(b,l,b,l+r);s.lineTo(b,t-r);
  s.quadraticCurveTo(b,t,b-r,t);s.lineTo(a+r,t);
  s.quadraticCurveTo(a,t,a,t-r);s.lineTo(a,l+r);
  s.quadraticCurveTo(a,l,a+r,l);
  return s;
}
export function raised(s:T.Shape, depth:number, radius:number){
  return new T.ExtrudeGeometry(s,{depth,bevelSize:radius,bevelThickness:radius,bevelSegments:4,curveSegments:12,bevelEnabled:radius>0});
}
export function windowSurface(w:number,h:number,r:number) {
  const g=new T.ShapeGeometry(panel(w,h,r),16);
  const pos=g.getAttribute('position'),uv=g.getAttribute('uv');
  for(let i=0;i<pos.count;i++)uv.setXY(i,0.5+pos.getX(i)/w,0.5+pos.getY(i)/h);
  return g;
}
