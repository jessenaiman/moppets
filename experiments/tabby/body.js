import {renderButton} from './still.js'
import baseImage from './thumbs/base.png'
import wardrobeImage from './thumbs/parts.png'
import {costume} from './costume.js'
import * as T from 'three'
import {heading,choices,section,note,ready,tool} from './study.js'
import {studio} from './stage.js'
import {createTabbyModel} from './chassis/createTabbyModel.ts'
export async function open(){
 const params=new URLSearchParams(location.search)
 const bare=params.get('view')==='base'
 heading('01','Tabby','96 cm · Try Ear flick or Curtain bow to see the felt move. Select Bare to inspect the original joints.','Drag to orbit · Scroll to zoom')
 const stage=studio(),body=createTabbyModel()
 const dress=await costume(body)
 let dressed=!bare
 stage.scene.add(body)
 function change(value){dressed=value==='stage';dress.show(dressed);stage.request()}
 choices(section('Costume'),[['stage','On stage'],['bare','Bare']],bare?'bare':'stage',change)
 dress.show(dressed)
 const materials=new Map()
 const clay=new T.MeshStandardMaterial({name:'Clay',color:'#998274',roughness:.85})
 body.traverse(o=>{if(o.isMesh)materials.set(o,o.material)})
 function finish(id){
  stage.renderer.toneMappingExposure=id==='clay'?.74:.8
  stage.scene.environmentIntensity=id==='clay'?.31:.49
  materials.forEach((m,o)=>{o.visible=id!=='clay'||!m.transparent;o.material=id==='clay'?(Array.isArray(m)?m.map(()=>clay):clay):m});stage.request()
 }
 choices(section('Surface'),[['clay','Clay'],['colour','Colour']],bare?'clay':'colour',finish)
 finish(bare?'clay':'colour')
 const view=section('Camera')
 const angles={Front:0,Three:-.57,Side:-Math.PI/2,Back:Math.PI}
 choices(view,[['Front','Front'],['Three','¾'],['Side','Side'],['Back','Back'],['Head','Head'],['Body','Joints']],params.get('detail')==='ears'?'Head':'Front',v=>{turn.setAttribute('aria-pressed','false');stage.frame(v in angles?'Full':v,angles[v]??-.37)})
 const turn=tool('Turntable',b=>{stage.orbit.autoRotate=!stage.orbit.autoRotate;b.setAttribute('aria-pressed',String(stage.orbit.autoRotate));stage.request()})
 tool('Wireframe',b=>{const wire=!clay.wireframe;clay.wireframe=wire;materials.forEach(m=>[m].flat().forEach(f=>f.wireframe=wire));b.setAttribute('aria-pressed',String(wire));stage.request()})
 const moves=body.userData.sculptRuntime.animationController
 const tests=section('Joint tests')
 const mobile=matchMedia('(max-width:780px)')
 const seeModel=()=>{
  if(mobile.matches&&document.querySelector('#stage').getBoundingClientRect().top<0)
   document.querySelector('#stage').scrollIntoView({block:'start'})
 }
 const select=choices(tests,moves.actions.map(({id,label})=>[id,label]),'idle',id=>{
  seeModel()
  if(moves.active===id){moves.stop();stage.request();return}
  moves.play(id)
  stage.setMotion(dt=>body.userData.tick(dt))
 })
 moves.subscribe(id=>{select(id);if(id==='idle')stage.setMotion(null)})
 note(section('Construction'),'Rigid joints · Y up · Feet on the floor. <a href="?view=wardrobe&beside">See the coat beside Tabby ↗</a>')
 note(document.querySelector('#params section:last-child'),'<a href="http://127.0.0.1:5174/#/demo/tabby">Inspect bare parts ↗</a> &nbsp; <a href="./reference.html">30 cutouts ↗</a>')
 document.querySelector('#evidence').innerHTML='<a href="' + baseImage + '" target="_blank"><img src="' + baseImage + '" alt="Base" style="width:100%">Four bare views ↗</a><a href="' + wardrobeImage + '" target="_blank"><img src="' + wardrobeImage + '" style="width:100%">Detached wardrobe ↗</a>'
 stage.frame(params.get('detail')==='ears'?'Head':'Full',params.get('detail')==='ears'?-.18:0)
 renderButton(stage,'portrait')
 const flick=tool('Ear flick',()=>tests.querySelectorAll('button')[moves.actions.findIndex(a=>a.id==='flick')].click())
 flick.className='narrow'
 moves.subscribe(id=>flick.setAttribute('aria-pressed',String(id==='flick')))
 const frame=tool('Full body',b=>{
  const head=b.textContent==='Head'
  view.querySelectorAll('button')[head?4:0].click()
 })
 frame.className='narrow'
 const syncFrame=()=>{frame.textContent=view.querySelectorAll('button')[4].getAttribute('aria-pressed')==='true'?'Full body':'Head'}
 view.addEventListener('click',()=>{syncFrame();seeModel()})
 syncFrame()
 tool('Save GLB',async button=>{
  moves.stop()
  button.disabled=true
  try{
   const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
   const exportBody=body.clone()
   const original=[]
   body.traverse(o=>{if(o.isMesh)original.push(materials.get(o))})
   let i=0
   exportBody.traverse(o=>{if(o.isMesh){o.material=original[i++];o.visible=true}})
   const bytes=await new GLTFExporter().parseAsync(exportBody,{binary:true,trs:true,onlyVisible:true,animations:body.animations})
   const a=document.createElement('a')
   a.download=dressed?'Tabby-stage.glb':'Tabby-bare.glb'
   a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}))
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }finally{button.disabled=false}
 })
 ready('Model · WebGL')
 if(location.search.includes('test'))Object.assign(window,{stage,body,dress})
}
