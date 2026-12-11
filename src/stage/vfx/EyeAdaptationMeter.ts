import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

const METER_W = 32;
const METER_H = 18;
const READBACK_INTERVAL_FRAMES = 10;

const METER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const METER_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  varying vec2 vUv;

  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    float lum = max(0.0, dot(col, vec3(0.2126, 0.7152, 0.0722)));
    float enc = lum / (lum + 1.0);

    vec2 centered = (vUv - 0.5) * 2.0;
    float r2 = dot(centered, centered);
    float spatialWeight = 0.35 + 0.65 * exp(-r2 * 1.8);

    gl_FragColor = vec4(enc, spatialWeight, 0.0, 1.0);
  }
`;

/**
 * Pre-tonemap 32x18 HDR Luminance Meter + Asymmetric Eye Adaptation (`moppet-choir-e9b.69`).
 * Samples linear HDR radiance BEFORE UnrealBloomPass & OutputPass, reads back asynchronously via
 * WebGLRenderer.readRenderTargetPixelsAsync every 10 frames, and adapts renderer.toneMappingExposure
 * down quickly in bright rooms and up gently in dim rooms (zero cold-load dark flash).
 */
export class EyeAdaptationMeterPass extends Pass {
  private readonly meterRT: THREE.WebGLRenderTarget;
  private readonly meterMat: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;
  private readonly pixelBuf = new Uint8Array(METER_W * METER_H * 4);

  private baseExposure = 1.04;
  private currentExposure = 1.04;
  private targetExposure = 1.04;
  private frameCounter = 0;
  private readbackPending = false;
  private readyForReadback = false;
  private disposed = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, initialExposure = 1.04) {
    super();
    this.needsSwap = false;
    this.baseExposure = initialExposure;
    this.currentExposure = initialExposure;
    this.targetExposure = initialExposure;

    this.meterRT = new THREE.WebGLRenderTarget(METER_W, METER_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
    });
    this.meterRT.texture.name = "EyeAdaptationMeter.HDR32x18";

    this.meterMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
      },
      vertexShader: METER_VERTEX_SHADER,
      fragmentShader: METER_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.meterMat);
  }

  /** Seed exposure immediately on boot or preset switches so cold load never flashes dark. */
  seedBaseline(exposure: number, snapNow = true): void {
    this.baseExposure = exposure;
    this.targetExposure = exposure;
    if (snapNow) {
      this.currentExposure = exposure;
      this.renderer.toneMappingExposure = exposure;
    }
  }

  /** Enable asynchronous metering once the initial scene geometry is mounted. */
  setMeteringActive(active: boolean): void {
    this.readyForReadback = active;
  }

  getCurrentExposure(): number {
    return this.currentExposure;
  }

  stepAdaptation(dt: number): void {
    if (dt <= 0) return;
    // Asymmetric eye response: fast down into bright glare (3.2/s), gentle up in dim spaces (1.05/s).
    const speed = this.targetExposure < this.currentExposure ? 3.2 : 1.05;
    const alpha = 1 - Math.exp(-Math.min(dt, 0.05) * speed);
    this.currentExposure += (this.targetExposure - this.currentExposure) * alpha;
    this.renderer.toneMappingExposure = this.currentExposure;
  }

  private computeTargetExposure(): void {
    let sumLog = 0;
    let sumWeight = 0;

    for (let i = 0; i < this.pixelBuf.length; i += 4) {
      const enc = (this.pixelBuf[i] ?? 0) / 255;
      const spatialW = ((this.pixelBuf[i + 1] ?? 128) / 255) * 0.9 + 0.1;
      const lum = enc / Math.max(0.002, 1.0 - enc);
      const lumW = lum > 0.002 ? 1.0 : 0.12;
      const w = spatialW * lumW;
      sumLog += Math.log(Math.max(lum, 0.0015)) * w;
      sumWeight += w;
    }

    if (sumWeight <= 1e-4) return;
    const avgLum = Math.exp(sumLog / sumWeight);

    // Anchor target around 1979 theatre luminance (~0.045 linear) so bright zones adapt down fast
    // and dim wings warm up gently while preserving dramatic preset mood.
    const theatreMidLum = 0.045;
    const rawRatio = Math.sqrt(theatreMidLum / Math.max(0.012, avgLum));
    const minExp = this.baseExposure * 0.84;
    const maxExp = this.baseExposure * 1.26;
    this.targetExposure = THREE.MathUtils.clamp(this.baseExposure * rawRatio, minExp, maxExp);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (!this.readyForReadback) {
      renderer.toneMappingExposure = this.currentExposure;
      return;
    }

    this.frameCounter++;
    if (this.readbackPending || this.frameCounter % READBACK_INTERVAL_FRAMES !== 0) {
      return;
    }

    this.meterMat.uniforms.tDiffuse.value = readBuffer.texture;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.meterRT);
    this.fsQuad.render(renderer);
    renderer.setRenderTarget(prevTarget);

    this.readbackPending = true;
    void renderer
      .readRenderTargetPixelsAsync(this.meterRT, 0, 0, METER_W, METER_H, this.pixelBuf)
      .then(() => {
        this.readbackPending = false;
        if (!this.disposed) {
          this.computeTargetExposure();
        }
      })
      .catch(() => {
        this.readbackPending = false;
      });
  }

  override setSize(_width: number, _height: number): void {
    // Fixed 32x18 meter resolution; no resize needed.
  }

  override dispose(): void {
    this.disposed = true;
    this.meterRT.dispose();
    this.meterMat.dispose();
    this.fsQuad.dispose();
  }
}
