import {host,heading,choices,tool,ready,hardware,section,note,schedule,sizeWatcher,problem} from './study.js'
import {TearableDenim,settledDenimDrape} from '@swatches/examples/simulated-tearable-denim/simulated-tearable-denim.js'
export async function open(){
 heading('03','Tearable denim','Pull near the worn centre to separate the threads. The two pinned rows support the weight of the rest of the sample.','Drag to pull · Scroll to zoom or lift a grip')
 const a=await hardware()
 const limits={maxComputeWorkgroupStorageSize:22544,maxStorageBuffersPerShaderStage:10,maxStorageBufferBindingSize:256*1024*1024,maxBufferSize:512*1024*1024}
 for(const [name,value] of Object.entries(limits))if(a.limits[name]<value)throw Error('This denim sample requires '+name+' of '+value+'.')
 const device=await a.requestDevice({requiredLimits:limits})
 device.addEventListener('uncapturederror',e=>problem(e.error))
 const canvas=document.createElement('canvas')
 const format=navigator.gpu.getPreferredCanvasFormat(),context=canvas.getContext('webgpu')
 context.configure({device,format,alphaMode:'opaque'})
 host.append(canvas)
 const cloth=new TearableDenim(device,format)
 await cloth.initialize(settledDenimDrape())
 let paused=false,dirty=true
 sizeWatcher((w,h,s)=>{
  canvas.width=Math.round(w*s);canvas.height=Math.round(h*s)
  cloth.setSize(canvas.width,canvas.height,w,h)
  cloth.camera.fovY=2*Math.atan(Math.max(.31,.405*h/w)/.98);dirty=true
 })
 const controls=section('Surface inspection')
 choices(controls,[['final','Denim'],['wear','Wear'],['presence','Threads'],['normals','Normals']],'final',value=>{cloth.setDebugMode(value);dirty=true})
 note(controls,'Wear shows abrasion. Threads separates warp and weft coverage. Normals show the direction of the surface.')
 const build=section('Construction')
 note(build,'62 × 40 cm · 3 over, 1 under · 0.7 mm thick<br>Use Reset to restore all the yarns after a tear.')
 note(build,'Installed sample · <a href="https://github.com/scottstts/Break-That-Denim" target="_blank" rel="noopener">Break That Denim</a> by Scott · GPL-3.0-only')
 const pause=tool('Pause',b=>{paused=!paused;if(paused)cloth.cancelPointers();b.textContent=paused?'Resume':'Pause'})
 tool('Reset',()=>{cloth.reset();cloth.camera.distance=.98;dirty=true;paused=false;pause.textContent='Pause'})
 for(const phase of ['down','move','up','cancel'])canvas.addEventListener('pointer'+phase,e=>{
  if(paused)return
  if(phase==='down')canvas.setPointerCapture(e.pointerId)
  if(!canvas.hasPointerCapture(e.pointerId)&&phase==='move')return
  cloth.pointer({phase,id:e.pointerId,time:e.timeStamp,x:e.offsetX,y:e.offsetY});dirty=true
 })
 canvas.addEventListener('wheel',e=>{e.preventDefault();cloth.wheel(e.deltaY);dirty=true},{passive:false})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cloth.cancelPointers();dirty=true})
 let first=true
 schedule(async(dt,now)=>{
  if(!dirty&&(paused||cloth.sleeping))return
  dirty=false
  if(!paused)cloth.update(dt,now)
  const encoder=device.createCommandEncoder()
  cloth.encode(encoder,context.getCurrentTexture().createView(),now/1000)
  device.queue.submit([encoder.finish()])
  await device.queue.onSubmittedWorkDone()
  if(first&&document.body.dataset.ready!=="error"){first=false;ready(a.info.vendor+' · WebGPU')}
  canvas.dataset.grip=String(cloth.gripping)
 })
 addEventListener('pagehide',()=>{cloth.dispose();device.destroy()},{once:true})
}
