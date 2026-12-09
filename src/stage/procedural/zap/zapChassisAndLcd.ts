import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface ZapLcdDrawState {
  blink: boolean;
  wideEyes: boolean;
  squintEyes: boolean;
  mouthLevel: number;
  mouthOpen: boolean;
  gagActive: boolean;
  phase: number;
}

export interface ZapLcdHandle {
  texture: THREE.CanvasTexture | null;
  draw: (state: ZapLcdDrawState) => void;
}

export interface ZapChassisHandles {
  irDomeMat: THREE.MeshPhysicalMaterial;
  irCoreMat: THREE.MeshBasicMaterial;
  lcd: ZapLcdHandle;
}

function createChassisTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#2b2928";
  ctx.fillRect(0, 0, 128, 128);
  let seed = 40492;
  for (let i = 0; i < 600; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = 34 + (seed % 22);
    ctx.fillStyle = `rgb(${v},${v - 1},${v - 2})`;
    ctx.fillRect(seed % 128, (seed >>> 8) % 128, 2, 2);
  }
  ctx.strokeStyle = "rgba(155,118,74,0.55)";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 122);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createZapLcdHandle(): ZapLcdHandle {
  if (typeof document === "undefined") return { texture: null, draw: () => {} };
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.NearestFilter;

  let lastKey = "";
  const draw = (s: ZapLcdDrawState) => {
    const qLvl = Math.round(Math.max(0, Math.min(1, s.mouthLevel)) * 4);
    const qPh = s.gagActive ? Math.floor(s.phase * 4) % 4 : 0;
    const key = `${+s.blink}:${+s.wideEyes}:${+s.squintEyes}:${qLvl}:${+s.mouthOpen}:${+s.gagActive}:${qPh}`;
    if (key === lastKey) return;
    lastKey = key;

    const grad = ctx.createRadialGradient(64, 32, 10, 64, 32, 74);
    grad.addColorStop(0, "#52ef26");
    grad.addColorStop(0.75, "#36bf18");
    grad.addColorStop(1, "#1d6b0c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#0b1a07";
    const fill = (x: number, y: number, w: number, h: number) => ctx.fillRect(x, y, w, h);
    for (const ex of [38, 84]) {
      if (s.blink) fill(ex - 4, 22, 12, 3);
      else if (s.squintEyes) {
        fill(ex - 4, 17, 10, 3);
        fill(ex + (ex < 64 ? 0 : -6), 20, 6, 3);
        fill(ex - 4, 23, 10, 3);
      } else if (s.wideEyes) {
        fill(ex - 4, 14, 12, 14);
        ctx.fillStyle = "#52ef26";
        fill(ex - 1, 17, 6, 8);
        ctx.fillStyle = "#0b1a07";
        fill(ex + 1, 19, 3, 4);
      } else {
        fill(ex - 2, 15, 8, 12);
        fill(ex - 4, 17, 12, 8);
      }
    }
    if (s.gagActive) for (let i = 0; i < 6; i += 1) fill(34 + i * 10, 40 + ((i + qPh) % 2) * 3, 7, 4);
    else if (s.mouthOpen || qLvl > 0) {
      for (let i = 0; i < 5; i += 1) {
        const h = 4 + Math.round(((qLvl + (i % 2)) / 5) * 12);
        fill(46 + i * 7, 48 - h, 5, h);
      }
    } else {
      fill(50, 44, 26, 3);
      fill(48, 41, 3, 4);
      fill(75, 42, 4, 3);
    }
    texture.needsUpdate = true;
  };
  draw({ blink: false, wideEyes: false, squintEyes: false, mouthLevel: 0, mouthOpen: false, gagActive: false, phase: 0 });
  return { texture, draw };
}

function addBox(p: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, r = 0.008): THREE.Mesh {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  p.add(m);
  return m;
}

function buildBatteryCompartment(cabinet: THREE.Group, wireframe: boolean): void {
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, wireframe });
  addBox(cabinet, 0.05, 0.16, 0.05, -0.112, 0.22, -0.02, std(0x181716, 0.85));
  const springMat = std(0xb8bec4, 0.3, 0.78);
  for (let i = 0; i < 4; i += 1) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0022, 6, 14), springMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(-0.12, 0.165 + i * 0.014, -0.02);
    cabinet.add(coil);
  }
  const aaBone = new THREE.Group();
  aaBone.name = "OrangeAaBone";
  aaBone.position.set(-0.124, 0.225, -0.018);
  cabinet.add(aaBone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0164, 0.0164, 0.022, 14), std(0x1e1d1c, 0.48));
  band.position.y = 0.032;
  const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 10), springMat);
  nub.position.y = 0.051;
  aaBone.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.095, 14), std(0xec6b12, 0.36, 0.18)), band, nub);

  const doorBone = new THREE.Group();
  doorBone.name = "BatteryDoorBone";
  doorBone.position.set(-0.138, 0.145, -0.02);
  cabinet.add(doorBone);
  addBox(doorBone, 0.016, 0.158, 0.054, 0, 0.079, 0, std(0x292725, 0.78), 0.005);
  addBox(doorBone, 0.018, 0.034, 0.056, -0.001, 0.072, 0, std(0xc9b385, 0.9), 0.002);
}

export function buildZapChassisAndLcd(cabinet: THREE.Group, wireframe = false): ZapChassisHandles {
  const absMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: createChassisTexture(), roughness: 0.76, metalness: 0.08, wireframe });
  addBox(cabinet, 0.292, 0.24, 0.086, 0, 0.535, -0.006, new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.72, metalness: 0.15, wireframe }), 0.042);
  addBox(cabinet, 0.285, 0.34, 0.108, 0, 0.49, 0, absMat, 0.044);
  addBox(cabinet, 0.264, 0.36, 0.104, 0, 0.19, 0, absMat, 0.04);

  const irDomeMat = new THREE.MeshPhysicalMaterial({ color: 0x6c0608, emissive: 0xc91414, emissiveIntensity: 0.85, roughness: 0.16, clearcoat: 0.95, transparent: true, opacity: 0.88, wireframe });
  addBox(cabinet, 0.168, 0.046, 0.032, 0, 0.598, 0.045, irDomeMat, 0.015).name = "IrDomeMesh";
  const irCoreMat = new THREE.MeshBasicMaterial({ color: 0xff3b22, wireframe });
  const irCore = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), irCoreMat);
  irCore.position.set(0, 0.598, 0.045);
  cabinet.add(irCore);

  const lcd = createZapLcdHandle();
  addBox(cabinet, 0.204, 0.106, 0.016, 0, 0.486, 0.049, new THREE.MeshStandardMaterial({ color: 0x161615, roughness: 0.6, wireframe }), 0.014);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.184, 0.088), new THREE.MeshStandardMaterial({ color: 0xffffff, map: lcd.texture, emissive: 0x2cd418, emissiveMap: lcd.texture, emissiveIntensity: 0.68, roughness: 0.28, wireframe }));
  screen.name = "LcdScreenMesh";
  screen.position.set(0, 0.486, 0.058);
  cabinet.add(screen);

  const btnMat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04, wireframe });
  const grey = btnMat(0x6b6862), red = btnMat(0xc73824), green = btnMat(0x2f8e48), yellow = btnMat(0xdca51e);
  const dpadRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.018, 10, 24), grey);
  dpadRing.position.set(0, 0.328, 0.052);
  const dpadCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.016, 16), grey);
  dpadCenter.rotation.x = Math.PI / 2;
  dpadCenter.position.set(0, 0.328, 0.056);
  cabinet.add(dpadRing, dpadCenter);

  const pills: [number, number, number, number, THREE.Material][] = [
    [-0.068, 0.412, 0.062, 0.022, grey], [0, 0.402, 0.058, 0.024, red], [0.068, 0.412, 0.062, 0.022, grey],
    [-0.064, 0.275, 0.032, 0.032, green], [0.064, 0.275, 0.032, 0.032, yellow],
    [-0.064, 0.09, 0.026, 0.018, grey], [0, 0.09, 0.058, 0.022, yellow], [0.064, 0.09, 0.026, 0.018, grey],
  ];
  for (const [x, y, w, h, m] of pills) addBox(cabinet, w, h, 0.016, x, y, 0.054, m, Math.min(w, h) * 0.42);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      addBox(cabinet, 0.042, 0.022, 0.016, (c - 1) * 0.056, 0.228 - r * 0.034, 0.054, r === 0 && c === 0 ? red : r === 3 && c === 1 ? green : grey, 0.009);
    }
  }
  buildBatteryCompartment(cabinet, wireframe);
  return { irDomeMat, irCoreMat, lcd };
}
