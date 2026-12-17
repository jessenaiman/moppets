import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

const CONTACT_AO_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CONTACT_AO_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uProjInv;
  uniform float uProj00;
  uniform float uAspect;
  uniform vec2 uTexel;
  uniform float uRadiusM;
  uniform float uStrength;

  varying vec2 vUv;

  vec3 getViewPos(vec2 uv) {
    float d = texture2D(tDepth, clamp(uv, 0.0, 1.0)).r;
    vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 view = uProjInv * clip;
    return view.xyz / max(view.w, 1e-5);
  }

  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  void main() {
    float centerDepth = texture2D(tDepth, vUv).r;
    if (centerDepth >= 0.9999) {
      gl_FragColor = vec4(1.0);
      return;
    }

    vec3 p = getViewPos(vUv);
    float viewDist = -p.z;
    if (viewDist <= 0.05 || viewDist >= 26.0) {
      gl_FragColor = vec4(1.0);
      return;
    }

    // Reconstruct geometric normal from smaller-difference depth neighbors (zero silhouette halos).
    vec3 dL = p - getViewPos(vUv - vec2(uTexel.x, 0.0));
    vec3 dR = getViewPos(vUv + vec2(uTexel.x, 0.0)) - p;
    vec3 dD = p - getViewPos(vUv - vec2(0.0, uTexel.y));
    vec3 dU = getViewPos(vUv + vec2(0.0, uTexel.y)) - p;
    vec3 ddx = dot(dL, dL) < dot(dR, dR) ? dL : dR;
    vec3 ddy = dot(dD, dD) < dot(dU, dU) ? dD : dU;
    vec3 N = normalize(cross(ddx, ddy));
    if (dot(N, -p) < 0.0) N = -N;

    float pxScale = uProj00 * 0.5;
    vec2 radiusUv = vec2(uRadiusM * pxScale / viewDist, uRadiusM * pxScale * uAspect / viewDist);
    radiusUv = clamp(radiusUv, uTexel * 2.5, uTexel * 36.0);

    float baseAngle = ign(gl_FragCoord.xy) * 6.2831853;
    float occ = 0.0;
    float weightSum = 0.0;

    for (int dir = 0; dir < 6; dir++) {
      float a = baseAngle + float(dir) * 1.04719755;
      vec2 dir2 = vec2(cos(a), sin(a));
      for (int s = 1; s <= 2; s++) {
        float frac = (float(s) - 0.15) * 0.5;
        vec2 sUv = vUv + dir2 * radiusUv * frac;
        if (sUv.x <= 0.0 || sUv.x >= 1.0 || sUv.y <= 0.0 || sUv.y >= 1.0) continue;

        float sDepth = texture2D(tDepth, sUv).r;
        if (sDepth >= 0.9999) continue;

        vec3 sp = getViewPos(sUv);
        vec3 diff = sp - p;
        float dist = length(diff);
        if (dist < 0.004) continue;

        float distWeight = 1.0 - smoothstep(0.14, uRadiusM, dist);
        // Reject far background jumps across foreground silhouettes.
        float thicknessWeight = smoothstep(0.58, 0.10, abs(diff.z));
        float horizon = max(0.0, dot(N, diff / dist) - 0.10);

        occ += horizon * distWeight * thicknessWeight;
        weightSum += 1.0;
      }
    }

    float rawOcc = weightSum > 0.0 ? (occ / weightSum) : 0.0;
    float farFade = 1.0 - smoothstep(13.0, 25.0, viewDist);
    float ao = clamp(1.0 - rawOcc * uStrength * farFade, 0.18, 1.0);

    gl_FragColor = vec4(ao, ao, ao, 1.0);
  }
`;

const BILATERAL_BLUR_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tAO;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform mat4 uProjInv;

  varying vec2 vUv;

  float getViewZ(vec2 uv) {
    float d = texture2D(tDepth, clamp(uv, 0.0, 1.0)).r;
    if (d >= 0.9999) return -100.0;
    vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 view = uProjInv * clip;
    return view.z / max(view.w, 1e-5);
  }

  void main() {
    float centerAo = texture2D(tAO, vUv).r;
    float centerZ = getViewZ(vUv);
    if (centerZ <= -26.0) {
      gl_FragColor = vec4(1.0);
      return;
    }

    float sum = centerAo * 2.0;
    float wSum = 2.0;

    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        if (x == 0 && y == 0) continue;
        vec2 suv = vUv + vec2(float(x), float(y)) * uTexel;
        float sAo = texture2D(tAO, suv).r;
        float sZ = getViewZ(suv);
        float zDiff = abs(sZ - centerZ);
        float w = exp(-zDiff * 6.5) * ((x == 0 || y == 0) ? 1.2 : 0.85);
        sum += sAo * w;
        wSum += w;
      }
    }

    float denoised = sum / max(wSum, 1e-4);
    gl_FragColor = vec4(denoised, denoised, denoised, 1.0);
  }
`;

const INDIRECT_COMPOSITE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tAO;
  uniform vec3 uAoTint;
  uniform float uIntensity;
  uniform sampler2D tSceneDepth;
  uniform mat4 uProjectionInverse;
  uniform float uFocus;
  uniform float uBlur;
  uniform vec2 uSensor;

  varying vec2 vUv;

  void main() {
    vec4 hdr = texture2D(tDiffuse, vUv);
    float ao = texture2D(tAO, vUv).r;

    // Reuse the AO prepass, keeping the actor and the floor under it in focus.
    // Sample only past the focus plane to keep foreground silhouettes out of the blur.
    if (uBlur > 0.0) {
      float d = texture2D(tSceneDepth, vUv).r;
      vec4 view = uProjectionInverse * vec4(vUv*2.0-1.0, d*2.0-1.0, 1.0);
      float z = -view.z / view.w;
      float coc = smoothstep(0.12, 0.81, 1.0 - uFocus/max(z, 0.01));
      if (coc > 0.025) {
        vec2 radius = uBlur * coc / vec2(uSensor.x/uSensor.y * 720.0,720.0);
        vec3 sum = hdr.rgb;
        float weight = 1.0;
        for(int i=0;i<12;i++) {
          float angle = float(i)*2.39996323;
          vec2 uv = vUv + vec2(cos(angle),sin(angle))*sqrt((float(i)+0.5)/12.0)*radius;
          float tapDepth = texture2D(tSceneDepth,uv).r;
          float w = smoothstep(d-0.002,d-0.00025,tapDepth);
          sum += texture2D(tDiffuse,uv).rgb*w;
          weight += w;
        }
        hdr.rgb = sum / weight;
      }
      vec2 corner = (vUv-0.5)*2.0;
      hdr.rgb *= 1.0-0.28*smoothstep(0.25,1.85,dot(corner,corner));
    }

    float lum = dot(hdr.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Indirect-only protection: bright direct spotlights, highlights, and HDR emissives stay untouched.
    float directGuard = smoothstep(0.14, 0.78, lum);
    float occ = mix(1.0 - ao, 0.0, directGuard * 0.90) * uIntensity;
    vec3 aoMul = mix(vec3(1.0), uAoTint, clamp(occ, 0.0, 0.82));

    gl_FragColor = vec4(hdr.rgb * aoMul, hdr.a);
  }
`;

/**
 * WebGL Half-Res Horizon Contact AO + Bilateral Denoise + Indirect-Only Composite (`moppet-choir-e9b.69`).
 * Zero WebGPU/TSL: uses depth-only prepass + smaller-difference neighbor normals for halo-free
 * contact grounding, far distance fade for zero horizon barcodes, and luminance-guarded indirect modulation.
 */
export class ContactAoPass extends Pass {
  private readonly depthRT: THREE.WebGLRenderTarget;
  private readonly aoRawRT: THREE.WebGLRenderTarget;
  private readonly aoBlurRT: THREE.WebGLRenderTarget;

  private readonly depthOverrideMat: THREE.MeshDepthMaterial;
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;

  private readonly hiddenObjects: THREE.Object3D[] = [];
  private readonly cutoutMeshes: { mesh: THREE.Mesh; prevMat: THREE.Material | THREE.Material[] }[] = [];
  private readonly cutoutDepthMats = new WeakMap<THREE.Texture, THREE.MeshDepthMaterial>();
  private halfWidth: number;
  private halfHeight: number;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    dpr: number,
  ) {
    super();
    this.needsSwap = true;

    const fullW = Math.max(2, Math.floor(width * dpr));
    const fullH = Math.max(2, Math.floor(height * dpr));
    this.halfWidth = Math.max(2, Math.floor(fullW * 0.5));
    this.halfHeight = Math.max(2, Math.floor(fullH * 0.5));

    const depthTex = new THREE.DepthTexture(this.halfWidth, this.halfHeight);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;

    this.depthRT = new THREE.WebGLRenderTarget(this.halfWidth, this.halfHeight, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      depthTexture: depthTex,
    });
    this.depthRT.texture.name = "ContactAoPass.depthColorDummy";

    this.aoRawRT = new THREE.WebGLRenderTarget(this.halfWidth, this.halfHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
    });
    this.aoRawRT.texture.name = "ContactAoPass.aoRaw";

    this.aoBlurRT = new THREE.WebGLRenderTarget(this.halfWidth, this.halfHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
    });
    this.aoBlurRT.texture.name = "ContactAoPass.aoBlur";

    this.depthOverrideMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.BasicDepthPacking,
    });
    this.depthOverrideMat.colorWrite = false;

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: depthTex },
        uProjInv: { value: new THREE.Matrix4() },
        uProj00: { value: 1 },
        uAspect: { value: 1 },
        uTexel: { value: new THREE.Vector2(1 / this.halfWidth, 1 / this.halfHeight) },
        uRadiusM: { value: 0.62 },
        uStrength: { value: 2.85 },
      },
      vertexShader: CONTACT_AO_VERTEX_SHADER,
      fragmentShader: CONTACT_AO_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tAO: { value: this.aoRawRT.texture },
        tDepth: { value: depthTex },
        uTexel: { value: new THREE.Vector2(1 / this.halfWidth, 1 / this.halfHeight) },
        uProjInv: { value: new THREE.Matrix4() },
      },
      vertexShader: CONTACT_AO_VERTEX_SHADER,
      fragmentShader: BILATERAL_BLUR_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tAO: { value: this.aoBlurRT.texture },
        uAoTint: { value: new THREE.Color(0x4a2814) },
        uIntensity: { value: 0.72 },
        tSceneDepth: { value: depthTex },
        uProjectionInverse: { value: camera.projectionMatrixInverse },
        uFocus: { value: 0 },
        uBlur: { value: 0 },
        uSensor: { value: new THREE.Vector2(fullW, fullH) },
      },
      vertexShader: CONTACT_AO_VERTEX_SHADER,
      fragmentShader: INDIRECT_COMPOSITE_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.aoMat);
  }

  setFocus(distance: number, blur: number): void {
    this.compositeMat.uniforms.uFocus.value = distance;
    this.compositeMat.uniforms.uBlur.value = blur;
  }

  setTint(hexOrColor: string | THREE.Color, intensity = 0.72): void {
    const c = this.compositeMat.uniforms.uAoTint.value as THREE.Color;
    if (typeof hexOrColor === "string") c.set(hexOrColor);
    else c.copy(hexOrColor);
    this.compositeMat.uniforms.uIntensity.value = intensity;
  }

  override setSize(width: number, height: number): void {
    this.compositeMat.uniforms.uSensor.value.set(width, height);
    const hw = Math.max(2, Math.floor(width * 0.5));
    const hh = Math.max(2, Math.floor(height * 0.5));
    if (hw === this.halfWidth && hh === this.halfHeight) return;

    this.halfWidth = hw;
    this.halfHeight = hh;
    this.depthRT.setSize(hw, hh);
    this.aoRawRT.setSize(hw, hh);
    this.aoBlurRT.setSize(hw, hh);
    (this.aoMat.uniforms.uTexel.value as THREE.Vector2).set(1 / hw, 1 / hh);
    (this.blurMat.uniforms.uTexel.value as THREE.Vector2).set(1 / hw, 1 / hh);
  }

  private classifyMesh(obj: THREE.Object3D): "skip" | "cutout" | "opaque" {
    if (obj.userData.s404NoAO) return "skip";
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return "opaque";
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let hasAlphaCutout = false;
    for (const m of mats) {
      if (!m) continue;
      if (m.transparent) return "skip";
      const std = m as THREE.MeshLambertMaterial;
      if (std.alphaTest > 0 && std.map) hasAlphaCutout = true;
    }
    return hasAlphaCutout ? "cutout" : "opaque";
  }

  private getCutoutDepthMaterial(map: THREE.Texture, alphaTest: number): THREE.MeshDepthMaterial {
    let mat = this.cutoutDepthMats.get(map);
    if (!mat) {
      mat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.BasicDepthPacking,
        map,
        alphaTest,
        side: THREE.DoubleSide,
      });
      mat.colorWrite = false;
      this.cutoutDepthMats.set(map, mat);
    }
    return mat;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.hiddenObjects.length = 0;
    this.cutoutMeshes.length = 0;

    const prevOverride = this.scene.overrideMaterial;
    const prevBackground = this.scene.background;
    const prevAutoClear = renderer.autoClear;

    this.scene.traverse((obj) => {
      if (!obj.visible) return;
      const cls = this.classifyMesh(obj);
      if (cls === "skip") {
        obj.visible = false;
        this.hiddenObjects.push(obj);
      } else if (cls === "cutout") {
        const mesh = obj as THREE.Mesh;
        this.cutoutMeshes.push({ mesh, prevMat: mesh.material });
        mesh.visible = false;
      }
    });

    try {
      // 1. Half-res opaque depth prepass.
      this.scene.background = null;
      this.scene.overrideMaterial = this.depthOverrideMat;
      renderer.autoClear = true;
      renderer.setRenderTarget(this.depthRT);
      renderer.clear(true, true, false);
      renderer.render(this.scene, this.camera);

      // 1b. Stamp alpha-tested papercraft performer silhouettes into the same depth buffer for true boot/floor contact AO.
      if (this.cutoutMeshes.length > 0) {
        this.scene.overrideMaterial = null;
        this.scene.traverse((obj) => {
          if (obj.visible && (obj as THREE.Mesh).isMesh) {
            obj.visible = false;
            this.hiddenObjects.push(obj);
          }
        });
        for (const entry of this.cutoutMeshes) {
          const mats = Array.isArray(entry.prevMat) ? entry.prevMat : [entry.prevMat];
          const primary = mats.find((m) => (m as THREE.MeshLambertMaterial)?.map) as THREE.MeshLambertMaterial | undefined;
          if (primary?.map) {
            entry.mesh.material = this.getCutoutDepthMaterial(primary.map, primary.alphaTest || 0.42);
            entry.mesh.visible = true;
          }
        }
        renderer.autoClear = false;
        renderer.render(this.scene, this.camera);
      }
    } finally {
      this.scene.overrideMaterial = prevOverride;
      this.scene.background = prevBackground;
      for (let i = 0; i < this.cutoutMeshes.length; i++) {
        const entry = this.cutoutMeshes[i]!;
        entry.mesh.material = entry.prevMat;
        entry.mesh.visible = true;
      }
      this.cutoutMeshes.length = 0;
      for (let i = 0; i < this.hiddenObjects.length; i++) {
        this.hiddenObjects[i]!.visible = true;
      }
      this.hiddenObjects.length = 0;
    }

    // 2. Half-res horizon contact AO.
    const proj = this.camera.projectionMatrix;
    const projInv = this.camera.projectionMatrixInverse;
    (this.aoMat.uniforms.uProjInv.value as THREE.Matrix4).copy(projInv);
    this.aoMat.uniforms.uProj00.value = proj.elements[0] ?? 1;
    this.aoMat.uniforms.uAspect.value = this.camera.aspect || 1;
    this.fsQuad.material = this.aoMat;
    renderer.setRenderTarget(this.aoRawRT);
    renderer.clear(true, false, false);
    this.fsQuad.render(renderer);

    // 3. Half-res bilateral depth-aware denoise.
    (this.blurMat.uniforms.uProjInv.value as THREE.Matrix4).copy(projInv);
    this.fsQuad.material = this.blurMat;
    renderer.setRenderTarget(this.aoBlurRT);
    renderer.clear(true, false, false);
    this.fsQuad.render(renderer);

    // 4. Indirect-only HDR composite into writeBuffer (needsSwap = true).
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.fsQuad.material = this.compositeMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    renderer.clear(true, false, false);
    this.fsQuad.render(renderer);

    renderer.autoClear = prevAutoClear;
  }

  override dispose(): void {
    this.depthRT.depthTexture?.dispose();
    this.depthRT.dispose();
    this.aoRawRT.dispose();
    this.aoBlurRT.dispose();
    this.depthOverrideMat.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
  }
}
