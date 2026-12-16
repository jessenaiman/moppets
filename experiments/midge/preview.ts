import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {installLights, setups} from './src/lighting'
import {createMidgeModel} from './src/createMidgeModel'
import {takes, type Take,type Face,type direct} from './src/performance'

const ui=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
const render=ui('render')
const model=createMidgeModel()
const rig=model.userData.sculptRuntime as ReturnType<typeof direct>
const actor=rig.animationController
const scene=new T.Scene(), renderer=new T.WebGLRenderer({alpha:true,antialias:true})
renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=.76
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
render.append(renderer.domElement)
const env=new T.PMREMGenerator(renderer)
const room=new RoomEnvironment()
const studio=env.fromScene(room,.04)
room.dispose();env.dispose()
scene.environment=studio.texture
scene.add(model)
const lights=installLights(scene)
const camera=new T.PerspectiveCamera(21,.8,.01,30)
const controls=new OrbitControls(camera, renderer.domElement)
controls.enableDamping=true;controls.dampingFactor=.13;controls.autoRotateSpeed=1.4
controls.maxPolarAngle=Math.PI*.56
const params=new URLSearchParams(location.search)
const review=params.has('review')||params.has('gates')
if(review)scene.background=new T.Color('#c3aea8')
if(params.has('gates'))lights.feet.forEach(f=>f.visible=false)
const takeButtons:HTMLButtonElement[]=[],lightButtons:HTMLButtonElement[]=[]
const views=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-angle]'))
function pressed(btn:HTMLElement,on:boolean){btn.setAttribute('aria-pressed',String(on))}
function spin(on:boolean){controls.autoRotate=on;pressed(ui('spin'),on)}
function aim(degrees:number){
 spin(false)
 const theta=degrees*Math.PI/180
 const distance=Math.max(2.01,1.61/camera.aspect)
 controls.target.set(0,.29,0)
 camera.position.set(Math.sin(theta)*distance,.29+distance*.064,Math.cos(theta)*distance)
 controls.minDistance=.41;controls.maxDistance=distance*2.1
 controls.update()
 for(const b of views)pressed(b,Number(b.dataset.angle)===degrees)
}
for(const b of views)b.onclick=()=>aim(Number(b.dataset.angle))
controls.addEventListener('start',()=>{spin(false);views.forEach(b=>pressed(b,false))})
ui('spin').onclick=()=>spin(!controls.autoRotate)
ui('wire').onclick=()=>{
 const on=ui('wire').getAttribute('aria-pressed')!=='true'
 model.traverse(o=>{if(o instanceof T.Mesh)o.material.wireframe=on})
 pressed(ui('wire'),on)
}
ui('compare').onclick=()=>{
 const art=ui('art')
 art.hidden=!art.hidden;pressed(ui('compare'),!art.hidden)
}
ui('reset').onclick=()=>aim(-22)
new ResizeObserver(()=>{
 const w=render.clientWidth,h=render.clientHeight
 if(!w||!h)return
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
 aim(ui('art').hidden?-22:-13)
}).observe(render)
const play=ui('pause'),seek=ui<HTMLInputElement>('seek')
function state(){
 play.textContent=actor.paused?'▶':'Ⅱ'
 play.setAttribute('aria-label',actor.paused?'Play':'Pause')
}
function cue(id:Take){
 actor.play(id);actor.expression(ui<HTMLSelectElement>('face').value as Face);state()
}
for(const [i,[id,label]] of takes.entries()){
 const b=document.createElement('button')
 b.innerHTML='<span>0'+(i+1)+'</span>'+label+'<b>▷</b>'
 b.onclick=()=>cue(id)
 ui('takes').append(b);takeButtons.push(b)
}
let length=6
actor.subscribe(id=>{
 takes.forEach(([key,,seconds],i)=>{
  const current=key===id
  if(current){length=seconds;ui('length').textContent=seconds.toFixed(1)+' s'}
  pressed(takeButtons[i],current)
 })
 state()
})
play.onclick=()=>{actor.pause(!actor.paused);state()}
seek.oninput=()=>{actor.seek(actor.active,Number(seek.value)*length);state()}
const face=ui<HTMLSelectElement>('face')
face.onchange=()=>actor.expression(face.value as Face)
for(const name of Object.keys(setups) as (keyof typeof setups)[]){
 const b=document.createElement('button');b.textContent=name
 b.onclick=()=>{
  lights.preset(name)
  const p=setups[name]
  ui('stage').style.background='radial-gradient(ellipse at 50% 46%,'+p[7]+','+p[8]+')'
  lightButtons.forEach(btn=>pressed(btn,btn===b))
 }
 pressed(b,name==='Portrait');lightButtons.push(b);ui('lighting').append(b)
}
aim(-22)
if(review) Object.assign(window,{model,scene,renderer,camera,controls,rig})
else{
 cue('idle')
 let last=performance.now()
 renderer.setAnimationLoop(now=>{
  const dt=Math.min(.08,(now-last)*.001);last=now
  actor.advance(dt);controls.update(dt)
  renderer.render(scene,camera)
  seek.value=String(actor.time/length)
  ui('seconds').textContent=actor.time.toFixed(1)+' s'
 })
}
