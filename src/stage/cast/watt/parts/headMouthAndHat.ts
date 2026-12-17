import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import type { WattMaterials } from '../wattMaterials';

export type WattFaceVariant = 'smile' | 'louver';
export type WattViseme = 'REST' | 'M_BP' | 'AH' | 'EE' | 'OO' | 'FV_TH';

export interface WattHeadRig {
  headGroup: THREE.Group;
  hatGroup: THREE.Group;
  mouthGroup: THREE.Group;
  louverSlats: THREE.Mesh[];
  tubeGlowMat: THREE.MeshStandardMaterial;
  tubePointLight: THREE.PointLight;
  setFaceVariant: (variant: WattFaceVariant) => void;
  setViseme: (viseme: WattViseme, intensity?: number) => void;
}

export function installWattStudioLights(scene: THREE.Scene): void {
  const rig = new THREE.Group();
  rig.name = 'WattStudioLights';

  const hemi = new THREE.HemisphereLight(0xf6efe6, 0x2b2d32, 0.85);
  rig.add(hemi);

  // 3200K warm tungsten key light (front-right 3/4)
  const key = new THREE.DirectionalLight(0xffdfc2, 1.95);
  key.position.set(1.6, 2.2, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0005;
  rig.add(key);

  // 5600K cool crisp rim light (back-left)
  const rim = new THREE.DirectionalLight(0xbcd8ff, 1.85);
  rim.position.set(-1.9, 1.8, -1.7);
  rig.add(rim);

  // Soft studio bounce fill
  const fill = new THREE.DirectionalLight(0xd9e0eb, 0.85);
  fill.position.set(-1.4, 0.8, 1.6);
  rig.add(fill);

  scene.add(rig);
}

/** Switchable lamp smile and original four-shutter mechanism. */
export function buildWattHeadMouthAndHat(
  mats: WattMaterials,
  initialVariant: WattFaceVariant = 'smile',
): WattHeadRig {
  const headGroup = new THREE.Group();
  headGroup.name = 'HeadGroup';

  // Head space is in metres, with +Z toward the nose. Each casting station
  // runs from the parting line across the cheek to the back of the shell.
  const V = THREE.Vector3;
  const pi = Math.PI;
  function fit(
    parent: THREE.Object3D,
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function socket(parent: THREE.Group, name: string, x: number, y: number, z: number) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, z);
    parent.add(pivot);
    return pivot;
  }
  function cord(
    parent: THREE.Group,
    name: string,
    mat: THREE.Material,
    points: THREE.Vector3[],
    radius: number,
    closed = false,
  ) {
    const path = new THREE.CatmullRomCurve3(points, closed);
    return fit(parent, name, new THREE.TubeGeometry(path, Math.max(8, points.length * 2), radius, 7, closed), mat);
  }
  function faceRing(
    parent: THREE.Group,
    name: string,
    r: number,
    thickness: number,
    z: number,
    mat: THREE.Material,
  ) {
    return fit(parent, name, new THREE.TorusGeometry(r, thickness, 12, 48), mat, 0, 0, z);
  }
  function barrel(
    parent: THREE.Group,
    name: string,
    front: number,
    rear: number,
    depth: number,
    z: number,
    mat: THREE.Material,
  ) {
    const mesh = fit(parent, name, new THREE.CylinderGeometry(front, rear, depth, 48), mat, 0, 0, z);
    mesh.rotation.x = pi / 2;
    return mesh;
  }
  // Parametric surfaces with a hidden UV seam at the back. Share seam normals
  // to keep a continuous highlight on the lacquer when Watt turns his head.
  function surface(cols: number, rows: number, point: (u: number, v: number) => THREE.Vector3, wrap = true) {
    const geo = new THREE.BufferGeometry(),
      xyz: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows;
        xyz.push(...point(u, v).toArray());
        uv.push(u, v);
        const k = j * (cols + 1) + i,
          l = k + cols + 1;
        if (i < cols && j < rows) indices.push(k, k + 1, l, l, k + 1, l + 1);
      }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    if (wrap) {
      const normals = geo.getAttribute('normal');
      for (let j = 0; j <= rows; j++) {
        const a = j * (cols + 1),
          b = a + cols;
        const normal = new V()
          .fromBufferAttribute(normals, a)
          .add(new V().fromBufferAttribute(normals, b))
          .normalize();
        normals.setXYZ(a, normal.x, normal.y, normal.z);
        normals.setXYZ(b, normal.x, normal.y, normal.z);
      }
    }
    return geo;
  }
  // y, half width, rear depth, cheek depth, muzzle depth (mm). The steep
  // return under the snout leaves clearance for the recessed mouth cassette.
  const sections = [
    [5, 4, -94, 99, 100],
    [7, 57, -45, 124, 155],
    [14, 89, 63, 150, 194],
    [26, 112, 111, 162, 205],
    [50, 137, 142, 170, 208],
    [89, 151, 159, 177, 208],
    [113, 156, 166, 181, 209],
    [121, 158, 170, 183, 217],
    [125, 159, 172, 184, 254],
    [132, 160, 173, 184, 280],
    [149, 161, 173, 185, 292],
    [190, 162, 174, 184, 290],
    [220, 162, 174, 182, 282],
    [235, 161, 173, 181, 270],
    [264, 160, 170, 176, 235],
    [304, 156, 163, 165, 192],
    [328, 146, 153, 150, 172],
    [362, 124, 126, 126, 134],
    [391, 82, 91, 84, 88],
    [405, 31, 32, 32, 33],
    [406, 1, 1, 1, 1],
  ];
  const spans = sections.map(([y, r, b, c, z]) => {
    const f = (t: number) => z + (c - z) * t;
    const half = [
      [0, z],
      [r * 0.27, z - 1],
      [r * 0.445, z - 3],
      [r * 0.516, f(0.08) - 4],
      [r * 0.553, f(0.3) - 5],
      [r * 0.592, f(0.71) - 6],
      [r * 0.65, f(0.96) - 9],
      [r * 0.766, c * 0.836],
      [r * 0.885, c * 0.618],
      [r * 0.962, c * 0.344],
      [r, 0],
      [r * 0.94, -b * 0.427],
      [r * 0.745, -b * 0.757],
      [r * 0.39, -b * 0.944],
      [0, -b],
    ];
    const other = half
      .slice(1, -1)
      .reverse()
      .map(([x, d]) => [-x, d]);
    return new THREE.CatmullRomCurve3(
      [...half, ...other].map(([x, d]) => new V(x, y, d).multiplyScalar(0.001)),
      true,
    );
  });
  const ribs = Array.from(
    { length: 113 },
    (_, i) => new THREE.CatmullRomCurve3(spans.map((curve) => curve.getPoint((0.5 + i / 112) % 1))),
  );
  const craniumGeo = surface(112, 100, (u, v) => ribs[Math.round(u * 112)].getPoint(v));
  // Close the hidden neck and crown stations.
  const capIndices = Array.from(craniumGeo.getIndex()!.array);
  const top = 113 * 100;
  for (let i = 1; i < 111; i++) capIndices.push(0, i + 1, i, top, top + i, top + i + 1);
  craniumGeo.setIndex(capIndices);
  const skull = fit(headGroup, 'BakeliteCranium', craniumGeo, mats.bakelite);
  // The smiling lower casting has a tucked chin and a shorter, rounder cheek.
  const shortShell = craniumGeo.clone();
  const verts = shortShell.getAttribute('position');
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i),
      y = verts.getY(i),
      z = verts.getZ(i);
    const jaw = 1 - THREE.MathUtils.smoothstep(y, 0.016, 0.211);
    verts.setXYZ(
      i,
      x * (1 + 0.047 * jaw),
      y + 0.033 * jaw,
      z + 0.021 * jaw * THREE.MathUtils.smoothstep(z, 0.08, 0.19),
    );
  }
  shortShell.computeVertexNormals();
  function partingLine(first: number, last: number) {
    return Array.from({ length: 1 + (last - first) * 6 }, (_, i) =>
      ribs[56].getPoint((first + i / 6) / (sections.length - 1)),
    );
  }
  cord(headGroup, 'CraniumMoldSeam', mats.bakeliteDark, partingLine(9, 16), 0.00087);
  const lowerLine = cord(headGroup, 'ChinMoldSeam', mats.bakeliteDark, partingLine(1, 3), 0.00078);

  const noseGroup = socket(headGroup, 'RotaryLensNose', 0, 0.206, 0.279);
  noseGroup.rotation.x = -0.17;
  barrel(noseGroup, 'Lens foot', 0.026, 0.031, 0.019, 0, mats.bakeliteDark);
  barrel(noseGroup, 'Focus collar', 0.022, 0.025, 0.025, 0.017, mats.lensBarrel);
  for (let i = 0; i < 4; i++)
    faceRing(noseGroup, 'Focus rib ' + i, 0.0234 - 0.00032 * i, 0.00105, 0.01 + i * 0.004, mats.lensBarrel);
  faceRing(noseGroup, 'Front element rim', 0.0179, 0.0051, 0.03, mats.lensBarrel);
  fit(
    noseGroup,
    'Recessed nose optic',
    new THREE.SphereGeometry(0.013, 28, 16).scale(1, 1, 0.31),
    mats.glassEye,
    0,
    0,
    0.029,
  );

  // The eye shoulder and socket share a station on the actual cheek contour.
  // The outer race laps over the dark socket so its edge never floats.
  const pupil = mats.glassEye.clone();
  pupil.color.setHex(0x050403);
  pupil.envMapIntensity = 0.155;
  pupil.clearcoat = 0.44;
  pupil.roughness = 0.095;
  pupil.reflectivity = 0.45;
  const catchLight = new THREE.MeshBasicMaterial({ color: 0xfff4df });
  for (const side of [-1, 1]) {
    const at = spans[14].getPoint(7.24 / 28);
    const eyeGroup = socket(headGroup, side < 0 ? 'EyeRight' : 'EyeLeft', side * at.x, at.y, at.z);
    eyeGroup.rotation.set(-0.065, side * 0.745, 0, 'YXZ');
    eyeGroup.scale.setScalar(1.127);
    barrel(eyeGroup, 'Phenolic eye seat', 0.042, 0.047, 0.035, -0.013, mats.bakeliteDark);
    faceRing(eyeGroup, 'Eye gasket', 0.04, 0.004, 0.0045, mats.blackenedBrass);
    faceRing(eyeGroup, 'Beaded brass bezel', 0.037, 0.0045, 0.009, mats.agedBrass);
    faceRing(eyeGroup, 'Inner eye ring', 0.0335, 0.0012, 0.011, mats.agedBrass);
    fit(
      eyeGroup,
      'Smoked glass dome',
      new THREE.SphereGeometry(0.034, 44, 28).scale(1, 1, 0.905),
      pupil,
      0,
      0,
      0.007,
    );
    const spot = fit(
      eyeGroup,
      'Window glint',
      new THREE.SphereGeometry(0.0046, 14, 10).scale(0.78, 1, 0.47),
      catchLight,
      -side * 0.014,
      0.013,
      0.032,
    );
    spot.rotation.set(-0.35, -side * 0.37, -side * 0.19);
    spot.castShadow = false;

    const earGroup = socket(headGroup, side < 0 ? 'EarRight' : 'EarLeft', side * 0.139, 0.389, -0.017);
    earGroup.rotation.set(-0.15, side * 0.45, -side * 0.6);
    const earGeo = new THREE.SphereGeometry(1, 40, 26),
      pos = earGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const recess = z > 0 ? 0.015 * Math.pow(z, 5) : 0;
      pos.setXYZ(i, 0.039 * x * (1 + 0.21 * y), 0.067 * y, z * 0.022 - recess);
    }
    earGeo.computeVertexNormals();
    fit(earGroup, 'Bakelite ear cup', earGeo, mats.bakeliteDark);
  }

  const mouthGroup = socket(headGroup, 'ToothlessLouverMouth', 0, 0.069, 0.21);
  // A continuous chamfered, octagonal frame. The aperture is a real hole
  // through the extrusion, backed first by louvers and then bronze gauze.
  function chamfer(x: number, y: number, cut: number) {
    return new THREE.Shape(
      [
        [-x + cut, -y],
        [x - cut, -y],
        [x, -y + cut],
        [x, y - cut],
        [x - cut, y],
        [-x + cut, y],
        [-x, y - cut],
        [-x, -y + cut],
      ].map(([a, b]) => new THREE.Vector2(a, b)),
    );
  }
  function frame(
    name: string,
    mat: THREE.Material,
    w: number,
    h: number,
    hole: number,
    z: number,
    depth: number,
    b: number,
  ) {
    const outline = chamfer(w, h, 0.01);
    if (hole) outline.holes.push(chamfer(w - hole, h - hole, 0.006));
    return fit(
      mouthGroup,
      name,
      new THREE.ExtrudeGeometry(outline, { depth, bevelSize: b, bevelThickness: b, bevelSegments: 3 }),
      mat,
      0,
      0,
      z,
    );
  }
  frame('Moulded cassette recess', mats.bakeliteDark, 0.076, 0.048, 0.009, -0.033, 0.045, 0.0035);
  frame('Blackened reveal', mats.blackenedBrass, 0.072, 0.044, 0.012, -0.01, 0.026, 0.0018);
  frame('Rolled brass window', mats.agedBrass, 0.07, 0.043, 0.008, 0.007, 0.011, 0.0021);
  frame('Window back', mats.heatShrink, 0.064, 0.037, 0, -0.006, 0.005, 0.001);
  const tubeGlowMat = mats.tubeGlow.clone();
  const filament = fit(
    mouthGroup,
    'Tungsten filament',
    new THREE.CylinderGeometry(0.0036, 0.0036, 0.108, 16),
    tubeGlowMat,
    0,
    0.009,
    0.003,
  );
  filament.rotation.z = pi / 2;
  const tubePointLight = new THREE.PointLight(0xff9b30, 0.001, 0.065);
  tubePointLight.name = 'Filament bounce';
  tubePointLight.position.set(0, 0.007, 0.009);
  mouthGroup.add(tubePointLight);
  const wires = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.bronzeMesh, 39);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 39; i++) {
    const vertical = i < 25;
    matrix.makeScale(vertical ? 0.0007 : 0.12, vertical ? 0.068 : 0.00065, 0.00065);
    matrix.setPosition(vertical ? (i - 12) * 0.0048 : 0, vertical ? 0 : (i - 31.5) * 0.0048, 0.007);
    wires.setMatrixAt(i, matrix);
  }
  wires.name = 'Woven bronze gauze';
  mouthGroup.add(wires);
  const louverSlats: THREE.Mesh[] = [];
  const slatOffsets = [0.023, 0.0076, -0.0076, -0.023];
  for (const [i, y] of slatOffsets.entries()) {
    const slat = fit(
      mouthGroup,
      'LouverSlat_' + i,
      new RoundedBoxGeometry(0.117, 0.006, 0.01, 2, 0.0018),
      mats.blackenedBrass,
      0,
      y,
      0.015,
    );
    louverSlats.push(slat);
    for (const s of [-1, 1]) {
      const hinge = fit(
        mouthGroup,
        'Shutter pivot ' + i,
        new THREE.CylinderGeometry(0.0024, 0.0024, 0.009, 12),
        mats.agedBrass,
        s * 0.059,
        y,
        0.015,
      );
      hinge.rotation.z = pi / 2;
    }
  }
  const hatGroup = socket(headGroup, 'HatV1MechanicCap', 0, 0.325, 0.008);
  const cap = socket(hatGroup, 'Fitted baseball cap', 0, 0, 0);
  const flip = socket(hatGroup, 'Mechanic flip brim', 0, 0, 0);
  const cloth = mats.oliveCanvas;
  const piping = cloth.clone();
  piping.color.multiplyScalar(0.61);
  const thread = new THREE.MeshStandardMaterial({ color: 0x95805b, roughness: 0.87 });
  function crown(a: number, v: number, extra = 0) {
    const t = (v * pi) / 2,
      front = Math.cos(a),
      taper = Math.cos(t);
    const backCut = Math.max(0, 1 - Math.pow(Math.acos(-front) / 0.39, 2));
    const base = 0.303 + 0.036 * front + 0.054 * Math.pow(backCut, 0.45);
    const height = base + (0.445 - base) * Math.sin(t);
    const radius = taper * (1 - 0.009 * Math.cos(a * 6)) + extra;
    return new V(0.17 * Math.sin(a) * radius, height - 0.325, (0.188 + 0.002 * front) * front * radius - 0.002);
  }
  fit(
    hatGroup,
    'Cotton panel crown',
    surface(90, 24, (u, v) => crown((u - 0.5) * 2 * pi, v * 0.995)),
    cloth,
  );
  const circle = (height: number) => Array.from({ length: 72 }, (_, i) => crown((2 * pi * i) / 72, height));
  cord(hatGroup, 'Lower cap welt', piping, circle(0.005), 0.0045, true);
  cord(hatGroup, 'Double-needle seam', thread, circle(0.044), 0.0011, true);
  for (let i = 0; i < 6; i++) {
    const angle = (i * pi) / 3;
    cord(
      hatGroup,
      'Panel seam ' + i,
      piping,
      Array.from({ length: 19 }, (_, j) => crown(angle, j / 19)),
      0.0019,
    );
    for (const edge of [-1, 1]) {
      cord(
        hatGroup,
        'Topstitch ' + i + ' ' + edge,
        thread,
        Array.from({ length: 18 }, (_, j) => crown(angle + edge * 0.025, j / 19, 0.001)),
        0.00072,
      );
    }
  }
  fit(
    hatGroup,
    'Fabric covered crown button',
    new THREE.SphereGeometry(0.012, 20, 12).scale(1, 0.53, 1),
    cloth,
    0,
    0.12,
    -0.002,
  );
  for (const s of [-1, 1]) {
    const eyelet = faceRing(hatGroup, 'Brass vent', 0.004, 0.001, 0, mats.agedBrass);
    eyelet.position.copy(crown(s * 0.54, 0.61, 0.001));
    eyelet.rotation.set(-0.97, s * 0.54, 0, 'YXZ');
    const inlay = barrel(hatGroup, 'Vent opening', 0.0036, 0.0036, 0.001, 0, mats.bakeliteDark);
    inlay.position.copy(eyelet.position);
    inlay.rotation.copy(eyelet.rotation);
  }
  // Wrapped bill, with a rolled edge. The brim is thickest along the centre.
  function bill(u: number, t: number) {
    const a = (u - 0.5) * 2.46;
    const bulge = Math.cos(a * 1.18);
    const p = crown(a, 0.012);
    p.z += t * (0.005 + 0.076 * bulge);
    p.y += 0.002 + 0.032 * bulge * t - 0.014 * t * t - 0.02 * t * (1 - bulge);
    p.x *= 1 + 0.035 * t;
    return p;
  }
  fit(
    cap,
    'Peaked bill',
    surface(52, 12, (u, v) => bill(u, 1 - v), false),
    cloth,
  );
  fit(
    cap,
    'Bill underside',
    surface(52, 12, (u, v) => bill(u, v).add(new V(0, -0.007, 0)), false),
    piping,
  );
  for (const t of [1, 0.89, 0.8]) {
    const edge = Array.from({ length: 54 }, (_, i) => bill(i / 53, t).add(new V(0, t === 1 ? -0.003 : 0.0004, 0)));
    cord(cap, 'Bill binding ' + t, t === 1 ? cloth : thread, edge, t === 1 ? 0.0048 : 0.00086);
  }
  for (const s of [0, 1])
    cord(
      cap,
      'Bill side ' + s,
      cloth,
      [bill(s, 0), bill(s, 0.5), bill(s, 1)].map((p) => p.add(new V(0, -0.003, 0))),
      0.0045,
    );
  function cuff(u: number, t: number) {
    const a = (u - 0.5) * 2.15,
      h = 0.005 + 0.084 * Math.pow(Math.max(0, Math.sin(pi * u)), 0.56);
    const p = crown(a, 0, 0.019 + 0.041 * t);
    p.y += t * h - 0.005;
    return p;
  }
  fit(flip, 'Corduroy turn-up', surface(84, 12, cuff, false), mats.tanCorduroy);
  const hem = Array.from({ length: 65 }, (_, i) => cuff(i / 64, 1));
  cord(flip, 'Rolled upper seam', mats.tanCorduroy, hem, 0.0046);
  cord(
    flip,
    'Rolled lower seam',
    mats.tanCorduroy,
    Array.from({ length: 65 }, (_, i) => cuff(i / 64, 0)),
    0.0052,
  );
  cord(
    flip,
    'Tan topstitch',
    thread,
    Array.from({ length: 63 }, (_, i) => cuff((i + 1) / 64, 0.91).add(new V(0, 0, 0.002))),
    0.001,
  );
  for (let i = 0; i < 42; i++) {
    const u = (i + 0.5) / 42;
    cord(flip, 'Corduroy wale ' + i, mats.tanCorduroy, [cuff(u, 0), cuff(u, 0.5), cuff(u, 1)], 0.0035);
  }
  const bolt = new THREE.Shape(
    [
      [0.006, 0.028],
      [-0.012, -0.001],
      [-0.001, -0.001],
      [-0.007, -0.026],
      [0.013, 0.005],
      [0.002, 0.005],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const badge = fit(
    flip,
    'CapLightningBadge',
    new THREE.ExtrudeGeometry(bolt, { depth: 0.003, bevelSegments: 3, bevelThickness: 0.001, bevelSize: 0.001 }),
    mats.agedBrass,
  );
  badge.position.copy(cuff(0.5, 0.52));
  badge.position.z += 0.002;
  badge.rotation.x = 0.092;
  const smile = socket(headGroup, 'FilamentSmile', 0, 0, 0);
  const glowLiner = new THREE.MeshStandardMaterial({ color: 0xff5712, emissive: 0xff3406, roughness: 0.6 });
  const pilot = new THREE.MeshStandardMaterial({ color: 0xffc458, emissive: 0xff8220, roughness: 0.55 });
  const darkLip = new THREE.MeshStandardMaterial({ color: 0x46150e, roughness: 0.44 });
  // Conform the light pipe to the actual cheek. At the corners the upper
  // and lower lips meet behind the nose in profile.
  const smilePoint = (u: number, v: number, depth: number) => {
    const x = 2 * u - 1,
      s = Math.abs(x),
      tip = Math.pow(s, 3.8);
    const low = 0.059 + 0.077 * tip,
      high = 0.111 + 0.027 * tip;
    const y = low + (high - low) * v;
    const z = 0.234 + 0.013 * v - 0.077 * Math.pow(s, 3.75) + depth;
    return new V(0.12 * x, y, z);
  };
  const smilePlate = surface(80, 14, (u, v) => smilePoint(u, v, 0), false);
  fit(smile, 'Smile inset', smilePlate, darkLip);
  const surround = Array.from({ length: 81 }, (_, i) => smilePoint(i / 80, 0, 0)).concat(
    Array.from({ length: 79 }, (_, i) => smilePoint(1 - (i + 1) / 80, 1, 0)),
  );
  // Roll the lip back into the cheek casting. The bottom return wraps the
  // chin and the end returns tuck under the flared nose in side profile.
  fit(
    smile,
    'Return around the aperture',
    surface(160, 10, (u, v) => {
      const index = Math.round(u * 160) % 160;
      const p = surround[index].clone();
      const tangent = surround[(index + 1) % 160].clone().sub(surround[(index + 159) % 160]);
      const out = new V(tangent.y, -tangent.x, 0).normalize();
      p.z -= 0.078 * (1 - v) ** 2;
      return p.addScaledVector(out, 0.015 * (1 - v));
    }),
    mats.bakelite,
  );
  cord(smile, 'Bakelite lip', mats.bakeliteDark, surround, 0.0037, true);
  for (const lip of [0, 1]) {
    fit(
      smile,
      'Filament gasket ' + lip,
      surface(
        72,
        6,
        (u, v) => smilePoint(0.032 + 0.936 * u, lip ? 0.735 + v * 0.2 : 0.055 + v * 0.53, 0.002),
        false,
      ),
      glowLiner,
    );
    fit(
      smile,
      'Smile light pipe ' + lip,
      surface(
        72,
        6,
        (u, v) => {
          const t = 0.069 + 0.862 * u;
          const f = Math.sin(pi * u) ** 0.43;
          return smilePoint(
            t,
            (lip ? 0.83 : 0.33) + (v - 0.5) * f * (lip ? 0.127 : 0.373),
            0.003 + 0.002 * Math.sin(pi * v),
          );
        },
        false,
      ),
      pilot,
    );
  }
  const strapPoint = (u: number, v: number) => {
    const a = pi - 0.48 + u * 0.96;
    return new V(0.171 * Math.sin(a), -0.059 + 0.024 * v, 0.192 * Math.cos(a) - 0.003);
  };
  fit(hatGroup, 'Adjustment strap', surface(24, 4, strapPoint, false), cloth);
  for (const v of [0, 1]) {
    cord(
      hatGroup,
      'Strap binding',
      piping,
      Array.from({ length: 25 }, (_, i) => strapPoint(i / 24, v)),
      0.002,
    );
  }
  const buckle = fit(
    hatGroup,
    'Strap slider',
    new RoundedBoxGeometry(0.015, 0.023, 0.007, 2, 0.002),
    mats.agedBrass,
    0.056,
    -0.047,
    -0.185,
  );
  buckle.rotation.y = -0.32;
  const setFaceVariant = (variant: WattFaceVariant) => {
    const happy = variant === 'smile';
    skull.geometry = happy ? shortShell : craniumGeo;
    lowerLine.visible = !happy;
    smile.visible = cap.visible = happy;
    mouthGroup.visible = flip.visible = !happy;
    headGroup.userData.faceVariant = variant;
  };
  headGroup.userData.setFaceVariant = setFaceVariant;
  setFaceVariant(initialVariant);

  const setViseme = (viseme: WattViseme, intensity = 1): void => {
    const presets: Record<WattViseme, { tilt: number[]; yShift: number[]; glow: number }> = {
      REST: { tilt: [0.08, 0.08, 0.08, 0.08], yShift: [0, 0, 0, 0], glow: 0.45 },
      M_BP: { tilt: [0.02, 0.02, 0.02, 0.02], yShift: [-0.002, -0.001, 0.001, 0.002], glow: 0.08 },
      AH: { tilt: [0.78, 0.72, -0.72, -0.78], yShift: [0.006, 0.003, -0.003, -0.006], glow: 2.8 },
      EE: { tilt: [0.42, 0.58, -0.58, -0.42], yShift: [0.004, 0.005, -0.005, -0.004], glow: 1.85 },
      OO: { tilt: [0.1, 0.65, -0.65, -0.1], yShift: [-0.002, 0.003, -0.003, 0.002], glow: 1.35 },
      FV_TH: { tilt: [0.55, 0.12, -0.25, -0.6], yShift: [0.005, -0.001, 0.002, -0.004], glow: 1.15 },
    };
    const p = presets[viseme];
    for (let i = 0; i < 4; i++) {
      louverSlats[i].rotation.x = p.tilt[i] * intensity;
      louverSlats[i].position.y = slatOffsets[i] + p.yShift[i] * intensity;
    }
    tubeGlowMat.emissiveIntensity = p.glow * intensity;
    tubePointLight.intensity = 0.0002 + p.glow * 0.001 * intensity;
    pilot.emissiveIntensity = 0.95 + p.glow * intensity * 0.53;
    glowLiner.emissiveIntensity = 0.27 + p.glow * intensity * 0.24;
    smile.scale.y =
      1 + { REST: 0, AH: 0.058, EE: -0.047, OO: -0.11, FV_TH: -0.075, M_BP: -0.19 }[viseme] * intensity;
    smile.position.y = (1 - smile.scale.y) * 0.136;
  };

  setViseme('AH', 1);

  return {
    headGroup,
    hatGroup,
    mouthGroup,
    louverSlats,
    tubeGlowMat,
    tubePointLight,
    setViseme,
    setFaceVariant,
  };
}
