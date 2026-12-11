import * as THREE from "three";
import { createSeededRandom } from "../../utils/random.ts";

const MOTE_COUNT = 360;

const MOTES_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aSeed;
  attribute float aSize;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uViewportHeight;
  uniform vec3 uAnchorCenter;
  uniform vec3 uBoxExtents;
  uniform vec3 uBeam0Start;
  uniform vec3 uBeam0End;
  uniform vec3 uBeam1Start;
  uniform vec3 uBeam1End;
  uniform float uBeamActive;
  uniform float uAmbientAlpha;

  varying float vAlpha;
  varying float vInBeam;

  float distToSegment(vec3 p, vec3 a, vec3 b) {
    vec3 ab = b - a;
    float denom = max(dot(ab, ab), 1e-4);
    float t = clamp(dot(p - a, ab) / denom, 0.0, 1.0);
    vec3 proj = a + ab * t;
    return length(p - proj);
  }

  void main() {
    vec3 drift = vec3(
      sin(uTime * (0.14 + aSeed.x * 0.16) + aSeed.y * 6.28318) * 0.65,
      uTime * (0.042 + aSeed.z * 0.036) + sin(uTime * 0.23 + aSeed.x * 6.28318) * 0.22,
      cos(uTime * (0.13 + aSeed.y * 0.17) + aSeed.z * 6.28318) * 0.65
    );

    vec3 span = uBoxExtents * 2.0;
    vec3 localPos = mod(position * uBoxExtents + drift + uBoxExtents, span) - uBoxExtents;
    vec3 worldPos = uAnchorCenter + localPos;

    vec3 edgeNorm = abs(localPos) / max(uBoxExtents, vec3(0.01));
    float boxFade = smoothstep(1.0, 0.72, max(edgeNorm.x, max(edgeNorm.y, edgeNorm.z)));

    float d0 = distToSegment(worldPos, uBeam0Start, uBeam0End);
    float d1 = distToSegment(worldPos, uBeam1Start, uBeam1End);
    float beamProximity = max(smoothstep(2.3, 0.32, d0), smoothstep(2.3, 0.32, d1));
    float inBeam = beamProximity * uBeamActive;

    float twinkle = 0.62 + 0.38 * sin(uTime * (0.9 + aSeed.z * 1.4) + aSeed.x * 12.566);

    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
    float dist = max(0.35, -mvPos.z);
    float nearFade = smoothstep(0.45, 1.45, dist);

    vInBeam = inBeam;
    vAlpha = boxFade * nearFade * twinkle * mix(uAmbientAlpha, 0.92, inBeam);

    float pxScale = (uViewportHeight * 0.5) / dist;
    gl_PointSize = clamp(aSize * 0.0085 * pxScale * uPixelRatio, 1.35, 11.5 * uPixelRatio);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const MOTES_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBeamColor;

  varying float vAlpha;
  varying float vInBeam;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;

    float soft = exp(-r2 * 4.2) * (1.0 - r2);
    vec3 ambientDust = vec3(0.76, 0.68, 0.56) * 0.32;
    vec3 litDust = uBeamColor * 1.35;
    vec3 col = mix(ambientDust, litDust, vInBeam);

    gl_FragColor = vec4(col * (soft * vAlpha), 1.0);
  }
`;

/**
 * Pooled GPU-animated stage dust motes (`moppet-choir-e9b.69`).
 * Zero per-frame JS loops or allocations: 360 motes wrap smoothly around the active zone
 * and sparkle warmly inside active 2900K spotlight beams.
 */
export class StageDustMotes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  constructor(viewportHeight: number, pixelRatio: number) {
    const rng = createSeededRandom(4041979);
    const positions = new Float32Array(MOTE_COUNT * 3);
    const seeds = new Float32Array(MOTE_COUNT * 3);
    const sizes = new Float32Array(MOTE_COUNT);

    for (let i = 0; i < MOTE_COUNT; i++) {
      positions[i * 3] = rng() * 2 - 1;
      positions[i * 3 + 1] = rng() * 2 - 1;
      positions[i * 3 + 2] = rng() * 2 - 1;

      seeds[i * 3] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();

      sizes[i] = 1.6 + rng() * 2.8;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
    this.geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uViewportHeight: { value: Math.max(1, viewportHeight) },
        uAnchorCenter: { value: new THREE.Vector3(0, 2.2, 0) },
        uBoxExtents: { value: new THREE.Vector3(10.5, 4.6, 10.5) },
        uBeam0Start: { value: new THREE.Vector3(-2.2, 5.55, 0.75) },
        uBeam0End: { value: new THREE.Vector3(0.4, 0, 0.15) },
        uBeam1Start: { value: new THREE.Vector3(2.2, 5.55, 0.75) },
        uBeam1End: { value: new THREE.Vector3(-0.4, 0, 0.15) },
        uBeamColor: { value: new THREE.Color(0xffbe7a) },
        uBeamActive: { value: 1.0 },
        uAmbientAlpha: { value: 0.24 },
      },
      vertexShader: MOTES_VERTEX_SHADER,
      fragmentShader: MOTES_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = "VFX_StageDustMotes";
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.userData.s404NoAO = true;
  }

  setViewport(height: number, pixelRatio: number): void {
    this.material.uniforms.uViewportHeight.value = Math.max(1, height);
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  setAnchor(x: number, y: number, z: number): void {
    this.material.uniforms.uAnchorCenter.value.set(x, y + 2.1, z);
  }

  setBeamStyle(color: THREE.Color, beamActive: number, ambientAlpha: number): void {
    this.material.uniforms.uBeamColor.value.copy(color);
    this.material.uniforms.uBeamActive.value = beamActive;
    this.material.uniforms.uAmbientAlpha.value = ambientAlpha;
  }

  get beam0Start(): THREE.Vector3 {
    return this.material.uniforms.uBeam0Start.value as THREE.Vector3;
  }

  get beam0End(): THREE.Vector3 {
    return this.material.uniforms.uBeam0End.value as THREE.Vector3;
  }

  get beam1Start(): THREE.Vector3 {
    return this.material.uniforms.uBeam1Start.value as THREE.Vector3;
  }

  get beam1End(): THREE.Vector3 {
    return this.material.uniforms.uBeam1End.value as THREE.Vector3;
  }

  update(elapsedSec: number): void {
    this.material.uniforms.uTime.value = elapsedSec;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
