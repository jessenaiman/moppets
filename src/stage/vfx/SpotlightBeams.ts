import * as THREE from "three";

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const BEAM_DIR = new THREE.Vector3();
const NEG_DIR = new THREE.Vector3();
const DEFAULT_TARGET = new THREE.Vector3();

const BEAM_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec3 vNormalView;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vViewPos = mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec3 vNormalView;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(-vViewPos);
    float ndv = abs(dot(N, V));
    // Steep Fresnel view-angle fade eliminates hard cone edges and avoids hazy room veil.
    float edgeFade = pow(ndv, 3.8);

    float topFade = smoothstep(1.0, 0.78, vUv.y);
    float bottomFade = smoothstep(0.14, 0.52, vUv.y);
    float axial = mix(0.18, 1.0, vUv.y);

    float w1 = sin(vWorldPos.y * 1.85 - uTime * 0.22 + vWorldPos.x * 1.15) * 0.5 + 0.5;
    float w2 = cos(vWorldPos.z * 2.15 + uTime * 0.16 - vWorldPos.y * 1.30) * 0.5 + 0.5;
    float dustSwirl = mix(0.70, 1.30, w1 * 0.58 + w2 * 0.42);

    float camFade = smoothstep(0.65, 2.2, length(vViewPos));
    float energy = uIntensity * edgeFade * topFade * bottomFade * axial * dustSwirl * camFade;

    gl_FragColor = vec4(uColor * energy, 1.0);
  }
`;

interface BeamSlot {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly start: THREE.Vector3;
  readonly end: THREE.Vector3;
  active: boolean;
}

/**
 * Volumetric 2900K Stage Spotlight Dust Beams (`moppet-choir-e9b.69`).
 * Additive view-angle-faded cones (`depthWrite: false`, zero hard triangle silhouettes)
 * pre-allocated once and synced to active SpotLight Fresnels with zero GC.
 */
export class SpotlightBeams {
  readonly root = new THREE.Group();

  private readonly sharedGeo: THREE.CylinderGeometry;
  private readonly slots: BeamSlot[] = [];

  constructor(beamCount = 3) {
    this.root.name = "VFX_SpotlightBeams";
    this.root.userData.s404NoAO = true;

    // Unit open cone: top aperture at y=0 (uv.y=1), flared bottom at y=-1 (uv.y=0).
    this.sharedGeo = new THREE.CylinderGeometry(0.08, 1.0, 1.0, 28, 1, true);
    this.sharedGeo.translate(0, -0.5, 0);

    for (let i = 0; i < beamCount; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0xffb36b) },
          uIntensity: { value: 0.065 },
          uTime: { value: 0 },
        },
        vertexShader: BEAM_VERTEX_SHADER,
        fragmentShader: BEAM_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.name = `SpotlightDustBeam_${i}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      mesh.visible = false;
      mesh.userData.s404NoAO = true;
      this.root.add(mesh);

      this.slots.push({
        mesh,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        active: false,
      });
    }
  }

  syncSpot(
    index: number,
    spot: THREE.SpotLight,
    beamStrengthScale = 1.0,
    maxLength = 7.4,
  ): void {
    const slot = this.slots[index];
    if (!slot) return;

    const spotEnergy = spot.intensity * beamStrengthScale;
    if (!spot.visible || spotEnergy <= 0.4) {
      slot.active = false;
      slot.mesh.visible = false;
      return;
    }

    slot.start.copy(spot.position);
    DEFAULT_TARGET.copy(spot.target.position);
    BEAM_DIR.subVectors(DEFAULT_TARGET, slot.start);
    const targetDist = BEAM_DIR.length();
    if (targetDist < 0.25) {
      slot.active = false;
      slot.mesh.visible = false;
      return;
    }

    BEAM_DIR.divideScalar(targetDist);
    const beamLen = Math.min(maxLength, targetDist * 0.92);
    const radius = Math.tan(Math.min(Math.PI * 0.35, spot.angle * 0.56)) * beamLen;
    slot.end.copy(slot.start).addScaledVector(BEAM_DIR, beamLen);

    NEG_DIR.copy(BEAM_DIR).negate();
    slot.mesh.position.copy(slot.start);
    slot.mesh.quaternion.setFromUnitVectors(UP_AXIS, NEG_DIR);
    slot.mesh.scale.set(radius, beamLen, radius);

    const mat = slot.mesh.material;
    mat.uniforms.uColor.value.copy(spot.color);
    // Delicate theatrical shaft (~0.017 at full 2900K) that preserves deep 1979 theatre shadows.
    mat.uniforms.uIntensity.value = Math.min(0.026, (spotEnergy / 48) * 0.017);
    slot.mesh.visible = true;
    slot.active = true;
  }

  getBeamEndpoints(index: number, outStart: THREE.Vector3, outEnd: THREE.Vector3): boolean {
    const slot = this.slots[index];
    if (!slot || !slot.active) return false;
    outStart.copy(slot.start);
    outEnd.copy(slot.end);
    return true;
  }

  update(elapsedSec: number): void {
    for (const slot of this.slots) {
      if (slot.active) {
        slot.mesh.material.uniforms.uTime.value = elapsedSec;
      }
    }
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.mesh.material.dispose();
    }
    this.sharedGeo.dispose();
  }
}
