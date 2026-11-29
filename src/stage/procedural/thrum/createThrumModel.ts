import * as T from "three";
import { thrumPatchReturn } from "./thrumPatchReturn";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ProceduralModelOptions } from "../click/createClickModel";

// Surfaces are painted in UV space so their grain stays attached as the joints move.
function painted(kind: "case" | "cloth" | "leather" | "meter" | "tag") {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  const size = kind === "tag" ? 256 : kind === "meter" ? 768 : 1024;
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  let seed = 404;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  if (kind === "meter") {
    const glow = c.createRadialGradient(380, 490, 24, 380, 430, 560);
    glow.addColorStop(0, "#ffdd8c"); glow.addColorStop(.55, "#e8b95f"); glow.addColorStop(1, "#715429");
    c.fillStyle = glow; c.fillRect(0, 0, size, size);
    for (let i = 0; i <= 32; i++) {
      const angle = (-147 + i * 3.5) * Math.PI / 180;
      const r = i % 4 === 0 ? 369 : 388;
      c.strokeStyle = i >= 25 ? "#a43f29" : "#433626";
      c.lineWidth = i % 4 === 0 ? 5 : 2;
      c.beginPath(); c.moveTo(384 + Math.cos(angle) * r, 545 + Math.sin(angle) * r);
      c.lineTo(384 + Math.cos(angle) * 410, 545 + Math.sin(angle) * 410); c.stroke();
    }
    c.fillStyle = "#573a1e"; c.textAlign = "center"; c.font = "bold 57px serif"; c.fillText("VU", 384, 424);
    c.font = "22px monospace"; c.fillText("RETURN LEVEL", 384, 630);
  } else if (kind === "tag") {
    c.fillStyle = "#c9ad7e"; c.fillRect(0, 0, size, size); c.fillStyle = "#44382c";
    c.textAlign = "center"; c.font = "bold 103px monospace"; c.fillText("404", 128, 155);
  } else {
    const base = kind === "cloth" ? [55, 75, 96] : kind === "leather" ? [57, 52, 46] : [173, 156, 133];
    const pixels = c.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const grain = (rand() - .5) * (kind === "case" ? 25 : 42);
      const thread = kind === "cloth" ? (x % 5 === 0 ? 13 : 0) - (y % 4 === 0 ? 15 : 0)
        : kind === "case" ? 3 * Math.sin(y * 1.8) : 4 * Math.sin((x + y) * .31);
      for (let k = 0; k < 3; k++) pixels.data[i+k] = base[k] + grain + thread;
      pixels.data[i+3] = 255;
    }
    c.putImageData(pixels, 0, 0);
    if (kind !== "cloth") for (let i = 0; i < 1100; i++) {
      const x = rand()*size, y = rand()*size;
      c.strokeStyle = i % 3 ? "rgba(45,35,28,.21)" : "rgba(238,222,194,.42)";
      c.lineWidth = .5 + rand()*1.7; c.beginPath(); c.moveTo(x,y);
      c.lineTo(x+2+rand()*22, y+(rand()-.5)*5); c.stroke();
    }
  }
  const tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

export function createThrumModel(options: ProceduralModelOptions = {}): T.Group {
  const root = new T.Group(); root.name = "Thrum";
  const mat = (color: number, metalness = 0, roughness = .73, map?: T.Texture) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, map: map ?? null, wireframe: !!options.wireframe });
  const surface=(name:string, normal=false) => {
    if (typeof document === "undefined") return undefined;
    const tex=new T.TextureLoader().load(`/cast/thrum/surfaces/${name}${normal ? "-normal" : ""}.jpg`);
    tex.colorSpace=normal ? T.NoColorSpace : T.SRGBColorSpace;
    tex.anisotropy=8;
    return tex;
  };
  const clothMap = surface("denim"), caseMap = surface("steel");
  const shell = mat(0xe2d3c0,.46,.66,caseMap), lip = mat(0x766244,.55), iron = mat(0x423e36,.62);
  const black = mat(0x262620,.23), brass = mat(0xb99659,.62,.40), silver = mat(0xb9b6a9,.65,.34);
  const denim = mat(0xffffff,0,.97,clothMap), scarf = mat(0xd8dfe8,0,.98,surface("felt"));
  const stitch = mat(0xaf987b), rubber = mat(0xe3dcd4,.09,.72,surface("leather"));
  for(const [m, name, strength] of [[shell,"steel",.22],[denim,"denim",.55],[scarf,"felt",.60],[rubber,"leather",.48]] as const){
    m.normalMap=surface(name,true) ?? null;
    m.normalScale.setScalar(strength);
  }
  shell.name = "brushed case"; denim.name = "denim coat"; scarf.name = "woven scarf"; rubber.name = "boots";
  const cable = mat(0xad4b13,.08,.65), paper = mat(0xffffff,0,.94,painted("tag"));
  const dial = mat(0xf4ab51,.1,.54,painted("meter")); dial.emissive.setHex(0x51300d); dial.emissiveIntensity=.5;
  dial.name = "meter faces"; paper.name = "404 tag";
  const glow = mat(0xffbc4d,.12,.38); glow.emissive.setHex(0xdc731e);
  const group = (parent: T.Object3D,name:string,x:number,y:number,z:number) => {
    const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
  };
  const mesh = (p:T.Object3D,g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number) => {
    const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o;
  };
  const box=(p:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r=.012)=>
    mesh(p,new RoundedBoxGeometry(w,h,d,3,r),m,x,y,z);
  const disc=(p:T.Object3D,m:T.Material,x:number,y:number,z:number,r:number,d:number)=>{
    const o=mesh(p,new T.CylinderGeometry(r,r,d,48),m,x,y,z);o.rotation.x=Math.PI/2;return o;
  };
  const pipe=(p:T.Object3D,m:T.Material,pts:number[][],r:number)=>{
    const curve=new T.CatmullRomCurve3(pts.map(a=>new T.Vector3(a[0],a[1],a[2])));
    return mesh(p,new T.TubeGeometry(curve,Math.max(10,pts.length*7),r,10,false),m,0,0,0);
  };
  const screw=(p:T.Object3D,x:number,y:number,z:number,r=.012)=>{
    disc(p,brass,x,y,z,r,.009);box(p,iron,x,y,z+.005,r*1.22,.0025,.002,.001).rotation.z=.54;
  };
  // Sewn garments follow elliptical cross sections. The coat opening exposes the reel.
  function fabric(p:T.Object3D,m:T.Material, rings:number[][],opening:number,slant:number) {
    const vertices=[],uv=[],indices=[]; const seg=64;
    for(let i=0;i<rings.length;i++) for(let j=0;j<=seg;j++){
      const [y,rx,rz]=rings[i];const a=opening+(Math.PI*2-2*opening)*j/seg;
      const fold=1+.026*Math.sin(a*7+i*.36)+.016*Math.sin(11*a-i*.5);
      vertices.push(Math.sin(a)*rx*fold,y+slant*Math.sin(a)+.009*Math.cos(3*a+i),Math.cos(a)*rz*fold);
      uv.push(j/seg, i/(rings.length-1));
      if(i && j){const n=i*(seg+1)+j; indices.push(n-1,n-seg-2,n,n,n-seg-2,n-seg-1);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
    m.side=T.DoubleSide;mesh(p,geo,m,0,0,0);
  }
  const body=group(root,"PatchBay",0,0,0);
  box(body,shell,0,1.086,0,.412,.61,.234,.075);
  fabric(body,denim,[[.78,.34,.204],[.815,.349,.21],[.90,.336,.205],[1.13,.296,.185],[1.37,.32,.20],[1.42,.25,.155]],.54,.012);
  const reel=group(body,"TapeReel",.028,1.155,.166);
  // Windings sit behind a pressed-steel flange with three curved finger openings.
  disc(reel,black,0,0,0,.151,.035);
  const winding = mat(0x562e1d,.24,.64);
  for (let i=0;i<8;i++) mesh(reel,new T.TorusGeometry(.060+i*.010,.0033,6,72),winding,0,0,.020);
  const flange = new T.Shape();
  flange.absarc(0,0,.146,0,Math.PI*2,false);
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3, opening=new T.Path();
    const pt=(x:number,y:number):[number,number]=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
    opening.moveTo(...pt(-.020,.061));
    opening.bezierCurveTo(...pt(-.063,.056),...pt(-.075,.086),...pt(-.064,.104));
    opening.bezierCurveTo(...pt(-.026,.13),...pt(.042,.116),...pt(.071,.085));
    opening.bezierCurveTo(...pt(.082,.062),...pt(.020,.057),...pt(-.020,.061));
    flange.holes.push(opening);
  }
  mesh(reel,new T.ExtrudeGeometry(flange,{depth:.010,bevelEnabled:true,bevelSize:.0025,bevelThickness:.0025,bevelSegments:2,curveSegments:32}),shell,0,0,.027);
  disc(reel,iron,0,0,.042,.032,.015);screw(reel,0,0,.053,.016);
  box(body,paper,-.015,.968,.193,.150,.074,.008,.004).rotation.z=.18;
  for(const side of [-1,1]){
    const pocket=group(body,"Pocket"+(side<0?"L":"R"),side*.227,.884,.164);
    pocket.rotation.y=side*.50;box(pocket,denim,0,0,0,.136,.157,.025,.021);
    for(let i=0;i<9;i++) for(const x of [-.057,.057])box(pocket,stitch,x,-.055+i*.014,.016,.003,.006,.002,.001);
    screw(pocket,.045,.055,.018,.007);
  }
  for(const side of [-1,1]){
    for(let k=0;k<20;k++){
      const t=k/19;
      box(body,stitch,side*(.167+.014*(1-t)),.81+.55*t,.165+.017*t,.003,.014,.003,.001).rotation.z=side*.04;
    }
  }
  // The repaired pocket and an off-centre coat fastening break the mirrored workwear silhouette.
  const darn=group(body,"PocketDarn",-.221,.881,.187);
  darn.rotation.y=-.48;darn.rotation.z=-.13;
  box(darn,mat(0x91734e,0,.98,clothMap),0,0,0,.070,.076,.006,.006);
  for(let k=0;k<6;k++)for(const edge of [-1,1]){
    box(darn,stitch,edge*.032,-.031+k*.012,.005,.013,.004,.002,.001).rotation.z=.32;
  }
  pipe(body,lip,[[-.045,.865,.186],[-.038,.851,.195],[-.012,.837,.206],[.018,.842,.209]],.004);
  box(body,brass,.02,.816,.21,.014,.044,.008,.004).rotation.z=-.10;
  for(const side of [-1,1]){
    pipe(body,denim,[[side*.28,1.39,.075],[side*.20,1.31,.155],[side*.156,1.14,.172],[side*.10,.996,.195],[side*.012,.902,.209]],.017);
    for(let k=0;k<9;k++) {
      const x=side*(.185+.015*k);
      pipe(body,denim,[[x,.80,.157],[x+.004,.785,.16],[x+.008,.775-.005*(k%3),.164]],.0025);
    }
  }
  const control = group(body,"ReturnControl",-.109,1.016,.165);
  disc(control,iron,0,0,0,.030,.033);
  disc(control,brass,0,0,.014,.025,.019);
  box(control,black,0,.009,.025,.003,.018,.002,.001);
  const head=group(body,"MeterHead",0,1.41,0);
  box(head,iron,0,.197,-.028,.54,.434,.326,.044);
  box(head,shell,0,.193,.007,.565,.435,.339,.044);
  box(head,lip,0,.203,.173,.536,.389,.032,.027);
  box(head,shell,0,.203,.191,.521,.376,.024,.022);
  for(const side of [-1,1]){
    const x=side*.120;
    box(head,iron,x,.250,.216,.208,.208,.031,.022);
    disc(head,black,x,.251,.235,.093,.013);
    const face=mesh(head,new T.CircleGeometry(.084,64),dial,x,.251,.243);face.name="MeterFace";
    // Black lower aperture masks the pivot, as on the reference instrument.
    const hood=new T.Shape();
    hood.moveTo(-.084,-.022);hood.quadraticCurveTo(0,-.012,.084,-.022);
    hood.bezierCurveTo(.067,-.105,-.068,-.105,-.084,-.022);
    mesh(head,new T.ShapeGeometry(hood,32),black,x,.251,.255);
    for(let k=0;k<13;k++){
      const a=(-63+k*10.5)*Math.PI/180;
      const tick=box(head,k>10?lip:iron,x+.079*Math.sin(a),.211+.079*Math.cos(a),.245,
        k%3===0?.0035:.002,k%3===0?.009:.005,.001,.0004);
      tick.rotation.z=-a;
    }
    const needle=group(head,side<0?"NeedleLeft":"NeedleRight",x,.207,.248);
    box(needle,black,0,.049,0,.005,.102,.002,.001);disc(head,brass,x,.207,.252,.009,.008);
    for(const dx of [-.087,.087]) for(const dy of [-.087,.087]) screw(head,x+dx,.25+dy,.235,.007);
    for(let j=0;j<6;j++)box(head,black,side*.282,.13+j*.032,-.025,.004,.011,.122,.003);
    for(const y of [.058,.352])screw(head,side*.231,y,.21);
  }
  box(head,iron,0,.086,.209,.258,.067,.019,.015);
  const voice=group(head,"ReturnLamp",0,.085,.223);
  for(let i=0;i<19;i++)box(voice,glow,(i-9)*.012,0,0,.008,.030+.008*Math.cos(i*.36),.006,.002);
  fabric(body,scarf,[[1.34,.285,.182],[1.36,.334,.217],[1.41,.354,.222],[1.48,.338,.211],[1.51,.275,.181]],0,.048);
  pipe(body,scarf,[[-.32,1.410,.087],[-.22,1.392,.167],[-.08,1.367,.218],
    [.07,1.409,.222],[.22,1.478,.153],[.305,1.493,.092]],.029);
  for(let i=0;i<12;i++){
    const a=i*2*Math.PI/12;
    box(body,brass,-.066+.048*Math.cos(a),1.402+.048*Math.sin(a),.239,.016,.016,.012,.002).rotation.z=a;
  }
  disc(body,lip,-.066,1.402,.243,.049,.020);
  for(let i=0;i<5;i++){const a=i*2*Math.PI/5;disc(body,black,-.066+.029*Math.cos(a),1.402+.029*Math.sin(a),.255,.009,.005);}
  // The long return cable closes its loop at the patch socket, above the right pocket.
  pipe(body,cable,[[-.24,1.43,.028],[-.345,1.69,.033],[-.366,1.88,.035],[-.307,1.954,.04],
    [-.227,1.935,.055],[-.181,1.805,.068]],.023);
  pipe(body,cable,[[.162,1.805,.10],[.227,1.929,.086],[.313,1.935,.078],[.360,1.84,.079],
    [.330,1.61,.153],[.261,1.43,.222],[.217,1.23,.243],[.189,1.020,.249],[.142,.951,.224],[.115,.951,.182]],.024);
  disc(body,black,.113,.954,.164,.038,.038);
  disc(body,brass,.113,.954,.187,.029,.013);
  for(const side of [-1,1]){
    const collar=mesh(body,new T.CylinderGeometry(.031,.036,.063,18),black,side*.185,1.829,.079);
    collar.rotation.z=-side*.49;
  }

  for(const side of [-1,1]){
    const s=side<0?"Left":"Right",x=side*.135;
    const shin = group(body,"Shin"+s,0,0,0);
    box(shin,iron,x,.532,0,.100,.474,.099);
    for(const offset of [-.044,.044]) box(shin,lip,x+offset,.537,.048,.012,.461,.012,.002);
    for(let i=0;i<4;i++){
      box(shin,silver,x,.435+i*.080,.037,.101,.049,.051,.005);
      disc(shin,black,x,.435+i*.08,.066,.016,.008);
    }
    // A single tape strip spirals around each rail, crossing the fasteners diagonally.
    const bandVertices:number[]=[], bandIndices:number[]=[];
    for(let k=0;k<=90;k++){
      const t=k/90, angle=side*(t*2.65*2*Math.PI+.7);
      for(const dy of [-.018,.018]){
        bandVertices.push(x+.070*Math.sin(angle),.327+.43*t+dy,.073*Math.cos(angle));
      }
      if(k){const n=k*2;bandIndices.push(n-2,n-1,n,n,n-1,n+1);}
    }
    const wrap=new T.BufferGeometry();wrap.setAttribute("position",new T.Float32BufferAttribute(bandVertices,3));
    wrap.setIndex(bandIndices);wrap.computeVertexNormals();wrap.setAttribute("uv",new T.Float32BufferAttribute(new Array(bandVertices.length/3*2).fill(0),2));
    const binding=mat(0x252622,.09,.79);binding.side=T.DoubleSide;mesh(shin,wrap,binding,0,0,0);
    const boot = group(body,"Boot"+s,0,0,0);
    box(boot,rubber,x,.193,-.015,.178,.275,.192,.037);
    const toe=mesh(boot,new T.SphereGeometry(1,32,20),rubber,x,.091,.075);toe.scale.set(.105,.082,.158);
    box(boot,black,x,.034,.060,.210,.050,.322,.022);
    box(boot,iron,x,.051,.068,.213,.024,.321,.013);
    for(const h of [.189,.267]) {
      box(boot,black,x,h,.005,.186,.025,.205,.009).rotation.z=side*.07;
      box(boot,brass,x+side*.089,h,.068,.013,.034,.043,.004);
    }
    for(let j=0;j<5;j++){
      for(const offset of [-.071,.071]) box(boot,black,x+offset,.012,-.06+j*.055,.055,.018,.032,.005);
    }
    pipe(boot,lip,[[x-.094,.068,-.004],[x-.100,.069,.120],[x-.066,.071,.2],[x,.071,.21],[x+.066,.071,.2],[x+.1,.069,.120],[x+.094,.068,-.004]],.004);
    const arm=group(body,"Arm"+s,side*.28,1.36,0);
    const elbow=group(arm,"Elbow"+s,0,-.265,0);
    const socket=group(arm,"ShoulderSocket"+s,0,0,0);
    disc(socket,iron,0,0,0,.071,.115);
    disc(socket,lip,0,0,.060,.050,.012);
    screw(socket,0,0,.072,.022);
    pipe(arm,denim,[[0,.013,0],[side*.015,-.095,-.006],[0,-.245,0]],.053);
    for(let j=0;j<5;j++) {
      const cuff=mesh(arm,new T.TorusGeometry(.053,.006,8,28),scarf,0,-.075-j*.032,0);
      cuff.rotation.x=Math.PI/2-.10;
    }
    const hinge=group(elbow,"ElbowHinge"+s,0,0,0);
    disc(hinge,iron,0,0,0,.047,.097);
    disc(hinge,lip,0,0,.053,.037,.015);
    screw(hinge,0,0,.064,.017);
    pipe(elbow,denim,[[0,0,0],[0,-.092,0],[side*.009,-.163,.014]],.047);
    const wrist = group(elbow, "Wrist"+s, 0, -.163, .014);
    disc(wrist, iron, 0, 0, 0, .034, .073);
    screw(wrist,0,0,.039,.013);
    box(wrist,iron,0,-.035,.039,.058,.049,.013,.009);
    for(const dx of [-.023,.023]) screw(wrist,dx,-.035,.049,.005);
    box(wrist, brass, 0, -.042, .001, .091, .087, .077, .021);
    for(let j=0;j<4;j++){
      const fx=(j-1.5)*.024;
      const knuckle = group(wrist, "Finger"+s+j, fx, -.067, .012);
      disc(knuckle,iron,0,-.003,.005,.011,.019);
      disc(knuckle,brass,0,-.003,.016,.006,.005);
      disc(knuckle,iron,fx*.10,-.041,.015,.010,.020);
      pipe(knuckle, j===0?silver:brass, [[0,0,0],[fx*.1,-.041,.015],[fx*.17,-.071+.005*Math.abs(j-1.5),.046]],.009);
    }
    pipe(wrist, brass, [[side*.042,-.021,0],[side*.067,-.050,.023],[side*.069,-.072,.053]],.013);
  }

  // Keep separately rotating objects as pivots. Batch stationary pieces within each pivot.
  const nodes:T.Object3D[]=[];root.traverse(o=>{if(o instanceof T.Group) nodes.push(o);});
  for(const node of nodes){
    const batches=new Map<T.Material,T.BufferGeometry[]>();
    for(const o of [...node.children])if(o instanceof T.Mesh){
      o.updateMatrix();const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrix);
      const list=batches.get(o.material)??[];list.push(geo);batches.set(o.material,list);node.remove(o);o.geometry.dispose();
    }
    for(const [material,geos] of batches){const geo=mergeGeometries(geos);if(geo){mesh(node,mergeVertices(geo,1e-6),material,0,0,0);geo.dispose();}geos.forEach(g=>g.dispose());}
  }
  function clip(name:string,playing:boolean){
    const duration=playing?1:3, tracks:T.KeyframeTrack[]=[];
    const times=Array.from({length:17},(_,i)=>duration*i/16);
    const rotate=(node:string,angles:(t:number)=>number[])=>{
      const values=times.flatMap(t=>{const a=angles(t/duration);return new T.Quaternion().setFromEuler(new T.Euler(a[0],a[1],a[2])).toArray();});
      tracks.push(new T.QuaternionKeyframeTrack(node+".quaternion",times,values));
    };
    const singing = name === "sing";
    const pulse = (t:number, center:number, width:number) => {
      const distance = Math.abs(((t - center + 1.5) % 1) - .5);
      return distance >= width ? 0 : (1 + Math.cos(Math.PI * distance / width)) / 2;
    };
    for(const side of [-1,1]){
      const s=side<0?"Left":"Right";
      const hit = (t:number) => pulse(t, side < 0 ? 0 : .5, .23);
      const lift = (t:number) => pulse(t, side < 0 ? .82 : .32, .15);
      const reach = (t:number) => singing && side > 0 ? pulse(t,.43,.32) : 0;
      rotate("Arm"+s,t=>[playing ? -.43+.10*hit(t)-.06*lift(t) : -.07-.5*reach(t),
        side*(playing ? .05*Math.sin(2*Math.PI*t) : .19*reach(t)), side*(playing ? .13 : .27-.47*reach(t))]);
      rotate("Elbow"+s,t=>[playing ? -.94+.10*hit(t)-.08*lift(t) : -.12-.82*reach(t), side*.08, side*.06]);
      rotate("Wrist"+s,t=>[playing ? .10+.26*hit(t)-.10*lift(t) : .07+.32*reach(t),0,
        side*(playing ? .07*Math.sin(t*2*Math.PI) : -.15*reach(t))]);
      for (let j=0;j<4;j++) {
        const accent = j===1 || j===2 ? 1 : .4;
        rotate("Finger"+s+j,t=>[playing ? .07+accent*.34*hit(t) : .12+.30*reach(t),0,0]);
      }
      const needlePeak = side < 0 ? .07 : .23;
      rotate("Needle"+s,t=>[0,0,-.38+(playing?.82:singing?.68:.12)*pulse(t,needlePeak,.34)]);
    }
    rotate("MeterHead",t=>[playing ? .09+.045*Math.sin(t*2*Math.PI) : singing ? -.05+.08*pulse(t,.42,.34) : .014*Math.sin(t*2*Math.PI),
      (singing?.15:.038)*Math.sin(t*2*Math.PI), (singing?.045:.016)*Math.sin(t*2*Math.PI)]);
    rotate("TapeReel",t=>[0,0,t*Math.PI*2]);
    return new T.AnimationClip(name,duration,tracks);
  }
  root.animations=[clip("idle",false),clip("piano",true),clip("sing",false),thrumPatchReturn()];
  return root;
}
