/**
 * AniCraft 4x2 Face Viseme UV shader, alpha plate textures, and cell selection helpers.
 */
import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Discard,
  Fn,
  If,
  abs,
  clamp,
  float,
  length,
  max,
  mix,
  pow,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { naturalBlinkAmountAt } from "../visemeMapper.ts";
import { clamp01, type VocalArticSample } from "./actorShared.ts";

const EMPTY_FACE_TEXTURE = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
})();

export type AniCraftFaceMaterial = MeshBasicNodeMaterial & {
  readonly uniforms: {
    readonly uMap: { value: THREE.Texture | null };
    readonly uUvRect: { value: THREE.Vector4 };
    readonly uCrtMask: { value: number };
    readonly uPhosphorBoost: { value: number };
    readonly uSrgbOutput: { value: number };
  };
};

export function createAniCraftFaceMat(
  map: THREE.Texture | null,
  crtMask = false,
  phosphorBoost = false,
  srgbOutput = false,
): AniCraftFaceMaterial {
  const texNode = texture(map ?? EMPTY_FACE_TEXTURE);
  const uHasMap = uniform(map ? 1 : 0);
  const uUvRect = uniform(new THREE.Vector4(0, 0, 1, 1));
  const uCrtMask = uniform(crtMask ? 1 : 0);
  const uPhosphorBoost = uniform(phosphorBoost ? 1 : 0);
  const uSrgbOutput = uniform(srgbOutput ? 1 : 0);

  const rgbaNode = Fn(() => {
    If(uHasMap.lessThan(0.5), () => {
      Discard();
    });

    const vLocalUv = uv();
    const vUv = vec2(
      uUvRect.x.add(vLocalUv.x.mul(uUvRect.z)),
      uUvRect.y.add(vLocalUv.y.mul(uUvRect.w)),
    );
    const pad = uUvRect.zw.mul(0.004);
    const clamped = clamp(vUv, uUvRect.xy.add(pad), uUvRect.xy.add(uUvRect.zw).sub(pad));
    const sampled = texNode.sample(clamped);
    const rgb = vec3(sampled.rgb).toVar();
    const alpha = float(sampled.a).toVar();

    If(uPhosphorBoost.greaterThan(3.5), () => {
      const srgb = pow(max(rgb, vec3(0.0001)), vec3(1.0 / 2.2));
      const lipMask = smoothstep(0.24, 0.34, srgb.r)
        .mul(float(1.0).sub(smoothstep(0.58, 0.78, srgb.r)))
        .mul(smoothstep(0.10, 0.20, srgb.r.sub(srgb.g)));
      const brightMask = smoothstep(0.62, 0.80, max(srgb.r, max(srgb.g, srgb.b)));
      rgb.assign(mix(mix(srgb.mul(0.42), vec3(1.0, 0.82, 0.86), brightMask), vec3(1.0, 0.50, 0.36), lipMask));
    })
      .ElseIf(uPhosphorBoost.greaterThan(2.5), () => {
        const srgb = pow(max(rgb, vec3(0.0001)), vec3(1.0 / 2.2));
        const maxC = max(srgb.r, max(srgb.g, srgb.b));
        const lipMask = smoothstep(0.18, 0.26, maxC).mul(float(1.0).sub(smoothstep(0.50, 0.68, maxC)));
        const brightMask = smoothstep(0.56, 0.76, maxC);
        rgb.assign(mix(mix(srgb.mul(0.40), vec3(1.0, 0.92, 0.66), brightMask), vec3(1.0, 0.78, 0.26), lipMask));
      })
      .ElseIf(uPhosphorBoost.greaterThan(1.5), () => {
        const srgb = pow(max(rgb, vec3(0.0001)), vec3(1.0 / 2.2));
        const lipMask = smoothstep(0.15, 0.21, srgb.r)
          .mul(float(1.0).sub(smoothstep(0.42, 0.62, srgb.r)))
          .mul(smoothstep(0.04, 0.10, srgb.r.sub(srgb.b)));
        const brightMask = smoothstep(0.50, 0.72, max(srgb.r, max(srgb.g, srgb.b)));
        const glowInner = clamp(srgb.mul(vec3(1.24, 1.18, 1.05)).add(vec3(0.08, 0.04, 0.0)), 0.0, 1.0);
        rgb.assign(mix(mix(srgb.mul(0.45), glowInner, brightMask), vec3(1.0, 0.80, 0.24), lipMask));
      })
      .ElseIf(uPhosphorBoost.greaterThan(0.5), () => {
        const peak = max(rgb.r, max(rgb.g, rgb.b));
        const srgb = pow(max(rgb, vec3(0.0001)), vec3(1.0 / 2.2));
        const lift = mix(float(0.62), float(1.34), smoothstep(0.08, 0.42, peak));
        rgb.assign(srgb.mul(lift));
      })
      .ElseIf(uSrgbOutput.greaterThan(0.5), () => {
        rgb.assign(pow(max(rgb, vec3(0.0001)), vec3(1.0 / 2.2)));
      });

    If(uCrtMask.greaterThan(0.5), () => {
      const q = abs(vLocalUv.sub(0.5)).mul(2.0);
      const corner = length(max(q.sub(vec2(0.74, 0.68)), vec2(0.0)));
      const mask = float(1.0).sub(smoothstep(0.20, 0.255, corner));
      alpha.mulAssign(mask);
    });

    If(alpha.lessThan(0.04), () => {
      Discard();
    });

    return vec4(rgb, alpha);
  })();

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.colorNode = rgbaNode.rgb;
  mat.opacityNode = rgbaNode.a;

  let currentMap: THREE.Texture | null = map;
  const uMapHandle = {
    get value(): THREE.Texture | null {
      return currentMap;
    },
    set value(next: THREE.Texture | null) {
      currentMap = next;
      texNode.value = next ?? EMPTY_FACE_TEXTURE;
      uHasMap.value = next ? 1 : 0;
    },
  };

  return Object.assign(mat, {
    uniforms: {
      uMap: uMapHandle,
      uUvRect,
      uCrtMask,
      uPhosphorBoost,
      uSrgbOutput,
    },
  });
}

export function createSoftPlateAlphaTexture(
  shape: "rounded-rect" | "circle" = "rounded-rect",
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y + 0.5) / S - 0.5;
    for (let x = 0; x < S; x++) {
      const nx = (x + 0.5) / S - 0.5;
      let a = 0;
      if (shape === "circle") {
        const r = Math.hypot(nx, ny) * 2;
        a = Math.max(0, Math.min(1, (0.96 - r) / 0.24));
      } else {
        const ax = Math.abs(nx) * 2;
        const ay = Math.abs(ny) * 2;
        const dist = Math.hypot(Math.max(ax - 0.68, 0), Math.max(ay - 0.68, 0));
        const edge = Math.max(ax, ay);
        a =
          edge >= 0.98
            ? 0
            : Math.max(0, Math.min(1, (0.31 - dist) / 0.14)) *
              Math.max(0, Math.min(1, (0.98 - edge) / 0.16));
      }
      const v = Math.round(a * 255);
      const idx = (y * S + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function computeAniCraftCellUvRect(
  cell: number,
  cols: number,
  rows: number,
  mouthOnly = false,
  crtInset: boolean | "cue" | "clank" | "watt" | "chip" = false,
): readonly [number, number, number, number] {
  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const total = safeCols * safeRows;
  const idx = ((Math.floor(cell) % total) + total) % total;
  const col = idx % safeCols;
  const row = Math.floor(idx / safeCols);
  const cellU = col / safeCols;
  const cellV = 1 - (row + 1) / safeRows;
  const du = 1 / safeCols;
  const dv = 1 / safeRows;
  if (mouthOnly) {
    return [cellU + du * 0.14, cellV + dv * 0.04, du * 0.72, dv * 0.48];
  }
  if (crtInset === "clank") {
    return [cellU + du * 0.065, cellV + dv * 0.065, du * 0.87, dv * 0.87];
  }
  if (crtInset === "watt") {
    return [cellU + du * 0.12, cellV + dv * 0.1, du * 0.76, dv * 0.8];
  }
  if (crtInset === "chip") {
    return [cellU + du * 0.28, cellV + dv * 0.06, du * 0.44, dv * 0.44];
  }
  if (crtInset) {
    return [cellU + du * 0.06, cellV + dv * 0.13, du * 0.88, dv * 0.74];
  }
  return [cellU, cellV, du, dv];
}

export function selectAniCraftFaceCell(
  artic: VocalArticSample | undefined,
  singing: boolean,
  timeSec: number,
  actionClip: string | null | undefined,
): number {
  const blink = clamp01(naturalBlinkAmountAt(timeSec, singing));
  const open = singing && artic ? clamp01(artic.open) : 0;
  const round = singing && artic ? clamp01(artic.round) : 0;
  const width = singing && artic ? clamp01(artic.lipWidth) : 0.5;
  const labio = singing && artic ? clamp01(artic.labiodental) : 0;
  const clip = (actionClip ?? "").toLowerCase();

  if (!singing) {
    if (blink > 0.48 || clip === "bow" || clip === "jump" || clip === "clap" || clip === "cheer") return 7;
    return 0;
  }
  if (open <= 0.025) return clip === "clap" ? 7 : 1;
  if (labio >= 0.45 && open < 0.44) return 2;
  if (round >= 0.62 && open < 0.56) return 6;
  if (round >= 0.36 && open >= 0.32) return 5;
  if (width >= 0.56 && open < 0.52) return 3;
  return open >= 0.3 ? 4 : 3;
}
