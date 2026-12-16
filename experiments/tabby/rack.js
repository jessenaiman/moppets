import {renderButton} from './still.js'
import coatImage from './pieces/coat.png'
import * as T from 'three'
import {heading,choices,ready,section,note,tool,host} from './study.js'
import {studio} from './stage.js'
import {makeCoat} from './coat.js'
import {samples} from './swatches.js'
import {createTabbyModel} from './chassis/createTabbyModel.ts'

export function open(){
 heading('02','Stage coat','Select a panel to change its fabric. Compare the coat and bare chassis at the same scale.','Drag to orbit · Scroll to zoom · Select a panel')
 const stage=studio(),suit=makeCoat(),hanger=new T.Group()
 const {orbit,renderer,request,camera,pads,floor}=stage
 hanger.add(suit.root)
 stage.scene.add(hanger)
 let bare
 const initial=new URLSearchParams(location.search).has('beside')?'Both':'Quarter'
 const view=section('View')
 const selectView=choices(view,[['Front','Front'],['Quarter','¾'],['Rear','Back'],['Stitches','Pocket'],['Both','Beside Tabby']],initial,frame)
 const choose=samples(suit,request,'Detached coat only. The back pattern is provisional. The GLB includes your current swatches.',save)
 note(document.querySelector('#controls'),'<a href="./reference.html">Individual pieces ↗</a>')
 const ray=new T.Raycaster(),canvas=renderer.domElement
 let start=null
 canvas.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]})
 canvas.addEventListener('pointerup',e=>{
  if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return
  start=null
  const rect=canvas.getBoundingClientRect()
  ray.setFromCamera({x:2*(e.clientX-rect.x)/rect.width-1,y:1-2*(e.clientY-rect.y)/rect.height},camera)
  const hit=ray.intersectObjects(suit.patches,false)[0]?.object.userData.panel
  if(hit)choose(hit)
 })
 function spin(on){orbit.autoRotate=on;turn.setAttribute('aria-pressed',String(on));request()}
 const turn=tool('Turntable',()=>spin(!orbit.autoRotate))
 orbit.addEventListener('start',()=>{spin(false);selectView('Orbit')})
 tool('Raking light',b=>{const on=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(on));stage.lighting(on)})
 host.insertAdjacentHTML('afterend','<a id="plate" hidden href="' + coatImage + '" target="_blank" rel="noopener"><img src="' + coatImage + '" alt="Approved coat reference"><span>Coat master ↗</span></a>')
 const plate=document.getElementById('plate')
 tool('Reference',b=>{b.setAttribute('aria-pressed',String(plate.hidden));plate.hidden=!plate.hidden})
 function frame(v){
  spin(false)
  const both=v==='Both'
  if(both&&!bare){
   bare=createTabbyModel()
   pads.position.x=bare.position.x=-.273
   stage.scene.add(bare)
  }
  if(bare)bare.visible=both
  floor.visible=pads.visible=both
  hanger.position.x=both?.272:0
  orbit.maxPolarAngle=both?1.54:Math.PI-.01
  stage.frame(both?'Both':v==='Stitches'?'GarmentDetail':'Garment',v==='Rear'?Math.PI:v==='Quarter'?-.127:v==='Stitches'?-.59:0)
 }
 async function save(source){
  const button=document.getElementById('save')
  button.disabled=true;button.textContent='Saving…';spin(false)
  try{
   const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
   const bytes=await new GLTFExporter().parseAsync(suit.root,{binary:true,trs:true})
   const a=document.createElement('a');a.download='Tabby-coat-'+source+'.glb';a.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch(e){document.getElementById('bench-note').textContent='Export failed. '+e.message}
  finally{button.disabled=false;button.textContent='Save GLB ↓'}
 }
 frame(initial)
 if(location.search.includes('test'))Object.assign(window,{suit,stage})
 renderButton(stage,'wardrobe')
 ready('Coat · WebGL')
}
