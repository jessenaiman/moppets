/**
 * Rusted steel 1980s valve-amp head, twin glowing amber vacuum tubes,
 * live 404 red/amber LED smile CanvasTexture, and 80s belly graphic-EQ
 * pre-amp panel with mauve XLR jack for Fuzz (94 DU / 1.00 m normalized).
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface FuzzAmpHandle {
  readonly updateLive: (level: number, singing: boolean, beat: number, timeSec: number) => void;
}

function makeRustCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#5c4234";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i += 1) {
    ctx.fillStyle = i % 3 === 0 ? "#854524" : i % 2 === 0 ? "#3b2c25" : "#6e5648";
    ctx.fillRect((i * 53) % 128, (i * 97) % 128, 1 + (i % 5), 1 + (i % 5));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function draw404Led(ctx: CanvasRenderingContext2D, level: number, singing: boolean, beat: number): void {
  ctx.fillStyle = "#110706";
  ctx.fillRect(0, 0, 256, 128);
  const pulse = 0.65 + level * 0.35 + (singing ? Math.sin(beat * Math.PI * 2) * 0.15 : 0);
  const red = Math.min(255, Math.round(235 * pulse));
  const amber = Math.min(255, Math.round((singing ? 125 : 68) * pulse));
  ctx.fillStyle = `rgb(${red}, ${amber}, 18)`;
  ctx.shadowColor = `rgb(${red}, ${amber}, 18)`;
  ctx.shadowBlur = 14;
  ctx.font = "bold 76px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("404", 128, 56);
  ctx.strokeStyle = `rgb(${red}, ${Math.min(255, amber + 40)}, 24)`;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 86, 46, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function buildVacuumTube(x: number, h: number, baseMat: THREE.Material, glassMat: THREE.Material, filMat: THREE.Material): THREE.Group {
  const tube = new THREE.Group();
  tube.position.set(x, 0.19, 0.01);
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.022, 16), baseMat);
  socket.position.y = 0.011;
  const glass = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, h, 8, 16), glassMat);
  glass.position.y = 0.034 + h * 0.5;
  const pip = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.014, 10), glassMat);
  pip.position.y = 0.06 + h;
  const filament = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, h * 0.72, 10), filMat);
  filament.position.y = 0.022 + h * 0.48;
  tube.add(socket, glass, pip, filament);
  return tube;
}

function buildHeadCables(headBone: THREE.Group, wireframe: boolean): void {
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x1f1c1b, roughness: 0.55, metalness: 0.25, wireframe });
  const purpleMat = new THREE.MeshStandardMaterial({ color: 0x5d3b5c, roughness: 0.88, wireframe });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb58642, roughness: 0.35, metalness: 0.85, wireframe });

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.14, 0.18, -0.04),
    new THREE.Vector3(-0.11, 0.31, -0.05),
    new THREE.Vector3(0, 0.335, -0.04),
    new THREE.Vector3(0.11, 0.26, -0.04),
  ]);
  headBone.add(new THREE.Mesh(new THREE.TubeGeometry(archCurve, 20, 0.012, 8, false), coilMat));

  const plugCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, 0.19, -0.03),
    new THREE.Vector3(0.11, 0.27, -0.01),
    new THREE.Vector3(0.175, 0.265, 0.01),
  ]);
  headBone.add(new THREE.Mesh(new THREE.TubeGeometry(plugCurve, 12, 0.007, 8, false), coilMat));

  const plugBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.034, 12), brassMat);
  plugBarrel.rotation.z = -Math.PI * 0.5;
  plugBarrel.position.set(0.19, 0.265, 0.01);
  const plugTip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.028, 10), brassMat);
  plugTip.rotation.z = -Math.PI * 0.5;
  plugTip.position.set(0.22, 0.265, 0.01);
  headBone.add(plugBarrel, plugTip);

  for (let i = 0; i < 3; i += 1) {
    const dy = i * 0.035;
    const frayed = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.19, -0.02),
      new THREE.Vector3(-0.13, 0.24 - dy * 0.35, -0.01 + i * 0.01),
      new THREE.Vector3(-0.22 - i * 0.015, 0.27 - dy, 0.02),
    ]);
    headBone.add(new THREE.Mesh(new THREE.TubeGeometry(frayed, 12, 0.006, 7, false), purpleMat));
  }
}

export function buildFuzzAmpHeadAndTubes(headBone: THREE.Group, torsoBone: THREE.Group, wireframe: boolean): FuzzAmpHandle {
  const steelMat = new THREE.MeshStandardMaterial({ map: makeRustCanvasTexture(), color: 0xc89678, roughness: 0.72, metalness: 0.42, wireframe });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1715, roughness: 0.8, metalness: 0.45, wireframe });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb68442, roughness: 0.38, metalness: 0.85, wireframe });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffd29a, roughness: 0.14, transmission: 0.68, transparent: true, opacity: 0.82, wireframe });
  const filMat = new THREE.MeshStandardMaterial({ color: 0xff9b28, emissive: 0xff6e0a, emissiveIntensity: 2.6, roughness: 0.2, wireframe });

  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.19, 0.16, 4, 0.016), steelMat);
  cabinet.position.set(0, 0.095, 0);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.088, 0.012), darkMat);
  grille.position.set(-0.042, 0.125, 0.078);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 16), brassMat);
  knob.rotation.x = Math.PI * 0.5;
  knob.position.set(0.1, 0.128, 0.084);
  const smileCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.075, 0.076, 0.084), new THREE.Vector3(0, 0.052, 0.09), new THREE.Vector3(0.075, 0.076, 0.084)]);
  headBone.add(cabinet, grille, knob, new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 16, 0.005, 8, false), brassMat));

  const ledCanvas = document.createElement("canvas");
  ledCanvas.width = 256;
  ledCanvas.height = 128;
  const ledCtx = ledCanvas.getContext("2d")!;
  draw404Led(ledCtx, 0.25, false, 0);
  const ledTex = new THREE.CanvasTexture(ledCanvas);
  ledTex.colorSpace = THREE.SRGBColorSpace;
  const ledMat = new THREE.MeshStandardMaterial({ map: ledTex, emissiveMap: ledTex, emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.3, wireframe });
  const ledScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.076, 0.038), ledMat);
  ledScreen.position.set(0.095, 0.044, 0.083);
  headBone.add(ledScreen, buildVacuumTube(-0.072, 0.056, steelMat, glassMat, filMat), buildVacuumTube(0.068, 0.046, steelMat, glassMat, filMat));
  buildHeadCables(headBone, wireframe);

  const eqPanel = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.11, 0.03, 2, 0.006), darkMat);
  eqPanel.position.set(0, 0.12, 0.078);
  torsoBone.add(eqPanel);
  for (let s = 0; s < 5; s += 1) {
    const slider = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.022, 0.012), brassMat);
    slider.position.set(-0.042 + s * 0.017, 0.12 + ((s % 3) - 1) * 0.014, 0.094);
    torsoBone.add(slider);
  }
  const xlrJack = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 12), new THREE.MeshStandardMaterial({ color: 0x8e5d7a, roughness: 0.45, metalness: 0.4, wireframe }));
  xlrJack.rotation.x = Math.PI * 0.5;
  xlrJack.position.set(0.046, 0.1, 0.094);
  torsoBone.add(xlrJack);

  let lastDraw = -1;
  return {
    updateLive(level: number, singing: boolean, beat: number, timeSec: number): void {
      filMat.emissiveIntensity = 2.2 + level * 2.2 + Math.sin(timeSec * 11) * 0.2 + (singing ? 0.6 : 0);
      if (timeSec - lastDraw >= 0.032) {
        lastDraw = timeSec;
        draw404Led(ledCtx, level, singing, beat);
        ledTex.needsUpdate = true;
      }
    },
  };
}
