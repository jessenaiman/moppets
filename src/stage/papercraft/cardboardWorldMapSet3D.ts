/**
 * 2.5D Cardboard Pop-Up World Map Landmark Miniatures (`cardboardWorldMapSet3D.ts` — `S-37`).
 *
 * Turns flat walkable overworld maps (`s404-habitat-map` & `farm-world-map`) into a physical
 * tabletop pop-up world set:
 *  - Mounts 5-layer `CutoutExtruder` die-cut cardboard architectural miniatures right behind each
 *    walkable portal ring, complete with selective HDR `emissiveMap` windows, CRT screens,
 *    `ON AIR` lamps, Edison string bulbs, and golden door cracks!
 *  - Combines the 8 CPU `vectorcraft-cli` flattened miniatures (`public/cast/sets/map-landmarks/*.webp`)
 *    with deterministic `Rough.js` + sepia-ink die-cut miniatures for all remaining studio & farm zones.
 *  - Supports optional looping living backdrop video/plate overrides (`S-37` Req 3) with zero core bundle bloat.
 */
import rough from "roughjs";
import * as THREE from "three";
import type { StageWorldId } from "../stageWorlds.ts";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import { loadProcessedCutoutTexturesAsync } from "./cardstockInkEdge.ts";
import { INK_SEPIA } from "./lineArtRig.ts";
import { PopupHinge } from "./popupMechanisms.ts";

interface LandmarkAssetSpec {
  readonly diffuseUrl: string;
  readonly emissiveUrl: string;
  readonly aspect: number;
  readonly heightM: number;
}

const VECTORCRAFT_LANDMARKS: Partial<Record<StageWorldId, LandmarkAssetSpec>> = {
  theater: {
    diffuseUrl: "/cast/sets/map-landmarks/loc-01-stage.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-01-stage-emissive.webp",
    aspect: 480 / 384,
    heightM: 1.05,
  },
  "s404-control-booth": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-02-booth.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-02-booth-emissive.webp",
    aspect: 328 / 384,
    heightM: 1.22,
  },
  "s404-crt-riser": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-03-crts.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-03-crts-emissive.webp",
    aspect: 252 / 384,
    heightM: 1.28,
  },
  "s404-workbench": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-04-avcart.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-04-avcart-emissive.webp",
    aspect: 288 / 384,
    heightM: 1.15,
  },
  "s404-auditorium": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-05-doors.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-05-doors-emissive.webp",
    aspect: 328 / 384,
    heightM: 1.24,
  },
  "makers-bridge": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-10-bridge.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-10-bridge-emissive.webp",
    aspect: 332 / 384,
    heightM: 1.26,
  },
  storybook: {
    diffuseUrl: "/cast/sets/map-landmarks/portal-storybook.webp",
    emissiveUrl: "/cast/sets/map-landmarks/portal-storybook-emissive.webp",
    aspect: 476 / 384,
    heightM: 1.02,
  },
  cosmic: {
    diffuseUrl: "/cast/sets/map-landmarks/portal-cosmic.webp",
    emissiveUrl: "/cast/sets/map-landmarks/portal-cosmic-emissive.webp",
    aspect: 356 / 384,
    heightM: 1.12,
  },
  "s404-club": {
    diffuseUrl: "/cast/sets/map-landmarks/s404-loc07-club.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-loc07-club-emissive.webp",
    aspect: 412 / 384,
    heightM: 1.12,
  },
  "s404-spark-pit": {
    diffuseUrl: "/cast/sets/map-landmarks/s404-loc08-spark-pit.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-loc08-spark-pit-emissive.webp",
    aspect: 376 / 384,
    heightM: 1.06,
  },
  "s404-quiet-box": {
    diffuseUrl: "/cast/sets/map-landmarks/s404-loc09-quiet-box.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-loc09-quiet-box-emissive.webp",
    aspect: 372 / 384,
    heightM: 1.16,
  },
  "s404-deep-stacks": {
    diffuseUrl: "/cast/sets/map-landmarks/s404-loc11-deep-stacks.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-loc11-deep-stacks-emissive.webp",
    aspect: 328 / 384,
    heightM: 1.28,
  },
  playroom: {
    diffuseUrl: "/cast/sets/map-landmarks/s404-portal-playroom.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-portal-playroom-emissive.webp",
    aspect: 368 / 384,
    heightM: 1.02,
  },
  canopy: {
    diffuseUrl: "/cast/sets/map-landmarks/s404-portal-canopy.webp",
    emissiveUrl: "/cast/sets/map-landmarks/s404-portal-canopy-emissive.webp",
    aspect: 380 / 384,
    heightM: 1.14,
  },
  "farm-world-map": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-02-barn.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-02-barn-emissive.webp",
    aspect: 428 / 384,
    heightM: 1.12,
  },
  "s404-habitat-map": {
    diffuseUrl: "/cast/sets/map-landmarks/loc-01-stage.webp",
    emissiveUrl: "/cast/sets/map-landmarks/loc-01-stage-emissive.webp",
    aspect: 480 / 384,
    heightM: 1.08,
  },
  "farmhouse-porch": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-01-porch.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-01-porch-emissive.webp",
    aspect: 428 / 384,
    heightM: 1.14,
  },
  "winter-farm": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-02-barn.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-02-barn-emissive.webp",
    aspect: 428 / 384,
    heightM: 1.24,
  },
  "frosty-fields": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-03-furrows.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-03-furrows-emissive.webp",
    aspect: 276 / 384,
    heightM: 1.06,
  },
  "oak-cow-pasture": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-05-pasture.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-05-pasture-emissive.webp",
    aspect: 436 / 384,
    heightM: 1.16,
  },
  "hilltop-bell-pavilion": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-06-bell-hill.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-06-bell-hill-emissive.webp",
    aspect: 348 / 384,
    heightM: 1.18,
  },
  "baking-cottage": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-08-cottage.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-08-cottage-emissive.webp",
    aspect: 408 / 384,
    heightM: 1.16,
  },
  "school-playground": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-10-school.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-10-school-emissive.webp",
    aspect: 460 / 384,
    heightM: 1.18,
  },
  "duck-pond-bridge": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-14-duck-pond.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-14-duck-pond-emissive.webp",
    aspect: 460 / 384,
    heightM: 1.04,
  },
  "pig-pen-yard": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-15-pig-pen.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-15-pig-pen-emissive.webp",
    aspect: 464 / 384,
    heightM: 1.02,
  },
  "horse-stable-corral": {
    diffuseUrl: "/cast/sets/map-landmarks/farm-16-horse-stable.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-16-horse-stable-emissive.webp",
    aspect: 416 / 384,
    heightM: 1.14,
  },
  caravan: {
    diffuseUrl: "/cast/sets/map-landmarks/farm-portal-caravan.webp",
    emissiveUrl: "/cast/sets/map-landmarks/farm-portal-caravan-emissive.webp",
    aspect: 416 / 384,
    heightM: 1.1,
  },
};

function buildProceduralLandmarkTextures(
  targetWorldId: StageWorldId,
  label: string,
  accentHex: string,
): { diffuse: THREE.CanvasTexture; emissive: THREE.CanvasTexture; aspect: number; heightM: number } | null {
  if (typeof document === "undefined") return null;
  const W = 288;
  const H = 320;
  const diffC = document.createElement("canvas");
  diffC.width = W;
  diffC.height = H;
  const ctx = diffC.getContext("2d");

  const emisC = document.createElement("canvas");
  emisC.width = W;
  emisC.height = H;
  const ectx = emisC.getContext("2d");

  if (!ctx || !ectx) return null;
  const rc = rough.canvas(diffC);
  ectx.fillStyle = "#000000";
  ectx.fillRect(0, 0, W, H);

  // Matte cardstock plate with thin dark-brown cut line (`#221712`) — ZERO white sticker halo
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.roundRect(30, 34, W - 60, H - 46, 16);
  ctx.fillStyle = "#5D4532";
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = INK_SEPIA;
  ctx.stroke();
  ctx.restore();

  const seedBase = targetWorldId.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);

  if (targetWorldId === "s404-club") {
    // Stacked black road cases + glowing warm festoon string bulbs!
    rc.rectangle(42, 128, 96, 152, { seed: seedBase + 1, fill: "#282A30", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.2 });
    rc.rectangle(144, 152, 102, 128, { seed: seedBase + 2, fill: "#32353E", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.2 });
    ctx.strokeStyle = INK_SEPIA;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(44, 72);
    ctx.quadraticCurveTo(144, 112, 244, 68);
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const bx = 64 + i * 40;
      const by = 82 + Math.sin((i / 4) * Math.PI) * 18;
      for (const tgt of [ctx, ectx]) {
        tgt.fillStyle = "#FFD678";
        tgt.beginPath();
        tgt.arc(bx, by, 8, 0, Math.PI * 2);
        tgt.fill();
      }
    }
  } else if (targetWorldId === "s404-spark-pit") {
    // Under-bench electronics nook + glowing emerald phosphor oscilloscope!
    rc.rectangle(38, 86, 212, 194, { seed: seedBase + 3, fill: "#3E3228", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.4 });
    rc.rectangle(72, 126, 144, 96, { seed: seedBase + 4, fill: "#0B2118", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.0 });
    for (const tgt of [ctx, ectx]) {
      tgt.strokeStyle = "#5CFF9D";
      tgt.lineWidth = 4;
      tgt.beginPath();
      for (let x = 0; x <= 120; x += 6) {
        const y = 174 + Math.sin((x / 120) * Math.PI * 4) * 22;
        if (x === 0) tgt.moveTo(84 + x, y);
        else tgt.lineTo(84 + x, y);
      }
      tgt.stroke();
    }
  } else if (targetWorldId === "s404-quiet-box") {
    // Blue-charcoal acoustic wedge-foam vocal booth + warm interior lamp!
    rc.rectangle(46, 62, 196, 218, { seed: seedBase + 5, fill: "#223046", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.5 });
    rc.rectangle(68, 86, 152, 172, { seed: seedBase + 6, fill: "#162030", fillStyle: "cross-hatch", hachureGap: 8, stroke: INK_SEPIA, strokeWidth: 2.4 });
    for (const tgt of [ctx, ectx]) {
      tgt.fillStyle = "#9CC4FF";
      tgt.beginPath();
      tgt.arc(144, 114, 14, 0, Math.PI * 2);
      tgt.fill();
    }
  } else if (targetWorldId === "s404-deep-stacks") {
    // Tall VHS archive shelves + brass pneumatic tubes!
    rc.rectangle(44, 58, 128, 222, { seed: seedBase + 7, fill: "#5C422E", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 3.4 });
    for (const px of [190, 218]) {
      rc.rectangle(px, 52, 20, 228, { seed: seedBase + px, fill: "#D4A44E", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 2.8 });
    }
    for (const tgt of [ctx, ectx]) {
      tgt.fillStyle = "#FFE094";
      tgt.fillRect(193, 128, 14, 28);
    }
  } else {
    // Cozy snow-dusted gable cottage / backlot portal arch with glowing amber windows!
    const isFarm = targetWorldId.includes("farm") || targetWorldId.includes("pasture") || targetWorldId.includes("pond") || targetWorldId.includes("pig") || targetWorldId.includes("stable") || targetWorldId.includes("cottage") || targetWorldId.includes("bell") || targetWorldId.includes("frosty") || targetWorldId.includes("school");
    rc.rectangle(48, 124, 192, 156, {
      seed: seedBase + 10,
      fill: isFarm ? "#A84238" : "#4A3A30",
      fillStyle: "solid",
      stroke: INK_SEPIA,
      strokeWidth: 3.4,
    });
    rc.polygon(
      [
        [34, 128],
        [144, 52],
        [254, 128],
      ],
      {
        seed: seedBase + 11,
        fill: isFarm ? "#F5F7FA" : accentHex,
        fillStyle: "solid",
        stroke: INK_SEPIA,
        strokeWidth: 3.4,
      },
    );
    for (const wx of [78, 166]) {
      rc.rectangle(wx, 158, 44, 46, { seed: seedBase + wx, fill: "#FFE294", fillStyle: "solid", stroke: INK_SEPIA, strokeWidth: 2.6 });
      ectx.fillStyle = "#FFD678";
      ectx.fillRect(wx + 4, 162, 36, 38);
    }
  }

  // Bottom brass-tinted nameplate strip (compact short title)
  const shortTitle = label.replace(/^LOC-\d+\s+/, "").replace(/^\d+\s+/, "").slice(0, 16);
  ctx.fillStyle = "#241C17";
  ctx.strokeStyle = INK_SEPIA;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(42, H - 42, W - 84, 26, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#E8D6B8";
  ctx.font = "bold 13px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(shortTitle.toUpperCase(), W * 0.5, H - 29);

  const diffuse = new THREE.CanvasTexture(diffC);
  diffuse.colorSpace = THREE.SRGBColorSpace;
  const emissive = new THREE.CanvasTexture(emisC);
  emissive.colorSpace = THREE.SRGBColorSpace;
  return { diffuse, emissive, aspect: W / H, heightM: 0.96 };
}

let sharedMapLandmarkExtruder: CutoutExtruder | null = null;
function getLandmarkExtruder(): CutoutExtruder {
  sharedMapLandmarkExtruder ??= new CutoutExtruder({ thickness: 0.046 });
  return sharedMapLandmarkExtruder;
}

export interface MountedMapLandmark {
  readonly group: THREE.Group;
  readonly card: ExtrudedCardGroup;
  readonly hinge: PopupHinge;
  readonly ownedTextures: readonly THREE.Texture[];
}

export function createMapPortalCardboardLandmark(params: {
  readonly portalId: string;
  readonly targetWorldId: StageWorldId;
  readonly label: string;
  readonly colorHex: string;
  readonly x: number;
  readonly z: number;
  readonly foldLayer?: number;
}): MountedMapLandmark | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  const extruder = getLandmarkExtruder();
  const vcSpec = VECTORCRAFT_LANDMARKS[params.targetWorldId];
  const ownedTextures: THREE.Texture[] = [];
  let card: ExtrudedCardGroup;

  if (vcSpec) {
    const owned = ownedTextures;
    let placeholderTex: THREE.CanvasTexture | null = null;
    placeholderTex = loadProcessedCutoutTexturesAsync(
      vcSpec.diffuseUrl,
      vcSpec.emissiveUrl,
      ({ diffuse, emissive }) => {
        if (!card.parent) {
          diffuse.dispose();
          emissive?.dispose();
          return;
        }
        extruder.updateCardTexture(card, diffuse);
        if (emissive) {
          card.userData.frontMat.emissiveMap = emissive;
          card.userData.frontMat.needsUpdate = true;
        }
        card.visible = true;
        owned.push(diffuse);
        if (emissive) owned.push(emissive);
        placeholderTex?.dispose();
        placeholderTex = null;
      },
      { maxPeelPx: 26, lumaMin: 160, chromaMax: 60, addCutEdge: true },
    );

    card = extruder.createCard({
      texture: placeholderTex,
      emissiveMap: null,
      emissiveIntensity: 1.75,
      aspect: vcSpec.aspect,
      height: vcSpec.heightM,
      thickness: 0.048,
      anchor: "bottom",
      castShadow: true,
      receiveShadow: true,
    });
    card.visible = false;
  } else {
    const built = buildProceduralLandmarkTextures(params.targetWorldId, params.label, params.colorHex);
    if (!built) return null;
    ownedTextures.push(built.diffuse, built.emissive);
    card = extruder.createCard({
      texture: built.diffuse,
      emissiveMap: built.emissive,
      emissiveIntensity: 1.65,
      aspect: built.aspect,
      height: built.heightM,
      thickness: 0.044,
      anchor: "bottom",
      castShadow: true,
      receiveShadow: true,
    });
  }

  card.userData.frontMesh.userData.mapPortalId = params.portalId;
  card.userData.frontMesh.userData.mapPortalTarget = params.targetWorldId;

  const holder = new THREE.Group();
  holder.name = `MapCardboardLandmark:${params.portalId}`;
  holder.rotation.order = "YXZ";
  // Stand slightly upstage (`z - 0.56m`) of the walkable portal ring so actors step onto the ring cleanly
  holder.position.set(params.x, 0, params.z - 0.56);
  // Subtle inward yaw toward center aisle for miniature diorama staging
  holder.rotation.y = Math.max(-0.28, Math.min(0.28, -params.x * 0.045));

  const hingeNode = new THREE.Group();
  hingeNode.name = `MapCardboardHinge:${params.portalId}`;
  hingeNode.rotation.order = "YXZ";
  hingeNode.add(card);
  holder.add(hingeNode);

  const hinge = new PopupHinge(hingeNode, {
    foldLayer: params.foldLayer ?? 0,
    baseY: 0,
    restAngle: 0,
    initiallyUp: true,
  });

  return { group: holder, card, hinge, ownedTextures };
}
