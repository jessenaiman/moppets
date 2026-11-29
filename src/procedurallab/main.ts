/**
 * Click Procedural Lab (`procedural.html`): renders `createClickModel` on a neutral grey studio
 * background with CAPTURE_PLAN azimuth/elevation support (`?az=0&el=0`) and lighting modes.
 *
 * Query params:
 *   ?az=<deg>&el=<deg>   camera orbit azimuth / elevation
 *   ?matchref=1          shifts look target slightly to match bible-hero framing (centerX=0.585, top=12.6%, bot=95.5%)
 *   ?mapless=1           strips material texture maps cleanly for unlit/clay blockout parity diagnostics
 *   ?shadow=0            hides floor shadow catcher so silhouette masks measure geometry only
 *   ?mode=reference|neutral|grazing
 *   ?hud=1               shows interactive HUD (default hidden for clean captures)
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  configureClickRenderer,
  createClickEnvironment,
  createClickLookDevLights,
  createClickModel,
} from "../stage/procedural/click/createClickModel.ts";

interface ProceduralLabHandle {
  ready: boolean;
  texturesLoaded: boolean;
  az: number;
  el: number;
  mode: string;
  calls: number;
  triangles: number;
  meshCount: number;
  boundsMinY: number;
  boundsMaxY: number;
  setView(azDeg: number, elDeg: number): void;
}

declare global {
  interface Window {
    __proceduralLab?: ProceduralLabHandle;
  }
}

const params = new URLSearchParams(window.location.search);
let azDeg = Number.isFinite(Number(params.get("az"))) ? Number(params.get("az")) : 0;
let elDeg = Number.isFinite(Number(params.get("el"))) ? Number(params.get("el")) : 0;
const modeParam = params.get("mode");
const lightMode: "neutral" | "grazing" | "reference" =
  modeParam === "neutral" || modeParam === "grazing" ? modeParam : "reference";
const hudHidden = params.get("hud") !== "1";
if (hudHidden) document.body.classList.add("hud-hidden");
const wireframe = params.get("wireframe") === "1";
const mapless = params.get("mapless") === "1";
const showShadow = params.get("shadow") !== "0";
const matchRef = params.get("matchref") === "1";

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const statsEl = document.getElementById("stats") as HTMLDivElement;
const modeSelect = document.getElementById("mode-select") as HTMLSelectElement;
modeSelect.value = lightMode;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
configureClickRenderer(renderer);
renderer.shadowMap.enabled = showShadow;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x808080);
scene.environment = createClickEnvironment(renderer);

const camera = new THREE.PerspectiveCamera(
  24,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.05,
  40,
);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

const lights = createClickLookDevLights(lightMode);
scene.add(lights);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(1.8, 48),
  new THREE.ShadowMaterial({ opacity: 0.24 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = 0;
floor.receiveShadow = true;
floor.visible = showShadow;
scene.add(floor);

let texturesPending = !mapless;
THREE.DefaultLoadingManager.onLoad = () => {
  texturesPending = false;
  handle.texturesLoaded = true;
  handle.ready = true;
};

const model = createClickModel({
  castShadow: showShadow,
  receiveShadow: showShadow,
  wireframe,
  qualityPriority: "reference-fidelity",
  textureSize: 1024,
});

if (mapless) {
  const seenMats = new Set<THREE.Material>();
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    if (!mat || seenMats.has(mat)) return;
    seenMats.add(mat);
    const specMat = mat.userData?.sculptMaterial as { baseColor?: string } | undefined;
    if (specMat?.baseColor) {
      mat.color.set(specMat.baseColor);
    }
    mat.map = null;
    mat.roughnessMap = null;
    mat.normalMap = null;
    mat.aoMap = null;
    mat.bumpMap = null;
    mat.displacementMap = null;
    mat.roughness = 0.72;
    mat.metalness = 0.06;
    mat.needsUpdate = true;
  });
}

scene.add(model);

const bounds = new THREE.Box3().setFromObject(model);
const size = new THREE.Vector3();
const center = new THREE.Vector3();
bounds.getSize(size);
bounds.getCenter(center);

let meshCount = 0;
model.traverse((obj) => {
  if ((obj as THREE.Mesh).isMesh) meshCount += 1;
});

function applyCameraView(az: number, el: number): void {
  azDeg = az;
  elDeg = el;
  const azRad = THREE.MathUtils.degToRad(az);
  const elRad = THREE.MathUtils.degToRad(el);
  // Fit figure H=349/420=0.831 vertically; matchRef adds exact reference top/bottom & centerX=0.585 framing
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const figHeight = Math.max(0.5, size.y);
  const visibleHeight = matchRef ? figHeight / 0.831 : figHeight / 0.82;
  const dist = visibleHeight / (2 * Math.tan(fovRad / 2));

  const targetY = matchRef
    ? bounds.min.y + figHeight * 0.5 + 0.5 * (0.126 - 0.045) * visibleHeight
    : center.y;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const visibleWidth = visibleHeight * aspect;
  const targetX = matchRef ? -(0.585 - 0.5) * visibleWidth : 0;
  const targetZ = center.z;

  const cosEl = Math.cos(elRad);
  camera.position.set(
    targetX + dist * cosEl * Math.sin(azRad),
    targetY + dist * Math.sin(elRad),
    targetZ + dist * cosEl * Math.cos(azRad),
  );
  controls.target.set(targetX, targetY, targetZ);
  controls.update();
  handle.az = azDeg;
  handle.el = elDeg;
}

const handle: ProceduralLabHandle = {
  ready: mapless,
  texturesLoaded: mapless,
  az: azDeg,
  el: elDeg,
  mode: lightMode,
  calls: 0,
  triangles: 0,
  meshCount,
  boundsMinY: bounds.min.y,
  boundsMaxY: bounds.max.y,
  setView(az, el) {
    applyCameraView(az, el);
    renderer.render(scene, camera);
  },
};
window.__proceduralLab = handle;

applyCameraView(azDeg, elDeg);

setTimeout(() => {
  if (texturesPending) {
    texturesPending = false;
    handle.texturesLoaded = true;
  }
  handle.ready = true;
}, 1200);

document.querySelectorAll<HTMLButtonElement>("button[data-az]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyCameraView(Number(btn.dataset.az ?? 0), Number(btn.dataset.el ?? 0));
  });
});
modeSelect.addEventListener("change", () => {
  const next = new URLSearchParams(window.location.search);
  next.set("mode", modeSelect.value);
  next.set("az", String(azDeg));
  next.set("el", String(elDeg));
  next.set("hud", hudHidden ? "0" : "1");
  window.location.search = next.toString();
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function frame(): void {
  controls.update();
  renderer.render(scene, camera);
  handle.calls = renderer.info.render.calls;
  handle.triangles = renderer.info.render.triangles;
  statsEl.textContent =
    `az=${azDeg}° el=${elDeg}° mode=${lightMode} meshes=${meshCount} ` +
    `calls=${handle.calls} tris=${handle.triangles} H=${size.y.toFixed(3)}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
