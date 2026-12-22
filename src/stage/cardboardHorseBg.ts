import * as THREE from "three";
import { SHARED_PLANE_VERT, SUNSET_PAPER_SKY_FRAG } from "./stageShaders.ts";

export interface AnimatedBackdropHandle {
  readonly group: THREE.Group;
  readonly update: (elapsedSec: number, rms: number, active: boolean, dt: number) => void;
  readonly dispose: () => void;
}

const TEX = "/stage-assets/textures";
const CARAVAN_W = 4.4;
const CARAVAN_H = 2.2;
const WHEEL_SIZE = 0.28125 * CARAVAN_H;
const BASE_Y = 1.0;

function loadTex(
  loader: THREE.TextureLoader,
  url: string,
  repeatX?: number,
): THREE.Texture {
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(repeatX, 1);
  }
  return tex;
}

function buildCaravanRig(
  loader: THREE.TextureLoader,
  disposables: { dispose: () => void }[],
): { pivot: THREE.Group; rearWheel: THREE.Mesh; frontWheel: THREE.Mesh } {
  const pivot = new THREE.Group();
  pivot.position.set(0, BASE_Y, -1.96);

  const bodyTex = loadTex(loader, `${TEX}/cardboard-horse-caravan.png`);
  const bodyGeo = new THREE.PlaneGeometry(CARAVAN_W, CARAVAN_H);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: bodyTex, color: "#f0e2d0", roughness: 0.96, metalness: 0, alphaTest: 0.25, side: THREE.DoubleSide,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);

  const wheelTex = loadTex(loader, `${TEX}/cardboard-wheel.png`);
  const wheelGeo = new THREE.PlaneGeometry(WHEEL_SIZE, WHEEL_SIZE);
  const wheelMat = new THREE.MeshStandardMaterial({
    map: wheelTex, color: "#f0e2d0", roughness: 0.96, metalness: 0, alphaTest: 0.25, side: THREE.DoubleSide,
  });
  const rearWheel = new THREE.Mesh(wheelGeo, wheelMat);
  rearWheel.position.set(-0.2422 * CARAVAN_W, -0.3008 * CARAVAN_H, 0.018);
  const frontWheel = new THREE.Mesh(wheelGeo, wheelMat);
  frontWheel.position.set(0.0684 * CARAVAN_W, -0.3008 * CARAVAN_H, 0.018);

  pivot.add(bodyMesh, rearWheel, frontWheel);
  disposables.push(bodyTex, bodyGeo, bodyMat, wheelTex, wheelGeo, wheelMat);
  return { pivot, rearWheel, frontWheel };
}

/**
 * Handmade 1979 pop-up "Four on a Cardboard Horse" scene:
 * warm sunset paper sky + dual parallax rolling paper hills + rocking caravan with spinning wheels.
 */
export function createCardboardHorseBackdrop(loader: THREE.TextureLoader): AnimatedBackdropHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const skyGeo = new THREE.PlaneGeometry(38, 5.4);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SHARED_PLANE_VERT, fragmentShader: SUNSET_PAPER_SKY_FRAG,
    uniforms: { uTime: { value: 0 } }, depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(0, 2.25, -2.56);
  disposables.push(skyGeo, skyMat);

  const hillFarTex = loadTex(loader, `${TEX}/paper-hill-far.png`, 3.0);
  const hillFarGeo = new THREE.PlaneGeometry(30, 2.65);
  const hillFarMat = new THREE.MeshBasicMaterial({ map: hillFarTex, color: "#dba28c", transparent: true, alphaTest: 0.2 });
  const hillFar = new THREE.Mesh(hillFarGeo, hillFarMat);
  hillFar.position.set(0, 1.44, -2.42);

  const hillNearTex = loadTex(loader, `${TEX}/paper-hill-far.png`, 3.2);
  const hillNearGeo = new THREE.PlaneGeometry(30, 2.1);
  const hillNearMat = new THREE.MeshBasicMaterial({ map: hillNearTex, color: "#a4747e", transparent: true, alphaTest: 0.2 });
  const hillNear = new THREE.Mesh(hillNearGeo, hillNearMat);
  hillNear.position.set(0, 0.88, -2.26);
  disposables.push(hillFarTex, hillFarGeo, hillFarMat, hillNearTex, hillNearGeo, hillNearMat);

  const { pivot, rearWheel, frontWheel } = buildCaravanRig(loader, disposables);
  group.add(skyMesh, hillFar, hillNear, pivot);

  return {
    group,
    update(elapsedSec, rms, active, dt) {
      skyMat.uniforms["uTime"]!.value = elapsedSec;
      const pace = active ? 1.0 : 0.22;
      hillFarTex.offset.x += dt * 0.022 * pace;
      hillNearTex.offset.x += dt * 0.056 * pace;
      const trotFreq = active ? Math.PI * 2.0 : 1.1; // 120 BPM rocking pulse
      const bounce = Math.abs(Math.sin(elapsedSec * trotFreq)) * (active ? 0.085 + rms * 0.045 : 0.018);
      pivot.position.x = Math.sin(elapsedSec * trotFreq * 0.5) * (active ? 0.2 : 0.04);
      pivot.position.y = BASE_Y + bounce;
      pivot.rotation.z = Math.sin(elapsedSec * trotFreq) * (active ? 0.045 : 0.012);
      const wheelSpin = dt * (active ? 3.8 : 0.65);
      rearWheel.rotation.z -= wheelSpin;
      frontWheel.rotation.z -= wheelSpin;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
