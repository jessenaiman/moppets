/**
 * Studio 404 Character Inspector (`?inspector` / `?inspector=<castId>`):
 * Local interactive 3D Character Studio inspired by `img2threejs` Man Robot Studio.
 *
 * Supports:
 *  - All 20 Studio 404 characters (`.glb` + registered procedural `img2threejs` factories)
 *  - Safe offline drag-and-drop or file-picker loading for local `.glb` / `.gltf` files
 *  - Click-to-select parts, segment material recoloring, isolate/hide, explode slider, skeleton view
 *  - Embedded animation clip playback (`AnimationMixer`) + turntable + lighting presets
 *  - Clean isolated model export (`GLB`, `glTF`, `USDZ`, `OBJ`, `STL`, `PLY`, + JSON manifest)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import * as THREE from "three";
import { PMREMGenerator, WebGPURenderer } from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  Box,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Skull,
  Square,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { BIBLE_SOLO_ORDER } from "../choir/bibleSolos.ts";
import { canonicalCastId, getCastCharacter } from "../choir/castManifest.ts";
import { FARM_CAST_CHARACTERS } from "../choir/farmCastManifest.ts";
import {
  analyzeAndPrepareModel,
  applyExplodeAmount,
  cloneGltfSceneForInspection,
  disposeObjectHierarchy,
  downloadInspectorManifest,
  exportInspectorModel,
  INSPECTOR_EXPORT_FORMATS,
  loadGltfFromLocalFile,
  loadGltfFromUrl,
  restorePartColor,
  setModelWireframe,
  setPartColor,
  type InspectorExportFormat,
  type InspectorMeshPart,
  type InspectorModelAnalysis,
} from "../stage/characterInspector.ts";
import {
  getProceduralCharacter,
  hasProceduralCharacter,
  listProceduralProps,
} from "../stage/proceduralRegistry.ts";
import { REAL_SETPIECE_GLBS } from "../stage/stageWorlds.ts";

type SourceMode = "glb" | "procedural" | "local";
type LightingPresetId = "studio" | "reference" | "alpha-matte" | "grazing";

interface LightingConfig {
  readonly label: string;
  readonly bgHex: number;
  readonly keyHex: number;
  readonly keyIntensity: number;
  readonly keyPos: readonly [number, number, number];
  readonly fillIntensity: number;
  readonly rimIntensity: number;
  readonly exposure: number;
}

const LIGHTING_PRESETS: Readonly<Record<LightingPresetId, LightingConfig>> = {
  studio: {
    label: "Studio Dark",
    bgHex: 0x1d1a18,
    keyHex: 0xfff4e8,
    keyIntensity: 2.25,
    keyPos: [-4.0, 6.0, 5.5],
    fillIntensity: 0.48,
    rimIntensity: 0.9,
    exposure: 1.08,
  },
  reference: {
    label: "Neutral Grey (Ref)",
    bgHex: 0x808080,
    keyHex: 0xffcf8a,
    keyIntensity: 2.6,
    keyPos: [-4.5, 7.5, 5.0],
    fillIntensity: 0.42,
    rimIntensity: 0.85,
    exposure: 1.05,
  },
  "alpha-matte": {
    label: "Alpha Matte (Checker)",
    bgHex: 0x202630,
    keyHex: 0xffffff,
    keyIntensity: 2.1,
    keyPos: [0.0, 5.5, 6.5],
    fillIntensity: 0.85,
    rimIntensity: 0.45,
    exposure: 1.04,
  },
  grazing: {
    label: "Grazing Relief",
    bgHex: 0x18171a,
    keyHex: 0xfff0dc,
    keyIntensity: 4.0,
    keyPos: [7.5, 1.1, 4.0],
    fillIntensity: 0.14,
    rimIntensity: 0.35,
    exposure: 1.05,
  },
};

const CAMERA_VIEWS: readonly { readonly label: string; readonly az: number; readonly el: number }[] = [
  { label: "0° Front", az: 0, el: 6 },
  { label: "+35°", az: 35, el: 8 },
  { label: "90° R", az: 90, el: 6 },
  { label: "180° Rear", az: 180, el: 6 },
  { label: "270° L", az: -90, el: 6 },
];

function makeAlphaCheckerTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#1b2028";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#29313d";
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillRect(32, 32, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 16);
  return tex;
}

const CAST_BIBLE_IMAGE_PRESETS: Readonly<Record<string, ReadonlyArray<{ label: string; url: string }>>> = {
  clank: [
    { label: "01 Hero 3:4", url: "/rehearsal/cast/clank/bible/clank_01_hero_3x4_4k.webp" },
    { label: "02 Turnaround 16:9", url: "/rehearsal/cast/clank/bible/clank_02_turnaround_16x9_4k.webp" },
    { label: "03 Macro + Jumper", url: "/rehearsal/cast/clank/bible/clank_03_macro_borrowed_16x9_4k.webp" },
    { label: "04 Scale 108 DU", url: "/rehearsal/cast/clank/bible/clank_04_scale_socket_1x1_4k.webp" },
    { label: "05 Acting Strip", url: "/rehearsal/cast/clank/bible/clank_05_scene_acting_16x9_4k.webp" },
  ],
  watt: [
    { label: "01 Hero 3:4", url: "/rehearsal/cast/watt/bible/watt_01_hero_3x4.jpg" },
    { label: "02 Turnaround 16:9", url: "/rehearsal/cast/watt/bible/watt_02_turnaround_16x9.jpg" },
    { label: "03 Macro 3-Point", url: "/rehearsal/cast/watt/bible/watt_03_macro_3points_16x9.jpg" },
    { label: "04 Construction Do/Don't", url: "/rehearsal/cast/watt/bible/watt_04_construction_dodont_4k.jpg" },
    { label: "05 Attitude 6-Pose", url: "/rehearsal/cast/watt/bible/watt_05_attitude_6pose_4k.jpg" },
    { label: "06 Expressions 8-Face", url: "/rehearsal/cast/watt/bible/watt_06_expressions_8face_4k.jpg" },
    { label: "08 Lighting Script", url: "/rehearsal/cast/watt/bible/watt_08_lighting_colorscript_4k.jpg" },
  ],
  tracker: [
    { label: "01 Canon SlimVHS Hero", url: "/cast/tracker/bible-hero.webp" },
    { label: "02 Portrait", url: "/cast/tracker/portrait.webp" },
  ],
  "winter-fiddle": [
    { label: "01 gflow Turnaround + Blowout", url: "/cast/sets/winter-farm/props/fiddle-gflow-sheet.webp" },
    { label: "02 Alpha Matte & De-Lit Atlas", url: "/cast/sets/winter-farm/props/alpha-matting-atlas.webp" },
  ],
  "porch-guitar": [
    { label: "01 gflow Turnaround + Blowout", url: "/cast/sets/winter-farm/props/guitar-gflow-sheet.webp" },
    { label: "02 Alpha Matte & De-Lit Atlas", url: "/cast/sets/winter-farm/props/alpha-matting-atlas.webp" },
  ],
  "farm-prop-kit": [
    { label: "01 gflow 4-Prop Scale Atlas", url: "/cast/sets/winter-farm/props/stage-props-gflow-sheet.webp" },
    { label: "02 Alpha Matte & Cutout Proof", url: "/cast/sets/winter-farm/props/alpha-matting-atlas.webp" },
  ],
};

function initialCastIdFromUrl(): string {
  if (typeof window === "undefined") return "click";
  const raw = new URLSearchParams(window.location.search).get("inspector")?.trim() ?? "";
  if (raw) {
    if (hasProceduralCharacter(raw) || raw in REAL_SETPIECE_GLBS) return raw;
    const canon = canonicalCastId(raw);
    if (getCastCharacter(canon) || hasProceduralCharacter(canon)) return canon;
  }
  return "click";
}

function initialSourceFromUrl(castId: string): SourceMode {
  if (typeof window !== "undefined") {
    const src = new URLSearchParams(window.location.search).get("source");
    if (src === "glb") return "glb";
    if (src === "procedural" && hasProceduralCharacter(castId)) return "procedural";
  }
  return hasProceduralCharacter(castId) ? "procedural" : "glb";
}

interface ActiveStageData {
  readonly root: THREE.Group;
  readonly innerModel: THREE.Object3D;
  readonly animations: THREE.AnimationClip[];
  readonly analysis: InspectorModelAnalysis;
  readonly mixer: THREE.AnimationMixer | null;
  readonly actions: Map<string, THREE.AnimationAction>;
  readonly skeletonHelper: THREE.SkeletonHelper | null;
}

export function CharacterInspectorPage() {
  const initialId = useMemo(() => initialCastIdFromUrl(), []);
  const [selectedId, setSelectedId] = useState<string>(initialId);
  const [sourceMode, setSourceMode] = useState<SourceMode>(() => initialSourceFromUrl(initialId));
  const [localFileLabel, setLocalFileLabel] = useState<string>("");
  const [localGltf, setLocalGltf] = useState<GLTF | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draggingFile, setDraggingFile] = useState<boolean>(false);

  const [parts, setParts] = useState<InspectorMeshPart[]>([]);
  const [analysis, setAnalysis] = useState<InspectorModelAnalysis | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [, setPartRev] = useState<number>(0);

  const [lightingMode, setLightingMode] = useState<LightingPresetId>("studio");
  const [turntable, setTurntable] = useState<boolean>(false);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(false);
  const [showRefCard, setShowRefCard] = useState<boolean>(false);
  const [loadedImageUrl, setLoadedImageUrl] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("refImage");
  });
  const [loadedImageLabel, setLoadedImageLabel] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    const u = new URLSearchParams(window.location.search).get("refImage") ?? "";
    return u ? u.split("/").pop() ?? "Reference Image" : "";
  });
  const blobImageUrlRef = useRef<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [explode01, setExplode01] = useState<number>(0);

  const [activeClip, setActiveClip] = useState<string>("");
  const [playing, setPlaying] = useState<boolean>(true);
  const [animSpeed, setAnimSpeed] = useState<number>(1);

  const [exportFormat, setExportFormat] = useState<InspectorExportFormat>("glb");
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string>("");

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const threeRef = useRef<{
    renderer: WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    floor: THREE.Mesh;
    selectionBox: THREE.BoxHelper | null;
    stage: ActiveStageData | null;
    turntable: boolean;
    playing: boolean;
    animSpeed: number;
    activeClip: string;
    pointerDownPos: { x: number; y: number } | null;
  } | null>(null);

  const castEntry = getCastCharacter(selectedId);
  const proceduralEntry = getProceduralCharacter(selectedId);
  const poseStudy = sourceMode === "procedural"
    ? selectedId === "thrum"
      ? activeClip === "patch return" ? {
        image: "/rehearsal/cast/thrum/acting/patch-return.webp",
        poses: [["Listen", .15], ["Reach", 1.28], ["Catch", 1.68], ["Settle", 3.85]] as const,
      } : activeClip === "piano" ? {
        image: "/rehearsal/cast/thrum/acting/piano.webp",
        poses: [["Prepare", .82], ["Strike", 0], ["Release", .18]] as const,
      } : undefined
      : selectedId === "click"
        ? activeClip === "count-in" ? {
          image: "/rehearsal/cast/click/acting/count-in.webp",
          poses: [["Ready", .20], ["Lift", 1.20], ["Cue", 2.20], ["Downbeat", 3.15]] as const,
        } : activeClip === "box-drums" ? {
          image: "/rehearsal/cast/click/acting/box-drums.webp",
          poses: [["Prepare", .15], ["Low Box", .75], ["Answer", 1.35], ["Rebound", 1.95]] as const,
        } : undefined
        : selectedId === "clank"
          ? activeClip === "late answer" ? {
            image: "/rehearsal/cast/clank/acting/late-answer.webp",
            poses: [["Thinking", .20], ["Wake", .85], ["Answer", 1.90], ["Settle", 3.00]] as const,
          } : undefined
          : undefined
    : undefined;

  // Sync URL query param smoothly without reload
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("inspector", selectedId);
    if (sourceMode === "procedural") url.searchParams.set("source", "procedural");
    else url.searchParams.delete("source");
    window.history.replaceState(null, "", url.toString());
  }, [selectedId, sourceMode]);

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) ?? null,
    [parts, selectedPartId],
  );

  const frameCamera = useCallback((azDeg: number, elDeg: number, detail: boolean | "head" | "hands" | "boots" = false) => {
    const ctx = threeRef.current;
    const st = ctx?.stage;
    if (!ctx || !st) return;

    const box = new THREE.Box3().setFromObject(st.root);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    let maxDim = Math.max(size.x, size.y, size.z, 0.5) * 1.3;
    if (detail === true) {
      center.y = box.min.y + size.y * .72;
      maxDim = Math.max(size.y * .59, size.x / Math.max(.5, ctx.camera.aspect));
    } else if (detail === "head") {
      center.y = box.min.y + size.y * .76;
      maxDim = size.y * .44;
    } else if (detail === "hands") {
      center.x -= size.x * .24;
      center.y = box.min.y + size.y * .44;
      maxDim = size.y * .34;
    } else if (detail === "boots") {
      center.y = box.min.y + size.y * .13;
      maxDim = size.y * .32;
    }
    const fovRad = THREE.MathUtils.degToRad(ctx.camera.fov);
    const dist = maxDim / 2 / Math.tan(fovRad / 2);
    const az = THREE.MathUtils.degToRad(azDeg);
    const el = THREE.MathUtils.degToRad(elDeg);

    ctx.camera.position.set(
      center.x + dist * Math.cos(el) * Math.sin(az),
      center.y + dist * Math.sin(el),
      center.z + dist * Math.cos(el) * Math.cos(az),
    );
    ctx.camera.near = Math.max(0.01, dist - maxDim * 2);
    ctx.camera.far = Math.max(40, dist + maxDim * 4);
    ctx.camera.updateProjectionMatrix();
    ctx.controls.target.copy(center);
    ctx.controls.update();
  }, []);

  // Initialize Three.js renderer + scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const renderer = new WebGPURenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      reversedDepthBuffer: true,
      forceWebGL: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = "block h-full w-full touch-none outline-none";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.02, 60);
    camera.position.set(0, 1.0, 3.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.25;
    controls.maxDistance = 16;

    const keyLight = new THREE.DirectionalLight(0xfff4e8, 2.25);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.00025;
    keyLight.shadow.normalBias = 0.018;
    keyLight.shadow.camera.near = 0.2;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -2.5;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xa8c4ff, 0.48);
    fillLight.position.set(4.0, 3.0, 3.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfff1c4, 0.9);
    rimLight.position.set(0.5, 4.5, -6.0);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 64),
      new THREE.ShadowMaterial({ opacity: 0.28 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      keyLight,
      fillLight,
      rimLight,
      floor,
      selectionBox: null,
      stage: null,
      turntable: false,
      playing: true,
      animSpeed: 1,
      activeClip: "",
      pointerDownPos: null,
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const onPointerDown = (ev: PointerEvent) => {
      if (!threeRef.current) return;
      threeRef.current.pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const ctx = threeRef.current;
      if (!ctx || !ctx.pointerDownPos || !ctx.stage) return;
      const dx = ev.clientX - ctx.pointerDownPos.x;
      const dy = ev.clientY - ctx.pointerDownPos.y;
      ctx.pointerDownPos = null;
      // Ignore camera drags
      if (dx * dx + dy * dy > 25) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, ctx.camera);

      const hits = raycaster.intersectObjects(ctx.stage.innerModel.children, true);
      const hitMesh = hits.find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible)?.object as
        | THREE.Mesh
        | undefined;
      if (!hitMesh) {
        setSelectedPartId(null);
        return;
      }
      const matched = ctx.stage.analysis.parts.find((p) => p.mesh === hitMesh);
      setSelectedPartId(matched ? matched.id : null);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let disposed = false;
    const timer = new THREE.Timer();
    const tick = (now: number) => {
      timer.update(now);
      const dt = Math.min(timer.getDelta(), 0.1);
      const ctx = threeRef.current;
      if (!ctx) return;

      if (ctx.stage) {
        if (ctx.stage.mixer && ctx.playing) {
          ctx.stage.mixer.update(dt * ctx.animSpeed);
        }
        if (ctx.turntable) {
          ctx.stage.root.rotation.y += dt * 0.55;
        }
        if (ctx.activeClip.trim().toLowerCase() === "spin" && ctx.playing) {
          ctx.stage.innerModel.rotation.y = (ctx.stage.innerModel.rotation.y + dt * ctx.animSpeed * ((Math.PI * 2) / 1.25)) % (Math.PI * 2);
        } else if (ctx.stage.innerModel.rotation.y !== 0) {
          ctx.stage.innerModel.rotation.y = 0;
        }
        if (ctx.selectionBox) {
          ctx.selectionBox.update();
        }
      }

      ctx.controls.update();
      ctx.renderer.render(ctx.scene, ctx.camera);
    };

    void renderer
      .init()
      .then(() => {
        if (disposed) return;
        const pmrem = new PMREMGenerator(renderer);
        envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        scene.environment = envTex;
        renderer.setAnimationLoop(tick);
      })
      .catch((err) => {
        console.error("WebGPURenderer init failed in CharacterInspectorPage:", err);
      });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      timer.dispose();
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      if (threeRef.current?.selectionBox) {
        scene.remove(threeRef.current.selectionBox);
        threeRef.current.selectionBox.dispose();
      }
      if (threeRef.current?.stage) {
        if (threeRef.current.stage.skeletonHelper) {
          scene.remove(threeRef.current.stage.skeletonHelper);
          threeRef.current.stage.skeletonHelper.dispose();
        }
        scene.remove(threeRef.current.stage.root);
        disposeObjectHierarchy(threeRef.current.stage.root);
      }
      threeRef.current = null;
      controls.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      envTex?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Sync lighting preset (including procedural Alpha Matte Checkerboard inspection mode)
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    const cfg = LIGHTING_PRESETS[lightingMode];
    if (lightingMode === "alpha-matte") {
      const checker = makeAlphaCheckerTexture();
      ctx.scene.background = checker ?? new THREE.Color(cfg.bgHex);
      ctx.floor.visible = false;
    } else {
      ctx.scene.background = new THREE.Color(cfg.bgHex);
      ctx.floor.visible = true;
    }
    ctx.keyLight.color.setHex(cfg.keyHex);
    ctx.keyLight.intensity = cfg.keyIntensity;
    ctx.keyLight.position.set(cfg.keyPos[0], cfg.keyPos[1], cfg.keyPos[2]);
    ctx.fillLight.intensity = cfg.fillIntensity;
    ctx.rimLight.intensity = cfg.rimIntensity;
    ctx.renderer.toneMappingExposure = cfg.exposure;
  }, [lightingMode]);

  // Sync playback flags into animation loop
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    ctx.turntable = turntable;
    ctx.playing = playing;
    ctx.animSpeed = animSpeed;
    ctx.activeClip = activeClip;
  }, [turntable, playing, animSpeed, activeClip]);

  // Load selected character / procedural / local file into the Three.js scene
  useEffect(() => {
    let cancelled = false;
    const ctx = threeRef.current;
    if (!ctx) return;

    const clearCurrentStage = () => {
      if (ctx.selectionBox) {
        ctx.scene.remove(ctx.selectionBox);
        ctx.selectionBox.dispose();
        ctx.selectionBox = null;
      }
      if (ctx.stage) {
        ctx.stage.mixer?.stopAllAction();
        if (ctx.stage.skeletonHelper) {
          ctx.scene.remove(ctx.stage.skeletonHelper);
          ctx.stage.skeletonHelper.dispose();
        }
        ctx.scene.remove(ctx.stage.root);
        disposeObjectHierarchy(ctx.stage.root);
        ctx.stage = null;
      }
    };

    const mountModel = (innerModel: THREE.Object3D, animations: THREE.AnimationClip[]) => {
      if (cancelled || !threeRef.current) {
        disposeObjectHierarchy(innerModel);
        return;
      }
      clearCurrentStage();

      const wrapper = new THREE.Group();
      wrapper.name = "InspectorStageWrapper";
      wrapper.add(innerModel);

      // Ground model so lowest vertex sits cleanly at y = 0 on the shadow floor
      wrapper.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(innerModel);
      if (!rawBox.isEmpty()) {
        innerModel.position.y -= rawBox.min.y;
      }

      const modelAnalysis = analyzeAndPrepareModel(innerModel, animations);
      setModelWireframe(innerModel, wireframe);

      let mixer: THREE.AnimationMixer | null = null;
      const actions = new Map<string, THREE.AnimationAction>();
      if (animations.length > 0) {
        mixer = new THREE.AnimationMixer(innerModel);
        for (const clip of animations) {
          actions.set(clip.name, mixer.clipAction(clip));
        }
      }

      const skeletonHelper =
        modelAnalysis.boneNames.length > 0 ? new THREE.SkeletonHelper(innerModel) : null;
      if (skeletonHelper) {
        skeletonHelper.visible = showSkeleton;
        ctx.scene.add(skeletonHelper);
      }

      ctx.scene.add(wrapper);
      ctx.stage = {
        root: wrapper,
        innerModel,
        animations,
        analysis: modelAnalysis,
        mixer,
        actions,
        skeletonHelper,
      };

      const thrumStudyOnOpen = selectedId === "thrum" && sourceMode === "procedural";
      const clickStudyOnOpen = selectedId === "click" && sourceMode === "procedural";
      const preferredClip = thrumStudyOnOpen ? "patch return" : clickStudyOnOpen ? "count-in" : "idle";
      const defaultClip =
        animations.find((c) => c.name === preferredClip)?.name ?? animations[0]?.name ?? "";
      if (defaultClip) {
        const act = actions.get(defaultClip);
        act?.reset().play();
        if (thrumStudyOnOpen && act && mixer) { act.time = 1.68; mixer.update(0); }
      }

      setParts(modelAnalysis.parts);
      setAnalysis(modelAnalysis);
      setSelectedPartId(null);
      setExplode01(0);
      setActiveClip(defaultClip);
      setPlaying(Boolean(defaultClip));
      setLoadError(null);
      setLoading(false);
      setExportStatus("");
      setPartRev((n) => n + 1);

      frameCamera(thrumStudyOnOpen ? 18 : CAMERA_VIEWS[0]!.az, CAMERA_VIEWS[0]!.el);
    };

    setLoading(true);
    setLoadError(null);

    if (sourceMode === "local" && localGltf) {
      const cloned = cloneGltfSceneForInspection(localGltf);
      mountModel(cloned.root, cloned.animations);
      return () => {
        cancelled = true;
      };
    }

    if (sourceMode === "procedural") {
      const proc = getProceduralCharacter(selectedId);
      if (proc) {
        const group = proc.createModel({ wireframe });
        mountModel(group, group.animations);
        return () => {
          cancelled = true;
        };
      }
    }

    const glbUrl = castEntry?.model3d?.url ?? REAL_SETPIECE_GLBS[selectedId]?.url;
    if (!glbUrl) {
      clearCurrentStage();
      setParts([]);
      setAnalysis(null);
      setLoading(false);
      setLoadError(`No .glb model URL registered for "${selectedId}".`);
      return () => {
        cancelled = true;
      };
    }

    void loadGltfFromUrl(glbUrl)
      .then((gltf) => {
        if (cancelled) return;
        const cloned = cloneGltfSceneForInspection(gltf);
        mountModel(cloned.root, cloned.animations);
      })
      .catch((err) => {
        if (cancelled) return;
        clearCurrentStage();
        setParts([]);
        setAnalysis(null);
        setLoading(false);
        setLoadError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, sourceMode, localGltf, castEntry, frameCamera]);

  // Sync wireframe toggle
  useEffect(() => {
    const st = threeRef.current?.stage;
    if (!st) return;
    setModelWireframe(st.innerModel, wireframe);
  }, [wireframe]);

  // Sync skeleton visibility
  useEffect(() => {
    const helper = threeRef.current?.stage?.skeletonHelper;
    if (helper) helper.visible = showSkeleton;
  }, [showSkeleton]);

  // Sync explode slider
  useEffect(() => {
    const st = threeRef.current?.stage;
    if (!st) return;
    applyExplodeAmount(st.analysis.parts, explode01);
  }, [explode01]);

  // Sync active selection bounding highlight
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    if (ctx.selectionBox) {
      ctx.scene.remove(ctx.selectionBox);
      ctx.selectionBox.dispose();
      ctx.selectionBox = null;
    }
    if (selectedPart && selectedPart.visible) {
      const box = new THREE.BoxHelper(selectedPart.mesh, 0xd9a75c);
      ctx.scene.add(box);
      ctx.selectionBox = box;
    }
  }, [selectedPart]);

  const handleSelectClip = (clipName: string) => {
    const st = threeRef.current?.stage;
    if (!st || !st.mixer) return;
    st.mixer.stopAllAction();
    const action = st.actions.get(clipName);
    if (action) {
      action.reset().play();
      setActiveClip(clipName);
      setPlaying(true);
    }
  };

  const handleResetClip = () => {
    const st = threeRef.current?.stage;
    if (!st || !st.mixer) return;
    if (activeClip) {
      const action = st.actions.get(activeClip);
      action?.reset().play();
      st.mixer.update(0);
    }
    setPlaying(false);
  };

  const setInspectorImage = useCallback((url: string | null, label = "", isBlob = false) => {
    if (blobImageUrlRef.current && blobImageUrlRef.current !== url) {
      URL.revokeObjectURL(blobImageUrlRef.current);
      blobImageUrlRef.current = null;
    }
    if (isBlob && url) {
      blobImageUrlRef.current = url;
    }
    setLoadedImageUrl(url);
    setLoadedImageLabel(label);
  }, []);

  useEffect(() => {
    return () => {
      if (blobImageUrlRef.current) {
        URL.revokeObjectURL(blobImageUrlRef.current);
      }
    };
  }, []);

  const handleLocalFile = async (file: File) => {
    if (/\.(png|webp|jpe?g|gif|avif|svg)$/i.test(file.name) || file.type.startsWith("image/")) {
      setLoadError(null);
      const objUrl = URL.createObjectURL(file);
      setInspectorImage(objUrl, file.name, true);
      return;
    }
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setLoadError("Drop a .glb, .gltf, or image (.png, .webp, .jpg) file to inspect locally.");
      return;
    }
    try {
      setLoading(true);
      setLoadError(null);
      const gltf = await loadGltfFromLocalFile(file);
      setLocalFileLabel(file.name);
      setLocalGltf(gltf);
      setSourceMode("local");
    } catch (err) {
      setLoading(false);
      setLoadError(err instanceof Error ? err.message : "Failed to parse local GLB/GLTF file.");
    }
  };

  const handleDrop = (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    setDraggingFile(false);
    const file = ev.dataTransfer.files?.[0];
    if (file) void handleLocalFile(file);
  };

  const handleExport = async () => {
    const st = threeRef.current?.stage;
    if (!st || exporting) return;
    setExporting(true);
    setExportStatus("");
    try {
      const base =
        sourceMode === "local" && localFileLabel
          ? localFileLabel.replace(/\.(glb|gltf)$/i, "")
          : `${selectedId}-${sourceMode}`;
      await exportInspectorModel(
        st.innerModel,
        st.animations,
        st.analysis.parts,
        exportFormat,
        base,
        explode01,
      );
      setExportStatus(`Exported ${base}.${exportFormat}`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleRestoreAllColors = () => {
    for (const p of parts) restorePartColor(p);
    setPartRev((n) => n + 1);
  };

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#12100E] text-[#F4EFE6]">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2B26] bg-[#181614] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/"
            className="flex items-center gap-2 rounded-lg border border-[#443C30] bg-[#121110] px-2.5 py-1 text-[#F4EFE6] no-underline hover:border-[#D9A75C]"
          >
            <span className="size-2 rounded-full bg-[#D9A75C]" aria-hidden="true" />
            <span className="text-xs font-bold tracking-[0.14em]">STUDIO 404</span>
            <span className="rounded bg-[#26211A] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D9A75C]">
              INSPECTOR
            </span>
          </a>

          {/* Cast Picker */}
          <select
            aria-label="Select Moppet character"
            value={sourceMode === "local" ? "__local__" : selectedId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__local__") return;
              setSelectedId(val);
              setSourceMode(hasProceduralCharacter(val) ? "procedural" : "glb");
            }}
            className="h-8 rounded-lg border border-[#443C30] bg-[#121110] px-2.5 text-xs font-semibold text-[#F4EFE6]"
          >
            {localFileLabel && (
              <option value="__local__">Local: {localFileLabel}</option>
            )}
            <optgroup label="Studio 404 Moppets">
              {BIBLE_SOLO_ORDER.map((entry) => {
                const ch = getCastCharacter(entry.castId);
                if (!ch) return null;
                const procTag = hasProceduralCharacter(entry.castId) ? " · Procedural + GLB" : "";
                return (
                  <option key={entry.castId} value={entry.castId}>
                    {ch.displayName} ({ch.heightDu} DU{procTag})
                  </option>
                );
              })}
            </optgroup>
            <optgroup label="Winter Farm School">
              {Object.values(FARM_CAST_CHARACTERS).map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.displayName} ({ch.heightDu} DU · GLB)
                </option>
              ))}
            </optgroup>
            <optgroup label="Winter Farm Props (img2threejs + gflow)">
              {listProceduralProps().map((p) => (
                <option key={p.castId} value={p.castId}>
                  {p.label} ({p.heightDu ?? 100} DU · Procedural)
                </option>
              ))}
            </optgroup>
            <optgroup label="3D Stage Buildings & Setpieces (GLB)">
              {Object.entries(REAL_SETPIECE_GLBS).map(([id, spec]) => (
                <option key={id} value={id}>
                  {spec.label} (GLB)
                </option>
              ))}
            </optgroup>
          </select>

          {/* GLB vs Procedural toggle when character has both procedural TS factory & GLB */}
          {proceduralEntry && castEntry?.model3d?.url && (
            <div
              role="group"
              aria-label="Model source"
              className="inline-flex items-center rounded-lg border border-[#443C30] bg-[#121110] p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setSourceMode("procedural")}
                className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                  sourceMode === "procedural"
                    ? "bg-[#D9A75C] text-[#14110E]"
                    : "text-[#C7B194] hover:text-white"
                }`}
              >
                Procedural
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("glb")}
                className={`rounded-md px-2 py-1 font-semibold cursor-pointer ${
                  sourceMode === "glb"
                    ? "bg-[#D9A75C] text-[#14110E]"
                    : "text-[#C7B194] hover:text-white"
                }`}
              >
                GLB
              </button>
            </div>
          )}

          {/* Local .glb / .gltf & Reference Image file pickers */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLocalFile(file);
              e.target.value = "";
            }}
          />
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*,.png,.webp,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLocalFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#443C30] bg-[#211D18] px-2.5 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
          >
            <FolderOpen className="size-3.5 text-[#D9A75C]" />
            Load .GLB / .GLTF
          </button>
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#D9A75C]/60 bg-[#262018] px-2.5 text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] cursor-pointer"
          >
            <ImageIcon className="size-3.5 text-[#D9A75C]" />
            Load Image
          </button>
          {CAST_BIBLE_IMAGE_PRESETS[selectedId] && !loadedImageUrl && (
            <button
              type="button"
              onClick={() => {
                const first = CAST_BIBLE_IMAGE_PRESETS[selectedId]![1] ?? CAST_BIBLE_IMAGE_PRESETS[selectedId]![0]!;
                setInspectorImage(first.url, first.label);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#3B352D] bg-[#181614] px-2.5 text-xs font-medium text-[#D9A75C] hover:border-[#D9A75C] cursor-pointer"
            >
              4K Bible Plates ({CAST_BIBLE_IMAGE_PRESETS[selectedId]!.length})
            </button>
          )}
        </div>

        <nav className="flex flex-wrap items-center gap-3 text-xs text-[#C7B194]">
          <a href="/" className="hover:text-white hover:underline">
            Live Console
          </a>
          <a href={`?watch=${encodeURIComponent(selectedId === "tabby" ? "tabby-solo" : "found")}`} className="hover:text-white hover:underline">
            Theater
          </a>
          <a href="?cast" className="hover:text-white hover:underline">
            Cast Bibles
          </a>
          <a href="?scale" className="hover:text-white hover:underline">
            Size Chart
          </a>
        </nav>
      </header>

      {/* Main Split: 3D Viewport + Component Editor */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left/Center: Interactive 3D Viewport */}
        <div
          className="relative min-h-[340px] flex-1 overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingFile(true);
          }}
          onDragLeave={() => setDraggingFile(false)}
          onDrop={handleDrop}
        >
          <div ref={mountRef} className="h-full w-full" />

          {/* Top-left camera & display controls (wraps cleanly on narrow viewports so Explode & Lighting are always visible) */}
          <div className="pointer-events-auto absolute left-2.5 top-2.5 right-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-lg border border-[#3B352D] bg-[#181614]/85 p-1 backdrop-blur-sm">
              {(selectedId === "thrum" || selectedId === "click") && <button type="button" onClick={() => frameCamera(12, 4, true)}
                className="rounded px-2 py-1 text-xs text-[#E6DDD0] hover:bg-[#36302A] cursor-pointer">Detail</button>}
              {selectedId === "click" && (
                <>
                  <button type="button" onClick={() => frameCamera(26, 8, "head")}
                    className="rounded px-2 py-1 text-[11px] text-[#E6DDD0] hover:bg-[#36302A] cursor-pointer">Headphones</button>
                  <button type="button" onClick={() => frameCamera(22, 6, "hands")}
                    className="rounded px-2 py-1 text-[11px] text-[#E6DDD0] hover:bg-[#36302A] cursor-pointer">Hands</button>
                  <button type="button" onClick={() => frameCamera(28, 12, "boots")}
                    className="rounded px-2 py-1 text-[11px] text-[#E6DDD0] hover:bg-[#36302A] cursor-pointer">Boots</button>
                </>
              )}
              {CAMERA_VIEWS.map((v) => (
                <button
                  key={v.label}
                  type="button"
                  onClick={() => frameCamera(v.az, v.el)}
                  className="rounded px-2 py-1 text-[11px] font-medium text-[#E6DDD0] hover:bg-[#2C2721] cursor-pointer"
                >
                  {v.label}
                </button>
              ))}
              <span className="mx-0.5 h-4 w-px bg-[#3B352D]" />
              <button
                type="button"
                onClick={() => setTurntable((t) => !t)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  turntable ? "bg-[#D9A75C] text-[#14110E]" : "text-[#E6DDD0] hover:bg-[#2C2721]"
                }`}
              >
                <RotateCw className="size-3" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setWireframe((w) => !w)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  wireframe ? "bg-[#D9A75C] text-[#14110E]" : "text-[#E6DDD0] hover:bg-[#2C2721]"
                }`}
              >
                <Box className="size-3" />
                Wire
              </button>
              {(analysis?.boneNames.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSkeleton((s) => !s)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    showSkeleton ? "bg-[#D9A75C] text-[#14110E]" : "text-[#E6DDD0] hover:bg-[#2C2721]"
                  }`}
                >
                  <Skull className="size-3" />
                  Skeleton
                </button>
              )}
            </div>

            {/* Lighting + Explode */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-lg border border-[#3B352D] bg-[#181614]/85 px-2.5 py-1 backdrop-blur-sm">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C7B194]">
                <Sun className="size-3 text-[#D9A75C]" />
                <select
                  aria-label="Lighting mode"
                  value={lightingMode}
                  onChange={(e) => setLightingMode(e.target.value as LightingPresetId)}
                  className="rounded border border-[#3B352D] bg-[#121110] px-1.5 py-0.5 text-[11px] text-[#F4EFE6]"
                >
                  {Object.entries(LIGHTING_PRESETS).map(([id, cfg]) => (
                    <option key={id} value={id}>
                      {cfg.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C7B194]">
                <Layers className="size-3 text-[#D9A75C]" />
                Explode
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explode01}
                  onChange={(e) => setExplode01(Number(e.target.value))}
                  className="w-20 accent-[#D9A75C]"
                />
              </label>
            </div>
          </div>

          {/* Floating Active Segment Bar (click mesh on canvas to edit) */}
          {selectedPart && (
            <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#D9A75C]/60 bg-[#181614]/92 px-3 py-2 shadow-xl backdrop-blur-sm">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#D9A75C]">
                  Active Segment
                </div>
                <div className="text-xs font-semibold text-white">
                  {selectedPart.name}{" "}
                  <span className="font-mono text-[10px] text-[#B7AEA0]">
                    ({selectedPart.triangles.toLocaleString()} tris)
                  </span>
                </div>
              </div>

              {selectedPart.currentColorHex && (
                <label className="inline-flex items-center gap-1.5 rounded border border-[#3B352D] bg-[#121110] px-2 py-1 text-[11px]">
                  <span>Color</span>
                  <input
                    type="color"
                    value={selectedPart.currentColorHex}
                    onChange={(e) => {
                      setPartColor(selectedPart, e.target.value);
                      setPartRev((n) => n + 1);
                    }}
                    className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              )}

              {selectedPart.originalColorHex &&
                selectedPart.currentColorHex !== selectedPart.originalColorHex && (
                  <button
                    type="button"
                    onClick={() => {
                      restorePartColor(selectedPart);
                      setPartRev((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-[#3B352D] px-2 py-1 text-[11px] hover:bg-[#2C2721] cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    Restore
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  selectedPart.visible = !selectedPart.visible;
                  selectedPart.mesh.visible = selectedPart.visible;
                  setPartRev((n) => n + 1);
                }}
                className="inline-flex items-center gap-1 rounded border border-[#3B352D] px-2 py-1 text-[11px] hover:bg-[#2C2721] cursor-pointer"
              >
                {selectedPart.visible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                {selectedPart.visible ? "Hide" : "Show"}
              </button>

              <button
                type="button"
                aria-label="Clear selected part"
                onClick={() => setSelectedPartId(null)}
                className="rounded p-1 text-[#B7AEA0] hover:bg-[#2C2721] hover:text-white cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* Bottom-right hint */}
          <div className="pointer-events-none absolute bottom-3 right-3 hidden rounded-md bg-black/55 px-2.5 py-1 text-[11px] text-[#C7B194] sm:block">
            Click part to inspect · Drag to orbit · Drop `.glb` / `.gltf` here to preview offline
          </div>

          {/* Loading / Error / Drop Overlays */}
          {loading && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-semibold text-[#F4EFE6]">
              Loading 3D character…
            </div>
          )}
          {loadError && (
            <div className="absolute inset-x-4 bottom-14 rounded-lg border border-red-500/50 bg-red-950/90 px-3 py-2 text-xs text-red-100">
              {loadError}
            </div>
          )}
          {draggingFile && (
            <div className="pointer-events-none absolute inset-3 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D9A75C] bg-[#181614]/85 text-[#F4EFE6]">
              <Upload className="size-8 text-[#D9A75C]" />
              <span className="text-sm font-semibold">Drop `.glb`, `.gltf`, or `.png`/`.webp`/`.jpg` image to inspect</span>
              <span className="text-xs text-[#B7AEA0]">Runs 100% offline in your browser</span>
            </div>
          )}
        </div>

        {/* Loaded Image Comparison Pane */}
        {loadedImageUrl && (
          <div className="flex min-h-[300px] w-full flex-col border-t border-[#2E2B26] bg-[#121110] lg:w-[44%] lg:border-l lg:border-t-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2B26] bg-[#181614] px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <ImageIcon className="size-3.5 shrink-0 text-[#D9A75C]" />
                <span className="truncate text-xs font-semibold text-[#F4EFE6]">
                  {loadedImageLabel || "Loaded Reference Plate"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="rounded border border-[#443C30] bg-[#211D18] px-2 py-0.5 text-[11px] text-[#E6DDD0] hover:border-[#D9A75C] cursor-pointer"
                >
                  Swap File…
                </button>
                <a
                  href={loadedImageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded border border-[#443C30] bg-[#211D18] px-2 py-0.5 text-[11px] text-[#D9A75C] hover:border-[#D9A75C]"
                >
                  Full Size
                </a>
                <button
                  type="button"
                  aria-label="Close loaded image"
                  onClick={() => setInspectorImage(null)}
                  className="rounded border border-[#443C30] bg-[#211D18] p-1 text-[#C7B194] hover:text-white cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </div>
            </div>
            {CAST_BIBLE_IMAGE_PRESETS[selectedId] && (
              <div className="flex flex-wrap gap-1 border-b border-[#2E2B26] bg-[#151311] px-2.5 py-1.5">
                {CAST_BIBLE_IMAGE_PRESETS[selectedId]!.map((preset) => {
                  const active = loadedImageUrl === preset.url;
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setInspectorImage(preset.url, preset.label)}
                      className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                        active
                          ? "bg-[#D9A75C] text-[#14110E]"
                          : "border border-[#2E2B26] bg-[#1C1916] text-[#C7B194] hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
              <img
                src={loadedImageUrl}
                alt={loadedImageLabel || "Inspector reference plate"}
                className="max-h-full max-w-full rounded-lg border border-[#2E2B26] object-contain shadow-lg"
              />
            </div>
          </div>
        )}

        {/* Right Panel: Component Editor */}
        <aside className="flex w-full shrink-0 flex-col border-t border-[#2E2B26] bg-[#181614] lg:w-[370px] lg:border-l lg:border-t-0">
          <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* Header + Stats */}
            <section className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D9A75C]">
                    Component Editor
                  </div>
                  <h1 className="m-0 text-base font-bold text-[#F4EFE6]">
                    {sourceMode === "local"
                      ? localFileLabel || "Local Model"
                      : castEntry?.displayName ?? proceduralEntry?.label ?? selectedId}
                  </h1>
                  <p className="m-0 text-xs text-[#B7AEA0]">
                    {sourceMode === "local"
                      ? "Loaded from local disk"
                      : sourceMode === "procedural"
                        ? proceduralEntry?.sourcePath
                        : castEntry?.role}
                  </p>
                </div>
                {sourceMode !== "local" && castEntry?.bibleAudit?.bibleHeroUrl && (
                  <button
                    type="button"
                    onClick={() => setShowRefCard((v) => !v)}
                    className="shrink-0 rounded border border-[#443C30] bg-[#121110] px-2 py-1 text-[11px] font-medium text-[#E6DDD0] hover:border-[#D9A75C] cursor-pointer"
                  >
                    {showRefCard ? "Hide Ref" : "Bible Ref"}
                  </button>
                )}
              </div>

              {showRefCard && castEntry?.bibleAudit?.bibleHeroUrl && (
                <div className="rounded-lg border border-[#3B352D] bg-[#121110] p-2">
                  <img
                    src={castEntry.bibleAudit.bibleHeroUrl}
                    alt={`${castEntry.displayName} Bible Hero reference`}
                    className="mx-auto max-h-44 object-contain"
                  />
                  {(selectedId === "thrum" || selectedId === "click" || selectedId === "clank" || selectedId === "chip" || selectedId === "tally" || selectedId === "deck" || selectedId === "watt") && (
                    <a href={`/rehearsal/cast/${selectedId}/acting/material-study.jpg`} target="_blank" rel="noreferrer"
                      className="mt-2 block text-center text-xs text-[#D9A75C]">Open the full-size Flow material study</a>
                  )}
                </div>
              )}

              {analysis && (
                <div className="grid grid-cols-5 gap-1.5 text-center font-mono">
                  <div className="rounded-md border border-[#2E2B26] bg-[#121110] px-1.5 py-1.5">
                    <div className="text-xs font-bold text-[#D9A75C]">
                      {`${analysis.boundsSize.y.toFixed(2)}m`}
                    </div>
                    <div className="text-[10px] text-[#9E9588]">
                      {`${castEntry?.heightDu ?? proceduralEntry?.heightDu ?? Math.round(analysis.boundsSize.y * 100)} DU`}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#2E2B26] bg-[#121110] px-1.5 py-1.5">
                    <div className="text-xs font-bold text-[#F4EFE6]">{analysis.parts.length}</div>
                    <div className="text-[10px] text-[#9E9588]">Meshes</div>
                  </div>
                  <div className="rounded-md border border-[#2E2B26] bg-[#121110] px-1.5 py-1.5">
                    <div className="text-xs font-bold text-[#F4EFE6]">
                      {analysis.totalTriangles >= 1000
                        ? `${(analysis.totalTriangles / 1000).toFixed(1)}k`
                        : analysis.totalTriangles}
                    </div>
                    <div className="text-[10px] text-[#9E9588]">Tris</div>
                  </div>
                  <div className="rounded-md border border-[#2E2B26] bg-[#121110] px-1.5 py-1.5">
                    <div className="text-xs font-bold text-[#F4EFE6]">{analysis.boneNames.length || analysis.animatedPivotCount}</div>
                    <div className="text-[10px] text-[#9E9588]">{analysis.boneNames.length || !analysis.animatedPivotCount ? "Joints" : "Pivots"}</div>
                  </div>
                  <div className="rounded-md border border-[#2E2B26] bg-[#121110] px-1.5 py-1.5">
                    <div className="text-xs font-bold text-[#F4EFE6]">{analysis.clipNames.length}</div>
                    <div className="text-[10px] text-[#9E9588]">Clips</div>
                  </div>
                </div>
              )}
            </section>

            {/* Segments / Parts */}
            <section className="space-y-2 border-t border-[#2E2B26] pt-3">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-xs font-bold uppercase tracking-wider text-[#C7B194]">
                  Segments ({parts.length})
                </h2>
                <button
                  type="button"
                  onClick={handleRestoreAllColors}
                  className="text-[11px] text-[#D9A75C] hover:underline cursor-pointer"
                >
                  Restore all colors
                </button>
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                {parts.map((part) => {
                  const isSel = part.id === selectedPartId;
                  return (
                    <div
                      key={part.id}
                      className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs ${
                        isSel
                          ? "border-[#D9A75C] bg-[#26211A]"
                          : "border-[#2E2B26] bg-[#121110] hover:border-[#443C30]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPartId(part.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                      >
                        <span
                          className="size-3 shrink-0 rounded-sm border border-white/20"
                          style={{ backgroundColor: part.currentColorHex ?? "#777777" }}
                        />
                        <span className="truncate font-medium text-[#F4EFE6]">{part.name}</span>
                      </button>
                      <span className="shrink-0 font-mono text-[10px] text-[#9E9588]">
                        {part.triangles >= 1000
                          ? `${(part.triangles / 1000).toFixed(1)}k`
                          : part.triangles}
                      </span>
                      <button
                        type="button"
                        aria-label={part.visible ? `Hide ${part.name}` : `Show ${part.name}`}
                        onClick={() => {
                          part.visible = !part.visible;
                          part.mesh.visible = part.visible;
                          setPartRev((n) => n + 1);
                        }}
                        className="rounded p-0.5 text-[#B7AEA0] hover:text-white cursor-pointer"
                      >
                        {part.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Motion Library */}
            <section className="space-y-2 border-t border-[#2E2B26] pt-3">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-xs font-bold uppercase tracking-wider text-[#C7B194]">
                  Motion Library ({analysis?.clipNames.length ?? 0})
                </h2>
                {(analysis?.clipNames.length ?? 0) > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      className="inline-flex items-center gap-1 rounded border border-[#3B352D] bg-[#121110] px-2 py-0.5 text-[11px] hover:border-[#D9A75C] cursor-pointer"
                    >
                      {playing ? <Pause className="size-3" /> : <Play className="size-3" />}
                      {playing ? "Pause" : "Play"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetClip}
                      className="inline-flex items-center gap-1 rounded border border-[#3B352D] bg-[#121110] px-2 py-0.5 text-[11px] hover:border-[#D9A75C] cursor-pointer"
                    >
                      <Square className="size-3" />
                      Reset
                    </button>
                  </div>
                )}
              </div>

              {(analysis?.clipNames.length ?? 0) === 0 ? (
                <p className="m-0 rounded-md border border-[#2E2B26] bg-[#121110] px-2.5 py-2 text-xs text-[#9E9588]">
                  No embedded animation clips in this source.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis?.clipNames.map((clip) => (
                      <button
                        key={clip}
                        type="button"
                        onClick={() => handleSelectClip(clip)}
                        className={`rounded-md border px-2 py-1 text-xs font-medium cursor-pointer ${
                          activeClip === clip
                            ? "border-[#D9A75C] bg-[#D9A75C] text-[#14110E] font-semibold"
                            : "border-[#3B352D] bg-[#121110] text-[#E6DDD0] hover:border-[#D9A75C]/60"
                        }`}
                      >
                        {clip}
                      </button>
                    ))}
                  </div>
                  {poseStudy && (
                    <div>
                      {selectedId === "thrum" && activeClip === "piano" && (
                        <details className="mb-2">
                          <summary className="cursor-pointer text-xs text-[#E6DDD0]">Play the Google Flow motion reference</summary>
                          <video controls muted playsInline preload="none" className="mx-auto mt-1 max-h-64 rounded-md"
                            aria-label="Thrum playing piano, generated motion reference"
                            src="/rehearsal/cast/thrum/acting/piano-motion.mp4" />
                        </details>
                      )}
                      <p className="mb-1 text-xs text-[#C7B194]">Pose reference · Google Flow still</p>
                      <img src={poseStudy.image} className="w-full rounded-md" alt={activeClip + " acting poses in sequence"} />
                      <div className="mt-1 flex gap-1">
                        {poseStudy.poses.map(([label, time]) => (
                          <button key={label} type="button" className="flex-1 rounded border border-[#443C30] py-1 text-xs"
                            title={`Pause at the ${label.toLowerCase()} pose`}
                            onClick={() => {
                              const stage = threeRef.current?.stage;
                              const action = stage?.actions.get(activeClip);
                              if (!action || !stage?.mixer) return;
                              action.time = time;
                              stage.mixer.update(0);
                              setPlaying(false);
                            }}>{label}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <label className="flex items-center justify-between text-[11px] text-[#B7AEA0]">
                    <span>Playback speed ({animSpeed.toFixed(2)}×)</span>
                    <input
                      type="range"
                      min={0.25}
                      max={2}
                      step={0.05}
                      value={animSpeed}
                      onChange={(e) => setAnimSpeed(Number(e.target.value))}
                      className="w-32 accent-[#D9A75C]"
                    />
                  </label>
                </>
              )}
            </section>

            {/* Export */}
            <section className="space-y-2 border-t border-[#2E2B26] pt-3">
              <h2 className="m-0 text-xs font-bold uppercase tracking-wider text-[#C7B194]">
                Export Asset
              </h2>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Export format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as InspectorExportFormat)}
                  className="h-8 flex-1 rounded-md border border-[#3B352D] bg-[#121110] px-2 text-xs text-[#F4EFE6]"
                >
                  {INSPECTOR_EXPORT_FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!analysis || exporting}
                  onClick={() => void handleExport()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#D9A75C] px-3 text-xs font-bold text-[#14110E] hover:bg-[#e5b76f] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="size-3.5" />
                  {exporting ? "Exporting…" : `Download .${exportFormat.toUpperCase()}`}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9E9588]">
                <span>
                  {INSPECTOR_EXPORT_FORMATS.find((f) => f.id === exportFormat)?.note}
                </span>
                {analysis && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadInspectorManifest(
                        sourceMode === "local" ? localFileLabel || "local" : selectedId,
                        sourceMode,
                        analysis,
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 text-[#C7B194] hover:text-white cursor-pointer"
                  >
                    <FileJson className="size-3" />
                    JSON Manifest
                  </button>
                )}
              </div>
              {exportStatus && (
                <div className="rounded bg-[#121110] px-2 py-1 font-mono text-[11px] text-[#8fe8cf]">
                  {exportStatus}
                </div>
              )}
            </section>
          </div>
        </aside>
      </div>
    </div>
  );
}
