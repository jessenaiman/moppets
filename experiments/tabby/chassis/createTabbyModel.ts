import * as T from 'three'
import {add,join,egg,disc,ring,box,cast,rounded,loft,tube,pi,V,surfaces,type Finishes,type Node} from './parts'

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
  const ear=join(head,sign===1?'UprightEar':'CurledEar',sign*92,75,-8)
  if(sign===1){
   loft(ear,'Upright wing',m.blank,[[0,24,9],[19,37,16,0,9],[47,35,15,-1,22],[82,27,13,-4,33],[110,18,10,-7,41],[135,7,6,-9,47],[139,2,2,-10,48]])
  }else{
   loft(ear,'Folded wing',m.blank,[[0,23,9],[23,35,15,0,-7],[55,33,14,-1,-18],[76,24,12,3,-26],[80,14,7,5,-27]])
   tube(ear,'Folded ear tip',m.blank,[[-3,57,11],[-16,75,11],[-38,80,15],[-58,69,22],[-69,48,28]],12.5)
   egg(ear,'Curl end',m.blank,-69,48,28,12.5)
  }
  const eye=join(head,sign===1?'EyeL':'EyeR',sign*50,16,35)
  ring(eye,'Light ring',m.led,0,0,0,20,3.6)
  egg(head,'Muzzle lobe',m.ivory,sign*31,-46,53,37,22,21)
 }
 egg(head,'Chin',m.blank,0,-58,48,78,24,20)
 egg(head,'Nose',m.pink,0,-22,73,19,12,9)
}
function limbs(body:Node,m:Finishes,s:number){
 const id=s>0?'L':'R'
 const shoulder=join(body,'Shoulder'+id,68*s,392,0)
 shoulder.rotation.z=s*.62
 egg(shoulder,'Shoulder joint',m.bronze,0,0,0,18)
 loft(shoulder,'Upper arm',m.blank,[[-70,14,15],[-67,19,19],[-23,21,21],[-13,18,18],[-10,13,13]])
 const elbow=join(shoulder,'Elbow'+id,0,-78,0)
 elbow.rotation.z=-.066*s
 egg(elbow,'Elbow ball',m.brass,0,0,0,16)
 loft(elbow,'Forearm',m.blank,[[-54,15,14],[-51,18,17],[-14,19,18],[-9,16,17]])
 const hand=join(elbow,'Wrist'+id,0,-65,0)
 hand.rotation.z=-.23*s;disc(hand,'Wrist post',m.bronze,0,6,0,12,25,'y')
 ring(hand,'End ferrule',m.brass,0,-3,0,13,2.6,'y')
 loft(hand,'Palm',m.ivory,[[-67,4,6,6,8*s],[-62,13,15,6,9*s],[-45,16,26,2,9*s],[-26,20,30,0,4*s],[-9,17,20,0,0],[-5,11,14]])
 egg(hand,'Thumb',m.ivory,-s*15,-27,16,10,20,12).rotation.z=-s*.32
 const hip=join(body,'Hip'+id,46*s,259,0);hip.rotation.z=s*.095
 loft(hip,'Thigh',m.blank,[[-115,24,28],[-110,32,34],[-60,35,38],[-16,34,38],[7,30,33],[15,16,23]])
 const knee=join(hip,'Knee'+id,0,-120,0)
 egg(knee,'Knee axle',m.bronze,0,0,0,27,23,28)
 egg(knee,'Knee cup',m.blank,0,0,18,25,15,17)
 knee.rotation.z=-s*.036
 loft(knee,'Shin',m.blank,[[-96,23,25],[-83,30,32],[-22,31,32],[-9,31,31],[-6,25,25]])
 const foot=join(body,'Foot'+id,73*s,0,12)
 foot.rotation.y=.056*s
 loft(foot,'Paw',m.ivory,[[0,37,46,2],[2,47,59,4],[10,53,68,6],[25,54,68,6],[44,47,60,5],[59,31,42,0],[65,14,21,-3],[66,4,7,-4]],.85,(p,a)=>{
  if(Math.abs(a)>pi/2)return
  const dent=Math.exp(-Math.pow((Math.abs(p.x)-16)/3.6,2))
  p.z-=dent*6;p.y-=dent*Math.max(0,p.y-29)*.086
 })
}
export function createTabbyModel(){
 const root=new T.Group();root.name='Tabby';root.scale.setScalar(unit)
 const m=surfaces(),body=join(root,'Chassis')
 loft(body,'Torso',m.blank,[[207,10,19],[216,30,39],[236,61,59],[254,79,64],[279,80,67],[336,72,59],[385,66,51],[408,61,46],[421,52,42],[424,43,36]],.91)
 const neck=join(body,'Neck',0,425,0)
 disc(neck,'Neck bearing',m.bronze,0,6,0,42,45,'y')
 for(let i=-2;i<3;i++)ring(neck,'Neck coil '+i,m.cable,0,i*6.8,0,59,4.6,'y').scale.y=.78
 const head=join(neck,'Tablet',0,118,0)
 buildHead(head,m)
 limbs(body,m,1);limbs(body,m,-1)
 return root
}
