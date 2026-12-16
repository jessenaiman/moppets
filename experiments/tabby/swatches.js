import danceB from './art/dance-b.png'
import danceA from './art/dance-a.png'
import still from './art/anchor.jpg'
import cover from './art/portrait.jpg'
import {section,problem} from './study.js'
import {palettes,patches,loadLinen} from './textiles.js'
const sources=[
 ['bible','Bible palette',cover,'Approved portrait and coat'],
 ['anchor','Green-screen still',still,'Tabby animation anchor · 720 × 1280'],
 ['danceA','Dance A · 1.5 s',danceA,'Dance A · frame 36 · 720 × 1280'],
 ['danceB','Dance B · 1.5 s',danceB,'Dance B · frame 36 · 720 × 1280']
]
const labels={gold:'Mustard chest',rose:'Rose pocket',slate:'Slate denim',olive:'Olive insert',fawn:'Fawn accent',cream:'Oat accent'}
const id=k=>document.getElementById(k)


export function samples(suit,request,message,onSave){
 let key='rose',source='bible'
 const buttons=new Map()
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
  <small id="bench-note">${message}</small>`
 select.append(controls)
 const previews=new WeakMap()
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
  const image=suit.cloth[key].map.image
  if(!previews.has(image))previews.set(image,image.toDataURL('image/jpeg',.88))
  field.style.backgroundImage='url("'+previews.get(image)+'")'
  field.style.backgroundSize=Math.round((item.kind==='linen'?710:490)*item.scale)+'px'
 }
 function colour(name){
  source=name
  const [,,img,caption]=sources.find(s=>s[0]===source)
  id('sourceImg').hidden=source==='bible'
  id('still').src=id('stillLink').href=img;id('sourceTitle').textContent=caption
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
  id('bench-note').textContent=kind==='linen'?'Uses the surface maps from Woven cloth.':'Try the two fabric studies to test drape and tearing.'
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
 id('save').onclick=()=>onSave(source)
 choose(key)
 return choose
}
