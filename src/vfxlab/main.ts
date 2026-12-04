/**
 * Click VFX Lab (`vfx.html`): standalone plain-TypeScript Three.js harness for verifying
 * measured event timings, hitstop time-warping, anchors, continuous layers, and frame budget.
 */
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { CAST_MANIFEST } from "../choir/castManifest.ts";
import { GlbPerformer3D } from "../stage/actors/glbPerformer3D.ts";
import { createCharacterVfx, type CharacterVfxLayer } from "../stage/vfx/characterVfx.ts";
import {
  CLICK_ALL_CLIP_STATS,
  eventsForClip,
  type ClickMeasuredEvent,
} from "../stage/vfx/click/clickEventTable.ts";

interface VfxLabStats {
  readonly ready: boolean;
  readonly clip: string;
  readonly localTime: number;
  readonly duration: number;
  readonly timeSec: number;
  readonly paused: boolean;
  readonly speed: number;
  readonly vfxEnabled: boolean;
  readonly lastUpdateMs: number;
  readonly avgUpdateMs: number;
  readonly maxUpdateMs: number;
  readonly calls: number;
  readonly triangles: number;
  readonly sampleCount: number;
}

interface VfxLabHandle {
  readonly stats: VfxLabStats;
  readonly events: readonly ClickMeasuredEvent[];
  setClip(name: string): void;
  seek(targetT: number, afterSec?: number): void;
}

declare global {
  interface Window {
    __vfxLab?: VfxLabHandle;
  }
}

const params = new URLSearchParams(window.location.search);
const initialClip = (params.get("clip") ?? "drums").trim() || "drums";
const initialTParam = params.get("t");
const initialSeekT = initialTParam !== null && Number.isFinite(Number(initialTParam)) ? Number(initialTParam) : null;
const initialAfterParam = params.get("after");
const initialAfterSec = initialAfterParam !== null && Number.isFinite(Number(initialAfterParam)) ? Math.max(0, Number(initialAfterParam)) : 0;
const speedParam = params.get("speed");
const initialSpeed = speedParam !== null && Number.isFinite(Number(speedParam)) ? Math.max(0.01, Number(speedParam)) : 1;
const vfxEnabled = params.get("vfx") !== "0";
const hudHidden = params.get("hud") === "0";
if (hudHidden) document.body.classList.add("hud-hidden");

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const clipSelect = document.getElementById("clip-select") as HTMLSelectElement;
const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
const slowBtn = document.getElementById("slow-btn") as HTMLButtonElement;
const statsEl = document.getElementById("stats") as HTMLDivElement;
const eventsEl = document.getElementById("events") as HTMLDivElement;

const renderer = new WebGPURenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
  reversedDepthBuffer: true,
  forceWebGL: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120d08);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / Math.max(1, window.innerHeight), 0.05, 30);
camera.position.set(0.68, 0.68, 1.56);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.42, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.6;
controls.maxDistance = 6.0;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

scene.add(new THREE.AmbientLight(0xfff0dd, 0.85));
scene.add(new THREE.HemisphereLight(0xffebd0, 0x24190e, 0.85));

const keyLight = new THREE.DirectionalLight(0xffdeb0, 2.2);
keyLight.position.set(2.2, 4.2, 3.6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffe7c8, 0.9);
fillLight.position.set(-2.4, 2.0, 3.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xfbbf24, 1.15);
rimLight.position.set(-2.6, 2.8, -2.8);
scene.add(rimLight);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(3.2, 48),
  new THREE.MeshStandardMaterial({ color: 0x221810, roughness: 0.82, metalness: 0.08 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const ringGuide = new THREE.GridHelper(3.6, 12, 0x593b1a, 0x2e1f10);
ringGuide.position.y = 0.001;
scene.add(ringGuide);

const clickManifest = CAST_MANIFEST.characters.click;
const worldHeight = clickManifest.heightDu / 100;
const clipNames = Object.keys(CLICK_ALL_CLIP_STATS).sort((a, b) => a.localeCompare(b));

for (const name of clipNames) {
  const opt = document.createElement("option");
  opt.value = name;
  const evCount = eventsForClip(name).length;
  const energy = CLICK_ALL_CLIP_STATS[name]?.energy ?? 0;
  opt.textContent = `${name} (${evCount} ev · E=${energy.toFixed(1)})`;
  clipSelect.appendChild(opt);
}

let currentClip = clipNames.includes(initialClip) ? initialClip : "drums";
clipSelect.value = currentClip;

let paused = false;
let playbackSpeed = initialSpeed;
let labTime = 0;
let performer: GlbPerformer3D | null = null;
let vfxLayer: CharacterVfxLayer | null = null;
let ready = false;

const UPDATE_RING_LEN = 120;
const updateRing = new Float64Array(UPDATE_RING_LEN);
let updateRingCount = 0;
let updateRingCursor = 0;
let lastUpdateMs = 0;
let lastCalls = 0;
let lastTriangles = 0;

function resetStatsWindow(): void {
  updateRingCount = 0;
  updateRingCursor = 0;
  lastUpdateMs = 0;
}

function recordUpdateMs(ms: number): void {
  lastUpdateMs = ms;
  updateRing[updateRingCursor] = ms;
  updateRingCursor = (updateRingCursor + 1) % UPDATE_RING_LEN;
  if (updateRingCount < UPDATE_RING_LEN) updateRingCount++;
}

function computeAvgMaxUpdate(): { avg: number; max: number } {
  if (updateRingCount === 0) return { avg: 0, max: 0 };
  let sum = 0;
  let max = 0;
  for (let i = 0; i < updateRingCount; i++) {
    const v = updateRing[i];
    sum += v;
    if (v > max) max = v;
  }
  return { avg: sum / updateRingCount, max };
}

function clipDuration(name: string): number {
  return Math.max(0.05, CLICK_ALL_CLIP_STATS[name]?.duration ?? 1.0);
}

function stepPerformerAt(timeSec: number): void {
  if (!performer) return;
  const dur = clipDuration(currentClip);
  const progress = (((timeSec % dur) + dur) % dur) / dur;
  performer.update({
    key: "click",
    castId: "click",
    manifest: clickManifest,
    cel: {
      atlasUrl: clickManifest.portraitUrl,
      cols: 1,
      rows: 1,
      frame: 0,
      action: currentClip,
      source: "fmv-manifest",
    },
    accentColor: clickManifest.color,
    worldId: "theater",
    x: 0,
    y: 0,
    z: 0,
    floorY: 0,
    worldHeight,
    facing: 1,
    rotY: 0,
    squashX: 1,
    stretchY: 1,
    leanRad: 0,
    timeSec,
    beat: timeSec * 2,
    performing: true,
    singing: currentClip === "sing",
    level: currentClip === "sing" ? 0.72 : 0,
    mouthOpen: false,
    gagActive: false,
    phaseIndex: 0,
    actionClip: currentClip,
    clipProgress01: progress,
    poseDrivenGroove: true,
    rigPreference: "auto-3d",
  });
  recordUpdateMs(vfxLayer ? vfxLayer.lastUpdateMs : 0);
}

function renderStatsHud(): void {
  const { avg, max } = computeAvgMaxUpdate();
  const dur = clipDuration(currentClip);
  const localT = vfxLayer ? vfxLayer.lastLocalTime : ((labTime % dur) + dur) % dur;
  statsEl.textContent =
    `clip=${currentClip}  t=${localT.toFixed(3)}/${dur.toFixed(3)}s  vfx=${vfxEnabled ? "on" : "off"}\n` +
    `updateMs: last=${lastUpdateMs.toFixed(3)} avg120=${avg.toFixed(3)} max120=${max.toFixed(3)}\n` +
    `render: calls=${lastCalls} tris=${lastTriangles}`;
}

function renderEventList(): void {
  const evs = eventsForClip(currentClip);
  eventsEl.innerHTML = "";
  if (evs.length === 0) {
    const empty = document.createElement("div");
    empty.textContent = "(0 scheduled events — continuous layers only)";
    empty.style.color = "#8a7a66";
    eventsEl.appendChild(empty);
    return;
  }
  for (const ev of evs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `ev-btn ev-kind-${ev.kind}`;
    btn.innerHTML = `<span>${ev.t.toFixed(3)}s</span><span>${ev.kind}</span><span>${ev.joint}</span><span>${ev.approachSpeed.toFixed(2)}</span>`;
    btn.addEventListener("click", () => {
      seek(ev.t, 0.02);
    });
    eventsEl.appendChild(btn);
  }
}

function syncControlsHud(): void {
  playBtn.setAttribute("aria-pressed", paused ? "false" : "true");
  playBtn.textContent = paused ? "Play" : "Pause";
  const isSlow = Math.abs(playbackSpeed - 0.25) < 0.01;
  slowBtn.setAttribute("aria-pressed", isSlow ? "true" : "false");
}

function setClip(name: string): void {
  if (!clipNames.includes(name)) return;
  currentClip = name;
  clipSelect.value = name;
  labTime = 0;
  resetStatsWindow();
  renderEventList();
  if (ready) {
    stepPerformerAt(0);
    renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
  }
  renderStatsHud();
}

function seek(targetT: number, afterSec = 0): void {
  const dur = clipDuration(currentClip);
  const t = clampTarget(targetT, dur);
  const startT = Math.max(0, t - 1.0);
  const stepDt = 1 / 60;
  paused = true;
  syncControlsHud();
  resetStatsWindow();

  let sim = startT;
  stepPerformerAt(sim);
  // Advance until warped localTime reaches targetT (even if prior events added hitstop skew)
  for (let iter = 0; iter < 300; iter++) {
    const curLocal = vfxLayer ? vfxLayer.lastLocalTime : (((sim % dur) + dur) % dur);
    if (curLocal >= t - 1e-4) break;
    sim += stepDt;
    stepPerformerAt(sim);
  }
  if (afterSec > 0) {
    const endWall = sim + afterSec;
    while (sim + stepDt < endWall - 1e-6) {
      sim += stepDt;
      stepPerformerAt(sim);
    }
    if (endWall > sim + 1e-6) {
      sim = endWall;
      stepPerformerAt(sim);
    }
  }
  labTime = sim;
  renderer.render(scene, camera);
  lastCalls = renderer.info.render.calls;
  lastTriangles = renderer.info.render.triangles;
  renderStatsHud();
}

function clampTarget(t: number, dur: number): number {
  const v = Math.max(0, t);
  return v >= dur ? dur - 0.002 : v;
}

clipSelect.addEventListener("change", () => setClip(clipSelect.value));
playBtn.addEventListener("click", () => {
  paused = !paused;
  syncControlsHud();
  renderStatsHud();
});
slowBtn.addEventListener("click", () => {
  playbackSpeed = Math.abs(playbackSpeed - 0.25) < 0.01 ? 1 : 0.25;
  syncControlsHud();
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.render(scene, camera);
});

window.__vfxLab = {
  get stats(): VfxLabStats {
    const { avg, max } = computeAvgMaxUpdate();
    const dur = clipDuration(currentClip);
    return {
      ready,
      clip: currentClip,
      localTime: vfxLayer ? vfxLayer.lastLocalTime : ((labTime % dur) + dur) % dur,
      duration: dur,
      timeSec: labTime,
      paused,
      speed: playbackSpeed,
      vfxEnabled,
      lastUpdateMs,
      avgUpdateMs: avg,
      maxUpdateMs: max,
      calls: lastCalls,
      triangles: lastTriangles,
      sampleCount: updateRingCount,
    };
  },
  get events(): readonly ClickMeasuredEvent[] {
    return eventsForClip(currentClip);
  },
  setClip,
  seek,
};

renderEventList();
syncControlsHud();

async function boot(): Promise<void> {
  await renderer.init();
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise<GLTF>((res, rej) => {
    loader.load(clickManifest.model3d!.url, res, undefined, rej);
  });

  performer = new GlbPerformer3D(clickManifest.model3d!, gltf);
  if (vfxEnabled) {
    vfxLayer = createCharacterVfx("click", performer.vfxRigRoot);
    if (vfxLayer) performer.attachVfx(vfxLayer);
  }
  scene.add(performer.group);
  ready = true;

  if (initialSeekT !== null) {
    seek(initialSeekT, initialAfterSec);
  } else {
    stepPerformerAt(0);
    renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
    renderStatsHud();
  }

  const timer = new THREE.Timer();
  const loop = (nowMs: number) => {
    timer.update(nowMs);
    const frameDt = Math.min(0.05, Math.max(0, timer.getDelta()));

    if (!paused) {
      labTime += frameDt * playbackSpeed;
      stepPerformerAt(labTime);
    }

    controls.update();
    renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
    if (!paused) renderStatsHud();
  };
  renderer.setAnimationLoop(loop);
}

void boot();
