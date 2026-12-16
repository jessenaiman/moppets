// Sample each output pixel in Three.js. A tile uses the same world-space
// camera and lighting as the full composition, with an offset frustum.
import * as T from 'three'
import {tool} from './study.js'

export function renderButton(stage, name) {
 const {renderer,camera,scene,request}=stage
 const button=tool('Render 8K',async()=>{
  const width=7680,height=4320,w=1920,h=1080
  button.disabled=true
  button.textContent='Rendering…'
  const canvas=document.createElement('canvas')
  try{
   canvas.width=width
   canvas.height=height
   const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
   ctx.save()
   ctx.scale(width,height)
   const paper=ctx.createRadialGradient(.47,.46,0,.47,.46,.76)
   paper.addColorStop(0,'#e2dacb')
   paper.addColorStop(.61,'#c5beb4')
   paper.addColorStop(1,'#99958c')
   ctx.fillStyle=paper
   ctx.fillRect(0,0,1,1)
   ctx.restore()
   const size=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio()
   const lens=camera.clone()
   if(lens.aspect>width/height)lens.zoom*=width/height/lens.aspect
   try {
    renderer.setDrawingBufferSize(w,h,1)
    for(let y=0;y<height;y+=h)for(let x=0;x<width;x+=w){
     lens.setViewOffset(width,height,x,y,w,h)
     renderer.render(scene,lens)
     ctx.drawImage(renderer.domElement,x,y)
    }
   }finally{
    renderer.setDrawingBufferSize(size.x,size.y,ratio)
    renderer.render(scene,camera)
    request()
   }
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
   if(!blob)throw Error('The browser could not encode this frame.')
   const a=document.createElement('a')
   a.download='Tabby-'+name+'-3D-7680x4320.png'
   a.href=URL.createObjectURL(blob)
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   button.textContent='Render 8K'
  }catch(error){
   button.textContent='Render failed · Retry'
   button.title=error.message
   console.error(error)
  }finally{
   canvas.width=canvas.height=1
   button.disabled=false
  }
 })
 button.title='Render the current 3D view directly at 7680 × 4320 without the interface'
}
