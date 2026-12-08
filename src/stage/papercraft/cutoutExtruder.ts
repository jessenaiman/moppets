/**
 * 5-Layer Physical Cardstock Extruder (`CutoutExtruder`) for Studio 404.
 *
 * Adapted to TypeScript from `Raymondbuilt/papercraft-scrollytelling` (`lib/cutout-extruder.js`):
 *  - Extrudes any transparent comic-lineart / gouache texture into a tactile 5-layer cardboard
 *    sandwich: matte paper-grained front face, pale scissor-cut rim (`#fff5e4`), 3 corrugated
 *    dark kraft core slices (`#3a2a1e`), and a cream cardstock back (`#e9dcc4`).
 *  - Enforces `group.rotation.order = "YXZ"` so X-hinge pop-up folding always runs BEFORE Y-yaw,
 *    preventing angled flats from clipping diagonally through the stage floor when folded flat.
 *  - Attaches an alpha-tested `MeshDepthMaterial` so `DirectionalLight` casts crisp scissor-cut
 *    silhouette shadows across the stage deck and blueprint floor.
 */
import * as THREE from "three";

export interface CardstockConfig {
  readonly texture: THREE.Texture;
  /** Optional selective alpha-masked emissive texture (`#000000` on matte paper, RGB on glowing screens/LEDs). */
  readonly emissiveMap?: THREE.Texture | null;
  readonly aspect?: number;
  readonly height?: number;
  readonly thickness?: number;
  readonly emissiveIntensity?: number;
  readonly emissiveColor?: number | string;
  readonly anchor?: "bottom" | "center" | "left" | "right";
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly opacity?: number;
  readonly fadeable?: boolean;
}

export interface ExtrudedCardGroup extends THREE.Group {
  userData: {
    cardSize: { width: number; height: number; thickness: number };
    frontMesh: THREE.Mesh;
    frontMat: THREE.MeshStandardMaterial;
    rimMat: THREE.MeshStandardMaterial;
    coreMat: THREE.MeshStandardMaterial;
    backMat: THREE.MeshStandardMaterial;
    depthMat: THREE.MeshDepthMaterial;
    fadeMaterials: THREE.MeshStandardMaterial[];
  };
}

let sharedPaperBump: THREE.CanvasTexture | null = null;

export function getSharedPaperGrainTexture(size = 256): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (sharedPaperBump) return sharedPaperBump;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deterministic PRNG so offline video exports never shimmer between runs.
  let seed = 4041994;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = 118 + Math.floor(rand() * 24);
    d[i] = n;
    d[i + 1] = n;
    d[i + 2] = n;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 22;
    const ang = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;
  sharedPaperBump = tex;
  return tex;
}

export class CutoutExtruder {
  private readonly defaultThickness: number;
  private readonly paperBump: THREE.CanvasTexture | null;

  constructor(options: { thickness?: number } = {}) {
    this.defaultThickness = options.thickness ?? 0.048;
    this.paperBump = getSharedPaperGrainTexture(256);
  }

  createCard(cfg: CardstockConfig): ExtrudedCardGroup {
    const {
      texture,
      emissiveMap = null,
      aspect = 1,
      height = 1.0,
      thickness = this.defaultThickness,
      emissiveIntensity = 0,
      emissiveColor = emissiveMap ? 0xffffff : 0xffd28a,
      anchor = "bottom",
      castShadow = true,
      receiveShadow = true,
      opacity = 1.0,
      fadeable = false,
    } = cfg;

    const width = height * aspect;
    const group = new THREE.Group() as ExtrudedCardGroup;
    // CRITICAL ('YXZ'): local X-hinge fold executes BEFORE vertical Y-yaw so angled flats
    // lie 100% coplanar on the tabletop without slicing underground.
    group.rotation.order = "YXZ";

    const geo = new THREE.PlaneGeometry(width, height);
    if (anchor === "bottom") {
      geo.translate(0, height * 0.5, 0);
    } else if (anchor === "left") {
      geo.translate(width * 0.5, height * 0.5, 0);
    } else if (anchor === "right") {
      geo.translate(-width * 0.5, height * 0.5, 0);
    }

    const useTrans = fadeable || opacity < 0.99;
    const alphaTest = useTrans ? 0.32 : 0.4;

    const useFiveLayer = thickness > 0.02;
    const frontMat = new THREE.MeshStandardMaterial({
      map: texture,
      alphaTest,
      transparent: useTrans,
      opacity,
      roughness: 1.0,
      metalness: 0.0,
      ...(this.paperBump ? { bumpMap: this.paperBump, bumpScale: 0.011 } : {}),
      emissive: new THREE.Color(emissiveColor),
      ...(emissiveIntensity > 0 ? { emissiveMap: emissiveMap ?? texture } : {}),
      emissiveIntensity,
      side: useFiveLayer ? THREE.FrontSide : THREE.DoubleSide,
    });

    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: texture,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
    });

    const frontMesh = new THREE.Mesh(geo, frontMat);
    frontMesh.position.z = useFiveLayer ? thickness * 0.44 : 0;
    frontMesh.castShadow = castShadow;
    frontMesh.receiveShadow = receiveShadow;
    frontMesh.customDepthMaterial = depthMat;
    group.add(frontMesh);

    let rimMat = frontMat;
    let coreMat = frontMat;
    let backMat = frontMat;
    const fadeMaterials = [frontMat];
    if (useFiveLayer) {
      // 5-layer cardstock sandwich (`look.md` Law 3): darkened brown kraft layers, zero pale overhang halo
      rimMat = new THREE.MeshStandardMaterial({
        map: texture,
        color: new THREE.Color(0x6b4e38),
        alphaTest,
        transparent: useTrans,
        opacity,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      coreMat = new THREE.MeshStandardMaterial({
        map: texture,
        color: new THREE.Color(0x4a3525),
        alphaTest,
        transparent: useTrans,
        opacity,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      backMat = new THREE.MeshStandardMaterial({
        map: texture,
        color: new THREE.Color(0x362519),
        alphaTest,
        transparent: useTrans,
        opacity,
        roughness: 1.0,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });

      const layerSpecs: ReadonlyArray<{ z: number; mat: THREE.MeshStandardMaterial }> = [
        { z: thickness * 0.22, mat: rimMat },
        { z: 0, mat: coreMat },
        { z: -thickness * 0.22, mat: rimMat },
        { z: -thickness * 0.44, mat: backMat },
      ];
      for (const l of layerSpecs) {
        const layerMesh = new THREE.Mesh(geo, l.mat);
        layerMesh.position.z = l.z;
        layerMesh.castShadow = false;
        layerMesh.receiveShadow = l.z < 0;
        group.add(layerMesh);
      }
      fadeMaterials.push(rimMat, coreMat, backMat);
    }

    group.userData = {
      cardSize: { width, height, thickness },
      frontMesh,
      frontMat,
      rimMat,
      coreMat,
      backMat,
      depthMat,
      fadeMaterials,
    };
    return group;
  }

  updateCardTexture(card: ExtrudedCardGroup, texture: THREE.Texture): void {
    const u = card.userData;
    u.frontMat.map = texture;
    u.rimMat.map = texture;
    u.coreMat.map = texture;
    u.backMat.map = texture;
    u.depthMat.map = texture;
    if (u.frontMat.emissiveIntensity > 0) {
      u.frontMat.emissiveMap = texture;
    }
    u.frontMat.needsUpdate = true;
    u.rimMat.needsUpdate = true;
    u.coreMat.needsUpdate = true;
    u.backMat.needsUpdate = true;
    u.depthMat.needsUpdate = true;
  }

  disposeCard(card: ExtrudedCardGroup): void {
    const u = card.userData;
    u.frontMesh.geometry.dispose();
    for (const m of u.fadeMaterials) m.dispose();
    u.depthMat.dispose();
  }
}
