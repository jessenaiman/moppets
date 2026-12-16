import * as T from 'three'

type Paints=Record<string,T.MeshStandardMaterial>
const clamp=(x:number)=>Math.min(1,Math.max(0,x))
const sq=(x:number)=>x*x
const TAU=2*Math.PI
function seedRandom(seed:number){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
const rng=seedRandom(404)
const lattice=Float32Array.from({length:65536},rng)
function grain(x:number,y:number){
 const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j
 const n=(u:number,v:number)=>lattice[(u&255)+256*(v&255)]
 return ((1-a)*n(i,j)+a*n(i+1,j))*(1-b)+((1-a)*n(i,j+1)+a*n(i+1,j+1))*b-.5
}

// Stable material coordinates. Each finish shares a wear field between pigment,
// microsurface roughness and tangent normal. Maps travel with the GLB.
function finish(mat:T.MeshStandardMaterial,type:string,w=256,h=w,relief=.2){
 const color=new Uint8ClampedArray(w*h*4),orm=new Uint8ClampedArray(color.length)
 const normal=new Uint8ClampedArray(color.length),height=new Float32Array(w*h)
 const rnd=seedRandom(1979+w)
 const c=mat.color.clone().convertLinearToSRGB().multiplyScalar(255)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/w,v=y/h,i=y*w+x,k=i*4
  const micro=rnd()-.5, pore=grain(x*.46,y*.46),cloud=grain(x/14,y/14),mottle=grain(x/48,y/48)
  let amount=1+.17*micro+.16*pore+.096*cloud+.085*mottle
  let bump=.39*micro+.43*pore+.16*cloud
  let gloss=mat.roughness+.25*pore+.11*micro+.12*cloud,metal=mat.metalness
  let r=c.r,g=c.g,b=c.b
  if(type==='face'||type==='rear'||type==='body'){
   const a=(u-.5)*2.67,t=(v-.5)*1.72
   const rho=Math.hypot(Math.max(Math.abs(a)-.962,0),Math.max(Math.abs(t)-.488,0))
   const edge=type==='body'?Math.min(v,1-v)*.61:Math.abs(rho-(type==='face'?.279:.249))
   const erosion=cloud*.028+.019*mottle+.013*pore+.007*micro
   const chip=clamp((.003+erosion-edge)*350)+clamp((pore+.45*cloud+.24*micro-.593)*14)
   const rim=clamp((.021+erosion-edge)*52)
   amount*=1+.14*rim-.09*clamp((.07-edge)*14)
   if(type==='face'){
    const dist=Math.hypot(Math.abs(a)-.409,t-.014)
    const eyeShadow=clamp(1-Math.abs(dist-.39)/.145)
    const noseShadow=Math.exp(-sq(a/.178)-sq((t+.33)/.118))
    const bolt=Math.hypot(Math.abs(a)-1.034,Math.abs(t)-.61)
    amount*=1-.58*eyeShadow*eyeShadow-.34*noseShadow-.48*clamp(1-bolt/.102)
   }
   const exposed=clamp(chip)
   r+=(151-r)*exposed;g+=(95-g)*exposed;b+=(58-b)*exposed
   bump-=exposed*1.6;gloss+=exposed*.23;metal+=exposed*.35
  }else if(type==='denim'){
   const a=u*448+.19*cloud,b0=v*140+.12*cloud
   const warp=(Math.floor(a)+Math.floor(b0))%4!==0
   const thread= Math.pow(Math.abs(Math.sin(pi*(warp?a:b0))),.44)
   const diagonal=Math.cos((a+b0)*TAU/4)
   amount=(.71+.35*thread+.061*diagonal+.29*micro+.21*pore+.12*cloud)*(warp?.96:1.22)
   bump=thread+.16*micro+.28*diagonal;gloss=.88-.17*thread+.12*pore
  }else if(type==='leather'){
   const toe=Math.exp(-sq((u-.5)/.17)-sq((v-.2)/.17))
   const friction=clamp((.23+toe*.347+.19*mottle+.35*cloud+.23*pore+.26*micro-.734)*4)
   r+=friction*96;g+=friction*91;b+=friction*61
   amount+=.22*cloud+.17*mottle+.21*micro
   bump+=.24*grain(x*.18,y*.45)-friction*.29;gloss=.502+.222*pore+.16*cloud-.095*toe+.15*friction
  }else if(type==='wool'||type==='suede'){
   const fibers=.28*Math.sin(.82*x+1.91*y+cloud)+.25*grain(x*.56,y*.13)
   amount+=(type==='suede'?.36:1)*fibers+.38*micro+.22*cloud;bump+=fibers
  }else if(type==='brass'){
   const tarnish=clamp(1.74*cloud+.38*micro+.6*mottle-.23)
   amount*=1-.52*tarnish+.071*Math.sin(y*2.94)
   gloss+=.22*tarnish
  }else if(type==='china'){
   amount=1+micro*.065+cloud*.054+pore*.082-.16*clamp((pore+cloud*.5-.474)*11)
  }
  color.set([r*amount,g*amount,b*amount,255],k)
  orm.set([255,255*clamp(gloss),255*clamp(metal),255],k)
  height[i]=bump
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=x+y*w
  const nx=relief*(height[(x+w-1)%w+y*w]-height[(x+1)%w+y*w])
  const ny=relief*(height[x+(y+h-1)%h*w]-height[x+(y+1)%h*w])
  const mul=127/Math.hypot(nx,ny,1)
  normal.set([128+nx*mul,128+ny*mul,128+mul,255],i*4)
 }
 function upload(data:Uint8ClampedArray,channel:string){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data),w,h),0,0)
  const tex=new T.CanvasTexture(canvas)
  tex.flipY=false;tex.name=mat.name+'_'+channel
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8
  if(channel==='color')tex.colorSpace=T.SRGBColorSpace
  return tex
 }
 mat.map=upload(color,'color'); mat.color.set(0xffffff)
 mat.roughnessMap=mat.metalnessMap=upload(orm,'orm')
 mat.roughness=mat.metalness=1;mat.normalMap=upload(normal,'normal')
}
const pi=Math.PI
export function surface(p:Paints){
 const copy=(id:string,base:string)=>{p[id]=p[base].clone();p[id].name=id}
 copy('face','mint');copy('rear','petrol');copy('paper','ivory')
 p.face.color.set('#80af9c');p.mint.color.set('#86ae99');p.paper.color.set('#ebca95');p.paper.roughness=.77
 p.ivory.color.set('#ffe5c3');p.ink.color.set('#170e17');p.ink.roughness=.16
 p.indigo.color.set('#354054')
 p.red.color.set('#ad1d1c');p.yarn.color.set('#c53227')
 p.oxblood.color.set('#5c2928');p.ochre.color.set('#c17b16')
 p.brass.color.set('#deaa60');p.brass.metalness=.79
 finish(p.face,'face',1024,640,.255);finish(p.rear,'rear',768,512,.3)
 finish(p.mint,'body',512,256,.26);finish(p.petrol,'paint')
 finish(p.indigo,'denim',1024,384,.33)
 finish(p.oxblood,'leather',768,384,.27);finish(p.chocolate,'leather',128,128,.29)
 finish(p.brass,'brass',256,128,.21)
 finish(p.ivory,'china',384,192,.062);finish(p.opal,'china',256,128,.16)
 finish(p.paper,'china',256,160,.13);finish(p.vermilion,'paint',128,128,.17)
 finish(p.ochre,'suede',384,192,.65)
 for(const [key,w,h] of [['red',512,96],['yarn',512,96],['yarnShade',512,96],['carbon',128,96],['sole',256,96]] as const)
  finish(p[key],key==='carbon'||key==='sole'?'rubber':'wool',w,h,.46)
}
