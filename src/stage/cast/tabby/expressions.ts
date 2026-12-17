import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { VocalArticSample } from "../../../choir/vocalTiming";
import { add } from "./parts";

// Changes are confined to the display and the small aperture in the felt.
// The bezel, fracture, heart, muzzle and whiskers never inherit a face key.
const saturate = (v: number) => T.MathUtils.clamp(v, 0, 1);
type Deform = (v: T.Vector3) => void;

function shapes(mesh: T.Mesh, poses: Record<string, Deform>, rest?: Deform) {
  const g = mesh.geometry;
  const base = g.attributes.position;
  const pattern = rest ? base.clone() : base;
  const v = new T.Vector3();
  if (rest) {
    for (let i = 0; i < base.count; i++) {
      rest(v.fromBufferAttribute(pattern, i));
      base.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = Object.values(poses).map(deform => {
    const delta = new Float32Array(base.count * 3);
    for (let i = 0; i < base.count; ++i) {
      v.fromBufferAttribute(pattern, i);
      deform(v);
      delta[3*i] = v.x - base.getX(i);
      delta[3*i+1] = v.y - base.getY(i);
      delta[3*i+2] = v.z - base.getZ(i);
    }
    return new T.BufferAttribute(delta, 3);
  });
  mesh.updateMorphTargets();
  mesh.morphTargetDictionary = Object.fromEntries(Object.keys(poses).map((key, i) => [key, i]));
}

// Pattern dimensions are in the same local units as the tablet. The diffuser
// gets the same bend as the lamps so no circular afterimage survives a blink.
export function expressionRig(root: T.Group) {
  const eyes = ["EyeL", "EyeR"].map((id, side) => {
    const joint = root.getObjectByName(id)!;
    const meshes: T.Mesh[] = [];
    joint.traverse(obj => {
      if (!(obj instanceof T.Mesh)) return;
      const halo = obj.material.name === "LED diffusion";
      obj.name = id + (halo ? "Diffuser" : "Diodes");
      // Displace diode centres, keeping each glass bead round. Bend the
      // diffuser over the same footprint without extending past the screen.
      const arc = (p: T.Vector3, joy: boolean) => {
        const x = halo ? p.x : Math.round(p.x / 3.66) * 3.66;
        const y = halo ? p.y : Math.round(p.y / 3.66) * 3.66;
        const u = halo ? T.MathUtils.clamp(x / 23, -1, 1) : x / Math.hypot(x, y);
        const spread = halo ? .3*y : .93*(Math.hypot(x,y)-21);
        if (!halo) p.x += 22*u - x;
        p.y += (joy ? 11-19*u*u : 0) + spread - y;
      };
      shapes(obj, {
        Close: p => arc(p, false),
        Joy: p => arc(p, true),
        Doubt: p => { p.y = p.y * (side ? .46 : .81) + (side ? .23 : -.10) * p.x + (side ? -2 : 6); },
        Alert: p => { p.x *= 1.11; p.y *= 1.17; },
      });
      meshes.push(obj);
    });
    return { joint, meshes };
  });

  const head = root.getObjectByName("Tablet")!;
  const backing = new T.MeshStandardMaterial({ name: "Mouth recess", color: 0x130f11, roughness: .93 });
  const phosphor = new T.MeshStandardMaterial({ name: "Lip diodes", color: 0x82ffdf, emissive: 0x22f5b0, emissiveIntensity: 1.9 });
  const cup = new T.SphereGeometry(1, 32, 16).scale(1, 1, 2.5);
  const lamps: T.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (let i = -4; i <= 4; i++) {
      const u = i / 5.6;
      const dot = new T.SphereGeometry(1, 8, 6).scale(.085, .115, .6);
      lamps.push(dot.translate(u, s * (.61 - .34*u*u), 2.65));
    }
  }
  const mouth = [add(head, "MouthMask", backing, cup), add(head, "MouthLights", phosphor, mergeGeometries(lamps))];
  for (const g of lamps) g.dispose();
  // Every shape uses the same aperture coordinates and the same diode grid.
  // Pressed consonants bring the diode rows into one narrow lit line.
  for (const mesh of mouth) {
    const light = mesh.material === phosphor;
    const pose = (w: number, h: number, bend: number, center: number): Deform => p => {
      const x = p.x;
      const y = p.y;
      p.x *= w;
      p.y = center + h*y + bend*x*x;
      p.z += 72.6 - 2.9*x*x;
      if (light) {
        // Keep the tiny bulbs legible when the two lips meet.
        const row = Math.sign(y) * (.61 - .34*x*x);
        p.y += (y - row) * Math.max(0, 11 - h);
      }
    };
    const rest = pose(17, 4.1, 6, -66);
    const variants = {
      Open: pose(18, 15, 1.5, -61),
      Wide: pose(24, 7.5, 6, -64),
      Round: pose(11, 12, 0, -61),
      Press: pose(16, 1.8, .3, -63),
      Teeth: pose(18, 5.8, -1.6, -62),
    };
    shapes(mesh, variants, rest);
  }

  return (clip: T.AnimationClip, id: string) => {
    const times: number[] = [], lips: number[] = [];
    const looks = eyes.map(() => ({ weights: [] as number[], positions: [] as number[] }));
    const frames = Math.round(clip.duration * 30);
    for (let k=0; k<=frames; ++k) {
      const t = k * clip.duration / frames;
      const beat = (a:number,b:number,c:number,d:number) =>
        T.MathUtils.smoothstep(t,a,b)*(1-T.MathUtils.smoothstep(t,c,d));
      const joy = id === "delight" ? beat(.31,.49,1.75,2.15) : id === "wave" ? beat(.7,1,2.1,2.54) :
        id === "bow" ? beat(.7,1.32,2.35,2.8) : 0;
      const doubt = id === "doubt" ? beat(.45,.72,1.92,2.44) : id === "flick" ? beat(.49,.75,1.32,1.7) : 0;
      const alert = id === "startle" ? beat(.34,.45,1.09,1.79) : id === "listen" ? beat(.34,.5,1.2,1.75)*.72 : 0;
      const look = id === "listen" ? beat(.07,.18,1.75,2.25) :
        id === "startle" ? -beat(.04,.12,.37,.62) + beat(.67,.76,1.19,1.46) :
        id === "doubt" ? -beat(.1,.24,1.81,2.17) : id === "reach" ? beat(.25,.47,1.7,2.14) : 0;
      eyes.forEach(({joint}, i) => {
        const close = (start:number) => beat(start,start+.068,start+.106,start+.21);
        const blink = id === "listen" ? close(1.83+i*.021) : id === "startle" ? close(.18) :
          id === "doubt" ? close(2.18) : id === "delight" ? close(.05) :
          id === "wave" && i===0 ? close(.28) : id==="walk" ? close(3.4)+close(6.76) : 0;
        const open = 1-blink;
        looks[i].weights.push(blink, open*joy, open*doubt, open*alert);
        const { x,y,z } = joint.position;
        looks[i].positions.push(x+look*9, y+(id==="reach"? -9:3)*look, z);
      });
      if (id === "visemes") {
        for (let j=0;j<5;j++) {
          const at=.22+j*.62;
          lips.push(beat(at,at+.12,at+.45,at+.61));
        }
      } else {
        lips.push(id==="delight" ? .42*joy : 0, .46*joy, id==="startle" ? alert : 0, doubt, 0);
      }
      times.push(t);
    }
    const morph = (mesh:T.Mesh, values:number[]) => {
      if (values.some(Boolean)) clip.tracks.push(new T.NumberKeyframeTrack(mesh.name+".morphTargetInfluences", times, values));
    };
    eyes.forEach(({joint,meshes},i) => {
      const { weights, positions } = looks[i];
      meshes.forEach(m => morph(m, weights));
      if (positions.some((v,j)=>v!==positions[j%3])) clip.tracks.push(new T.VectorKeyframeTrack(joint.name+".position", times, positions));
    });
    mouth.forEach(m => morph(m, lips));
  };
}

// Cache the bound meshes after the wardrobe has converted the pieces to skin.
export function speechMask(root:T.Group) {
  // Independent material IDs for the face masks in compositing captures.
  root.traverse(obj => {
    if (!(obj instanceof T.SkinnedMesh)) return;
    // Rigid batches share a pivot. The paws use the same felt as the muzzle
    // and the ribbon connector uses screen glass, so colour is insufficient.
    const pivot = obj.skeleton.bones[obj.geometry.attributes.skinIndex.getX(0)].name;
    if (!["Tablet", "EyeL", "EyeR"].includes(pivot)) return;
    if (/^Eye[LR](Diodes|Diffuser)$/.test(obj.name)) obj.userData.faceRegion = obj.name.slice(0,4);
    else if (/^Mouth(Mask|Lights)$/.test(obj.name)) obj.userData.faceRegion = "Mouth";
    else if (obj.material.name === "Screen") obj.userData.faceRegion = "Glass";
    else if (["Muzzle","Heart"].includes(obj.material.name)) obj.userData.faceRegion = "Muzzle";
  });
  const outputs = ["MouthMask","MouthLights"].map(n => (root.getObjectByName(n) as T.Mesh).morphTargetInfluences!);
  let speaking = false;
  return (a?: VocalArticSample, level=0) => {
    if (!a || level < .003) {
      if (speaking) for (const out of outputs) out.fill(0);
      speaking = false;
      return;
    }
    speaking = true;
    const bite = saturate(a.labiodental);
    const press = (1-bite)*(1-T.MathUtils.smoothstep(a.open,.01,.12));
    const available = (1-press-bite)*saturate(Math.max(a.open,a.jaw)*1.35);
    const round = available*saturate(a.round);
    const wide = (available-round)*T.MathUtils.smoothstep(a.lipWidth,.48,.8);
    for (const out of outputs) {
      out[0]=available-round-wide; out[1]=wide; out[2]=round; out[3]=press; out[4]=bite;
    }
  };
}

// Overlay inertial movement on top of the animator's clip without writing
// back into its pose. The pinned curl lags behind the taller, stiffer ear.
export function earSprings(root:T.Group) {
  const neck = root.getObjectByName("Neck")!;
  const q = new T.Quaternion(), angle = new T.Euler(0,0,0,"YXZ");
  const ears = ["CurledEar","UprightEar"].map((id,i)=>({
    joint:root.getObjectByName(id)!, rest:new T.Quaternion(), offset:new T.Quaternion(),
    sign:i ? 1 : -1, decay:i ? 6 : 4.2, frequency:i ? 16 : 11,
    bend:0, velocity:0
  }));
  let lastYaw:number|undefined, lastPitch=0;
  return (dt:number, apply:()=>void) => {
    if (lastYaw !== undefined) for (const ear of ears) ear.joint.quaternion.copy(ear.rest);
    apply();
    angle.setFromQuaternion(neck.getWorldQuaternion(q));
    const delta = angle.y-(lastYaw ?? angle.y);
    const yaw = Math.atan2(Math.sin(delta),Math.cos(delta));
    const pitch = lastYaw===undefined ? 0 : angle.x-lastPitch;
    lastYaw=angle.y;
    lastPitch=angle.x;
    for (const ear of ears) {
      ear.rest.copy(ear.joint.quaternion);
      const {decay,frequency:w,bend,sign} = ear;
      const v = ear.velocity + T.MathUtils.clamp(2.8*sign*yaw - 6*pitch,-2,2);
      const s=Math.sin(w*dt), c=Math.cos(w*dt), fall=Math.exp(-decay*dt);
      const b=(v+decay*bend)/w;
      ear.bend=fall*(bend*c+b*s);
      ear.velocity=fall*w*(b*c-bend*s)-decay*ear.bend;
      const a=.31*Math.tanh(ear.bend/.31);
      ear.offset.setFromEuler(angle.set(a,0,sign*a*.48));
      ear.joint.quaternion.multiply(ear.offset);
    }
  };
}
