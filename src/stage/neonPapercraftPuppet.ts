import * as THREE from "three";
import { clampDt, edgeColorFor, FlapSpring, makePaperMat } from "./paperCraft.ts";

const NEON_BASE = "/stage-assets/papercraft/neon";
const POSE_IDS = ["idle", "sing_mid", "sing_open", "hero_high_voltage", "bow"] as const;
type PoseId = (typeof POSE_IDS)[number];

const STAGE_HEIGHT = 0.95 * 1.12;
const CARD_T = 0.022;
const TWOS_STEP = 1 / 12;
const ALPHA_TEST = 0.35;

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

export interface NeonPapercraftHandle {
  readonly group: THREE.Group;
  readonly ready: Promise<void>;
  readonly step: (beat: number, dt: number, rms: number, singing: boolean, sectionName: string, directive?: string) => void;
  readonly dispose: () => void;
}

interface PoseEntry {
  readonly node: THREE.Group;
  readonly glowMat: THREE.MeshBasicMaterial;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load Neon papercraft texture: ${src}`));
    img.src = src;
  });
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function buildPoseTextures(colImg: HTMLImageElement, emImg: HTMLImageElement, maxAniso: number, track: TrackFn) {
  const cw = colImg.naturalWidth || colImg.width, ch = colImg.naturalHeight || colImg.height;
  const [frontC, fg] = makeCanvas(cw, ch);
  fg.drawImage(colImg, 0, 0, cw, ch);
  fg.save();
  fg.globalCompositeOperation = "source-atop";
  const gr = fg.createLinearGradient(0, ch, 0, ch * 0.84);
  gr.addColorStop(0, "rgba(42,24,12,0.14)");
  gr.addColorStop(1, "rgba(42,24,12,0)");
  fg.fillStyle = gr;
  fg.fillRect(0, ch * 0.82, cw, ch * 0.2);
  fg.restore();
  const [coreC, cg] = makeCanvas(cw, ch);
  cg.drawImage(frontC, 0, 0);
  cg.globalCompositeOperation = "source-in";
  cg.fillStyle = edgeColorFor("#5a3f30");
  cg.fillRect(0, 0, cw, ch);
  const wrap = (tex: THREE.Texture) => { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso; tex.needsUpdate = true; return track(tex); };
  return { frontTex: wrap(new THREE.CanvasTexture(frontC)), coreTex: wrap(new THREE.CanvasTexture(coreC)), emTex: wrap(new THREE.Texture(emImg)), aspect: cw / Math.max(1, ch) };
}

function makeSlabPlane(w: number, h: number, flipBack: boolean, track: TrackFn): THREE.PlaneGeometry {
  const geo = track(new THREE.PlaneGeometry(w, h));
  if (flipBack) {
    const uv = geo.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    geo.rotateY(Math.PI);
  }
  geo.translate(0, h * 0.5, 0);
  return geo;
}

function buildDieCutPose(pose: PoseId, colImg: HTMLImageElement, emImg: HTMLImageElement, maxAniso: number, track: TrackFn): PoseEntry {
  const { frontTex, coreTex, emTex, aspect } = buildPoseTextures(colImg, emImg, maxAniso, track);
  const w = STAGE_HEIGHT * aspect;
  const gF = makeSlabPlane(w, STAGE_HEIGHT, false, track);
  const gB = makeSlabPlane(w, STAGE_HEIGHT, true, track);
  const frontMat = track(makePaperMat({ map: frontTex, alphaTest: ALPHA_TEST }));
  const coreMat = track(makePaperMat({ map: coreTex, side: THREE.DoubleSide, alphaTest: ALPHA_TEST }));
  const dMat = track(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frontTex, alphaTest: ALPHA_TEST }));
  const dDbl = track(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frontTex, alphaTest: ALPHA_TEST, side: THREE.DoubleSide }));

  const addLayer = (geo: THREE.PlaneGeometry, mat: THREE.Material, z: number, dm: THREE.MeshDepthMaterial, cast: boolean) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.receiveShadow = true;
    m.castShadow = cast;
    m.customDepthMaterial = dm;
    return m;
  };
  const glowMat = track(new THREE.MeshBasicMaterial({
    map: emTex, color: new THREE.Color(1, 1, 1), blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false,
  }));
  const glow = new THREE.Mesh(gF, glowMat);
  glow.name = `NeonGlow_${pose}`;
  glow.position.z = CARD_T * 0.5 + 0.0025;
  glow.renderOrder = 2;

  const node = new THREE.Group();
  node.name = `NeonPose_${pose}`;
  node.visible = pose === "idle";
  node.add(
    addLayer(gF, frontMat, CARD_T * 0.5, dMat, true),
    addLayer(gB, frontMat, -CARD_T * 0.5, dMat, true),
    addLayer(gF, coreMat, -CARD_T * 0.17, dDbl, false),
    addLayer(gF, coreMat, CARD_T * 0.17, dDbl, false),
    glow,
  );
  return { node, glowMat };
}

function selectPose(beat: number, rms: number, singing: boolean, sectionName: string, directive?: string): PoseId {
  const sec = sectionName.toLowerCase();
  const dir = (directive ?? "").toLowerCase();
  if (dir.includes("bow") || sec.includes("bow") || sec.includes("curtain")) return "bow";
  if (dir.includes("cheer") || dir.includes("celebrate") || sec.includes("horn") || sec.includes("cheer") || sec.includes("celebrate")) {
    return "hero_high_voltage";
  }
  if (!singing) return "idle";
  const phase = Math.floor(beat * 4) % 4;
  if (rms > 0.34 || phase === 1) return "sing_open";
  return rms > 0.11 || phase >= 2 ? "sing_mid" : "idle";
}

function createStepper(hinge: THREE.Group, poses: Map<PoseId, PoseEntry>) {
  const flap = new FlapSpring(0, 0.52);
  flap.set(1);
  let activePose: PoseId = "idle";
  let twosAccum = 0;
  let wasSinging = false;
  let lastBeatHalf = -1;
  let glowLevel = 0.72;
  return (beat: number, rawDt: number, rms: number, singing: boolean, sectionName: string, directive?: string) => {
    const dt = clampDt(rawDt);
    const beatHalf = Math.floor(beat * 2);
    const onset = (singing && !wasSinging) || (singing && rms > 0.2 && beatHalf !== lastBeatHalf);
    wasSinging = singing;
    lastBeatHalf = beatHalf;
    twosAccum += dt;
    if (twosAccum >= TWOS_STEP) {
      twosAccum %= TWOS_STEP;
      const next = selectPose(beat, rms, singing, sectionName, directive);
      if (next !== activePose) {
        const prevEntry = poses.get(activePose);
        const nextEntry = poses.get(next);
        if (prevEntry) prevEntry.node.visible = false;
        if (nextEntry) nextEntry.node.visible = true;
        activePose = next;
        flap.reset(next === "bow" ? 0.88 : 0.92).set(1);
      }
    }
    if (onset) flap.reset(0.94).set(1);
    const p = flap.step(dt);
    hinge.rotation.x = (1 - p) * -0.95 + (activePose === "bow" ? 0.14 : 0);
    glowLevel += ((singing ? 0.92 : 0.62) + Math.min(1, rms) * 1.15 - glowLevel) * Math.min(1, dt * 18);
    const entry = poses.get(activePose);
    if (entry) entry.glowMat.color.setScalar(glowLevel);
  };
}

export function createNeonPapercraftPuppet(maxAniso = 4): NeonPapercraftHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track: TrackFn = (item) => { disposables.push(item); return item; };
  const group = new THREE.Group();
  group.name = "NeonPapercraftPuppet";
  const hinge = new THREE.Group();
  hinge.name = "NeonCreaseHinge";
  group.add(hinge);
  const poses = new Map<PoseId, PoseEntry>();
  let disposed = false;

  const ready = Promise.all(POSE_IDS.map(async (id) => {
    const [col, em] = await Promise.all([loadImage(`${NEON_BASE}/${id}.png`), loadImage(`${NEON_BASE}/${id}_emissive.png`)]);
    return [id, col, em] as const;
  }))
    .then((loaded) => {
      if (disposed) return;
      for (const [id, col, em] of loaded) {
        const entry = buildDieCutPose(id, col, em, maxAniso, track);
        poses.set(id, entry);
        hinge.add(entry.node);
      }
    })
    .catch((err) => console.warn("Neon papercraft puppet load warning:", err));

  return {
    group,
    ready,
    step: createStepper(hinge, poses),
    dispose() {
      disposed = true;
      for (const item of disposables) item.dispose();
      disposables.length = 0;
    },
  };
}
