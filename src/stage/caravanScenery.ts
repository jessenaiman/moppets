import * as THREE from "three";
import { makePaperMat } from "./paperCraft.ts";
import { SHARED_PLANE_VERT, SUNSET_PAPER_SKY_FRAG } from "./stageParticleShaders.ts";

export interface CaravanScenery {
  readonly fenceGroup: THREE.Group;
  readonly windmillSails: THREE.Group;
  readonly hillFarTex: THREE.Texture;
  readonly hillNearTex: THREE.Texture;
  readonly skyMat: THREE.ShaderMaterial;
  readonly roadTex: THREE.Texture;
  readonly grassTufts: readonly THREE.Object3D[];
}

export const CAROUSEL_RADIUS = 2.35;
const TEX = "/stage-assets/textures";
type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function drawCardFibre(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, seed: number): void {
  ctx.save();
  ctx.globalAlpha = 0.085;
  ctx.strokeStyle = "#f2e7d0";
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const r = (k: number) => Math.abs(Math.sin((i + seed) * k) * 43758.5453) % 1;
    const x = r(13.7) * w, y = r(71.3) * h, a = r(29.1) * Math.PI * 2, len = 4 + r(43.9) * 11;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
  }
  ctx.restore();
}

function makeCanvasTex(w: number, h: number, repeatX: number, repeatY?: number): { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY ?? 1);
  return { ctx: canvas.getContext("2d")!, tex };
}

function makeMeadowTex(): THREE.CanvasTexture {
  const { ctx, tex } = makeCanvasTex(256, 256, 9.7, 5.3);
  ctx.fillStyle = "#486b4a"; ctx.fillRect(0, 0, 256, 256);
  const swatches = ["#3d5e41", "#547b52", "#628655", "#3f5d44", "#708853"];
  for (let i = 0; i < 420; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    ctx.fillStyle = swatches[i % swatches.length]!; ctx.globalAlpha = 0.24 + h(17.1) * 0.34;
    ctx.beginPath(); ctx.ellipse(h(12.9) * 256, h(78.2) * 256, 5 + h(31.7) * 14, 2 + h(45.3) * 5, h(9.1) * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 0.82; ctx.strokeStyle = "#2c4932"; ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 41) * k) * 43758.5453) % 1;
    const x = h(23.1) * 256, y = h(63.4) * 256;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y - 7); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 6); ctx.stroke();
  }
  drawCardFibre(ctx, 256, 256, 240, 11);
  return tex;
}

function makeCircularPathTex(): THREE.CanvasTexture {
  const S = 512;
  const { ctx, tex } = makeCanvasTex(S, S, 1, 1);
  const cx = S / 2, cy = S / 2;
  ctx.clearRect(0, 0, S, S);
  // Outer scalloped dirt ring centered on world origin `(0, 0)`.
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.arc(cx, cy, 116, 0, Math.PI * 2, true);
  ctx.fillStyle = "#4d3523";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 242, 0, Math.PI * 2);
  ctx.arc(cx, cy, 120, 0, Math.PI * 2, true);
  ctx.save();
  ctx.clip("evenodd");
  ctx.fillStyle = "#cdb185";
  ctx.fillRect(0, 0, S, S);
  // Twin wheel-rut grooves following the carousel orbit radius (~2.35m).
  for (const r of [156, 206]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = "#b08a5d";
    ctx.lineWidth = 14;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 240; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 7) * k) * 43758.5453) % 1;
    const a = h(12.9) * Math.PI * 2;
    const rad = 128 + h(31.7) * 106;
    ctx.fillStyle = i % 2 === 0 ? "#a98358" : "#dfc69c";
    ctx.globalAlpha = 0.25 + h(19.3) * 0.28;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 4 + h(9.1) * 8, 2 + h(5.3) * 3.5, a, 0, Math.PI * 2);
    ctx.fill();
  }
  drawCardFibre(ctx, S, S, 240, 73);
  ctx.restore();
  return tex;
}

function makeGrassTuftTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 96);
  const drawBlade = (bx: number, lean: number, h: number, color: string) => {
    ctx.fillStyle = color; ctx.strokeStyle = "#375435"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(bx - 10, 96);
    ctx.quadraticCurveTo(bx + lean * 0.4, 96 - h * 0.55, bx + lean, 96 - h);
    ctx.quadraticCurveTo(bx + lean * 0.55 + 10, 96 - h * 0.45, bx + 12, 96);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  drawBlade(36, -18, 62, "#547c4f");
  drawBlade(92, 16, 56, "#4d7349");
  drawBlade(62, -6, 76, "#699056");
  for (const [fx, fy, col] of [[28, 56, "#f4e6c6"], [94, 62, "#f2c66a"]] as const) {
    ctx.fillStyle = col; ctx.strokeStyle = "#3a2d1e"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(fx, fy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, "rgba(44, 24, 26, 0.58)");
  grad.addColorStop(0.55, "rgba(48, 26, 28, 0.28)");
  grad.addColorStop(1, "rgba(48, 26, 28, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addDistantWindmill(group: THREE.Group, track: TrackFn): THREE.Group {
  const windmill = new THREE.Group(); windmill.name = "Windmill";
  const tower = new THREE.Mesh(track(new THREE.ConeGeometry(0.42, 1.55, 4)), track(makePaperMat({ color: "#b98268" })));
  tower.name = "WindmillTower"; tower.position.set(-5.8, 0.775, -4.15); tower.rotation.y = Math.PI / 4; tower.castShadow = true;
  const sails = new THREE.Group(); sails.name = "WindmillSails"; sails.position.set(-5.8, 1.52, -3.82);
  const sailGeo = track(new THREE.BoxGeometry(0.12, 0.72, 0.02));
  const sailMat = track(makePaperMat({ color: "#f4e3c1" }));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(sailGeo, sailMat);
    arm.name = `WindmillSail_${i}`; arm.position.set(Math.cos((i * Math.PI) / 2) * 0.38, Math.sin((i * Math.PI) / 2) * 0.38, 0);
    arm.rotation.z = (i * Math.PI) / 2 + Math.PI / 2; sails.add(arm);
  }
  windmill.add(tower, sails); group.add(windmill);
  return sails;
}

function addOuterGrassRing(group: THREE.Group, track: TrackFn): THREE.Object3D[] {
  const tuftTex = track(makeGrassTuftTex());
  const tuftGeo = track(new THREE.PlaneGeometry(0.9, 0.65));
  tuftGeo.translate(0, 0.325, 0);
  const tuftMat = track(makePaperMat({ map: tuftTex, alphaTest: 0.4, side: THREE.DoubleSide }));
  const tufts: THREE.Object3D[] = [];
  const tuftsGroup = new THREE.Group(); tuftsGroup.name = "GrassTufts"; group.add(tuftsGroup);
  for (let i = 0; i < 20; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 15) * k) * 43758.5453) % 1;
    const angle = (i / 20) * Math.PI * 2 + (h(12.3) - 0.5) * 0.14;
    const r = 4.2 + h(31.7) * 1.45;
    const g = new THREE.Group(); g.name = `GrassTuft_${i}`;
    const pA = new THREE.Mesh(tuftGeo, tuftMat); pA.rotation.y = angle + 0.4;
    const pB = new THREE.Mesh(tuftGeo, tuftMat); pB.rotation.y = angle + 0.4 + Math.PI / 2;
    g.add(pA, pB); g.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r); g.scale.setScalar(0.62 + h(5.1) * 0.45);
    tuftsGroup.add(g); tufts.push(g);
  }
  return tufts;
}

export function buildCaravanScenery(
  group: THREE.Group,
  loader: THREE.TextureLoader,
  _grainTex: THREE.Texture,
  track: TrackFn,
): CaravanScenery {
  const skyW = 54, skyH = 22;
  const skyMat = track(new THREE.ShaderMaterial({
    vertexShader: SHARED_PLANE_VERT, fragmentShader: SUNSET_PAPER_SKY_FRAG,
    uniforms: { uTime: { value: 0 }, uAspect: { value: skyW / skyH } }, depthWrite: false,
  }));
  const skyMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(skyW, skyH)), skyMat);
  skyMesh.name = "SunsetPaperSky"; skyMesh.position.set(0, 7.6, -7.8);

  const meadowTex = track(makeMeadowTex());
  const ground = new THREE.Mesh(
    track(new THREE.BoxGeometry(48, 0.44, 24)),
    track(makePaperMat({ map: meadowTex, color: "#f4ede0" })),
  );
  ground.name = "Ground"; ground.position.set(0, -0.22, 0); ground.receiveShadow = true;

  // Circular dirt carousel track centered strictly at (0, 0, 0), radius ~2.35m.
  const roadTex = track(makeCircularPathTex());
  const road = new THREE.Mesh(
    track(new THREE.PlaneGeometry(6.8, 6.8)),
    track(makePaperMat({ map: roadTex, color: "#f8eedc", alphaTest: 0.35 })),
  );
  road.name = "CarouselRoad"; road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 0); road.receiveShadow = true;

  const treeShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.4, 2.4)),
    track(new THREE.MeshBasicMaterial({ map: track(makeContactShadowTex()), transparent: true, opacity: 0.85, depthWrite: false })),
  );
  treeShadow.name = "TreeContactShadow"; treeShadow.rotation.x = -Math.PI / 2; treeShadow.position.set(0, 0.032, 0);
  group.add(treeShadow);

  const grassTufts = addOuterGrassRing(group, track);

  const hills = new THREE.Group(); hills.name = "Hills";
  const hillFarTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillFarTex.colorSpace = THREE.SRGBColorSpace; hillFarTex.wrapS = THREE.RepeatWrapping; hillFarTex.repeat.set(3.2, 1);
  const hillFar = new THREE.Mesh(track(new THREE.PlaneGeometry(46, 5.2)), track(makePaperMat({ map: hillFarTex, color: "#dca48f", alphaTest: 0.2 })));
  hillFar.name = "HillFar"; hillFar.position.set(0, 1.95, -6.8);
  const hillNearTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillNearTex.colorSpace = THREE.SRGBColorSpace; hillNearTex.wrapS = THREE.RepeatWrapping; hillNearTex.repeat.set(3.5, 1);
  const hillNear = new THREE.Mesh(track(new THREE.PlaneGeometry(46, 3.8)), track(makePaperMat({ map: hillNearTex, color: "#a87680", alphaTest: 0.2 })));
  hillNear.name = "HillNear"; hillNear.position.set(0, 1.15, -5.5);
  hills.add(hillFar, hillNear);

  const fenceGroup = new THREE.Group(); fenceGroup.name = "FenceGroup";
  const fenceMat = track(makePaperMat({ color: "#8b5e3c" }));
  const postGeo = track(new THREE.BoxGeometry(0.11, 0.72, 0.11));
  for (let i = -8; i <= 8; i++) {
    const post = new THREE.Mesh(postGeo, fenceMat);
    post.position.set(i * 2.4, 0.36, -4.45); post.castShadow = true; fenceGroup.add(post);
  }
  const rail = new THREE.Mesh(track(new THREE.BoxGeometry(42, 0.07, 0.06)), fenceMat);
  rail.name = "FenceRail"; rail.position.set(0, 0.56, -4.45); fenceGroup.add(rail);
  const windmillSails = addDistantWindmill(group, track);
  group.add(skyMesh, ground, road, hills, fenceGroup);
  return { fenceGroup, windmillSails, hillFarTex, hillNearTex, skyMat, roadTex, grassTufts };
}
