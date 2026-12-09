/**
 * Continuous zero-gap 2K double-sided cardstock `THREE.SkinnedMesh` rig for Tabby in Paper tier (`moppet-choir-e9b.17`).
 *
 * Built directly from the live EffectCraft 2K Puppet-Pin + Track-Matte project
 * (`public/cast/tabby/tabby-puppet.ecproj` -> `public/cast/tabby/tabby-puppet-mesh.json`):
 *  - Double-sided 2K cardstock sandwich (`hero_front_blank_screen_2k.png` front + `hero_back_2k.png` true 180° bolted steel backplate + pale cut-cardstock boundary rim) sharing one `THREE.Skeleton`
 *  - Separate 3-bone back-layer studio IDC ribbon-cable tail (`tail_ribbon_2k.png`) with canonical `0.14 s` cascaded follow-through lag (`Tabby.designcraft` p.7)
 *  - Real VFX Screen Replacement (`screen_track_matte_2k.png` Alpha Track Matte + `bezel_glass_holdout_2k.png` Cracked-Glass Holdout Matte) anchored to the Starch-rigid `head` bone (zero phoneme viseme stickers)
 *  - Planted `Y = 0` soles during idle & singing + `papercraft/references/motion.md` §8 linear-stance gait (`1 - 2*u`, zero `cos(phase)` foot-skating)
 */
import * as THREE from "three";
import type { PerformerUpdateInput } from "../actors/actorShared.ts";
import { naturalBlinkAmountAt } from "../visemeMapper.ts";

interface PuppetBoneSpec {
  readonly id: string;
  readonly parent: string | null;
  readonly x: number;
  readonly y: number;
}

interface TailRibbonMeshSpec {
  readonly texture: string;
  readonly followLagSec: number;
  readonly vertexCount: number;
  readonly positionsXY: readonly number[];
  readonly uvs: readonly number[];
  readonly indices: readonly number[];
  readonly boundaryEdges: readonly number[];
  readonly skinIndices: readonly number[];
  readonly skinWeights: readonly number[];
  readonly bones: readonly PuppetBoneSpec[];
}

interface ScreenRegionSpec {
  readonly bone: string;
  readonly imageSize: readonly [number, number];
  readonly bezelPx: readonly [number, number, number, number];
  readonly leftEyeCenterPx: readonly [number, number];
  readonly rightEyeCenterPx: readonly [number, number];
  readonly eyeRadiusPx: readonly [number, number];
  readonly mouthCenterPx: readonly [number, number];
  readonly mouthHalfSizePx: readonly [number, number];
}

interface TabbyPuppetMeshJson {
  readonly schema: string;
  readonly version: number;
  readonly texture: string;
  readonly backTexture: string;
  readonly glowMask: string;
  readonly screenTrackMatte: string;
  readonly bezelGlassHoldout: string;
  readonly imageSize: readonly [number, number];
  readonly aspect: number;
  readonly cardThickness: number;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly positionsXY: readonly number[];
  readonly uvs: readonly number[];
  readonly indices: readonly number[];
  readonly boundaryEdges: readonly number[];
  readonly skinIndices: readonly number[];
  readonly skinWeights: readonly number[];
  readonly bones: readonly PuppetBoneSpec[];
  readonly tailRibbon: TailRibbonMeshSpec;
  readonly screenRegion: ScreenRegionSpec;
}

export interface TabbyPuppetPoseInput {
  readonly inp: PerformerUpdateInput;
  readonly gaitGo: number;
  readonly gaitPhase: number;
  readonly dt: number;
}

const MESH_JSON_URL = "/cast/tabby/tabby-puppet-mesh.json";

let meshJsonPromise: Promise<TabbyPuppetMeshJson | null> | null = null;
const texCache = new Map<string, THREE.Texture>();
const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
const texLoader = typeof THREE !== "undefined" ? new THREE.TextureLoader() : null;

function loadSharedTexture(url: string, onReady?: (tex: THREE.Texture) => void): THREE.Texture | null {
  const cached = texCache.get(url);
  if (cached) {
    onReady?.(cached);
    return cached;
  }
  if (!texLoader || typeof Image === "undefined") return null;
  const tex = texLoader.load(url, (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.anisotropy = 4;
    loaded.needsUpdate = true;
    onReady?.(loaded);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(url, tex);
  return tex;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  const existing = imgCache.get(url);
  if (existing) return existing;
  if (typeof Image === "undefined") return Promise.resolve(null);
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  imgCache.set(url, p);
  return p;
}

function loadTabbyPuppetMeshJson(): Promise<TabbyPuppetMeshJson | null> {
  if (meshJsonPromise) return meshJsonPromise;
  if (typeof fetch !== "function") return Promise.resolve(null);
  meshJsonPromise = fetch(MESH_JSON_URL)
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as TabbyPuppetMeshJson;
      return data?.schema === "studio404.effectcraftPuppetMesh" ? data : null;
    })
    .catch(() => null);
  return meshJsonPromise;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

interface BoneChannelState {
  x: number;
  y: number;
  rotZ: number;
}

function stepFollow(
  cur: BoneChannelState,
  targetX: number,
  targetY: number,
  targetRotZ: number,
  rate: number,
  dt: number,
): void {
  const k = 1 - Math.exp(-rate * dt);
  cur.x += (targetX - cur.x) * k;
  cur.y += (targetY - cur.y) * k;
  cur.rotZ += (targetRotZ - cur.rotZ) * k;
}

/**
 * `papercraft/references/motion.md` §8 linear-stance gait:
 *  - `u in [0, 1)` STANCE: linear `1 - 2*u` planted at `y = 0` (zero `cos(phase)` foot-skating!)
 *  - `u in [1, 2)` SWING : smooth cosine forward return + sine arc lift
 */
function linearStanceFootStep(phase: number, sideOffset: number): { x: number; y: number; tilt: number } {
  const twoPi = Math.PI * 2;
  const wrapped = (((phase + sideOffset) % twoPi) + twoPi) % twoPi;
  const u = wrapped / Math.PI;
  if (u < 1) {
    return { x: 1 - 2 * u, y: 0, tilt: 0 };
  }
  const s = (u - 1) * Math.PI;
  return { x: -Math.cos(s), y: Math.sin(s), tilt: Math.sin(s) };
}

/**
 * Build a 3-group (`[frontMat, backMat, rimMat]`) double-sided cardstock `BufferGeometry`
 * where front (`+t/2`), 180° flipped-U back (`-t/2`), and pale cut-paper boundary rim
 * inherit identical `skinIndex` / `skinWeight` attributes so they deform with zero seam.
 */
function buildCardstockSkinnedGeometry(opts: {
  vertexCount: number;
  positionsXY: readonly number[];
  uvs: readonly number[];
  indices: readonly number[];
  boundaryEdges: readonly number[];
  skinIndices: readonly number[];
  skinWeights: readonly number[];
  thickness: number;
  flipBackU: boolean;
}): THREE.BufferGeometry {
  const { vertexCount: n, positionsXY, uvs, indices, boundaryEdges, skinIndices, skinWeights, thickness, flipBackU } =
    opts;
  const halfT = thickness * 0.5;
  const edgeSegs = Math.floor(boundaryEdges.length / 2);
  const totalVerts = n * 2 + edgeSegs * 4;

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const skinIdxArr = new Uint16Array(totalVerts * 4);
  const skinWgtArr = new Float32Array(totalVerts * 4);

  // Front vertices [0 .. n-1] at +halfT, Back vertices [n .. 2n-1] at -halfT
  for (let i = 0; i < n; i++) {
    const x = positionsXY[i * 2];
    const y = positionsXY[i * 2 + 1];
    const u = uvs[i * 2];
    const v = uvs[i * 2 + 1];

    posArr[i * 3] = x;
    posArr[i * 3 + 1] = y;
    posArr[i * 3 + 2] = halfT;
    normArr[i * 3 + 2] = 1;
    uvArr[i * 2] = u;
    uvArr[i * 2 + 1] = v;

    const bi = n + i;
    posArr[bi * 3] = x;
    posArr[bi * 3 + 1] = y;
    posArr[bi * 3 + 2] = -halfT;
    normArr[bi * 3 + 2] = -1;
    uvArr[bi * 2] = flipBackU ? 1 - u : u;
    uvArr[bi * 2 + 1] = v;

    for (let k = 0; k < 4; k++) {
      skinIdxArr[i * 4 + k] = skinIndices[i * 4 + k];
      skinWgtArr[i * 4 + k] = skinWeights[i * 4 + k];
      skinIdxArr[bi * 4 + k] = skinIndices[i * 4 + k];
      skinWgtArr[bi * 4 + k] = skinWeights[i * 4 + k];
    }
  }

  // Boundary cut-cardstock rim quads [2n .. 2n + 4*edgeSegs - 1]
  let rv = n * 2;
  for (let e = 0; e < edgeSegs; e++) {
    const a = boundaryEdges[e * 2];
    const b = boundaryEdges[e * 2 + 1];
    const ax = positionsXY[a * 2];
    const ay = positionsXY[a * 2 + 1];
    const bx = positionsXY[b * 2];
    const by = positionsXY[b * 2 + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dy / len;
    const ny = -dx / len;

    const quadSrc: ReadonlyArray<readonly [number, number, number]> = [
      [a, ax, ay], // front a
      [b, bx, by], // front b
      [b, bx, by], // back b
      [a, ax, ay], // back a
    ];
    for (let q = 0; q < 4; q++) {
      const [srcIdx, qx, qy] = quadSrc[q];
      const vi = rv + q;
      posArr[vi * 3] = qx;
      posArr[vi * 3 + 1] = qy;
      posArr[vi * 3 + 2] = q < 2 ? halfT : -halfT;
      normArr[vi * 3] = nx;
      normArr[vi * 3 + 1] = ny;
      normArr[vi * 3 + 2] = 0;
      uvArr[vi * 2] = q === 1 || q === 2 ? 1 : 0;
      uvArr[vi * 2 + 1] = q < 2 ? 1 : 0;
      for (let k = 0; k < 4; k++) {
        skinIdxArr[vi * 4 + k] = skinIndices[srcIdx * 4 + k];
        skinWgtArr[vi * 4 + k] = skinWeights[srcIdx * 4 + k];
      }
    }
    rv += 4;
  }

  const triIndices = new Uint32Array(indices.length * 2 + edgeSegs * 6);
  let ptr = 0;
  // Group 0: Front (+Z facing -> enforce positive 2D CCW area in Y-up stage coordinates!)
  const frontStart = ptr;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i];
    const i1 = indices[i + 1];
    const i2 = indices[i + 2];
    const ax = positionsXY[i0 * 2];
    const ay = positionsXY[i0 * 2 + 1];
    const bx = positionsXY[i1 * 2];
    const by = positionsXY[i1 * 2 + 1];
    const cx = positionsXY[i2 * 2];
    const cy = positionsXY[i2 * 2 + 1];
    const crossZ = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (crossZ >= 0) {
      triIndices[ptr++] = i0;
      triIndices[ptr++] = i1;
      triIndices[ptr++] = i2;
    } else {
      triIndices[ptr++] = i0;
      triIndices[ptr++] = i2;
      triIndices[ptr++] = i1;
    }
  }
  const frontCount = ptr - frontStart;

  // Group 1: Back (-Z facing -> exact opposite winding of Front so FrontSide faces -Z cleanly!)
  const backStart = ptr;
  for (let i = frontStart; i < frontStart + frontCount; i += 3) {
    triIndices[ptr++] = n + triIndices[i];
    triIndices[ptr++] = n + triIndices[i + 2];
    triIndices[ptr++] = n + triIndices[i + 1];
  }
  const backCount = ptr - backStart;

  // Group 2: Cut-cardstock rim
  const rimStart = ptr;
  for (let e = 0; e < edgeSegs; e++) {
    const base = n * 2 + e * 4;
    triIndices[ptr++] = base;
    triIndices[ptr++] = base + 1;
    triIndices[ptr++] = base + 2;
    triIndices[ptr++] = base;
    triIndices[ptr++] = base + 2;
    triIndices[ptr++] = base + 3;
  }
  const rimCount = ptr - rimStart;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIdxArr, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWgtArr, 4));
  geo.setIndex(new THREE.BufferAttribute(triIndices, 1));
  geo.clearGroups();
  geo.addGroup(frontStart, frontCount, 0);
  geo.addGroup(backStart, backCount, 1);
  geo.addGroup(rimStart, rimCount, 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export class TabbyPuppetMesh3D {
  readonly root = new THREE.Group();
  private bodyMesh: THREE.SkinnedMesh | null = null;
  private frontMat: THREE.MeshStandardMaterial | null = null;
  private backMat: THREE.MeshStandardMaterial | null = null;
  private rimMat: THREE.MeshStandardMaterial | null = null;
  private bodyGeo: THREE.BufferGeometry | null = null;
  private bonesById = new Map<string, { bone: THREE.Bone; restLocalX: number; restLocalY: number }>();

  private tailMesh: THREE.SkinnedMesh | null = null;
  private tailGeo: THREE.BufferGeometry | null = null;
  private tailFrontMat: THREE.MeshStandardMaterial | null = null;
  private tailRimMat: THREE.MeshStandardMaterial | null = null;
  private tailBonesById = new Map<string, { bone: THREE.Bone; restLocalX: number; restLocalY: number }>();

  // VFX Screen Replacement (`screen_track_matte_2k.png` Track Matte + `bezel_glass_holdout_2k.png` Holdout Matte)
  private screenInsertMesh: THREE.Mesh | null = null;
  private screenInsertMat: THREE.MeshBasicMaterial | null = null;
  private screenCanvas: HTMLCanvasElement | null = null;
  private screenCtx: CanvasRenderingContext2D | null = null;
  private screenTex: THREE.CanvasTexture | null = null;
  private trackMatteImg: HTMLImageElement | null = null;
  private screenSpec: ScreenRegionSpec | null = null;
  private holdoutMesh: THREE.Mesh | null = null;
  private holdoutMat: THREE.MeshStandardMaterial | null = null;

  private mouthEnvelope = 0;
  private lastScreenDrawSec = -10;
  private lastScreenSignature = "";

  private readonly earLFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly earRFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly elbowLFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly handLFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly elbowRFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly handRFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };

  // Canonical 0.14s Follow-Through cascade on Tabby's studio IDC ribbon-cable tail (`Tabby.designcraft` p.7)
  private readonly tailBaseFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly tailMidFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };
  private readonly tailTipFollow: BoneChannelState = { x: 0, y: 0, rotZ: 0 };

  private ready = false;
  private disposed = false;

  constructor(private readonly castId: string, onReady?: () => void) {
    this.root.name = "tabby:effectcraft-puppet-2k";
    void this.init(onReady);
  }

  get isReady(): boolean {
    return this.ready;
  }

  private async init(onReady?: () => void): Promise<void> {
    const spec = await loadTabbyPuppetMeshJson();
    if (!spec || this.disposed) return;

    const cardT = spec.cardThickness || 0.018;
    const bodyGeo = buildCardstockSkinnedGeometry({
      vertexCount: spec.vertexCount,
      positionsXY: spec.positionsXY,
      uvs: spec.uvs,
      indices: spec.indices,
      boundaryEdges: spec.boundaryEdges ?? [],
      skinIndices: spec.skinIndices,
      skinWeights: spec.skinWeights,
      thickness: cardT,
      flipBackU: true,
    });
    this.bodyGeo = bodyGeo;

    const frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: false,
      alphaTest: 0.38,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.FrontSide,
      emissive: new THREE.Color("#3ef0be"),
      emissiveIntensity: 0.45,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: false,
      alphaTest: 0.38,
      roughness: 0.84,
      metalness: 0.14,
      side: THREE.FrontSide,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#e6d8c0"),
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.frontMat = frontMat;
    this.backMat = backMat;
    this.rimMat = rimMat;

    loadSharedTexture(spec.texture, (tex) => {
      if (this.disposed) return;
      frontMat.map = tex;
      frontMat.needsUpdate = true;
    });
    if (spec.backTexture) {
      loadSharedTexture(spec.backTexture, (tex) => {
        if (this.disposed) return;
        backMat.map = tex;
        backMat.needsUpdate = true;
      });
    }
    if (spec.glowMask) {
      loadSharedTexture(spec.glowMask, (tex) => {
        if (this.disposed) return;
        frontMat.emissiveMap = tex;
        frontMat.needsUpdate = true;
      });
    }

    const { rootBone, bones } = this.buildBoneHierarchy(spec.bones, this.bonesById, "tabby:bone");
    const bodyMesh = new THREE.SkinnedMesh(bodyGeo, [frontMat, backMat, rimMat]);
    bodyMesh.name = "tabby:cardstock-2k";
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.frustumCulled = false;
    bodyMesh.userData.pickActorCastId = this.castId;
    bodyMesh.add(rootBone);
    bodyMesh.bind(new THREE.Skeleton(bones));
    this.bodyMesh = bodyMesh;
    this.root.add(bodyMesh);

    if (spec.tailRibbon) {
      this.attachRibbonTail(spec.tailRibbon, cardT);
    }
    if (spec.screenRegion) {
      this.attachTrackMatteScreenRig(spec, cardT);
    }

    this.ready = true;
    onReady?.();
  }

  private buildBoneHierarchy(
    specs: readonly PuppetBoneSpec[],
    outMap: Map<string, { bone: THREE.Bone; restLocalX: number; restLocalY: number }>,
    prefix: string,
  ): { rootBone: THREE.Bone; bones: THREE.Bone[] } {
    const specById = new Map(specs.map((b) => [b.id, b]));
    const rootBone = new THREE.Bone();
    rootBone.name = `${prefix}:root`;
    const bones: THREE.Bone[] = [];

    for (const bSpec of specs) {
      const bone = new THREE.Bone();
      bone.name = `${prefix}:${bSpec.id}`;
      const pSpec = bSpec.parent ? specById.get(bSpec.parent) : undefined;
      const localX = pSpec ? bSpec.x - pSpec.x : bSpec.x;
      const localY = pSpec ? bSpec.y - pSpec.y : bSpec.y;
      bone.position.set(localX, localY, 0);
      bones.push(bone);
      outMap.set(bSpec.id, { bone, restLocalX: localX, restLocalY: localY });
    }
    for (const bSpec of specs) {
      const entry = outMap.get(bSpec.id);
      if (!entry) continue;
      if (bSpec.parent) {
        const parentEntry = outMap.get(bSpec.parent);
        (parentEntry?.bone ?? rootBone).add(entry.bone);
      } else {
        rootBone.add(entry.bone);
      }
    }
    return { rootBone, bones };
  }

  private attachRibbonTail(tSpec: TailRibbonMeshSpec, bodyCardT: number): void {
    const tailT = Math.max(0.007, bodyCardT * 0.5);
    const tailGeo = buildCardstockSkinnedGeometry({
      vertexCount: tSpec.vertexCount,
      positionsXY: tSpec.positionsXY,
      uvs: tSpec.uvs,
      indices: tSpec.indices,
      boundaryEdges: tSpec.boundaryEdges ?? [],
      skinIndices: tSpec.skinIndices,
      skinWeights: tSpec.skinWeights,
      thickness: tailT,
      flipBackU: false, // tail_ribbon UVs run base->tip along the ribbon on both sides!
    });
    this.tailGeo = tailGeo;

    const tailFrontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: false,
      alphaTest: 0.38,
      roughness: 0.78,
      metalness: 0.12,
      side: THREE.FrontSide,
    });
    const tailRimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#b4ada2"),
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.tailFrontMat = tailFrontMat;
    this.tailRimMat = tailRimMat;

    loadSharedTexture(tSpec.texture, (tex) => {
      if (this.disposed) return;
      tailFrontMat.map = tex;
      tailFrontMat.needsUpdate = true;
    });

    const { rootBone, bones } = this.buildBoneHierarchy(tSpec.bones, this.tailBonesById, "tabby:tail");
    const tailMesh = new THREE.SkinnedMesh(tailGeo, [tailFrontMat, tailFrontMat, tailRimMat]);
    tailMesh.name = "tabby:tail-ribbon-2k";
    tailMesh.position.z = -(bodyCardT * 0.5 + tailT * 0.55);
    tailMesh.castShadow = true;
    tailMesh.receiveShadow = true;
    tailMesh.frustumCulled = false;
    tailMesh.userData.pickActorCastId = this.castId;
    tailMesh.add(rootBone);
    tailMesh.bind(new THREE.Skeleton(bones));
    this.tailMesh = tailMesh;
    this.root.add(tailMesh);
  }

  private attachTrackMatteScreenRig(spec: TabbyPuppetMeshJson, cardT: number): void {
    const headEntry = this.bonesById.get("head");
    const headSpec = spec.bones.find((b) => b.id === "head");
    if (!headEntry || !headSpec || typeof document === "undefined") return;

    const sr = spec.screenRegion;
    this.screenSpec = sr;
    const [imgW, imgH] = sr.imageSize;
    const [x0, y0, x1, y1] = sr.bezelPx;

    // Map exact bezel sub-rect [x0..x1, y0..y1] into Tabby unit-height local coordinates around `head` bone!
    const quadW = ((x1 - x0) / imgW) * spec.aspect;
    const quadH = (y1 - y0) / imgH;
    const centerU = ((x0 + x1) * 0.5) / imgW;
    const centerV = 1.0 - ((y0 + y1) * 0.5) / imgH;
    const centerX = (centerU - 0.5) * spec.aspect;
    const centerY = centerV;

    // 1. Dynamic Dot-Matrix Canvas Screen Insert (clipped via destination-in by `screen_track_matte_2k.png`!)
    const cw = Math.round((x1 - x0) * 0.65);
    const ch = Math.round((y1 - y0) * 0.65);
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    this.screenCanvas = canvas;
    this.screenCtx = ctx;

    const screenTex = new THREE.CanvasTexture(canvas);
    screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex = screenTex;

    const insertGeo = new THREE.PlaneGeometry(quadW, quadH);
    const insertMat = new THREE.MeshBasicMaterial({
      map: screenTex,
      transparent: true,
      alphaTest: 0.03,
      depthWrite: false,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    const insertMesh = new THREE.Mesh(insertGeo, insertMat);
    insertMesh.name = "tabby:screen-track-matte-insert";
    insertMesh.position.set(centerX - headSpec.x, centerY - headSpec.y, cardT * 0.5 + 0.0014);
    insertMesh.userData.pickActorCastId = this.castId;
    headEntry.bone.add(insertMesh);
    this.screenInsertMesh = insertMesh;
    this.screenInsertMat = insertMat;

    void loadHtmlImage(spec.screenTrackMatte).then((img) => {
      if (this.disposed) return;
      this.trackMatteImg = img;
      this.lastScreenSignature = "";
      this.redrawTrackMattedScreen(0, false, 0, 0, 0, 0);
    });

    // 2. Cracked-Glass + Whiskers + Upper-Muzzle Holdout Matte ON TOP (`z = +cardT/2 + 0.0026`)
    const holdGeo = new THREE.PlaneGeometry(quadW, quadH);
    // Crop UV of `bezel_glass_holdout_2k.png` (`1046x2100`) to `[x0..x1, y0..y1]`!
    const u0 = x0 / imgW;
    const u1 = x1 / imgW;
    const vTop = 1.0 - y0 / imgH;
    const vBot = 1.0 - y1 / imgH;
    const holdUv = holdGeo.getAttribute("uv") as THREE.BufferAttribute;
    // PlaneGeometry vertex order: (0,1) top-left, (1,1) top-right, (0,0) bottom-left, (1,0) bottom-right
    holdUv.setXY(0, u0, vTop);
    holdUv.setXY(1, u1, vTop);
    holdUv.setXY(2, u0, vBot);
    holdUv.setXY(3, u1, vBot);
    holdUv.needsUpdate = true;

    const holdMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: false,
      alphaTest: 0.26,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.FrontSide,
    });
    loadSharedTexture(spec.bezelGlassHoldout, (tex) => {
      if (this.disposed) return;
      holdMat.map = tex;
      holdMat.needsUpdate = true;
    });
    const holdMesh = new THREE.Mesh(holdGeo, holdMat);
    holdMesh.name = "tabby:cracked-glass-holdout-matte";
    holdMesh.position.set(centerX - headSpec.x, centerY - headSpec.y, cardT * 0.5 + 0.0026);
    holdMesh.userData.pickActorCastId = this.castId;
    headEntry.bone.add(holdMesh);
    this.holdoutMesh = holdMesh;
    this.holdoutMat = holdMat;

    this.redrawTrackMattedScreen(0, false, 0, 0, 0, 0);
  }

  /**
   * Real-time VFX Screen Insert renderer: draws dot-matrix cyan LED eyes, glottal trace,
   * and syllable-beat mouth pocket, then applies `screen_track_matte_2k.png` via `destination-in`
   * so every pixel sits cleanly inside Tabby's glass & mouth matte under the Cracked-Glass Holdout!
   */
  private redrawTrackMattedScreen(
    timeSec: number,
    singing: boolean,
    level: number,
    mouthOpenAmt: number,
    blink: number,
    glanceX: number,
  ): void {
    const ctx = this.screenCtx;
    const canvas = this.screenCanvas;
    const sr = this.screenSpec;
    if (!ctx || !canvas || !sr) return;

    const happyCrescent = singing && level > 0.44 && blink < 0.35;
    const qBlink = Math.round(blink * 10);
    const qMouth = Math.round(mouthOpenAmt * 14);
    const qGlance = Math.round(glanceX * 8);
    const qWave = singing ? Math.floor(timeSec * 20) : 0;
    const sig = `${happyCrescent ? 1 : 0}:${qBlink}:${qMouth}:${qGlance}:${qWave}`;
    if (sig === this.lastScreenSignature && timeSec - this.lastScreenDrawSec < 0.25) return;
    this.lastScreenSignature = sig;
    this.lastScreenDrawSec = timeSec;

    const [x0, y0, x1, y1] = sr.bezelPx;
    const sx = canvas.width / (x1 - x0);
    const sy = canvas.height / (y1 - y0);
    const toX = (px: number): number => (px - x0) * sx;
    const toY = (py: number): number => (py - y0) * sy;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 0. Rich smoked-cathode dark screen backing (clipped to exposed glass by `screen_track_matte_2k.png`!)
    //    Prevents bright warm stage spotlights from washing Tabby's dark glass out to pale tan.
    ctx.fillStyle = "rgba(18, 21, 23, 0.84)";
    ctx.fillRect(0, 0, canvas.width, toY(736));

    // 1. Openable Syllable-Beat Mouth Pocket (dark felt interior + cyan dot-matrix bars — zero viseme stickers!)
    if (mouthOpenAmt > 0.06) {
      const [mx, my] = sr.mouthCenterPx;
      const [mhw, mhh] = sr.mouthHalfSizePx;
      const openH = mhh * clamp(0.32 + mouthOpenAmt * 0.78, 0.3, 1.05);
      const openW = mhw * clamp(0.75 + mouthOpenAmt * 0.28, 0.72, 1.05);

      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "rgba(15, 21, 22, 0.97)";
      ctx.beginPath();
      ctx.ellipse(toX(mx), toY(my), openW * sx, openH * sy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Upper & lower cyan dot-matrix syllable LED bars inside the open knit mouth
      const dotStep = Math.max(4.5, 9.5 * sx);
      const dotR = Math.max(1.8, 3.6 * sx);
      const drawLedRow = (rowY: number, halfSpanPx: number) => {
        const cy = toY(rowY);
        for (let dx = -halfSpanPx; dx <= halfSpanPx + 0.5; dx += 10) {
          const cx = toX(mx + dx);
          ctx.fillStyle = "rgba(28, 232, 186, 0.45)";
          ctx.beginPath();
          ctx.arc(cx, cy, dotR * 1.75, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#48f8c8";
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#d4fff2";
          ctx.beginPath();
          ctx.arc(cx, cy, dotR * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      if (mouthOpenAmt > 0.22) {
        drawLedRow(my - openH * 0.48, 22);
      }
      drawLedRow(my + openH * 0.44, 34 * clamp(0.65 + mouthOpenAmt * 0.4, 0.65, 1.05));
      void dotStep;
      ctx.restore();
    }

    // 2. Cyan Dot-Matrix LED Eyes (open rings, `-- --` blink bars, or `^ ^` happy singing crescents!)
    const [rxPx, ryPx] = sr.eyeRadiusPx;
    const eyeStepPx = 11;
    const eyeDotR = Math.max(1.9, 3.9 * sx);
    const gazeShiftPx = clamp(glanceX, -1, 1) * 16;

    const drawDotEye = (cxPxBase: number, cyPxBase: number) => {
      const cxPx = cxPxBase + gazeShiftPx;
      const cyPx = cyPxBase;
      const vSquash = clamp(1 - blink * 0.92, 0.08, 1);

      for (let py = cyPx - ryPx - eyeStepPx; py <= cyPx + ryPx + eyeStepPx; py += eyeStepPx) {
        for (let px = cxPx - rxPx - eyeStepPx; px <= cxPx + rxPx + eyeStepPx; px += eyeStepPx) {
          let lit = false;
          if (blink > 0.72) {
            // Crisp horizontal `-- --` LED blink bar
            lit = Math.abs(py - cyPx) <= eyeStepPx * 0.62 && Math.abs(px - cxPx) <= rxPx * 0.82;
          } else if (happyCrescent) {
            // Happy `^ ^` singing crescent arch (`07_tabby_dot_matrix_visemes_and_eyes.jpg`)
            const nd = Math.hypot((px - cxPx) / (rxPx * 0.95), (py - (cyPx + 22)) / (ryPx * 0.88));
            lit = nd >= 0.62 && nd <= 0.98 && py <= cyPx + 18;
          } else {
            // Canonical open ring (squashing smoothly into a blink)
            const nd = Math.hypot((px - cxPx) / rxPx, (py - cyPx) / Math.max(8, ryPx * vSquash));
            lit = nd >= 0.56 && nd <= 1.0;
          }
          if (!lit) continue;

          const gx = toX(px);
          const gy = toY(py);
          ctx.fillStyle = "rgba(24, 224, 178, 0.34)";
          ctx.beginPath();
          ctx.arc(gx, gy, eyeDotR * 1.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#35f2c0";
          ctx.beginPath();
          ctx.arc(gx, gy, eyeDotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#cbfff0";
          ctx.beginPath();
          ctx.arc(gx, gy, eyeDotR * 0.46, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    drawDotEye(sr.leftEyeCenterPx[0], sr.leftEyeCenterPx[1]);
    drawDotEye(sr.rightEyeCenterPx[0], sr.rightEyeCenterPx[1]);

    // 3. Subtle Top-Right Glottal Oscilloscope Trace behind the glass when singing (`Tabby.designcraft` P03)
    if (singing && level > 0.08) {
      const amp = (6 + level * 14) * sy;
      for (let px = 508; px <= 772; px += 10) {
        const env = Math.exp(-(((px - 640) / 108) ** 2));
        const wy = toY(390) + Math.sin((px - 508) * 0.065 - timeSec * 15) * amp * env;
        const wx = toX(px);
        ctx.fillStyle = "rgba(56, 245, 198, 0.78)";
        ctx.beginPath();
        ctx.arc(wx, wy, Math.max(1.4, 2.5 * sx), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Apply `screen_track_matte_2k.png` Alpha Track Matte (`destination-in`) so zero pixels ever spill over bezel/muzzle!
    if (this.trackMatteImg) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(this.trackMatteImg, x0, y0, x1 - x0, y1 - y0, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    if (this.screenTex) {
      this.screenTex.needsUpdate = true;
    }
  }

  private setBoneOffset(
    map: Map<string, { bone: THREE.Bone; restLocalX: number; restLocalY: number }>,
    id: string,
    dx: number,
    dy: number,
    rotZ = 0,
    rotY = 0,
    sx = 1,
    sy = 1,
  ): void {
    const entry = map.get(id);
    if (!entry) return;
    entry.bone.position.set(entry.restLocalX + dx, entry.restLocalY + dy, 0);
    entry.bone.rotation.set(0, rotY, rotZ);
    entry.bone.scale.set(sx, sy, 1);
  }

  setGlow(v: number): void {
    if (this.frontMat) {
      this.frontMat.emissiveIntensity = Math.max(0.2, v);
    }
  }

  update(pose: TabbyPuppetPoseInput): void {
    if (!this.ready || this.disposed) return;

    const { inp, gaitGo, gaitPhase } = pose;
    const dt = clamp(pose.dt, 1 / 240, 0.05);
    const t = inp.timeSec;
    const level = clamp(inp.level, 0, 1);
    const singing = inp.singing;
    const walking = gaitGo > 0.04;

    // 1. Paws: 100% locked to Y=0 when idle/singing; linear-stance (`1 - 2*u`) when walking (zero foot-skating!)
    if (walking) {
      const leftStep = linearStanceFootStep(gaitPhase, 0);
      const rightStep = linearStanceFootStep(gaitPhase, Math.PI);
      const stepX = 0.036 * gaitGo;
      const liftY = 0.038 * gaitGo;
      this.setBoneOffset(this.bonesById, "paw_l", leftStep.x * stepX, leftStep.y * liftY, leftStep.tilt * 0.06 * gaitGo);
      this.setBoneOffset(this.bonesById, "paw_r", rightStep.x * stepX, rightStep.y * liftY, -rightStep.tilt * 0.06 * gaitGo);
    } else {
      this.setBoneOffset(this.bonesById, "paw_l", 0, 0, 0);
      this.setBoneOffset(this.bonesById, "paw_r", 0, 0, 0);
    }

    // 2. Grounded pelvis weight shift & knee settle (zero vertical rubber-ball bounce!)
    const idleBreath = Math.sin(t * 2.05 + inp.phaseIndex * 0.8);
    const grooveBeat = singing ? Math.sin(inp.beat * Math.PI) : Math.sin(t * 1.35 + inp.phaseIndex);
    const swayAmp = walking ? 0.008 : singing ? 0.011 + level * 0.006 : 0.0055;
    const pelvisX = grooveBeat * swayAmp;
    const pelvisDipY = walking
      ? Math.abs(Math.sin(gaitPhase)) * 0.007 * gaitGo
      : -Math.abs(pelvisX) * 0.24 - (0.5 + 0.5 * idleBreath) * 0.0022;
    const pelvisRot = -grooveBeat * (singing ? 0.022 : 0.01);
    this.setBoneOffset(this.bonesById, "pelvis", pelvisX, pelvisDipY, pelvisRot);

    const kneeWalkL = walking ? linearStanceFootStep(gaitPhase, 0).y * 0.016 * gaitGo : 0;
    const kneeWalkR = walking ? linearStanceFootStep(gaitPhase, Math.PI).y * 0.016 * gaitGo : 0;
    this.setBoneOffset(this.bonesById, "knee_l", -pelvisX * 0.5, -pelvisDipY * 0.4 + kneeWalkL, -pelvisRot * 0.6);
    this.setBoneOffset(this.bonesById, "knee_r", -pelvisX * 0.5, -pelvisDipY * 0.4 + kneeWalkR, -pelvisRot * 0.6);

    // 3. Chest subtle ribcage breath (~0.9 deg natural tilt per motion.md §8)
    const chestBreathY = idleBreath * 0.0035 + (singing ? 0.0028 + level * 0.0028 : 0);
    const chestScaleX = 1 + idleBreath * 0.008 + (singing ? level * 0.011 : 0);
    const chestScaleY = 1 + idleBreath * 0.005;
    const chestRot =
      grooveBeat * (singing ? 0.026 + level * 0.014 : 0.014) + clamp(inp.leanRad * 0.35, -0.06, 0.06);
    this.setBoneOffset(this.bonesById, "chest", pelvisX * 0.25, chestBreathY, chestRot, 0, chestScaleX, chestScaleY);

    // 4. Neck & Starch-Rigid Bronze Tablet Head
    this.setBoneOffset(this.bonesById, "neck", 0, chestBreathY * 0.3, chestRot * 0.35);
    const pitchTilt =
      singing && inp.artic && inp.artic.f0 > 60 ? clamp(Math.log2(inp.artic.f0 / 260) * 0.055, -0.045, 0.055) : 0;
    const singNod = singing ? Math.sin(inp.beat * Math.PI * 2) * (0.02 + level * 0.022) : 0;
    const idleHeadTilt = Math.sin(t * 1.12 + 0.6) * 0.024;
    const headRotZ = clamp(idleHeadTilt + singNod + (inp.headRoll ?? 0) * 0.42 - chestRot * 0.42, -0.13, 0.13);
    const headRotY = clamp((inp.headYaw ?? 0) * 0.28, -0.22, 0.22);
    this.setBoneOffset(this.bonesById, "head", 0, pitchTilt * 0.05, headRotZ, headRotY);

    // 5. Damped Follow-Through on safety-pin ears (0.12s lag matching EffectCraft puppet.follow)
    const earTargetRotL = -headRotZ * 0.55 + idleBreath * 0.018 + (singing ? level * 0.03 : 0);
    const earTargetRotR = -headRotZ * 0.65 - idleBreath * 0.022 - (singing ? level * 0.034 : 0);
    stepFollow(this.earLFollow, 0, -pitchTilt * 0.035, earTargetRotL, 8.4, dt);
    stepFollow(this.earRFollow, 0, -pitchTilt * 0.035, earTargetRotR, 7.8, dt);
    this.setBoneOffset(this.bonesById, "ear_l", this.earLFollow.x, this.earLFollow.y, this.earLFollow.rotZ);
    this.setBoneOffset(this.bonesById, "ear_r", this.earRFollow.x, this.earRFollow.y, this.earRFollow.rotZ);

    // 6. Arms: cascaded 0.10s elbow/mitten follow-through
    const armWalk = walking ? Math.cos(gaitPhase) * 0.13 * gaitGo : 0;
    const singArmLift = singing ? 0.045 + level * 0.07 : 0;
    const singSway = singing ? Math.sin(inp.beat * Math.PI) * 0.038 : Math.sin(t * 1.15) * 0.015;
    const shoulderLRot = -singArmLift - singSway + armWalk - chestRot * 0.5;
    const shoulderRRot = singArmLift - singSway - armWalk - chestRot * 0.5;
    this.setBoneOffset(this.bonesById, "shoulder_l", 0, -chestBreathY * 0.25, shoulderLRot);
    this.setBoneOffset(this.bonesById, "shoulder_r", 0, -chestBreathY * 0.25, shoulderRRot);

    stepFollow(this.elbowLFollow, 0, 0, shoulderLRot * 0.45 + (singing ? -0.045 : 0), 10.0, dt);
    stepFollow(this.handLFollow, 0, 0, this.elbowLFollow.rotZ * 0.55, 8.2, dt);
    stepFollow(this.elbowRFollow, 0, 0, shoulderRRot * 0.45 + (singing ? 0.045 : 0), 10.0, dt);
    stepFollow(this.handRFollow, 0, 0, this.elbowRFollow.rotZ * 0.55, 8.2, dt);
    this.setBoneOffset(this.bonesById, "elbow_l", 0, 0, this.elbowLFollow.rotZ);
    this.setBoneOffset(this.bonesById, "hand_l", 0, 0, this.handLFollow.rotZ);
    this.setBoneOffset(this.bonesById, "elbow_r", 0, 0, this.elbowRFollow.rotZ);
    this.setBoneOffset(this.bonesById, "hand_r", 0, 0, this.handRFollow.rotZ);

    // 7. Studio IDC Ribbon-Cable Tail (`tail_ribbon`, canonical 0.14s cascaded follow-through lag -> rate = 1/0.14 ≈ 7.14)
    if (this.tailBonesById.size > 0) {
      const tailRate = 1 / 0.14;
      const tailTargetRot =
        -pelvisRot * 1.6 +
        (walking ? Math.sin(gaitPhase - 0.6) * 0.14 * gaitGo : 0) +
        (singing ? Math.sin(inp.beat * Math.PI - 0.5) * (0.08 + level * 0.11) : Math.sin(t * 1.45 - 0.4) * 0.045);
      stepFollow(this.tailBaseFollow, pelvisX * 0.85, pelvisDipY * 0.8, tailTargetRot * 0.55, tailRate, dt);
      stepFollow(this.tailMidFollow, 0, 0, this.tailBaseFollow.rotZ * 0.85, tailRate, dt);
      stepFollow(this.tailTipFollow, 0, 0, this.tailMidFollow.rotZ * 0.95, tailRate, dt);
      this.setBoneOffset(
        this.tailBonesById,
        "tail_base",
        this.tailBaseFollow.x,
        this.tailBaseFollow.y,
        this.tailBaseFollow.rotZ,
      );
      this.setBoneOffset(this.tailBonesById, "tail_mid", 0, 0, this.tailMidFollow.rotZ);
      this.setBoneOffset(this.tailBonesById, "tail_tip", 0, 0, this.tailTipFollow.rotZ);
    }

    // 8. VFX Track-Matted Screen Insert + Syllable-Beat Mouth Envelope (zero phoneme viseme stickers!)
    const articOpen = inp.artic ? clamp(Math.max(inp.artic.open, inp.artic.jaw), 0, 1) : 0;
    const rawTargetOpen =
      singing || inp.mouthOpen
        ? clamp(Math.max(articOpen * 0.92, level * 1.15, inp.mouthOpen ? 0.45 : 0), 0, 1)
        : 0;
    const envRate = rawTargetOpen > this.mouthEnvelope ? 26 : 16;
    this.mouthEnvelope += (rawTargetOpen - this.mouthEnvelope) * (1 - Math.exp(-envRate * dt));

    const blink = clamp(Math.max(inp.tabbyFacial?.blinkAmount ?? 0, naturalBlinkAmountAt(t, singing)), 0, 1);
    const glanceX = clamp((inp.headYaw ?? 0) * 0.9, -1, 1);
    this.redrawTrackMattedScreen(t, singing, level, this.mouthEnvelope, blink, glanceX);

    if (this.frontMat) {
      this.frontMat.emissiveIntensity = singing ? 0.78 + level * 0.65 : 0.38 + 0.06 * Math.sin(t * 2.3);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.bodyGeo?.dispose();
    this.frontMat?.dispose();
    this.backMat?.dispose();
    this.rimMat?.dispose();
    this.tailGeo?.dispose();
    this.tailFrontMat?.dispose();
    this.tailRimMat?.dispose();
    this.screenInsertMesh?.geometry.dispose();
    this.screenInsertMat?.dispose();
    this.screenTex?.dispose();
    this.holdoutMesh?.geometry.dispose();
    this.holdoutMat?.dispose();
    this.root.removeFromParent();
    this.bodyMesh = null;
    this.tailMesh = null;
    this.bonesById.clear();
    this.tailBonesById.clear();
  }
}
