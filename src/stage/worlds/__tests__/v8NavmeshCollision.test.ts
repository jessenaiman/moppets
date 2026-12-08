import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveMapWalkPosition } from "../../stageSurface.ts";
import {
  findNearbyV8Portal,
  resolveV8NavmeshWalkPosition,
  setV8NavmeshData,
  type V8NavmeshData,
} from "../v8NavmeshCollision.ts";

const NAVMESH_PATH = resolve(import.meta.dir, "../../../../public/worlds/studio-404/v8-rooms/studio-404-navmesh-collision.json");

describe("v8NavmeshCollision (4-level Studio 404 v8-rooms)", () => {
  let navData: V8NavmeshData;

  beforeAll(() => {
    navData = JSON.parse(readFileSync(NAVMESH_PATH, "utf-8")) as V8NavmeshData;
    setV8NavmeshData(navData);
  });

  afterAll(() => {
    setV8NavmeshData(null);
  });

  test("resolves all 4 canonical levels (B1, L1, L2, L3)", () => {
    const b1 = resolveV8NavmeshWalkPosition("s404-spark-pit", 7.8, -0.45, -3.208);
    expect(b1?.level).toBe("B1");
    expect(b1?.y).toBeCloseTo(-3.208, 3);

    const l1Lobby = resolveV8NavmeshWalkPosition("s404-habitat-map", 0.0, 26.55, -0.408);
    expect(l1Lobby?.level).toBe("L1");
    expect(l1Lobby?.y).toBeCloseTo(-0.408, 3);

    const l1Stage = resolveV8NavmeshWalkPosition("theater", 0.0, 0.0, 0.0);
    expect(l1Stage?.level).toBe("L1");
    expect(l1Stage?.y).toBeCloseTo(0.0, 3);

    const l2Club = resolveV8NavmeshWalkPosition("s404-club", 8.0, 0.85, 4.292);
    expect(l2Club?.level).toBe("L2");
    expect(l2Club?.y).toBeCloseTo(4.292, 3);

    const l3Bridge = resolveV8NavmeshWalkPosition("makers-bridge", 0.0, -2.15, 8.392);
    expect(l3Bridge?.level).toBe("L3");
    expect(l3Bridge?.y).toBeCloseTo(8.392, 3);
  });

  test("interpolates stairRamps smoothly between levels", () => {
    // STAIR-Z08-P03-TRAPDOOR runs from (9.0, -3.208, 1.85) to (9.0, 0.0, -2.15)
    const mid = resolveV8NavmeshWalkPosition("s404-spark-pit", 9.0, -0.15, -1.6);
    expect(mid?.surfaceId).toBe("stairs");
    expect(mid?.y).toBeCloseTo(-1.604, 2);
    expect(mid?.normalY).toBeGreaterThan(0.5);
  });

  test("pushes actors out of AABB colliders and finds nearby portal links", () => {
    const clavCenter = resolveV8NavmeshWalkPosition("theater", 3.55, 2.3, 0.0);
    expect(clavCenter).not.toBeNull();
    if (clavCenter) {
      const inside = clavCenter.x > 2.95 && clavCenter.x < 4.15 && clavCenter.z > 1.65 && clavCenter.z < 3.0;
      expect(inside).toBe(false);
    }

    const portalP11 = findNearbyV8Portal(0.0, 0.0, -6.05, 0.5);
    expect(portalP11?.portalId).toBe("P-11");
  });

  test("integrates with resolveMapWalkPosition without breaking non-Studio-404 worlds", () => {
    const padWalk = resolveMapWalkPosition("theater", 3.0, 2.0, { currentY: 0.0 });
    expect(padWalk.x).toBeLessThanOrEqual(4.5);
    expect(padWalk.z).toBeLessThanOrEqual(4.75);

    const clampWalk = resolveMapWalkPosition("theater", 99.0, 99.0, { currentY: 0.0 });
    expect(clampWalk.x).toBeLessThanOrEqual(5.5);
    expect(clampWalk.z).toBeLessThanOrEqual(5.01);

    const winterWalk = resolveMapWalkPosition("winter-farm", 0.0, 0.0);
    expect(Number.isFinite(winterWalk.x)).toBe(true);
    expect(Number.isFinite(winterWalk.y)).toBe(true);
    expect(Number.isFinite(winterWalk.z)).toBe(true);
  });
});
