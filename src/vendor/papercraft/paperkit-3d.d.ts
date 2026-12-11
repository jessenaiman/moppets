import type * as THREE from "three";

export interface PaperTextureBundle {
  sheet: HTMLCanvasElement;
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  unitsPerTile: number;
}

export interface PaperLightUniforms {
  wrap: { value: number };
  leak: { value: THREE.Color };
  trans: { value: number };
  transTint: { value: THREE.Color };
}

export interface HingeHandle {
  group: THREE.Group;
  spring: { p: number; v: number; target: number; reset(p?: number): void };
  sway: number;
  set(open: 0 | 1, delay?: number): void;
  reset(p?: number): void;
  update(dt: number): void;
}

export interface ImageCardOptions {
  height?: number;
  paper?: PaperTextureBundle | null;
  thickness?: number;
  back?: "kraft" | "mirror" | HTMLImageElement | HTMLCanvasElement;
  backColor?: string | null;
  edgeColor?: string | null;
  alphaTest?: number;
  flipX?: boolean;
  contact?: number;
  tooth?: number;
  maxPx?: number;
  cross?: boolean;
  angle?: number;
  rim?: number;
  rimLight?: [number, number];
}

export interface HingeOptions {
  at?: THREE.Vector3;
  yaw?: number;
  open?: number;
  size?: number;
  flat?: number;
  rest?: number;
  delay?: number;
}

export declare const PAPER_LIGHT: PaperLightUniforms;
export declare function paperTextures(
  renderer: THREE.WebGLRenderer,
  opts?: {
    color?: string;
    seed?: number;
    size?: number;
    unitsPerTile?: number;
    normalStrength?: number;
    fibres?: number;
    mottle?: number;
  },
): PaperTextureBundle;
export declare function imageCard(img: HTMLImageElement | HTMLCanvasElement, opts?: ImageCardOptions): THREE.Group;
export declare function hinge(child: THREE.Object3D, opts?: HingeOptions): HingeHandle;
