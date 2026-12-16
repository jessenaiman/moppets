import {finishAssembly,performances} from './actions'
import {hardware,joint,matrix,tail} from './hardware'
import {earShape} from './ears'
import * as T from 'three'
import {join,egg,disc,ring,box,cast,rounded,loft,tube,pi,surfaces,type Finishes,type Node} from './parts'

// Reference measurements use a 1540 × 866 four-view plate. Ground is the
// sole line at row 811. The ear tip sits at row 54. Positive Z faces the lens.
export const unit=.96/757
function buildHead(head:Node,m:Finishes){
 cast(head,'Rear casting',m.metal,rounded(222,161,11),-10,48,13)
 cast(head,'Perimeter gasket',m.dark,rounded(244,185,18),11,4,1.6)
 cast(head,'Face casting',m.bronze,rounded(239,179,15),21,20,5)
 cast(head,'Glass seat',m.dark,rounded(229,170,13),31,3,1)
 cast(head,'Display glass',m.glass,rounded(222,162,10),33,3,.96)
 box(head,'Service hatch',m.metal,0,0,-36,134,120,9,4)
 for(const sign of [-1,1]){
  earShape(head,m,sign)
  const eye=join(head,sign===1?'EyeL':'EyeR',sign*50,16,35)
  matrix(eye,m)
  egg(head,'Muzzle lobe',m.ivory,sign*31,-46,53,37,22,21)
 }
 egg(head,'Chin',m.blank,0,-58,48,78,24,20)
 const heart=new T.Shape()
 heart.moveTo(0,-12);heart.bezierCurveTo(-5,-5,-20,4,-15,9);heart.quadraticCurveTo(-9,15,0,10)
 heart.quadraticCurveTo(9,15,15,9);heart.bezierCurveTo(20,4,5,-5,0,-12)
 cast(head,'Heart nose',m.pink,heart,75,11,3.2).position.y=-25
 hardware(head,m)
 for(const s of [-1,1]){
  tube(head,'Smile',m.dark,[[0,-55,73],[14*s,-61,74],[35*s,-65,72],[53*s,-62,66],[64*s,-56,60]],1.55)
  for(let i=0;i<3;i++)tube(head,'Whisker',m.ivory,[[37*s,-36-i*6,74],[76*s,-25-i*13,80],[(121-5*i)*s,-21-i*19,83],[(148-7*i)*s,-26-i*24,82]],1.32,24)
 }
 tube(head,'Mouth seam',m.trim,[[0,-29,73],[0,-43,72],[0,-56,73]],1.37)
}
function limbs(body:Node,lower:Node,m:Finishes,s:number){
 const id=s>0?'L':'R'
 const shoulder=join(body,'Shoulder'+id,68*s,392,0)
 shoulder.rotation.z=s*.62
 joint(shoulder,m,18)
 disc(shoulder,'Shoulder socket',m.dark,0,0,0,16,27,'x')
 egg(shoulder,'Shoulder joint',m.bronze,0,0,0,18)
 loft(shoulder,'Upper arm',m.blank,[[-70,14,15],[-67,19,19],[-23,21,21],[-13,18,18],[-10,13,13]])
 const elbow=join(shoulder,'Elbow'+id,0,-78,0)
 elbow.rotation.z=-.066*s
 joint(elbow,m,16)
 egg(elbow,'Elbow ball',m.brass,0,0,0,16)
 loft(elbow,'Forearm',m.blank,[[-54,15,14],[-51,18,17],[-14,19,18],[-9,16,17]])
 const hand=join(elbow,'Wrist'+id,0,-65,0)
 hand.rotation.z=-.23*s;disc(hand,'Wrist post',m.bronze,0,6,0,12,25,'y')
 ring(hand,'End ferrule',m.brass,0,-3,0,13,2.6,'y')
 loft(hand,'Palm',m.ivory,[[-67,4,6,6,8*s],[-62,13,15,6,9*s],[-45,16,26,2,9*s],[-26,20,30,0,4*s],[-9,17,20,0,0],[-5,11,14]])
 egg(hand,'Thumb',m.ivory,-s*15,-27,16,10,20,12).rotation.z=-s*.32
 const hip=join(lower,'Hip'+id,46*s,259,0);hip.rotation.z=s*.095
 loft(hip,'Thigh',m.blank,[[-115,24,28],[-110,32,34],[-60,35,38],[-16,34,38],[7,30,33],[15,16,23]])
 const knee=join(hip,'Knee'+id,0,-120,0)
 joint(knee,m,26,'x')
 for(const t of [-1,1])ring(knee,'Spring race',m.brass,t*5,0,0,27,2,'x')
 egg(knee,'Knee axle',m.bronze,0,0,0,27,23,28)
 egg(knee,'Knee cup',m.blank,0,0,18,25,15,17)
 knee.rotation.z=-s*.036
 loft(knee,'Shin',m.blank,[[-96,23,25],[-83,30,32],[-22,31,32],[-9,31,31],[-6,25,25]])
 const foot=join(lower,'Foot'+id,73*s,0,12)
 foot.rotation.y=.056*s
 loft(foot,'Paw',m.ivory,[[0,37,46,2],[2,47,59,4],[10,53,68,6],[25,54,68,6],[44,47,60,5],[59,31,42,0],[65,14,21,-3],[66,4,7,-4]],.85,(p,a)=>{
  if(Math.abs(a)>pi/2)return
  const dent=Math.exp(-Math.pow((Math.abs(p.x)-16)/3.6,2))
  p.z-=dent*9;p.y-=dent*Math.max(0,p.y-29)*.116
 })
}
export function createTabbyModel(){
 const root=new T.Group();root.name='Tabby';root.scale.setScalar(unit)
 const m=surfaces(),lower=join(root,'Chassis'),pivot=join(lower,'UpperFrame',0,249,0),body=join(pivot,'Bust',0,-249,0)
 loft(body,'Torso',m.blank,[[207,10,19],[216,30,39],[236,61,59],[254,79,64],[279,80,67],[336,72,59],[385,66,51],[408,61,46],[421,52,42],[424,43,36]],.91)
 const neck=join(body,'Neck',0,425,0)
 disc(neck,'Neck bearing',m.bronze,0,6,0,42,45,'y')
 for(let i=-2;i<3;i++)ring(neck,'Neck coil '+i,m.cable,0,i*6.8,0,59,4.6,'y').scale.y=.78
 const head=join(neck,'Tablet',0,118,0)
 buildHead(head,m)
 limbs(body,lower,m,1);limbs(body,lower,m,-1)
 tail(lower,m)
 performances(root,finishAssembly(root))
 return root
}
