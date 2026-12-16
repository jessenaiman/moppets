import {renderButton} from './still.js'
import baseImage from './art/base.jpg'
import wardrobeImage from './art/wardrobe.jpg'
import chassisUrl from './Tabby-chassis.glb?url'
import * as T from 'three'
import {heading,choices,section,note,ready,tool} from './study.js'
import {studio} from './stage.js'
import {createTabbyModel} from './chassis/createTabbyModel.ts'
export async function open(){
 heading('01','Tabby','Bare chassis · 96 cm. Inspect the tablet, ear shapes, moving joints and paws before dressing the model.','Drag to orbit · Scroll to zoom')
 const stage=studio(),body=createTabbyModel()
 stage.scene.add(body)
 const materials=new Map()
 const clay=new T.MeshStandardMaterial({name:'Clay',color:'#998274',roughness:.85})
 body.traverse(o=>{if(o.isMesh)materials.set(o,o.material)})
 function finish(id){
  stage.renderer.toneMappingExposure=id==='clay'?.74:.84
  stage.scene.environmentIntensity=id==='clay'?.31:.62
  materials.forEach((m,o)=>{o.visible=id!=='clay'||!m.transparent;o.material=id==='clay'?clay:m});stage.request()
 }
 choices(section('Surface'),[['clay','Clay'],['colour','Colour']],'clay',finish)
 finish('clay')
 const view=section('Camera')
 const angles={Front:0,Three:-.57,Side:-Math.PI/2,Back:Math.PI}
 choices(view,[['Front','Front'],['Three','¾'],['Side','Side'],['Back','Back'],['Head','Head'],['Body','Joints']],'Front',v=>{turn.setAttribute('aria-pressed','false');stage.frame(v in angles?'Full':v,angles[v]??-.37)})
 const turn=tool('Turntable',b=>{stage.orbit.autoRotate=!stage.orbit.autoRotate;b.setAttribute('aria-pressed',String(stage.orbit.autoRotate));stage.request()})
 tool('Wireframe',b=>{const wire=!clay.wireframe;clay.wireframe=wire;materials.forEach(m=>m.wireframe=wire);b.setAttribute('aria-pressed',String(wire));stage.request()})
 const moves=body.userData.sculptRuntime.animationController
 const select=choices(section('Joint tests'),moves.actions.map(({id,label})=>[id,label]),'idle',id=>{
  if(moves.active===id){moves.stop();stage.request();return}
  moves.play(id)
  stage.setMotion(dt=>body.userData.tick(dt))
 })
 moves.subscribe(id=>{select(id);if(id==='idle')stage.setMotion(null)})
 note(section('Construction'),'Rigid joints · Y up · Feet on the floor. <a href="?view=wardrobe&beside">See the coat beside Tabby ↗</a>')
 note(document.querySelector('#params section:last-child'),'<a href="http://127.0.0.1:5174/#/demo/tabby">Inspect and explode parts ↗</a> &nbsp; <a href="' + chassisUrl + '" download>Chassis GLB ↓</a><br><a href="./reference.html">8K reference guide ↗</a>')
 document.querySelector('#evidence').innerHTML='<a href="' + baseImage + '" target="_blank"><img src="' + baseImage + '" alt="Base" style="width:100%">Four bare views ↗</a><a href="' + wardrobeImage + '" target="_blank"><img src="' + wardrobeImage + '" style="width:100%">Detached wardrobe ↗</a>'
 stage.frame('Full',0)
 renderButton(stage,'chassis')
 ready('Model · WebGL')
 if(location.search.includes('test'))Object.assign(window,{stage,body})
}
