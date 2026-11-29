import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BandPart } from "../choir/band";

// A touring electric piano and compact suitcase kit, sized for the Post Bench riser.
export function createPostBenchInstruments(scene: THREE.Scene) {
  const piano = new THREE.Group(), kit = new THREE.Group();
  piano.name = "Clacker's stage piano"; kit.name = "Click's suitcase drum kit";
  const material = (color: number, metalness = 0.1) => new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.48 });
  const wood = material(0x844828), enamel = material(0x205c59), red = material(0x923f32);
  const brass = material(0xd4a459, 0.68), steel = material(0x707879, 0.75), dark = material(0x262426), ivory = material(0xffedc9);
  function part(parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x,y,z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function box(parent: THREE.Group, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) {
    return part(parent, new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d,0.09)*0.18), mat,x,y,z);
  }
  function cylinder(parent: THREE.Group, r: number, h: number, mat: THREE.Material, x: number,y: number,z: number) {
    return part(parent,new THREE.CylinderGeometry(r,r,h,28),mat,x,y,z);
  }
  function rod(parent: THREE.Group, from: number[], to: number[], r = 0.015) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), delta = b.clone().sub(a);
    const mesh = cylinder(parent,r,delta.length(),steel,0,0,0);
    mesh.position.copy(a).lerp(b,0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
  }
  for (const z of [-0.13,0.13]) {
    rod(piano,[-0.56,0.04,z],[0.48,0.76,z],0.025);
    rod(piano,[0.56,0.04,z],[-0.48,0.76,z],0.025);
  }
  for (const x of [-0.56,0.56]) box(piano,0.095,0.065,0.43,dark,x,0.033,0);
  box(piano,1.52,0.15,0.50,enamel,0,0.80,0);
  for (const x of [-0.753,0.753]) box(piano,0.055,0.18,0.50,wood,x,0.82,0);
  for (let i=0;i<4;i++) cylinder(piano,0.018,0.025,brass,-0.60+i*0.075,0.886,0.18);
  box(piano,0.17,0.012,0.059,dark,0.53,0.88,0.18);
  const naturals=[0,2,4,5,7,9,11], keys: {mesh: THREE.Mesh; pitch: number; height: number}[]=[];
  const width=1.40/15;
  for(let i=0;i<15;i++) {
    const x=(i-7)*width, pitch=naturals[i%7]+12*Math.floor(i/7);
    keys.push({mesh:box(piano,width-0.006,0.043,0.31,ivory,x,0.891,-0.065),pitch,height:0.891});
    if(i<14 && ![4,11].includes(pitch%12))
      keys.push({mesh:box(piano,width*0.58,0.050,0.18,dark,x+width/2,0.920,-0.005),pitch:pitch+1,height:0.920});
  }

  // Upright suitcase kick with brass latches, handle and a round batter patch.
  box(kit,0.65,0.54,0.31,red,0,0.29,0.06);
  for(const x of [-0.22,0.22]) {
    box(kit,0.045,0.54,0.32,wood,x,0.29,0.06);
    box(kit,0.061,0.068,0.018,brass,x,0.49,0.226);
    box(kit,0.09,0.054,0.22,dark,x,0.027,0.06);
  }
  box(kit,0.19,0.035,0.04,steel,0,0.61,0.06);
  for(const x of [-0.083,0.083]) box(kit,0.025,0.055,0.04,steel,x,0.58,0.06);
  cylinder(kit,0.16,0.012,ivory,0,0.30,0.223).rotation.x=Math.PI/2;
  cylinder(kit,0.074,0.012,dark,0,0.30,0.234).rotation.x=Math.PI/2;
  function drum(x:number,y:number,z:number,r:number,h:number) {
    cylinder(kit,r,h,red,x,y,z);
    for(const sign of [-1,1]) cylinder(kit,r+0.008,0.018,steel,x,y+sign*h/2,z);
    const head=cylinder(kit,r-0.009,0.016,ivory,x,y+h/2+0.009,z);
    for(let i=0;i<6;i++){const a=i*Math.PI/3;cylinder(kit,0.008,h*0.83,brass,x+Math.cos(a)*r,y,z+Math.sin(a)*r);}
    return head;
  }
  function tripod(x:number,y:number,z:number) {
    rod(kit,[x,0.11,z],[x,y,z]);
    for(let i=0;i<3;i++){const a=2*Math.PI*i/3;rod(kit,[x,0.20,z],[x+0.15*Math.cos(a),0.018,z+0.15*Math.sin(a)]);}
  }
  tripod(-0.43,0.48,0.01);const snare=drum(-0.43,0.52,0.01,0.22,0.12);
  rod(kit,[0.12,0.53,0.06],[0.22,0.71,0.05]);drum(0.22,0.72,0.05,0.15,0.15);
  tripod(0.48,0.40,0.06);drum(0.48,0.46,0.06,0.20,0.21);
  function cymbal(x:number,y:number,z:number,r:number) {
    const profile=[[0.008,0.031],[0.036,0.030],[0.064,0.012],[r,0],[r,-0.008],[0.008,0.02]];
    return part(kit,new THREE.LatheGeometry(profile.map(([u,v])=>new THREE.Vector2(u,v)),32),brass,x,y,z);
  }
  tripod(-0.66,0.85,-0.03);cymbal(-0.66,0.82,-0.03,0.16);const hat=cymbal(-0.66,0.85,-0.03,0.16);
  tripod(0.62,1.00,-0.055);const ride=cymbal(0.62,1.00,-0.055,0.23);
  const moving = new Set<THREE.Object3D>([...keys.map(k=>k.mesh),snare,hat,ride]);
  // Batch each stationary material into one draw; the moving keys and heads stay independent.
  for(const group of [piano,kit]) {
    const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
    for(const child of [...group.children]) {
      if(!(child instanceof THREE.Mesh)||moving.has(child)) continue;
      child.updateMatrix();const g=child.geometry.index?child.geometry.toNonIndexed():child.geometry.clone();
      g.applyMatrix4(child.matrix);const list=batches.get(child.material)??[];list.push(g);batches.set(child.material,list);
      child.geometry.dispose();group.remove(child);
    }
    for(const [mat,geos] of batches){const joined=mergeGeometries(geos);part(group,joined,mat,0,0,0);for(const g of geos)g.dispose();}
    scene.add(group);
  }
  return {
    piano, kit,
    play(beat:number, bands:readonly BandPart[]) {
      const notes=bands.find(p=>p.id==="keys")?.notes??[];
      const held=new Set(notes.filter(n=>beat>=n.beat && beat<n.beat+n.beats).map(n=>((n.midi-48)%24+24)%24));
      for(const k of keys)k.mesh.position.y=k.height-(held.has(k.pitch)?0.019:0);
      let snap=0,tick=0,splash=0;
      for(const n of bands.find(p=>p.id==="drums")?.notes??[]){
        const age=beat-n.beat;if(age<0 || age>0.4)continue;
        const hit=(1-age/0.4)**2;
        if([37,38,40].includes(n.midi))snap=Math.max(snap,hit);
        if([42,44,46].includes(n.midi))tick=Math.max(tick,hit);
        if([49,51,57].includes(n.midi))splash=Math.max(splash,hit);
      }
      snare.position.y=0.589-0.012*snap;hat.rotation.z=0.09*tick;ride.rotation.z=-0.11+0.15*splash;
    },
    dispose() {
      for(const group of [piano,kit]){group.removeFromParent();group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});}
      for(const mat of [wood,enamel,red,brass,steel,dark,ivory])mat.dispose();
    },
  };
}
