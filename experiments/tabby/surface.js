import * as T from 'three'

// The pattern plane is a 400 × 600 mm orthographic window on the standing
// character. Project once at rest to get both depth and rig weights. Each
// attachment uses the original skin's joint order and its original bind space.
export function measure(mesh){
 mesh.updateWorldMatrix(true,false)
 const local=mesh.matrixWorld.clone().invert()
 const {position,skinIndex,skinWeight}=mesh.geometry.attributes
 const indices=mesh.geometry.index.array
 const W=401,H=601,N=W*H
 const xyz=new Float32Array(position.count*3)
 const point=new T.Vector3()
 for(let i=0;i<position.count;i++){
  point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld)
  xyz[3*i]=1000*point.x+280;xyz[3*i+1]=730-1000*point.y;xyz[3*i+2]=1000*point.z
 }
 const sides=[1,-1].map(sign=>{
  const depth=new Float32Array(N).fill(-Infinity)
  const triangle=new Int32Array(N).fill(-1)
  const weights=new Float32Array(N*2)
  for(let t=0;t<indices.length;t+=3){
   const ia=indices[t]*3,ib=indices[t+1]*3,ic=indices[t+2]*3
   const ax=xyz[ia],ay=xyz[ia+1],bx=xyz[ib],by=xyz[ib+1],cx=xyz[ic],cy=xyz[ic+1]
   const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
   if(Math.abs(det)<.00001)continue
   const right=Math.min(W-1,Math.floor(Math.max(ax,bx,cx)))
   const bottom=Math.min(H-1,Math.floor(Math.max(ay,by,cy)))
   const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx)))
   for(let y=Math.max(0,Math.ceil(Math.min(ay,by,cy)));y<=bottom;y++)for(let x=left;x<=right;x++){
    const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det
    const b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det
    if(a<0||b<0||a+b>1)continue
    const z=sign*(a*xyz[ia+2]+b*xyz[ib+2]+(1-a-b)*xyz[ic+2])
    const pixel=(sign>0?x:400-x)+W*y
    if(z>depth[pixel]){
     depth[pixel]=z;triangle[pixel]=t
     weights[2*pixel]=a;weights[2*pixel+1]=b
    }
   }
  }
  function locate(x,y){
   const px=T.MathUtils.clamp(Math.round(x),0,W-1),py=T.MathUtils.clamp(Math.round(y),0,H-1)
   const index=py*W+px
   if(triangle[index]>=0)return index
   // Scissor-cut edges overhang the coat by a few millimetres.
   for(let r=1;r<=12;r++)for(const n of [index+r,index-r,index+W*r,index-W*r])if(triangle[n]>=0)return n
   throw Error('Pattern is outside the garment at '+px+', '+py)
  }
  function sample(x,y,lift=0){
   const idx=locate(x,y)
   let z=0,mass=0
   for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
    const q=idx+i+j*W
    if(triangle[q]>=0&&Math.abs(depth[q]-depth[idx])<5){
     const w=(3-Math.abs(i))*(3-Math.abs(j))
     z+=depth[q]*w;mass+=w
    }
   }
   return new T.Vector3(sign*(x-200)-80,730-y,sign*(z/mass+lift))
  }
  return {sample,triangle,weights,locate,sign}
 })
 function bind(name,geometry,material,rear=false){
  const side=sides[+rear],pos=geometry.attributes.position
  const joint=new Uint16Array(pos.count*4),weight=new Float32Array(pos.count*4)
  for(let i=0;i<pos.count;i++){
   const px=side.locate(200+side.sign*(pos.getX(i)+80),730-pos.getY(i))
   const t=side.triangle[px],a=side.weights[px*2],b=side.weights[px*2+1]
   const sum=new Map()
   for(let j=0;j<3;j++){
    const vi=indices[t+j],factor=j===0?a:j===1?b:1-a-b
    for(let lane=0;lane<4;lane++){
     const w=skinWeight.getComponent(vi,lane)*factor
     if(w<=0)continue
     const id=skinIndex.getComponent(vi,lane)
     sum.set(id,(sum.get(id)||0)+w)
    }
   }
   const ranking=[...sum].sort((a,b)=>b[1]-a[1]).slice(0,4)
   const total=ranking.reduce((s,item)=>s+item[1],0)
   if(!total)throw Error('Unweighted garment vertex')
   ranking.forEach(([j,w],k)=>{joint[i*4+k]=j;weight[i*4+k]=w/total})
  }
  geometry.scale(.001,.001,.001);geometry.applyMatrix4(local)
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(joint,4))
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4))
  const obj=new T.SkinnedMesh(geometry,material)
  obj.name=name;obj.bind(mesh.skeleton,mesh.bindMatrix);obj.frustumCulled=false
  obj.castShadow=obj.receiveShadow=true;mesh.parent.add(obj)
  return obj
 }
 return {front:sides[0].sample,back:sides[1].sample,bind}
}
