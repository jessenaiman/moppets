/**
 * `img2threejs` + `gflow` Procedural Three.js Models for Winter Farm School:
 *  1. `createWinterFiddleSetModel` (`winter-fiddle` · `0.59m` / `59 DU`):
 *     24 individually named, clickable, luthier-explodable parts with planar UV projection
 *     from de-lit `gflow` spruce soundboard (`fiddle-spruce-top.webp`) & flamed tiger-maple
 *     back (`fiddle-maple-back.webp`), semantic `explodeOffset` vectors, `sculptRuntime` sockets,
 *     and 4 embedded animation clips (`bowing-reel`, `idle`, `pizzicato`, `luthier-blowout`).
 *  2. `createPorchGuitarModel` (`porch-guitar` · `1.02m` / `102 DU`):
 *     18 clickable, explodable dreadnought guitar parts with projected `guitar-spruce-top.webp`
 *     & `guitar-mahogany-back.webp` + `strum-groove` & `idle` clips.
 *  3. `createWinterSchoolPropKitModel` (`farm-prop-kit` · `1.20m` / `120 DU`):
 *     Meter-calibrated Winter Farm School porch prop ensemble combining 3D cedar carpentry
 *     with soft-alpha-matted, edge-decontaminated `gflow` prop plates (`music-stand.webp` 1.10m,
 *     `chalkboard-easel.webp` 1.20m, `cocoa-tray.webp` 0.32m, `school-bell.webp` 0.28m).
 */
import * as THREE from "three";
import type { ProceduralModelOptions, ProceduralModelRuntime } from "../click/createClickModel.ts";

const PROP_TEX_CACHE = new Map<string, THREE.Texture>();

function loadPropTex(url: string): THREE.Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const cached = PROP_TEX_CACHE.get(url);
  if (cached) return cached;
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  PROP_TEX_CACHE.set(url, tex);
  return tex;
}

/** Normalize XY planar UVs of an `ExtrudeGeometry` to `[0..1] x [0..1]` so `gflow` de-lit plates project 1:1. */
function normalizePlanarExtrudeUVs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const minX = bb.min.x;
  const minY = bb.min.y;
  const spanX = Math.max(1e-5, bb.max.x - minX);
  const spanY = Math.max(1e-5, bb.max.y - minY);
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) - minX) / spanX;
      const v = (pos.getY(i) - minY) / spanY;
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

export function makeBoutBodyShape(upperW: number, waistW: number, lowerW: number, length: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = length * 0.5;
  s.moveTo(0, -h);
  s.bezierCurveTo(lowerW * 0.88, -h, lowerW * 1.02, -h * 0.52, waistW, -h * 0.06);
  s.bezierCurveTo(waistW * 0.82, h * 0.08, upperW * 1.02, h * 0.38, upperW * 0.84, h * 0.8);
  s.bezierCurveTo(upperW * 0.56, h, 0.08, h, 0, h);
  s.bezierCurveTo(-0.08, h, -upperW * 0.56, h, -upperW * 0.84, h * 0.8);
  s.bezierCurveTo(-upperW * 1.02, h * 0.38, -waistW * 0.82, h * 0.08, -waistW, -h * 0.06);
  s.bezierCurveTo(-lowerW * 1.02, -h * 0.52, -lowerW * 0.88, -h, 0, -h);
  return s;
}

function tagPart(
  mesh: THREE.Mesh,
  name: string,
  explodeVec: readonly [number, number, number],
  runtime: ProceduralModelRuntime,
  options?: ProceduralModelOptions,
): THREE.Mesh {
  mesh.name = name;
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  mesh.userData.explodeOffset = new THREE.Vector3(explodeVec[0], explodeVec[1], explodeVec[2]);
  runtime.meshes[name] = mesh;
  runtime.nodes[name] = mesh;
  return mesh;
}

export function createWinterFiddleParts(options?: ProceduralModelOptions): {
  readonly root: THREE.Group;
  readonly fiddleAssembly: THREE.Group;
  readonly bowAssembly: THREE.Group;
  readonly runtime: ProceduralModelRuntime;
} {
  const root = new THREE.Group();
  root.name = "WinterFarmSpruceFiddleSet";

  const runtime: ProceduralModelRuntime = {
    nodes: {},
    meshes: {},
    sockets: {},
    colliders: {
      soundbox: { type: "box", size: [0.21, 0.355, 0.042] },
      neck: { type: "capsule", radius: 0.016, length: 0.23 },
    },
    destructionGroups: {},
  };

  const spruceTex = loadPropTex("/cast/sets/winter-farm/props/fiddle-spruce-top.webp");
  const mapleTex = loadPropTex("/cast/sets/winter-farm/props/fiddle-maple-back.webp");

  const spruceTopMat = new THREE.MeshPhysicalMaterial({
    name: "Carved_Sitka_Spruce_Varnish",
    ...(spruceTex ? { map: spruceTex } : {}),
    color: spruceTex ? "#ffffff" : "#e5b578",
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
    wireframe: Boolean(options?.wireframe),
  });
  const mapleBackMat = new THREE.MeshPhysicalMaterial({
    name: "Flamed_Tiger_Maple_Varnish",
    ...(mapleTex ? { map: mapleTex } : {}),
    color: mapleTex ? "#ffffff" : "#a65322",
    roughness: 0.36,
    metalness: 0.03,
    clearcoat: 0.62,
    clearcoatRoughness: 0.22,
    wireframe: Boolean(options?.wireframe),
  });
  const mapleRibMat = new THREE.MeshPhysicalMaterial({
    name: "Seasoned_Maple_Wood",
    color: "#9e4d1e",
    roughness: 0.42,
    metalness: 0.03,
    clearcoat: 0.48,
    clearcoatRoughness: 0.28,
    wireframe: Boolean(options?.wireframe),
  });
  const unvarnishedMapleMat = new THREE.MeshStandardMaterial({
    name: "Hand_Carved_Raw_Maple",
    color: "#dfb98b",
    roughness: 0.68,
    metalness: 0.01,
    wireframe: Boolean(options?.wireframe),
  });
  const ebonyMat = new THREE.MeshStandardMaterial({
    name: "Polished_Gaboon_Ebony",
    color: "#1b1817",
    roughness: 0.38,
    metalness: 0.08,
    wireframe: Boolean(options?.wireframe),
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: "Turned_Luthier_Brass",
    color: "#e6b94c",
    roughness: 0.26,
    metalness: 0.82,
    wireframe: Boolean(options?.wireframe),
  });
  const hollyRedMat = new THREE.MeshStandardMaterial({
    name: "Holly_Berry_Inlay",
    color: "#d9362e",
    roughness: 0.32,
    metalness: 0.1,
    wireframe: Boolean(options?.wireframe),
  });
  const stringMat = new THREE.MeshStandardMaterial({
    name: "Spun_Silver_Steel_String",
    color: "#f4f1ea",
    roughness: 0.2,
    metalness: 0.86,
    wireframe: Boolean(options?.wireframe),
  });
  const pernambucoMat = new THREE.MeshPhysicalMaterial({
    name: "Pernambuco_Bow_Wood",
    color: "#7e3114",
    roughness: 0.34,
    clearcoat: 0.5,
    wireframe: Boolean(options?.wireframe),
  });
  const horsehairMat = new THREE.MeshStandardMaterial({
    name: "Unbleached_Horsehair_Ribbon",
    color: "#faf6ec",
    roughness: 0.74,
    metalness: 0.0,
    wireframe: Boolean(options?.wireframe),
  });

  // Canonical 4/4 Violin scale: total length = 0.59m (`y in [0, 0.59]`)
  const fiddleAssembly = new THREE.Group();
  fiddleAssembly.name = "Fiddle_Assembly";
  runtime.nodes.Fiddle_Assembly = fiddleAssembly;

  const bodyCenterY = 0.195;
  const bodyShape = makeBoutBodyShape(0.084, 0.055, 0.104, 0.355);

  // 1. Separate Top Plate, Rib Garland, and Back Plate so `Explode` produces a true 3-layer luthier blowout!
  const topPlateGeo = normalizePlanarExtrudeUVs(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.005,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.003,
      bevelThickness: 0.003,
    }),
  );
  const topPlate = tagPart(
    new THREE.Mesh(topPlateGeo, spruceTopMat),
    "Carved_Spruce_Soundboard",
    [0, 0, 0.16],
    runtime,
    options,
  );
  topPlate.position.set(0, bodyCenterY, 0.015);

  const backPlateGeo = normalizePlanarExtrudeUVs(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.005,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.003,
      bevelThickness: 0.003,
    }),
  );
  const backPlate = tagPart(
    new THREE.Mesh(backPlateGeo, mapleBackMat),
    "Flamed_Tiger_Maple_Back_Plate",
    [0, 0, -0.16],
    runtime,
    options,
  );
  backPlate.position.set(0, bodyCenterY, -0.02);

  const ribOuter = makeBoutBodyShape(0.082, 0.053, 0.102, 0.35);
  const ribHole = makeBoutBodyShape(0.076, 0.047, 0.096, 0.338);
  ribOuter.holes.push(ribHole);
  const ribGeo = new THREE.ExtrudeGeometry(ribOuter, { depth: 0.03, bevelEnabled: false });
  const ribs = tagPart(
    new THREE.Mesh(ribGeo, mapleRibMat),
    "Maple_C_Bout_Rib_Garland",
    [-0.14, 0, -0.03],
    runtime,
    options,
  );
  ribs.position.set(0, bodyCenterY, -0.015);

  // Interior luthier bass bar & spruce soundpost (visible when exploded!)
  const bassBar = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.25, 0.009), unvarnishedMapleMat),
    "Interior_Spruce_Bass_Bar",
    [-0.08, 0, 0.08],
    runtime,
    options,
  );
  bassBar.position.set(-0.018, bodyCenterY + 0.01, 0.008);

  const soundpost = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.03, 10), unvarnishedMapleMat),
    "Interior_Spruce_Soundpost",
    [0.08, 0, 0.06],
    runtime,
    options,
  );
  soundpost.rotation.x = Math.PI * 0.5;
  soundpost.position.set(0.018, bodyCenterY - 0.018, 0);

  // Neck, Pegbox, Carved Scroll & 4 Ebony Tuning Pegs
  const neck = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.155, 0.018), unvarnishedMapleMat),
    "Hand_Carved_Maple_Neck",
    [0, 0.14, -0.04],
    runtime,
    options,
  );
  neck.position.set(0, 0.445, 0.004);

  const pegbox = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.068, 0.022), mapleRibMat),
    "Hollowed_Maple_Pegbox",
    [0, 0.19, -0.03],
    runtime,
    options,
  );
  pegbox.position.set(0, 0.545, 0.004);

  const scrollVolute = tagPart(
    new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0075, 12, 24), mapleRibMat),
    "Carved_Scroll_Volute",
    [0, 0.24, 0.0],
    runtime,
    options,
  );
  scrollVolute.rotation.y = Math.PI * 0.5;
  scrollVolute.position.set(0, 0.585, 0.01);

  const pegSpecs = [
    ["Ebony_Tuning_Peg_G", -1, 0.528],
    ["Ebony_Tuning_Peg_D", -1, 0.556],
    ["Ebony_Tuning_Peg_A", 1, 0.542],
    ["Ebony_Tuning_Peg_E", 1, 0.568],
  ] as const;
  for (const [pName, side, py] of pegSpecs) {
    const pegGeo = new THREE.CylinderGeometry(0.0035, 0.0028, 0.042, 10);
    pegGeo.rotateZ(Math.PI * 0.5);
    const peg = tagPart(
      new THREE.Mesh(pegGeo, ebonyMat),
      pName,
      [side * 0.12, 0.19, 0],
      runtime,
      options,
    );
    peg.position.set(side * 0.019, py, 0.004);
    fiddleAssembly.add(peg);
  }

  // Tapered Ebony Fingerboard + Ivory Nut + Carved Maple Bridge + Holly-Inlaid Tailpiece + Chinrest
  const fingerboard = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.27, 0.007), ebonyMat),
    "Tapered_Ebony_Fingerboard",
    [0, 0.08, 0.22],
    runtime,
    options,
  );
  fingerboard.position.set(0, 0.382, 0.023);

  const stringNut = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.005, 0.006), horsehairMat),
    "Ebony_String_Nut",
    [0, 0.15, 0.22],
    runtime,
    options,
  );
  stringNut.position.set(0, 0.515, 0.025);

  const bridge = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.006, 0.028), unvarnishedMapleMat),
    "Carved_Maple_Bridge",
    [0, -0.02, 0.26],
    runtime,
    options,
  );
  bridge.position.set(0, 0.176, 0.031);

  const tailpiece = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.008, 0.112, 12), ebonyMat),
    "Holly_Inlaid_Ebony_Tailpiece",
    [0, -0.1, 0.24],
    runtime,
    options,
  );
  tailpiece.scale.set(1, 1, 0.35);
  tailpiece.position.set(0, 0.088, 0.026);

  const hollyInlay = tagPart(
    new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 8), hollyRedMat),
    "Holly_Berry_Tailpiece_Inlay",
    [0, -0.1, 0.29],
    runtime,
    options,
  );
  hollyInlay.position.set(0, 0.112, 0.031);

  const fineTuners = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.008, 0.008), brassMat),
    "Brass_Fine_Tuners",
    [0, -0.07, 0.28],
    runtime,
    options,
  );
  fineTuners.position.set(0, 0.138, 0.029);

  const chinrest = tagPart(
    new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), ebonyMat),
    "Contoured_Ebony_Chinrest",
    [-0.12, -0.12, 0.22],
    runtime,
    options,
  );
  chinrest.scale.set(1.22, 0.78, 0.28);
  chinrest.position.set(-0.046, 0.056, 0.028);

  const endbutton = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.004, 0.016, 10), ebonyMat),
    "Ebony_Endbutton",
    [0, -0.16, 0],
    runtime,
    options,
  );
  endbutton.position.set(0, 0.01, 0);

  const stringNames = ["Violin_String_G", "Violin_String_D", "Violin_String_A", "Violin_String_E"] as const;
  const stringXs = [-0.0105, -0.0035, 0.0035, 0.0105] as const;
  for (let i = 0; i < 4; i++) {
    const str = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.375, 6), stringMat),
      stringNames[i]!,
      [stringXs[i]! * 2.5, 0.04, 0.31],
      runtime,
      options,
    );
    str.position.set(stringXs[i]!, 0.33, 0.038);
    fiddleAssembly.add(str);
  }

  fiddleAssembly.add(
    topPlate,
    backPlate,
    ribs,
    bassBar,
    soundpost,
    neck,
    pegbox,
    scrollVolute,
    fingerboard,
    stringNut,
    bridge,
    tailpiece,
    hollyInlay,
    fineTuners,
    chinrest,
    endbutton,
  );

  // 2. Pernambuco Bow + Ebony Frog + Silver Winding + Horsehair Ribbon (`0.58m` scaled companion)
  const bowAssembly = new THREE.Group();
  bowAssembly.name = "Pernambuco_Bow_Assembly";
  runtime.nodes.Pernambuco_Bow_Assembly = bowAssembly;

  const bowStick = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0046, 0.56, 10), pernambucoMat),
    "Pernambuco_Bow_Stick",
    [0.22, 0.02, 0.06],
    runtime,
    options,
  );
  bowStick.position.set(0, 0.285, 0);

  const bowFrog = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.042, 0.013), ebonyMat),
    "Ebony_Bow_Frog_Pearl_Eye",
    [0.26, -0.08, 0.1],
    runtime,
    options,
  );
  bowFrog.position.set(-0.009, 0.038, 0);

  const bowScrew = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.02, 10), brassMat),
    "Brass_Bow_Tension_Screw",
    [0.24, -0.14, 0.08],
    runtime,
    options,
  );
  bowScrew.position.set(0, 0.006, 0);

  const bowHair = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.525, 0.007), horsehairMat),
    "White_Horsehair_Ribbon",
    [0.18, 0.02, 0.12],
    runtime,
    options,
  );
  bowHair.position.set(-0.015, 0.285, 0);

  bowAssembly.add(bowStick, bowFrog, bowScrew, bowHair);

  // Sockets (`img2threejs` `action_rigging.md` contract)
  const addSocket = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const s = new THREE.Object3D();
    s.name = name;
    s.position.set(x, y, z);
    parent.add(s);
    runtime.sockets[name] = s;
  };
  addSocket("chin_rest_socket", fiddleAssembly, -0.046, 0.056, 0.03);
  addSocket("neck_grip_socket", fiddleAssembly, 0, 0.45, 0.01);
  addSocket("bridge_bow_socket", fiddleAssembly, 0, 0.205, 0.044);
  addSocket("scroll_tip_socket", fiddleAssembly, 0, 0.59, 0.01);
  addSocket("bow_frog_grip_socket", bowAssembly, 0, 0.038, 0);

  root.add(fiddleAssembly, bowAssembly);
  root.userData.sculptRuntime = runtime;
  root.userData.canonicalMeters = 0.59;
  return { root, fiddleAssembly, bowAssembly, runtime };
}

/** Standalone Inspector model (`?inspector=winter-fiddle&source=procedural`) with 4 Motion Library clips. */
export function createWinterFiddleSetModel(options?: ProceduralModelOptions): THREE.Group {
  const { root, fiddleAssembly, bowAssembly } = createWinterFiddleParts(options);

  // Rest upright display layout matching the 0° turnaround + side bow (`0.59m` height)
  fiddleAssembly.position.set(-0.04, 0, 0);
  bowAssembly.position.set(0.145, 0.01, 0.015);

  const qId = new THREE.Quaternion();
  const qFiddleTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0.12, -0.14));
  const qFiddleTilt2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.04, -0.1, -0.1));
  const qBowHorizontal = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.05, Math.PI * 0.48));

  const idleClip = new THREE.AnimationClip("idle", 3.2, [
    new THREE.VectorKeyframeTrack(
      "Fiddle_Assembly.position",
      [0, 1.6, 3.2],
      [-0.04, 0, 0, -0.04, 0.008, 0, -0.04, 0, 0],
    ),
    new THREE.VectorKeyframeTrack(
      "Pernambuco_Bow_Assembly.position",
      [0, 1.6, 3.2],
      [0.145, 0.01, 0.015, 0.145, 0.018, 0.015, 0.145, 0.01, 0.015],
    ),
    new THREE.QuaternionKeyframeTrack(
      "Pernambuco_Bow_Assembly.quaternion",
      [0, 3.2],
      [...qId.toArray(), ...qId.toArray()],
    ),
  ]);

  // Bowing reel clip: bow crosses strings at 90° and saws briskly across the bridge!
  const bowingClip = new THREE.AnimationClip("bowing-reel", 2.4, [
    new THREE.QuaternionKeyframeTrack(
      "Fiddle_Assembly.quaternion",
      [0, 0.6, 1.2, 1.8, 2.4],
      [
        ...qFiddleTilt.toArray(),
        ...qFiddleTilt2.toArray(),
        ...qFiddleTilt.toArray(),
        ...qFiddleTilt2.toArray(),
        ...qFiddleTilt.toArray(),
      ],
    ),
    new THREE.QuaternionKeyframeTrack(
      "Pernambuco_Bow_Assembly.quaternion",
      [0, 2.4],
      [...qBowHorizontal.toArray(), ...qBowHorizontal.toArray()],
    ),
    new THREE.VectorKeyframeTrack(
      "Pernambuco_Bow_Assembly.position",
      [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4],
      [
        0.16, 0.215, 0.052,
        -0.12, 0.205, 0.052,
        0.16, 0.215, 0.052,
        -0.12, 0.205, 0.052,
        0.16, 0.215, 0.052,
        -0.12, 0.205, 0.052,
        0.16, 0.215, 0.052,
        -0.12, 0.205, 0.052,
        0.16, 0.215, 0.052,
      ],
    ),
  ]);

  const turnClip = new THREE.AnimationClip("turnaround-360", 6.0, [
    new THREE.QuaternionKeyframeTrack(
      "Fiddle_Assembly.quaternion",
      [0, 1.5, 3.0, 4.5, 6.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 1.5, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0)).toArray(),
      ],
    ),
  ]);

  root.animations = [bowingClip, idleClip, turnClip];
  return root;
}

export function createPorchGuitarParts(options?: ProceduralModelOptions): {
  readonly root: THREE.Group;
  readonly guitarAssembly: THREE.Group;
  readonly runtime: ProceduralModelRuntime;
} {
  const root = new THREE.Group();
  root.name = "WinterPorchDreadnoughtGuitar";

  const runtime: ProceduralModelRuntime = {
    nodes: {},
    meshes: {},
    sockets: {},
    colliders: { body: { type: "box", size: [0.39, 0.5, 0.11] } },
    destructionGroups: {},
  };

  const topTex = loadPropTex("/cast/sets/winter-farm/props/guitar-spruce-top.webp");
  const backTex = loadPropTex("/cast/sets/winter-farm/props/guitar-mahogany-back.webp");

  const spruceMat = new THREE.MeshPhysicalMaterial({
    name: "Honey_Spruce_Soundboard",
    ...(topTex ? { map: topTex } : {}),
    color: topTex ? "#ffffff" : "#df9f4c",
    roughness: 0.36,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
    wireframe: Boolean(options?.wireframe),
  });
  const mahoganyMat = new THREE.MeshPhysicalMaterial({
    name: "Ribbon_Mahogany_Wood",
    ...(backTex ? { map: backTex } : {}),
    color: backTex ? "#ffffff" : "#6c2e18",
    roughness: 0.4,
    clearcoat: 0.5,
    wireframe: Boolean(options?.wireframe),
  });
  const mahoganyRibMat = new THREE.MeshPhysicalMaterial({
    name: "Mahogany_Rib_Sides",
    color: "#6a2d17",
    roughness: 0.42,
    clearcoat: 0.45,
    wireframe: Boolean(options?.wireframe),
  });
  const rosewoodMat = new THREE.MeshStandardMaterial({
    name: "East_Indian_Rosewood",
    color: "#2b1b15",
    roughness: 0.44,
    wireframe: Boolean(options?.wireframe),
  });
  const tortoiseMat = new THREE.MeshPhysicalMaterial({
    name: "Tortoiseshell_Celluloid",
    color: "#521c10",
    roughness: 0.24,
    clearcoat: 0.72,
    wireframe: Boolean(options?.wireframe),
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: "Aged_Porch_Brass",
    color: "#dfae48",
    roughness: 0.28,
    metalness: 0.82,
    wireframe: Boolean(options?.wireframe),
  });
  const stringMat = new THREE.MeshStandardMaterial({
    name: "Phosphor_Bronze_String",
    color: "#f0d9a8",
    roughness: 0.24,
    metalness: 0.85,
    wireframe: Boolean(options?.wireframe),
  });

  const guitarAssembly = new THREE.Group();
  guitarAssembly.name = "Guitar_Assembly";
  const bodyCenterY = 0.26;
  const gShape = makeBoutBodyShape(0.145, 0.118, 0.195, 0.505);

  const gTopGeo = normalizePlanarExtrudeUVs(
    new THREE.ExtrudeGeometry(gShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.004,
      bevelThickness: 0.004,
    }),
  );
  const gTop = tagPart(
    new THREE.Mesh(gTopGeo, spruceMat),
    "Honey_Spruce_Top_Plate",
    [0, 0, 0.22],
    runtime,
    options,
  );
  gTop.position.set(0, bodyCenterY, 0.048);

  const gBackGeo = normalizePlanarExtrudeUVs(
    new THREE.ExtrudeGeometry(gShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.004,
      bevelThickness: 0.004,
    }),
  );
  const gBack = tagPart(
    new THREE.Mesh(gBackGeo, mahoganyMat),
    "Mahogany_Back_Plate",
    [0, 0, -0.22],
    runtime,
    options,
  );
  gBack.position.set(0, bodyCenterY, -0.054);

  const gRibOuter = makeBoutBodyShape(0.143, 0.116, 0.193, 0.5);
  const gRibHole = makeBoutBodyShape(0.135, 0.108, 0.185, 0.486);
  gRibOuter.holes.push(gRibHole);
  const gRibs = tagPart(
    new THREE.Mesh(new THREE.ExtrudeGeometry(gRibOuter, { depth: 0.098, bevelEnabled: false }), mahoganyRibMat),
    "Mahogany_Dreadnought_Ribs",
    [-0.22, 0, -0.04],
    runtime,
    options,
  );
  gRibs.position.set(0, bodyCenterY, -0.049);

  const soundHole = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 28), rosewoodMat),
    "Acoustic_Soundhole_Cavity",
    [0, 0.02, 0.26],
    runtime,
    options,
  );
  soundHole.rotation.x = Math.PI * 0.5;
  soundHole.position.set(0, bodyCenterY + 0.065, 0.053);

  const rosette = tagPart(
    new THREE.Mesh(new THREE.RingGeometry(0.052, 0.064, 32), brassMat),
    "Brass_Soundhole_Rosette",
    [0, 0.02, 0.31],
    runtime,
    options,
  );
  rosette.position.set(0, bodyCenterY + 0.065, 0.06);

  const pickguard = tagPart(
    new THREE.Mesh(new THREE.CircleGeometry(0.058, 20, -0.6, Math.PI * 1.15), tortoiseMat),
    "Tortoiseshell_Teardrop_Pickguard",
    [0.14, -0.02, 0.32],
    runtime,
    options,
  );
  pickguard.scale.set(0.88, 1.35, 1);
  pickguard.position.set(0.058, bodyCenterY + 0.032, 0.061);

  const bridge = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.026, 0.012), rosewoodMat),
    "Ebony_Belly_Bridge",
    [0, -0.08, 0.32],
    runtime,
    options,
  );
  bridge.position.set(0, bodyCenterY - 0.085, 0.06);

  const neck = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.38, 0.024), mahoganyRibMat),
    "Mahogany_Dovetail_Neck",
    [0, 0.22, -0.06],
    runtime,
    options,
  );
  neck.position.set(0, 0.70, 0.034);

  const fretboard = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.44, 0.008), rosewoodMat),
    "Rosewood_Fretboard",
    [0, 0.18, 0.28],
    runtime,
    options,
  );
  fretboard.position.set(0, 0.63, 0.054);

  const headstock = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.135, 0.016), mahoganyRibMat),
    "Mahogany_Headstock",
    [0, 0.3, -0.04],
    runtime,
    options,
  );
  headstock.position.set(0, 0.955, 0.032);

  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const row = i % 3;
    const tuner = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.026, 10), brassMat),
      `Brass_Tuning_Key_${i + 1}`,
      [side * 0.16, 0.3, 0.06],
      runtime,
      options,
    );
    tuner.rotation.z = Math.PI * 0.5;
    tuner.position.set(side * 0.042, 0.915 + row * 0.036, 0.032);
    guitarAssembly.add(tuner);

    const sx = -0.017 + (i / 5) * 0.034;
    const str = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.71, 6), stringMat),
      `Bronze_Guitar_String_${i + 1}`,
      [sx * 2.4, 0.08, 0.36],
      runtime,
      options,
    );
    str.position.set(sx, 0.535, 0.064);
    guitarAssembly.add(str);
  }

  guitarAssembly.add(gTop, gBack, gRibs, soundHole, rosette, pickguard, bridge, neck, fretboard, headstock);
  root.add(guitarAssembly);
  root.userData.sculptRuntime = runtime;
  root.userData.canonicalMeters = 1.02;
  return { root, guitarAssembly, runtime };
}

export function createPorchGuitarModel(options?: ProceduralModelOptions): THREE.Group {
  const { root } = createPorchGuitarParts(options);
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.03, 0.16, -0.05));
  const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.02, -0.16, 0.04));
  const strumClip = new THREE.AnimationClip("strum-groove", 2.8, [
    new THREE.QuaternionKeyframeTrack(
      "Guitar_Assembly.quaternion",
      [0, 0.7, 1.4, 2.1, 2.8],
      [...q0.toArray(), ...q1.toArray(), ...q0.toArray(), ...q2.toArray(), ...q0.toArray()],
    ),
  ]);
  const turnClip = new THREE.AnimationClip("turnaround-360", 6.0, [
    new THREE.QuaternionKeyframeTrack(
      "Guitar_Assembly.quaternion",
      [0, 1.5, 3.0, 4.5, 6.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 1.5, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0)).toArray(),
      ],
    ),
  ]);
  root.animations = [strumClip, turnClip];
  return root;
}

/**
 * Meter-calibrated Winter Farm School Stage Prop Ensemble (`1.20m` max height):
 * Combines 3D cedar bases/pedestals with soft-alpha-matted, edge-decontaminated `gflow` cutouts.
 */
export function createWinterSchoolPropKitModel(options?: ProceduralModelOptions): THREE.Group {
  const root = new THREE.Group();
  root.name = "WinterFarmSchoolPropEnsemble";
  const runtime: ProceduralModelRuntime = {
    nodes: {},
    meshes: {},
    sockets: {},
    colliders: {},
    destructionGroups: {},
  };

  const cedarMat = new THREE.MeshStandardMaterial({
    name: "Weathered_Barn_Cedar",
    color: "#7d5333",
    roughness: 0.78,
    wireframe: Boolean(options?.wireframe),
  });

  const addMattedPropCard = (
    partName: string,
    texUrl: string,
    widthM: number,
    heightM: number,
    x: number,
    yBottom: number,
    z: number,
    explodeVec: readonly [number, number, number],
  ) => {
    const tex = loadPropTex(texUrl);
    const mat = new THREE.MeshStandardMaterial({
      name: `${partName}_AlphaMatte`,
      ...(tex ? { map: tex } : {}),
      color: tex ? 0xffffff : 0xd9a75c,
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.62,
      side: THREE.DoubleSide,
      wireframe: Boolean(options?.wireframe),
    });
    const card = tagPart(
      new THREE.Mesh(new THREE.PlaneGeometry(widthM, heightM), mat),
      partName,
      explodeVec,
      runtime,
      options,
    );
    card.position.set(x, yBottom + heightM * 0.5, z);
    root.add(card);
    return card;
  };

  // Cedar display plinth (`y = 0..0.04m`)
  const plinth = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.04, 0.62), cedarMat),
    "Cedar_Porch_Scale_Plinth",
    [0, -0.22, 0],
    runtime,
    options,
  );
  plinth.position.set(0, 0.02, 0);
  root.add(plinth);

  addMattedPropCard(
    "Farm_School_Music_Stand_110cm",
    "/cast/sets/winter-farm/props/music-stand.webp",
    0.67,
    1.1,
    -0.58,
    0.04,
    0.02,
    [-0.35, 0.12, 0.16],
  );
  addMattedPropCard(
    "Do_Re_Mi_ABC_Chalkboard_Easel_120cm",
    "/cast/sets/winter-farm/props/chalkboard-easel.webp",
    0.79,
    1.2,
    0.22,
    0.04,
    0.0,
    [0.12, 0.16, -0.14],
  );
  addMattedPropCard(
    "Enamel_Hot_Cocoa_Tray_32cm",
    "/cast/sets/winter-farm/props/cocoa-tray.webp",
    0.43,
    0.32,
    0.74,
    0.04,
    0.14,
    [0.36, 0.04, 0.22],
  );
  addMattedPropCard(
    "Brass_Schoolhouse_Bell_28cm",
    "/cast/sets/winter-farm/props/school-bell.webp",
    0.16,
    0.28,
    -0.14,
    0.04,
    0.18,
    [-0.08, 0.08, 0.28],
  );

  root.userData.sculptRuntime = runtime;
  root.userData.canonicalMeters = 1.2;
  return root;
}

export function createPorchSnareAndSticksParts(options?: ProceduralModelOptions): {
  readonly root: THREE.Group;
  readonly snareAssembly: THREE.Group;
  readonly stickL: THREE.Group;
  readonly stickR: THREE.Group;
  readonly runtime: ProceduralModelRuntime;
} {
  const root = new THREE.Group();
  root.name = "WinterPorchSnareAndSticks";
  const runtime: ProceduralModelRuntime = {
    nodes: {},
    meshes: {},
    sockets: {},
    colliders: { drum: { type: "cylinder", radius: 0.17, height: 0.15 } },
    destructionGroups: {},
  };

  const shellRedMat = new THREE.MeshPhysicalMaterial({
    name: "Barn_Red_Lacquer_Shell",
    color: "#b82924",
    roughness: 0.3,
    clearcoat: 0.65,
    wireframe: Boolean(options?.wireframe),
  });
  const parchmentMat = new THREE.MeshStandardMaterial({
    name: "Calfskin_Batter_Head",
    color: "#f7f1e1",
    roughness: 0.68,
    wireframe: Boolean(options?.wireframe),
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: "Parade_Snare_Brass",
    color: "#e6b84c",
    roughness: 0.26,
    metalness: 0.84,
    wireframe: Boolean(options?.wireframe),
  });
  const ironMat = new THREE.MeshStandardMaterial({
    name: "Tripod_Wrought_Steel",
    color: "#2a2d32",
    roughness: 0.42,
    metalness: 0.72,
    wireframe: Boolean(options?.wireframe),
  });
  const hickoryMat = new THREE.MeshStandardMaterial({
    name: "Turned_Hickory_Stick",
    color: "#dfba84",
    roughness: 0.46,
    wireframe: Boolean(options?.wireframe),
  });

  const snareAssembly = new THREE.Group();
  snareAssembly.name = "Porch_Snare_Assembly";

  const stem = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.56, 12), ironMat),
    "Snare_Tripod_Center_Column",
    [0, -0.18, 0],
    runtime,
    options,
  );
  stem.position.set(0, 0.3, 0);
  snareAssembly.add(stem);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const leg = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), ironMat),
      `Snare_Tripod_Leg_${i + 1}`,
      [Math.cos(ang) * 0.16, -0.22, Math.sin(ang) * 0.16],
      runtime,
      options,
    );
    leg.position.set(Math.cos(ang) * 0.11, 0.12, Math.sin(ang) * 0.11);
    leg.rotation.z = -Math.cos(ang) * 0.65;
    leg.rotation.x = Math.sin(ang) * 0.65;
    snareAssembly.add(leg);
  }

  const shell = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.135, 28, 1, true), shellRedMat),
    "Barn_Red_Maple_Snare_Shell",
    [0, 0.08, 0],
    runtime,
    options,
  );
  shell.position.set(0, 0.63, 0);

  const batterHead = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(0.163, 0.163, 0.008, 28), parchmentMat),
    "Calfskin_Batter_Drumhead",
    [0, 0.24, 0],
    runtime,
    options,
  );
  batterHead.position.set(0, 0.698, 0);

  const topHoop = tagPart(
    new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.008, 10, 32), brassMat),
    "Brass_Top_Counterhoop",
    [0, 0.3, 0],
    runtime,
    options,
  );
  topHoop.rotation.x = Math.PI * 0.5;
  topHoop.position.set(0, 0.702, 0);

  const botHoop = tagPart(
    new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.008, 10, 32), brassMat),
    "Brass_Bottom_Counterhoop",
    [0, -0.04, 0],
    runtime,
    options,
  );
  botHoop.rotation.x = Math.PI * 0.5;
  botHoop.position.set(0, 0.562, 0);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const lug = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.125, 8), brassMat),
      `Brass_Tension_Rod_${i + 1}`,
      [Math.cos(ang) * 0.16, 0.12, Math.sin(ang) * 0.16],
      runtime,
      options,
    );
    lug.position.set(Math.cos(ang) * 0.172, 0.632, Math.sin(ang) * 0.172);
    snareAssembly.add(lug);
  }
  snareAssembly.add(shell, batterHead, topHoop, botHoop);

  const makeStick = (label: string, side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.name = `${label}_Group`;
    const shaft = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0072, 0.38, 10), hickoryMat),
      `${label}_Shaft`,
      [side * 0.22, 0.28, 0.14],
      runtime,
      options,
    );
    shaft.position.y = 0.17;
    const tip = tagPart(
      new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 8), hickoryMat),
      `${label}_Acorn_Tip`,
      [side * 0.24, 0.34, 0.16],
      runtime,
      options,
    );
    tip.scale.set(1, 1.35, 1);
    tip.position.y = 0.365;
    g.add(shaft, tip);
    return g;
  };

  const stickL = makeStick("Left_Hickory_Drumstick", -1);
  const stickR = makeStick("Right_Hickory_Drumstick", 1);

  root.add(snareAssembly, stickL, stickR);
  root.userData.sculptRuntime = runtime;
  root.userData.canonicalMeters = 0.78;
  return { root, snareAssembly, stickL, stickR, runtime };
}

export function createPorchSnareSetModel(options?: ProceduralModelOptions): THREE.Group {
  const { root, stickL, stickR } = createPorchSnareAndSticksParts(options);
  stickL.position.set(-0.14, 0.74, 0.12);
  stickR.position.set(0.14, 0.74, 0.12);
  const qLDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.38, 0, -0.35));
  const qLUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, 0, -0.35));
  const qRDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.38, 0, 0.35));
  const qRUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, 0, 0.35));
  stickL.quaternion.copy(qLUp);
  stickR.quaternion.copy(qRDown);

  const rollClip = new THREE.AnimationClip("parade-cadence", 1.2, [
    new THREE.QuaternionKeyframeTrack(
      "Left_Hickory_Drumstick_Group.quaternion",
      [0, 0.3, 0.6, 0.9, 1.2],
      [...qLUp.toArray(), ...qLDown.toArray(), ...qLUp.toArray(), ...qLDown.toArray(), ...qLUp.toArray()],
    ),
    new THREE.QuaternionKeyframeTrack(
      "Right_Hickory_Drumstick_Group.quaternion",
      [0, 0.3, 0.6, 0.9, 1.2],
      [...qRDown.toArray(), ...qRUp.toArray(), ...qRDown.toArray(), ...qRUp.toArray(), ...qRDown.toArray()],
    ),
  ]);
  root.animations = [rollClip];
  return root;
}
