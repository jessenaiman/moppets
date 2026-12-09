/**
 * Declarative Studio 404 v8-rooms (`1 DU = 2.54 mm`) room, platform & wall specs (`<120 LOC`).
 */
import { shape as P2shape } from "../../../.agents/skills/papercraft/assets/lib/paperkit-2d.js";
import {
  archWallOutline,
  paintAuditoriumCarpet,
  paintBoothConsoleDeck,
  paintCardboardWall,
  paintCrtFace,
  paintRiserFront,
  paintWoodPlanks,
  type PaperPaintFn,
} from "./studio404PaperPrints.ts";

export interface PaperFloorSpec {
  readonly w: number; readonly d: number;
  readonly x: number; readonly y: number; readonly z: number;
  readonly seed: number; readonly paint: PaperPaintFn;
}

export interface PaperPlatformSpec {
  readonly w: number; readonly d: number; readonly h: number;
  readonly x: number; readonly y: number; readonly z: number; readonly yaw: number;
  readonly support: boolean; readonly seed: number; readonly delay: number;
  readonly paints: { face: PaperPaintFn; deck: PaperPaintFn; support?: PaperPaintFn };
}

export interface PaperWallSpec {
  readonly pts: [number, number][];
  readonly holes?: [number, number][][];
  readonly x: number; readonly y?: number; readonly z: number; readonly yaw: number;
  readonly seed: number; readonly delay: number; readonly layer: number;
  readonly base: string; readonly accent: string; readonly cutaway?: boolean;
}

export interface PaperPrismSpec {
  readonly fp: [number, number][]; readonly h: number;
  readonly x: number; readonly z: number; readonly seed: number; readonly delay: number;
  readonly wallPaint: PaperPaintFn; readonly roofPaint: PaperPaintFn; readonly useWave?: boolean;
}

const INK_DARK = "#2c1e16";

export const S404_WING_FLOORS: readonly PaperFloorSpec[] = [
  { w: 11.1, d: 3.4, x: 0, y: -0.02, z: -7.75, seed: 102, paint: paintWoodPlanks("#7c5c3e", 5) },
  { w: 5.5, d: 11.4, x: -8.3, y: -0.02, z: -0.35, seed: 103, paint: paintWoodPlanks("#816042", 8) },
  { w: 5.5, d: 11.4, x: 8.3, y: -0.02, z: -0.35, seed: 104, paint: paintWoodPlanks("#7a593c", 8) },
  { w: 10.8, d: 1.95, x: 0, y: -0.02, z: 5.975, seed: 105, paint: paintWoodPlanks("#7f5d3e", 4) },
  { w: 15.8, d: 10.65, x: 0, y: -0.428, z: 27.02, seed: 106, paint: paintWoodPlanks("#916f4f", 7) },
  { w: 16.0, d: 9.95, x: 0, y: -0.02, z: -14.42, seed: 107, paint: paintWoodPlanks("#6f5238", 8) },
  { w: 15.8, d: 14.8, x: 0, y: -0.778, z: 14.3, seed: 108, paint: paintAuditoriumCarpet() },
];

export const S404_PLATFORMS: readonly PaperPlatformSpec[] = [
  {
    w: 2.2, d: 1.05, h: 0.78, x: -7.55, y: 0, z: 2.75, yaw: Math.PI * 0.5, support: true, seed: 204, delay: 0.08,
    paints: { face: paintCardboardWall("#353c42", "#d9c7a6"), deck: paintBoothConsoleDeck(), support: paintCardboardWall("#49382a", INK_DARK) },
  },
  {
    w: 2.4, d: 1.05, h: 0.82, x: 8.65, y: 0, z: 2.6, yaw: -Math.PI * 0.5, support: true, seed: 207, delay: 0.12,
    paints: { face: paintCardboardWall("#7c5b3d", "#e2b857"), deck: paintWoodPlanks("#8c6947", 4), support: paintCardboardWall("#5b4129", INK_DARK) },
  },
  ...[0, 1, 2, 3].map((s): PaperPlatformSpec => ({
    w: 2.6, d: 0.36, h: 0.18, x: 0, y: -0.758 + s * 0.185, z: 8.15 - s * 0.34, yaw: 0,
    support: false, seed: 220 + s, delay: 0.05 * s,
    paints: { face: paintWoodPlanks("#6f5035", 2), deck: paintWoodPlanks("#856242", 2) },
  })),
];

export const S404_WALLS: readonly PaperWallSpec[] = [
  { pts: P2shape.rect(16.6, 2.55), x: -11.12, z: -1.25, yaw: Math.PI * 0.5, base: "#4c3b2c", accent: "#d9c39e", seed: 301, delay: 0.02, layer: 3 },
  { pts: P2shape.rect(16.6, 2.55), x: 11.12, z: -1.25, yaw: -Math.PI * 0.5, base: "#4c3b2c", accent: "#d9c39e", seed: 302, delay: 0.04, layer: 3 },
  { pts: archWallOutline(22.24, 2.55, [{ x0: -1.65, x1: 1.65, h: 2.25 }]), x: 0, z: -9.52, yaw: 0, base: "#4b3a2b", accent: "#d9c39e", seed: 303, delay: 0.06, layer: 4 },
  // West divider (yaw=+PI/2 -> worldZ = -0.35 - localX): open P-02, P-17 doorways + Control Booth window hole
  {
    pts: archWallOutline(11.4, 2.38, [{ x0: -4.8, x1: -3.8, h: 2.1 }, { x0: 1.0, x1: 5.6, h: 2.15 }]),
    holes: [[[-3.0, 0.92], [0.2, 0.92], [0.2, 1.98], [-3.0, 1.98]]],
    x: -5.5, z: -0.35, yaw: Math.PI * 0.5, base: "#7a593c", accent: "#e5c16c", seed: 304, delay: 0.1, layer: 2,
  },
  // East divider (yaw=-PI/2 -> worldZ = -0.35 + localX): wide P-18 opening into Workbench
  { pts: archWallOutline(11.4, 2.38, [{ x0: -4.25, x1: 4.0, h: 2.18 }]), x: 5.5, z: -0.35, yaw: -Math.PI * 0.5, base: "#2e3740", accent: "#d9c39e", seed: 305, delay: 0.12, layer: 2 },
  { pts: P2shape.rect(4.2, 2.05), x: -7.8, z: -1.08, yaw: 0, base: "#6d4e34", accent: "#e2b857", seed: 306, delay: 0.14, layer: 2 },
  { pts: P2shape.rect(4.2, 2.05), x: -7.8, z: 4.45, yaw: Math.PI, base: "#6d4e34", accent: "#e2b857", seed: 307, delay: 0.15, layer: 2, cutaway: true },
  { pts: P2shape.rect(14.8, 2.2), x: -7.95, y: -0.758, z: 14.3, yaw: Math.PI * 0.5, base: "#4c3b2c", accent: "#8c2d2b", seed: 308, delay: 0.08, layer: 3, cutaway: true },
  { pts: P2shape.rect(14.8, 2.2), x: 7.95, y: -0.758, z: 14.3, yaw: -Math.PI * 0.5, base: "#4c3b2c", accent: "#8c2d2b", seed: 309, delay: 0.08, layer: 3, cutaway: true },
  { pts: P2shape.rect(9.8, 2.2), x: -8.05, z: -14.4, yaw: Math.PI * 0.5, base: "#4c3b2c", accent: "#d9c39e", seed: 310, delay: 0.08, layer: 3 },
  { pts: P2shape.rect(9.8, 2.2), x: 8.05, z: -14.4, yaw: -Math.PI * 0.5, base: "#4c3b2c", accent: "#d9c39e", seed: 311, delay: 0.08, layer: 3 },
  { pts: P2shape.rect(16.1, 2.2), x: 0, z: -19.4, yaw: 0, base: "#4c3b2c", accent: "#d9c39e", seed: 312, delay: 0.08, layer: 4 },
  // Seal step riser between auditorium carpet (-0.778m) and lobby floor (-0.428m)
  { pts: P2shape.rect(15.8, 0.37), x: 0, y: -0.778, z: 21.69, yaw: Math.PI, base: "#5e432c", accent: "#8c2d2b", seed: 313, delay: 0.06, layer: 3 },
];

export const S404_PRISMS: readonly PaperPrismSpec[] = [
  // Solid 4-wall drum riser sitting flush at Y=0..0.297 (zero open sides or hover shadow gap)
  {
    fp: [[-1.22, 0.915], [1.22, 0.915], [1.22, -0.915], [-1.22, -0.915]],
    h: 0.297, x: 0, z: -3.365, seed: 201, delay: 0.04,
    wallPaint: paintRiserFront(), roofPaint: paintWoodPlanks("#856242", 4),
  },
  ...[-4.45, -2.65, 2.65, 4.45].map((bx, i): PaperPrismSpec => ({
    fp: [[-0.76, 0.28], [0.76, 0.28], [0.76, -0.28], [-0.76, -0.28]],
    h: 2.25, x: bx, z: -6.32, seed: 510 + i, delay: 0.16 + i * 0.03,
    wallPaint: paintCrtFace(), roofPaint: paintCardboardWall("#493d32", INK_DARK), useWave: true,
  })),
  ...[-4.4, -2.2, 2.2, 4.4].map((ax, i): PaperPrismSpec => ({
    fp: [[-0.42, 2.2], [0.42, 2.2], [0.42, -2.2], [-0.42, -2.2]],
    h: 1.95, x: ax, z: -14.5, seed: 600 + i, delay: 0.12 + i * 0.03,
    wallPaint: paintCardboardWall("#7d5b3d", "#e8be5d"), roofPaint: paintCardboardWall("#5c432d", INK_DARK),
  })),
];
