/**
 * Unified Three.js WebGPU TSL Stage Lighting Material (`S-61` / `S-32`):
 * Physically integrates 2D/2.5D transparent WebP character cutouts & rig parts into any 3D Stage World:
 *  - GPU UV sub-rect cropping (`uUvRect`) for 4x2 sheets, 8x6 atlases, AND zero-slice 8-viseme head crops
 *  - Edge-aware whisker green-spill suppression (protects mint-cyan CRT eyes)
 *  - World-matched key light + colored shadow fill + ambient floor bounce
 *  - Overhead left/right alpha-gradient fresnel rim wrap (`uRimLeft`, `uRimRight`, `uSpotBias`)
 *  - Selective additive CRT LED phosphor bloom on mint/amber CRT eyes modulated by live voicing energy
 *  - Clean `uLightingEnabled` (`0` = No-Post diagnostic baseline, `1` = Final graded look)
 */
import * as THREE from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  Discard,
  Fn,
  If,
  clamp,
  dot,
  float,
  max,
  mix,
  pow,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { StageLightingProfile } from "./stageWorlds.ts";

export interface StagePuppetUniformValues {
  map: THREE.Texture | null;
  uvRect: readonly [number, number, number, number];
  lighting: StageLightingProfile;
  lightingEnabled: boolean;
  tungstenWarmth: number;
  rimIntensity: number;
  crtEyeGlow: number;
  voiceEnergy: number;
  spotBias: number;
  /** Optional UV-space bottom soft feather (0..0.12) used on cropped head -> collar blend. */
  bottomFeather?: number;
  /** Enable cyan CRT phosphor bloom detection (Tabby / CRT heads). */
  hasCrtEyes?: boolean;
  /** Enable warm-amber CRT parchment ink-contrast + glow boost (Folio). */
  hasAmberCrt?: boolean;
  opacity?: number;
  srgbOutput?: boolean;
}

const EMPTY_PUPPET_TEXTURE = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
})();

export interface StagePuppetUniformHandles {
  readonly uMap: { value: THREE.Texture | null };
  readonly uHasMap: { value: number };
  readonly uUvRect: { value: THREE.Vector4 };
  readonly uLightingEnabled: { value: number };
  readonly uKeyColor: { value: THREE.Vector3 };
  readonly uKeyStrength: { value: number };
  readonly uShadowTint: { value: THREE.Vector3 };
  readonly uShadowStrength: { value: number };
  readonly uRimLeftColor: { value: THREE.Vector3 };
  readonly uRimRightColor: { value: THREE.Vector3 };
  readonly uRimStrength: { value: number };
  readonly uAmbientBounce: { value: THREE.Vector3 };
  readonly uSpotBias: { value: number };
  readonly uCrtGlow: { value: number };
  readonly uVoiceEnergy: { value: number };
  readonly uHasCrtEyes: { value: number };
  readonly uHasAmberCrt: { value: number };
  readonly uBottomFeather: { value: number };
  readonly uOpacity: { value: number };
  readonly uSrgbOutput: { value: number };
}

export type StagePuppetMaterial = MeshBasicNodeMaterial & {
  readonly uniforms: StagePuppetUniformHandles;
};

export function createStagePuppetMaterial(initial: StagePuppetUniformValues): StagePuppetMaterial {
  const texNode = texture(initial.map ?? EMPTY_PUPPET_TEXTURE);
  const uHasMap = uniform(initial.map ? 1 : 0);
  const uUvRect = uniform(new THREE.Vector4(...initial.uvRect));
  const uLightingEnabled = uniform(initial.lightingEnabled ? 1 : 0);
  const uKeyColor = uniform(new THREE.Vector3(...initial.lighting.keyColor));
  const uKeyStrength = uniform(initial.lighting.keyStrength * initial.tungstenWarmth);
  const uShadowTint = uniform(new THREE.Vector3(...initial.lighting.shadowTint));
  const uShadowStrength = uniform(initial.lighting.shadowStrength);
  const uRimLeftColor = uniform(new THREE.Vector3(...initial.lighting.rimLeftColor));
  const uRimRightColor = uniform(new THREE.Vector3(...initial.lighting.rimRightColor));
  const uRimStrength = uniform(initial.lighting.rimStrength * initial.rimIntensity);
  const uAmbientBounce = uniform(new THREE.Vector3(...initial.lighting.ambientBounce));
  const uSpotBias = uniform(initial.spotBias);
  const uCrtGlow = uniform(initial.lighting.crtGlowBoost * initial.crtEyeGlow);
  const uVoiceEnergy = uniform(initial.voiceEnergy);
  const uHasCrtEyes = uniform(initial.hasCrtEyes ? 1 : 0);
  const uHasAmberCrt = uniform(initial.hasAmberCrt ? 1 : 0);
  const uBottomFeather = uniform(initial.bottomFeather ?? 0);
  const uOpacity = uniform(initial.opacity ?? 1);
  const uSrgbOutput = uniform(initial.srgbOutput ? 1 : 0);

  const clampCellUv = (coord: Node<"vec2">) => {
    const pad = uUvRect.zw.mul(0.002);
    return clamp(coord, uUvRect.xy.add(pad), uUvRect.xy.add(uUvRect.zw).sub(pad));
  };

  const puppetRgba = Fn(() => {
    If(uHasMap.lessThan(0.5), () => {
      Discard();
    });

    const vLocalUv = uv();
    const vTexUv = vec2(
      uUvRect.x.add(vLocalUv.x.mul(uUvRect.z)),
      uUvRect.y.add(vLocalUv.y.mul(uUvRect.w)),
    );

    const tex = texNode.sample(clampCellUv(vTexUv));
    const alpha = tex.a.mul(uOpacity).toVar();

    If(uBottomFeather.greaterThan(0.001), () => {
      alpha.mulAssign(smoothstep(0.0, uBottomFeather, vLocalUv.y));
    });

    If(alpha.lessThan(0.015), () => {
      Discard();
    });

    const col = vec3(tex.rgb).toVar();

    const cyanScore = smoothstep(0.38, 0.72, col.g)
      .mul(smoothstep(0.32, 0.65, col.b))
      .mul(smoothstep(0.68, 0.28, col.r));
    const vfdGreenScore = smoothstep(0.30, 0.56, col.g)
      .mul(smoothstep(0.05, 0.22, col.g.sub(max(col.r, col.b))))
      .mul(smoothstep(0.52, 0.58, vLocalUv.y))
      .mul(smoothstep(0.80, 0.74, vLocalUv.y));
    const eyeMask = uHasCrtEyes.mul(
      max(
        cyanScore.mul(smoothstep(0.28, 0.44, vLocalUv.y)).mul(smoothstep(0.92, 0.68, vLocalUv.y)),
        vfdGreenScore,
      ),
    );

    const edgeMask = float(1.0).sub(smoothstep(0.35, 0.96, alpha));
    const greenExcess = max(0.0, col.g.sub(max(col.r, col.b)));
    const spillAmount = greenExcess.mul(edgeMask.mul(0.62).add(0.25)).mul(float(1.0).sub(eyeMask));
    col.assign(
      vec3(
        col.r.add(spillAmount.mul(0.14)),
        col.g.sub(spillAmount.mul(0.92)),
        col.b.add(spillAmount.mul(0.08)),
      ),
    );

    const amberMask = float(0.0).toVar();
    If(uHasAmberCrt.greaterThan(0.5), () => {
      const hood = smoothstep(0.28, 0.35, vLocalUv.x)
        .mul(smoothstep(0.76, 0.69, vLocalUv.x))
        .mul(smoothstep(0.52, 0.58, vLocalUv.y))
        .mul(smoothstep(0.78, 0.72, vLocalUv.y));
      const inkLuma = dot(col, vec3(0.299, 0.587, 0.114));
      const warm = hood.mul(smoothstep(0.05, 0.16, col.r.sub(col.b))).mul(smoothstep(0.06, 0.16, inkLuma));
      const inkPull = warm.mul(smoothstep(0.42, 0.16, inkLuma));
      const glowLift = warm.mul(smoothstep(0.34, 0.54, inkLuma));
      col.assign(
        clamp(
          col.mul(vec3(1.0).sub(vec3(0.54, 0.58, 0.62).mul(inkPull))).add(vec3(0.08, 0.052, 0.014).mul(glowLift)),
          0.0,
          1.0,
        ),
      );
      amberMask.assign(glowLift);
    });

    const outRgb = vec3(col).toVar();

    If(uLightingEnabled.greaterThanEqual(0.5), () => {
      const luma = dot(col, vec3(0.299, 0.587, 0.114));
      const topLight = mix(float(0.84), float(1.12), smoothstep(0.05, 0.92, vLocalUv.y));
      const keyGrade = mix(vec3(1.0), uKeyColor.mul(topLight), uKeyStrength);

      const shadowMask = float(1.0).sub(smoothstep(0.08, 0.52, luma)).mul(uShadowStrength);
      const floorBounceMask = float(1.0).sub(smoothstep(0.0, 0.36, vLocalUv.y)).mul(0.42);
      const lit = col
        .mul(keyGrade)
        .add(uShadowTint.mul(shadowMask).mul(0.22))
        .add(uAmbientBounce.mul(floorBounceMask).mul(col))
        .toVar();

      const pxStep = uUvRect.zw.mul(vec2(0.011, 0.013));
      const aLeft = texNode.sample(clampCellUv(vTexUv.add(vec2(pxStep.x.negate(), pxStep.y.mul(0.75))))).a;
      const aRight = texNode.sample(clampCellUv(vTexUv.add(vec2(pxStep.x, pxStep.y.mul(0.75))))).a;
      const aUp = texNode.sample(clampCellUv(vTexUv.add(vec2(0.0, pxStep.y.mul(1.1))))).a;

      const rimL = clamp(alpha.sub(aLeft), 0.0, 1.0);
      const rimR = clamp(alpha.sub(aRight), 0.0, 1.0);
      const rimTop = clamp(alpha.sub(aUp), 0.0, 1.0);

      const leftWeight = clamp(float(0.68).sub(uSpotBias.mul(0.45)), 0.25, 1.15);
      const rightWeight = clamp(float(0.68).add(uSpotBias.mul(0.45)), 0.25, 1.15);

      const rimLight = uRimLeftColor
        .mul(rimL.mul(leftWeight).add(rimTop.mul(0.42).mul(leftWeight)))
        .add(uRimRightColor.mul(rimR.mul(rightWeight).add(rimTop.mul(0.42).mul(rightWeight))));

      const rimHeightFalloff = mix(float(0.28), float(1.0), smoothstep(0.08, 0.72, vLocalUv.y));
      lit.addAssign(rimLight.mul(uRimStrength).mul(rimHeightFalloff).mul(0.52));

      If(eyeMask.greaterThan(0.01), () => {
        const energyBoost = float(1.0).add(uVoiceEnergy.mul(0.08));
        const glowHue = mix(vec3(0.26, 1.0, 0.84), vec3(0.22, 1.0, 0.34), step(0.08, col.g.sub(col.b)));
        const phosphor = glowHue.mul(float(0.24).mul(uCrtGlow).mul(energyBoost));
        lit.assign(mix(lit, col.mul(1.08).add(phosphor), eyeMask));
      });
      If(amberMask.greaterThan(0.01), () => {
        lit.addAssign(vec3(0.06, 0.04, 0.012).mul(amberMask).mul(uCrtGlow));
      });

      const rolled = lit.div(vec3(1.0).add(max(vec3(0.0), lit.sub(0.88)).mul(0.45)));
      outRgb.assign(clamp(rolled, 0.0, 1.0));
    });

    If(uSrgbOutput.greaterThan(0.5), () => {
      outRgb.assign(pow(max(outRgb, vec3(0.0001)), vec3(1.0 / 2.2)));
    });

    return vec4(outRgb, alpha);
  })();

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    alphaTest: 0.015,
  });
  mat.colorNode = puppetRgba.rgb;
  mat.opacityNode = puppetRgba.a;

  let currentMap: THREE.Texture | null = initial.map;
  const uMapHandle = {
    get value(): THREE.Texture | null {
      return currentMap;
    },
    set value(next: THREE.Texture | null) {
      currentMap = next;
      texNode.value = next ?? EMPTY_PUPPET_TEXTURE;
      uHasMap.value = next ? 1 : 0;
    },
  };

  return Object.assign(mat, {
    uniforms: {
      uMap: uMapHandle,
      uHasMap,
      uUvRect,
      uLightingEnabled,
      uKeyColor,
      uKeyStrength,
      uShadowTint,
      uShadowStrength,
      uRimLeftColor,
      uRimRightColor,
      uRimStrength,
      uAmbientBounce,
      uSpotBias,
      uCrtGlow,
      uVoiceEnergy,
      uHasCrtEyes,
      uHasAmberCrt,
      uBottomFeather,
      uOpacity,
      uSrgbOutput,
    },
  });
}

export function syncStagePuppetMaterial(mat: StagePuppetMaterial, next: StagePuppetUniformValues): void {
  const u = mat.uniforms;
  u.uMap.value = next.map;
  u.uUvRect.value.set(next.uvRect[0], next.uvRect[1], next.uvRect[2], next.uvRect[3]);
  u.uLightingEnabled.value = next.lightingEnabled ? 1 : 0;
  u.uKeyColor.value.set(next.lighting.keyColor[0], next.lighting.keyColor[1], next.lighting.keyColor[2]);
  u.uKeyStrength.value = next.lighting.keyStrength * next.tungstenWarmth;
  u.uShadowTint.value.set(
    next.lighting.shadowTint[0],
    next.lighting.shadowTint[1],
    next.lighting.shadowTint[2],
  );
  u.uShadowStrength.value = next.lighting.shadowStrength;
  u.uRimLeftColor.value.set(
    next.lighting.rimLeftColor[0],
    next.lighting.rimLeftColor[1],
    next.lighting.rimLeftColor[2],
  );
  u.uRimRightColor.value.set(
    next.lighting.rimRightColor[0],
    next.lighting.rimRightColor[1],
    next.lighting.rimRightColor[2],
  );
  u.uRimStrength.value = next.lighting.rimStrength * next.rimIntensity;
  u.uAmbientBounce.value.set(
    next.lighting.ambientBounce[0],
    next.lighting.ambientBounce[1],
    next.lighting.ambientBounce[2],
  );
  u.uSpotBias.value = next.spotBias;
  u.uCrtGlow.value = next.lighting.crtGlowBoost * next.crtEyeGlow;
  u.uVoiceEnergy.value = next.voiceEnergy;
  u.uHasCrtEyes.value = next.hasCrtEyes ? 1 : 0;
  u.uHasAmberCrt.value = next.hasAmberCrt ? 1 : 0;
  u.uBottomFeather.value = next.bottomFeather ?? 0;
  u.uOpacity.value = next.opacity ?? 1;
  u.uSrgbOutput.value = next.srgbOutput ? 1 : 0;
}
