import * as T from 'three'
import {heading,choices,ready,section,note,tool,host,problem} from './study.js'
import {studio,oldTabby} from './stage.js'
import {tailor} from './tailoring.js'
import {palettes,patches,loadLinen} from './textiles.js'

const sources=[
 ['bible','Bible palette','portrait.jpg','Approved portrait and coat'],
 ['anchor','Green-screen still','anchor.jpg','Tabby animation anchor · 720 × 1280'],
 ['danceA','Dance A · 1.5 s','dance-a.png','Dance A · frame 36 · 720 × 1280'],
 ['danceB','Dance B · 1.5 s','dance-b.png','Dance B · frame 36 · 720 × 1280']
]
const labels={gold:'Mustard chest',rose:'Rose pocket',slate:'Slate denim',olive:'Olive lining',fawn:'Button strip',cream:'Oat lapel'}
const id=k=>document.getElementById(k)

export async function open(){
 heading('01','Tabby','Select a patch on the coat or a swatch below. Change the fabric and compare it with the original.','Drag to orbit · Scroll to zoom · Select a panel')
 const stage=studio(-.078),tabby=await oldTabby()
 stage.scene.add(tabby)
 const suit=tailor(tabby)
 const {orbit,renderer,request,camera}=stage
 const face=location.search.includes('test')
 if(face)Object.assign(window,{suit,stage,tabby})
 let key='rose',source='bible',fitted=true,busy=false
 const buttons=new Map()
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
 const select=section('Patchwork')
 select.id='controls'
 const swatches=document.createElement('div')
 swatches.className='swatches';select.append(swatches)
 for(const [k,label] of patches){
  const b=document.createElement('button');b.type='button';b.title=labels[k]
  b.innerHTML='<span></span>'+label
  b.onclick=()=>choose(k)
  swatches.append(b);buttons.set(k,b)
 }
 const controls=document.createElement('div')
 controls.innerHTML=`<label>Fabric<select id="material"><option value="felt">Wool felt</option><option value="denim">3/1 denim</option><option value="linen">Plain weave</option></select></label>
  <label>Grain size <input id="grain" type="range" min="55" max="210" step="5" value="100"><output id="size">1.0×</output></label>
  <div class="sample" id="sample"><div><strong id="part"></strong><span id="value"></span></div></div>
  <label>Colour source<select id="palette">${sources.map(([k,label])=>'<option value="'+k+'">'+label+'</option>').join('')}</select></label>
  <div id="sourceImg" hidden><a target="_blank" rel="noopener" id="stillLink"><img alt="Tabby source frame" id="still"></a><div><strong id="sourceTitle"></strong><p>Median colour from a 16 × 20 pixel patch. Oat keeps its Bible colour.</p></div></div>
  <div class="buttons"><button id="undo">Reset fabrics</button><button id="save">Save GLB ↓</button></div>
  <small id="bench-note">The coat follows Tabby’s skeleton. The two physics samples run on their own benches.</small>`
 select.append(controls)
 function choose(value){
  key=value
  const item=suit.settings[key]
  for(const [k,b] of buttons){
   b.setAttribute('aria-pressed',String(k===key))
   b.style.setProperty('--chip',suit.settings[k].colour)
   b.querySelector('span').dataset.grain=suit.settings[k].kind
  }
  id('material').value=item.kind
  id('grain').value=Math.round(item.scale*100)
  id('size').textContent=item.scale.toFixed(2)+'×'
  id('part').textContent=labels[key]
  id('value').textContent=item.colour.toUpperCase()
  const field=id('sample')
  field.style.setProperty('--chip',item.colour)
  field.dataset.grain=item.kind
  // Preview the actual base-colour canvas for the selected garment.
  field.style.backgroundImage='url("'+suit.cloth[key].map.image.toDataURL('image/jpeg',.88)+'")'
  field.style.backgroundSize=Math.round((item.kind==='linen'?710:490)*item.scale)+'px'
 }
 function update(){
  suit.refresh(key);choose(key);request()
 }
 function colour(name){
  source=name
  const [,,img,caption]=sources.find(s=>s[0]===source)
  id('sourceImg').hidden=source==='bible'
  id('still').src=id('stillLink').href='art/'+img;id('sourceTitle').textContent=caption
  for(const [k] of patches){
   suit.settings[k].colour=palettes[source][k]
   suit.refresh(k)
  }
  choose(key);request()
 }
 id('palette').onchange=e=>colour(e.target.value)
 id('material').onchange=async e=>{
  const selected=key,kind=e.target.value
  if(kind==='linen'){
   id('material').disabled=true
   id('bench-note').textContent='Preparing the woven cloth sample…'
   try{await loadLinen()}catch(e){problem(e);return}
   finally{id('material').disabled=false}
  }
  suit.settings[selected].kind=kind
  suit.refresh(selected);choose(key);request()
  id('bench-note').textContent=kind==='linen'?'Uses the weave maps from Woven cloth. The panel stays on Tabby’s rig.':'This changes the material on Tabby. Test live cloth movement in the other two studies.'
 }
 id('grain').oninput=e=>{
  const item=suit.settings[key],m=suit.cloth[key]
  const scale=Number(e.target.value)/100
  for(const map of [m.map,m.normalMap,m.roughnessMap,m.aoMap])map.repeat.multiplyScalar(item.scale/scale)
  item.scale=scale;id('size').textContent=scale.toFixed(2)+'×'
  id('sample').style.backgroundSize=Math.round((item.kind==='linen'?710:490)*scale)+'px'
  request()
 }
 id('undo').onclick=()=>{
  for(const [k,,kind] of patches){suit.settings[k].kind=kind;suit.settings[k].scale=1}
  id('palette').value='bible';colour('bible')
  id('bench-note').textContent='Restored the starting colours, fabrics and grain sizes.'
 }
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
 id('save').onclick=async()=>{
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
 choose(key)
 frame('Detail')
 ready('Fitted · WebGL')
}
