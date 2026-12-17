import * as T from 'three'
import {batch,block,cord,group,mat,oval,palette,PI,ring,rod,samples,sin,cos,tau,type Point,v,up} from './craft'
type Paint=ReturnType<typeof palette>
export type Parts=Record<string,T.Group>

function plug(p:T.Group,c:Paint,pos:Point,end:Point,style:'xlr'|'yellow'|'red'|'jack'|'ac'){
  const base=group(p,style+' plug')
  base.position.set(...pos)
  base.quaternion.setFromUnitVectors(up,v(...end).normalize())
  const barrel=(a:number,b:number,r:number,m:T.Material,r2=r)=>rod(base,m,[0,a,0],[0,b,0],r,style,r2)
  if(style==='ac'){
    block(base,c.plug,[0,.036,0],[.078,.084,.052],'Bakelite plug',.012)
    block(base,c.smoke,[0,.033,.026],[.048,.049,.003],'Insulator')
    for(const s of [-1,1])block(base,c.brass,[s*.022,.099,0],[.007,.052,.018],'Blade',.002)
  }else if(style==='xlr'){
    barrel(-.015,.031,.016,c.rubber,.026)
    barrel(.023,.114,.028,c.steel)
    for(const y of [.025,.047,.097,.112])ring(base,c.bronze,.028,.002,y,'Retaining ring')
    barrel(.113,.116,.024,c.black)
    for(let i=0;i<4;i++){
      const x=.012*cos(PI*i/2),z=.012*sin(PI*i/2)
      rod(base,c.brass,[x,.115,z],[x,.121,z],.0028,'XLR contact')
    }
  }else{
    const m=style==='red'?c.signal:style==='yellow'?c.gold:c.smoke
    barrel(-.02,.027,.011,m,.021)
    barrel(.026,.08,.021,m)
    for(let i=0;i<4;i++)ring(base,m,.015+i*.0017,.0025,.005+.007*i,'Grip')
    barrel(.078,.09,.017,c.steel)
    barrel(.09,style==='jack'?.148:.112,.006,c.brass)
  }
}

export function makeChassis(parts:Parts,body:T.Group,head:T.Group,c:Paint){
  const wool=[c.wine,c.rubber,c.plum,c.smoke,c.plum,c.rubber]
  const core=parts.cable_mountain_torso
  oval(core,c.black,[0,.79,0],[.294,.465,.193],'Inner loom')
  // Paired strands follow a skewed elliptical winding. A second, steeper
  // winding breaks the bands at the waist and climbs over the left shoulder.
  for(let i=0;i<22;i++){
    const y=.39+i*.036
    const r=.29*Math.sqrt(1-((y-.75)/.50)**2)
    const layer=i<9?parts.cable_wrap_lower:parts.cable_wrap_mid
    cord(layer,wool[i%6],samples(30,t=>{
      const a=t*tau,x=sin(a),z=cos(a)
      const slope=i<6?-.03:i<15?.127:-.085
      return [r*x,y+slope*x+.029*sin(2*a+.51*i)+.042*(1-z),(.68*r+.021+.01*cos(3*a+i))*z]
    },true),.024+(i%3)*.003,'Wound multicore',true,60)
  }
  const hub=parts.chest_patchbay_plate
  for(const [i,y] of [.45,.49,.575,.635,.675,.725,.835,.92].entries()){
    const a=i>5?-1:1
    const r=i===1?.213:.263
    const path:Point[]=[[-.28,y-.092*a,.04],[-.195,y-.1*a,.191],[-.105,y-.077*a,r],[.057,y+.004*a,r+.008],[.165,y+.081*a,.208],[.255,y+.15*a,.094]]
    cord(hub,[c.plum,c.rubber,c.plum,c.rubber,c.smoke,c.rubber,c.wine,c.rubber][i],path,i===5?.032:.017,'Diagonal return')
    if(i===5){
      const line=new T.CatmullRomCurve3(path.map(q=>v(...q)))
      cord(hub,c.rubber,samples(230,u=>{
        const center=line.getPoint(u)
        return [center.x+.015*cos(tau*38*u),center.y-.028*cos(tau*38*u),center.z+.029*sin(tau*38*u)]
      }),.008,'Spiral strain relief',false,330,6)
    }
  }
  const ribbon=['#b85046','#cb9056','#e6c284','#768f7c','#6c89a0','#a77e8a','#e4c793']
  ribbon.forEach((tint,i)=>{
    const d=i*.008
    cord(hub,mat(tint),[[-.19+d,1.15,.14],[-.17+d,1.043,.23],[-.12+d,.964,.282],[-.018+d,.91,.293],[.122,.87+d,.24]],.0055,'Ribbon '+i)
  })
  cord(hub,c.plug,[[-.22,1.092,.159],[-.1,1.028,.233],[-.035,.995,.292]],.016,'AC flex')
  plug(hub,c,[-.035,.995,.292],[.83,-.5,.33],'ac')
  cord(hub,c.gold,[[-.238,1.06,.154],[-.181,.915,.207],[-.146,.844,.277]],.01,'Phono wire')
  plug(hub,c,[-.146,.844,.277],[.82,-.44,.35],'yellow')
  cord(hub,c.signal,[[-.258,.55,.06],[-.12,.596,.244],[-.064,.644,.281]],.01,'Signal return')
  plug(hub,c,[-.064,.644,.281],[.86,.4,.34],'red')
  plug(hub,c,[.153,.669,.23],[-.42,-.83,.45],'yellow')
  plug(hub,c,[-.138,.508,.235],[.97,-.2,.25],'jack')
  plug(parts.xlr_chest_plug,c,[.167,.56,.218],[-.38,-.8,.58],'xlr')
  cord(hub,c.mint,[[-.235,.556,.18],[-.152,.566,.22],[-.109,.6,.265],[-.068,.632,.25]],.01,'Mint return')
  // The head turns as a complete bundle. The mouth remains a shadow
  // between two concentric slack runs, with no painted facial decal.
  const dome=parts.cable_head_dome
  head.position.set(0,1.255,.034)
  oval(dome,c.black,[0,-.015,-.005],[.252,.207,.202],'Coil shadow')
  for(let i=0;i<10;i++){
    const a=i*.35
    cord(dome,wool[(i+1)%6],samples(36,t=>{
      const theta=t*tau
      return [(.188+i*.012)*sin(theta),.021*sin(3*theta+a)+(.172-.005*i)*cos(theta)-.026+i*.004,.126*sin(a)+.09*cos(theta+a)-.128]
    },true),.024,'Back winding',true,58)
  }
  for(let i=0;i<5;i++){
    const w=.187+i*.02,h=.128+i*.021
    cord(i===4?parts.cable_wrap_upper:dome,wool[(i+2)%6],
      samples(32,t=>[w*sin(t*tau),h*cos(t*tau)-.013,.09-.018*i+.048*sin(2*t*tau+.3*i)],true),.024,'Crown loop',true,58)
  }
  // Paths in the face plane follow the plate's diagonal brow. Recess the eyes
  // behind its rolled lower edge and place the mouth under the cheek strands.
  for(let i=0;i<3;i++){
    const h=.04+i*.027
    cord(dome,i===2?c.smoke:c.rubber,[[-.26,-.08,.005],[-.193,h-.012,.151],[-.077,h+.025,.204],[.06,h+.036,.206],[.164,h+.012,.165],[.245,-.038,.03]],.017,'Brow')
  }
  for(let i=0;i<4;i++){
    const dy=i*.031
    cord(dome,wool[(i+2)%6],[[-.22,-.035,-.07],[-.206,.08-dy*.31,.081],[-.097,.178-dy,.101],[.057,.18-dy,.113],[.177,.123-dy,.084],[.245,.012,.03]],.02,'Forehead')
  }
  for(const s of [-1,1]){
    const eye=parts[s===1?'eye_l':'eye_r']
    oval(eye,c.socket,[s*.067,.008,.193],[.032,.031,.016],'Eye socket')
    oval(eye,c.pupil,[s*.067,.009,.209],[.019,.019,.015],'Glass bead')
    oval(eye,mat('#fff0d5'),[s*.067-.005,.016,.222],[.0036,.0036,.0025],'Catchlight')
  }
  oval(dome,mat('#090408'),[0,-.064,.185],[.149,.05,.027],'Coil gap')
  for(let i=0;i<5;i++){
    const y=[-.021,-.045,-.111,-.14,-.17][i]
    const w=.169+.012*i
    cord(dome,[c.rubber,c.plum,c.plum,c.smoke,c.wine][i],
      [[-w-.014,.026,.004],[-w+.004,-.007,.112],[-w*.73,y*.69,.184],[0,y,.224],[w*.73,y*.69,.184],[w-.004,-.003,.117],[w+.002,.01,-.02]],i===0?.012:.016,'Muzzle loop')
  }
  for(const s of [-1,1]){
    const p=parts.cream_crown_crest
    const curve=new T.CatmullRomCurve3([v(-.239,-.097,.051),v(-.216,.085,.087),v(-.109,.198,.087),v(.007,.214,.044),v(.152,.093,-.104)])
    cord(p,s<0?c.rubber:c.cream,samples(255,t=>{
      const f=s<0?t*.584:t
      const B=curve.getPoint(f)
      const N=curve.getTangent(f).cross(v(0,0,1)).normalize()
      const angle=tau*(s<0?20:31)*t
      B.addScaledVector(N,.019*cos(angle)-.008*(1-s))
      B.z+=.019*sin(angle)
      return B.toArray()
    }),.009,'Crown handset lead',false,330,7)
  }
  for(let i=0;i<4;i++){
    const d=i*.028
    cord(body,wool[i%3],[[.187+d,1.27,.024],[.214+d,1.121,.178],[.113+d,.964,.266],[-.028+d,.838,.284],[-.204,.76-d,.16]],.016,'Neck sling')
  }
}

export function makeBoots(parts:Parts,c:Paint){
  const wool=[c.wine,c.rubber,c.plum,c.smoke,c.plum,c.rubber]
  for(const s of [-1,1]){
    const leg=parts[s>0?'leg_l':'leg_r'],boot=parts[s>0?'cable_boot_l':'cable_boot_r']
    leg.position.x=s*.176
    boot.position.set(s*.225,0,.027)
    boot.rotation.y=s*.27
    oval(leg,c.black,[0,.318,0],[.122,.209,.121],'Inner bundle')
    for(let i=0;i<11;i++){
      const phase=i/11*tau
      cord(leg,wool[i%6],samples(14,t=>[.105*cos(phase+2.4*t*s)+s*.056*(1-t),.105+.409*t,.109*sin(phase+2.4*t*s)]),.033,'Leg twist',false,25)
    }
    oval(boot,c.black,[0,.089,.03],[.172,.088,.174],'Heel')
    for(let i=0;i<8;i++){
      const a=.78*i
      cord(boot,wool[(i+2)%6],samples(28,t=>{
        const u=t*tau
        const r=.139+.035*cos(u*2+a)
        return [r*sin(u)+.025*sin(u*3+a),.074+.036*cos(u*2+a)+.012*sin(u-a)+i*.006,(r+.04)*cos(u)+.032]
      },true),.029,'Toe wrap',true,50)
    }
    for(let i=0;i<4;i++)cord(boot,wool[(i+3)%6],samples(28,t=>{
      const a=t*tau
      return [.15*sin(a)-.022*s,.134+.021*i+.034*sin(a+i*.46),.14*cos(a)]
    },true),.024,'Ankle wrap',true,42)
    batch(leg);batch(boot)
    boot.updateWorldMatrix(true,true)
    boot.position.y-=new T.Box3().setFromObject(boot,true).min.y
  }
  const lead=parts.floor_xlr_tail
  cord(lead,c.wine,[[-.15,.711,-.14],[-.207,.41,-.173],[-.275,.146,-.139],[-.488,.023,-.071],[-.609,.018,.098],[-.57,.017,.243],[-.497,.026,.289]],.012,'Floor lead',false,78)
  plug(lead,c,[-.497,.030,.289],[.78,0,.62],'xlr')
}
