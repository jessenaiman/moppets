import * as T from 'three'
import design from './design.json'
import {batch,block,group,mat,palette,ring,rod,sin,cos,tau,v,up} from './craft'
import {makeBoots,makeChassis,type Parts} from './chassis'
import {sleeve,tailor} from './wardrobe'

function washtub(root:T.Group){
  const bass=group(root,'Washtub bass')
  const zinc=mat('#938678',.54,.66), edge=mat('#b4a997',.38,.68)
  const oak=mat('#845338',.72),twine=mat('#e1c496',.88)
  bass.position.set(.014,0,.483)
  rod(bass,zinc,[0,.012,0],[0,.366,0],.238,'Galvanized body',.163)
  for(const y of [.016,.047,.252,.272,.352,.366])
    ring(bass,edge,.239-.204*y,y===.016?.011:.005,y,'Rolled steel')
  block(bass,zinc,[-.033,.091,.226],[.085,.114,.013],'Cleat plate')
  rod(bass,edge,[-.073,.062,.239],[.01,.062,.239],.012,'String cleat')
  const post=group(bass,'Broomstick')
  post.position.set(.085,.364,0)
  rod(post,oak,[0,0,0],[0,1.095,0],.036,'Neck',.031)
  for(let i=0;i<6;i++)ring(post,twine,.032,.003,1.004+i*.005,'Lashing')
  ring(post,edge,.038,.006,.022,'Heel socket')
  const string=group(bass,'Hemp string')
  const segments=[0,1].map(i=>rod(string,twine,[0,0,0],[0,1,0],.0032,'String '+i))
  const base=v(-.034,.061,.245),top=v(),knot=v(),grip=v()
  function pose(t:number,playing:boolean){
    bass.visible=playing
    const phase=t*tau/3.8
    // Draw more slowly than the release. The neck pivots at the tub rim.
    const beat=(t%3.8)/3.8
    const pull=T.MathUtils.smootherstep(beat,.10,.405)*(1-T.MathUtils.smootherstep(beat,.405,.49))
    post.rotation.z=-.136-.062*sin(phase-.26)
    top.set(-.031,1.022,.005).applyQuaternion(post.quaternion).add(post.position)
    grip.set(0,.657,0).applyQuaternion(post.quaternion).add(post.position).add(bass.position)
    knot.lerpVectors(base,top,.421)
    knot.x-=.094*pull
    knot.z+=.019*pull
    segments.forEach((segment,i)=>{
      const a=i?knot:base,b=i?top:knot
      segment.scale.y=a.distanceTo(b)
      segment.position.lerpVectors(a,b,.5)
      segment.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize())
    })
    return {grip,knot:knot.clone().add(bass.position),pull}
  }
  return {bass,pose}
}
const powPulse=(t:number,delay:number)=>Math.pow(.5+.5*Math.cos(t-delay),8)

// The live study uses the 23 named parts of the validated Gruff sculpt.
// Locations in the dressing and performance charts are in metres, +Z forward.
export function createGruffModel(){
  const root=group(new T.Group(),design.name)
  const upper=group(root,'Torso pivot'),head=group(upper,'Crown pivot')
  const c=palette()
  const nodes:Parts={}
  for(const {id} of design.parts){
    const parent=/^(leg_|cable_boot_|floor_)/.test(id)?root:
      /^(eye_|cream_crown|cable_head|cable_wrap_upper)/.test(id)?head:upper
    const g=nodes[id]=group(parent,id)
    g.userData.part=id
  }
  makeChassis(nodes,upper,head,c)
  makeBoots(nodes,c)
  const drape=tailor(nodes,c)
  const left=sleeve(nodes,c,1),right=sleeve(nodes,c,-1)
  for(const [id,obj] of Object.entries(nodes))
    if(!/^(leg_|arm_|cable_boot_|mint_cuff|cable_hand|denim_)/.test(id))batch(obj)
  const instrument=washtub(root)
  const sockets={
    pole:group(nodes.cable_hand_l,'Pole grip'),
    string:group(nodes.cable_hand_r,'String contact'),
    lead:group(nodes.floor_xlr_tail,'Lead exit')
  }
  sockets.lead.position.set(-.15,.711,-.14)
  sockets.pole.position.set(0,-.124,0)
  sockets.string.position.set(0,-.151,0)
  const offsets:Record<string,T.Vector3>={}
  for(const {id} of design.parts){
    const d=id.endsWith('_l')?1:-1
    offsets[id]= /eye_/.test(id)?v(d*.1,.24,.42):
      /cable_head|cream_crown|wrap_upper/.test(id)?v(0,id.startsWith('cream')?.58:.32,0):
      /arm_|cable_hand|mint_cuff/.test(id)?v(d*(id.startsWith('arm_')?.25:.48),id.startsWith('cable_hand')?-.14:0,0):
      /leg_|boot/.test(id)?v(d*.14,-.18,0):
      /coat/.test(id)?v(0,0,-.44):
      /patch|xlr/.test(id)?v(0,0,.34):v(0,0,0)
  }
  const meshes:Record<string,T.Mesh>={}
  const list=Object.entries(nodes).map(([id,node])=>{
    let meshCount=0
    node.traverse(item=>{
      if(item instanceof T.Mesh){
        item.userData.part=id
        item.name=id+' · '+item.name
        if(!meshCount)meshes[id]=item
        meshCount++
      }
    })
    return {name:id,componentId:id,meshCount}
  })
  root.userData.sculptRuntime={nodes,meshes,sockets}
  const base=new Map(Object.values(nodes).map(node=>[node,node.position.clone()]))
  function animate(t:number,playing:boolean,coat:boolean,explode:number){
    const phase=t*tau/3.8
    const {grip,knot,pull}=instrument.pose(t,playing)
    const reach=playing?1:0
    for(const [node,pos] of base)node.position.copy(pos)
    const nod=powPulse(phase,3.32)
    upper.position.y=.004*sin(phase)-(.018*pull+.022*nod)*reach
    head.rotation.z=.167+.029*sin(phase)+reach*(.09*sin(phase+.52)-.043*nod)
    head.rotation.x=-.017+reach*(.035+.067*pull+.13*nod)
    head.rotation.y=.052*sin(phase+.21)+reach*(.065-.13*nod)
    drape(.004*sin(phase-.41)+reach*.015*sin(phase*2-.56),reach*(.46+.66*powPulse(phase,3.54)))
    left(reach,grip.clone().sub(upper.position),sin(phase),-sockets.pole.position.y,sin(phase))
    right(reach,knot.clone().sub(upper.position),sin(phase+.75),-sockets.string.position.y,sin(phase-.5))
    for(const [id,node] of Object.entries(nodes)){
      node.position.addScaledVector(offsets[id],explode)
    }
    nodes.denim_coat_shell.visible=nodes.mustard_chest_patch.visible=coat
    for(const arm of [nodes.arm_l,nodes.arm_r])arm.children[0].visible=coat
    root.updateMatrixWorld(true)
    return {poleGap:sockets.pole.getWorldPosition(v()).distanceTo(grip),stringGap:sockets.string.getWorldPosition(v()).distanceTo(knot)}
  }
  return {root,nodes,animate,list,bass:instrument.bass}
}
