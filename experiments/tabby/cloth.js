import {heading,host,ready,hardware,problem,tool,section,choices,note,sizeWatcher,schedule} from './study.js'
import * as T from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createSimulatedCloth,SPHERE_R,COVE_RADIUS,COVE_Z_JOIN} from '@swatches/examples/simulated-cloth/simulated-cloth.js'
export async function open(){
 heading('03','Woven cloth','Pull a fold over the form. Watch the weight of the sheet settle. Use the inspection views to see how yarn crossings catch the light.','Grab the cloth · Drag the background to orbit')
 const adapter=await hardware()
 const device=await adapter.requestDevice()
 const renderer=new T.WebGPURenderer({antialias:true,device})
 await renderer.init()
 if(!renderer.backend.device)throw Error('WebGPU did not initialize on this device.')
 renderer.backend.device.addEventListener('uncapturederror',e=>problem(e.error))
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.02,20)
 scene.background=new T.Color(0xbfb8ab)
 const canvas=renderer.domElement;host.append(canvas)
 const orbit=new OrbitControls(camera,canvas)
 orbit.target.set(0,.335,0);orbit.minDistance=.62;orbit.maxDistance=5;orbit.maxPolarAngle=1.53
 orbit.minAzimuthAngle=-1.3;orbit.maxAzimuthAngle=1.3;orbit.enablePan=false
 const key=new T.DirectionalLight(0xffeedb,3.25)
 key.position.set(-1.2,2.6,1.4);key.castShadow=true
 key.shadow.mapSize.set(1536,1536)
 Object.assign(key.shadow.camera,{left:-1.35,right:1.35,bottom:-1.35,top:1.35,near:.45,far:5})
 key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.0019
 const rim=new T.DirectionalLight(0xd8ebff,1.55);rim.position.set(1,1.1,-1)
 scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xe4c6b1,1.16))
 const form=new T.Mesh(new T.SphereGeometry(SPHERE_R,64,48),new T.MeshStandardMaterial({color:0x4b4c49,roughness:.76}))
 form.position.y=SPHERE_R;form.receiveShadow=true;form.castShadow=true
 const floor=new T.PlaneGeometry(12,1,2,42)
 const pos=floor.attributes.position
 for(let i=0;i<pos.count;i++){
  const t=pos.getY(i)+.5,angle=T.MathUtils.clamp((t-.25)*Math.PI,0,Math.PI*.5)
  pos.setXYZ(i,pos.getX(i),COVE_RADIUS*(1-Math.cos(angle))+Math.max(t-.75,0)*16,COVE_Z_JOIN-COVE_RADIUS*Math.sin(angle)+Math.max(.25-t,0)*16)
 }
 floor.computeVertexNormals()
 const cove=new T.Mesh(floor,new T.MeshStandardMaterial({color:0xad9e91,roughness:1}));cove.receiveShadow=true
 scene.add(form,cove)
 const fabric=await createSimulatedCloth({scene,camera,renderer})
 let dirty=true,still=0,first=true
 const redraw=()=>{dirty=true}
 orbit.addEventListener('change',redraw)
 sizeWatcher((w,h,dpr)=>{
  renderer.setPixelRatio(dpr);renderer.setSize(w,h,false)
  camera.aspect=w/h;camera.updateProjectionMatrix()
  camera.position.set(.42,1.31,2.15).multiplyScalar(Math.max(1,.96/camera.aspect));orbit.update();dirty=true
 })
 const pause=tool('Pause',()=>hold(!fabric.paused))
 function hold(value){fabric.setPaused(value);pause.textContent=value?'Resume':'Pause';still=0;redraw()}
 tool('Reset',()=>{fabric.endGrab();fabric.reset();hold(false)})
 tool('Wireframe',b=>{fabric.setWireframe(!fabric.wireframe);b.setAttribute('aria-pressed',String(fabric.wireframe));redraw()})
 const layers=section('Surface inspection')
 choices(layers,[['final','Cloth'],['albedo','Colour'],['normal','Normals'],['roughness','Roughness'],['occlusion','Occlusion']],'final',v=>{fabric.setDebugMode(v);redraw()})
 const dyes=section('Try a dye')
 choices(dyes,[['#ffffff','Natural'],['#c88133','Mustard'],['#bc6f74','Rose'],['#657c9d','Slate']],'#ffffff',value=>{fabric.material.color.set(value);fabric.setDebugMode('final');layers.querySelectorAll('button').forEach((el,i)=>el.setAttribute('aria-pressed',String(!i)));redraw()})
 note(dyes,'Dye changes the final colour. The underlying weave stays the same.')
 note(section('Construction'),'96 × 96 moving points · 1.46 m square<br>The sheet makes broad folds. The four surface maps describe the individual yarns. The simulation pauses after settling. Drag to wake it.')
 let active=-1
 canvas.addEventListener('pointerdown',async e=>{
  if(active!==-1)return
  active=e.pointerId;canvas.setPointerCapture(active);hold(false)
  const selected=await fabric.beginGrab(new T.Vector2(2*e.offsetX/canvas.clientWidth-1,1-2*e.offsetY/canvas.clientHeight))
  if(active!==e.pointerId){fabric.endGrab();return}
  orbit.enabled=!selected
  canvas.dataset.grip=String(selected)
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(active===e.pointerId){fabric.moveGrab(new T.Vector2(2*e.offsetX/canvas.clientWidth-1,1-2*e.offsetY/canvas.clientHeight));still=0}
 })
 function release(){active=-1;fabric.endGrab();orbit.enabled=true;still=0;canvas.dataset.grip='false'}
 for(const action of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(action,release,true)
 document.addEventListener('visibilitychange',()=>{release();redraw()})
 schedule(async(dt)=>{
  if(fabric.paused&&!dirty)return
  dirty=false
  if(!fabric.paused)fabric.update(dt)
  renderer.render(scene,camera)
  await renderer.backend.device.queue.onSubmittedWorkDone()
  if(first){ready(adapter.info.vendor+' · WebGPU');first=false}
  if(!fabric.paused&&active===-1&&(still+=dt)>6)hold(true)
 })
 addEventListener('pagehide',()=>{fabric.dispose();renderer.dispose();device.destroy()},{once:true})
}
