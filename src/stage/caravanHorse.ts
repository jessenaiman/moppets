import * as THREE from "three";
import { edgeColorFor, FlapSpring, makePaperMat } from "./paperCraft.ts";

type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

const HORSE_BASE = "/stage-assets/papercraft/cardboard-horse";

interface DieCutCardOpts {
  readonly height: number;
  readonly thickness?: number;
  readonly avgHex: string;
  readonly flipX?: boolean;
  readonly contact?: number;
  readonly alphaTest?: number;
}

export interface PapercraftHorseHandle {
  readonly group: THREE.Group;
  readonly ready: Promise<void>;
  readonly step: (beat: number, dt: number, active: boolean, isGallop: boolean) => void;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load papercraft cutout: ${src}`));
    img.src = src;
  });
}

function buildCardTextures(img: HTMLImageElement, opts: DieCutCardOpts, maxAniso: number, track: TrackFn) {
  const cw = img.naturalWidth || img.width;
  const ch = img.naturalHeight || img.height;
  const frontC = document.createElement("canvas");
  frontC.width = cw;
  frontC.height = ch;
  const fg = frontC.getContext("2d")!;
  fg.save();
  if (opts.flipX) {
    fg.translate(cw, 0);
    fg.scale(-1, 1);
  }
  fg.drawImage(img, 0, 0, cw, ch);
  fg.restore();
  if ((opts.contact ?? 0.1) > 0) {
    fg.save();
    fg.globalCompositeOperation = "source-atop";
    const gr = fg.createLinearGradient(0, ch, 0, ch * 0.8);
    gr.addColorStop(0, `rgba(52,30,14,${opts.contact ?? 0.1})`);
    gr.addColorStop(1, "rgba(52,30,14,0)");
    fg.fillStyle = gr;
    fg.fillRect(0, ch * 0.78, cw, ch * 0.24);
    fg.restore();
  }
  const frontTex = track(new THREE.CanvasTexture(frontC));
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = maxAniso;

  const coreC = document.createElement("canvas");
  coreC.width = cw;
  coreC.height = ch;
  const cg = coreC.getContext("2d")!;
  cg.drawImage(frontC, 0, 0);
  cg.globalCompositeOperation = "source-in";
  cg.fillStyle = edgeColorFor(opts.avgHex);
  cg.fillRect(0, 0, cw, ch);
  const coreTex = track(new THREE.CanvasTexture(coreC));
  coreTex.colorSpace = THREE.SRGBColorSpace;
  coreTex.anisotropy = maxAniso;
  return { frontTex, coreTex, aspect: cw / Math.max(1, ch) };
}

/** 4-plane thick die-cut cardstock slab (front print + aligned back print + dark kraft core + silhouette shadow). */
function makeDieCutCard(img: HTMLImageElement, opts: DieCutCardOpts, maxAniso: number, track: TrackFn): THREE.Group {
  const { frontTex, coreTex, aspect } = buildCardTextures(img, opts, maxAniso, track);
  const h = opts.height;
  const w = h * aspect;
  const t = opts.thickness ?? 0.028;
  const alphaTest = opts.alphaTest ?? 0.35;

  const makePlane = (flipBack: boolean) => {
    const geo = track(new THREE.PlaneGeometry(w, h));
    if (flipBack) {
      const uv = geo.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      geo.rotateY(Math.PI);
    }
    geo.translate(0, h * 0.5, 0);
    return geo;
  };

  const frontMat = track(makePaperMat({ map: frontTex, alphaTest }));
  const coreMat = track(makePaperMat({ map: coreTex, side: THREE.DoubleSide, alphaTest }));
  const depthMat = track(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frontTex, alphaTest }));
  const depthDouble = track(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frontTex, alphaTest, side: THREE.DoubleSide }));

  const gF = makePlane(false);
  const gB = makePlane(true);
  const mF = new THREE.Mesh(gF, frontMat);
  mF.position.z = t * 0.5;
  mF.castShadow = mF.receiveShadow = true;
  mF.customDepthMaterial = depthMat;

  const mB = new THREE.Mesh(gB, frontMat);
  mB.position.z = -t * 0.5;
  mB.castShadow = mB.receiveShadow = true;
  mB.customDepthMaterial = depthMat;

  const mC1 = new THREE.Mesh(gF, coreMat);
  mC1.position.z = -t * 0.17;
  mC1.receiveShadow = true;
  mC1.customDepthMaterial = depthDouble;

  const mC2 = new THREE.Mesh(gF, coreMat);
  mC2.position.z = t * 0.17;
  mC2.receiveShadow = true;
  mC2.customDepthMaterial = depthDouble;

  const card = new THREE.Group();
  card.add(mF, mB, mC1, mC2);
  return card;
}

function addReinStrips(root: THREE.Group, track: TrackFn): void {
  const reinMat = track(makePaperMat({ color: "#5c3621", side: THREE.DoubleSide }));
  const reinGeo = track(new THREE.BoxGeometry(1.62, 0.034, 0.014));
  for (const s of [-1, 1] as const) {
    const rein = new THREE.Mesh(reinGeo, reinMat);
    rein.name = s > 0 ? "HorseRein_L" : "HorseRein_R";
    rein.position.set(-0.02, 1.34, s * 0.17);
    rein.rotation.z = 0.06;
    rein.castShadow = true;
    root.add(rein);
  }
}

function mountHorseCutouts(
  imgs: readonly [HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement, HTMLImageElement],
  group: THREE.Group,
  tailPivot: THREE.Group,
  maxAniso: number,
  track: TrackFn,
): void {
  const [bodyImg, rockerImg, maneImg, tailImg, chestImg, bridgeImg] = imgs;
  for (const [side, name] of [[1, "HorseBody_L"], [-1, "HorseBody_R"]] as const) {
    const body = makeDieCutCard(bodyImg, { height: 1.66, thickness: 0.028, avgHex: "#c28654" }, maxAniso, track);
    body.name = name;
    body.position.set(0.02, 0.14, side * 0.135);
    body.rotation.x = -side * 0.022;
    group.add(body);
  }
  for (const [side, name] of [[1, "HorseRocker_L"], [-1, "HorseRocker_R"]] as const) {
    const rocker = makeDieCutCard(rockerImg, { height: 0.56, thickness: 0.032, avgHex: "#a64932", contact: 0.14 }, maxAniso, track);
    rocker.name = name;
    rocker.position.set(0.04, -0.02, side * 0.175);
    group.add(rocker);
  }
  const mane = makeDieCutCard(maneImg, { height: 0.72, thickness: 0.024, avgHex: "#8f3e2d", contact: 0.04 }, maxAniso, track);
  mane.name = "HorseMane";
  mane.position.set(0.32, 1.08, 0);
  const chest = makeDieCutCard(chestImg, { height: 0.34, thickness: 0.026, avgHex: "#c28654", contact: 0.06 }, maxAniso, track);
  chest.name = "HorseChestSlot";
  chest.position.set(0.42, 0.74, 0);
  chest.rotation.y = Math.PI * 0.5;
  const bridge = makeDieCutCard(bridgeImg, { height: 0.31, thickness: 0.026, avgHex: "#2d7f76", contact: 0.06 }, maxAniso, track);
  bridge.name = "HorseSaddleBridge";
  bridge.position.set(-0.14, 0.94, 0);
  bridge.rotation.y = Math.PI * 0.5;
  const tail = makeDieCutCard(tailImg, { height: 0.66, thickness: 0.024, avgHex: "#8f3e2d", flipX: true, contact: 0.04 }, maxAniso, track);
  tail.name = "HorseTailCard";
  tail.position.set(-0.22, -0.52, 0);
  tailPivot.add(tail);
  group.add(mane, chest, bridge);
}

export function buildPapercraftHorse(maxAniso: number, track: TrackFn): PapercraftHorseHandle {
  const group = new THREE.Group();
  group.name = "CardboardHorse";
  const tailPivot = new THREE.Group();
  tailPivot.name = "HorseTailPivot";
  tailPivot.position.set(-0.62, 1.06, 0);
  group.add(tailPivot);
  addReinStrips(group, track);

  const popSpring = new FlapSpring(1, 0.55);
  let lastGallop = false;
  const ready = Promise.all([
    loadImage(`${HORSE_BASE}/horse_body.png`),
    loadImage(`${HORSE_BASE}/horse_rocker.png`),
    loadImage(`${HORSE_BASE}/horse_mane.png`),
    loadImage(`${HORSE_BASE}/horse_tail.png`),
    loadImage(`${HORSE_BASE}/horse_chest.png`),
    loadImage(`${HORSE_BASE}/horse_saddle_bridge.png`),
  ])
    .then((imgs) => mountHorseCutouts(imgs, group, tailPivot, maxAniso, track))
    .catch((err) => console.warn("Papercraft cardboard horse load warning:", err));

  return {
    group,
    ready,
    step(beat, dt, active, isGallop) {
      if (isGallop !== lastGallop) {
        lastGallop = isGallop;
        if (isGallop) popSpring.reset(0.72).set(1);
      }
      const p = popSpring.step(dt);
      const wag = Math.sin(beat * Math.PI * (isGallop ? 2 : 1)) * (active ? (isGallop ? 0.24 : 0.13) : 0.05);
      tailPivot.rotation.z = wag + (1 - p) * 0.35;
    },
  };
}
