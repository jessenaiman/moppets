/**
 * Multi-Channel Craft PBR + `/img2threejs` Procedural Three.js Ensemble for Winter Farm School:
 *
 * `createSkiffleWashboardModel` (`skiffle-washboard` · `0.62m` washboard + `0.31m` brass barn lantern):
 *   - Zero flat vertex-painted plastic: every wood, corrugated galvanized zinc, hammered aged brass,
 *     and scratched steel thimble surface is driven by genuine exported multi-channel PBR maps
 *     (`map` in `THREE.SRGBColorSpace` + `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap` in
 *     linear `THREE.NoColorSpace`, with `uv` cloned to `uv1` for `aoMap` and indexed `computeTangents()`)
 *     authored across `VectorCraft` + `PhotoCraft` + `MaterialCraft` + `TextureCraft`.
 *   - 26 individually named, clickable, explodable parts across 3 sub-assemblies
 *     (`Washboard_Assembly`, `Thimble_Scraper_Rig`, `Brass_Barn_Lantern_Assembly`),
 *     5 `sculptRuntime` attachment sockets, and 4 embedded `AnimationClip`s
 *     (`skiffle-scrape`, `idle`, `lantern-swing`, `craft-blowout`).
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ProceduralModelOptions, ProceduralModelRuntime } from "../click/createClickModel.ts";

const PBR_BASE = "/cast/sets/winter-farm/props/pbr";
const PBR_TEX_CACHE = new Map<string, THREE.Texture>();

type PbrMapRole = "color" | "data";

function loadPbrTex(
  filename: string,
  role: PbrMapRole,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8,
  rotationRad = 0,
): THREE.Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const cacheKey = `${filename}:${role}:${wrap}:${repeatX}:${repeatY}:${rotationRad.toFixed(3)}`;
  const cached = PBR_TEX_CACHE.get(cacheKey);
  if (cached) return cached;

  const tex = new THREE.TextureLoader().load(`${PBR_BASE}/${filename}`);
  tex.colorSpace = role === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  if (rotationRad !== 0) {
    tex.center.set(0.5, 0.5);
    tex.rotation = rotationRad;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  PBR_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

/**
 * Ensures every PBR mesh geometry has:
 *  1. Vertex normals (`normal`)
 *  2. Primary UVs (`uv`) AND secondary UVs (`uv1`) for Three.js `aoMap`
 *  3. An index buffer (`mergeVertices` when non-indexed, e.g. `ExtrudeGeometry`) so
 *     `geometry.computeTangents()` succeeds cleanly for tangent-space `normalMap`s.
 */
export function finalizePbrGeometry(rawGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!rawGeo.getAttribute("normal")) {
    rawGeo.computeVertexNormals();
  }
  const uv = rawGeo.getAttribute("uv");
  if (uv && !rawGeo.getAttribute("uv1")) {
    rawGeo.setAttribute("uv1", uv.clone());
  }
  const indexed = rawGeo.index ? rawGeo : mergeVertices(rawGeo, 1e-5);
  if (!indexed.getAttribute("uv1")) {
    const idxUv = indexed.getAttribute("uv");
    if (idxUv) indexed.setAttribute("uv1", idxUv.clone());
  }
  if (
    indexed.index &&
    indexed.getAttribute("position") &&
    indexed.getAttribute("normal") &&
    indexed.getAttribute("uv")
  ) {
    indexed.computeTangents();
  }
  return indexed;
}

/** Remaps geometry UVs into a sub-rectangle `[u0..u1] x [v0..v1]` of a baked TextureCraft UV atlas. */
function remapGeometryUVWindow(
  geo: THREE.BufferGeometry,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): THREE.BufferGeometry {
  const uv = geo.getAttribute("uv");
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      const u = u0 + (u1 - u0) * uv.getX(i);
      const v = v0 + (v1 - v0) * uv.getY(i);
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
    geo.setAttribute("uv1", uv.clone());
  }
  return geo;
}

/**
 * Builds a true 3D sinusoidal-corrugated galvanized zinc washboard sheet (`distinctZ` >> 11)
 * rather than a flat card, so edge-on and oblique views catch real geometric rib silhouettes
 * in harmony with the MaterialCraft normal, roughness, metallic, and trough AO maps.
 */
function buildCorrugatedZincSheetGeometry(
  width: number,
  height: number,
  thickness: number,
  ribCount: number,
  ribAmplitude: number,
  segsX = 32,
  segsY = 96,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, thickness, segsX, segsY, 2);
  const pos = geo.getAttribute("position");
  const halfH = height * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const vNorm = (y + halfH) / height;
    // Slight edge crimp damping where the zinc tucks into the mortised oak stiles
    const edgeTaper = Math.min(1, Math.max(0, (width * 0.5 - Math.abs(x)) / 0.014));
    const wave = Math.cos(vNorm * ribCount * Math.PI * 2) * ribAmplitude * (0.35 + 0.65 * edgeTaper);
    pos.setZ(i, z + wave);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return finalizePbrGeometry(geo);
}

/** Builds a LatheGeometry from `(r, y)` pairs and maps UVs into `[u0..u1] x [v0..v1]`. */
function buildAtlasLatheGeometry(
  profileRY: readonly (readonly [number, number])[],
  segs: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): THREE.BufferGeometry {
  const pts = profileRY.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segs);
  remapGeometryUVWindow(geo, u0, u1, v0, v1);
  return finalizePbrGeometry(geo);
}

function tagPart(
  mesh: THREE.Mesh,
  name: string,
  explodeVec: readonly [number, number, number],
  runtime: ProceduralModelRuntime,
  options?: ProceduralModelOptions,
  explodeWithParent = false,
): THREE.Mesh {
  mesh.name = name;
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  mesh.userData.explodeOffset = new THREE.Vector3(explodeVec[0], explodeVec[1], explodeVec[2]);
  if (explodeWithParent) {
    mesh.userData.explodeWithParent = true;
  }
  runtime.meshes[name] = mesh;
  runtime.nodes[name] = mesh;
  return mesh;
}

export function createSkiffleWashboardParts(options?: ProceduralModelOptions): {
  readonly root: THREE.Group;
  readonly washboardAssembly: THREE.Group;
  readonly thimbleRig: THREE.Group;
  readonly lanternAssembly: THREE.Group;
  readonly runtime: ProceduralModelRuntime;
} {
  const root = new THREE.Group();
  root.name = "ScoutPorchSkiffleWashboardEnsemble";

  const runtime: ProceduralModelRuntime = {
    nodes: {},
    meshes: {},
    sockets: {},
    colliders: {
      washboardFrame: { type: "box", size: [0.32, 0.62, 0.044] },
      barnLantern: { type: "cylinder", radius: 0.086, length: 0.31 },
    },
    destructionGroups: {},
  };

  const aniso = options?.textureAnisotropy ?? 8;
  const wire = Boolean(options?.wireframe);

  // 1. MaterialCraft Corrugated Galvanized Spangle Zinc (5 independent PBR channels)
  const zincBase = loadPbrTex("zinc-basecolor.webp", "color", THREE.RepeatWrapping, 1, 1, aniso);
  const zincNormal = loadPbrTex("zinc-normal.webp", "data", THREE.RepeatWrapping, 1, 1, aniso);
  const zincRough = loadPbrTex("zinc-roughness.webp", "data", THREE.RepeatWrapping, 1, 1, aniso);
  const zincMetal = loadPbrTex("zinc-metallic.webp", "data", THREE.RepeatWrapping, 1, 1, aniso);
  const zincAo = loadPbrTex("zinc-ambientocclusion.webp", "data", THREE.RepeatWrapping, 1, 1, aniso);

  const galvanizedZincMat = new THREE.MeshPhysicalMaterial({
    name: "Corrugated_Galvanized_Spangle_Zinc",
    ...(zincBase ? { map: zincBase } : {}),
    ...(zincNormal ? { normalMap: zincNormal, normalScale: new THREE.Vector2(1.15, 1.15) } : {}),
    ...(zincRough ? { roughnessMap: zincRough } : {}),
    ...(zincMetal ? { metalnessMap: zincMetal } : {}),
    ...(zincAo ? { aoMap: zincAo, aoMapIntensity: 0.92 } : {}),
    color: zincBase ? "#ffffff" : "#9aa2a8",
    roughness: 1.0,
    metalness: 1.0,
    anisotropy: 0.35,
    envMapIntensity: 1.25,
    wireframe: wire,
  });

  // 2. MaterialCraft Quarter-Sawn Barn Oak (vertical grain along stiles via 90° UV rotation + horizontal rail grain)
  const qtrTurn = Math.PI * 0.5;
  const oakBaseV = loadPbrTex("oak-basecolor.webp", "color", THREE.RepeatWrapping, 1.8, 0.45, aniso, qtrTurn);
  const oakNormV = loadPbrTex("oak-normal.webp", "data", THREE.RepeatWrapping, 1.8, 0.45, aniso, qtrTurn);
  const oakRoughV = loadPbrTex("oak-roughness.webp", "data", THREE.RepeatWrapping, 1.8, 0.45, aniso, qtrTurn);
  const oakMetalV = loadPbrTex("oak-metallic.webp", "data", THREE.RepeatWrapping, 1.8, 0.45, aniso, qtrTurn);
  const oakAoV = loadPbrTex("oak-ambientocclusion.webp", "data", THREE.RepeatWrapping, 1.8, 0.45, aniso, qtrTurn);

  const oakStileMat = new THREE.MeshStandardMaterial({
    name: "Weathered_Quartersawn_Oak_Stile",
    ...(oakBaseV ? { map: oakBaseV } : {}),
    ...(oakNormV ? { normalMap: oakNormV, normalScale: new THREE.Vector2(0.85, 0.85) } : {}),
    ...(oakRoughV ? { roughnessMap: oakRoughV } : {}),
    ...(oakMetalV ? { metalnessMap: oakMetalV } : {}),
    ...(oakAoV ? { aoMap: oakAoV, aoMapIntensity: 0.9 } : {}),
    color: oakBaseV ? "#dfbf96" : "#b88c5a",
    roughness: 1.0,
    metalness: 1.0,
    wireframe: wire,
  });

  const oakBaseH = loadPbrTex("oak-basecolor.webp", "color", THREE.RepeatWrapping, 1.2, 0.5, aniso);
  const oakNormH = loadPbrTex("oak-normal.webp", "data", THREE.RepeatWrapping, 1.2, 0.5, aniso);
  const oakRoughH = loadPbrTex("oak-roughness.webp", "data", THREE.RepeatWrapping, 1.2, 0.5, aniso);
  const oakMetalH = loadPbrTex("oak-metallic.webp", "data", THREE.RepeatWrapping, 1.2, 0.5, aniso);
  const oakAoH = loadPbrTex("oak-ambientocclusion.webp", "data", THREE.RepeatWrapping, 1.2, 0.5, aniso);

  const oakRailMat = new THREE.MeshStandardMaterial({
    name: "Weathered_Quartersawn_Oak_Rail",
    ...(oakBaseH ? { map: oakBaseH } : {}),
    ...(oakNormH ? { normalMap: oakNormH, normalScale: new THREE.Vector2(0.85, 0.85) } : {}),
    ...(oakRoughH ? { roughnessMap: oakRoughH } : {}),
    ...(oakMetalH ? { metalnessMap: oakMetalH } : {}),
    ...(oakAoH ? { aoMap: oakAoH, aoMapIntensity: 0.9 } : {}),
    color: oakBaseH ? "#dbb98e" : "#b38654",
    roughness: 1.0,
    metalness: 1.0,
    wireframe: wire,
  });

  // 3. PhotoCraft + VectorCraft Pyrography Branded Header Board & Crisp Stamp Decal
  const brandedHeaderBase = loadPbrTex(
    "oak-header-branded-baseColor.webp",
    "color",
    THREE.ClampToEdgeWrapping,
    1,
    1,
    aniso,
  );
  const brandedHeaderMat = new THREE.MeshStandardMaterial({
    name: "Pyrography_Branded_Oak_Header",
    ...(brandedHeaderBase ? { map: brandedHeaderBase } : {}),
    ...(oakNormH ? { normalMap: oakNormH, normalScale: new THREE.Vector2(0.9, 0.9) } : {}),
    ...(oakRoughH ? { roughnessMap: oakRoughH } : {}),
    ...(oakMetalH ? { metalnessMap: oakMetalH } : {}),
    ...(oakAoH ? { aoMap: oakAoH, aoMapIntensity: 0.88 } : {}),
    color: brandedHeaderBase ? "#e6c8a2" : "#ad804f",
    roughness: 1.0,
    metalness: 1.0,
    wireframe: wire,
  });

  const vectorDecalTex = loadPbrTex(
    "washboard-header-decal.webp",
    "color",
    THREE.ClampToEdgeWrapping,
    1,
    1,
    aniso,
  );
  const vectorDecalMat = new THREE.MeshStandardMaterial({
    name: "Studio404_VectorCraft_Ink_Stamp",
    ...(vectorDecalTex ? { map: vectorDecalTex } : {}),
    ...(oakRoughH ? { roughnessMap: oakRoughH } : {}),
    color: "#ffffff",
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.85,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    wireframe: wire,
  });

  // 4. TextureCraft Baked + Hammered Aged Brass Hurricane Lantern (UV-atlas mapped)
  const brassBase = loadPbrTex("lantern-brass-basecolor.webp", "color", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const brassNorm = loadPbrTex("lantern-brass-normal.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const brassRough = loadPbrTex("lantern-brass-roughness.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const brassMetal = loadPbrTex("lantern-brass-metallic.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const brassAo = loadPbrTex("lantern-brass-ambientocclusion.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);

  const hammeredBrassMat = new THREE.MeshPhysicalMaterial({
    name: "Hammered_Aged_Barn_Brass",
    ...(brassBase ? { map: brassBase } : {}),
    ...(brassNorm ? { normalMap: brassNorm, normalScale: new THREE.Vector2(1.0, 1.0) } : {}),
    ...(brassRough ? { roughnessMap: brassRough } : {}),
    ...(brassMetal ? { metalnessMap: brassMetal } : {}),
    ...(brassAo ? { aoMap: brassAo, aoMapIntensity: 0.95 } : {}),
    color: brassBase ? "#d9b466" : "#b89648",
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.48,
    envMapIntensity: 1.25,
    wireframe: wire,
  });

  // 5. TextureCraft Scratched Steel Thimbles & Wire Guard Hardware
  const steelBase = loadPbrTex("thimble-steel-basecolor.webp", "color", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const steelNorm = loadPbrTex("thimble-steel-normal.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const steelRough = loadPbrTex("thimble-steel-roughness.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const steelMetal = loadPbrTex("thimble-steel-metallic.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);
  const steelAo = loadPbrTex("thimble-steel-ambientocclusion.webp", "data", THREE.ClampToEdgeWrapping, 1, 1, aniso);

  const scratchedSteelMat = new THREE.MeshPhysicalMaterial({
    name: "Scratched_Skiffle_Thimble_Steel",
    ...(steelBase ? { map: steelBase } : {}),
    ...(steelNorm ? { normalMap: steelNorm, normalScale: new THREE.Vector2(0.95, 0.95) } : {}),
    ...(steelRough ? { roughnessMap: steelRough } : {}),
    ...(steelMetal ? { metalnessMap: steelMetal } : {}),
    ...(steelAo ? { aoMap: steelAo, aoMapIntensity: 0.9 } : {}),
    color: steelBase ? "#b8c3ce" : "#aeb8c2",
    roughness: 1.0,
    metalness: 1.0,
    anisotropy: 0.45,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
    wireframe: wire,
  });

  const lanternGlassMat = new THREE.MeshPhysicalMaterial({
    name: "Hurricane_Borosilicate_Globe_Glass",
    ...(steelRough ? { roughnessMap: steelRough } : {}),
    color: "#fff7e4",
    roughness: 0.14,
    metalness: 0.0,
    transmission: 0.86,
    thickness: 0.008,
    ior: 1.51,
    transparent: true,
    opacity: 0.92,
    envMapIntensity: 1.2,
    wireframe: wire,
  });

  const keroseneFlameMat = new THREE.MeshStandardMaterial({
    name: "Warm_Kerosene_Wick_Flame",
    ...(oakRoughH ? { roughnessMap: oakRoughH } : {}),
    color: "#ffbe55",
    emissive: new THREE.Color("#ff7a18"),
    emissiveIntensity: 2.2,
    roughness: 0.4,
    metalness: 0.0,
    wireframe: wire,
  });

  // ============================================================================
  // ASSEMBLY 1: SKIFFLE WASHBOARD (`0.32m` wide × `0.62m` tall, resting at y=0)
  // ============================================================================
  const washboardAssembly = new THREE.Group();
  washboardAssembly.name = "Washboard_Assembly";
  runtime.nodes.Washboard_Assembly = washboardAssembly;

  const stileGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.032, 0.615, 0.038, 3, 0.004));
  const leftStile = tagPart(
    new THREE.Mesh(stileGeo, oakStileMat),
    "Oak_Left_Mortised_Stile_Leg",
    [-0.16, 0.0, 0.0],
    runtime,
    options,
  );
  leftStile.position.set(-0.144, 0.3075, 0);

  const rightStile = tagPart(
    new THREE.Mesh(stileGeo, oakStileMat),
    "Oak_Right_Mortised_Stile_Leg",
    [0.16, 0.0, 0.0],
    runtime,
    options,
  );
  rightStile.position.set(0.144, 0.3075, 0);

  const crownCapGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.332, 0.028, 0.046, 3, 0.005));
  const topCrown = tagPart(
    new THREE.Mesh(crownCapGeo, oakRailMat),
    "Oak_Top_Crown_Cap_Rail",
    [0, 0.16, 0.0],
    runtime,
    options,
  );
  topCrown.position.set(0, 0.608, 0);

  // Branded Top Header Board (mortised between left & right stiles from y=0.495..0.596)
  const headerFrontGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.264, 0.102, 0.016, 2, 0.002));
  // Normalize front/back UVs to [0..1] for 1:1 branded Pyrography map alignment
  {
    const pos = headerFrontGeo.getAttribute("position");
    const uv = headerFrontGeo.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) + 0.132) / 0.264;
      const v = (pos.getY(i) + 0.051) / 0.102;
      uv.setXY(i, THREE.MathUtils.clamp(u, 0, 1), THREE.MathUtils.clamp(v, 0, 1));
    }
    uv.needsUpdate = true;
    headerFrontGeo.setAttribute("uv1", uv.clone());
    headerFrontGeo.computeTangents();
  }
  const brandedHeader = tagPart(
    new THREE.Mesh(headerFrontGeo, [
      oakRailMat,
      oakRailMat,
      oakRailMat,
      oakRailMat,
      brandedHeaderMat,
      oakRailMat,
    ]),
    "Branded_Pyrography_Header_Board",
    [0, 0.11, 0.09],
    runtime,
    options,
  );
  brandedHeader.position.set(0, 0.545, 0.002);

  // Separate crisp VectorCraft Ink Stamp Decal plate (explodes forward to inspect the VectorCraft stamp!)
  const stampPlaneGeo = finalizePbrGeometry(new THREE.PlaneGeometry(0.246, 0.092, 4, 2));
  const makerStampDecal = tagPart(
    new THREE.Mesh(stampPlaneGeo, vectorDecalMat),
    "Studio404_Maker_Stamp_Decal",
    [0, 0.12, 0.21],
    runtime,
    options,
  );
  makerStampDecal.position.set(0, 0.545, 0.0108);

  // Recessed Soap Ledge Rail & Drain Lip (between header board and zinc rubbing plate at y=0.482)
  const soapLedgeGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.266, 0.022, 0.042, 2, 0.003));
  const soapLedge = tagPart(
    new THREE.Mesh(soapLedgeGeo, oakRailMat),
    "Oak_Soap_Ledge_Cross_Rail",
    [0, 0.05, 0.12],
    runtime,
    options,
  );
  soapLedge.position.set(0, 0.486, 0.006);

  const lowerRailGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.266, 0.028, 0.036, 2, 0.003));
  const lowerRail = tagPart(
    new THREE.Mesh(lowerRailGeo, oakRailMat),
    "Oak_Lower_Mortise_Stretcher",
    [0, -0.1, 0.02],
    runtime,
    options,
  );
  lowerRail.position.set(0, 0.132, 0);

  const backBraceGeo = finalizePbrGeometry(new RoundedBoxGeometry(0.266, 0.032, 0.014, 2, 0.002));
  const backSplashBrace = tagPart(
    new THREE.Mesh(backBraceGeo, oakRailMat),
    "Oak_Rear_Splash_Brace",
    [0, 0.02, -0.14],
    runtime,
    options,
  );
  backSplashBrace.position.set(0, 0.32, -0.012);

  // Corrugated Galvanized Zinc Rubbing Plate (true 3D sinusoidal corrugation: 16 ribs, y=0.146..0.476)
  const zincSheetGeo = buildCorrugatedZincSheetGeometry(0.264, 0.334, 0.006, 16, 0.0042, 32, 96);
  const zincRubbingPlate = tagPart(
    new THREE.Mesh(zincSheetGeo, galvanizedZincMat),
    "Corrugated_Galvanized_Zinc_Plate",
    [0, 0.0, 0.16],
    runtime,
    options,
  );
  zincRubbingPlate.position.set(0, 0.311, 0.003);

  // Four Mortise-Joint Brass Dowel Pins & Brass Thimble Storage Hook on Soap Ledge
  const pinGeo = remapGeometryUVWindow(
    new THREE.CylinderGeometry(0.0042, 0.0042, 0.04, 12),
    0.1,
    0.3,
    0.1,
    0.3,
  );
  pinGeo.rotateX(Math.PI * 0.5);
  const mortisePinSpecs = [
    ["Brass_Tenon_Pin_Upper_L", -0.144, 0.545],
    ["Brass_Tenon_Pin_Upper_R", 0.144, 0.545],
    ["Brass_Tenon_Pin_Lower_L", -0.144, 0.132],
    ["Brass_Tenon_Pin_Lower_R", 0.144, 0.132],
  ] as const;
  for (const [pinName, px, py] of mortisePinSpecs) {
    const pin = tagPart(
      new THREE.Mesh(finalizePbrGeometry(pinGeo.clone()), hammeredBrassMat),
      pinName,
      [Math.sign(px) * 0.2, 0, 0.14],
      runtime,
      options,
    );
    pin.position.set(px, py, 0);
    washboardAssembly.add(pin);
  }

  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.004, 0.016),
    new THREE.Vector3(0, 0.008, 0.024),
  ]);
  const hookGeo = finalizePbrGeometry(
    remapGeometryUVWindow(new THREE.TubeGeometry(hookCurve, 14, 0.0024, 10, false), 0.15, 0.45, 0.15, 0.45),
  );
  const thimbleHook = tagPart(
    new THREE.Mesh(hookGeo, hammeredBrassMat),
    "Brass_Soap_Ledge_Thimble_Hook",
    [-0.1, 0.06, 0.22],
    runtime,
    options,
  );
  thimbleHook.position.set(-0.088, 0.486, 0.024);

  washboardAssembly.add(
    leftStile,
    rightStile,
    topCrown,
    brandedHeader,
    makerStampDecal,
    soapLedge,
    lowerRail,
    backSplashBrace,
    zincRubbingPlate,
    thimbleHook,
  );

  // ============================================================================
  // ASSEMBLY 2: SKIFFLE SEWING THIMBLE TRIO (`Thimble_Scraper_Rig`)
  // Animated scraping briskly up & down the 16 zinc corrugation ribs!
  // ============================================================================
  const thimbleRig = new THREE.Group();
  thimbleRig.name = "Thimble_Scraper_Rig";
  runtime.nodes.Thimble_Scraper_Rig = thimbleRig;

  const thimbleProfile: readonly (readonly [number, number])[] = [
    [0.0085, 0.0],
    [0.0138, 0.0],
    [0.0146, 0.0025],
    [0.0135, 0.006],
    [0.012, 0.02],
    [0.0104, 0.029],
    [0.0064, 0.033],
    [0.0005, 0.034],
  ];
  const thimbleSpecs = [
    ["Steel_Skiffle_Thimble_Index", -0.044, 0.004, 0.04, 0.31],
    ["Steel_Skiffle_Thimble_Middle", 0.0, 0.0, 0.35, 0.62],
    ["Steel_Skiffle_Thimble_Ring", 0.044, -0.004, 0.66, 0.93],
  ] as const;

  for (const [tName, tx, ty, u0, u1] of thimbleSpecs) {
    const tGeo = buildAtlasLatheGeometry(thimbleProfile, 28, u0, u1, 0.05, 0.66);
    tGeo.rotateX(Math.PI * 0.68);
    const tMesh = tagPart(
      new THREE.Mesh(tGeo, scratchedSteelMat),
      tName,
      [tx * 2.2, 0.06, 0.28],
      runtime,
      options,
    );
    tMesh.position.set(tx, ty, 0);
    thimbleRig.add(tMesh);
  }

  // ============================================================================
  // ASSEMBLY 3: HAMMERED AGED-BRASS HURRICANE BARN LANTERN (`0.31m` tall)
  // UVs match `barn_lantern.tcraft` baked AO + curvature + soot paint islands!
  // ============================================================================
  const lanternAssembly = new THREE.Group();
  lanternAssembly.name = "Brass_Barn_Lantern_Assembly";
  runtime.nodes.Brass_Barn_Lantern_Assembly = lanternAssembly;

  const fountProfile: readonly (readonly [number, number])[] = [
    [0.002, 0.0],
    [0.076, 0.0],
    [0.08, 0.006],
    [0.078, 0.022],
    [0.073, 0.044],
    [0.056, 0.06],
    [0.042, 0.066],
    [0.002, 0.068],
  ];
  const fountBase = tagPart(
    new THREE.Mesh(buildAtlasLatheGeometry(fountProfile, 40, 0.03, 0.6, 0.03, 0.32), hammeredBrassMat),
    "Lantern_Hammered_Brass_Oil_Fount",
    [0.14, -0.1, 0.0],
    runtime,
    options,
  );

  const burnerProfile: readonly (readonly [number, number])[] = [
    [0.04, 0.066],
    [0.045, 0.08],
    [0.036, 0.094],
    [0.048, 0.102],
    [0.044, 0.11],
    [0.012, 0.112],
  ];
  const burnerGallery = tagPart(
    new THREE.Mesh(buildAtlasLatheGeometry(burnerProfile, 36, 0.03, 0.6, 0.33, 0.52), hammeredBrassMat),
    "Lantern_Perforated_Burner_Gallery",
    [0.14, -0.02, 0.08],
    runtime,
    options,
  );

  const fillerCapGeo = finalizePbrGeometry(
    remapGeometryUVWindow(new THREE.CylinderGeometry(0.013, 0.014, 0.012, 18), 0.12, 0.28, 0.12, 0.26),
  );
  const fillerCap = tagPart(
    new THREE.Mesh(fillerCapGeo, hammeredBrassMat),
    "Lantern_Knurled_Fuel_Filler_Cap",
    [0.08, -0.05, 0.12],
    runtime,
    options,
  );
  fillerCap.rotation.z = 0.36;
  fillerCap.position.set(-0.048, 0.056, 0.032);

  const wickWheelGeo = finalizePbrGeometry(
    remapGeometryUVWindow(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 20), 0.3, 0.45, 0.35, 0.48),
  );
  wickWheelGeo.rotateX(Math.PI * 0.5);
  const wickWheel = tagPart(
    new THREE.Mesh(wickWheelGeo, hammeredBrassMat),
    "Lantern_Wick_Raiser_Thumbwheel",
    [0.18, 0.0, 0.15],
    runtime,
    options,
  );
  wickWheel.position.set(0.022, 0.086, 0.048);

  // Blown Glass Hurricane Globe + Glowing Kerosene Flame Core
  const globeProfile: readonly (readonly [number, number])[] = [
    [0.039, 0.108],
    [0.054, 0.138],
    [0.057, 0.168],
    [0.051, 0.198],
    [0.041, 0.22],
  ];
  const glassGlobe = tagPart(
    new THREE.Mesh(buildAtlasLatheGeometry(globeProfile, 36, 0.05, 0.95, 0.05, 0.95), lanternGlassMat),
    "Lantern_Blown_Glass_Hurricane_Globe",
    [0.14, 0.04, 0.18],
    runtime,
    options,
  );

  const flameProfile: readonly (readonly [number, number])[] = [
    [0.001, 0.112],
    [0.009, 0.12],
    [0.007, 0.136],
    [0.003, 0.148],
    [0.0004, 0.154],
  ];
  const keroseneFlame = tagPart(
    new THREE.Mesh(buildAtlasLatheGeometry(flameProfile, 18, 0.2, 0.8, 0.2, 0.8), keroseneFlameMat),
    "Lantern_Warm_Kerosene_Flame",
    [0.14, 0.04, 0.06],
    runtime,
    options,
  );

  // Upper Chimney Stack & Soot-Stained Flue Cap (v = 0.55..0.97 on BrassLantern UV atlas!)
  const chimneyProfile: readonly (readonly [number, number])[] = [
    [0.036, 0.215],
    [0.044, 0.218],
    [0.048, 0.232],
    [0.042, 0.248],
    [0.058, 0.258],
    [0.056, 0.268],
    [0.038, 0.278],
    [0.04, 0.295],
    [0.026, 0.304],
    [0.002, 0.306],
  ];
  const chimneyHood = tagPart(
    new THREE.Mesh(buildAtlasLatheGeometry(chimneyProfile, 40, 0.03, 0.6, 0.55, 0.97), hammeredBrassMat),
    "Lantern_Sooted_Brass_Chimney_Hood",
    [0.14, 0.16, 0.0],
    runtime,
    options,
  );

  // Left & Right Cold-Blast Side Air Draft Tubes (u=0.64..0.79 & 0.82..0.97)
  const airTubeSpecs = [
    ["Lantern_Cold_Blast_Tube_Left", -1, 0.64, 0.79],
    ["Lantern_Cold_Blast_Tube_Right", 1, 0.82, 0.97],
  ] as const;
  for (const [tubeName, sign, u0, u1] of airTubeSpecs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 0.052, 0.055, 0),
      new THREE.Vector3(sign * 0.078, 0.075, 0),
      new THREE.Vector3(sign * 0.086, 0.13, 0),
      new THREE.Vector3(sign * 0.084, 0.205, 0),
      new THREE.Vector3(sign * 0.07, 0.252, 0),
      new THREE.Vector3(sign * 0.04, 0.278, 0),
    ]);
    const tubeGeo = finalizePbrGeometry(
      remapGeometryUVWindow(new THREE.TubeGeometry(curve, 28, 0.0095, 16, false), u0, u1, 0.04, 0.96),
    );
    const tube = tagPart(
      new THREE.Mesh(tubeGeo, hammeredBrassMat),
      tubeName,
      [0.14 + sign * 0.14, 0.04, 0.0],
      runtime,
      options,
    );
    lanternAssembly.add(tube);
  }

  // Wire Globe Guard Cage & Top Carrying Bail Handle
  const guardRingGeo = finalizePbrGeometry(
    remapGeometryUVWindow(new THREE.TorusGeometry(0.059, 0.0022, 10, 36), 0.04, 0.96, 0.72, 0.95),
  );
  guardRingGeo.rotateX(Math.PI * 0.5);
  const wireGuardCage = tagPart(
    new THREE.Mesh(guardRingGeo, scratchedSteelMat),
    "Lantern_Steel_Wire_Globe_Guard",
    [0.14, 0.04, 0.24],
    runtime,
    options,
  );
  wireGuardCage.position.set(0, 0.165, 0);

  const bailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.084, 0.215, 0),
    new THREE.Vector3(-0.092, 0.295, 0.012),
    new THREE.Vector3(0, 0.355, 0.018),
    new THREE.Vector3(0.092, 0.295, 0.012),
    new THREE.Vector3(0.084, 0.215, 0),
  ]);
  const bailGeo = finalizePbrGeometry(
    remapGeometryUVWindow(new THREE.TubeGeometry(bailCurve, 30, 0.0026, 10, false), 0.08, 0.92, 0.74, 0.94),
  );
  const bailHandle = tagPart(
    new THREE.Mesh(bailGeo, scratchedSteelMat),
    "Lantern_Wire_Bail_Carry_Handle",
    [0.14, 0.24, 0.04],
    runtime,
    options,
  );

  lanternAssembly.add(
    fountBase,
    burnerGallery,
    fillerCap,
    wickWheel,
    glassGlobe,
    keroseneFlame,
    chimneyHood,
    wireGuardCage,
    bailHandle,
  );

  // Destruction / sub-assembly groups (`img2threejs` assembly contract)
  runtime.destructionGroups = {
    washboard_frame: [
      leftStile,
      rightStile,
      topCrown,
      brandedHeader,
      makerStampDecal,
      soapLedge,
      lowerRail,
      backSplashBrace,
    ],
    corrugated_zinc_plate: [zincRubbingPlate, thimbleHook],
    skiffle_thimbles: [...thimbleRig.children],
    brass_barn_lantern: [...lanternAssembly.children],
  };

  // Action & attachment sockets (`img2threejs` `action_rigging.md`)
  const addSocket = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const s = new THREE.Object3D();
    s.name = name;
    s.position.set(x, y, z);
    parent.add(s);
    runtime.sockets[name] = s;
  };
  addSocket("left_frame_grip_socket", washboardAssembly, -0.148, 0.42, 0);
  addSocket("washboard_scrape_center_socket", washboardAssembly, 0, 0.31, 0.022);
  addSocket("thimble_hook_socket", washboardAssembly, -0.088, 0.486, 0.04);
  addSocket("lantern_bail_hang_socket", lanternAssembly, 0, 0.355, 0.018);
  addSocket("lantern_flame_socket", lanternAssembly, 0, 0.132, 0);

  root.add(washboardAssembly, thimbleRig, lanternAssembly);
  root.userData.sculptRuntime = runtime;
  root.userData.canonicalMeters = 0.62;

  return { root, washboardAssembly, thimbleRig, lanternAssembly, runtime };
}

/**
 * Standalone procedural factory (`skiffle-washboard`) with 26 multi-channel PBR parts
 * and 4 embedded `THREE.AnimationClip`s (`skiffle-scrape`, `idle`, `lantern-swing`, `craft-blowout`).
 */
export function createSkiffleWashboardModel(options?: ProceduralModelOptions): THREE.Group {
  const { root, washboardAssembly, thimbleRig, lanternAssembly } = createSkiffleWashboardParts(options);

  // Ensemble porch staging: angled skiffle washboard on left (-0.11m), brass barn lantern on right (+0.19m)
  const qBoardRest = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0.08, 0));
  const qBoardGrooveA = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0.13, -0.03));
  const qBoardGrooveB = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0.04, 0.03));
  washboardAssembly.position.set(-0.105, 0, 0);
  washboardAssembly.quaternion.copy(qBoardRest);

  thimbleRig.position.set(-0.095, 0.38, 0.042);
  lanternAssembly.position.set(0.185, 0, 0.025);

  const qLanternId = new THREE.Quaternion();
  const qLanternSwayL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, 0.06, -0.07));
  const qLanternSwayR = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.02, -0.06, 0.07));

  // 1. `skiffle-scrape`: brisk rhythmic thimble washboard rake across all 16 zinc corrugations!
  const skiffleScrapeClip = new THREE.AnimationClip("skiffle-scrape", 1.6, [
    new THREE.VectorKeyframeTrack(
      "Thimble_Scraper_Rig.position",
      [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6],
      [
        -0.115, 0.43, 0.032,
        -0.085, 0.19, 0.056,
        -0.105, 0.42, 0.034,
        -0.092, 0.2, 0.055,
        -0.12, 0.44, 0.031,
        -0.08, 0.185, 0.057,
        -0.108, 0.415, 0.035,
        -0.09, 0.21, 0.054,
        -0.115, 0.43, 0.032,
      ],
    ),
    new THREE.QuaternionKeyframeTrack(
      "Washboard_Assembly.quaternion",
      [0, 0.4, 0.8, 1.2, 1.6],
      [
        ...qBoardRest.toArray(),
        ...qBoardGrooveA.toArray(),
        ...qBoardGrooveB.toArray(),
        ...qBoardGrooveA.toArray(),
        ...qBoardRest.toArray(),
      ],
    ),
    new THREE.VectorKeyframeTrack(
      "Lantern_Warm_Kerosene_Flame.scale",
      [0, 0.4, 0.8, 1.2, 1.6],
      [1, 1, 1, 1.08, 1.16, 1.08, 0.95, 0.92, 0.95, 1.06, 1.12, 1.06, 1, 1, 1],
    ),
  ]);

  // 2. `idle`: calm winter porch breathing & warm lantern flame flicker
  const idleClip = new THREE.AnimationClip("idle", 3.2, [
    new THREE.VectorKeyframeTrack(
      "Thimble_Scraper_Rig.position",
      [0, 1.6, 3.2],
      [-0.095, 0.38, 0.042, -0.095, 0.388, 0.044, -0.095, 0.38, 0.042],
    ),
    new THREE.VectorKeyframeTrack(
      "Lantern_Warm_Kerosene_Flame.scale",
      [0, 0.8, 1.6, 2.4, 3.2],
      [1, 1, 1, 1.06, 1.14, 1.06, 0.96, 0.91, 0.96, 1.04, 1.1, 1.04, 1, 1, 1],
    ),
  ]);

  // 3. `lantern-swing`: porch wind lantern sway clip
  const lanternSwingClip = new THREE.AnimationClip("lantern-swing", 2.4, [
    new THREE.QuaternionKeyframeTrack(
      "Brass_Barn_Lantern_Assembly.quaternion",
      [0, 0.6, 1.2, 1.8, 2.4],
      [
        ...qLanternId.toArray(),
        ...qLanternSwayL.toArray(),
        ...qLanternId.toArray(),
        ...qLanternSwayR.toArray(),
        ...qLanternId.toArray(),
      ],
    ),
  ]);

  // 4. `craft-blowout`: animated exploded inspection clip separating washboard, decal, zinc plate, thimbles & lantern
  const blowoutClip = new THREE.AnimationClip("craft-blowout", 3.6, [
    new THREE.VectorKeyframeTrack(
      "Corrugated_Galvanized_Zinc_Plate.position",
      [0, 1.4, 2.2, 3.6],
      [0, 0.311, 0.003, 0, 0.311, 0.14, 0, 0.311, 0.14, 0, 0.311, 0.003],
    ),
    new THREE.VectorKeyframeTrack(
      "Studio404_Maker_Stamp_Decal.position",
      [0, 1.4, 2.2, 3.6],
      [0, 0.545, 0.0108, 0, 0.56, 0.19, 0, 0.56, 0.19, 0, 0.545, 0.0108],
    ),
    new THREE.VectorKeyframeTrack(
      "Lantern_Blown_Glass_Hurricane_Globe.position",
      [0, 1.4, 2.2, 3.6],
      [0, 0, 0, 0, 0.05, 0.14, 0, 0.05, 0.14, 0, 0, 0],
    ),
    new THREE.VectorKeyframeTrack(
      "Lantern_Sooted_Brass_Chimney_Hood.position",
      [0, 1.4, 2.2, 3.6],
      [0, 0, 0, 0, 0.12, 0, 0, 0.12, 0, 0, 0, 0],
    ),
  ]);

  root.animations = [skiffleScrapeClip, idleClip, lanternSwingClip, blowoutClip];
  return root;
}
