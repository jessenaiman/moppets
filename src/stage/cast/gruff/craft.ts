import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import design from './design.json'

export const {sin,cos,PI,pow}=Math, tau=2*PI
export type Point = [number,number,number]
export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const up=v(0,1,0)
export const mix=T.MathUtils.lerp
export const mat=(color:T.ColorRepresentation,roughness=.6,metalness=0)=>
  new T.MeshStandardMaterial({color,roughness,metalness})

// One UV repeat is one piece of cloth. The two oblique thread families stay
// attached to the cut panels, while low-frequency wear varies independently.
function weave(denim:boolean) {
  const n=1024, data=new Uint8Array(n*n*4), relief=new Uint8Array(n*n*4)
  const random=T.MathUtils.seededRandom
  random(404)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x), u=tau*x/n,w=tau*y/n
    const warp=sin(124*u+0.27*sin(9*w)+.24*sin(21*u))
    const weft=cos(116*w+.3*sin(15*u))
    const diagonal=sin(44*u+36*w+.42*sin(5*u-7*w))
    const grain=denim? .33*warp+.3*weft+.6*diagonal:sin(58*u+48*w)*cos(57*u-41*w)
    const wear=sin(2*u+w)*cos(4*w-u)+.5*sin(9*u+2*w)*cos(13*w)+.25*cos(24*u-19*w)
    const shade=185+29*grain+17*wear+48*(random()-.5)
    const height=128+55*grain+32*(random()-.5)
    for(let k=0;k<3;k++){data[i+k]=Math.min(255,shade);relief[i+k]=height}
    data[i+3]=relief[i+3]=255
  }
  const tex=(bytes:Uint8Array)=>{
    const t=new T.DataTexture(bytes,n,n)
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.generateMipmaps=true
    t.minFilter=T.LinearMipmapLinearFilter
    t.magFilter=T.LinearFilter
    t.anisotropy=8
    t.needsUpdate=true
    return t
  }
  return {map:tex(data),bumpMap:tex(relief)}
}
export function palette(){
  const cloth=weave(true),braid=weave(false)
  const textile=(color:string,isCloth=true)=>new T.MeshPhysicalMaterial({
    ...(isCloth?cloth:braid),color,roughness:isCloth?.89:.68,
    sheen:isCloth?.36:.18,sheenColor:new T.Color(color).multiplyScalar(1.65),
    sheenRoughness:.82,bumpScale:isCloth?.0011:.0005,side:T.DoubleSide
  })
  const c=design.materials
  return {
    plum:textile(c.cable_plum,false),wine:textile('#502f42',false),smoke:textile('#393134',false),
    rubber:mat('#231f23',.48),black:mat('#131016',.88),mint:mat(c.mint_cord,.44),
    cream:mat('#c6af8f',.55),cloth:textile(c.denim_coat),fade:textile('#555973'),
    label:textile('#b07a37'),thread:mat('#bc9570'), bronze:mat('#9a6639',.48,.6),
    brass:mat('#ce9957',.33,.72),steel:mat('#a3a098',.35,.84),plug:mat('#56362e',.46),
    pupil:mat('#120e11',.14),socket:mat('#36242a',.48),
    signal:mat('#c33c2e',.53),gold:mat('#e3a333',.49)
  }
}

export function mesh(p:T.Object3D,g:T.BufferGeometry,m:T.Material,name:string){
  const obj=new T.Mesh(g,m)
  obj.castShadow=obj.receiveShadow=true
  obj.name=name
  p.add(obj)
  return obj
}
export function group(p:T.Object3D,name:string){
  const obj=new T.Group()
  obj.name=name
  p.add(obj)
  return obj
}
export function oval(p:T.Object3D,m:T.Material,pos:Point,r:Point,name:string){
  const obj=mesh(p,new T.SphereGeometry(1,28,18),m,name)
  obj.position.set(...pos)
  obj.scale.set(...r)
  return obj
}
export function block(p:T.Object3D,m:T.Material,pos:Point,r:Point,name:string,bevel=.004){
  const obj=mesh(p,new RoundedBoxGeometry(...r,2,bevel),m,name)
  obj.position.set(...pos)
  return obj
}
export function rod(p:T.Object3D,m:T.Material,a:Point,b:Point,r:number,name:string,rTop=r){
  const A=v(...a),B=v(...b)
  const obj=mesh(p,new T.CylinderGeometry(rTop,r,A.distanceTo(B),32),m,name)
  obj.position.lerpVectors(A,B,.5)
  obj.quaternion.setFromUnitVectors(up,B.sub(A).normalize())
  return obj
}
export const samples=(n:number,f:(t:number)=>Point,loop=false)=>
  Array.from({length:n+(loop?0:1)},(_,i)=>f(i/n))
export function cord(p:T.Object3D,m:T.Material,pts:Point[],r:number,name:string,loop=false,n=36,sides=10){
  const curve=new T.CatmullRomCurve3(pts.map(pt=>v(...pt)),loop)
  const g=new T.TubeGeometry(curve,n,r,sides,loop)
  const uv=g.getAttribute('uv')
  for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*curve.getLength()/.32)
  return mesh(p,g,m,name)
}
export function ring(p:T.Object3D,m:T.Material,r:number,t:number,y:number,name:string){
  const obj=mesh(p,new T.TorusGeometry(r,t,8,56),m,name)
  obj.position.y=y
  obj.rotation.x=PI/2
  return obj
}

// A rectangular parametric chart. Used for denim panels and for sleeves whose
// section centres and elbow normals change every time the wrists move.
export function panel(p:T.Object3D,m:T.Material,name:string,n:number,h:number,sx=1,sy=1){
  const g=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array((n+1)*(h+1)*3),3)
  const uv=[],idx=[]
  for(let y=0;y<=h;y++)for(let x=0;x<=n;x++){
    const i=y*(n+1)+x
    uv.push(x/n*sx,y/h*sy)
    if(x<n&&y<h)idx.push(i,i+1,i+n+1,i+1,i+n+2,i+n+1)
  }
  g.setAttribute('position',pos)
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  const surface=mesh(p,g,m,name)
  const point=v()
  return {surface,fit(fn:(u:number,t:number,out:T.Vector3)=>void){
    for(let y=0;y<=h;y++)for(let x=0;x<=n;x++){
      fn(x/n,y/h,point)
      pos.setXYZ(y*(n+1)+x,point.x,point.y,point.z)
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }}
}

// Batch only meshes that share both material and a rigid part. Picking, cloth
// deformation and the hand sockets all remain independent.
export function batch(part:T.Group) {
  const sets=new Map<T.Material,T.Mesh[]>()
  part.traverse(o=>{
    if(!(o instanceof T.Mesh)||o instanceof T.InstancedMesh||o.userData.dynamic)return
    const list=sets.get(o.material)??[]
    list.push(o)
    sets.set(o.material,list)
  })
  part.updateWorldMatrix(true,true)
  const local=part.matrixWorld.clone().invert()
  sets.forEach((meshes,material)=>{
    if(meshes.length<2)return
    const shapes=meshes.map(o=>{
      const g=o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(local,o.matrixWorld))
      return g.index ? g.toNonIndexed() : g
    })
    const combined=mergeGeometries(shapes)
    if(combined){
      const item=mesh(part,combined,material,part.name+' · '+meshes[0].name)
      item.userData.pieces=meshes.map(o=>o.name)
      meshes.forEach(o=>{o.removeFromParent();o.geometry.dispose()})
    }
    shapes.forEach(g=>g.dispose())
  })
}
