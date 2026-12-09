declare module "*/papercraft/assets/lib/paperkit-2d.js" {
  export function rng(seed?: number): () => number;
  export function toRGB(hex: string): [number, number, number];
  export function toHex(rgb: number[] | number, g?: number, b?: number): string;
  export function mix(a: string, b: string, t: number): string;
  export function shade(c: string, k: number): string;
  export function rgba(c: string, a: number): string;
  export const shape: Record<string, (...args: any[]) => [number, number][]>;
  export function printCard(pts: [number, number][], opts?: Record<string, any>): any;
  export function paperSheet(opts?: Record<string, any>): HTMLCanvasElement;
  export function normalMap(sheet: HTMLCanvasElement, strength?: number): HTMLCanvasElement;
}

declare module "*/papercraft/assets/lib/paperkit-3d.js" {
  import type * as THREE from "three";

  export interface PaperTextureSet {
    sheet: HTMLCanvasElement;
    map: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
    unitsPerTile: number;
  }

  export interface HingeHandle {
    group: THREE.Group;
    pivot: THREE.Group;
    spring: any;
    delay: number;
    wait: number;
    pending: boolean;
    open: number;
    onStart: ((h: HingeHandle) => void) | null;
    sway: number;
    set(open: number, delay?: number): void;
    reset(p?: number): void;
    update(dt: number): number;
    readonly p: number;
  }

  export const PAPER_LIGHT: {
    wrap: { value: number };
    leak: { value: THREE.Color };
    trans: { value: number };
    transTint: { value: THREE.Color };
  };

  export function paperTextures(renderer: any, opts?: Record<string, any>): PaperTextureSet;
  export function paperMaterial(opts?: Record<string, any>): THREE.MeshLambertMaterial;
  export function cloneMaterial<T extends THREE.Material>(m: T): T;
  export function edgeColorFor(printColor: string, core?: string): string;
  export function setPrintScale(k?: number): void;
  export function printScale(): number;
  export function makeCard(pts: [number, number][], opts?: Record<string, any>): THREE.Mesh;
  export function hinge(child: THREE.Object3D, opts?: Record<string, any>): HingeHandle;
  export function crossCard(pts: [number, number][], opts?: Record<string, any>): THREE.Group;
  export function boxFold(opts?: Record<string, any>): THREE.Group;
  export function layeredCard(layers: any[], opts?: Record<string, any>): THREE.Group;
  export function fanCard(pts: [number, number][], opts?: Record<string, any>): THREE.Group;
  export function prismFold(footprint: [number, number][], opts?: Record<string, any>): THREE.Group;
  export function platform(opts?: Record<string, any>): THREE.Group;
  export function imageCard(img: CanvasImageSource, opts?: Record<string, any>): THREE.Group;
}
