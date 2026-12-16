import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {host, sizeWatcher,schedule} from './study.js'

export async function oldTabby(){
 const [{GLTFLoader},{default:modelUrl}]=await Promise.all([import("three/addons/loaders/GLTFLoader.js"),import("@cast/tabby-3d.glb?url")])
 const {scene}=await new GLTFLoader().loadAsync(modelUrl)
 scene.updateMatrixWorld(true)
 const bounds=new T.Box3().setFromObject(scene,true)
 const height=bounds.max.y-bounds.min.y
 scene.userData.measuredHeight=height
 scene.scale.setScalar(.96/height)
 scene.position.y=-bounds.min.y*.96/height
 scene.traverse(child=>{if(child.isMesh)child.castShadow=child.receiveShadow=true})
 return scene
}

export function studio(origin=0){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(20,1,.012,18)
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"high-performance"})
 const canvas=renderer.domElement,gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
 const adapter=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):''
 if(/swiftshader|llvmpipe|software/i.test(adapter))throw Error('Hardware acceleration is off. This study will not run on a software renderer.')
 host.append(canvas)
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=.84
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 const orbit=new OrbitControls(camera,canvas)
 orbit.enableDamping=false
 orbit.minDistance=.29;orbit.maxDistance=9;orbit.maxPolarAngle=1.54;orbit.autoRotateSpeed=1.1
 const key=new T.DirectionalLight(0xffe4c8,2.51)
 key.position.set(-1.22,2.72,1.93)
 key.target.position.y=.5
 key.castShadow=true;key.shadow.mapSize.setScalar(2048)
 Object.assign(key.shadow.camera,{near:1.85,far:5.3,left:-.91,right:.91,top:.97,bottom:-.97})
 key.shadow.camera.updateProjectionMatrix()
 key.shadow.normalBias=.001;key.shadow.bias=-.00006;key.shadow.radius=5
 const rim=new T.DirectionalLight(0xffebd2,2.14);rim.position.set(.9,1.56,-1.28)
 const fill=new T.DirectionalLight(0xd8e8ff,.84);fill.position.set(1.5,1.18,1.1)
 scene.add(key,key.target,rim,fill)
 const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pmrem.fromScene(room,.04)
 scene.environment=env.texture;scene.environmentIntensity=.62
 room.dispose();pmrem.dispose()
 const floor=new T.Mesh(new T.PlaneGeometry(14,14),new T.ShadowMaterial({opacity:.103}))
 floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.position.y=-.001
 scene.add(floor)
 const c=document.createElement('canvas');c.width=c.height=128
 const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(64,64,1,64,64,64)
 grad.addColorStop(0,'#341607bf');grad.addColorStop(.44,'#34160779');grad.addColorStop(1,'#34160700')
 ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
 const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,toneMapped:false})
 for(const side of [-1,1]){
  const plane=new T.Mesh(new T.PlaneGeometry(.254,.328),mat)
  plane.position.set(origin+.093*side,.00003,.018);plane.rotation.x=-Math.PI/2;scene.add(plane)
 }
 let view='Full',angle=-.17,animate
 function frame(which='Full',azimuth=-.17){
  orbit.autoRotate=false;view=which;angle=azimuth
  const [x,y,z,h,w,tilt]={
   Full:[origin,.565,0,1.35,.79,.047],Head:[0,.768,0,.675,.54,.005],Body:[0,.36,0,.68,.61,.025],
   Coat:[-.075,.395,.034,.532,.51,.031],
   Stitches:[-.155,.343,.060,.172,.186,.041],
   Tail:[.14,.351,-.139,.75,.88,.08],
   Detail:[-.077,.364,.078,.363,.317,.021]
  }[which]
  orbit.target.set(x,y,z)
  const distance=.5*Math.max(h,w/camera.aspect)/Math.tan(camera.fov*Math.PI/360)
  camera.position.set(Math.sin(angle),tilt,Math.cos(angle)).normalize().multiplyScalar(distance).add(orbit.target)
  orbit.update()
  request()
 }
 const request=schedule((dt,time,forced)=>{
  if(!forced&&!orbit.autoRotate&&!animate)return
  if(orbit.autoRotate)orbit.update(dt)
  if(animate)animate(dt)
  renderer.render(scene,camera)
 })
 orbit.addEventListener('change',request)
 sizeWatcher((w,h,r)=>{
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setPixelRatio(r);renderer.setSize(w,h,false)
  frame(view,angle)
 })
 const lighting=(cool)=>{
  key.position.x=cool?1.8:-1.22;key.color.setHex(cool?0xd8f2ff:0xffe4c8)
  rim.position.x=cool?-1.3:.9;rim.color.setHex(cool?0xffbb88:0xffebd2)
  fill.position.x=cool?-1.5:1.5;request()
 }
 if(location.search.includes("test"))Object.assign(window,{scene,camera,renderer,orbit,T})
 return {scene,camera,renderer,orbit,request,frame,lighting,setMotion:fn=>{animate=fn;request()},adapter}
}
