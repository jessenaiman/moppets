import * as T from 'three'
import {heading,choices,ready,section,note,tool,host} from './study.js'
import {studio} from './stage.js'
import {tailor} from './tailoring.js'
import {samples} from './swatches.js'

const id=k=>document.getElementById(k)
async function oldTabby(){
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

export async function open(){
 heading('01','Tabby','Select a patch on the coat or a swatch below. Change the fabric and compare it with the original.','Drag to orbit · Scroll to zoom · Select a panel')
 const stage=studio(-.078),tabby=await oldTabby()
 stage.scene.add(tabby)
 const suit=tailor(tabby)
 const {orbit,renderer,request,camera}=stage
 const face=location.search.includes('test')
 if(face)Object.assign(window,{suit,stage,tabby})
 let fitted=true,busy=false
 const position = section('View')
 const selectView=choices(position,[['Full','Full'],['Coat','Coat'],['Detail','Detail'],['Stitches','Pocket'],['Rear','Back']],'Detail',v=>frame(v))
 const model=section('Compare')
 function show(which){
  fitted=which==='new'
  suit.fitted(fitted);compare(which);request()
  id('controls').hidden=!fitted
  id('cast-note').hidden=fitted
 }
 const compare=choices(model,[['old','Original'],['new','Fitted']],'new',show)
 note(model,'<span id="cast-note" hidden>The original 70-joint model, scaled to 96 cm. Switch to Fitted to sample a new fabric.</span>')
 const choose=samples(suit,request,'Archive study on the original rig.',save)
 let start=null
 const canvas=renderer.domElement,ray=new T.Raycaster()
 canvas.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]})
 canvas.addEventListener('pointerup',e=>{
  if(!start||!fitted||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return
  const rect=canvas.getBoundingClientRect()
  ray.setFromCamera({x:2*(e.clientX-rect.x)/rect.width-1,y:1-2*(e.clientY-rect.y)/rect.height},camera)
  const hits=ray.intersectObjects([tabby.getObjectByProperty('isSkinnedMesh',true),...suit.patches],false)
  const hit=hits[0]?.object.userData.panel
  if(hit)choose(hit)
  start=null
 })
 function spin(on){orbit.autoRotate=on;turn.setAttribute('aria-pressed',String(on));request()}
 const turn=tool('Turntable',()=>spin(!orbit.autoRotate))
 orbit.addEventListener('start',()=>{spin(false);selectView('Orbit')})
 const light=tool('Raking light',b=>{const on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));stage.lighting(on)})
 tool('Reference',b=>{
  const shown=id('plate').hidden
  b.setAttribute('aria-pressed',String(shown))
  id('plate').hidden=!shown
 })
 host.insertAdjacentHTML('afterend','<a id="plate" hidden href="art/portrait.jpg" target="_blank" rel="noopener"><img src="art/portrait.jpg" alt="Approved costume reference"><span>Portrait ↗</span></a>')
 const joint=tabby.getObjectByName('bone_13'),rest=joint.quaternion.clone()
 const gesture=tool('Lean',()=>{
  if(busy)return
  let elapsed=0
  gesture.setAttribute('aria-pressed','true')
  stage.setMotion(dt=>{
   elapsed+=dt
   const t=Math.min(elapsed/2.3,1),a=Math.sin(t*Math.PI)**2
   joint.quaternion.copy(rest).multiply(new T.Quaternion().setFromEuler(new T.Euler(.102*a,-.168*a,.116*a)))
   if(t===1)endMotion()
  })
 })
 function endMotion(){
  stage.setMotion(null);joint.quaternion.copy(rest);gesture.setAttribute('aria-pressed','false');request()
 }
 function frame(v){spin(false);stage.frame(v==='Rear'?'Coat':v,v==='Rear'?Math.PI:v==='Full'?-.2:-.06)}
 async function save(source){
  if(busy)return
  busy=true;endMotion();spin(false)
  id('save').disabled=true;id('save').textContent='Saving…'
  try{
   const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
   tabby.updateMatrixWorld(true)
   const bytes=await new GLTFExporter().parseAsync(tabby,{binary:true,trs:true,onlyVisible:true})
   const a=document.createElement('a');a.download='Tabby-'+source+'.glb';a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch(e){id('bench-note').textContent='Export failed: '+e.message}
  finally{busy=false;id('save').disabled=false;id('save').textContent='Save GLB ↓'}
 }
 frame('Detail')
 ready('Fitted · WebGL')
}
