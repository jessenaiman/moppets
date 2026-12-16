const id = key=>document.getElementById(key)
export const host = id('surface')
const query = new URLSearchParams(location.search)
const mode = ['wardrobe','denim','cloth','fit'].includes(query.get('view'))?query.get('view'):'base'
document.querySelector('[data-view="'+mode+'"]')?.setAttribute('aria-current','page')
export function heading(number,title,description,hint){
 id('kicker').textContent='Tabby   /   Study '+number
 id('name').textContent=title
 id('desc').textContent=description
 id('guide').textContent=hint
}
export function section(title){
 const block=document.createElement('section')
 block.innerHTML='<h2>'+title+'</h2>'
 id('params').append(block)
 return block
}
export function note(block,html){
 const s=document.createElement('small');s.innerHTML=html;block.append(s)
}
export function choices(parent,items,initial,choose){
 const row=document.createElement('div');row.className='buttons'
 const btns=items.map(([v,t])=>{
  const b=document.createElement('button');b.textContent=t;b.type='button'
  b.setAttribute('aria-pressed',String(v===initial))
  b.onclick=()=>{select(v);choose(v)};row.append(b);return b
 })
 const select=value=>btns.forEach((b,i)=>b.setAttribute('aria-pressed',String(items[i][0]===value)))
 parent.append(row);return select
}
export function tool(label,action){
 const b=document.createElement('button');b.textContent=label;b.onclick=()=>action(b);id('tools').append(b);return b
}
export function ready(message){
 id('loader').hidden=true;id('gpu').textContent=message;document.body.dataset.ready='yes'
}
export function problem(error){
 console.error(error)
 id('loader').hidden=false;id('loader').querySelector('span').textContent=error.message
 document.body.dataset.ready='error'
}
export async function hardware(){
 const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
 if(!adapter||adapter.info.isFallbackAdapter||/swiftshader|llvmpipe/i.test(adapter.info.architecture+' '+adapter.info.description))throw Error('This bench needs a hardware WebGPU adapter. Open the study in hardware-accelerated Chromium.')
 return adapter
}
export function schedule(draw){
 let dirty=true,prev=0,closed=false
 const request=()=>{dirty=true}
 async function frame(now){
  if(closed)return
  if(!document.hidden && now-prev>=1000/42){
   const dt=Math.min(.05,(now-prev)/1000)
   prev=now
   try{ const forced=dirty;dirty=false;await draw(dt,now,forced) }catch(e){problem(e);return}
  }
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
 addEventListener('pagehide',()=>closed=true,{once:true})
 return request
}
export function sizeWatcher(change){
 const update=()=>change(Math.max(1,host.clientWidth),Math.max(1,host.clientHeight),Math.min(1.5,devicePixelRatio,1440/Math.max(host.clientWidth,host.clientHeight)))
 update();new ResizeObserver(update).observe(host)
}
for(const image of document.querySelectorAll('#evidence .pair img'))image.closest('a').href=image.src
const labs={base:()=>import('./body.js'),wardrobe:()=>import('./rack.js'),cloth:()=>import('./cloth.js'),denim:()=>import('./denim.js')}
// Keep the earlier imported-rig experiment available only in local development.
if(import.meta.env.DEV)labs.fit=()=>import('./fitting.js')
;(labs[mode]||labs.base)().then(m=>m.open()).catch(problem)
