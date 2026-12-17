import * as THREE from 'three';

export interface WattPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
}

export interface WattMaterials {
  bakelite: THREE.MeshPhysicalMaterial;
  bakeliteDark: THREE.MeshPhysicalMaterial;
  creamAbs: THREE.MeshStandardMaterial;
  oliveCanvas: THREE.MeshStandardMaterial;
  tanCorduroy: THREE.MeshStandardMaterial;
  indigoDenim: THREE.MeshStandardMaterial;
  agedBrass: THREE.MeshStandardMaterial;
  agedCopper: THREE.MeshStandardMaterial;
  blackenedBrass: THREE.MeshStandardMaterial;
  bronzeMesh: THREE.MeshStandardMaterial;
  bellowsRubber: THREE.MeshStandardMaterial;
  heatShrink: THREE.MeshStandardMaterial;
  glassEye: THREE.MeshPhysicalMaterial;
  lensBarrel: THREE.MeshPhysicalMaterial;
  redRocker: THREE.MeshPhysicalMaterial;
  tubeGlow: THREE.MeshStandardMaterial;
  sneakerOrange: THREE.MeshStandardMaterial;
  sneakerNavy: THREE.MeshStandardMaterial;
  sneakerSole: THREE.MeshStandardMaterial;
  leatherBelt: THREE.MeshStandardMaterial;
}

const loader = new THREE.TextureLoader();

function loadTex(url: string, srgb: boolean, repeatX = 1, repeatY = 1): THREE.Texture {
  const tex = loader.load(url);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  // TextureLoader marks the texture ready after image decode.
  return tex;
}

function loadPbrSet(folder: string, repeatX = 1, repeatY = 1): WattPbrSet {
  const base = `${import.meta.env.BASE_URL}studio404/watt/pbr/${folder}`;
  return {
    map: loadTex(`${base}/baseColor.png`, true, repeatX, repeatY),
    normalMap: loadTex(`${base}/normal.png`, false, repeatX, repeatY),
    roughnessMap: loadTex(`${base}/roughness.png`, false, repeatX, repeatY),
    aoMap: loadTex(`${base}/ao.png`, false, repeatX, repeatY),
  };
}

export function createWattMaterials(): WattMaterials {
  const bakeliteTex = loadPbrSet('bakelite_phenolic', 1.5, 1.5);
  const absTex = loadPbrSet('cream_abs_aged', 1.2, 1.8);
  const canvasTex = loadPbrSet('olive_chore_canvas', 2.6, 2.6);
  const cordTex = loadPbrSet('tan_collar_corduroy', 2.4, 2.0);
  const denimTex = loadPbrSet('indigo_selvedge_denim', 2.4, 2.4);
  const brassTex = loadPbrSet('aged_brass_copper', 1.5, 1.5);

  return {
    bakelite: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: bakeliteTex.map,
      normalMap: bakeliteTex.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: bakeliteTex.roughnessMap,
      roughness: 0.73,
      metalness: 0.03,
      clearcoat: 0.15,
      clearcoatRoughness: 0.43,
      aoMap: bakeliteTex.aoMap,
      aoMapIntensity: 0.45,
    }),
    bakeliteDark: new THREE.MeshPhysicalMaterial({
      color: 0x36241a,
      normalMap: bakeliteTex.normalMap,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    }),
    creamAbs: new THREE.MeshStandardMaterial({
      color: 0xe3cdb2,
      map: absTex.map,
      normalMap: absTex.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: absTex.roughnessMap,
      roughness: 0.52,
      metalness: 0.02,
      aoMap: absTex.aoMap,
      aoMapIntensity: 0.5,
    }),
    oliveCanvas: new THREE.MeshStandardMaterial({
      color: 0xddd9c7,
      map: canvasTex.map,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: canvasTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      aoMap: canvasTex.aoMap,
      aoMapIntensity: 0.65,
      side: THREE.DoubleSide,
    }),
    tanCorduroy: new THREE.MeshStandardMaterial({
      color: 0xdcb696,
      map: cordTex.map,
      normalMap: cordTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: cordTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      aoMap: cordTex.aoMap,
      aoMapIntensity: 0.72,
      side: THREE.DoubleSide,
    }),
    indigoDenim: new THREE.MeshStandardMaterial({
      color: 0xa6afbf,
      map: denimTex.map,
      normalMap: denimTex.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: denimTex.roughnessMap,
      roughness: 0.90,
      metalness: 0.0,
      aoMap: denimTex.aoMap,
      aoMapIntensity: 0.65,
    }),
    agedBrass: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brassTex.map,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: brassTex.roughnessMap,
      roughness: 0.68,
      metalness: 0.86,
      aoMap: brassTex.aoMap,
      aoMapIntensity: 0.5,
    }),
    agedCopper: new THREE.MeshStandardMaterial({
      color: 0xd98a5f,
      map: brassTex.map,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: brassTex.roughnessMap,
      roughness: 0.62,
      metalness: 0.88,
    }),
    blackenedBrass: new THREE.MeshStandardMaterial({
      color: 0x262421,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.38,
      metalness: 0.82,
    }),
    bronzeMesh: new THREE.MeshStandardMaterial({
      color: 0x8e6b43,
      roughness: 0.55,
      metalness: 0.75,
    }),
    bellowsRubber: new THREE.MeshStandardMaterial({
      color: 0x201c1e,
      roughness: 0.44,
      metalness: 0.04,
    }),
    heatShrink: new THREE.MeshStandardMaterial({
      color: 0x17181b,
      roughness: 0.78,
      metalness: 0.02,
    }),
    glassEye: new THREE.MeshPhysicalMaterial({
      color: 0x0b0b0d,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.95,
    }),
    lensBarrel: new THREE.MeshPhysicalMaterial({
      color: 0x121316,
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 0.65,
      clearcoatRoughness: 0.15,
    }),
    redRocker: new THREE.MeshPhysicalMaterial({
      color: 0xe03131,
      emissive: new THREE.Color(0xb81a1a),
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.0,
      transmission: 0.35,
      thickness: 0.04,
      clearcoat: 0.85,
    }),
    tubeGlow: new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: new THREE.Color(0xff8c1a),
      emissiveIntensity: 2.2,
      roughness: 0.3,
    }),
    sneakerOrange: new THREE.MeshStandardMaterial({
      color: 0xdc8549,
      map: canvasTex.map,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.88,
      metalness: 0.0,
    }),
    sneakerNavy: new THREE.MeshStandardMaterial({
      color: 0x2c3b55,
      map: canvasTex.map,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.88,
      metalness: 0.0,
    }),
    sneakerSole: new THREE.MeshStandardMaterial({
      color: 0xc9b396,
      roughness: 0.72,
      metalness: 0.0,
    }),
    leatherBelt: new THREE.MeshStandardMaterial({
      color: 0x5c3620,
      roughness: 0.62,
      metalness: 0.04,
    }),
  };
}
