import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { makePaperMat, windSway } from "./paperCraft.ts";

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;
interface TreePerchContext { readonly beat: number; readonly active: boolean; readonly rms: number; readonly sectionName: string }

export interface CaravanTreeHandle {
  readonly group: THREE.Group;
  readonly ready: Promise<void>;
  readonly update: (elapsedSec: number, orbitBeat: number, ctx: TreePerchContext, wagonGroup: THREE.Group) => void;
  readonly resetRestPose: () => void;
  readonly dispose: () => void;
}

const TREE_ORIGIN = new THREE.Vector3(0, 0, 0);
const TALLY_PERCH = new THREE.Vector3(-0.68, 2.56, 0.24);
const CHIP_PERCH = new THREE.Vector3(0.76, 2.18, 0.26);
const HITCH_PERCH = new THREE.Vector3(1.64, 1.05, 0.68);
const SWOOP_START = 48;
const SWOOP_END = 51;
const _wagonW = new THREE.Vector3();
const _wagonQ = new THREE.Quaternion();
const smoothstep = (t: number) => { const u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); };

function makeBarkTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#6d4831"; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const r = (k: number) => Math.abs(Math.sin((i + 3) * k) * 43758.5453) % 1;
    ctx.strokeStyle = i % 3 === 0 ? "#8a5f42" : "#4b2f1f"; ctx.lineWidth = 2 + r(11.7) * 5; ctx.globalAlpha = 0.3 + r(23.1) * 0.35;
    const x = r(17.3) * 256;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + (r(7.1) - 0.5) * 18, 85, x + (r(3.7) - 0.5) * 18, 170, x + (r(5.9) - 0.5) * 10, 256); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1.5, 1.5);
  return tex;
}

function makeCanopyCardTex(fill: string, shade: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 192;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 256, 192); ctx.beginPath();
  for (const [cx, cy, r] of [[64, 118, 46], [108, 72, 54], [158, 78, 52], [198, 118, 44], [128, 128, 56]] as const) {
    ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = "#f2e7d0"; ctx.fill(); ctx.save(); ctx.clip();
  ctx.fillStyle = fill; ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = shade; ctx.globalAlpha = 0.35; ctx.fillRect(0, 114, 256, 78);
  ctx.strokeStyle = "#f4ebd7"; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.16;
  for (let i = 0; i < 120; i++) {
    const r = (k: number) => Math.abs(Math.sin((i + 19) * k) * 43758.5453) % 1;
    const x = r(12.3) * 256, y = r(41.9) * 192, a = r(7.7) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11); ctx.stroke();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFoliageCards(group: THREE.Group, track: TrackFn): THREE.Object3D[] {
  const mats = [
    track(makePaperMat({ map: track(makeCanopyCardTex("#567f48", "#3e5e37")), alphaTest: 0.35, side: THREE.DoubleSide })),
    track(makePaperMat({ map: track(makeCanopyCardTex("#78964e", "#526f3b")), alphaTest: 0.35, side: THREE.DoubleSide })),
    track(makePaperMat({ map: track(makeCanopyCardTex("#c79d47", "#9a712e")), alphaTest: 0.35, side: THREE.DoubleSide })),
  ];
  const cardGeo = track(new THREE.PlaneGeometry(2.55, 1.85));
  // Clean front-to-back layered Z offsets eliminate intersecting vertical clipping seams.
  const specs: readonly [number, number, number, number, number, number][] = [
    [0.12, 3.22, -0.82, 1.08, 0.0, 1],
    [-0.96, 3.24, -0.58, 0.86, 0.08, 1],
    [0.98, 3.20, -0.44, 0.88, -0.08, 2],
    [0.02, 3.66, -0.24, 1.14, 0.0, 0],
    [-0.42, 3.74, -0.04, 0.72, -0.04, 2],
    [0.44, 3.68, 0.14, 0.74, 0.04, 0],
  ];
  return specs.map(([x, y, z, s, ry, mi], idx) => {
    const card = new THREE.Mesh(cardGeo, mats[mi]!);
    card.name = `LeafCanopy_${idx}`; card.position.set(x, y, z); card.rotation.y = ry; card.scale.setScalar(s);
    card.castShadow = true; card.receiveShadow = true; group.add(card);
    return card;
  });
}

function buildTrunkAndBranches(group: THREE.Group, grainTex: THREE.Texture, track: TrackFn): void {
  const barkMat = track(new THREE.MeshStandardMaterial({ name: "TreeBarkMat", map: track(makeBarkTex()), bumpMap: grainTex, bumpScale: 0.018, roughness: 0.94 }));
  const padMat = track(makePaperMat({ color: "#ead9bc" }));
  const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.44, 2.75, 10)), barkMat);
  trunk.name = "TreeTrunk"; trunk.position.set(0, 1.375, 0); trunk.castShadow = true; trunk.receiveShadow = true;
  group.add(trunk);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const root = new THREE.Mesh(track(new THREE.ConeGeometry(0.22, 0.72, 5)), barkMat);
    root.name = `TreeRoot_${i}`; root.position.set(Math.cos(a) * 0.42, 0.24, Math.sin(a) * 0.42);
    root.rotation.set(Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72); root.castShadow = true; group.add(root);
  }
  const addPerch = (name: string, bx: number, by: number, bz: number, rz: number, localPadPos: THREE.Vector3, r: number) => {
    const br = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.14, 1.06, 8)), barkMat);
    br.name = `${name}Branch`; br.position.set(bx, by, bz); br.rotation.set(0.16, 0, rz); br.castShadow = true;
    const pad = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r - 0.02, 0.055, 10)), padMat);
    pad.name = `${name}Pad`; pad.position.copy(localPadPos).add(new THREE.Vector3(0, -0.025, 0)); pad.castShadow = true;
    group.add(br, pad);
  };
  const tallyLocal = TALLY_PERCH.clone().sub(TREE_ORIGIN);
  const chipLocal = CHIP_PERCH.clone().sub(TREE_ORIGIN);
  addPerch("TallyPerch", tallyLocal.x * 0.55, tallyLocal.y - 0.14, tallyLocal.z * 0.65, -Math.PI / 2 + 0.18, tallyLocal, 0.24);
  addPerch("ChipPerch", chipLocal.x * 0.55, chipLocal.y - 0.12, chipLocal.z * 0.65, -Math.PI / 2 + 0.22, chipLocal, 0.22);
  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.41, 0.44, 0.14, 12)), track(makePaperMat({ color: "#b93c34" })));
  collar.name = "TreeRibbonCollar"; collar.position.set(0, 0.72, 0); group.add(collar);
}

function normalizePerchModel(root: THREE.Object3D, targetHeight: number, name: string): THREE.Group {
  const wrap = new THREE.Group(); wrap.name = name; root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), size = new THREE.Vector3(), center = new THREE.Vector3();
  box.getSize(size); box.getCenter(center);
  const sc = targetHeight / Math.max(0.05, size.y);
  root.scale.multiplyScalar(sc); root.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  wrap.add(root); return wrap;
}

function updateTallyFlight(tally: THREE.Group, parent: THREE.Object3D, elapsedSec: number, ctx: TreePerchContext, wagonGroup: THREE.Group): void {
  wagonGroup.updateMatrixWorld(true);
  parent.updateMatrixWorld(true);
  if (!ctx.active || ctx.beat < SWOOP_START) {
    tally.position.copy(TALLY_PERCH);
    tally.rotation.set(0, 0.28, windSway(elapsedSec, TALLY_PERCH.x, TALLY_PERCH.z, 1.8));
  } else if (ctx.beat < SWOOP_END) {
    const rawT = Math.min(1, Math.max(0, (ctx.beat - SWOOP_START) / (SWOOP_END - SWOOP_START)));
    _wagonW.copy(HITCH_PERCH); wagonGroup.localToWorld(_wagonW); parent.worldToLocal(_wagonW);
    tally.position.lerpVectors(TALLY_PERCH, _wagonW, smoothstep(rawT));
    tally.position.y += Math.sin(rawT * Math.PI) * 0.85;
    const bank = Math.sin(rawT * Math.PI);
    tally.rotation.set(0.28 * bank, Math.atan2(_wagonW.x - TALLY_PERCH.x, _wagonW.z - TALLY_PERCH.z + 0.5) * bank, -0.24 * bank);
  } else {
    _wagonW.copy(HITCH_PERCH); wagonGroup.localToWorld(_wagonW); parent.worldToLocal(_wagonW);
    tally.position.copy(_wagonW);
    wagonGroup.getWorldQuaternion(_wagonQ); tally.quaternion.copy(_wagonQ);
    tally.rotateY(-0.18); tally.rotateZ(windSway(elapsedSec, HITCH_PERCH.x, HITCH_PERCH.z, 1.6));
  }
}

interface PerchRig { actor: THREE.Group; mixer: THREE.AnimationMixer | null; clips: Map<string, THREE.AnimationClip>; active: string }

function loadPerchRig(
  url: string, height: number, name: string, restPos: THREE.Vector3, parent: THREE.Group,
  isDisposed: () => boolean, onReady: (rig: PerchRig) => void,
) {
  return new GLTFLoader().loadAsync(url).then((g) => {
    if (isDisposed()) return;
    const actor = normalizePerchModel(g.scene, height, name);
    actor.position.copy(restPos); parent.add(actor);
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of g.animations) clips.set(c.name, c);
    const mixer = g.animations.length > 0 ? new THREE.AnimationMixer(g.scene) : null;
    onReady({ actor, mixer, clips, active: "" });
  }).catch(() => {});
}

function stepPerchClip(rig: PerchRig, name: string, stepSec: number, changed: boolean): void {
  if (rig.mixer && rig.active !== name) {
    const clip = rig.clips.get(name) ?? rig.clips.get("idle");
    if (clip) { rig.mixer.stopAllAction(); rig.mixer.clipAction(clip).reset().play(); rig.active = name; }
  }
  if (rig.mixer && changed) rig.mixer.update(stepSec);
}

/** Build the Perch Tree at `(-2.85, 0, -1.35)` mounting Tally (`tally-3d.glb`) & `img2threejs` 3D Chip. */
export function buildCaravanTree(parent: THREE.Group, grainTex: THREE.Texture, track: TrackFn): CaravanTreeHandle {
  const group = new THREE.Group(); group.name = "CenterpiecePerchTree"; group.position.copy(TREE_ORIGIN); parent.add(group);
  buildTrunkAndBranches(group, grainTex, track);
  const foliageCards = buildFoliageCards(group, track);
  let tally: PerchRig | null = null, chip: PerchRig | null = null, lastBeat = -1, disposed = false;
  const loadTally = loadPerchRig("/cast/tally/tally-3d.glb", 0.92, "TallyPerchActor", TALLY_PERCH, parent, () => disposed, (r) => { tally = r; });
  const loadChip = loadPerchRig("/cast/chip/chip-img2threejs.glb", 0.68, "ChipImg2ThreeJS", CHIP_PERCH, parent, () => disposed, (r) => { chip = r; });
  return {
    group, ready: Promise.all([loadTally, loadChip]).then(() => undefined),
    resetRestPose() {
      lastBeat = -1;
      if (tally) { tally.active = ""; tally.actor.position.copy(TALLY_PERCH); tally.actor.rotation.set(0, 0.22, 0); }
      if (chip) { chip.active = ""; chip.actor.position.copy(CHIP_PERCH); chip.actor.rotation.set(0, -0.26, 0); }
    },
    update(elapsedSec, orbitBeat, ctx, wagonGroup) {
      foliageCards.forEach((c, i) => { c.rotation.z = windSway(elapsedSec, c.position.x + i * 0.3, c.position.z, 1.35) * 0.85; });
      const b = ctx.active ? ctx.beat : orbitBeat;
      const stepSec = lastBeat < 0 ? 0.01 : Math.min(0.1, Math.max(0.01, (b - lastBeat) * 0.5));
      const changed = lastBeat < 0 || Math.abs(b - lastBeat) > 0.001;
      const isBow = /curtain|finale|bow/i.test(ctx.sectionName);
      if (chip) {
        chip.actor.position.copy(CHIP_PERCH);
        chip.actor.rotation.set(0, -0.22, windSway(elapsedSec, CHIP_PERCH.x, CHIP_PERCH.z, 2.0, 0.9));
        stepPerchClip(chip, !ctx.active || ctx.beat < SWOOP_START ? "idle" : isBow ? "bow" : "sing", stepSec, changed);
      }
      if (tally) {
        const flight = tally.clips.has("swoop") ? "swoop" : "cheer";
        stepPerchClip(tally, !ctx.active || ctx.beat < SWOOP_START ? "idle" : ctx.beat < SWOOP_END ? flight : isBow ? "bow" : "sing", stepSec, changed);
        updateTallyFlight(tally.actor, parent, elapsedSec, ctx, wagonGroup);
      }
      lastBeat = b;
    },
    dispose() { disposed = true; tally?.mixer?.stopAllAction(); chip?.mixer?.stopAllAction(); if (tally) parent.remove(tally.actor); if (chip) parent.remove(chip.actor); },
  };
}
