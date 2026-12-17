import * as T from 'three'
import type {Parts} from './chassis'
import {batch,cord,group,mix,oval,palette,panel,PI,samples,sin,cos,tau,type Point,v,up} from './craft'
type Paint=ReturnType<typeof palette>

export function tailor(parts:Parts,c:Paint){
  const coat=parts.denim_coat_shell
  const patch=parts.mustard_chest_patch
  const seam=group(coat,'Overstitch')
  const contour=(a:number,t:number,depth=0):Point=>{
    const waves=.011*sin(12*a+t*2)+.007*cos(7*a-3*t)+.005*sin(21*a+4*t)
    const ripple=waves*(.48+.76*t*t)
    const w=.325+.054*t+.019*sin(t*PI)-.036*Math.exp(-t*18)+ripple
    const z=.266+.043*sin(t*PI)+.018*t+ripple
    return [(w+depth)*sin(a),1.152-.844*t+.013*cos(a*3)*t+.006*sin(8*a)*t*t,(z+depth)*cos(a)]
  }
  function point(s:number,q:number,t:number,d=0){
    return contour(s*(.423+.057*t-.066*sin(t*PI)+q),t,d)
  }
  for(const s of [-1,1]){
    const body=panel(coat,c.cloth,'Coat body',52,42,2,2)
    body.fit((u,t,out)=>{
      const a=.423+.057*t-.066*sin(t*PI)
      out.set(...contour(s*mix(a,PI,u),t))
    })
    const piping=(p:T.Group,m:T.Material,fn:(t:number)=>Point,r=.0025,name='Turned edge')=>
      cord(p,m,samples(30,fn),r,name,false,48,6)
    for(const q of [0,.022,.115])
      piping(seam,q===.022?c.thread:c.fade,t=>point(s,q,t,.003),q===.022?.0008:.003)
    for(const t of [.974,1,.16])
      piping(seam,t===.974?c.thread:c.fade,u=>contour(s*mix(.423+.057*t-.066*sin(t*PI),PI,u),t,.003),t===.974?.0011:.004)
    const collar=panel(coat,c.fade,'Folded collar',44,14,1.6,.35)
    const collarPoint=(u:number,t:number):Point=>{
      const a=s*(.48+u*(PI-.48)+.093*t*(1-u))
      const width=.281+.121*t+.021*sin(t*PI)
      return [width*sin(a),1.152+.053*sin(t*PI)-.058*t-.148*(1-u)**8+.025*cos(a*3)+.016*sin(6*a)*t,
        (.279+.077*t)*cos(a)]
    }
    collar.fit((u,t,out)=>out.set(...collarPoint(u,t)))
    piping(seam,c.cloth,u=>collarPoint(u,1),.005)
    piping(seam,c.thread,u=>collarPoint(u,.957),.0012)
    piping(seam,c.fade,t=>collarPoint(0,t),.004)
    function pocket(p:T.Group,q0:number,t0:number,w:number,h:number,label=false){
      const at=(u:number,t:number,d=0):Point=>{
        const bottom=.014*Math.pow(Math.abs(2*u-1),6)*t
        return point(s,q0+w*u,t0+t*h-bottom+(label?.012*u:0),.008+d+.009*sin(PI*u)*sin(PI*t))
      }
      const panelMat=label?c.label:c.cloth
      panel(p,panelMat,label?'Ochre square':'Work pocket',12,12,.31,.33).fit((u,t,o)=>o.set(...at(u,t)))
      const edge=(u:number,t:number)=>at(u,t,.001)
      for(const k of [0,1]){
        piping(p,label?c.label:c.fade,u=>edge(u,k),.0028)
        piping(p,label?c.label:c.fade,t=>edge(k,t),.0028)
        piping(p,c.thread,t=>edge(.04+k*.92,t),.0009)
      }
      piping(p,c.thread,u=>edge(u,.971),.0011)
      if(!label){
        panel(p,c.fade,'Flap',12,4,.32,.12).fit((u,t,out)=>out.set(...at(u,t*.24+.04,.006+.004*t)))
        piping(p,c.thread,u=>at(u,.25,.011),.001)
      }
    }
    pocket(coat,.164,.612,.434,.239)
    pocket(coat,.213,.299,.385,.168)
    if(s>0)pocket(patch,.205,.188,.284,.1,true)
    if(s<0){
      for(let j=0;j<5;j++){
        const pos=point(s,.063,.23+j*.159,.009)
        oval(coat,c.bronze,pos,[.011,.011,.005],'Stud')
      }
    }
  }
  cord(seam,c.fade,samples(20,t=>contour(PI,t,.003)),.003,'Centre back')
  // The bottom can lag the trunk. The rigid upper panel and all stitched
  // details share the same analytical bend, including seams and pocket edges.
  batch(coat)
  const hems:{attr:T.BufferAttribute,base:Float32Array}[]=[]
  coat.traverse(o=>{
    if(o instanceof T.Mesh){
      const attr=o.geometry.getAttribute('position') as T.BufferAttribute
      hems.push({attr,base:new Float32Array(attr.array)})
    }
  })
  return (sway:number,lift:number)=>{
    for(const {attr,base} of hems){
      for(let i=0;i<attr.count;i++){
        const x=base[i*3],y=base[i*3+1],z=base[i*3+2]
        if(y>.79)continue
        const bend=((.79-y)/.51)**2
        attr.setXYZ(i,x+bend*(sway+.019*lift*Math.sign(x)),y+bend*.009*lift,z+.026*bend*lift*(.5+.5*sin(15*x)))
      }
      attr.needsUpdate=true
    }
  }
}

export function sleeve(parts:Parts,c:Paint,s:number){
  const id=s===1?'l':'r'
  const sleeve=parts['arm_'+id], wrist=parts['mint_cuff_'+id], hand=parts['cable_hand_'+id]
  const start=v(.286*s,1.031,.003)
  const arm=panel(sleeve,c.cloth,'Continuous sleeve',36,38,1.8,1.5)
  const conduit=panel(sleeve,c.rubber,'Cable core',24,22,1,1)
  const roll=panel(wrist,c.fade,'Rolled hem',40,10,1.5,.24)
  roll.fit((u,t,out)=>{
    const a=tau*u,r=.133+.006*sin(PI*t)+.003*sin(5*a)
    out.set(r*cos(a),-.033+.082*t,r*sin(a))
  })
  for(const y of [-.032,.042])cord(wrist,c.thread,samples(48,t=>[.133*cos(t*tau),y,.133*sin(t*tau)],true),.0014,'Cuff topstitch',true,56,5)
  cord(wrist,c.mint,samples(210,t=>{
    const a=t*tau, r=.118+.022*cos(29*a)
    return [r*cos(a),.053+.023*sin(29*a),r*sin(a)]
  },true),.0117,'Spiral mint cuff',true,348,8)
  oval(wrist,c.black,[0,.015,0],[.124,.019,.124],'Sleeve cavity')

  const wool=[c.wine,c.plum,c.rubber,c.smoke,c.plum,c.rubber]
  for(let i=0;i<6;i++){
    const offset=(i-2.5)*.025
    cord(hand,wool[i],samples(32,t=>{
      const a=t*tau
      return [s*(.048*sin(a)+.025*cos(2*a)+offset*cos(a*1.6)+.024*sin(a*2+i)),-.113+.132*cos(a)+.012*sin(i+a),
        .057*sin(2*a)+offset+.012*cos(a+2*i)]
    },true),.022,'Loop finger',true,52,8)
  }
  for(let i=0;i<3;i++)cord(hand,wool[i+1],[[.046*s,0,.012],[.063*s,-.049,.044],[0,-.083-.02*i,.102],[-.064*s,-.048,.039],[-.042*s,.012,0]],.019,'Knuckle',false,25)
  batch(wrist);batch(hand)
  const shoulder=v(),elbow=v(),axis=v(),normal=v(),dir=v(),side=v(),depth=v(),center=v()
  const target=v(),palm=v(),zero=v(s*.49,.67,.139)
  const from=new T.Quaternion(),to=new T.Quaternion()
  return (a:number,goal:T.Vector3,idle:number,gripDistance:number,flex:number)=>{
    shoulder.copy(start)
    target.copy(zero);target.z+=idle*.014
    // Place the hand around the target, then solve backwards from palm to
    // wrist. The elbow pole remains outboard of the coat at full extension.
    const offset=s>0?v(-.134,.032+.017*flex,.04):v(.159,-.043+.039*flex,.049)
    offset.normalize()
    palm.copy(goal).addScaledVector(offset,-gripDistance)
    target.lerp(palm,a)
    axis.subVectors(target,shoulder)
    const length=axis.length()
    axis.normalize()
    normal.set(s*.99,-.64,-.39)
    normal.addScaledVector(axis,-axis.dot(normal)).normalize()
    const reach=Math.max(.223,length*.506)
    elbow.lerpVectors(shoulder,target,.5).addScaledVector(normal,Math.sqrt(Math.max(.0005,reach*reach-length*length*.25)))
    elbow.x+=s*.057*a
    elbow.z+=.07*a
    const curve=new T.CatmullRomCurve3([shoulder,elbow,target])
    function fit(u:number,t:number,out:T.Vector3,bare:boolean){
      if(u===0){
        curve.getPoint(t,center)
        curve.getTangent(t,dir)
        side.set(0,0,1).cross(dir)
        if(side.lengthSq()<.0001)side.set(1,0,0)
        side.normalize()
        depth.crossVectors(dir,side).normalize()
      }
      const angle=u*tau
      const crease=Math.exp(-((t-.56)**2)/.038)
      const squash=.012*sin(37*t+1.9*sin(angle+.35))+.006*cos(59*t-angle*2)
      const gather=.004*cos(7*angle-5*t)+.003*sin(4*angle+3*t)
      let r=.119+.015*(1-t)+gather+crease*squash*(.7+.46*a)
      if(t<.23)r*=Math.sqrt(1-((t-.23)/.234)**2)
      if(bare)r=.071+.006*sin(t*88)
      out.copy(center).addScaledVector(side,r*cos(angle)).addScaledVector(depth,r*sin(angle))
    }
    arm.fit((u,t,o)=>fit(u,t,o,false))
    conduit.fit((u,t,o)=>fit(u,t,o,true))
    wrist.position.copy(target)
    const tangent=curve.getTangent(1)
    wrist.quaternion.setFromUnitVectors(up,tangent)
    hand.position.copy(target).addScaledVector(tangent,.022*(1-a))
    from.setFromUnitVectors(v(0,-1,0),v(-s*.14,-1,.04).normalize())
    to.setFromUnitVectors(v(0,-1,0),offset)
    hand.quaternion.copy(from).slerp(to,a)
    return {hand:hand.position,elbow}
  }
}
