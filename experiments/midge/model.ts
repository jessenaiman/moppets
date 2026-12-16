import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {parts, pigments} from './measurements.json'

export const V = T.Vector3
const pi = Math.PI
type Parent = T.Object3D
export function group(p:Parent,name:string,x=0,y=0,z=0){
 const g=new T.Group()
 g.name=name; g.position.set(x,y,z); p.add(g); return g
}
export function createMidgeModel(){
 const root=new T.Group()
 root.name='Midge'
 const n:Record<string,T.Group>={}
 const paints:Record<string,T.MeshStandardMaterial>={}
 for(const [name,[color,r,m]] of Object.entries(pigments)){
  paints[name]=new T.MeshStandardMaterial({name,color:String(color),roughness:+r,metalness:+m})
 }
 // Forge's emitted component pivots, in decimetres. Scene units are metres.
 root.scale.setScalar(.1)
 for(const [id,{parent,p}] of Object.entries(parts)){
  n[id]=group(parent?n[parent]:root,id,...p)
 }
 function put(p:Parent,g:T.BufferGeometry,m:string,x=0,y=0,z=0){
  const obj=new T.Mesh(g,paints[m])
  obj.name=p.name+'_'+m+'_'+p.children.length
  obj.position.set(x,y,z)
  obj.castShadow=obj.receiveShadow=true
  obj.userData.explodeWithParent=true
  p.add(obj);return obj
 }
 function egg(p:Parent,m:string,x:number,y:number,z:number,a:number,b=a,c=a){
  return put(p,new T.SphereGeometry(1,36,24).scale(a,b,c),m,x,y,z)
 }
 function box(p:Parent,m:string,x:number,y:number,z:number,w:number,h:number,d:number,r=.04){
  return put(p,new RoundedBoxGeometry(w,h,d,4,r),m,x,y,z)
 }
 function drum(p:Parent,m:string,x:number,y:number,z:number,a:number,b:number,h:number){
  return put(p,new T.CylinderGeometry(a,b,h,48).translate(0,0,0),m,x,y,z)
 }
 function tube(p:Parent,m:string,path:number[][],r:number,steps=24,segments=10){
  return put(p,new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v=>new V(...v))),steps,r,segments),m)
 }
 const {chest,shell,back,sensor,ferrule,nose,scarf,tail,vest,scale,pointer,mouth}=n
 const [w,h,d]=parts.shell.d
 box(shell,'mint',0,0,0,w,h,d,.235)
 box(back,'petrol',0,0,0,w,h,.87,.29)
 drum(ferrule,'carbon',0,0,0,.59,.65,.2)
 drum(ferrule,'brass',0,.1,0,.57,.57,.06)
 egg(sensor,'opal',0,0,0,.52)
 egg(nose,'red',0,0,0,.14)
 tube(mouth,'ink',[[-.17,.045,0],[0,-.043,0],[.17,.045,0]],.023)
 const body=drum(chest,'mint',0,0,0,.65,.94,1.64)
 body.scale.z=.72
 const wrap=egg(scarf,'red',0,.05,0,.91,.275,.75)
 tube(tail,'red',[[.76,0,.16],[.43,.04,.15],[.1,-.11,.11],[-.48,-.03,0]],.19)
 for(const s of [-1,1]){
  const a=(k:string)=>n[k+(s===1?'':'-right')]
  const eye=a('optics'),pupil=a('pupil'),brow=a('brow')
  egg(eye,'ivory',0,0,.04,.373,.373,.286)
  put(eye,new T.TorusGeometry(.37,.026,12,48),'brass',0,0,.092)
  pupil.position.set(.072,.12,.304)
  egg(pupil,'ink',0,0,0,.131,.131,.05)
  egg(pupil,'opal',.045,.05,.038,.024)
  tube(brow,'carbon',[[-.18,-.02,0],[0,.016,0],[.18,-.02,0]],.044)
  brow.rotation.z=-s*(s===1?.19:.5)
  const arm=a('conduit'),mitten=a('glove'),leg=a('leg'),boot=a('boot')
  arm.rotation.z=s*.61
  mitten.position.set(0,-.99,.06)
  drum(arm,'carbon',0,-.44,.03,.121,.124,.97)
  drum(mitten,'brass',0,.02,0,.166,.18,.19)
  egg(mitten,'ochre',0,-.32,0,.19,.302,.165)
  egg(mitten,'ochre',s*.135,-.216,.08,.114,.16,.11).rotation.z=.5*s
  drum(leg,'carbon',.04*s,0,0,.165,.16,.65)
  boot.rotation.y=.16*s
  box(boot,'carbon',0,-.42,.04,.885,.18,1.36,.075)
  egg(boot,'oxblood',0,-.165,.128,.422,.31,.55)
  drum(boot,'oxblood',0,.092,-.16,.345,.356,.74)
  box(vest,'indigo',s*.65,0,.41,.4,1.47,.32,.09).rotation.z=s*.17
 }
 box(scale,'ivory',0,0,.012,.99,.65,.147,.07)
 box(pointer,'red',0,0,0,.022,.55,.021).rotation.z=-.58
 root.userData.sculptRuntime={nodes:n}
 return root
}
