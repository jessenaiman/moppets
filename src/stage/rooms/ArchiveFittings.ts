import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeStaticMeshesByMaterial } from "../../core/MeshMerge.ts";

// Coordinates measured on Z11_Deep_Archive_Vault.glb, after the CAD-to-stage
// transform. These are surface fittings on the mobile stacks, not collision boxes.
type Bounds = [number, number, number, number, number, number];
type Fittings = Record<"cartons" | "cases" | "monitors" | "handwheels" | "shelves" | "tins", Bounds[]>;
interface Sheet { entries: { uv: { u0: number; v0: number; u1: number; v1: number } }[] }

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Archive fittings: ${url} (${res.status})`);
  return res.json();
}

export async function archiveFittings(dir: string): Promise<THREE.Group> {
  const [sheet, layout, map] = await Promise.all([
    json<Sheet>(dir + "/vault-faces.json"),
    json<Fittings>(dir + "/fittings.json"),
    new THREE.TextureLoader().loadAsync(dir + "/vault-faces.webp"),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const root = new THREE.Group();
  root.name = "Archive fittings";
  const paint = (name: string, color: number, metalness: number, roughness: number) =>
    new THREE.MeshStandardMaterial({ name, color, metalness, roughness });
  const steel = paint("Vault rails", 0x52585a, 0.58, 0.53);
  const brass = paint("Vault brass", 0xb88b52, 0.64, 0.42);
  const oak = paint("Index frames", 0x67462e, 0, 0.68);
  const cloth = paint("Binding", 0x76644e, 0, 0.8);
  const print = new THREE.MeshStandardMaterial({ map, roughness: 0.81, alphaTest: .5, name: "Vault printing" });
  const bulb = new THREE.MeshStandardMaterial({ name: "Vault bulbs", color: 0xffcc91, emissive: 0xffb560, emissiveIntensity: 3.6 });

  function put(geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, yaw = 0) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  function box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    return put(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  }
  function face(index: number, x: number, y: number, z: number, w: number, h: number, yaw = 0) {
    const geo = index === 14 ? new THREE.CircleGeometry(w / 2, 40) : new THREE.PlaneGeometry(w, h);
    const uv = geo.getAttribute("uv");
    const { u0, v0, u1, v1 } = sheet.entries[index].uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    return put(geo, print, x, y, z, yaw);
  }
  function pipe(a: number[], b: number[], radius: number, mat = brass) {
    const start = new THREE.Vector3().fromArray(a);
    const end = new THREE.Vector3().fromArray(b);
    const mid = start.clone().lerp(end, 0.5);
    const mesh = put(new THREE.CylinderGeometry(radius, radius, start.distanceTo(end), 12), mat, mid.x, mid.y, mid.z);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
  }
  function cover([x,y,z,w,h,d]: Bounds, tile: number, margin: number) {
    // The originals have extruded lids, handles and bezels. Keep their relief.
    face(tile, x, y, z + d/2 + margin, w * 0.98, h * 0.96);
    face(tile, x, y, z - d/2 - margin, w * 0.98, h * 0.96, Math.PI);
    if (Math.abs(x) < 2) {
      const inward = -Math.sign(x);
      face(tile, x + inward * (w/2 + margin), y, z, d * 0.98, h * 0.96, inward * Math.PI/2);
    }
  }
  // The 44 cm cartons have a 45 cm brass insert through both sides.
  layout.cartons.forEach((b,i) => cover(b,i % 4,b[5] < .45 ? .007 : .003));
  layout.cases.forEach((b,i) => cover(b,b[4] > .34 ? 10 : i % 3 ? 8 : 9,.011));
  layout.monitors.forEach(b => cover(b,11,.003));
  for (const [x,y,z] of layout.tins) {
    face(14,x,y+.035,z,.316,.316).rotation.x = -Math.PI/2;
  }
  layout.shelves.forEach(([x,y,z,w,,d],i) => {
    const dir = Math.sign(x);
    const end = x - dir*w/2;
    box(steel, end, y, z, .038,.067,d+.012);
    face(12, end - dir*.020, y, z, .087,.054,-dir*Math.PI/2);
    for (const side of [-1,1]) {
      const edge = z + side*d/2;
      box(steel,x,y,edge,w,.052,.014);
      for (const off of [-.94,0,.94])
        face(12,x+off,y,edge+side*.008,.064,.041,side<0?Math.PI:0);
    }
    if (i%5 === 4) {
      for (const pos of [-1,0,1]) {
        const bx = x + .93*pos, h = .35 + (i+pos)%3*.046;
        box(cloth,bx,y+.02+h/2,z,.64,h,.45);
        cover([bx,y+.02+h/2,z,.64,h,.45],(i+pos)%4,.002);
        box(oak,bx,y+.035+h,z,.665,.03,.47);
      }
    } else {
      // Spine strips sit in the inset at the end of a bay, between its two uprights.
      const bx = end+dir*.024, h = .306+(i%3)*.035;
      if (i%5 !== 1) {
        box(cloth,bx,y+.02+h/2,z,.042,h,.448);
        face(i%5 === 0 ? 13 : 4+(i%4),bx-dir*.023,y+.02+h/2,z,.448,h,-dir*Math.PI/2);
      }
    }
  });
  for (const [x,y,z] of layout.handwheels) {
    const dir = -Math.sign(x), rim = x+dir*.017;
    face(14,rim,y,z,.302,.302,dir*Math.PI/2);
    put(new THREE.TorusGeometry(.157,.012,8,40),brass,rim,y,z,Math.PI/2);
    pipe([rim,y,z],[rim+dir*.027,y,z],.035,steel);
    pipe([rim+dir*.024,y,z],[rim+dir*.024,y-.08,z+.102],.012);
    pipe([rim+dir*.024,y-.08,z+.102],[rim+dir*.09,y-.08,z+.102],.017,oak);
  }
  // Card index, loose files, skirting and drawer pulls on the clerk's counter.
  for (const s of [-1,1]) {
    box(oak,s*.421,.432,-17.672,.828,.72,.055);
    for (const level of [.26,.607]) {
      face(15,s*.421,level,-17.642,.805,.345);
      for(const col of [-1,0,1]) for(const row of [-1,1])
        box(brass,s*.421+col*.266,level+row*.086,-17.63,.078,.021,.03);
    }
    for(let col=0;col<3;col++){
      const x = s*(1.76+col*.865);
      box(oak,x,1.167,-19.088,.855,2.34,.53);
      for(let row=0;row<5;row++) face(15,x,.249+row*.459,-18.819,.83,.443);
      box(brass,x,2.36,-19.088,.87,.036,.56);
    }
  }
  for (let i=0;i<4;i++) {
    box(cloth,-.71+i*.153,1.067,-18.34,.151,.37,.27);
    face(4+i,-.71+i*.153,1.067,-18.2,.149,.364);
  }
  // Fit the shade over the existing 26 cm green glass on the brass desk lamp.
  const glass = paint("Banker glass", 0x145639, .12, .22);
  glass.emissive.setHex(0x006633);
  put(new RoundedBoxGeometry(.344,.17,.215,5,.049),glass,.55,1.236,-18);
  put(new RoundedBoxGeometry(.329,.014,.196,2,.006),brass,.55,1.149,-18);
  put(new RoundedBoxGeometry(.283,.024,.15,3,.011),bulb,.55,1.137,-18);
  pipe([.685,1.142,-17.97],[.685,1.018,-17.97],.002);
  put(new THREE.SphereGeometry(.009,12,8),brass,.685,1.018,-17.97);

  // Sleeve the existing brass drop between its lower coupling and first collar.
  // Keep the face a millimetre proud of the housing to avoid z fighting.
  put(new RoundedBoxGeometry(.482,.518,.184,3,.016),brass,-2.2,1.483,-17.79);
  face(16,-2.2,1.483,-17.697,.444,.482);
  // Wire rails wrap the CAD receiver bin, leaving the top open.
  for (const y of [.962,1.035,1.107,1.18]) {
    pipe([-2.376,y,-17.674],[-2.024,y,-17.674],.005);
    for (const x of [-2.376,-2.024]) pipe([x,y,-18.02],[x,y,-17.674],.005);
  }
  for (let i=0;i<=8;i++) {
    const x=-2.376+i*.044;
    pipe([x,.962,-17.674],[x,1.18,-17.674],.004);
  }
  // Reverse view towards the portal. The two existing notice plates are at ±2.45 m.
  put(new RoundedBoxGeometry(1.036,.659,.038,2,.013),steel,3.46,1.66,-9.69);
  face(17,3.46,1.66,-9.711,1.002,.625,Math.PI);

  // Suspended conduit follows the open aisle. Hang lamps clear of the 3.65 m rails.
  for (const s of [-1,1]) {
    pipe([s*.78,3.84,-10.1],[s*.78,3.84,-19.34],.045);
    pipe([s*1.16,.04,-19.19],[s*1.16,3.84,-19.19],.046);
    pipe([s*.78,3.84,-19.19],[s*1.16,3.84,-19.19],.046);
    for(const z of [-11.85,-13.45,-15.05,-16.65,-18.24]){
      pipe([s*.78,3.84,z-.04],[s*.78,3.84,z+.04],.059,steel);
      pipe([s*.78,3.84,z],[s*.78,6.29,z],.015,steel);
    }
  }
  for (const z of [-11.85,-14.25,-16.65,-18.61]) {
    box(steel,0,3.805,z,1.72,.07,.08);
    pipe([0,3.8,z],[0,3.36,z],.022,steel);
    put(new THREE.CylinderGeometry(.074,.24,.14,28),steel,0,3.32,z);
    put(new THREE.CylinderGeometry(.235,.235,.019,28),brass,0,3.25,z);
    put(new THREE.SphereGeometry(.091,16,12),bulb,0,3.236,z);
  }
  // The fixed structure batches by material and streams with its host room.
  mergeStaticMeshesByMaterial(root);
  return root;
}
