import * as T from 'three'

// Actual RGB medians, each measured over a 16 × 20 px area. The animation
// samples describe the photographed surface, not a physically de-lit albedo.
export const palettes={
 bible:{gold:'#ce9334',rose:'#b56e6b',slate:'#5f6372',olive:'#71734e',fawn:'#876657',cream:'#dec3a4'},
 anchor:{gold:'#dc9539',rose:'#b67062',slate:'#676465',olive:'#676749',fawn:'#997960',cream:'#dec3a4'},
 danceA:{gold:'#dc9938',rose:'#af6e5e',slate:'#6b6c6b',olive:'#646746',fawn:'#6d5a45',cream:'#dec3a4'},
 danceB:{gold:'#e5a03d',rose:'#ae6b5b',slate:'#686869',olive:'#636645',fawn:'#7f684f',cream:'#dec3a4'}
}
export const patches=[
 ['gold','Mustard','felt'],['rose','Rose','felt'],['slate','Slate','denim'],
 ['olive','Olive','felt'],['fawn','Fawn','felt'],['cream','Oat','felt']
]
export function randomSource(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
const tileCache=new Map()
const W=512,pi=Math.PI
function weave(kind){
 if(tileCache.has(kind))return tileCache.get(kind)
 const denim=kind==='denim',rand=randomSource(404)
 const height=new Float32Array(W*W)
 const albedo=new Uint8ClampedArray(4*W*W),normal=new Uint8ClampedArray(albedo.length),orm=new Uint8ClampedArray(albedo.length)
 const field=Float32Array.from({length:W*W},()=>rand()-.5)
 function noise(x,y,n){
  const u=x/n,v=y/n,a=Math.floor(u),b=Math.floor(v),t=u-a,s=v-b,N=W/n
  const at=(i,j)=>field[((i+N)%N)+((j+N)%N)*N]
  return (at(a,b)*(1-t)+at(a+1,b)*t)*(1-s)+(at(a,b+1)*(1-t)+at(a+1,b+1)*t)*s
 }
 for(let y=0;y<W;y++)for(let x=0;x<W;x++){
  const i=y*W+x,k=i*4,small=field[i],tuft=noise(x,y,4),flock=noise(x,y,16),dye=noise(x,y,64)
  let response=0,gloss=0
  if(denim){
   // 3/1 warp-faced twill. Each adjacent pick moves the float one yarn.
   const u=x/8+.24*flock,v=y/8+.17*tuft
   const warp=(Math.floor(u)-Math.floor(v)+128)%4!==0
   const q=warp?u:v,phase=(u-v)*pi/2
   const crown=Math.pow(Math.abs(Math.sin(pi*q)),.45)
   const ply=Math.sin(6.28*(2*q+(warp?v:u)*.55)+3*tuft)
   height[i]=.48*crown+.24*Math.sin(phase)+.09*ply+.13*small
   response=(warp?181:235)+39*crown+13*ply+54*small+23*flock+16*dye
   gloss=222-62*crown+12*tuft
  }else{
   // Short tangled fibres have no privileged direction. The same clumps
   // control height, roughness, darker valleys and lighter tips.
   const mat=.54*small+.47*noise(x,y,2)+.26*tuft+.17*flock
   height[i]=mat+.06*dye
   response=213+155*mat+34*flock+19*dye
   gloss=227-54*mat+10*flock
  }
  albedo[k]=albedo[k+1]=albedo[k+2]=response;albedo[k+3]=255
  orm[k]=225+height[i]*45;orm[k+1]=gloss;orm[k+2]=0;orm[k+3]=255
 }
 for(let y=0;y<W;y++)for(let x=0;x<W;x++){
  const dx=height[y*W+(x+W-1)%W]-height[y*W+(x+1)%W]
  const dy=height[((y+W-1)%W)*W+x]-height[((y+1)%W)*W+x]
  const q=127/Math.hypot(dx,dy,1),k=(y*W+x)*4
  normal[k]=128+q*dx;normal[k+1]=128+q*dy;normal[k+2]=128+q;normal[k+3]=255
 }
 function upload(data,name){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=W
  const ctx=canvas.getContext('2d');ctx.putImageData(new ImageData(data,W,W),0,0)
  const tex=new T.CanvasTexture(canvas)
  tex.name=kind+' '+name;tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=8;tex.flipY=false
  if(name==='colour')tex.colorSpace=T.SRGBColorSpace
  return tex
 }
 const maps={albedo:upload(albedo,'colour'),normal:upload(normal,'normal'),rough:upload(orm,'surface')}
 maps.ao=maps.rough
 tileCache.set(kind,maps);return maps
}
let flax
export async function loadLinen(){
 if(!flax){
  const {makeFabric}=await import('@swatches/examples/simulated-cloth/source/cloth-kernel.js')
  flax=makeFabric()
 }
 return flax
}

export function wardrobeMaterials(){
 const cloth={},settings={}
 for(const [key,label,kind] of patches){
  settings[key]={kind,colour:palettes.bible[key],scale:1}
  cloth[key]=new T.MeshPhysicalMaterial({name:label+' patch',side:T.DoubleSide})
 }
 function refresh(key){
  const m=cloth[key],{kind,colour,scale}=settings[key]
  const linen=kind==='linen'
  const maps=linen?flax:weave(kind)
  for(const k of ['map','normalMap','roughnessMap','aoMap'])m[k]?.dispose()
  m.map=maps.albedo.clone();m.normalMap=maps.normal.clone();m.roughnessMap=maps.rough.clone();m.aoMap=maps.ao.clone()
  // The generated G and B channels already contain roughness and zero metal.
  // Sharing one sampler avoids baking a new copy for every glTF material.
  m.metalnessMap=linen?null:m.roughnessMap
  const pitch=linen?115:kind==='denim'?78:62
  for(const map of [m.map,m.normalMap,m.roughnessMap,m.aoMap]){
   map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.setScalar(100/pitch/scale);map.needsUpdate=true
  }
  m.color.set(colour)
  if(linen)m.color.multiply(new T.Color().setRGB(1.85,2.32,3.5))
  else m.color.multiplyScalar(1.25)
  for(const channel of ['r','g','b'])m.color[channel]=Math.min(m.color[channel],1)
  m.normalScale.setScalar(kind==='felt'?.72:linen?.61:.8)
  m.sheen=kind==='felt'?.85:.42;m.sheenColor.set(colour);m.sheenRoughness=.78
  m.roughness=1;m.metalness=0;m.aoMapIntensity=.6;m.needsUpdate=true
 }
 for(const [key] of patches)refresh(key)
 return {cloth,settings,refresh}
}
