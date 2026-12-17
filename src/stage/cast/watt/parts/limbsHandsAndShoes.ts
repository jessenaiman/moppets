import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WattMaterials } from '../wattMaterials';

export type WattHandPose = 'REST' | 'POINT' | 'PINCH' | 'MIC_GRIP' | 'OPEN_PALM' | 'FIST';

export interface WattHandRig {
  wristBone: THREE.Group;
  thumbBase: THREE.Group;
  thumbTip: THREE.Group;
  index1: THREE.Group;
  index2: THREE.Group;
  mid1: THREE.Group;
  mid2: THREE.Group;
  setPose: (pose: WattHandPose) => void;
}

export interface WattLimbsRig {
  limbsGroup: THREE.Group;
  shoulderRight: THREE.Group;
  shoulderLeft: THREE.Group;
  elbowRight: THREE.Group;
  elbowLeft: THREE.Group;
  handRight: WattHandRig;
  handLeft: WattHandRig;
  hipRight: THREE.Group;
  hipLeft: THREE.Group;
  ankleRight: THREE.Group;
  ankleLeft: THREE.Group;
  toeRollRight: THREE.Group;
  toeRollLeft: THREE.Group;
}

// A garment or upper is laid out as successive cross sections from bottom to top.
// Signed X offsets put the weight on the outer heel. Z offsets bend the knee forward.
type Section = [y: number, rx: number, rz: number, x?: number, z?: number];
function loft(rows: Section[], power = 1, ripple = 0) {
  const sectors = 40;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const signed = (v: number) => Math.sign(v) * Math.abs(v) ** power;
  for (const [j, [y, rx, rz, x = 0, z = 0]] of rows.entries()) {
    for (let i = 0; i <= sectors; ++i) {
      const u = i / sectors,
        a = 2 * Math.PI * (u - 0.5);
      const drape = 1 + ripple * (Math.sin(7 * a + 8 * y) + 0.52 * Math.cos(4 * a - 20 * y));
      positions.push(
        x + drape * rx * signed(Math.sin(a)),
        y + ripple * rx * Math.sin(3 * a + 18 * y),
        z + drape * rz * signed(Math.cos(a)),
      );
      uv.push(u, (y - rows[0][0]) / (2 * Math.PI * rows[0][1]));
      const k = j * (sectors + 1) + i;
      if (j && i < sectors) indices.push(k - sectors - 1, k - sectors, k, k - sectors, k + 1, k);
    }
  }
  const last = (rows.length - 1) * (sectors + 1);
  const cap = positions.length / 3;
  for (const [y, , , x = 0, z = 0] of [rows[0], rows[rows.length - 1]]) {
    positions.push(x, y, z);
    uv.push(0.5, 0.5);
  }
  for (let i = 0; i < sectors; i++) indices.push(cap, i + 1, i, cap + 1, last + i, last + i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  for (let k = 0; k <= last; k += sectors + 1) {
    const n = new THREE.Vector3()
      .fromBufferAttribute(normal, k)
      .add(new THREE.Vector3().fromBufferAttribute(normal, k + sectors))
      .normalize();
    normal.setXYZ(k, n.x, n.y, n.z);
    normal.setXYZ(k + sectors, n.x, n.y, n.z);
  }
  return geometry;
}

function detail(
  parent: THREE.Group,
  name: string,
  material: THREE.Material,
  geometry: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = parent.name + '_' + name;
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.explodeWithParent = true;
  parent.add(mesh);
  return mesh;
}

function cord(points: number[][], r: number, count = 16) {
  const line = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(line, count, r, 7);
  const ix = Array.from(g.index!.array),
    k = 8 * count;
  for (let i = 1; i < 6; i++) ix.push(0, i, i + 1, k, k + i + 1, k + i);
  g.setIndex(ix);
  return g;
}

function band(radius: number, r: number) {
  return new THREE.TorusGeometry(radius, r, 8, 32).rotateX(Math.PI / 2);
}

function buildHandV2(side: -1 | 1, mats: WattMaterials): WattHandRig {
  // side = -1 (Character Right), +1 (Character Left)
  const wristBone = new THREE.Group();
  wristBone.name = side < 0 ? 'WristRight' : 'WristLeft';

  detail(
    wristBone,
    'Ferrule',
    mats.agedBrass,
    loft([
      [-0.02, 0.031, 0.031],
      [-0.017, 0.038, 0.038],
      [-0.012, 0.04, 0.04],
      [0.012, 0.04, 0.04],
      [0.019, 0.037, 0.037],
      [0.021, 0.032, 0.032],
    ]),
  );
  detail(wristBone, 'Bearing', mats.blackenedBrass, new THREE.SphereGeometry(0.025, 18, 12), 0, -0.019, 0);
  const palmGroup = new THREE.Group();
  palmGroup.name = side < 0 ? 'PalmBlockRight' : 'PalmBlockLeft';
  palmGroup.position.y = -0.057;
  palmGroup.rotation.y = side * 0.55;
  wristBone.add(palmGroup);

  // The slot cuts through the raised terminal cover to expose the dark insert.
  const plate = new THREE.Shape();
  const w = 0.035,
    h = 0.032,
    r = 0.005;
  plate.moveTo(-w + r, -h);
  plate.lineTo(w - r, -h);
  plate.quadraticCurveTo(w, -h, w, -h + r);
  plate.lineTo(w, h - r);
  plate.quadraticCurveTo(w, h, w - r, h);
  plate.lineTo(-w + r, h);
  plate.quadraticCurveTo(-w, h, -w, h - r);
  plate.lineTo(-w, -h + r);
  plate.quadraticCurveTo(-w, -h, -w + r, -h);
  const slot = new THREE.Path();
  slot.absarc(0, 0.016, 0.004, Math.PI, 0, true);
  slot.absarc(0, -0.016, 0.004, 0, -Math.PI, true);
  slot.closePath();
  plate.holes.push(slot);
  detail(
    palmGroup,
    'Terminal',
    mats.agedBrass,
    new THREE.ExtrudeGeometry(plate, {
      depth: 0.033,
      bevelSize: 0.0013,
      bevelThickness: 0.0013,
      bevelSegments: 3,
      curveSegments: 6,
    }).translate(0, 0, -0.0165),
  );
  detail(palmGroup, 'Relief', mats.blackenedBrass, new RoundedBoxGeometry(0.012, 0.044, 0.022, 2, 0.002));
  const screws: THREE.BufferGeometry[] = [],
    slots: THREE.BufferGeometry[] = [];
  for (const x of [-0.021, 0.021])
    for (const y of [-0.017, 0.017]) {
      screws.push(new THREE.CylinderGeometry(0.009, 0.009, 0.044, 18).rotateX(Math.PI / 2).translate(x, y, 0));
      slots.push(new THREE.BoxGeometry(0.016, 0.0025, 0.045).rotateZ(x * 23 + y * 57).translate(x, y, 0));
    }
  detail(palmGroup, 'Contacts', mats.agedBrass, mergeGeometries(screws));
  detail(palmGroup, 'DriverSlots', mats.blackenedBrass, mergeGeometries(slots));

  const makeRingLugSegment = (length: number, mat: THREE.Material, hasTip: boolean): THREE.Group => {
    const seg = new THREE.Group();
    detail(seg, 'Knuckle', mats.bakeliteDark, new THREE.SphereGeometry(0.0115, 14, 10));
    detail(seg, 'ClevisPin', mats.agedBrass, new THREE.CylinderGeometry(0.006, 0.006, 0.031, 12).rotateZ(Math.PI / 2));
    const flanges = [-1, 1].map((x) =>
      new RoundedBoxGeometry(0.003, 0.024, 0.016, 2, 0.0014).translate(x * 0.011, -0.005, 0),
    );
    detail(seg, 'Fork', mat, mergeGeometries(flanges));
    detail(
      seg,
      'Crimp',
      mat,
      new RoundedBoxGeometry(0.024, length - 0.007, 0.021, 3, 0.003),
      0,
      -0.5 * length - 0.008,
      0,
    );
    if (hasTip)
      detail(seg, 'Sleeve', mats.heatShrink, new THREE.CapsuleGeometry(0.012, 0.017, 5, 14), 0, -length - 0.014, 0);
    return seg;
  };
  // Opposing Thumb (inner medial side: -side * X)
  const thumbBase = makeRingLugSegment(0.026, mats.agedCopper, false);
  thumbBase.name = side < 0 ? 'ThumbBaseRight' : 'ThumbBaseLeft';
  thumbBase.position.set(-side * 0.032, -0.006, 0.01);
  palmGroup.add(thumbBase);

  const thumbTip = makeRingLugSegment(0.022, mats.agedCopper, true);
  thumbTip.name = side < 0 ? 'ThumbTipRight' : 'ThumbTipLeft';
  thumbTip.position.set(0, -0.032, 0);
  thumbBase.add(thumbTip);

  // Index Finger (medial distal recess)
  const index1 = makeRingLugSegment(0.03, mats.agedBrass, false);
  index1.name = side < 0 ? 'Index1Right' : 'Index1Left';
  index1.position.set(-side * 0.017, -0.034, 0.002);
  palmGroup.add(index1);

  const index2 = makeRingLugSegment(0.024, mats.agedCopper, true);
  index2.name = side < 0 ? 'Index2Right' : 'Index2Left';
  index2.position.set(0, -0.036, 0);
  index1.add(index2);

  // Middle Finger (lateral distal recess)
  const mid1 = makeRingLugSegment(0.032, mats.agedBrass, false);
  mid1.name = side < 0 ? 'Mid1Right' : 'Mid1Left';
  mid1.position.set(side * 0.017, -0.034, 0);
  palmGroup.add(mid1);

  const mid2 = makeRingLugSegment(0.025, mats.agedCopper, true);
  mid2.name = side < 0 ? 'Mid2Right' : 'Mid2Left';
  mid2.position.set(0, -0.038, 0);
  mid1.add(mid2);

  const deg = THREE.MathUtils.degToRad;
  const setPose = (pose: WattHandPose): void => {
    // Palmar curl toward inner -side*X / +Z; keep right/left mirror consistent
    const P: Record<
      WattHandPose,
      {
        tb: [number, number];
        tt: number;
        i1: [number, number];
        i2: number;
        m1: [number, number];
        m2: number;
      }
    > = {
      REST: { tb: [18, 42], tt: 24, i1: [13, 3], i2: 19, m1: [17, -3], m2: 23 },
      POINT: { tb: [32, 26], tt: 42, i1: [-4, 0], i2: 4, m1: [78, 0], m2: 88 },
      PINCH: { tb: [38, 22], tt: 48, i1: [52, -6], i2: 58, m1: [40, -8], m2: 48 },
      MIC_GRIP: { tb: [36, 32], tt: 55, i1: [62, 2], i2: 72, m1: [65, -2], m2: 75 },
      OPEN_PALM: { tb: [-5, 52], tt: 5, i1: [-8, 12], i2: 6, m1: [-8, -12], m2: 6 },
      FIST: { tb: [42, 18], tt: 68, i1: [82, -2], i2: 92, m1: [85, 0], m2: 95 },
    };
    const c = P[pose];
    thumbBase.rotation.set(deg(c.tb[0]), 0, side * deg(-c.tb[1]));
    thumbTip.rotation.set(deg(c.tt), 0, 0);
    index1.rotation.set(deg(c.i1[0]), 0, side * deg(-c.i1[1]));
    index2.rotation.set(deg(c.i2), 0, 0);
    mid1.rotation.set(deg(c.m1[0]), 0, side * deg(-c.m1[1]));
    mid2.rotation.set(deg(c.m2), 0, 0);
  };

  palmGroup.traverse((child) => {
    if (child.name.startsWith('_')) child.name = child.parent!.name + child.name;
  });
  setPose('REST');

  return { wristBone, thumbBase, thumbTip, index1, index2, mid1, mid2, setPose };
}

function buildBellowsArm(
  side: -1 | 1,
  mats: WattMaterials,
): {
  shoulder: THREE.Group;
  elbow: THREE.Group;
  hand: WattHandRig;
} {
  const shoulder = new THREE.Group();
  shoulder.name = side < 0 ? 'ShoulderRight' : 'ShoulderLeft';
  shoulder.position.set(side * 0.179, 0.888, 0);
  shoulder.rotation.z = side * 0.22;
  const sleeve = new THREE.Group();
  sleeve.name = 'RolledSleeve' + shoulder.name;
  sleeve.rotation.z = side * 0.277;
  shoulder.add(sleeve);
  detail(
    sleeve,
    'Cap',
    mats.oliveCanvas,
    loft(
      [
        [-0.162, 0.067, 0.067],
        [-0.14, 0.074, 0.071],
        [-0.102, 0.079, 0.082],
        [-0.088, 0.076, 0.082],
        [-0.074, 0.081, 0.083],
        [-0.04, 0.082, 0.088],
        [-0.009, 0.086, 0.09],
        [0.016, 0.082, 0.084, -side * 0.004],
        [0.036, 0.071, 0.075, -side * 0.008],
        [0.056, 0.05, 0.06, -side * 0.018],
        [0.065, 0.022, 0.028, -side * 0.028],
      ],
      1,
      0.023,
    ),
  );
  detail(
    sleeve,
    'Turnback',
    mats.oliveCanvas,
    loft(
      [
        [-0.17, 0.069, 0.067],
        [-0.167, 0.082, 0.082],
        [-0.16, 0.086, 0.086],
        [-0.115, 0.088, 0.09],
        [-0.11, 0.086, 0.087],
        [-0.108, 0.078, 0.077],
      ],
      1,
      0.018,
    ),
  );
  detail(sleeve, 'RolledEdge', mats.oliveCanvas, band(0.084, 0.003), 0, -0.116, 0);
  detail(
    sleeve,
    'Socket',
    mats.bellowsRubber,
    loft([
      [-0.182, 0.043, 0.043],
      [-0.175, 0.053, 0.053],
      [-0.16, 0.058, 0.058],
    ]),
  );
  const elbow = new THREE.Group();
  elbow.name = side < 0 ? 'ElbowRight' : 'ElbowLeft';
  elbow.position.set(side * 0.053, -0.248, 0.002);
  shoulder.add(elbow);
  // Spin a continuous rubber profile over each armature. The two runs terminate in an elbow ball.
  function bellows(ribs: number, length: number) {
    const rows: Section[] = [];
    for (let i = 0; i < ribs; i++) {
      for (const [f, r] of [
        [0, 0.026],
        [0.15, 0.032],
        [0.4, 0.034],
        [0.67, 0.0335],
        [0.87, 0.03],
      ])
        rows.push([((i + f) * length) / ribs - length, r, r]);
    }
    rows.push([0, 0.026, 0.026]);
    return loft(rows);
  }
  detail(shoulder, 'UpperHose', mats.bellowsRubber, bellows(5, 0.094), side * 0.053, -0.16, 0);
  detail(elbow, 'Swivel', mats.bellowsRubber, new THREE.SphereGeometry(0.032, 16, 12));
  detail(elbow, 'Forearm', mats.bellowsRubber, bellows(6, 0.112), 0, -0.007, 0);
  const hand = buildHandV2(side, mats);
  hand.wristBone.position.y = -0.126;
  elbow.add(hand.wristBone);
  return { shoulder, elbow, hand };
}

function buildLegAndSneaker(
  side: -1 | 1,
  mats: WattMaterials,
): {
  hip: THREE.Group;
  ankle: THREE.Group;
  toeRoll: THREE.Group;
} {
  const isRight = side < 0;
  const upperMat = isRight ? mats.sneakerOrange : mats.sneakerNavy;
  const hip = new THREE.Group();
  hip.name = isRight ? 'HipRight' : 'HipLeft';
  const angle = 0.164 * side;
  hip.position.set(0.099 * side, 0.438, 0);
  hip.rotation.z = angle;
  const inseam = (0.438 - 0.112) / Math.cos(angle);
  const trouser: Section[] = [
    [-0.208, 0.078, 0.078, 0, 0.009],
    [-0.187, 0.084, 0.085, 0, 0.012],
    [-0.161, 0.082, 0.09, 0, 0.014],
    [-0.151, 0.083, 0.094, 0, 0.015],
    [-0.141, 0.089, 0.099, 0, 0.016],
    [-0.128, 0.095, 0.106, -0.002 * side, 0.015],
    [-0.115, 0.096, 0.101, -0.003 * side, 0.013],
    [-0.106, 0.092, 0.105, -0.004 * side, 0.014],
    [-0.096, 0.1, 0.115, -0.005 * side, 0.013],
    [-0.079, 0.105, 0.118, -0.006 * side, 0.011],
    [-0.062, 0.103, 0.121, -0.009 * side, 0.008],
    [-0.021, 0.091, 0.107, -0.012 * side, 0.002],
    [0.01, 0.079, 0.093, -0.012 * side, 0],
  ];
  // Shorten the stacked fabric at the calf to reveal the corrugated ankles.
  for (const row of trouser) row[0] *= 0.91;
  detail(hip, 'BunchedDenim', mats.indigoDenim, loft(trouser, 0.92, 0.033));
  detail(
    hip,
    'Outseam',
    mats.indigoDenim,
    cord(
      trouser.map(([y, rx, , x = 0, z = 0]) => [x + side * rx, y, z]),
      0.0031,
      32,
    ),
  );
  const lining = mats.indigoDenim.clone();
  lining.color.multiply(new THREE.Color().setRGB(2.9, 2.28, 1.78));
  detail(
    hip,
    'TurnedCuff',
    lining,
    loft(
      [
        [-0.198, 0.08, 0.079],
        [-0.195, 0.091, 0.092],
        [-0.19, 0.096, 0.094],
        [-0.146, 0.097, 0.093],
        [-0.137, 0.092, 0.089],
        [-0.135, 0.085, 0.084],
      ],
      0.91,
      0.016,
    ),
    0,
    0,
    0.012,
  );

  detail(
    hip,
    'Binding',
    mats.indigoDenim,
    cord(
      [
        [0.092 * side, -0.196, 0.04],
        [0.094 * side, -0.169, 0.041],
        [0.093 * side, -0.137, 0.042],
      ],
      0.004,
    ),
  );
  const shin: Section[] = [];
  for (let i = 0; i < 8; i++) {
    const base = -0.294 + i * 0.017;
    shin.push(
      [base, 0.032, 0.032],
      [base + 0.004, 0.037, 0.037],
      [base + 0.01, 0.038, 0.038],
      [base + 0.015, 0.034, 0.034],
    );
  }
  detail(hip, 'AnkleHose', mats.bellowsRubber, loft(shin));
  const ankle = new THREE.Group();
  ankle.name = isRight ? 'AnkleRight' : 'AnkleLeft';
  ankle.position.set(0, -inseam, 0);
  ankle.rotation.z = -angle;
  hip.add(ankle);

  const yaw = new THREE.Group();
  yaw.name = ankle.name + '_Last';
  yaw.rotation.y = side * (isRight ? 0.18 : 0.215);
  ankle.add(yaw);
  // Rotate about the contact patch at the end of the sole. Positive roll lifts the heel.
  const toeRoll = new THREE.Group();
  toeRoll.name = isRight ? 'ToeRollRight' : 'ToeRollLeft';
  toeRoll.position.set(0, -0.112, 0.19);
  yaw.add(toeRoll);
  const shoe = new THREE.Group();
  shoe.name = isRight ? 'OrangeHighTop' : 'NavyHighTop';
  shoe.position.set(0, 0, -0.19);
  shoe.scale.set(0.91, 1.075, 1);
  toeRoll.add(shoe);
  const rubber = mats.sneakerSole;
  detail(
    shoe,
    'Foxing',
    rubber,
    loft(
      [
        [0, 0.084, 0.144, 0, 0.046],
        [0.004, 0.09, 0.151, 0, 0.046],
        [0.008, 0.092, 0.154, 0, 0.046],
        [0.034, 0.092, 0.156, 0, 0.046],
        [0.041, 0.09, 0.155, 0, 0.046],
        [0.044, 0.084, 0.151, 0, 0.046],
      ],
      0.646,
    ),
  );
  detail(
    shoe,
    'RubberStripe',
    mats.bellowsRubber,
    loft(
      [
        [0.014, 0.0925, 0.155, 0, 0.046],
        [0.018, 0.0927, 0.1555, 0, 0.046],
      ],
      0.646,
    ),
  );
  detail(
    shoe,
    'Canvas',
    upperMat,
    loft(
      [
        [0.036, 0.087, 0.151, 0, 0.046],
        [0.048, 0.088, 0.15, 0, 0.046],
        [0.067, 0.086, 0.143, 0, 0.043],
        [0.081, 0.083, 0.129, 0, 0.037],
        [0.092, 0.081, 0.112, 0, 0.022],
        [0.106, 0.077, 0.096, 0, 0.009],
        [0.131, 0.075, 0.079, 0, -0.006],
        [0.155, 0.072, 0.073, 0, -0.009],
        [0.173, 0.074, 0.074, 0, -0.012],
        [0.178, 0.069, 0.07, 0, -0.012],
      ],
      0.82,
    ),
  );
  detail(
    shoe,
    'Bumper',
    rubber,
    loft(
      [
        [0.019, 0.084, 0.056, 0, 0.149],
        [0.026, 0.088, 0.058, 0, 0.148],
        [0.044, 0.088, 0.059, 0, 0.148],
        [0.056, 0.085, 0.057, 0, 0.146],
        [0.071, 0.079, 0.056, 0, 0.141],
        [0.082, 0.067, 0.053, 0, 0.132],
        [0.089, 0.052, 0.044, 0, 0.128],
        [0.092, 0.036, 0.029, 0, 0.126],
      ],
      0.77,
    ),
  );
  detail(
    shoe,
    'ToePiping',
    rubber,
    cord(
      [
        [-0.088, 0.041, 0.101],
        [-0.076, 0.068, 0.102],
        [-0.045, 0.087, 0.108],
        [0, 0.093, 0.107],
        [0.045, 0.087, 0.108],
        [0.076, 0.068, 0.102],
        [0.088, 0.041, 0.101],
      ],
      0.0026,
      28,
    ),
  );
  detail(
    shoe,
    'Backstay',
    upperMat,
    new RoundedBoxGeometry(0.038, 0.107, 0.011, 3, 0.005),
    0,
    0.096,
    -0.09,
  ).rotation.x = 0.17;
  detail(shoe, 'CollarRoll', upperMat, band(0.072, 0.005), 0, 0.172, -0.012);
  detail(
    shoe,
    'AnkleRecess',
    mats.bellowsRubber,
    new THREE.CylinderGeometry(0.058, 0.059, 0.006, 28),
    0,
    0.176,
    -0.012,
  );
  const eyelets: THREE.BufferGeometry[] = [];
  const laces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const y = 0.089 + 0.018 * i,
      z = 0.109 - i * 0.017;
    for (const h of [-1, 1]) {
      eyelets.push(
        new THREE.TorusGeometry(0.0075, 0.002, 6, 16)
          .rotateX(-0.67)
          .rotateY(0.29 * h)
          .translate(h * 0.039, y, z),
      );
      const lift = h === side ? 0.007 : 0.002;
      laces.push(
        cord(
          [
            [-0.039 * h, y, z],
            [-0.026 * h, y + 0.006, z + 0.003],
            [0.002 * h, y + 0.01 + lift, z + 0.003 + lift],
            [0.028 * h, y + 0.014, z - 0.004],
            [0.039 * h, y + 0.014, z - 0.015],
          ],
          0.0036,
          12,
        ),
      );
    }
  }
  detail(shoe, 'Eyelets', mats.agedBrass, mergeGeometries(eyelets));
  detail(shoe, 'FlatLaces', rubber, mergeGeometries(laces));
  for (const h of [-1, 1]) {
    detail(
      shoe,
      'Tie' + h,
      rubber,
      cord(
        [
          [0, 0.131, 0.082],
          [0.032 * h, 0.144, 0.077],
          [0.057 * h, 0.131, 0.07],
          [0.039 * h, 0.12, 0.082],
          [0, 0.125, 0.088],
        ],
        0.004,
        19,
      ),
    );
    detail(
      shoe,
      'Aglet' + h,
      rubber,
      cord(
        [
          [0, 0.128, 0.084],
          [0.041 * h, 0.122, 0.088],
          [0.064 * h, 0.1, 0.093],
          [0.075 * h, 0.082, 0.074],
        ],
        0.0037,
      ),
    );
    detail(
      shoe,
      'QuarterSeam' + h,
      rubber,
      cord(
        [
          [0.087 * h, 0.042, 0.073],
          [0.084 * h, 0.064, 0.07],
          [0.071 * h, 0.082, 0.077],
          [0.057 * h, 0.117, 0.058],
        ],
        0.0017,
      ),
    );
  }
  detail(shoe, 'Knot', rubber, new THREE.SphereGeometry(0.009, 12, 8), 0, 0.126, 0.085);
  detail(shoe, 'Tongue', upperMat, new RoundedBoxGeometry(0.068, 0.096, 0.016, 3, 0.006), 0, 0.14, 0.065).rotation.x =
    -0.32;
  for (const h of [-1, 1]) {
    const eye = detail(
      shoe,
      'AnkleEyelet' + h,
      mats.agedBrass,
      new THREE.TorusGeometry(0.0058, 0.0016, 6, 14),
      0.047 * h,
      0.15,
      0.052,
    );
    eye.rotation.y = h * 0.57;
    detail(
      shoe,
      'StitchedEyestay' + h,
      rubber,
      cord(
        [
          [0.077 * h, 0.048, 0.093],
          [0.067 * h, 0.089, 0.073],
          [0.059 * h, 0.126, 0.046],
          [0.057 * h, 0.151, 0.038],
          [0.053 * h, 0.163, 0.037],
        ],
        0.0013,
      ),
    );
  }
  return { hip, ankle, toeRoll };
}
/**
 * Builds Part 2 ONLY: Rolled olive canvas cuffs, corrugated rubber bellows arms,
 * Hand V2 (3-digit crimped brass/copper ring-lug & Bakelite knuckle hands),
 * wide A-stance indigo selvedge denim trousers, and mismatched sneakers (R #D15B2E / L #2C3B55).
 */
export function buildWattLimbsHandsAndShoes(mats: WattMaterials): WattLimbsRig {
  const limbsGroup = new THREE.Group();
  limbsGroup.name = 'LimbsHandsAndShoesGroup';

  const pelvis = detail(
    limbsGroup,
    'DenimPelvis',
    mats.indigoDenim,
    loft(
      [
        [0.302, 0.1, 0.075, 0, -0.005],
        [0.31, 0.14, 0.102],
        [0.332, 0.188, 0.129],
        [0.352, 0.207, 0.136],
        [0.411, 0.202, 0.128],
        [0.47, 0.19, 0.118],
        [0.493, 0.183, 0.115],
      ],
      0.78,
      0.014,
    ),
  );
  pelvis.name = 'DenimPelvis';
  detail(
    limbsGroup,
    'Fly',
    mats.indigoDenim,
    cord(
      [
        [-0.018, 0.462, 0.119],
        [-0.021, 0.373, 0.133],
        [-0.018, 0.337, 0.13],
        [-0.011, 0.306, 0.088],
      ],
      0.005,
    ),
  );
  detail(
    limbsGroup,
    'FlyStitch',
    mats.leatherBelt,
    cord(
      [
        [0.027, 0.463, 0.12],
        [0.028, 0.377, 0.135],
        [0.026, 0.343, 0.138],
        [0.008, 0.33, 0.13],
        [-0.014, 0.328, 0.126],
      ],
      0.0018,
    ),
  );
  const topstitch = mats.leatherBelt.clone();
  topstitch.color.set(0xb48a59);
  for (const side of [-1, 1]) {
    // Keep the diagonal pocket opening seated on the hip even under the belt loops.
    const pocket = [
      [0.107 * side, 0.466, 0.108],
      [0.114 * side, 0.443, 0.11],
      [0.128 * side, 0.428, 0.111],
      [0.151 * side, 0.417, 0.104],
      [0.173 * side, 0.414, 0.081],
      [0.193 * side, 0.414, 0.045],
    ];
    detail(limbsGroup, 'PocketOpening' + side, mats.indigoDenim, cord(pocket, 0.006));
    detail(
      limbsGroup,
      'PocketTopstitch' + side,
      topstitch,
      cord(
        pocket.map(([x, y, z]) => [x, y - 0.004, z + 0.004]),
        0.0016,
      ),
    );
    const patch = detail(
      limbsGroup,
      'RearPocket' + side,
      mats.indigoDenim,
      new RoundedBoxGeometry(0.11, 0.101, 0.014, 3, 0.006),
      0.106 * side,
      0.37,
      -0.119,
    );
    patch.rotation.y = -0.27 * side;
    patch.rotation.z = -0.116 * side;
    detail(
      limbsGroup,
      'PocketSeam' + side,
      topstitch,
      cord(
        [
          [0.061 * side, 0.415, -0.141],
          [0.064 * side, 0.336, -0.139],
          [0.115 * side, 0.328, -0.129],
          [0.152 * side, 0.34, -0.114],
          [0.15 * side, 0.401, -0.116],
        ],
        0.0017,
      ),
    );
  }
  const rightArm = buildBellowsArm(-1, mats);
  const leftArm = buildBellowsArm(1, mats);
  limbsGroup.add(rightArm.shoulder, leftArm.shoulder);

  const rightLeg = buildLegAndSneaker(-1, mats);
  const leftLeg = buildLegAndSneaker(1, mats);
  limbsGroup.add(rightLeg.hip, leftLeg.hip);

  return {
    limbsGroup,
    shoulderRight: rightArm.shoulder,
    shoulderLeft: leftArm.shoulder,
    elbowRight: rightArm.elbow,
    elbowLeft: leftArm.elbow,
    handRight: rightArm.hand,
    handLeft: leftArm.hand,
    hipRight: rightLeg.hip,
    hipLeft: leftLeg.hip,
    ankleRight: rightLeg.ankle,
    ankleLeft: leftLeg.ankle,
    toeRollRight: rightLeg.toeRoll,
    toeRollLeft: leftLeg.toeRoll,
  };
}
