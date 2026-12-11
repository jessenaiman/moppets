import * as THREE from "three";

interface BulbSpec {
  readonly center: readonly [number, number, number];
  readonly radius: number;
  readonly isMarquee: boolean;
}

const MAX_HALOS = 72;
const HALO_DUMMY = new THREE.Object3D();
const HALO_COLOR = new THREE.Color();

const HALO_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aHaloColor;
  attribute float aHaloWeight;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vUv = uv;
    vColor = aHaloColor;

    vec4 worldCenter = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float radius = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));

    vec4 viewCenter = viewMatrix * worldCenter;
    float dist = max(0.15, -viewCenter.z);
    vFade = smoothstep(0.35, 1.25, dist) * aHaloWeight;

    vec4 corner = viewCenter;
    corner.xy += position.xy * radius;
    gl_Position = projectionMatrix * corner;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uGlobalScale;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r2 = dot(d, d);
    if (r2 > 1.0) discard;

    float glow = exp(-r2 * 4.8) * (1.0 - r2);
    gl_FragColor = vec4(vColor * (glow * vFade * uGlobalScale), 1.0);
  }
`;

/**
 * Pooled soft additive optical halo billboards for 3D studio lamp bulbs & Fresnel lenses
 * (`moppet-choir-e9b.69`). Rebuilds cleanly from cached room bulb specs without GC.
 */
export class StudioLampHalos {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly colorAttr: THREE.InstancedBufferAttribute;
  private readonly weightAttr: THREE.InstancedBufferAttribute;
  private readonly specs: BulbSpec[] = [];

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uGlobalScale: { value: 1.0 },
      },
      vertexShader: HALO_VERTEX_SHADER,
      fragmentShader: HALO_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_HALOS);
    this.mesh.name = "VFX_StudioLampHalos";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.count = 0;
    this.mesh.userData.s404NoAO = true;

    const colors = new Float32Array(MAX_HALOS * 3);
    const weights = new Float32Array(MAX_HALOS);
    this.colorAttr = new THREE.InstancedBufferAttribute(colors, 3);
    this.weightAttr = new THREE.InstancedBufferAttribute(weights, 1);
    geo.setAttribute("aHaloColor", this.colorAttr);
    geo.setAttribute("aHaloWeight", this.weightAttr);
  }

  rebuildFromRoomRoot(roomRoot: THREE.Object3D): void {
    this.specs.length = 0;
    roomRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      const bulbs = mesh.userData.s404Bulbs as readonly BulbSpec[] | undefined;
      if (!bulbs) return;
      for (const b of bulbs) {
        if (this.specs.length < MAX_HALOS) {
          this.specs.push(b);
        }
      }
    });

    for (let i = 0; i < this.specs.length; i++) {
      const spec = this.specs[i]!;
      HALO_DUMMY.position.set(spec.center[0], spec.center[1], spec.center[2]);
      HALO_DUMMY.rotation.set(0, 0, 0);
      HALO_DUMMY.scale.setScalar(spec.radius * (spec.isMarquee ? 2.6 : 3.2));
      HALO_DUMMY.updateMatrix();
      this.mesh.setMatrixAt(i, HALO_DUMMY.matrix);

      if (spec.isMarquee) {
        HALO_COLOR.setRGB(1.0, 0.72, 0.34);
        this.weightAttr.setX(i, 0.18);
      } else {
        HALO_COLOR.setRGB(1.0, 0.56, 0.16);
        this.weightAttr.setX(i, 0.24);
      }
      this.colorAttr.setXYZ(i, HALO_COLOR.r, HALO_COLOR.g, HALO_COLOR.b);
    }

    this.mesh.count = this.specs.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.weightAttr.needsUpdate = true;
  }

  setIntensityScale(scale: number): void {
    this.mesh.material.uniforms.uGlobalScale.value = Math.max(0, scale);
    this.mesh.visible = scale > 0.02 && this.specs.length > 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const SHARED_DUST_TEX: { value: THREE.CanvasTexture | null } = { value: null };
const SHARED_THRESHOLD_MAT: { value: THREE.MeshStandardMaterial | null } = { value: null };
const SHARED_BULB_CORE_UNIFORM = { value: 1.0 };
const SHARED_STUDIO_TIME = { value: 0.0 };

export function setStudioMaterialTime(elapsedSec: number): void {
  SHARED_STUDIO_TIME.value = elapsedSec % 3600;
}

function getBoothDustTexture(): THREE.CanvasTexture {
  if (SHARED_DUST_TEX.value) return SHARED_DUST_TEX.value;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Base clean wiped viewing glass (low roughness/dust = 22/255).
  ctx.fillStyle = "rgb(24,24,24)";
  ctx.fillRect(0, 0, size, size);

  // Dust & oil smudge gradient heavier around frame edges and lower sill.
  const rad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.46,
    size * 0.18,
    size * 0.5,
    size * 0.5,
    size * 0.68,
  );
  rad.addColorStop(0.0, "rgba(255,255,255,0.02)");
  rad.addColorStop(0.55, "rgba(255,255,255,0.14)");
  rad.addColorStop(0.84, "rgba(255,255,255,0.58)");
  rad.addColorStop(1.0, "rgba(255,255,255,0.88)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Bottom windowsill settling dust.
  const sill = ctx.createLinearGradient(0, size * 0.72, 0, size);
  sill.addColorStop(0, "rgba(255,255,255,0)");
  sill.addColorStop(1, "rgba(255,255,255,0.55)");
  ctx.fillStyle = sill;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  // Subtle circular rag-wipe streak arcs + deterministic micro-specks.
  let seed = 40479;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  for (let i = 0; i < 24; i++) {
    ctx.lineWidth = 1.5 + rand() * 5.0;
    ctx.beginPath();
    const cx = size * (0.28 + rand() * 0.44);
    const cy = size * (0.28 + rand() * 0.44);
    const r = 18 + rand() * 56;
    const a0 = rand() * Math.PI * 2;
    ctx.arc(cx, cy, r, a0, a0 + 0.7 + rand() * 1.4);
    ctx.stroke();
  }

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const edgeBias = Math.max(Math.abs(x / size - 0.5), Math.abs(y / size - 0.5)) * 2;
    const a = (0.04 + edgeBias * 0.24) * rand();
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    const s = 1 + rand() * 1.8;
    ctx.fillRect(x, y, s, s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  SHARED_DUST_TEX.value = tex;
  return tex;
}

function getZ06ThresholdBrassMaterial(): THREE.MeshStandardMaterial {
  if (SHARED_THRESHOLD_MAT.value) return SHARED_THRESHOLD_MAT.value;
  const mat = new THREE.MeshStandardMaterial({
    name: "S404_Z06_ThresholdBrass",
    color: new THREE.Color(0x6e5430),
    roughness: 0.46,
    metalness: 0.72,
    envMapIntensity: 0.55,
  });
  SHARED_THRESHOLD_MAT.value = mat;
  return mat;
}

const WORLD_POS_TMP = new THREE.Vector3();
const TRI_A = new THREE.Vector3();
const TRI_B = new THREE.Vector3();
const TRI_C = new THREE.Vector3();

/**
 * Surgically separate the flat glowing floor doorway threshold bar from Z-06's
 * `Merged_Mat_MarqueeCream` (y ~ -0.408, z ~ 21.85) into a non-emissive warm brass plate.
 */
function splitZ06DoorThreshold(mesh: THREE.Mesh): void {
  if (mesh.userData.s404ThresholdFixed) return;
  mesh.userData.s404ThresholdFixed = true;

  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr) return;

  mesh.updateMatrixWorld(true);
  const work = geo.index ? geo.toNonIndexed() : geo;
  const p = work.attributes.position;
  const n = work.attributes.normal;
  const u = work.attributes.uv;
  const triCount = Math.floor(p.count / 3);

  const thresholdVerts: number[] = [];
  const thresholdNorms: number[] = [];
  const thresholdUvs: number[] = [];

  const keepVerts: number[] = [];
  const keepNorms: number[] = [];
  const keepUvs: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    TRI_A.fromBufferAttribute(p, i0).applyMatrix4(mesh.matrixWorld);
    TRI_B.fromBufferAttribute(p, i0 + 1).applyMatrix4(mesh.matrixWorld);
    TRI_C.fromBufferAttribute(p, i0 + 2).applyMatrix4(mesh.matrixWorld);
    const cy = (TRI_A.y + TRI_B.y + TRI_C.y) / 3;
    const cz = (TRI_A.z + TRI_B.z + TRI_C.z) / 3;

    const isDoorThreshold = cy < 0.25 && cz > 20.5 && cz < 23.2;
    const dstV = isDoorThreshold ? thresholdVerts : keepVerts;
    const dstN = isDoorThreshold ? thresholdNorms : keepNorms;
    const dstU = isDoorThreshold ? thresholdUvs : keepUvs;

    for (let k = 0; k < 3; k++) {
      const idx = i0 + k;
      dstV.push(p.getX(idx), p.getY(idx), p.getZ(idx));
      if (n) dstN.push(n.getX(idx), n.getY(idx), n.getZ(idx));
      if (u) dstU.push(u.getX(idx), u.getY(idx));
    }
  }

  if (work !== geo) work.dispose();
  if (thresholdVerts.length === 0 || keepVerts.length === 0) return;

  const makeGeo = (verts: number[], norms: number[], uvs: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    if (norms.length === verts.length) {
      g.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
    } else {
      g.computeVertexNormals();
    }
    if (uvs.length > 0) {
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };

  const keepGeo = makeGeo(keepVerts, keepNorms, keepUvs);
  const plateGeo = makeGeo(thresholdVerts, thresholdNorms, thresholdUvs);

  mesh.geometry.dispose();
  mesh.geometry = keepGeo;

  const plateMesh = new THREE.Mesh(plateGeo, getZ06ThresholdBrassMaterial());
  plateMesh.name = "ThresholdPlate_Z06_Brass";
  plateMesh.receiveShadow = true;
  plateMesh.castShadow = false;
  plateMesh.userData.s404ThresholdFixed = true;
  mesh.parent?.add(plateMesh);
}

/**
 * Extract compact 3D studio bulb/sconce/Fresnel lens components from merged emissive room geometry
 * so each bulb gets a centered optical halo without flagging broad flat sign/CRT quads.
 */
function scanBulbsOnMesh(mesh: THREE.Mesh, isMarquee: boolean): void {
  if (mesh.userData.s404Bulbs) return;
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr) {
    mesh.userData.s404Bulbs = [];
    return;
  }

  mesh.updateMatrixWorld(true);
  const count = posAttr.count;
  const idxAttr = geo.index;
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(count / 3);

  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root]!;
    let cur = x;
    while (cur !== root) {
      const next = parent[cur]!;
      parent[cur] = root;
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const posBuckets = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 1500)}_${Math.round(posAttr.getY(i) * 1500)}_${Math.round(posAttr.getZ(i) * 1500)}`;
    const first = posBuckets.get(key);
    if (first !== undefined) union(i, first);
    else posBuckets.set(key, i);
  }

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    union(i0, i1);
    union(i1, i2);
  }

  interface CompBounds {
    verts: number;
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
  }

  const comps = new Map<number, CompBounds>();
  for (let i = 0; i < count; i++) {
    const r = find(i);
    WORLD_POS_TMP.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
    let b = comps.get(r);
    if (!b) {
      b = {
        verts: 0,
        minX: WORLD_POS_TMP.x,
        minY: WORLD_POS_TMP.y,
        minZ: WORLD_POS_TMP.z,
        maxX: WORLD_POS_TMP.x,
        maxY: WORLD_POS_TMP.y,
        maxZ: WORLD_POS_TMP.z,
      };
      comps.set(r, b);
    }
    b.verts++;
    b.minX = Math.min(b.minX, WORLD_POS_TMP.x);
    b.minY = Math.min(b.minY, WORLD_POS_TMP.y);
    b.minZ = Math.min(b.minZ, WORLD_POS_TMP.z);
    b.maxX = Math.max(b.maxX, WORLD_POS_TMP.x);
    b.maxY = Math.max(b.maxY, WORLD_POS_TMP.y);
    b.maxZ = Math.max(b.maxZ, WORLD_POS_TMP.z);
  }

  const bulbs: BulbSpec[] = [];
  for (const b of comps.values()) {
    if (b.verts < 16) continue;
    const sx = b.maxX - b.minX;
    const sy = b.maxY - b.minY;
    const sz = b.maxZ - b.minZ;
    const maxExt = Math.max(sx, sy, sz);
    const minExt = Math.min(sx, sy, sz);
    const cy = (b.minY + b.maxY) * 0.5;
    if (isMarquee && cy < 0.5) continue;
    if (maxExt >= 0.04 && maxExt <= 0.56 && minExt >= 0.028) {
      bulbs.push({
        center: [(b.minX + b.maxX) * 0.5, cy, (b.minZ + b.maxZ) * 0.5],
        radius: Math.max(0.055, Math.min(0.24, maxExt * 0.6)),
        isMarquee,
      });
    }
  }

  mesh.userData.s404Bulbs = bulbs;
}

function patchStudioBulbMaterial(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.s404BulbPatched) return;
  mat.userData.s404BulbPatched = true;
  mat.color.setHex(0xd97b24);
  mat.emissive.setHex(0xff8a22);
  mat.roughness = 0.24;
  mat.metalness = 0.08;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBulbCoreActive = SHARED_BULB_CORE_UNIFORM;
    shader.uniforms.uStudioTime = SHARED_STUDIO_TIME;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vS404BulbWorldPos;\nvarying vec2 vS404BulbUv;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vS404BulbWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_UV
          vS404BulbUv = uv;
        #else
          vS404BulbUv = vec2(0.5);
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uBulbCoreActive;\nuniform float uStudioTime;\nvarying vec3 vS404BulbWorldPos;\nvarying vec2 vS404BulbUv;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float s404Ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
        float s404Curv = clamp(fwidth(s404Ndv) * 20.0, 0.0, 1.0);
        float s404Core = smoothstep(0.62, 0.98, s404Ndv) * s404Curv;
        float s404Glass = mix(0.24, 0.86, pow(s404Ndv, 1.2));
        float s404Rim = pow(1.0 - s404Ndv, 2.8) * s404Curv * (0.15 + 0.85 * uBulbCoreActive);
        vec3 s404Filament = vec3(1.0, 0.86, 0.52) * (2.25 * s404Core * uBulbCoreActive);

        // Flat emitter panels / uncovered Z-03 amber screens get recessed bezel + scanlines + subtle waveform.
        float slatCoord = vS404BulbWorldPos.y * 46.0;
        float slatFw = fwidth(slatCoord);
        float slatKeep = 1.0 - smoothstep(0.25, 0.55, slatFw);
        float slat = mix(0.82, 0.64 + 0.36 * sin(slatCoord * 6.2831853), slatKeep);
        vec2 panelEdge = abs(vS404BulbUv - 0.5) * 2.0;
        float bezelVig = 1.0 - smoothstep(0.62, 1.02, max(panelEdge.x, panelEdge.y)) * 0.70;
        float traceTarget = 0.5 + 0.24 * sin(vS404BulbUv.x * 16.0 + uStudioTime * 2.4 + vS404BulbWorldPos.x);
        float traceLine = smoothstep(0.11, 0.015, abs(vS404BulbUv.y - traceTarget));
        vec3 s404FlatPanel = totalEmissiveRadiance * (0.24 + 0.42 * traceLine) * slat * bezelVig * vec3(1.0, 0.68, 0.28);

        vec3 s404AmberBulb = totalEmissiveRadiance * s404Glass * vec3(1.0, 0.70, 0.32) + s404Filament + vec3(0.20, 0.11, 0.04) * s404Rim;
        totalEmissiveRadiance = mix(s404FlatPanel, s404AmberBulb, s404Curv);`,
      );
  };
  mat.customProgramCacheKey = () => "s404-studio-bulb-v3";
  mat.needsUpdate = true;
}

function patchFlatEmitterPanel(
  mat: THREE.MeshStandardMaterial,
  tintHex: number,
  mode: "generic" | "smpte" | "tekgreen" = "generic",
): void {
  if (mat.userData.s404PanelPatched) return;
  mat.userData.s404PanelPatched = true;
  mat.color.setHex(tintHex);
  mat.roughness = 0.38;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uStudioTime = SHARED_STUDIO_TIME;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vS404PanPos;\nvarying vec2 vS404PanUv;`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vS404PanPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_UV
          vS404PanUv = uv;
        #else
          vS404PanUv = vec2(0.5);
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uStudioTime;\nvarying vec3 vS404PanPos;\nvarying vec2 vS404PanUv;`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float scanCoord = vS404PanPos.y * 56.0;
        float scanFw = fwidth(scanCoord);
        float scanKeep = 1.0 - smoothstep(0.25, 0.55, scanFw);
        float scan = mix(0.84, 0.68 + 0.32 * sin(scanCoord * 6.2831853), scanKeep);
        vec2 edge = abs(vS404PanUv - 0.5) * 2.0;
        float vig = 1.0 - smoothstep(0.55, 1.02, max(edge.x, edge.y)) * 0.58;
        // Suppress bright floor bleed near Z-05 -> Z-06 doorway sill (z > 20.0, y < 0.0).
        float doorKill = (vS404PanPos.z > 20.0 && vS404PanPos.y < 0.1) ? 0.12 : 1.0;
        ${
          mode === "smpte"
            ? `
        // Procedural 7-bar SMPTE calibration pattern on uncovered SMPTE CRT monitors (replaces flat blue slab).
        float barCoord = fract((vS404PanPos.x + 5.0) * 2.15);
        vec3 smpteCol = barCoord < 0.143 ? vec3(0.58, 0.58, 0.58)
          : barCoord < 0.286 ? vec3(0.68, 0.56, 0.12)
          : barCoord < 0.429 ? vec3(0.12, 0.58, 0.64)
          : barCoord < 0.571 ? vec3(0.14, 0.62, 0.22)
          : barCoord < 0.714 ? vec3(0.58, 0.16, 0.54)
          : barCoord < 0.857 ? vec3(0.62, 0.14, 0.14)
          : vec3(0.14, 0.24, 0.66);
        float lowerBand = step(0.28, fract(vS404PanPos.y * 2.4));
        totalEmissiveRadiance = mix(vec3(0.08, 0.11, 0.16), smpteCol, lowerBand) * (0.48 * scan * vig);`
            : mode === "tekgreen"
              ? `
        float waveCoord = fract((vS404PanPos.x + 6.0) * 1.9);
        float waveY = fract((vS404PanPos.y + 1.0) * 2.2);
        float trace = smoothstep(0.12, 0.015, abs(waveY - (0.5 + 0.22 * sin(waveCoord * 12.566 + uStudioTime * 2.8 + vS404PanPos.x))));
        float grid = step(0.94, fract(waveCoord * 6.0)) + step(0.94, fract(waveY * 6.0));
        totalEmissiveRadiance = (vec3(0.05, 0.20, 0.12) + vec3(0.22, 0.95, 0.48) * trace + vec3(0.08, 0.35, 0.18) * min(1.0, grid)) * (0.68 * scan * vig);`
              : `totalEmissiveRadiance *= scan * vig * doorKill;`
        }`,
      );
  };
  mat.customProgramCacheKey = () => `s404-flat-emitter-${mode}-${tintHex.toString(16)}`;
  mat.needsUpdate = true;
}

function upgradeDustyBoothGlass(mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): void {
  mesh.renderOrder = 4;
  mesh.userData.s404NoAO = true;
  if (mat.userData.s404GlassUpgraded) return;
  mat.userData.s404GlassUpgraded = true;

  const dustTex = getBoothDustTexture();
  mat.color.setHex(0xcbe4ec);
  mat.roughness = 0.22;
  mat.metalness = 0.08;
  mat.roughnessMap = dustTex;
  mat.transparent = true;
  mat.opacity = 1.0;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  mat.envMapIntensity = 1.25;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDustTex = { value: dustTex };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vS404GlassUv;
        varying vec3 vS404GlassWorldPos;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vS404GlassUv = uv;
        vS404GlassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uDustTex;
        varying vec2 vS404GlassUv;
        varying vec3 vS404GlassWorldPos;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float s404DustSample = texture2D(uDustTex, vS404GlassUv).r;
        roughnessFactor = clamp(mix(0.06, 0.48, s404DustSample), 0.05, 0.65);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float s404WaveA = sin(vS404GlassWorldPos.z * 3.4 + vS404GlassWorldPos.y * 1.9);
        float s404WaveB = cos(vS404GlassWorldPos.y * 4.7 - vS404GlassWorldPos.z * 2.1);
        normal = normalize(normal + vec3(s404WaveA, s404WaveB, 0.0) * 0.022);`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float s404GlassNdv = abs(dot(normalize(normal), normalize(vViewPosition)));
        float s404Fresnel = pow(1.0 - s404GlassNdv, 3.3);
        float s404Dust = texture2D(uDustTex, vS404GlassUv).r;
        vec3 s404WarmBounce = vec3(1.0, 0.73, 0.44) * (0.28 * s404Fresnel + 0.09 * s404Dust);
        vec3 s404CoolCyan = vec3(0.58, 0.82, 0.90) * (0.14 * s404Fresnel);
        outgoingLight += s404WarmBounce + s404CoolCyan;
        diffuseColor.a = clamp(0.045 + s404Dust * 0.14 + s404Fresnel * 0.30, 0.045, 0.38);
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => "s404-dusty-booth-glass-v1";
  mat.needsUpdate = true;
}

function upgradeSteelRackDecks(mat: THREE.MeshStandardMaterial): void {
  if (mat.userData.s404DeckUpgraded) return;
  mat.userData.s404DeckUpgraded = true;

  // Lift void-black metallic trap into readable 1979 theatre steel & stage timber-slate decks.
  mat.color.setHex(0x6d7782);
  mat.metalness = 0.26;
  mat.roughness = 0.64;
  mat.envMapIntensity = 0.58;

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vS404RackWorldPos;
        varying vec3 vS404RackWorldNormal;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vS404RackWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vS404RackWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vS404RackWorldPos;
        varying vec3 vS404RackWorldNormal;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float s404UpFace = smoothstep(0.68, 0.92, vS404RackWorldNormal.y);
        if (s404UpFace > 0.01) {
          float plankBand = fract(vS404RackWorldPos.z * 3.4);
          float plankSeam = smoothstep(0.0, 0.045, plankBand) * smoothstep(1.0, 0.955, plankBand);
          float grain = 0.90 + 0.10 * sin(vS404RackWorldPos.x * 19.0 + sin(vS404RackWorldPos.z * 2.7) * 2.5);
          vec3 stageBoardTint = vec3(0.24, 0.17, 0.12) * grain * mix(0.65, 1.0, plankSeam);
          diffuseColor.rgb = mix(diffuseColor.rgb, stageBoardTint, s404UpFace * 0.72);
        } else if (vS404RackWorldPos.y > -0.15 && vS404RackWorldPos.y < 1.1) {
          // Subtle warm skirt patina on floor-level stairwell curbs beside Hertz's cart.
          float skirtGrad = 1.0 - smoothstep(0.0, 0.95, vS404RackWorldPos.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.18, 0.14), skirtGrad * 0.42);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "s404-steel-deck-skirt-v1";
  mat.needsUpdate = true;
}

/**
 * Idempotently upgrade room materials & extract studio bulb positions across streamed GLBs
 * (`moppet-choir-e9b.69`): Z-06 threshold fix, Z-02/Z-04 warm bulb filament/glass shader,
 * Z-02 dusty refractive glass, and Z-04/Z-07/Z-10 cohesive stage floorboard/skirt decks.
 */
export function syncStudioRoomMaterials(
  roomRoot: THREE.Object3D,
  lensTarget: number,
  sockScale: number,
  halos: StudioLampHalos,
): void {
  SHARED_BULB_CORE_UNIFORM.value = lensTarget > 0.05 ? 1.0 : 0.0;

  roomRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;

      if (m.name === "S404_AmberGlow") {
        patchStudioBulbMaterial(m);
        m.emissiveIntensity = lensTarget > 0.05 ? Math.min(1.28, lensTarget * 0.38) : 0.0;
        scanBulbsOnMesh(mesh, false);
      } else if (m.name === "Mat_MarqueeCream") {
        splitZ06DoorThreshold(mesh);
        patchFlatEmitterPanel(m, 0xd8bc86);
        m.emissive.setHex(0xf2aa4c);
        m.emissiveIntensity = 0.44 * sockScale;
        scanBulbsOnMesh(mesh, true);
      } else if (m.name === "Mat_PosterPaper") {
        m.emissiveIntensity = 0.24 * sockScale;
      } else if (m.name === "Mat_AisleGlow") {
        patchFlatEmitterPanel(m, 0xd99a3e);
        m.emissive.setHex(0xeba038);
        m.emissiveIntensity = 0.38 * sockScale;
      } else if (m.name === "S404_SMPTEGlow") {
        patchFlatEmitterPanel(m, 0x3b788a, "smpte");
        m.emissiveIntensity = 0.42 * sockScale;
      } else if (m.name === "S404_TekGreen") {
        patchFlatEmitterPanel(m, 0x1e8f48, "tekgreen");
        m.emissiveIntensity = 0.58 * sockScale;
      } else if (m.name === "S404_OnAirRed") {
        patchFlatEmitterPanel(m, 0x9c201e);
        m.emissiveIntensity = 0.68 * sockScale;
      } else if (m.name === "S404_BankerGreen") {
        patchFlatEmitterPanel(m, 0x1b6e35);
        m.emissiveIntensity = 0.56 * sockScale;
      } else if (m.name.endsWith("SetDressingAtlas")) {
        m.roughness = 0.9;
        m.envMapIntensity = 0.22;
        if ("specularIntensity" in m) {
          (m as THREE.MeshPhysicalMaterial).specularIntensity = 0.14;
        }
      } else if (m.name === "Mat_glassCyan") {
        upgradeDustyBoothGlass(mesh, m);
      } else if (m.name === "Mat_steelRack") {
        upgradeSteelRackDecks(m);
      } else if (m.name === "Mat_AudWall") {
        m.roughness = 0.9;
        m.envMapIntensity = 0.42;
      } else if (m.name === "Mat_StageDeck" || m.name === "Mat_TimberFloor") {
        m.envMapIntensity = 0.4;
      }
    }
  });

  halos.rebuildFromRoomRoot(roomRoot);
  halos.setIntensityScale(lensTarget > 0.05 ? Math.min(1.1, lensTarget / 3.2) : 0.0);
}

export function disposeSharedStudioMaterialAssets(): void {
  SHARED_DUST_TEX.value?.dispose();
  SHARED_DUST_TEX.value = null;
  SHARED_THRESHOLD_MAT.value?.dispose();
  SHARED_THRESHOLD_MAT.value = null;
}
