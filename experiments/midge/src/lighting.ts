import * as T from 'three'
export const setups = {
 Portrait: [0xffe2c6,2.63,0xd6e3ff,.54,0xffedcc,2.52,.64,'#c9b6aa','#9b837b'],
 Tungsten: [0xffbc82,3.3,0x8eb5ff,.86,0xff9749,4.8,.46,'#866046','#221b21'],
 Booth: [0x9fdbff,2.09,0xf5b39a,1.06,0x71dfff,4.5,.51,'#415867','#131924']
} as const
export function installLights(scene:T.Scene){
 const rig=new T.Group()
 rig.name='Portrait studio'
 scene.add(rig)
 const key=new T.DirectionalLight(),fill=new T.DirectionalLight(),rim=new T.DirectionalLight()
 function aim(light:T.DirectionalLight,x:number,y:number,z:number){
  rig.add(light,light.target)
  light.position.set(x,y,z)
  light.target.position.set(0,.3,0)
 }
 aim(key,-.46,1.32,.82);aim(fill,.8,.61,.62);aim(rim,-.26,1.06,-.69)
 key.castShadow=true
 key.shadow.mapSize.setScalar(2048)
 Object.assign(key.shadow.camera,{left:-.48,right:.48,bottom:-.52,top:.52,near:.72,far:2.19})
 key.shadow.camera.updateProjectionMatrix()
 key.shadow.normalBias=.00064
 key.shadow.bias=-.00008
 key.shadow.radius=6;key.shadow.intensity=.72

 // The soft penumbra directly under the soles remains behind on the floor.
 const c=document.createElement('canvas');c.width=c.height=128
 const ctx=c.getContext('2d')!
 const feather=ctx.createRadialGradient(64,64,3,64,64,64)
 feather.addColorStop(0,'#160e0acf');feather.addColorStop(.5,'#25171183');feather.addColorStop(1,'#311d1400')
 ctx.fillStyle=feather;ctx.fillRect(0,0,128,128)
 const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,toneMapped:false})
 const feet=[-1,1].map(s=>{
  const shadow=new T.Mesh(new T.PlaneGeometry(.198,.246),mat)
  shadow.position.set(s*.0679,.0001,.015)
  shadow.rotation.set(-Math.PI/2,0,s*.19)
  rig.add(shadow)
  return shadow
 })
 function preset(name:keyof typeof setups){
  const [k,ki,f,fi,r,ri,env]=setups[name]
  key.color.setHex(k);key.intensity=ki;fill.color.setHex(f);fill.intensity=fi
  rim.color.setHex(r);rim.intensity=ri;scene.environmentIntensity=env
 }
 preset('Portrait')
 return {preset,key,fill,rim,feet}
}
