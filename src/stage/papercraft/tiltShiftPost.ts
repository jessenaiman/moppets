/**
 * Native WebGPU TSL Linear-HDR Optical Tilt-Shift Macro & Veiling Bloom Pipeline (`TiltShiftPost` — `S-32` / `D-12`).
 *
 * Signal order and stage ownership (`threejs-image-pipeline` single-tone-map contract):
 *  1. `scenePass` (linear scene-referred HDR): full-resolution beauty color buffer.
 *  2. `tiltShiftHdr` (linear HDR, BEFORE tone mapping):
 *     - 13-tap optical macro Circle-of-Confusion (CoC) defocus keeping the center stage band razor-sharp,
 *     - Soft-knee (`luma > 0.82`) HDR highlight extraction from those 13 taps + wide optical halation ring
 *       to add a subtle veiling HDR glow (`uBloom`) around `ON AIR`, 90s CRT phosphors, and Neon's twin rings.
 *  3. `renderOutput(tiltShiftHdr)` (single tone-map + output color space boundary; `outputColorTransform = false`).
 *  4. `finalOutput` (display-referred `[0, 1]`, AFTER tone mapping):
 *     - Toe-anchored warm cardstock contrast/tint trim (zero black lift at `0.0`),
 *     - Aspect-aware macro optical vignette (`uVignette`),
 *     - Shadow-masked fine film/paper grain (`uGrain`) so deep stage blacks never lift into milky grey.
 */
import * as THREE from "three";
import { RenderPipeline, type WebGPURenderer } from "three/webgpu";
import {
  Fn,
  If,
  abs,
  clamp,
  dot,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  pass,
  renderOutput,
  screenUV,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

const TAP_RING: readonly { readonly x: number; readonly y: number; readonly w: number }[] = [
  { x: 1.0, y: 0.0, w: 0.085 },
  { x: -1.0, y: 0.0, w: 0.085 },
  { x: 0.0, y: 1.0, w: 0.085 },
  { x: 0.0, y: -1.0, w: 0.085 },
  { x: 0.81305, y: 0.81305, w: 0.075 },
  { x: -0.81305, y: 0.81305, w: 0.075 },
  { x: 0.81305, y: -0.81305, w: 0.075 },
  { x: -0.81305, y: -0.81305, w: 0.075 },
  { x: 1.85, y: 0.45, w: 0.05 },
  { x: -1.85, y: -0.45, w: 0.05 },
  { x: -0.45, y: 1.85, w: 0.05 },
  { x: 0.45, y: -1.85, w: 0.05 },
];

const VEIL_HALO_TAPS: readonly { readonly x: number; readonly y: number; readonly w: number }[] = [
  { x: 1.0, y: 0.26, w: 0.14 },
  { x: -1.0, y: -0.26, w: 0.14 },
  { x: -0.26, y: 1.0, w: 0.14 },
  { x: 0.26, y: -1.0, w: 0.14 },
  { x: 1.65, y: 1.45, w: 0.11 },
  { x: -1.65, y: 1.45, w: 0.11 },
  { x: 1.65, y: -1.45, w: 0.11 },
  { x: -1.65, y: -1.45, w: 0.11 },
];

export type PipelineDebugTap = "final" | "pre-tonemap" | "albedo";

export class TiltShiftPost {
  enabled = true;
  private debugTap: PipelineDebugTap = "final";
  private readonly pipeline: RenderPipeline;
  private readonly scenePass: ReturnType<typeof pass>;
  readonly uniforms: {
    uResolution: { value: THREE.Vector2 };
    uFocusY: { value: number };
    uFocusBand: { value: number };
    uBlurMax: { value: number };
    uBloom: { value: number };
    uTime: { value: number };
    uVignette: { value: number };
    uGrain: { value: number };
    uDebugTap: { value: number };
  };

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    const uResolution = uniform(new THREE.Vector2(1280, 720));
    const uFocusY = uniform(0.47);
    const uFocusBand = uniform(0.24);
    const uBlurMax = uniform(4.6);
    const uBloom = uniform(0.24);
    const uTime = uniform(0);
    const uVignette = uniform(0.14);
    const uGrain = uniform(0.012);
    const uDebugTap = uniform(0);

    this.uniforms = {
      uResolution,
      uFocusY,
      uFocusBand,
      uBlurMax,
      uBloom,
      uTime,
      uVignette,
      uGrain,
      uDebugTap,
    };

    const scenePass = pass(scene, camera);
    this.scenePass = scenePass;
    const beautyTex = scenePass.getTextureNode("output");

    /** C1 soft-knee HDR highlight extractor centered at linear luminance `0.82` (knee `[0.66, 0.98]`). */
    const extractHdrHighlight = (rgb: ReturnType<typeof beautyTex.sample>["rgb"]) => {
      const luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      const knee = clamp(luma.sub(0.66), 0.0, 0.32);
      const soft = knee.mul(knee).div(0.64);
      const excess = max(luma.sub(0.82), soft);
      const scale = excess.div(max(luma, 0.0001));
      return min(rgb.mul(scale), vec3(4.0, 4.0, 4.0));
    };

    // Stage 1 & 2 (Scene-Referred Linear HDR BEFORE Tone Mapping):
    // 13-tap optical macro tilt-shift CoC blur + soft-knee (`luma > 0.82`) veiling HDR glow
    const tiltShiftHdr = Fn(() => {
      const vUv = screenUV;
      const resScale = clamp(uResolution.y.div(720.0), 0.5, 3.0);
      const invRes = float(1.0).div(max(uResolution, vec2(1.0, 1.0)));

      const dist = abs(vUv.y.sub(uFocusY));
      const coc = smoothstep(uFocusBand, float(0.56), dist);

      const centerRgb = vec3(beautyTex.sample(vUv).rgb).toVar();
      const centerGlow = vec3(extractHdrHighlight(centerRgb)).toVar();

      const col = vec3(centerRgb).toVar();
      // Continuous C0 limit at `coc -> 0` because the 13 tap weights sum to 1.00
      const tapBloom = vec3(centerGlow).toVar();

      If(coc.greaterThanEqual(0.002), () => {
        const radius = coc.mul(uBlurMax).mul(resScale);
        const texel = vec2(radius, radius).mul(invRes);
        const acc = centerRgb.mul(0.16).toVar();
        const bAcc = centerGlow.mul(0.16).toVar();

        for (const t of TAP_RING) {
          const sampleUv = clamp(vUv.add(vec2(t.x, t.y).mul(texel)), vec2(0.001, 0.001), vec2(0.999, 0.999));
          const tapRgb = vec3(beautyTex.sample(sampleUv).rgb);
          acc.addAssign(tapRgb.mul(t.w));
          bAcc.addAssign(extractHdrHighlight(tapRgb).mul(t.w));
        }

        col.assign(acc);
        tapBloom.assign(bAcc);
      });

      // Wide isotropic HDR veil ring so `ON AIR`, 90s CRTs, and Neon's twin rings bloom cleanly inside the sharp focus band too
      const veilStep = vec2(float(9.5).mul(resScale)).mul(invRes);
      const veilHalo = vec3(0.0, 0.0, 0.0).toVar();
      for (const hTap of VEIL_HALO_TAPS) {
        const hUv = clamp(vUv.add(vec2(hTap.x, hTap.y).mul(veilStep)), vec2(0.001, 0.001), vec2(0.999, 0.999));
        const hRgb = vec3(beautyTex.sample(hUv).rgb);
        veilHalo.addAssign(extractHdrHighlight(hRgb).mul(hTap.w));
      }

      const bloomVeil = tapBloom.mul(0.38).add(veilHalo.mul(0.62));
      return vec4(col.add(bloomVeil.mul(uBloom)), 1.0);
    })();

    // Stage 3 (Single Tone-Map & Color Transform Boundary):
    const toned = renderOutput(tiltShiftHdr);

    // Stage 4 (Display-Referred `[0, 1]` AFTER Tone Mapping):
    // Warm cardstock contrast/tint trim + optical vignette + shadow-masked grain (zero black lift!)
    const finalOutput = Fn(() => {
      const dispBase = clamp(vec3(toned.rgb), 0.0, 1.0);

      // Toe-anchored gentle S-curve contrast (`0 -> 0`, `1 -> 1`) + subtle warm cardstock paper trim
      const sCurve = smoothstep(float(0.0), float(1.0), dispBase);
      const contrasted = mix(dispBase, sCurve, float(0.075));
      const warmStock = clamp(contrasted.mul(vec3(1.012, 1.002, 0.985)), 0.0, 1.0);

      // Aspect-aware optical macro vignette in display space
      const vc = screenUV.sub(0.5);
      const aspect = uResolution.x.div(max(uResolution.y, float(1.0)));
      const lensCoord = vec2(vc.x.mul(clamp(aspect.mul(0.62), 0.75, 1.25)), vc.y);
      const vig = clamp(float(1.0).sub(dot(lensCoord, lensCoord).mul(uVignette).mul(2.1)), 0.78, 1.0);
      const vignetted = warmStock.mul(vig);

      // Shadow-masked fine film/paper grain so pure blacks (`0.0`) never lift into milky grey
      const dispLuma = dot(vignetted, vec3(0.2126, 0.7152, 0.0722));
      const grainMask = smoothstep(float(0.018), float(0.20), dispLuma).mul(
        float(1.0).sub(dispLuma.mul(0.35)),
      );
      const seedUv = screenUV.mul(uResolution).mul(0.5).add(floor(uTime.mul(10.0)));
      const h = fract(sin(dot(seedUv, vec2(127.1, 311.7))).mul(43758.5453123));
      const g = h.sub(0.5).mul(uGrain).mul(grainMask);

      const outCol = vec3(clamp(vignetted.add(g), 0.0, 1.0)).toVar();
      If(uDebugTap.greaterThan(1.5), () => {
        // `albedo` / raw linear scene pass tap before tilt-shift, bloom, or tone mapping
        outCol.assign(clamp(vec3(beautyTex.sample(screenUV).rgb), 0.0, 1.0));
      }).ElseIf(uDebugTap.greaterThan(0.5), () => {
        // `pre-tonemap` HDR bloom + tilt-shift signal compressed by `x / (1 + x)` for inspection
        const hdr = vec3(tiltShiftHdr.rgb);
        outCol.assign(hdr.div(hdr.add(vec3(1.0, 1.0, 1.0))));
      });

      return vec4(outCol, 1.0);
    })();

    this.pipeline = new RenderPipeline(renderer, finalOutput);
    this.pipeline.outputColorTransform = false;
  }

  setDebugTap(tap: PipelineDebugTap): void {
    this.debugTap = tap;
    this.uniforms.uDebugTap.value = tap === "albedo" ? 2 : tap === "pre-tonemap" ? 1 : 0;
  }

  getDebugTap(): PipelineDebugTap {
    return this.debugTap;
  }

  resize(width: number, height: number, dpr: number): void {
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    this.uniforms.uResolution.value.set(w, h);
  }

  render(timeSec: number): void {
    if (!this.enabled) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.uniforms.uTime.value = timeSec;
    this.pipeline.render();
  }

  dispose(): void {
    this.scenePass.dispose();
    this.pipeline.dispose();
  }
}
