import * as THREE from "three";
import { SHARED_PLANE_VERT, SUNSET_PAPER_SKY_FRAG } from "./stageParticleShaders.ts";

export interface CaravanScenery {
  readonly fenceGroup: THREE.Group;
  readonly windmillSails: THREE.Group;
  readonly hillFarTex: THREE.Texture;
  readonly hillNearTex: THREE.Texture;
  readonly skyMat: THREE.ShaderMaterial;
}

const TEX = "/stage-assets/textures";
type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function makeMeadowTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#486e4d"; ctx.fillRect(0, 0, 256, 256);
  const swatches = ["#3d6143", "#567f54", "#658b57", "#3f5f47", "#768f56"];
  for (let i = 0; i < 420; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
    ctx.fillStyle = swatches[i % swatches.length]!;
    ctx.globalAlpha = 0.25 + h(17.1) * 0.35;
    ctx.beginPath();
    ctx.ellipse(h(12.9) * 256, h(78.2) * 256, 5 + h(31.7) * 14, 2 + h(45.3) * 5, h(9.1) * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = "#2d4c33"; ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 41) * k) * 43758.5453) % 1;
    const x = h(23.1) * 256, y = h(63.4) * 256;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 2, y - 7); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 6); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 4);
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

function addDistantWindmill(group: THREE.Group, grainTex: THREE.Texture, track: TrackFn): THREE.Group {
  const tower = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.32, 1.25, 4)),
    track(new THREE.MeshStandardMaterial({ color: 0xb98268, bumpMap: grainTex, bumpScale: 0.01, roughness: 0.94 })),
  );
  tower.position.set(-5.2, 1.62, -3.5); tower.rotation.y = Math.PI / 4;
  const sails = new THREE.Group(); sails.position.set(-5.2, 2.15, -3.28);
  const sailGeo = track(new THREE.BoxGeometry(0.11, 0.62, 0.02));
  const sailMat = track(new THREE.MeshStandardMaterial({ color: 0xf4e3c1, roughness: 0.92 }));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(sailGeo, sailMat);
    arm.position.set(Math.cos((i * Math.PI) / 2) * 0.34, Math.sin((i * Math.PI) / 2) * 0.34, 0);
    arm.rotation.z = (i * Math.PI) / 2 + Math.PI / 2; sails.add(arm);
  }
  group.add(tower, sails);
  return sails;
}

export function buildCaravanScenery(
  group: THREE.Group,
  loader: THREE.TextureLoader,
  grainTex: THREE.Texture,
  track: TrackFn,
): CaravanScenery {
  const skyMat = track(new THREE.ShaderMaterial({
    vertexShader: SHARED_PLANE_VERT, fragmentShader: SUNSET_PAPER_SKY_FRAG,
    uniforms: { uTime: { value: 0 } }, depthWrite: false,
  }));
  const skyMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(52, 18)), skyMat);
  skyMesh.position.set(0, 6.2, -5.4);

  const meadowTex = track(makeMeadowTex());
  const ground = new THREE.Mesh(
    track(new THREE.BoxGeometry(48, 0.44, 18)),
    track(new THREE.MeshStandardMaterial({ map: meadowTex, bumpMap: grainTex, bumpScale: 0.018, roughness: 0.96 })),
  );
  ground.position.set(0, -0.22, 0.4); ground.receiveShadow = true;

  const road = new THREE.Mesh(
    track(new THREE.BoxGeometry(48, 0.05, 3.0)),
    track(new THREE.MeshStandardMaterial({ color: 0xd9be90, bumpMap: grainTex, bumpScale: 0.016, roughness: 0.97 })),
  );
  road.position.set(0, 0.01, 0.1); road.receiveShadow = true;

  const tuftTex = track(makeGrassTuftTex());
  const tuftGeo = track(new THREE.PlaneGeometry(0.95, 0.68));
  const tuftMat = track(new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.4, roughness: 0.96, side: THREE.DoubleSide }));
  for (let i = -9; i <= 9; i++) {
    const h = (k: number) => Math.abs(Math.sin((i + 15) * k) * 43758.5453) % 1;
    const fore = new THREE.Mesh(tuftGeo, tuftMat);
    const s = 0.55 + h(5.1) * 0.58;
    fore.position.set(i * 1.5 + (h(12.3) - 0.5) * 1.25, 0.31 * s, 1.8 + h(31.7) * 5.0);
    fore.scale.setScalar(s);
    fore.receiveShadow = true;
    const back = new THREE.Mesh(tuftGeo, tuftMat);
    back.position.set(i * 1.3 + (h(22.7) - 0.5) * 0.4, 0.28, -1.52 - h(7.9) * 0.35);
    back.scale.setScalar(0.68 + h(9.3) * 0.4);
    group.add(fore, back);
  }

  const hillFarTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillFarTex.colorSpace = THREE.SRGBColorSpace; hillFarTex.wrapS = THREE.RepeatWrapping; hillFarTex.wrapT = THREE.ClampToEdgeWrapping; hillFarTex.repeat.set(3.2, 1);
  const hillFar = new THREE.Mesh(track(new THREE.PlaneGeometry(42, 4.8)), track(new THREE.MeshBasicMaterial({ map: hillFarTex, color: "#dca48f", transparent: true, alphaTest: 0.2 })));
  hillFar.position.set(0, 2.25, -4.4);

  const hillNearTex = track(loader.load(`${TEX}/paper-hill-far.png`));
  hillNearTex.colorSpace = THREE.SRGBColorSpace; hillNearTex.wrapS = THREE.RepeatWrapping; hillNearTex.wrapT = THREE.ClampToEdgeWrapping; hillNearTex.repeat.set(3.5, 1);
  const hillNear = new THREE.Mesh(track(new THREE.PlaneGeometry(42, 3.3)), track(new THREE.MeshBasicMaterial({ map: hillNearTex, color: "#a87680", transparent: true, alphaTest: 0.2 })));
  hillNear.position.set(0, 1.48, -3.1);

  const fenceGroup = new THREE.Group();
  const fenceMat = track(new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.9 }));
  const postGeo = track(new THREE.BoxGeometry(0.11, 0.72, 0.11));
  for (let i = -8; i <= 9; i++) {
    const post = new THREE.Mesh(postGeo, fenceMat);
    post.position.set(i * 2.4, 0.36, -1.72); post.castShadow = true; fenceGroup.add(post);
  }
  const rail = new THREE.Mesh(track(new THREE.BoxGeometry(46, 0.07, 0.06)), fenceMat);
  rail.position.set(0, 0.56, -1.72); fenceGroup.add(rail);
  const windmillSails = addDistantWindmill(group, grainTex, track);
  group.add(skyMesh, ground, road, hillFar, hillNear, fenceGroup);
  return { fenceGroup, windmillSails, hillFarTex, hillNearTex, skyMat };
}
