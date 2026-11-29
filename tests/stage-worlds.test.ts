import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { CAST_MANIFEST } from "../src/choir/castManifest.ts";
import { parseSongFile, printSongFile } from "../src/choir/songFile.ts";
import { buildSong, SONGBOOK } from "../src/choir/songbook.ts";
import { CaravanSetpiece3D, CARAVAN_DECK_BASE_Y, CARAVAN_SADDLE_BASE_Y } from "../src/stage/caravanSetpiece3D.ts";
import { resolve3DClipName, sanitizeThreeAnimationClip } from "../src/stage/actors3D.ts";
import { simulateStageAutopilot } from "../src/stage/stageAutopilot.ts";
import {
  getSurfaceSampleAt,
  PLAYROOM_RISER_TOP_Y,
  resolveStageCollisions,
  STUDIO_RISER_CENTER_Z,
} from "../src/stage/stageSurface.ts";
import { isStageWorldId, resolveStageWorld, STAGE_WORLD_LIST } from "../src/stage/stageWorlds.ts";
import { measures } from "../src/choir/meter.ts";
import { CAST } from "../src/choir/voices.ts";
import { buildVideoProject } from "../src/choir/videoProject.ts";
import { planCompleteSongCamera, evaluatePlannedCamera } from "../src/stage/cinemaDirector.ts";
import { canopyPerformance, tallyPerformanceCel } from "../src/stage/canopyPerformance.ts";
import { canopySurface } from "../src/stage/worlds/canopyWorld3D.ts";
import { CANOPY_PERCHES, getSongCastSpec, resolveRiserCastIds } from "../src/choir/songCasting.ts";
import { defaultWorldForSong } from "../src/stage/stageGrooveAndFormation.ts";
import { pageSurfaceY, StorybookSetpiece3D, STORYBOOK_WIDTH } from "../src/stage/storybookSetpiece3D.ts";

describe("S-54 3D stage worlds & setpieces", () => {
  test("STAGE_WORLD_LIST contains all StageWorldId specs", () => {
    expect(STAGE_WORLD_LIST.map((w) => w.id)).toEqual([
      "theater",
      "caravan",
      "storybook",
      "cosmic",
      "playroom",
      "canopy",
      "makers-bridge",
    ]);
    for (const spec of STAGE_WORLD_LIST) {
      expect(isStageWorldId(spec.id)).toBe(true);
      expect(resolveStageWorld(spec.id).shortLabel.length).toBeGreaterThan(0);
      expect(spec.label.length).toBeGreaterThan(0);
    }
    expect(isStageWorldId("unknown")).toBe(false);
    expect(resolveStageWorld("unknown").id).toBe("theater");
  });

  test("CaravanSetpiece3D grounds riders on wagon deck, horse saddle, and meadow floor", () => {
    const caravan = new CaravanSetpiece3D();

    const deckAtRest = caravan.getSurfaceAt(-0.65, -0.15);
    expect(deckAtRest?.surfaceId).toBe("wagon");
    expect(deckAtRest?.y).toBeCloseTo(CARAVAN_DECK_BASE_Y, 4);

    const saddleAtRest = caravan.getSurfaceAt(2.35, -0.1);
    expect(saddleAtRest?.surfaceId).toBe("wagon");
    expect(saddleAtRest?.y).toBeCloseTo(CARAVAN_SADDLE_BASE_Y, 4);

    const outside = caravan.getSurfaceAt(6.5, 3.0);
    expect(outside?.surfaceId).toBe("floor");
    expect(outside?.y).toBe(0);

    // Beat bounce + horn break lifts wagon deck & saddle synchronously
    caravan.update({
      timeSec: 1.25,
      beat: 2.5,
      voiceEnergy: 0.7,
      sectionName: "[horn break]",
      lightingEnabled: true,
      lightingMood: "encore-surge",
    });
    const deckBouncing = caravan.getSurfaceAt(-0.65, -0.15);
    expect(deckBouncing?.surfaceId).toBe("wagon");
    expect(deckBouncing!.y).toBeGreaterThan(CARAVAN_DECK_BASE_Y);

    // 4-cast Cardboard Horse slots stay well inside carriage bed [-2.85, +1.55] x [-1.05, +0.75]
    const slots = CaravanSetpiece3D.getRiderSlots(4, 0);
    expect(slots.downstage).toHaveLength(4);
    for (const s of slots.downstage) {
      expect(s.baseX).toBeGreaterThanOrEqual(-2.65);
      expect(s.baseX).toBeLessThanOrEqual(1.38);
      expect(s.baseZ).toBeGreaterThanOrEqual(-0.9);
      expect(s.baseZ).toBeLessThanOrEqual(0.62);
    }

    caravan.dispose();
  });

  test("StorybookSetpiece3D exposes curved pageSurfaceY + curved normals & animates page turn", () => {
    const book = new StorybookSetpiece3D();

    const spine = book.getSurfaceAt(0, 0.2);
    expect(spine?.surfaceId).toBe("book");
    expect(spine?.y).toBeCloseTo(pageSurfaceY(0, STORYBOOK_WIDTH), 5);
    expect(spine?.normalY).toBeCloseTo(1, 3);

    const rightPage = book.getSurfaceAt(2.4, 0.4);
    expect(rightPage?.surfaceId).toBe("book");
    expect(rightPage?.y).toBeCloseTo(pageSurfaceY(2.4, STORYBOOK_WIDTH), 5);
    expect(rightPage?.y).toBeGreaterThan(spine!.y);
    expect(Math.hypot(rightPage!.normalX, rightPage!.normalY, rightPage!.normalZ)).toBeCloseTo(1, 5);

    const offBook = book.getSurfaceAt(8.5, 0);
    expect(offBook?.surfaceId).toBe("floor");
    expect(offBook?.y).toBe(0);

    // Scene transition triggers 3D vertex-curled leaf turn across ~0.75s
    book.update({
      timeSec: 0.1,
      dt: 0.016,
      beat: 0.5,
      voiceEnergy: 0.2,
      songTitle: "Bible · Folio",
      sceneIndex: 1,
      sectionName: "Opening",
      lightingEnabled: true,
      lightingMood: "warm-spotlight",
    });
    book.update({
      timeSec: 1.0,
      dt: 0.25,
      beat: 4.0,
      voiceEnergy: 0.6,
      songTitle: "Bible · Folio",
      sceneIndex: 2,
      sectionName: "Waltz Belt",
      lightingEnabled: true,
      lightingMood: "arena-lit",
    });

    book.dispose();
  });

  test("stageSurface & stageAutopilot honor customSurface, playroom riser, and prop suppression", () => {
    const caravan = new CaravanSetpiece3D();
    const customSample = getSurfaceSampleAt(-0.65, -0.15, {
      worldId: "caravan",
      showRiser: false,
      riserWidth: 4,
      riserTopY: 0.28,
      props: [],
      customSurface: (x, z) => caravan.getSurfaceAt(x, z),
    });
    expect(customSample.surfaceId).toBe("wagon");
    expect(customSample.y).toBeCloseTo(CARAVAN_DECK_BASE_Y, 4);
    caravan.dispose();

    const playRiserSample = getSurfaceSampleAt(0, STUDIO_RISER_CENTER_Z, {
      worldId: "playroom",
      showRiser: true,
      riserWidth: 4.5,
      riserTopY: PLAYROOM_RISER_TOP_Y,
      props: [],
    });
    expect(playRiserSample.surfaceId).toBe("riser");
    expect(playRiserSample.y).toBeCloseTo(PLAYROOM_RISER_TOP_Y, 5);

    // Storybook collision resolution pushes actors clear of upstage Lantern Gatehouse (0, -1.65)
    const pushed = resolveStageCollisions([{ x: 0, z: -1.6, onRiser: false }], {
      worldId: "storybook",
      showRiser: false,
      riserWidth: 4,
    });
    expect(Math.hypot(pushed[0]!.x - 0, pushed[0]!.z - -1.65)).toBeGreaterThanOrEqual(0.65);

    // Autopilot suppresses theater beat-pads on caravan & storybook
    const parsed = parseSongFile(readFileSync("songs/cardboard-horse.song", "utf8"), "songs/cardboard-horse.song");
    expect(parsed.kind).toBe("song");
    if (parsed.kind !== "song") return;
    const piece = buildSong(parsed.song);
    const caravanAp = simulateStageAutopilot(piece, "caravan", 90, 30);
    const storybookAp = simulateStageAutopilot(piece, "storybook", 90, 30);
    const theaterAp = simulateStageAutopilot(piece, "theater", 90, 30);
    expect(caravanAp[0]?.props.length).toBe(0);
    expect(storybookAp[0]?.props.length).toBe(0);
    expect(theaterAp[0]?.props.length).toBeGreaterThan(0);
  });

  test("resolve3DClipName maps extended Kimodo skit/stage cues natively when present and falls back cleanly when absent", () => {
    const fullCastClips = new Map(
      [
        "idle",
        "sing",
        "walk",
        "jump",
        "spin",
        "bow",
        "dance",
        "cheer",
        "clap",
        "wave",
        "laugh",
        "shrug",
        "gasp",
        "nod",
        "tilt",
        "sit",
        "sneak",
        "run",
        "strut",
        "conduct",
        "piano",
        "violin",
        "headbang",
        "croon",
        "yawn",
        "panic",
        "stagger",
      ].map((name) => [name, {} as never]),
    );

    const expectedNative: Array<[string, string]> = [
      ["laugh", "laugh"],
      ["chuckle", "laugh"],
      ["shrug", "shrug"],
      ["toaster-shrug", "shrug"],
      ["gasp", "gasp"],
      ["surprise", "gasp"],
      ["nod", "nod"],
      ["double nod", "nod"],
      ["tilt", "tilt"],
      ["think", "tilt"],
      ["sit", "sit"],
      ["sneak", "sneak"],
      ["run", "run"],
      ["strut", "strut"],
      ["conduct", "conduct"],
      ["piano", "piano"],
      ["violin", "violin"],
      ["headbang", "headbang"],
      ["croon", "croon"],
      ["yawn", "yawn"],
      ["sleep", "yawn"],
      ["panic", "panic"],
      ["stagger", "stagger"],
      ["bonk", "stagger"],
      ["applaud", "clap"],
    ];
    for (const [cue, expected] of expectedNative) {
      expect(resolve3DClipName(cue, false, fullCastClips)).toBe(expected);
    }

    const legacySixClips = new Map(
      ["idle", "sing", "walk", "jump", "spin", "bow"].map((name) => [name, {} as never]),
    );
    expect(resolve3DClipName("laugh", false, legacySixClips)).toBe("jump");
    expect(resolve3DClipName("shrug", false, legacySixClips)).toBe("jump");
    expect(resolve3DClipName("gasp", false, legacySixClips)).toBe("spin");
    expect(resolve3DClipName("nod", false, legacySixClips)).toBe("walk");
    expect(resolve3DClipName("tilt", false, legacySixClips)).toBe("spin");
    expect(resolve3DClipName("yawn", false, legacySixClips)).toBe("idle");
  });

  test("sanitizeThreeAnimationClip strips .scale, non-root .position, and horizontal XZ root drift", () => {
    const raw = new THREE.AnimationClip("walk_dirty", 1, [
      new THREE.VectorKeyframeTrack("pelvis.scale", [0, 1], [1.2, 1.2, 1.2, 1.8, 1.8, 1.8]),
      new THREE.VectorKeyframeTrack("upper_arm_L.position", [0, 1], [0.1, 0.2, 0.3, 0.6, 0.5, 0.9]),
      new THREE.VectorKeyframeTrack("pelvis.position", [0, 1], [0.05, 0.85, -0.02, 0.9, 1.05, 0.7]),
      new THREE.QuaternionKeyframeTrack("chest.quaternion", [0, 1], [0, 0, 0, 1, 0, 0.1, 0, 0.995]),
    ]);

    const clean = sanitizeThreeAnimationClip(raw);
    const names = clean.tracks.map((t) => t.name);
    expect(names).toEqual(["pelvis.position", "chest.quaternion"]);

    const rootPos = clean.tracks.find((t) => t.name === "pelvis.position")!;
    const expected = [0.05, 0.85, -0.02, 0.05, 1.05, -0.02];
    expect(rootPos.values.length).toBe(expected.length);
    for (let i = 0; i < expected.length; i++) {
      expect(rootPos.values[i]).toBeCloseTo(expected[i]!, 5);
    }
  });

  test("CAST_MANIFEST canonical heights anchor Tabby at 100 DU and Moonbell at 70 DU", () => {
    expect(CAST_MANIFEST.characters.moonbell?.heightDu).toBe(70);
    expect(CAST_MANIFEST.characters.moonbell?.scaleFactor).toBe(0.7);
    expect(CAST_MANIFEST.characters.tabby?.heightDu).toBe(100);
    expect(CAST_MANIFEST.characters.tabby?.scaleFactor).toBe(1);
    expect(CAST_MANIFEST.characters.hertz?.heightDu).toBe(150);
    expect(CAST_MANIFEST.characters.hertz?.scaleFactor).toBe(1.5);
    expect(CAST_MANIFEST.characters.gruff?.heightDu).toBe(200);
    expect(CAST_MANIFEST.characters.gruff?.scaleFactor).toBe(2);
  });
});
