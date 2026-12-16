import {heights,pace} from './chassis/stride.ts'
import {rigGuides} from './chassis/guides.ts'
import {renderButton} from './still.js'
import baseImage from './thumbs/base.png'
import wardrobeImage from './thumbs/parts.png'
import {costume,prepareCostume} from './costume.js'
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {heading,choices,section,note,ready,tool} from './study.js'
import {studio} from './stage.js'
import {createTabbyModel} from './chassis/createTabbyModel.ts'
export async function open(){
 const params=new URLSearchParams(location.search)
 const bare=params.get('view')==='base'
 heading('01','Tabby','Coat pull lifts the hem while Tabby holds still. Select Stand or Arms out to reset the pose.','Drag to orbit · Scroll to zoom')
 const stage=studio(),body=createTabbyModel()
 const dress=costume(body,await prepareCostume())
 let dressed=!bare
 stage.scene.add(body)
 rigGuides(stage.scene,body)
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
 const normalScale=body.scale.x
 let height=96
 const moves=body.userData.sculptRuntime.animationController
 const tests=section('Motion')
 const mobile=matchMedia('(max-width:780px)')
 const seeModel=()=>{
  if(mobile.matches&&document.querySelector('#stage').getBoundingClientRect().top<0)
   document.querySelector('#stage').scrollIntoView({block:'start'})
 }
 const strip=document.createElement('div')
 strip.className='motion-strip'
 strip.hidden=true
 strip.innerHTML='<label><span></span><input type="range" min="0" max="100" step="1" value="0"><output>0%</output></label><button type="button">Pause</button>'
 const slider=strip.querySelector('input'),play=strip.querySelector('button')
 let paused=false
 function update(){
  const pull=moves.active==='cloth',legs=moves.active==='stride'||moves.active==='rigLeg'
  strip.hidden=!pull&&!legs
  if(strip.hidden)return
  strip.querySelector('span').textContent=pull?'Coat pull':'Stride'
  slider.value=Math.round(100*Math.min(1,pull?moves.clothTime/2.4:moves.phase))
  strip.querySelector('output').textContent=slider.value+'%'
  play.textContent=paused?'Resume':'Pause'
 }
 function tick(dt){
  if(paused)return
  body.userData.tick(dt/(['walk','stride','rigLeg'].includes(moves.active)?pace(height):1))
  update()
 }
 slider.oninput=()=>{
  paused=true
  if(moves.active==='cloth')moves.seekPull(slider.valueAsNumber*.024)
  else moves.seekStride(Math.min(.99999,slider.valueAsNumber/100))
  stage.setMotion(null);update();stage.request()
 }
 play.onclick=()=>{
  paused=!paused
  stage.setMotion(paused?null:tick);update()
 }
 const select=choices(tests,moves.actions.map(({id,label})=>[id,label]),'idle',id=>{
  seeModel()
  if(moves.active===id&&id!=='arms'&&id!=='stand'&&id!=='cloth'){moves.stop();stage.request();return}
  paused=false; moves.play(id)
  if(id==='cloth'){change('stage');document.querySelector('#params button').click();stage.frame('Body',-.33)}
  if(id==='walk'||id==='arms'||id==='stand'||id==='rigArm')view.querySelector('button').click()
  if(id==='arms'||id==='stand'){stage.setMotion(null);stage.request();return}
  if(id==='rigLeg')stage.frame('Legs',-.96)
  stage.setMotion(tick)
 })
 tests.append(strip)
 moves.subscribe(id=>{
  select(id);update()
  stage.pads.visible=id!=='walk'&&id!=='stride'&&id!=='rigLeg'
  if(id==='idle'||id==='arms'||id==='stand')stage.setMotion(null)
 })
 const scaleTest=section('Size study')
 choices(scaleTest,heights.map(cm=>[cm,cm+' cm']),96,cm=>{
  height=cm
  const scale=cm/96
  body.scale.setScalar(normalScale*scale)
  stage.pads.scale.setScalar(scale)
  stage.setScale(scale)
  view.querySelector('button').click()
  stage.request()
 })
 note(scaleTest,'Preview short-legged proportions at three heights. Tabby’s approved size is 96 cm. Smaller copies take quicker steps.')
 note(section('Construction'),'37 bones · Try Arm rig or Leg rig to see the pivots. <a href="?view=wardrobe&beside">See the coat beside Tabby ↗</a>')
 note(document.querySelector('#params section:last-child'),'<a href="http://127.0.0.1:5174/#/demo/tabby" target="_blank" rel="noopener">img2threejs inspector ↗</a> &nbsp; <a href="./reference.html">30 cutouts ↗</a>')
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
   const exportBody=clone(body)
   const original=[]
   body.traverse(o=>{if(o.isMesh)original.push(materials.get(o))})
   let i=0
   exportBody.traverse(o=>{if(o.isMesh){o.material=original[i++];o.visible=true}})
   const animations=body.animations.filter(clip=>dressed||clip.name!=='Coat pull').map(clip=>{
    if(height===96||!clip.name.startsWith('Walk '))return clip
    const timed=clip.clone()
    timed.tracks.forEach(t=>t.scale(pace(height)))
    return timed.resetDuration()
   })
   const bytes=await new GLTFExporter().parseAsync(exportBody,{binary:true,trs:true,onlyVisible:true,animations})
   const a=document.createElement('a')
   a.download=dressed?'Tabby.glb':'Tabby-bare.glb'
   a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}))
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }finally{button.disabled=false}
 })
 const start=params.get('motion')??(bare||params.has('detail')?'idle':'arms')
 const index=moves.actions.findIndex(a=>a.id===start)
 if(index>=0)tests.querySelectorAll('button')[index].click()
 ready('Model · WebGL')
 if(location.search.includes('test'))Object.assign(window,{stage,body,dress})
}
