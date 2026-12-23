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

function makeCanvasTex(w: number, h: number, repeatX: number, repeatY?: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY ?? 1);
  return { canvas, ctx: canvas.getContext("2d")!, tex };
}

function makeMeadowTex(): THREE.CanvasTexture {
  const { ctx, tex } = makeCanvasTex(256, 256, 9.7, 4.3);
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

function makeRoadTex(): THREE.CanvasTexture {
  const W = 512, H = 192;
  const { ctx, tex } = makeCanvasTex(W, H, 5);
  const waveY = (x: number, base: number, ph: number, amp: number) => {
    const t = (x / W) * Math.PI * 2;
    return base + Math.sin(t * 3 + ph) * amp + Math.sin(t * 7 + ph * 1.9) * amp * 0.42;
  };
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = waveY(x, 22, 0.4, 7.5);
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let x = W; x >= 0; x -= 8) ctx.lineTo(x, waveY(x, H - 22, 2.2, 8.5));
  ctx.closePath(); ctx.save(); ctx.clip();
  ctx.fillStyle = "#cdb185"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#b9966a"; ctx.globalAlpha = 0.45;
  ctx.fillRect(0, 56, W, 24); ctx.fillRect(0, 118, W, 24);
  for (let i = 0; i < 180; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 7) * k) * 43758.5453) % 1;
    ctx.fillStyle = i % 2 === 0 ? "#a98358" : "#dfc69c"; ctx.globalAlpha = 0.25 + h(19.3) * 0.25;
    ctx.beginPath(); ctx.ellipse(h(12.9) * W, 26 + h(78.2) * (H - 52), 3 + h(9.1) * 10, 1.5 + h(31.7) * 3.2, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 0.72; ctx.strokeStyle = "#eadbc0"; ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = waveY(x, 25, 0.4, 7.5);
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke(); drawCardFibre(ctx, W, H, 220, 73); ctx.restore();
  ctx.strokeStyle = "#4d3523"; ctx.lineWidth = 3.2; ctx.stroke();
  return tex;
}

function makeContactShadowTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 32, 4, 64, 32, 60);
  grad.addColorStop(0, "rgba(48, 25, 32, 0.62)");
  grad.addColorStop(0.5, "rgba(52, 28, 34, 0.34)");
  grad.addColorStop(1, "rgba(52, 28, 34, 0)");
  ctx.fillStyle = grad;
  ctx.save(); ctx.scale(1, 0.52); ctx.fillRect(0, 0, 128, 128); ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  // Cute tiny cream-and-gold cut-paper clover blossoms.
  for (const [fx, fy, col] of [[28, 56, "#f4e6c6"], [94, 62, "#f2c66a"]] as const) {
    ctx.fillStyle = col; ctx.strokeStyle = "#3a2d1e"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(fx, fy, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addDistantWindmill(group: THREE.Group, track: TrackFn): THREE.Group {
  const windmill = new THREE.Group(); windmill.name = "Windmill";
  const tower = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 1.25, 4)), track(makePaperMat({ color: "#b98268" })));
  tower.name = "WindmillTower"; tower.position.set(-5.2, 1.62, -3.5); tower.rotation.y = Math.PI / 4;
  const sails = new THREE.Group(); sails.name = "WindmillSails"; sails.position.set(-5.2, 2.15, -3.28);
  const sailGeo = track(new THREE.BoxGeometry(0.11, 0.62, 0.02));
  const sailMat = track(makePaperMat({ color: "#f4e3c1" }));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(sailGeo, sailMat);
    arm.name = `WindmillSail_${i}`; arm.position.set(Math.cos((i * Math.PI) / 2) * 0.34, Math.sin((i * Math.PI) / 2) * 0.34, 0);
    arm.rotation.z = (i * Math.PI) / 2 + Math.PI / 2; sails.add(arm);
  }
  windmill.add(tower, sails); group.add(windmill);
  return sails;
}

function addGrassCrosses(group: THREE.Group, track: TrackFn): THREE.Object3D[] {
  const tuftTex = track(makeGrassTuftTex());
  const tuftGeo = track(new THREE.PlaneGeometry(0.95, 0.68));
  tuftGeo.translate(0, 0.34, 0);
  const tuftMat = track(makePaperMat({ map: tuftTex, alphaTest: 0.4, side: THREE.DoubleSide }));
  const tufts: THREE.Object3D[] = [];
  const tuftsGroup = new THREE.Group(); tuftsGroup.name = "GrassTufts"; group.add(tuftsGroup);
  const makeCross = (x: number, z: number, s: number, yaw: number) => {
    const g = new THREE.Group(); g.name = `GrassTuft_${tufts.length}`;
    const pA = new THREE.Mesh(tuftGeo, tuftMat); pA.rotation.y = yaw; pA.receiveShadow = true;
    const pB = new THREE.Mesh(tuftGeo, tuftMat); pB.rotation.y = yaw + Math.PI / 2; pB.receiveShadow = true;
    g.add(pA, pB); g.position.set(x, 0, z); g.scale.setScalar(s);
    tuftsGroup.add(g); tufts.push(g);
  };
  for (let i = -9; i <= 9; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 15) * k) * 43758.5453) % 1;
    makeCross(i * 1.5 + (h(12.3) - 0.5) * 1.25, 1.95 + h(31.7) * 4.8, 0.55 + h(5.1) * 0.58, 0.42 + (h(19.1) - 0.5) * 0.35);
    makeCross(i * 1.3 + (h(22.7) - 0.5) * 0.4, -1.62 - h(7.9) * 0.35, 0.68 + h(9.3) * 0.4, 0.42 + (h(3.7) - 0.5) * 0.3);
  }
  return tufts;
}

function addCaravanShadows(group: THREE.Group, track: TrackFn): void {
  const shadows = new THREE.Group(); shadows.name = "ContactShadows"; group.add(shadows);
  const shTex = track(makeContactShadowTex());
  const shMat = track(new THREE.MeshBasicMaterial({ map: shTex, transparent: true, opacity: 0.85, depthWrite: false }));
  const add = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(w, d)), shMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.032, z); shadows.add(m);
  };
  add(-2.85, 0.92, 1.95, 0.95);
  add(0.65, 0.92, 1.85, 0.9);
  add(-4.92, 0.0, 2.0, 1.45);
  add(-1.1, 0.0, 5.4, 2.0);
  add(3.45, 0.0, 2.35, 1.15);
}

export function buildCaravanScenery(
  group: THREE.Group,
  loader: THREE.TextureLoader,
  _grainTex: THREE.Texture,
  track: TrackFn,
): CaravanScenery {
  const skyW = 52;
  const skyH = 18;
  const skyMat = track(new THREE.ShaderMaterial({
    vertexShader: SHARED_PLANE_VERT, fragmentShader: SUNSET_PAPER_SKY_FRAG,
    uniforms: { uTime: { value: 0 }, uAspect: { value: skyW / skyH } }, depthWrite: false,
  }));
  const skyMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(skyW, skyH)), skyMat);
  skyMesh.name = "SunsetPaperSky"; skyMesh.position.set(0, 6.2, -5.4);

  const meadowTex = track(makeMeadowTex());
  const ground = new THREE.Mesh(
    track(new THREE.BoxGeometry(48, 0.44, 18)),
    track(makePaperMat({ map: meadowTex, color: "#f4ede0" })),
  );
  ground.name = "Ground"; ground.position.set(0, -0.22, 0.4); ground.receiveShadow = true;

  const roadTex = track(makeRoadTex());
  const road = new THREE.Mesh(
    track(new THREE.PlaneGeometry(48, 3.65)),
    track(makePaperMat({ map: roadTex, color: "#f8eedc", alphaTest: 0.42 })),
  );
  road.name = "Road"; road.rotation.x = -Math.PI / 2; road.position.set(0, 0.018, 0.1); road.receiveShadow = true;

  addCaravanShadows(group, track);
  const grassTufts = addGrassCrosses(group, track);

  const hills = new THREE.Group(); hills.name = "Hills";
  const hillFarTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillFarTex.colorSpace = THREE.SRGBColorSpace; hillFarTex.wrapS = THREE.RepeatWrapping; hillFarTex.repeat.set(3.2, 1);
  const hillFar = new THREE.Mesh(track(new THREE.PlaneGeometry(42, 4.8)), track(makePaperMat({ map: hillFarTex, color: "#dca48f", alphaTest: 0.2 })));
  hillFar.name = "HillFar"; hillFar.position.set(0, 2.25, -4.4);
  const hillNearTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillNearTex.colorSpace = THREE.SRGBColorSpace; hillNearTex.wrapS = THREE.RepeatWrapping; hillNearTex.repeat.set(3.5, 1);
  const hillNear = new THREE.Mesh(track(new THREE.PlaneGeometry(42, 3.3)), track(makePaperMat({ map: hillNearTex, color: "#a87680", alphaTest: 0.2 })));
  hillNear.name = "HillNear"; hillNear.position.set(0, 1.48, -3.1);
  hills.add(hillFar, hillNear);

  const fenceGroup = new THREE.Group(); fenceGroup.name = "FenceGroup";
  const fenceMat = track(makePaperMat({ color: "#8b5e3c" }));
  const postGeo = track(new THREE.BoxGeometry(0.11, 0.72, 0.11));
  for (let i = -8; i <= 9; i++) {
    const post = new THREE.Mesh(postGeo, fenceMat);
    post.position.set(i * 2.4, 0.36, -1.72); post.castShadow = true; fenceGroup.add(post);
  }
  const rail = new THREE.Mesh(track(new THREE.BoxGeometry(46, 0.07, 0.06)), fenceMat);
  rail.name = "FenceRail"; rail.position.set(0, 0.56, -1.72); fenceGroup.add(rail);
  const windmillSails = addDistantWindmill(group, track);
  group.add(skyMesh, ground, road, hills, fenceGroup);
  return { fenceGroup, windmillSails, hillFarTex, hillNearTex, skyMat, roadTex, grassTufts };
}
