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

const TALLY_PERCH = new THREE.Vector3(-0.68, 2.52, 0.24);
const CHIP_PERCH = new THREE.Vector3(0.76, 1.98, 0.26);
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
  const addPerch = (name: string, bx: number, by: number, rz: number, padPos: THREE.Vector3, r: number) => {
    const br = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.14, 1.06, 8)), barkMat);
    br.name = `${name}Branch`; br.position.set(bx, by, 0.21); br.rotation.set(0.16, 0, rz); br.castShadow = true;
    const pad = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r - 0.02, 0.055, 10)), padMat);
    pad.name = `${name}Pad`; pad.position.copy(padPos).add(new THREE.Vector3(0, -0.025, 0)); pad.castShadow = true;
    group.add(br, pad);
  };
  addPerch("TallyPerch", -0.56, 2.38, Math.PI / 2 - 0.16, TALLY_PERCH, 0.24);
  addPerch("ChipPerch", 0.56, 1.88, -Math.PI / 2 + 0.18, CHIP_PERCH, 0.22);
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

function updateTallyFlight(tally: THREE.Group, b: number, ctx: TreePerchContext, wagonGroup: THREE.Group): void {
  wagonGroup.updateMatrixWorld(true);
  if (!ctx.active || ctx.beat < SWOOP_START) {
    tally.position.set(TALLY_PERCH.x, TALLY_PERCH.y + Math.abs(Math.sin(b * Math.PI)) * 0.03, TALLY_PERCH.z);
    tally.rotation.set(Math.sin(b * Math.PI * 0.5) * 0.05, 0.24 + Math.sin(b * Math.PI * 0.25) * 0.08, Math.sin(b * Math.PI) * 0.055);
  } else if (ctx.beat < SWOOP_END) {
    const rawT = Math.min(1, Math.max(0, (ctx.beat - SWOOP_START) / (SWOOP_END - SWOOP_START)));
    _wagonW.copy(HITCH_PERCH); wagonGroup.localToWorld(_wagonW);
    tally.position.lerpVectors(TALLY_PERCH, _wagonW, smoothstep(rawT));
    tally.position.y += Math.sin(rawT * Math.PI) * 0.72;
    const bank = Math.sin(rawT * Math.PI);
    tally.rotation.set(0.32 * bank, Math.atan2(_wagonW.x - TALLY_PERCH.x, _wagonW.z - TALLY_PERCH.z + 0.5) * bank, -0.26 * bank);
  } else {
    _wagonW.copy(HITCH_PERCH); wagonGroup.localToWorld(_wagonW);
    tally.position.copy(_wagonW); tally.position.y += Math.abs(Math.sin(b * Math.PI)) * 0.03;
    wagonGroup.getWorldQuaternion(_wagonQ); tally.quaternion.copy(_wagonQ);
    tally.rotateY(-0.18); tally.rotateZ(Math.sin(b * Math.PI) * 0.05);
  }
}

function buildTallyBeacon(tallyWrap: THREE.Group, track: TrackFn): THREE.MeshStandardMaterial {
  const domeMat = track(new THREE.MeshStandardMaterial({ color: "#e5382c", emissive: "#ff2a1e", emissiveIntensity: 1.0, roughness: 0.25 }));
  const dome = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 12, 10)), domeMat);
  dome.name = "TallyBeaconDome"; dome.position.set(0, 0.82, 0.02);
  tallyWrap.add(dome);
  return domeMat;
}

function loadTallyPerch(parent: THREE.Group, track: TrackFn, isDisposed: () => boolean, onReady: (actor: THREE.Group, dome: THREE.MeshStandardMaterial, mixer: THREE.AnimationMixer, clips: Map<string, THREE.AnimationClip>) => void) {
  // Canon rigged owl-headed Tally (`tally-3d.glb`), since `createTallyForgeModel.ts` is an unfinished stick-figure blockout.
  return new GLTFLoader().loadAsync("/cast/tally/tally-3d.glb").then((g) => {
    if (isDisposed()) return;
    const actor = normalizePerchModel(g.scene, 0.92, "TallyPerchActor");
    actor.position.copy(TALLY_PERCH);
    const dome = buildTallyBeacon(actor, track);
    const mixer = new THREE.AnimationMixer(g.scene);
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of g.animations) clips.set(c.name, c);
    parent.add(actor);
    onReady(actor, dome, mixer, clips);
  }).catch(() => {});
}

/** Build the Centerpiece Perch Tree at (0,0,0) mounting Tally (`tally-3d.glb` + beacon) & `img2threejs` 3D Chip. */
export function buildCaravanTree(parent: THREE.Group, grainTex: THREE.Texture, track: TrackFn): CaravanTreeHandle {
  const group = new THREE.Group(); group.name = "CenterpiecePerchTree"; parent.add(group);
  buildTrunkAndBranches(group, grainTex, track);
  const foliageCards = buildFoliageCards(group, track);
  let tallyActor: THREE.Group | null = null, chipActor: THREE.Group | null = null;
  let tallyDomeMat: THREE.MeshStandardMaterial | null = null, tallyMixer: THREE.AnimationMixer | null = null;
  let tallyClips: Map<string, THREE.AnimationClip> | null = null, activeClip = "", lastBeat = -1, disposed = false;
  const loadTally = loadTallyPerch(parent, track, () => disposed, (a, d, m, c) => {
    tallyActor = a; tallyDomeMat = d; tallyMixer = m; tallyClips = c;
  });
  const loadChip = new GLTFLoader().loadAsync("/cast/chip/chip-img2threejs.glb").then((g) => {
    if (disposed) return;
    chipActor = normalizePerchModel(g.scene, 0.68, "ChipImg2ThreeJS");
    chipActor.position.copy(CHIP_PERCH); parent.add(chipActor);
  }).catch(() => {});
  const playClip = (name: string) => {
    if (!tallyMixer || !tallyClips || activeClip === name) return;
    const clip = tallyClips.get(name) ?? tallyClips.get("idle");
    if (!clip) return;
    tallyMixer.stopAllAction(); tallyMixer.clipAction(clip).reset().play(); activeClip = name;
  };
  return {
    group, ready: Promise.all([loadTally, loadChip]).then(() => undefined),
    resetRestPose() {
      lastBeat = -1; activeClip = "";
      if (tallyActor) { tallyActor.position.copy(TALLY_PERCH); tallyActor.rotation.set(0, 0.22, 0); }
      if (chipActor) { chipActor.position.copy(CHIP_PERCH); chipActor.rotation.set(0, -0.26, 0); }
    },
    update(elapsedSec, orbitBeat, ctx, wagonGroup) {
      foliageCards.forEach((c, i) => { c.rotation.z = windSway(elapsedSec, c.position.x + i * 0.3, c.position.z, 1.35) * 0.85; });
      const b = ctx.active ? ctx.beat : orbitBeat;
      if (chipActor) {
        const cheer = ctx.active && /chorus|horn|curtain/i.test(ctx.sectionName) ? 0.08 : 0.035;
        chipActor.position.set(CHIP_PERCH.x, CHIP_PERCH.y + Math.abs(Math.sin(b * Math.PI * 1.5)) * cheer, CHIP_PERCH.z);
        chipActor.rotation.set(Math.sin(b * Math.PI) * 0.06, -0.28 + Math.sin(b * Math.PI * 0.5) * 0.12, Math.sin(b * Math.PI * 2) * 0.09);
      }
      if (!tallyActor) return;
      playClip(!ctx.active || ctx.beat < SWOOP_START ? "idle" : ctx.beat < SWOOP_END ? "cheer" : "sing");
      if (tallyMixer && (lastBeat < 0 || Math.abs(b - lastBeat) > 0.001)) tallyMixer.update(lastBeat < 0 ? 0.01 : Math.min(0.1, Math.max(0.01, (b - lastBeat) * 0.5)));
      lastBeat = b;
      if (tallyDomeMat) tallyDomeMat.emissiveIntensity = 0.65 + (Math.sin(b * Math.PI * 2) * 0.5 + 0.5) * 1.45 + ctx.rms * 1.2;
      updateTallyFlight(tallyActor, b, ctx, wagonGroup);
    },
    dispose() { disposed = true; tallyMixer?.stopAllAction(); if (tallyActor) parent.remove(tallyActor); if (chipActor) parent.remove(chipActor); },
  };
}
