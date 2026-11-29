/**
 * Click's measured VFX layer: scheduled mallet ticks/downbeats, claps, footfalls, external chest
 * jolts, hitstop time-warping, per-clip calibrated trails, 120 BPM LED breath, and ambient motes.
 *
 * Allocation rule: all pools, geometries, materials, textures, and scratch math objects are
 * preallocated at construction. Zero allocations inside `warpLocalTime`, `update`, or helpers.
 */
import * as THREE from "three";
import type { CharacterVfxFrame, CharacterVfxLayer } from "../characterVfx.ts";
import {
  CLICK_VFX_PALETTE,
  HITSTOP_SLOW_FACTOR,
  IMPACT_KINDS,
  MAX_CHEST_P90,
  MAX_MEAN_BODY_SPEED,
  SOCKETS,
  clipStats,
  eventsForClip,
  type ClickMeasuredEvent,
} from "./clickEventTable.ts";

const RING_POOL_SIZE = 12;
const RIPPLE_POOL_SIZE = 6;
const SPARK_POOL_SIZE = 96;
const DUST_POOL_SIZE = 64;
const DEBRIS_POOL_SIZE = 24;
const TRAIL_LEN = 20;
const MOTE_COUNT = 40;

/** Authored offsets from `moppet_face_mount` (`y=0.837H` in bind pose) down & slightly forward onto Click's front tempo LED strip (`y≈0.677H, z≈0.124H`). */
const AUTHORED_LED_UP_OFFSET_H = -0.16;
const AUTHORED_LED_FWD_OFFSET_H = 0.012;

const SCRATCH_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_X = new THREE.Vector3(1, 0, 0);
const SCRATCH_Z = new THREE.Vector3(0, 0, 1);
const SCRATCH_MAT = new THREE.Matrix4();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_COLOR = new THREE.Color();
const SCRATCH_V1 = new THREE.Vector3();
const SCRATCH_V2 = new THREE.Vector3();
const SCRATCH_V3 = new THREE.Vector3();
const SCRATCH_TANGENT_A = new THREE.Vector3();
const SCRATCH_TANGENT_B = new THREE.Vector3();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (span <= 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function pseudoHash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function buildSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.25, "rgba(255,255,255,0.72)");
    grad.addColorStop(0.62, "rgba(255,255,255,0.20)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBasisFromNormal(nx: number, ny: number, nz: number, outQuat: THREE.Quaternion): void {
  SCRATCH_V1.set(nx, ny, nz);
  if (SCRATCH_V1.lengthSq() < 1e-8) SCRATCH_V1.set(0, 1, 0);
  else SCRATCH_V1.normalize();
  // Unit RingGeometry lies in XY with normal +Z; rotate +Z onto target normal.
  outQuat.setFromUnitVectors(SCRATCH_Z, SCRATCH_V1);
}

function computeOrthonormalPair(
  nx: number,
  ny: number,
  nz: number,
  outA: THREE.Vector3,
  outB: THREE.Vector3,
): void {
  SCRATCH_V1.set(nx, ny, nz);
  if (SCRATCH_V1.lengthSq() < 1e-8) SCRATCH_V1.set(0, 1, 0);
  else SCRATCH_V1.normalize();
  if (Math.abs(SCRATCH_V1.y) < 0.9) outA.copy(SCRATCH_UP).cross(SCRATCH_V1).normalize();
  else outA.copy(SCRATCH_X).cross(SCRATCH_V1).normalize();
  outB.copy(SCRATCH_V1).cross(outA).normalize();
}

interface RingItem {
  active: boolean;
  age: number;
  life: number;
  delay: number;
  px: number;
  py: number;
  pz: number;
  nx: number;
  ny: number;
  nz: number;
  r0: number;
  r1: number;
  riseY: number;
  c0: number;
  c1: number;
}

interface RippleItem {
  active: boolean;
  age: number;
  life: number;
  delay: number;
  px: number;
  py: number;
  pz: number;
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

interface ParticleItem {
  active: boolean;
  age: number;
  life: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  size0: number;
  size1: number;
  c0: number;
  c1: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
}

interface TrailBuffer {
  readonly line: THREE.Line;
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly posAttr: THREE.BufferAttribute;
  readonly colAttr: THREE.BufferAttribute;
  readonly mat: THREE.LineBasicMaterial;
  head: number;
  count: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  hasPrev: boolean;
  fadeLevel: number;
}

export function createClickVfx(rig: { root: THREE.Object3D }): CharacterVfxLayer {
  const group = new THREE.Group();
  group.name = "click-vfx";
  group.userData.isHighlight = true;

  const root = rig.root;
  let skinnedMesh: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    if (!skinnedMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMesh = obj as THREE.SkinnedMesh;
    }
  });
  const handLBone = root.getObjectByName(SOCKETS.malletTip_L.parentBone) ?? null;
  const handRBone = root.getObjectByName(SOCKETS.malletTip_R.parentBone) ?? null;
  const footLBone = root.getObjectByName(SOCKETS.sole_L.parentBone) ?? null;
  const footRBone = root.getObjectByName(SOCKETS.sole_R.parentBone) ?? null;
  const chestBone = root.getObjectByName("chest") ?? root;
  const headBone = root.getObjectByName("head") ?? chestBone;
  const faceMount = root.getObjectByName("moppet_face_mount") ?? headBone;

  const softTex = buildSoftGlowTexture();

  // Instanced pools
  const ringGeo = new THREE.RingGeometry(0.74, 1.0, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, RING_POOL_SIZE);
  ringMesh.name = "click-vfx-rings";
  ringMesh.frustumCulled = false;
  ringMesh.visible = false;
  ringMesh.count = 0;

  const rippleGeo = new THREE.RingGeometry(0.84, 1.0, 36);
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_POOL_SIZE);
  rippleMesh.name = "click-vfx-ripples";
  rippleMesh.frustumCulled = false;
  rippleMesh.visible = false;
  rippleMesh.count = 0;

  const sparkGeo = new THREE.BoxGeometry(0.008, 0.008, 0.038);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL_SIZE);
  sparkMesh.name = "click-vfx-sparks";
  sparkMesh.frustumCulled = false;
  sparkMesh.visible = false;
  sparkMesh.count = 0;

  const dustGeo = new THREE.IcosahedronGeometry(0.5, 1);
  const dustMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, DUST_POOL_SIZE);
  dustMesh.name = "click-vfx-dust";
  dustMesh.frustumCulled = false;
  dustMesh.visible = false;
  dustMesh.count = 0;

  const debrisGeo = new THREE.BoxGeometry(0.024, 0.016, 0.036);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: CLICK_VFX_PALETTE.copper,
    emissive: 0x3b1b0a,
    emissiveIntensity: 0.45,
    metalness: 0.55,
    roughness: 0.35,
  });
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_POOL_SIZE);
  debrisMesh.name = "click-vfx-debris";
  debrisMesh.frustumCulled = false;
  debrisMesh.visible = false;
  debrisMesh.count = 0;

  // Prime instanceColor buffers at construction so WebGL allocates once upfront.
  const initCol = new THREE.Color(1, 1, 1);
  const initMat = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < RING_POOL_SIZE; i++) {
    ringMesh.setMatrixAt(i, initMat);
    ringMesh.setColorAt(i, initCol);
  }
  for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
    rippleMesh.setMatrixAt(i, initMat);
    rippleMesh.setColorAt(i, initCol);
  }
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    sparkMesh.setMatrixAt(i, initMat);
    sparkMesh.setColorAt(i, initCol);
  }
  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    dustMesh.setMatrixAt(i, initMat);
    dustMesh.setColorAt(i, initCol);
  }
  for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
    debrisMesh.setMatrixAt(i, initMat);
    debrisMesh.setColorAt(i, initCol);
  }

  // Breath LED sprite + 2 flash sprites (impact flash + LED accent flicker/flash) + 2 windup gather sprites
  const breathMat = new THREE.SpriteMaterial({
    map: softTex,
    color: CLICK_VFX_PALETTE.marigold,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const breathSprite = new THREE.Sprite(breathMat);
  breathSprite.name = "click-vfx-breath-led";
  breathSprite.visible = false;

  const impactFlashMat = new THREE.SpriteMaterial({
    map: softTex,
    color: CLICK_VFX_PALETTE.cream,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const impactFlashSprite = new THREE.Sprite(impactFlashMat);
  impactFlashSprite.name = "click-vfx-impact-flash";
  impactFlashSprite.visible = false;

  const ledFlashMat = new THREE.SpriteMaterial({
    map: softTex,
    color: CLICK_VFX_PALETTE.led,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const ledFlashSprite = new THREE.Sprite(ledFlashMat);
  ledFlashSprite.name = "click-vfx-led-flash";
  ledFlashSprite.visible = false;

  const gatherMatL = new THREE.SpriteMaterial({
    map: softTex,
    color: CLICK_VFX_PALETTE.marigold,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const gatherSpriteL = new THREE.Sprite(gatherMatL);
  gatherSpriteL.name = "click-vfx-gather-L";
  gatherSpriteL.visible = false;

  const gatherMatR = new THREE.SpriteMaterial({
    map: softTex,
    color: CLICK_VFX_PALETTE.marigold,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const gatherSpriteR = new THREE.Sprite(gatherMatR);
  gatherSpriteR.name = "click-vfx-gather-R";
  gatherSpriteR.visible = false;

  // 2 mallet trail lines
  function makeTrail(name: string): TrailBuffer {
    const positions = new Float32Array(TRAIL_LEN * 3);
    const colors = new Float32Array(TRAIL_LEN * 3);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", posAttr);
    geo.setAttribute("color", colAttr);
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const line = new THREE.Line(geo, mat);
    line.name = name;
    line.frustumCulled = false;
    line.visible = false;
    return {
      line,
      positions,
      colors,
      posAttr,
      colAttr,
      mat,
      head: 0,
      count: 0,
      prevX: 0,
      prevY: 0,
      prevZ: 0,
      hasPrev: false,
      fadeLevel: 0,
    };
  }
  const trailL = makeTrail("click-vfx-trail-L");
  const trailR = makeTrail("click-vfx-trail-R");

  // Ambient motes cylinder (40 points, r=0.6H, y=0..1.2H)
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const moteColors = new Float32Array(MOTE_COUNT * 3);
  const moteAngles = new Float32Array(MOTE_COUNT);
  const moteRadii = new Float32Array(MOTE_COUNT);
  const moteHeights = new Float32Array(MOTE_COUNT);
  const moteSpeeds = new Float32Array(MOTE_COUNT);
  const motePhases = new Float32Array(MOTE_COUNT);
  const dustCol = new THREE.Color(CLICK_VFX_PALETTE.dust);
  const creamCol = new THREE.Color(CLICK_VFX_PALETTE.cream);
  for (let i = 0; i < MOTE_COUNT; i++) {
    moteAngles[i] = pseudoHash(i * 1.13 + 1) * Math.PI * 2;
    moteRadii[i] = 0.16 + Math.sqrt(pseudoHash(i * 2.71 + 3)) * 0.44;
    moteHeights[i] = pseudoHash(i * 3.97 + 7) * 1.2;
    moteSpeeds[i] = 0.04 + pseudoHash(i * 5.23 + 11) * 0.08;
    motePhases[i] = pseudoHash(i * 7.19 + 13) * Math.PI * 2;
    const isCream = (i & 3) === 0;
    const c = isCream ? creamCol : dustCol;
    const gain = isCream ? 0.36 : 0.28;
    moteColors[i * 3] = c.r * gain;
    moteColors[i * 3 + 1] = c.g * gain;
    moteColors[i * 3 + 2] = c.b * gain;
  }
  const moteGeo = new THREE.BufferGeometry();
  const motePosAttr = new THREE.BufferAttribute(motePositions, 3);
  motePosAttr.setUsage(THREE.DynamicDrawUsage);
  moteGeo.setAttribute("position", motePosAttr);
  moteGeo.setAttribute("color", new THREE.BufferAttribute(moteColors, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.026,
    map: softTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    sizeAttenuation: true,
  });
  const motesPoints = new THREE.Points(moteGeo, moteMat);
  motesPoints.name = "click-vfx-motes";
  motesPoints.frustumCulled = false;
  motesPoints.visible = false;

  group.add(
    ringMesh,
    rippleMesh,
    sparkMesh,
    dustMesh,
    debrisMesh,
    breathSprite,
    impactFlashSprite,
    ledFlashSprite,
    gatherSpriteL,
    gatherSpriteR,
    trailL.line,
    trailR.line,
    motesPoints,
  );

  // Pool storage allocated once in constructor
  const ringPool = new Array<RingItem>(RING_POOL_SIZE);
  for (let i = 0; i < RING_POOL_SIZE; i++) {
    ringPool[i] = {
      active: false, age: 0, life: 0.2, delay: 0,
      px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0,
      r0: 0, r1: 0.1, riseY: 0, c0: CLICK_VFX_PALETTE.brass, c1: CLICK_VFX_PALETTE.cream,
    };
  }
  let ringCursor = 0;

  const ripplePool = new Array<RippleItem>(RIPPLE_POOL_SIZE);
  for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
    ripplePool[i] = {
      active: false, age: 0, life: 0.3, delay: 0,
      px: 0, py: 0, pz: 0, r0: 0, r1: 0.3,
      c0: CLICK_VFX_PALETTE.marigold, c1: CLICK_VFX_PALETTE.brass,
    };
  }
  let rippleCursor = 0;

  function makeParticlePool(cap: number): ParticleItem[] {
    const arr = new Array<ParticleItem>(cap);
    for (let i = 0; i < cap; i++) {
      arr[i] = {
        active: false, age: 0, life: 0.3,
        px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, gravity: 2,
        size0: 1, size1: 0, c0: CLICK_VFX_PALETTE.brass, c1: CLICK_VFX_PALETTE.cream,
        rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0,
      };
    }
    return arr;
  }
  const sparkPool = makeParticlePool(SPARK_POOL_SIZE);
  let sparkCursor = 0;
  const dustPool = makeParticlePool(DUST_POOL_SIZE);
  let dustCursor = 0;
  const debrisPool = makeParticlePool(DEBRIS_POOL_SIZE);
  let debrisCursor = 0;

  // Scratch vectors allocated once per layer instance (reused every update)
  const invGroupMat = new THREE.Matrix4();
  const anchorTipL = new THREE.Vector3();
  const anchorTipR = new THREE.Vector3();
  const anchorSoleL = new THREE.Vector3();
  const anchorSoleR = new THREE.Vector3();
  const anchorChest = new THREE.Vector3();
  const anchorLed = new THREE.Vector3();
  const anchorFeet = new THREE.Vector3();
  const anchorClapMid = new THREE.Vector3();
  const anchorClapAxis = new THREE.Vector3();
  const anchorJoltDir = new THREE.Vector3();
  const tmpSockVec = new THREE.Vector3();
  const tmpHeadUp = new THREE.Vector3();
  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();

  // Warp & scheduling state
  let warpSkew = 0;
  let hitstopRemain = 0;
  let lastWarpClip = "";
  let lastWarpTimeSec = -1;

  let hasPrevFrame = false;
  let prevClip = "";
  let prevLocalTime = 0;
  let prevUpdateTimeSec = -1;
  let rngSeed = 1;

  // Flash & flicker state
  let impactFlashAge = 1;
  let impactFlashLife = 0.08;
  let impactFlashSize = 0.1;
  let impactFlashColor: number = CLICK_VFX_PALETTE.cream;
  const impactFlashPos = new THREE.Vector3();

  let ledMode: 0 | 1 | 2 = 0; // 0=off, 1=downbeat flash, 2=jolt flicker
  let ledAge = 0;
  let ledLife = 0.08;

  function nextRand(): number {
    rngSeed = (rngSeed * 1664525 + 1013904223) >>> 0;
    return rngSeed / 4294967296;
  }

  function readSkinnedSocket(
    indices: readonly number[],
    fallbackBone: THREE.Object3D | null,
    out: THREE.Vector3,
  ): void {
    if (skinnedMesh && indices.length > 0) {
      const posAttr = skinnedMesh.geometry.getAttribute("position");
      if (posAttr && indices[0] < posAttr.count) {
        out.set(0, 0, 0);
        for (let i = 0; i < indices.length; i++) {
          skinnedMesh.getVertexPosition(indices[i], tmpSockVec);
          tmpSockVec.applyMatrix4(skinnedMesh.matrixWorld);
          out.add(tmpSockVec);
        }
        out.multiplyScalar(1 / indices.length);
        out.applyMatrix4(invGroupMat);
        return;
      }
    }
    if (fallbackBone) {
      fallbackBone.getWorldPosition(out);
      out.applyMatrix4(invGroupMat);
      return;
    }
    out.set(0, 0, 0);
  }

  function spawnRing(
    px: number, py: number, pz: number,
    nx: number, ny: number, nz: number,
    r0: number, r1: number, life: number, delay: number, riseY: number,
    c0: number, c1: number,
  ): void {
    const slot = ringPool[ringCursor];
    ringCursor = (ringCursor + 1) % RING_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.delay = delay;
    slot.px = px;
    slot.py = py;
    slot.pz = pz;
    slot.nx = nx;
    slot.ny = ny;
    slot.nz = nz;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.riseY = riseY;
    slot.c0 = c0;
    slot.c1 = c1;
  }

  function spawnRipple(
    px: number, py: number, pz: number,
    r0: number, r1: number, life: number, delay: number,
    c0: number, c1: number,
  ): void {
    const slot = ripplePool[rippleCursor];
    rippleCursor = (rippleCursor + 1) % RIPPLE_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.delay = delay;
    slot.px = px;
    slot.py = py;
    slot.pz = pz;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.c0 = c0;
    slot.c1 = c1;
  }

  function spawnParticle(
    pool: ParticleItem[],
    cap: number,
    cursorVal: number,
    px: number, py: number, pz: number,
    vx: number, vy: number, vz: number,
    gravity: number, life: number, size0: number, size1: number,
    c0: number, c1: number,
    vrx: number, vry: number, vrz: number,
  ): number {
    const slot = pool[cursorVal];
    const nextCursor = (cursorVal + 1) % cap;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.px = px;
    slot.py = py;
    slot.pz = pz;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.gravity = gravity;
    slot.size0 = size0;
    slot.size1 = size1;
    slot.c0 = c0;
    slot.c1 = c1;
    slot.rx = nextRand() * Math.PI * 2;
    slot.ry = nextRand() * Math.PI * 2;
    slot.rz = nextRand() * Math.PI * 2;
    slot.vrx = vrx;
    slot.vry = vry;
    slot.vrz = vrz;
    return nextCursor;
  }

  function emitEvent(ev: ClickMeasuredEvent, h: number): void {
    hitstopRemain = Math.max(hitstopRemain, IMPACT_KINDS[ev.kind].hitstop);

    if (ev.kind === "tick") {
      const tip = ev.joint === "malletTip_L" ? anchorTipL : anchorTipR;
      spawnRing(tip.x, tip.y, tip.z, 0, 1, 0, 0.005 * h, 0.09 * h, 0.14, 0, 0, CLICK_VFX_PALETTE.brass, CLICK_VFX_PALETTE.cream);
      const halfAngle = (25 * Math.PI) / 180;
      for (let i = 0; i < 5; i++) {
        const theta = nextRand() * Math.PI * 2;
        const phi = nextRand() * halfAngle;
        const spd = (0.48 + nextRand() * 0.24) * h;
        const sinP = Math.sin(phi);
        sparkCursor = spawnParticle(
          sparkPool, SPARK_POOL_SIZE, sparkCursor,
          tip.x, tip.y, tip.z,
          Math.cos(theta) * sinP * spd,
          Math.cos(phi) * spd,
          Math.sin(theta) * sinP * spd,
          2.5 * h, 0.25, 1.0 * h, 0.1 * h,
          CLICK_VFX_PALETTE.brass, CLICK_VFX_PALETTE.cream,
          0, 0, 0,
        );
      }
      return;
    }

    if (ev.kind === "downbeat") {
      const tip = ev.joint === "malletTip_L" ? anchorTipL : anchorTipR;
      spawnRing(tip.x, tip.y, tip.z, 0, 1, 0, 0.01 * h, 0.18 * h, 0.22, 0, 0, CLICK_VFX_PALETTE.marigold, CLICK_VFX_PALETTE.cream);
      spawnRing(tip.x, tip.y, tip.z, 0, 1, 0, 0.01 * h, 0.22 * h, 0.34, 0.02, 0.05 * h, CLICK_VFX_PALETTE.marigold, CLICK_VFX_PALETTE.brass);
      spawnRipple(anchorFeet.x, 0.004 * h, anchorFeet.z, 0.02 * h, 0.45 * h, 0.4, 0, CLICK_VFX_PALETTE.marigold, CLICK_VFX_PALETTE.brass);
      for (let i = 0; i < 12; i++) {
        const theta = (i / 12) * Math.PI * 2 + (nextRand() - 0.5) * 0.4;
        const radial = (0.72 + nextRand() * 0.36) * h;
        const upSpd = (0.28 + nextRand() * 0.24) * h;
        sparkCursor = spawnParticle(
          sparkPool, SPARK_POOL_SIZE, sparkCursor,
          tip.x, tip.y, tip.z,
          Math.cos(theta) * radial,
          upSpd,
          Math.sin(theta) * radial,
          3.0 * h, 0.36, 1.35 * h, 0.15 * h,
          CLICK_VFX_PALETTE.marigold, CLICK_VFX_PALETTE.brass,
          0, 0, 0,
        );
      }
      impactFlashAge = 0;
      impactFlashLife = 0.08;
      impactFlashSize = 0.24 * h;
      impactFlashColor = CLICK_VFX_PALETTE.marigold;
      impactFlashPos.copy(tip);
      ledMode = 1;
      ledAge = 0;
      ledLife = 0.08;
      return;
    }

    if (ev.kind === "clap") {
      if (ev.dir) {
        anchorClapAxis.set(ev.dir[0], ev.dir[1], ev.dir[2]).transformDirection(root.matrixWorld).transformDirection(invGroupMat);
        if (anchorClapAxis.lengthSq() < 1e-8) anchorClapAxis.set(1, 0, 0);
        else anchorClapAxis.normalize();
      }
      spawnRing(
        anchorClapMid.x, anchorClapMid.y, anchorClapMid.z,
        anchorClapAxis.x, anchorClapAxis.y, anchorClapAxis.z,
        0.006 * h, 0.12 * h, 0.18, 0, 0,
        CLICK_VFX_PALETTE.cream, CLICK_VFX_PALETTE.marigold,
      );
      computeOrthonormalPair(anchorClapAxis.x, anchorClapAxis.y, anchorClapAxis.z, SCRATCH_TANGENT_A, SCRATCH_TANGENT_B);
      for (let i = 0; i < 8; i++) {
        const theta = (i / 8) * Math.PI * 2 + (nextRand() - 0.5) * 0.35;
        const spd = (0.62 + nextRand() * 0.28) * h;
        const ca = Math.cos(theta) * spd;
        const cb = Math.sin(theta) * spd;
        sparkCursor = spawnParticle(
          sparkPool, SPARK_POOL_SIZE, sparkCursor,
          anchorClapMid.x, anchorClapMid.y, anchorClapMid.z,
          SCRATCH_TANGENT_A.x * ca + SCRATCH_TANGENT_B.x * cb,
          SCRATCH_TANGENT_A.y * ca + SCRATCH_TANGENT_B.y * cb,
          SCRATCH_TANGENT_A.z * ca + SCRATCH_TANGENT_B.z * cb,
          0.9 * h, 0.22, 1.05 * h, 0.1 * h,
          CLICK_VFX_PALETTE.cream, CLICK_VFX_PALETTE.marigold,
          0, 0, 0,
        );
      }
      impactFlashAge = 0;
      impactFlashLife = 0.07;
      impactFlashSize = 0.17 * h;
      impactFlashColor = CLICK_VFX_PALETTE.cream;
      impactFlashPos.copy(anchorClapMid);
      return;
    }

    if (ev.kind === "step") {
      const sole = ev.joint === "sole_L" ? anchorSoleL : anchorSoleR;
      const py = Math.max(0.008 * h, sole.y);
      for (let i = 0; i < 6; i++) {
        const theta = (i / 6) * Math.PI * 2 + nextRand() * 0.5;
        const spd = (0.20 + nextRand() * 0.10) * h;
        dustCursor = spawnParticle(
          dustPool, DUST_POOL_SIZE, dustCursor,
          sole.x, py, sole.z,
          Math.cos(theta) * spd, (0.04 + nextRand() * 0.05) * h, Math.sin(theta) * spd,
          -0.05 * h, 0.35, 0.032 * h, 0.075 * h,
          CLICK_VFX_PALETTE.dust, CLICK_VFX_PALETTE.shadow,
          0, 0, 0,
        );
      }
      return;
    }

    if (ev.kind === "stomp") {
      const sole = ev.joint === "sole_L" ? anchorSoleL : anchorSoleR;
      const py = Math.max(0.008 * h, sole.y);
      spawnRipple(sole.x, 0.004 * h, sole.z, 0.015 * h, 0.25 * h, 0.3, 0, CLICK_VFX_PALETTE.copper, CLICK_VFX_PALETTE.dust);
      for (let i = 0; i < 10; i++) {
        const theta = (i / 10) * Math.PI * 2 + nextRand() * 0.35;
        const spd = (0.30 + nextRand() * 0.18) * h;
        dustCursor = spawnParticle(
          dustPool, DUST_POOL_SIZE, dustCursor,
          sole.x, py, sole.z,
          Math.cos(theta) * spd, (0.06 + nextRand() * 0.07) * h, Math.sin(theta) * spd,
          -0.04 * h, 0.4, 0.04 * h, 0.095 * h,
          CLICK_VFX_PALETTE.dust, CLICK_VFX_PALETTE.copper,
          0, 0, 0,
        );
      }
      return;
    }

    if (ev.kind === "land") {
      const sole = ev.joint === "sole_L" ? anchorSoleL : anchorSoleR;
      const py = Math.max(0.01 * h, sole.y);
      spawnRipple(anchorFeet.x, 0.004 * h, anchorFeet.z, 0.02 * h, 0.5 * h, 0.42, 0, CLICK_VFX_PALETTE.copper, CLICK_VFX_PALETTE.dust);
      spawnRipple(anchorFeet.x, 0.004 * h, anchorFeet.z, 0.02 * h, 0.36 * h, 0.32, 0.04, CLICK_VFX_PALETTE.dust, CLICK_VFX_PALETTE.shadow);
      spawnRing(sole.x, py + 0.006 * h, sole.z, 0, 1, 0, 0.01 * h, 0.14 * h, 0.22, 0, 0, CLICK_VFX_PALETTE.copper, CLICK_VFX_PALETTE.dust);
      for (let i = 0; i < 16; i++) {
        const theta = (i / 16) * Math.PI * 2 + (nextRand() - 0.5) * 0.3;
        const spd = (0.36 + nextRand() * 0.24) * h;
        dustCursor = spawnParticle(
          dustPool, DUST_POOL_SIZE, dustCursor,
          sole.x, py, sole.z,
          Math.cos(theta) * spd, (0.07 + nextRand() * 0.09) * h, Math.sin(theta) * spd,
          -0.05 * h, 0.45, 0.046 * h, 0.11 * h,
          CLICK_VFX_PALETTE.dust, CLICK_VFX_PALETTE.copper,
          0, 0, 0,
        );
      }
      return;
    }

    // jolt (blow taken): rings CONTRACT onto chest surface (chestPos - dir*0.08), debris thrown along +dir, LED flickers, NO hand flash
    if (ev.kind === "jolt") {
      if (ev.dir) {
        anchorJoltDir.set(ev.dir[0], ev.dir[1], ev.dir[2]).transformDirection(root.matrixWorld).transformDirection(invGroupMat);
      } else {
        anchorJoltDir.set(0, 0, 1);
      }
      if (anchorJoltDir.lengthSq() < 1e-8) anchorJoltDir.set(0, 0, 1);
      else anchorJoltDir.normalize();

      const surfX = anchorChest.x - anchorJoltDir.x * 0.08 * h;
      const surfY = anchorChest.y - anchorJoltDir.y * 0.08 * h;
      const surfZ = anchorChest.z - anchorJoltDir.z * 0.08 * h;
      spawnRing(
        surfX, surfY, surfZ,
        anchorJoltDir.x, anchorJoltDir.y, anchorJoltDir.z,
        0.2 * h, 0.004 * h, 0.2, 0, 0,
        CLICK_VFX_PALETTE.copper, CLICK_VFX_PALETTE.led,
      );
      spawnRing(
        surfX - anchorJoltDir.x * 0.025 * h,
        surfY - anchorJoltDir.y * 0.025 * h,
        surfZ - anchorJoltDir.z * 0.025 * h,
        anchorJoltDir.x, anchorJoltDir.y, anchorJoltDir.z,
        0.24 * h, 0.006 * h, 0.2, 0.03, 0,
        CLICK_VFX_PALETTE.led, CLICK_VFX_PALETTE.copper,
      );
      computeOrthonormalPair(anchorJoltDir.x, anchorJoltDir.y, anchorJoltDir.z, SCRATCH_TANGENT_A, SCRATCH_TANGENT_B);
      for (let i = 0; i < 6; i++) {
        const spreadA = (nextRand() - 0.5) * 0.85;
        const spreadB = (nextRand() - 0.5) * 0.85;
        const fwd = (0.95 + nextRand() * 0.55) * h;
        const upSpd = (0.35 + nextRand() * 0.30) * h;
        debrisCursor = spawnParticle(
          debrisPool, DEBRIS_POOL_SIZE, debrisCursor,
          anchorChest.x + anchorJoltDir.x * 0.09 * h,
          anchorChest.y,
          anchorChest.z + anchorJoltDir.z * 0.09 * h,
          anchorJoltDir.x * fwd + SCRATCH_TANGENT_A.x * spreadA * h + SCRATCH_TANGENT_B.x * spreadB * h,
          upSpd,
          anchorJoltDir.z * fwd + SCRATCH_TANGENT_A.z * spreadA * h + SCRATCH_TANGENT_B.z * spreadB * h,
          3.0 * h, 0.56, 1.0 * h, 0.78 * h,
          0xffffff, 0xc8b0a0,
          (nextRand() - 0.5) * 16, (nextRand() - 0.5) * 16, (nextRand() - 0.5) * 16,
        );
      }
      ledMode = 2;
      ledAge = 0;
      ledLife = 0.3;
    }
  }

  function resetTrails(lx: number, ly: number, lz: number, rx: number, ry: number, rz: number): void {
    trailL.count = 1;
    trailL.head = 0;
    trailL.positions[0] = lx;
    trailL.positions[1] = ly;
    trailL.positions[2] = lz;
    trailL.prevX = lx;
    trailL.prevY = ly;
    trailL.prevZ = lz;
    trailL.hasPrev = true;
    trailL.fadeLevel = 0;
    trailL.line.geometry.setDrawRange(0, 0);
    trailL.line.visible = false;

    trailR.count = 1;
    trailR.head = 0;
    trailR.positions[0] = rx;
    trailR.positions[1] = ry;
    trailR.positions[2] = rz;
    trailR.prevX = rx;
    trailR.prevY = ry;
    trailR.prevZ = rz;
    trailR.hasPrev = true;
    trailR.fadeLevel = 0;
    trailR.line.geometry.setDrawRange(0, 0);
    trailR.line.visible = false;
  }

  function stepTrail(
    buf: TrailBuffer,
    ax: number, ay: number, az: number,
    dt: number, h: number,
    p50: number, p95: number,
  ): void {
    let tipSpeedH = 0;
    if (buf.hasPrev && dt > 1e-5) {
      const dx = ax - buf.prevX;
      const dy = ay - buf.prevY;
      const dz = az - buf.prevZ;
      tipSpeedH = Math.sqrt(dx * dx + dy * dy + dz * dz) / (dt * Math.max(0.05, h));
    }
    buf.prevX = ax;
    buf.prevY = ay;
    buf.prevZ = az;
    buf.hasPrev = true;

    const g = Math.max(0.15, p50);
    const p = Math.max(g + 0.05, p95);
    const targetIntensity = smoothstep(g, p, tipSpeedH);
    const decay = Math.exp(-dt * 12);
    buf.fadeLevel = targetIntensity > buf.fadeLevel ? targetIntensity : buf.fadeLevel * decay + targetIntensity * (1 - decay);

    if (dt > 1e-5 || buf.count === 0) {
      if (buf.count < TRAIL_LEN) {
        const idx = buf.count * 3;
        buf.positions[idx] = ax;
        buf.positions[idx + 1] = ay;
        buf.positions[idx + 2] = az;
        buf.count++;
      } else {
        for (let i = 0; i < TRAIL_LEN - 1; i++) {
          const dst = i * 3;
          const src = (i + 1) * 3;
          buf.positions[dst] = buf.positions[src];
          buf.positions[dst + 1] = buf.positions[src + 1];
          buf.positions[dst + 2] = buf.positions[src + 2];
        }
        const last = (TRAIL_LEN - 1) * 3;
        buf.positions[last] = ax;
        buf.positions[last + 1] = ay;
        buf.positions[last + 2] = az;
      }
      buf.posAttr.needsUpdate = true;
    }

    if (buf.count < 2 || buf.fadeLevel < 0.025) {
      buf.line.visible = false;
      buf.line.geometry.setDrawRange(0, 0);
      return;
    }

    tmpColorA.setHex(CLICK_VFX_PALETTE.brass);
    tmpColorB.setHex(CLICK_VFX_PALETTE.cream);
    const denom = Math.max(1, buf.count - 1);
    for (let i = 0; i < buf.count; i++) {
      const f = i / denom;
      const gain = f * f * buf.fadeLevel;
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, f);
      const off = i * 3;
      buf.colors[off] = SCRATCH_COLOR.r * gain;
      buf.colors[off + 1] = SCRATCH_COLOR.g * gain;
      buf.colors[off + 2] = SCRATCH_COLOR.b * gain;
    }
    buf.colAttr.needsUpdate = true;
    buf.line.geometry.setDrawRange(0, buf.count);
    buf.line.visible = true;
  }

  function warpLocalTime(clip: string, rawT: number, duration: number, timeSec: number): number {
    const dur = Math.max(0.05, duration);
    const rawDt = lastWarpTimeSec >= 0 ? timeSec - lastWarpTimeSec : 0;
    const dt = clamp(rawDt, 0, 0.1);
    const isSeekJump = lastWarpTimeSec >= 0 && (rawDt < -0.001 || rawDt > 0.25);
    lastWarpTimeSec = timeSec;

    if (clip !== lastWarpClip || isSeekJump) {
      lastWarpClip = clip;
      warpSkew = 0;
      hitstopRemain = 0;
    }

    if (hitstopRemain > 0 && dt > 0) {
      warpSkew += dt * (1 - HITSTOP_SLOW_FACTOR);
      hitstopRemain -= dt;
      if (hitstopRemain < 0) hitstopRemain = 0;
    }

    return (((rawT - warpSkew) % dur) + dur) % dur;
  }

  function update(frame: CharacterVfxFrame): void {
    const tPerfStart = performance.now();
    const h = Math.max(0.05, frame.figureWorldHeight);
    const dur = Math.max(0.05, frame.duration);
    const dt = prevUpdateTimeSec >= 0 ? clamp(frame.timeSec - prevUpdateTimeSec, 0, 0.1) : 0;

    invGroupMat.copy(group.matrixWorld).invert();
    readSkinnedSocket(SOCKETS.malletTip_L.vertexIndices, handLBone, anchorTipL);
    readSkinnedSocket(SOCKETS.malletTip_R.vertexIndices, handRBone, anchorTipR);
    readSkinnedSocket(SOCKETS.sole_L.vertexIndices, footLBone, anchorSoleL);
    readSkinnedSocket(SOCKETS.sole_R.vertexIndices, footRBone, anchorSoleR);

    chestBone.getWorldPosition(anchorChest);
    anchorChest.applyMatrix4(invGroupMat);

    faceMount.getWorldPosition(anchorLed);
    tmpHeadUp.copy(SCRATCH_UP).transformDirection(headBone.matrixWorld);
    anchorLed.addScaledVector(tmpHeadUp, AUTHORED_LED_UP_OFFSET_H * h);
    tmpHeadUp.copy(SCRATCH_Z).transformDirection(headBone.matrixWorld);
    anchorLed.addScaledVector(tmpHeadUp, AUTHORED_LED_FWD_OFFSET_H * h);
    anchorLed.applyMatrix4(invGroupMat);

    anchorFeet.copy(anchorSoleL).add(anchorSoleR).multiplyScalar(0.5);
    anchorFeet.y = 0.004 * h;

    anchorClapMid.copy(anchorTipL).add(anchorTipR).multiplyScalar(0.5);
    anchorClapAxis.copy(anchorTipR).sub(anchorTipL);
    if (anchorClapAxis.lengthSq() < 1e-8) anchorClapAxis.set(1, 0, 0);
    else anchorClapAxis.normalize();

    const clipEvs = eventsForClip(frame.clip);
    const stats = clipStats(frame.clip);

    const clipChanged = !hasPrevFrame || frame.clip !== prevClip || frame.timeSec < prevUpdateTimeSec - 0.001;
    let isJumpSeek = false;
    if (!clipChanged) {
      const forwardDist =
        frame.localTime >= prevLocalTime
          ? frame.localTime - prevLocalTime
          : dur - prevLocalTime + frame.localTime;
      if (forwardDist > 0.25) isJumpSeek = true;
    }

    if (clipChanged || isJumpSeek) {
      resetTrails(anchorTipL.x, anchorTipL.y, anchorTipL.z, anchorTipR.x, anchorTipR.y, anchorTipR.z);
    } else {
      if (frame.localTime >= prevLocalTime) {
        for (let i = 0; i < clipEvs.length; i++) {
          const ev = clipEvs[i];
          if (ev.t > prevLocalTime && ev.t <= frame.localTime) emitEvent(ev, h);
        }
      } else {
        for (let i = 0; i < clipEvs.length; i++) {
          const ev = clipEvs[i];
          if (ev.t > prevLocalTime || ev.t <= frame.localTime) emitEvent(ev, h);
        }
      }
      stepTrail(
        trailL,
        anchorTipL.x, anchorTipL.y, anchorTipL.z,
        dt, h,
        stats ? stats.tipSpeedP50 : 0.2,
        stats ? stats.tipSpeedP95 : 1.0,
      );
      stepTrail(
        trailR,
        anchorTipR.x, anchorTipR.y, anchorTipR.z,
        dt, h,
        stats ? stats.tipSpeedP50 : 0.2,
        stats ? stats.tipSpeedP95 : 1.0,
      );
    }

    hasPrevFrame = true;
    prevClip = frame.clip;
    prevLocalTime = frame.localTime;
    prevUpdateTimeSec = frame.timeSec;

    // Windup gather sprites on scheduled strikes
    let gatherL = 0;
    let gatherR = 0;
    for (let i = 0; i < clipEvs.length; i++) {
      const ev = clipEvs[i];
      if (ev.windupStart === undefined) continue;
      if (frame.localTime >= ev.windupStart && frame.localTime < ev.t) {
        const amt = smoothstep(ev.windupStart, ev.t, frame.localTime);
        if (ev.joint === "malletTip_L" && amt > gatherL) gatherL = amt;
        if (ev.joint === "malletTip_R" && amt > gatherR) gatherR = amt;
      }
    }
    if (gatherL > 0.01) {
      gatherSpriteL.visible = true;
      gatherSpriteL.position.copy(anchorTipL);
      const gs = (0.04 + 0.08 * gatherL) * h;
      gatherSpriteL.scale.set(gs, gs, 1);
      gatherMatL.opacity = 0.25 + 0.65 * gatherL;
    } else {
      gatherSpriteL.visible = false;
    }
    if (gatherR > 0.01) {
      gatherSpriteR.visible = true;
      gatherSpriteR.position.copy(anchorTipR);
      const gs = (0.04 + 0.08 * gatherR) * h;
      gatherSpriteR.scale.set(gs, gs, 1);
      gatherMatR.opacity = 0.25 + 0.65 * gatherR;
    } else {
      gatherSpriteR.visible = false;
    }

    // Breath: 2 Hz (120 BPM) tempo LED scaled by clip chestSpeedP90
    const chestNorm = stats ? stats.chestSpeedP90 / MAX_CHEST_P90 : 0.2;
    const breathAmp = 0.25 + 0.75 * clamp(chestNorm, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(frame.localTime * Math.PI * 4);
    const breathStrength = breathAmp * (0.35 + 0.65 * pulse);
    breathSprite.visible = true;
    breathSprite.position.copy(anchorLed);
    const breathSize = (0.055 + 0.055 * breathStrength) * h;
    breathSprite.scale.set(breathSize, breathSize, 1);
    breathMat.opacity = 0.28 + 0.58 * breathStrength;

    // Flash & LED accent flicker
    if (impactFlashAge < impactFlashLife) {
      impactFlashAge += dt;
      const u = clamp(impactFlashAge / impactFlashLife, 0, 1);
      if (u < 1) {
        impactFlashSprite.visible = true;
        impactFlashSprite.position.copy(impactFlashPos);
        const fs = impactFlashSize * (0.65 + 0.75 * u);
        impactFlashSprite.scale.set(fs, fs, 1);
        impactFlashMat.color.setHex(impactFlashColor);
        impactFlashMat.opacity = (1 - u) * (1 - u);
      } else {
        impactFlashSprite.visible = false;
      }
    } else {
      impactFlashSprite.visible = false;
    }

    if (ledMode !== 0) {
      ledAge += dt;
      if (ledAge >= ledLife) {
        ledMode = 0;
        ledFlashSprite.visible = false;
      } else {
        const u = clamp(ledAge / ledLife, 0, 1);
        let blink = 1 - u;
        if (ledMode === 2) {
          // 3 distinct blinks over 0.30 s
          const wave = Math.sin(u * Math.PI * 6);
          blink = wave > 0 ? (1 - u * 0.5) : 0.05;
        }
        ledFlashSprite.visible = true;
        ledFlashSprite.position.copy(anchorLed);
        const ls = (0.12 + 0.10 * blink) * h;
        ledFlashSprite.scale.set(ls, ls, 1);
        ledFlashMat.opacity = clamp(blink, 0, 1);
      }
    } else {
      ledFlashSprite.visible = false;
    }

    // Ambient motes in cylinder r=0.6H, y=0..1.2H
    const bodyNorm = stats ? stats.meanBodySpeed / MAX_MEAN_BODY_SPEED : 0.2;
    const driftMul = 0.3 + clamp(bodyNorm, 0, 1);
    for (let i = 0; i < MOTE_COUNT; i++) {
      moteHeights[i] += moteSpeeds[i] * driftMul * dt;
      if (moteHeights[i] > 1.2) moteHeights[i] -= 1.2;
      moteAngles[i] += (0.18 + 0.22 * driftMul) * dt * ((i & 1) === 0 ? 1 : -1);
      const ang = moteAngles[i];
      const rad = moteRadii[i] * h * (1 + 0.08 * Math.sin(frame.timeSec * 1.4 + motePhases[i]));
      const off = i * 3;
      motePositions[off] = Math.cos(ang) * rad;
      motePositions[off + 1] = moteHeights[i] * h;
      motePositions[off + 2] = Math.sin(ang) * rad;
    }
    motePosAttr.needsUpdate = true;
    moteMat.size = 0.026 * h;
    motesPoints.visible = true;

    // Step InstancedMesh pools
    let ringVis = 0;
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const slot = ringPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age < slot.delay) continue;
      const tNorm = (slot.age - slot.delay) / slot.life;
      if (tNorm >= 1) {
        slot.active = false;
        continue;
      }
      const ease = 1 - (1 - tNorm) * (1 - tNorm);
      const radius = slot.r0 + (slot.r1 - slot.r0) * ease;
      const fade = (1 - tNorm) * (1 - tNorm);
      SCRATCH_POS.set(slot.px, slot.py + slot.riseY * ease, slot.pz);
      makeBasisFromNormal(slot.nx, slot.ny, slot.nz, SCRATCH_QUAT);
      SCRATCH_SCALE.set(radius, radius, 1);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      ringMesh.setMatrixAt(ringVis, SCRATCH_MAT);
      tmpColorA.setHex(slot.c0);
      tmpColorB.setHex(slot.c1);
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, tNorm).multiplyScalar(fade);
      ringMesh.setColorAt(ringVis, SCRATCH_COLOR);
      ringVis++;
    }
    ringMesh.count = ringVis;
    ringMesh.visible = ringVis > 0;
    if (ringVis > 0) {
      ringMesh.instanceMatrix.needsUpdate = true;
      if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
    }

    let rippleVis = 0;
    for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
      const slot = ripplePool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age < slot.delay) continue;
      const tNorm = (slot.age - slot.delay) / slot.life;
      if (tNorm >= 1) {
        slot.active = false;
        continue;
      }
      const ease = 1 - (1 - tNorm) * (1 - tNorm);
      const radius = slot.r0 + (slot.r1 - slot.r0) * ease;
      const fade = (1 - tNorm) * 0.85;
      SCRATCH_POS.set(slot.px, slot.py, slot.pz);
      SCRATCH_QUAT.identity();
      SCRATCH_SCALE.set(radius, 1, radius);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      rippleMesh.setMatrixAt(rippleVis, SCRATCH_MAT);
      tmpColorA.setHex(slot.c0);
      tmpColorB.setHex(slot.c1);
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, tNorm).multiplyScalar(fade);
      rippleMesh.setColorAt(rippleVis, SCRATCH_COLOR);
      rippleVis++;
    }
    rippleMesh.count = rippleVis;
    rippleMesh.visible = rippleVis > 0;
    if (rippleVis > 0) {
      rippleMesh.instanceMatrix.needsUpdate = true;
      if (rippleMesh.instanceColor) rippleMesh.instanceColor.needsUpdate = true;
    }

    let sparkVis = 0;
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const slot = sparkPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.life) {
        slot.active = false;
        continue;
      }
      const tNorm = slot.age / slot.life;
      slot.vy -= slot.gravity * dt;
      slot.px += slot.vx * dt;
      slot.py += slot.vy * dt;
      slot.pz += slot.vz * dt;
      if (slot.py < 0.003 * h && slot.vy < 0) {
        slot.py = 0.003 * h;
        slot.vy = -slot.vy * 0.25;
      }
      const sc = slot.size0 + (slot.size1 - slot.size0) * tNorm;
      const fade = 1 - tNorm * tNorm;
      SCRATCH_POS.set(slot.px, slot.py, slot.pz);
      SCRATCH_V2.set(slot.vx, slot.vy, slot.vz);
      if (SCRATCH_V2.lengthSq() > 1e-8) {
        SCRATCH_V2.normalize();
        SCRATCH_QUAT.setFromUnitVectors(SCRATCH_Z, SCRATCH_V2);
      } else {
        SCRATCH_QUAT.identity();
      }
      SCRATCH_SCALE.set(sc, sc, sc * 1.4);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      sparkMesh.setMatrixAt(sparkVis, SCRATCH_MAT);
      tmpColorA.setHex(slot.c0);
      tmpColorB.setHex(slot.c1);
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, tNorm).multiplyScalar(fade);
      sparkMesh.setColorAt(sparkVis, SCRATCH_COLOR);
      sparkVis++;
    }
    sparkMesh.count = sparkVis;
    sparkMesh.visible = sparkVis > 0;
    if (sparkVis > 0) {
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    }

    let dustVis = 0;
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const slot = dustPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.life) {
        slot.active = false;
        continue;
      }
      const tNorm = slot.age / slot.life;
      const drag = Math.exp(-dt * 4.5);
      slot.vx *= drag;
      slot.vz *= drag;
      slot.vy -= slot.gravity * dt;
      slot.px += slot.vx * dt;
      slot.py += slot.vy * dt;
      slot.pz += slot.vz * dt;
      const sc = slot.size0 + (slot.size1 - slot.size0) * tNorm;
      const fade = (1 - tNorm) * (1 - tNorm) * 0.72;
      SCRATCH_POS.set(slot.px, slot.py, slot.pz);
      SCRATCH_QUAT.identity();
      SCRATCH_SCALE.set(sc, sc * 0.62, sc);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      dustMesh.setMatrixAt(dustVis, SCRATCH_MAT);
      tmpColorA.setHex(slot.c0);
      tmpColorB.setHex(slot.c1);
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, tNorm).multiplyScalar(fade);
      dustMesh.setColorAt(dustVis, SCRATCH_COLOR);
      dustVis++;
    }
    dustMesh.count = dustVis;
    dustMesh.visible = dustVis > 0;
    if (dustVis > 0) {
      dustMesh.instanceMatrix.needsUpdate = true;
      if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;
    }

    let debrisVis = 0;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const slot = debrisPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.life) {
        slot.active = false;
        continue;
      }
      const tNorm = slot.age / slot.life;
      slot.vy -= slot.gravity * dt;
      slot.px += slot.vx * dt;
      slot.py += slot.vy * dt;
      slot.pz += slot.vz * dt;
      if (slot.py < 0.008 * h && slot.vy < 0) {
        slot.py = 0.008 * h;
        slot.vy = -slot.vy * 0.35;
        slot.vx *= 0.7;
        slot.vz *= 0.7;
      }
      slot.rx += slot.vrx * dt;
      slot.ry += slot.vry * dt;
      slot.rz += slot.vrz * dt;
      const sc = (slot.size0 + (slot.size1 - slot.size0) * tNorm) * (1 - tNorm * 0.6);
      SCRATCH_POS.set(slot.px, slot.py, slot.pz);
      SCRATCH_V3.set(slot.rx, slot.ry, slot.rz);
      SCRATCH_QUAT.setFromAxisAngle(SCRATCH_UP, slot.ry);
      SCRATCH_MAT.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE.set(sc, sc, sc));
      debrisMesh.setMatrixAt(debrisVis, SCRATCH_MAT);
      tmpColorA.setHex(slot.c0);
      tmpColorB.setHex(slot.c1);
      SCRATCH_COLOR.copy(tmpColorA).lerp(tmpColorB, tNorm);
      debrisMesh.setColorAt(debrisVis, SCRATCH_COLOR);
      debrisVis++;
    }
    debrisMesh.count = debrisVis;
    debrisMesh.visible = debrisVis > 0;
    if (debrisVis > 0) {
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
    }

    layer.lastLocalTime = frame.localTime;
    layer.lastUpdateMs = performance.now() - tPerfStart;
  }

  function dispose(): void {
    ringGeo.dispose();
    ringMat.dispose();
    ringMesh.dispose();
    rippleGeo.dispose();
    rippleMat.dispose();
    rippleMesh.dispose();
    sparkGeo.dispose();
    sparkMat.dispose();
    sparkMesh.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    dustMesh.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
    debrisMesh.dispose();
    breathMat.dispose();
    impactFlashMat.dispose();
    ledFlashMat.dispose();
    gatherMatL.dispose();
    gatherMatR.dispose();
    trailL.line.geometry.dispose();
    trailL.mat.dispose();
    trailR.line.geometry.dispose();
    trailR.mat.dispose();
    moteGeo.dispose();
    moteMat.dispose();
    softTex.dispose();
  }

  const layer: CharacterVfxLayer = {
    group,
    warpLocalTime,
    update,
    lastUpdateMs: 0,
    lastLocalTime: 0,
    dispose,
  };
  return layer;
}
