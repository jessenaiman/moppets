/**
 * Procedural Character Lab (`procedural.html`): renders any registered procedural 3D character
 * (`?cast=watt`, `?cast=click`, `?cast=clank`, `?cast=thrum`) on a neutral grey studio background
 * with CAPTURE_PLAN azimuth/elevation support (`?az=0&el=0`), animation clip playback, and lighting modes.
 *
 * Query params:
 *   ?cast=watt|click|clank|thrum  character to display (default: click)
 *   ?az=<deg>&el=<deg>            camera orbit azimuth / elevation
 *   ?clip=idle|sing|count-in|spark-surge  optional animation clip (default: static bind pose unless specified)
 *   ?t=<sec>                      optional fixed animation timestamp in seconds (pauses playback at t)
 *   ?matchref=1                   shifts look target slightly to match bible-hero framing
 *   ?mapless=1                    strips material texture maps cleanly for clay blockout parity
 *   ?shadow=0                     hides floor shadow catcher so silhouette masks measure geometry only
 *   ?mode=reference|neutral|grazing
 *   ?hud=1                        shows interactive HUD (default hidden for clean captures)
 */
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  configureClickRenderer,
  createClickEnvironment,
  createClickLookDevLights,
} from "../stage/procedural/click/createClickModel.ts";
import { getProceduralCharacter } from "../stage/proceduralRegistry.ts";

interface ProceduralLabHandle {
  ready: boolean;
  texturesLoaded: boolean;
  castId: string;
  az: number;
  el: number;
  mode: string;
  clip: string;
  calls: number;
  triangles: number;
  meshCount: number;
  boundsMinY: number;
  boundsMaxY: number;
  setView(azDeg: number, elDeg: number): void;
  setClip(clipName: string, timeSec?: number): void;
}

declare global {
  interface Window {
    __proceduralLab?: ProceduralLabHandle;
  }
}

const params = new URLSearchParams(window.location.search);
const castId = (params.get("cast") ?? "click").trim().toLowerCase();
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
const initialClip = (params.get("clip") ?? "").trim().toLowerCase();
const fixedTimeParam = params.get("t");
const fixedTimeSec = fixedTimeParam !== null && Number.isFinite(Number(fixedTimeParam)) ? Number(fixedTimeParam) : null;

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const statsEl = document.getElementById("stats") as HTMLDivElement;
const titleEl = document.getElementById("hud-title") as HTMLDivElement | null;
const modeSelect = document.getElementById("mode-select") as HTMLSelectElement;
modeSelect.value = lightMode;

const procEntry = getProceduralCharacter(castId) ?? getProceduralCharacter("click")!;
document.title = `${procEntry.label} — Procedural Lab`;
if (titleEl) {
  titleEl.textContent = `${procEntry.castId.toUpperCase()} · PROCEDURAL LAB`;
}

const renderer = new WebGPURenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
  reversedDepthBuffer: true,
  forceWebGL: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
configureClickRenderer(renderer);
renderer.shadowMap.enabled = showShadow;
renderer.shadowMap.type = THREE.PCFShadowMap;
await renderer.init();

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

const model = procEntry.createModel({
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

const mixer = new THREE.AnimationMixer(model);
const actions = new Map<string, THREE.AnimationAction>();
for (const clip of model.animations ?? []) {
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  actions.set(clip.name.trim().toLowerCase(), action);
}

let activeClipName = "";
let activeAction: THREE.AnimationAction | null = null;
let pausedAtTime: number | null = fixedTimeSec;

function setClip(clipName: string, timeSec?: number): void {
  const key = clipName.trim().toLowerCase();
  for (const a of actions.values()) a.stop();
  activeAction = null;
  activeClipName = "";
  if (key && actions.has(key)) {
    activeAction = actions.get(key)!;
    activeClipName = key;
    activeAction.reset();
    activeAction.play();
    if (timeSec !== undefined && Number.isFinite(timeSec)) {
      pausedAtTime = timeSec;
      activeAction.time = timeSec;
      mixer.update(0);
    } else {
      pausedAtTime = null;
      mixer.update(0);
    }
  }
  handle.clip = activeClipName;
  renderer.render(scene, camera);
}

const handle: ProceduralLabHandle = {
  ready: mapless,
  texturesLoaded: mapless,
  castId: procEntry.castId,
  az: azDeg,
  el: elDeg,
  mode: lightMode,
  clip: activeClipName,
  calls: 0,
  triangles: 0,
  meshCount,
  boundsMinY: bounds.min.y,
  boundsMaxY: bounds.max.y,
  setView(az, el) {
    applyCameraView(az, el);
    renderer.render(scene, camera);
  },
  setClip,
};
window.__proceduralLab = handle;

applyCameraView(azDeg, elDeg);
if (initialClip) {
  setClip(initialClip, fixedTimeSec ?? undefined);
} else if (actions.size > 0 && !hudHidden && fixedTimeSec === null) {
  setClip("idle");
}

setTimeout(() => {
  if (texturesPending) {
    texturesPending = false;
    handle.texturesLoaded = true;
  }
  handle.ready = true;
}, 1200);

// Inject clip selector buttons into HUD if model has animations
if (actions.size > 0) {
  const hud = document.getElementById("hud");
  if (hud) {
    const clipRow = document.createElement("div");
    clipRow.className = "row";
    const label = document.createElement("span");
    label.textContent = "Clip:";
    label.style.opacity = "0.75";
    clipRow.appendChild(label);
    for (const name of ["pose", ...actions.keys()]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = name;
      btn.addEventListener("click", () => {
        setClip(name === "pose" ? "" : name);
      });
      clipRow.appendChild(btn);
    }
    hud.insertBefore(clipRow, statsEl);
  }
}

document.querySelectorAll<HTMLButtonElement>("button[data-az]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyCameraView(Number(btn.dataset.az ?? 0), Number(btn.dataset.el ?? 0));
  });
});
modeSelect.addEventListener("change", () => {
  const next = new URLSearchParams(window.location.search);
  next.set("cast", procEntry.castId);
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

const timer = new THREE.Timer();
function frame(now: number): void {
  timer.update(now);
  const dt = Math.min(0.05, timer.getDelta());
  if (activeAction && pausedAtTime === null) {
    mixer.update(dt);
  }
  controls.update();
  renderer.render(scene, camera);
  handle.calls = renderer.info.render.calls;
  handle.triangles = renderer.info.render.triangles;
  statsEl.textContent =
    `${procEntry.castId} az=${azDeg}° el=${elDeg}° clip=${activeClipName || "bind"} mode=${lightMode} ` +
    `meshes=${meshCount} calls=${handle.calls} tris=${handle.triangles} H=${size.y.toFixed(3)}`;
}
renderer.setAnimationLoop(frame);
