import * as THREE from "three";
import { createSeededRandom } from "../../utils/random.ts";

const SPARK_COUNT = 160;

const SPARK_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aStartVel;
  attribute float aSpawnTime;
  attribute float aLife;

  uniform float uTime;

  varying vec2 vUv;
  varying float vAgeNorm;

  void main() {
    vUv = uv;
    float age = uTime - aSpawnTime;
    if (age < 0.0 || age >= aLife || aLife <= 0.0) {
      vAgeNorm = 1.0;
      gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
      return;
    }

    float ageNorm = clamp(age / aLife, 0.0, 1.0);
    vAgeNorm = ageNorm;

    float drag = 3.1;
    float expD = exp(-drag * age);
    vec3 pos = aStartPos + aStartVel * ((1.0 - expD) / drag) + vec3(0.0, -4.9 * age * age, 0.0);

    // Elastic floor spark bounce at Z-08 B1 Spark Pit slate slab (y = -3.20)
    if (pos.y < -3.19) {
      pos.y = -3.19 + abs(pos.y + 3.19) * 0.34;
    }

    vec3 vel = aStartVel * expD + vec3(0.0, -9.8 * age, 0.0);
    vec4 viewCenter = viewMatrix * vec4(pos, 1.0);
    vec3 viewVel = mat3(viewMatrix) * vel;

    vec2 dir2 = length(viewVel.xy) > 1e-4 ? normalize(viewVel.xy) : vec2(0.0, 1.0);
    vec2 perp2 = vec2(-dir2.y, dir2.x);

    float fadeScale = 1.0 - ageNorm * 0.72;
    float width = 0.015 * fadeScale;
    float streakLen = clamp(length(vel) * 0.036, 0.028, 0.19) * fadeScale;

    viewCenter.xy += perp2 * position.x * width + dir2 * position.y * streakLen;
    gl_Position = projectionMatrix * viewCenter;
  }
`;

const SPARK_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vAgeNorm;

  void main() {
    if (vAgeNorm >= 0.999) discard;
    vec2 d = (vUv - 0.5) * 2.0;
    float r2 = dot(d, d);
    if (r2 > 1.0) discard;

    float capsule = exp(-r2 * 4.5) * (1.0 - r2);
    float lifeFade = 1.0 - smoothstep(0.45, 1.0, vAgeNorm);

    vec3 hotCore = vec3(1.0, 0.84, 0.44) * 5.8;
    vec3 emberTail = vec3(1.0, 0.32, 0.06) * 2.2;
    vec3 col = mix(hotCore, emberTail, vAgeNorm);

    gl_FragColor = vec4(col * (capsule * lifeFade), 1.0);
  }
`;

// Two electrical arc junctions inside Z-08 B1 Spark Pit (visible from Z-08 and down Z-04 stairwell).
const SPARK_EMITTER_A = new THREE.Vector3(8.85, -2.42, -0.35);
const SPARK_EMITTER_B = new THREE.Vector3(7.92, -2.84, 0.38);

/**
 * Pooled warm amber welding/electrical sparks for Z-08 B1 Spark Pit (`moppet-choir-e9b.69`).
 * Pre-allocates 160 velocity-aligned streak instances and a coupled dynamic PointLight with zero GC.
 */
export class SparkPitPool {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly light: THREE.PointLight;

  private readonly startPosAttr: THREE.InstancedBufferAttribute;
  private readonly startVelAttr: THREE.InstancedBufferAttribute;
  private readonly spawnTimeAttr: THREE.InstancedBufferAttribute;
  private readonly lifeAttr: THREE.InstancedBufferAttribute;
  private readonly rng = createSeededRandom(40408);

  private cursor = 0;
  private nextBurstTime = 0.25;
  private nextCrackleTime = 0.1;
  private activeGlow = 0;
  private enabled = false;

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: SPARK_VERTEX_SHADER,
      fragmentShader: SPARK_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, SPARK_COUNT);
    this.mesh.name = "VFX_Z08_SparkPitPool";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.userData.s404NoAO = true;

    const identity = new THREE.Matrix4();
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.mesh.setMatrixAt(i, identity);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    const startPos = new Float32Array(SPARK_COUNT * 3);
    const startVel = new Float32Array(SPARK_COUNT * 3);
    const spawnTime = new Float32Array(SPARK_COUNT);
    const life = new Float32Array(SPARK_COUNT);
    spawnTime.fill(-10);

    this.startPosAttr = new THREE.InstancedBufferAttribute(startPos, 3);
    this.startVelAttr = new THREE.InstancedBufferAttribute(startVel, 3);
    this.spawnTimeAttr = new THREE.InstancedBufferAttribute(spawnTime, 1);
    this.lifeAttr = new THREE.InstancedBufferAttribute(life, 1);

    geo.setAttribute("aStartPos", this.startPosAttr);
    geo.setAttribute("aStartVel", this.startVelAttr);
    geo.setAttribute("aSpawnTime", this.spawnTimeAttr);
    geo.setAttribute("aLife", this.lifeAttr);

    this.light = new THREE.PointLight(0xff9b3d, 0, 7.2, 2.0);
    this.light.name = "Practical_Z08_SparkArc";
    this.light.position.copy(SPARK_EMITTER_A);
    this.light.castShadow = false;
  }

  setEnabled(active: boolean): void {
    this.enabled = active;
    this.mesh.visible = active;
    if (!active) {
      this.light.intensity = 0;
    }
  }

  private emitSpark(origin: THREE.Vector3, timeSec: number, speedScale: number): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % SPARK_COUNT;

    const jitterX = (this.rng() - 0.5) * 0.12;
    const jitterY = (this.rng() - 0.5) * 0.08;
    const jitterZ = (this.rng() - 0.5) * 0.12;
    this.startPosAttr.setXYZ(idx, origin.x + jitterX, origin.y + jitterY, origin.z + jitterZ);

    const theta = this.rng() * Math.PI * 2;
    const horiz = (0.55 + this.rng() * 1.95) * speedScale;
    const vy = (0.85 + this.rng() * 2.2) * speedScale;
    this.startVelAttr.setXYZ(idx, Math.cos(theta) * horiz, vy, Math.sin(theta) * horiz);

    this.spawnTimeAttr.setX(idx, timeSec);
    this.lifeAttr.setX(idx, 0.35 + this.rng() * 0.58);
  }

  update(dt: number, elapsedSec: number, practicalScale: number): void {
    if (!this.enabled) return;
    this.mesh.material.uniforms.uTime.value = elapsedSec;

    let dirty = false;
    if (elapsedSec >= this.nextBurstTime) {
      const origin = this.rng() > 0.35 ? SPARK_EMITTER_A : SPARK_EMITTER_B;
      const burstCount = 16 + Math.floor(this.rng() * 14);
      for (let i = 0; i < burstCount; i++) {
        this.emitSpark(origin, elapsedSec, 1.0);
      }
      this.light.position.copy(origin);
      this.activeGlow = 1.0;
      this.nextBurstTime = elapsedSec + 1.45 + this.rng() * 1.65;
      dirty = true;
    } else if (elapsedSec >= this.nextCrackleTime) {
      const origin = this.rng() > 0.5 ? SPARK_EMITTER_A : SPARK_EMITTER_B;
      const count = 2 + Math.floor(this.rng() * 3);
      for (let i = 0; i < count; i++) {
        this.emitSpark(origin, elapsedSec, 0.7);
      }
      this.activeGlow = Math.max(this.activeGlow, 0.48);
      this.nextCrackleTime = elapsedSec + 0.32 + this.rng() * 0.42;
      dirty = true;
    }

    if (dirty) {
      this.startPosAttr.needsUpdate = true;
      this.startVelAttr.needsUpdate = true;
      this.spawnTimeAttr.needsUpdate = true;
      this.lifeAttr.needsUpdate = true;
    }

    this.activeGlow = Math.max(0, this.activeGlow - dt * 5.2);
    const flicker = 0.65 + 0.35 * Math.sin(elapsedSec * 47.0);
    this.light.intensity = (0.35 + this.activeGlow * 3.8 * flicker) * Math.max(0.25, practicalScale);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
