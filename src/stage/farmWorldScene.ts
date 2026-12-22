import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FARM_MAP_OVERVIEW_POS, FARM_MAP_OVERVIEW_TARGET, type FarmWorldZone } from "./farmWorldZones.ts";
import { expLerp } from "./paperCraft.ts";

const MAP_GLB_URL = "/worlds/farm/farm_world_map_v3.glb";

interface PinVisual {
  readonly zone: FarmWorldZone;
  readonly orb: THREE.Mesh;
  readonly ring: THREE.Mesh;
  readonly orbMat: THREE.MeshStandardMaterial;
  readonly ringMat: THREE.MeshBasicMaterial;
}

interface FarmSceneCallbacks {
  readonly onLoadState: (state: "loading" | "ready" | "error", msg?: string) => void;
  readonly onPickZone: (zoneId: string) => void;
  readonly onProjectChip: (zoneId: string, x: number, y: number, visible: boolean) => void;
}

export interface FarmWorldSceneHandle {
  flyToZone: (zone: FarmWorldZone) => void;
  resetOverview: () => void;
  dispose: () => void;
}

function createMapRenderer(host: HTMLDivElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;
  Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
  host.appendChild(renderer.domElement);
  return renderer;
}

function setupMapLighting(scene: THREE.Scene): void {
  scene.background = new THREE.Color("#bfd6e8");
  scene.fog = new THREE.FogExp2("#ccdce8", 0.004);
  const sun = new THREE.DirectionalLight("#fff0d1", 2.05);
  sun.position.set(36, 48, 42);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 160;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48 });
  sun.shadow.bias = -0.0005;
  const bounce = new THREE.DirectionalLight("#ffd9a8", 0.35);
  bounce.position.set(-40, 18, -28);
  scene.add(new THREE.HemisphereLight("#e4f0ff", "#5c6d44", 0.78), sun, bounce);
}

function createControls(camera: THREE.PerspectiveCamera, dom: HTMLCanvasElement): OrbitControls {
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 7;
  controls.maxDistance = 120;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.target.set(...FARM_MAP_OVERVIEW_TARGET);
  controls.update();
  return controls;
}

function buildZonePins(scene: THREE.Scene, zones: readonly FarmWorldZone[], disposables: { dispose: () => void }[]) {
  const stemGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 6);
  const orbGeo = new THREE.SphereGeometry(0.36, 16, 12);
  const ringGeo = new THREE.RingGeometry(0.45, 0.68, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const stemMat = new THREE.MeshStandardMaterial({ color: "#8c6132", roughness: 0.72, metalness: 0.35 });
  disposables.push(stemGeo, orbGeo, ringGeo, stemMat);

  const pins: PinVisual[] = [];
  const hitMeshes: THREE.Object3D[] = [];
  for (const z of zones) {
    const h = Math.max(0.8, z.pinY - z.y);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.scale.set(1, h, 1);
    stem.position.set(z.x, z.y + h / 2, z.z);
    const orbMat = new THREE.MeshStandardMaterial({ color: "#e59a28", emissive: "#8f4e0e", emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.3 });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(z.x, z.pinY, z.z);
    orb.userData["zoneId"] = z.id;
    const ringMat = new THREE.MeshBasicMaterial({ color: "#f6d99c", transparent: true, opacity: 0.38, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(z.x, z.y + 0.08, z.z);
    disposables.push(orbMat, ringMat);
    scene.add(stem, orb, ring);
    hitMeshes.push(orb);
    pins.push({ zone: z, orb, ring, orbMat, ringMat });
  }
  return { pins, hitMeshes };
}

function disposeObjectTree(root: THREE.Object3D): void {
  const mats = new Set<THREE.Material>(), geos = new Set<THREE.BufferGeometry>(), texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    geos.add(obj.geometry);
    for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      mats.add(m);
      for (const val of Object.values(m)) if (val instanceof THREE.Texture) texs.add(val);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of texs) t.dispose();
}

function updatePinStyles(pins: readonly PinVisual[], activeId: string | null, elapsed: number): void {
  for (let i = 0; i < pins.length; i++) {
    const p = pins[i]!, active = p.zone.id === activeId;
    p.orb.scale.setScalar((active ? 1.18 : 0.92) * (1 + Math.sin(elapsed * (active ? 4.2 : 2.1) + i * 0.7) * (active ? 0.12 : 0.04)));
    p.orbMat.color.set(active ? "#ffdb8a" : "#e59a28");
    p.orbMat.emissive.set(active ? "#ff9e24" : "#8f4e0e");
    p.orbMat.emissiveIntensity = active ? 1.05 : 0.48;
    p.ring.scale.setScalar(active ? 1.35 + Math.sin(elapsed * 3.5) * 0.15 : 0.85);
    p.ringMat.opacity = active ? 0.72 : 0.28;
  }
}

function projectChips(
  zones: readonly FarmWorldZone[], camera: THREE.PerspectiveCamera, w: number, h: number,
  activeId: string | null, tmp: THREE.Vector3, cb: FarmSceneCallbacks["onProjectChip"],
): void {
  for (const z of zones) {
    tmp.set(z.x, z.pinY + 0.65, z.z).project(camera);
    const inView = tmp.z > -1 && tmp.z < 1 && tmp.x > -1.04 && tmp.x < 1.04 && tmp.y > -1.04 && tmp.y < 1.04;
    const show = inView && (!activeId || z.id === activeId);
    const sx = Math.min(w - 92, Math.max(92, (tmp.x * 0.5 + 0.5) * w));
    const sy = Math.min(h - 24, Math.max(36, (-tmp.y * 0.5 + 0.5) * h));
    cb(z.id, sx, sy, show);
  }
}

function bindPointerPick(dom: HTMLCanvasElement, camera: THREE.PerspectiveCamera, hits: readonly THREE.Object3D[], onPick: (id: string) => void): () => void {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let dx = 0, dy = 0;
  const onDown = (e: PointerEvent) => { dx = e.clientX; dy = e.clientY; };
  const onUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - dx, e.clientY - dy) > 5) return;
    const r = dom.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const id = ray.intersectObjects(hits as THREE.Object3D[], false)[0]?.object.userData["zoneId"];
    if (typeof id === "string") onPick(id);
  };
  dom.addEventListener("pointerdown", onDown);
  dom.addEventListener("pointerup", onUp);
  return () => { dom.removeEventListener("pointerdown", onDown); dom.removeEventListener("pointerup", onUp); };
}

function loadMapGlb(scene: THREE.Scene, onReady: (r: THREE.Object3D) => void, onState: FarmSceneCallbacks["onLoadState"], isDisposed: () => boolean): void {
  onState("loading");
  new GLTFLoader().load(
    MAP_GLB_URL,
    (gltf) => {
      if (isDisposed()) { disposeObjectTree(gltf.scene); return; }
      gltf.scene.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
      scene.add(gltf.scene);
      onReady(gltf.scene);
      onState("ready");
    },
    undefined,
    (err) => { if (!isDisposed()) onState("error", err instanceof Error ? err.message : "Failed to load farm map GLB"); },
  );
}

export function mountFarmWorldScene(host: HTMLDivElement, zones: readonly FarmWorldZone[], cb: FarmSceneCallbacks): FarmWorldSceneHandle {
  const renderer = createMapRenderer(host), scene = new THREE.Scene();
  setupMapLighting(scene);
  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.5, 280);
  camera.position.set(...FARM_MAP_OVERVIEW_POS);
  const controls = createControls(camera, renderer.domElement);
  const disposables: { dispose: () => void }[] = [];
  const { pins, hitMeshes } = buildZonePins(scene, zones, disposables);
  const nav = { activeId: null as string | null, pos: null as THREE.Vector3 | null, target: null as THREE.Vector3 | null };
  let glbRoot: THREE.Object3D | null = null, disposed = false, raf = 0, last = performance.now(), elapsed = 0;
  const cancelGoal = () => { nav.pos = null; nav.target = null; };
  controls.addEventListener("start", cancelGoal);
  const unbindPick = bindPointerPick(renderer.domElement, camera, hitMeshes, cb.onPickZone);
  loadMapGlb(scene, (r) => { glbRoot = r; }, cb.onLoadState, () => disposed);
  const resize = () => {
    const w = Math.max(200, host.clientWidth), h = Math.max(160, host.clientHeight);
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false);
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(host);
  const tmp = new THREE.Vector3();
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; elapsed += dt;
    if (nav.pos && nav.target) {
      const k = expLerp(5.5, dt);
      camera.position.lerp(nav.pos, k); controls.target.lerp(nav.target, k);
      if (camera.position.distanceTo(nav.pos) < 0.12 && controls.target.distanceTo(nav.target) < 0.08) cancelGoal();
    }
    controls.update(); updatePinStyles(pins, nav.activeId, elapsed);
    projectChips(zones, camera, host.clientWidth, host.clientHeight, nav.activeId, tmp, cb.onProjectChip);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(tick);
  return {
    flyToZone(z) {
      nav.activeId = z.id;
      nav.target = new THREE.Vector3(z.x, z.y + 1.2, z.z);
      nav.pos = new THREE.Vector3(z.x + z.camOffset[0], z.y + z.camOffset[1], z.z + z.camOffset[2]);
    },
    resetOverview() {
      nav.activeId = null;
      nav.target = new THREE.Vector3(...FARM_MAP_OVERVIEW_TARGET);
      nav.pos = new THREE.Vector3(...FARM_MAP_OVERVIEW_POS);
    },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect(); unbindPick();
      controls.removeEventListener("start", cancelGoal); controls.dispose();
      if (glbRoot) disposeObjectTree(glbRoot);
      for (const d of disposables) d.dispose();
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
