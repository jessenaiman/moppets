import * as THREE from "three";

export interface WattPbrSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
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
  slotDark: THREE.MeshStandardMaterial;
  cavityDark: THREE.MeshStandardMaterial;
  patchGold: THREE.MeshStandardMaterial;
  wireMats: THREE.MeshStandardMaterial[];
}

function makeNoiseRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildProceduralPbrSet(
  baseHex: number,
  pattern: "bakelite" | "abs" | "canvas" | "corduroy" | "denim" | "brass",
  repeatX: number,
  repeatY: number,
  seed: number,
): WattPbrSet {
  const size = 128;
  const colCanvas = document.createElement("canvas");
  const nrmCanvas = document.createElement("canvas");
  const rghCanvas = document.createElement("canvas");
  colCanvas.width = nrmCanvas.width = rghCanvas.width = size;
  colCanvas.height = nrmCanvas.height = rghCanvas.height = size;

  const colCtx = colCanvas.getContext("2d")!;
  const nrmCtx = nrmCanvas.getContext("2d")!;
  const rghCtx = rghCanvas.getContext("2d")!;

  const baseColor = new THREE.Color(baseHex);
  const br = Math.round(baseColor.r * 255);
  const bg = Math.round(baseColor.g * 255);
  const bb = Math.round(baseColor.b * 255);

  const colImg = colCtx.createImageData(size, size);
  const nrmImg = nrmCtx.createImageData(size, size);
  const rghImg = rghCtx.createImageData(size, size);
  const rand = makeNoiseRng(seed);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = (rand() - 0.5) * 0.08;
      let shade = 1.0 + n;
      let nx = 0;
      let ny = 0;
      let rough = 0.65;

      if (pattern === "canvas") {
        const warp = Math.sin((x / size) * Math.PI * 32) * 0.04;
        const weft = Math.sin((y / size) * Math.PI * 32) * 0.04;
        shade += warp + weft;
        nx = Math.cos((x / size) * Math.PI * 32) * 0.18;
        ny = Math.cos((y / size) * Math.PI * 32) * 0.18;
        rough = 0.88 + n * 0.5;
      } else if (pattern === "corduroy") {
        const wale = Math.sin((x / size) * Math.PI * 24);
        shade += wale * 0.11;
        nx = Math.cos((x / size) * Math.PI * 24) * 0.35;
        rough = 0.92 - wale * 0.06;
      } else if (pattern === "denim") {
        const twill = Math.sin(((x + y) / size) * Math.PI * 28);
        shade += twill * 0.06;
        nx = twill * 0.22;
        ny = twill * 0.22;
        rough = 0.88 + n * 0.4;
      } else if (pattern === "brass") {
        const brush = Math.sin((y / size) * Math.PI * 40) * 0.03 + n * 0.6;
        shade += brush;
        ny = Math.cos((y / size) * Math.PI * 40) * 0.14;
        rough = 0.42 + n * 0.6;
      } else if (pattern === "bakelite") {
        const fleck = rand() > 0.94 ? 0.08 : 0;
        shade += fleck + n * 0.4;
        rough = 0.38 + n * 0.3;
      } else {
        shade += n * 0.35;
        rough = 0.5 + n * 0.3;
      }

      colImg.data[idx] = THREE.MathUtils.clamp(Math.round(br * shade), 0, 255);
      colImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(bg * shade), 0, 255);
      colImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(bb * shade), 0, 255);
      colImg.data[idx + 3] = 255;

      nrmImg.data[idx] = THREE.MathUtils.clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      nrmImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      nrmImg.data[idx + 2] = 245;
      nrmImg.data[idx + 3] = 255;

      const rByte = THREE.MathUtils.clamp(Math.round(rough * 255), 0, 255);
      rghImg.data[idx] = rByte;
      rghImg.data[idx + 1] = rByte;
      rghImg.data[idx + 2] = rByte;
      rghImg.data[idx + 3] = 255;
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  nrmCtx.putImageData(nrmImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);

  const prep = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: prep(colCanvas, true),
    normalMap: prep(nrmCanvas, false),
    roughnessMap: prep(rghCanvas, false),
  };
}

export function createWattMaterials(): WattMaterials {
  const bakeliteTex = buildProceduralPbrSet(0x4a3529, "bakelite", 1.5, 1.5, 4041);
  const absTex = buildProceduralPbrSet(0xdfd5c3, "abs", 1.2, 1.8, 4042);
  const canvasTex = buildProceduralPbrSet(0x6a6c52, "canvas", 2.6, 2.6, 4043);
  const cordTex = buildProceduralPbrSet(0xb68b59, "corduroy", 2.4, 2.0, 4044);
  const denimTex = buildProceduralPbrSet(0x2b3e5e, "denim", 2.4, 2.4, 4045);
  const brassTex = buildProceduralPbrSet(0xb59449, "brass", 1.5, 1.5, 4046);

  const wirePalette = [
    0xe03131, 0xf08c00, 0xfcc419, 0x2b8a3e, 0x1c7ed6, 0x7048e8, 0xd6336c, 0x1098ad,
  ];

  return {
    bakelite: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: bakeliteTex.map,
      normalMap: bakeliteTex.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: bakeliteTex.roughnessMap,
      roughness: 0.42,
      metalness: 0.03,
      clearcoat: 0.34,
      clearcoatRoughness: 0.3,
    }),
    bakeliteDark: new THREE.MeshPhysicalMaterial({
      color: 0x36241a,
      normalMap: bakeliteTex.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    }),
    creamAbs: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: absTex.map,
      normalMap: absTex.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: absTex.roughnessMap,
      roughness: 0.52,
      metalness: 0.02,
    }),
    oliveCanvas: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: canvasTex.map,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: canvasTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    tanCorduroy: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cordTex.map,
      normalMap: cordTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: cordTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    indigoDenim: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: denimTex.map,
      normalMap: denimTex.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: denimTex.roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
    }),
    agedBrass: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brassTex.map,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: brassTex.roughnessMap,
      roughness: 0.44,
      metalness: 0.86,
    }),
    agedCopper: new THREE.MeshStandardMaterial({
      color: 0xd98a5f,
      map: brassTex.map,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughnessMap: brassTex.roughnessMap,
      roughness: 0.42,
      metalness: 0.88,
    }),
    blackenedBrass: new THREE.MeshStandardMaterial({
      color: 0x262421,
      normalMap: brassTex.normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.38,
      metalness: 0.82,
    }),
    bronzeMesh: new THREE.MeshStandardMaterial({
      color: 0x8e6b43,
      roughness: 0.55,
      metalness: 0.75,
    }),
    bellowsRubber: new THREE.MeshStandardMaterial({
      color: 0x1b1c1f,
      roughness: 0.68,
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
      color: 0xd15b2e,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.88,
      metalness: 0.0,
    }),
    sneakerNavy: new THREE.MeshStandardMaterial({
      color: 0x2c3b55,
      normalMap: canvasTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.88,
      metalness: 0.0,
    }),
    sneakerSole: new THREE.MeshStandardMaterial({
      color: 0xdfd6c7,
      roughness: 0.72,
      metalness: 0.0,
    }),
    leatherBelt: new THREE.MeshStandardMaterial({
      color: 0x5c3620,
      roughness: 0.62,
      metalness: 0.04,
    }),
    slotDark: new THREE.MeshStandardMaterial({
      color: 0x161412,
      roughness: 0.9,
    }),
    cavityDark: new THREE.MeshStandardMaterial({
      color: 0x0e0c0a,
      roughness: 0.9,
    }),
    patchGold: new THREE.MeshStandardMaterial({
      color: 0xf0b43c,
      roughness: 0.65,
    }),
    wireMats: wirePalette.map(
      (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.36, metalness: 0.04 }),
    ),
  };
}
