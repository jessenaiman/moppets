import * as T from 'three'
import {heading,choices,section,note,ready,tool} from './study.js'
import {studio} from './stage.js'
import {createTabbyModel} from './chassis/createTabbyModel.ts'
export async function open(){
 heading('01','Tabby','Bare chassis · 96 cm. Inspect the tablet, ear shapes, moving joints and paws before dressing the model.','Drag to orbit · Scroll to zoom')
 const stage=studio(),body=createTabbyModel()
 stage.scene.add(body)
 const materials=new Map()
 const clay=new T.MeshStandardMaterial({name:'Clay',color:'#bba699',roughness:.85})
 body.traverse(o=>{if(o.isMesh)materials.set(o,o.material)})
 function finish(id){
  materials.forEach((m,o)=>{o.material=id==='clay'?clay:m});stage.request()
 }
 choices(section('Surface'),[['clay','Clay'],['colour','Colour']],'clay',finish)
 finish('clay')
 const view=section('Camera')
 const angles={Front:0,Three:-.57,Side:-Math.PI/2,Back:Math.PI}
 choices(view,[['Front','Front'],['Three','¾'],['Side','Side'],['Back','Back'],['Head','Head'],['Body','Joints']],'Front',v=>{stage.frame(v in angles?'Full':v,angles[v]??-.37)})
 tool('Turntable',b=>{stage.orbit.autoRotate=!stage.orbit.autoRotate;b.setAttribute('aria-pressed',String(stage.orbit.autoRotate));stage.request()})
 tool('Wireframe',b=>{const wire=!clay.wireframe;clay.wireframe=wire;materials.forEach(m=>m.wireframe=wire);b.setAttribute('aria-pressed',String(wire));stage.request()})
 note(section('Construction'),'New procedural geometry · Y-up · Feet on the floor. The coat and leg wraps are separate.')
 document.querySelector('#evidence').innerHTML='<a href="art/base.jpg" target="_blank"><img src="art/base.jpg" alt="Base" style="width:100%">Four bare views ↗</a><a href="art/wardrobe.jpg" target="_blank"><img src="art/wardrobe.jpg" style="width:100%">Detached wardrobe ↗</a>'
 stage.frame('Full',0)
 ready('Model · WebGL')
 if(location.search.includes('test'))Object.assign(window,{stage,body})
}
