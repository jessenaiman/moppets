/**
 * Canon VectorCraft Cutout + Line-Art Cardstock Painter (`comicCutoutPainter.ts`).
 *
 * Renders each Studio 404 Moppet from its CPU VectorCraft-flattened canon die-cut illustration
 * (`public/cast/<id>/cardboard-cutout.webp`, `castCutoutSpecs.ts`) — or a Farm/Guest character's
 * canon hero cutout — onto a 5-layer `CutoutExtruder` cardstock surface, layered with:
 *  - Live 60 fps CHIMERA vocal-tract viseme mouths (`open`, `jaw`, `round`, `lipWidth`, `labiodental`, `f0`),
 *  - Natural blinks & happy `^ ^` cue/singing eye arcs anchored to ruler-measured canon coordinates,
 *  - Independent twin-ring audio telemetry on Neon (`S-14`: left cyan = pitch/voicing, right magenta = level/open),
 *  - Twin `04:04` green VFD counters on Tracker & live phosphor oscilloscope waveform mouth on Ozzi,
 *  - Separate hinged secondary cardboard prop card drawn with `lineArtRig.ts` open double-stroke sepia ink.
 */
import * as THREE from "three";
import { canonicalCastId } from "../../choir/castManifest.ts";
import { clamp, clamp01, type VocalArticSample } from "../actors/actorShared.ts";
import { naturalBlinkAmountAt } from "../visemeMapper.ts";
import {
  getCardboardSheetAtlasSpec,
  getCastCutoutSpec,
  getCastLandmarkRig,
  getCastMaskPoints,
  type CardboardCelMeta,
  type CastCutoutSpec,
  type CutoutPropKind,
} from "./castCutoutSpecs.ts";
import {
  drawCasterWheelLeg,
  drawInkBoot,
  drawOpenDoubleStrokeLimb,
  drawTentacleWave,
  drawTurnedWoodLeg,
  INK_SEPIA,
  PAPER_CREAM_RIM,
  solveTwoBoneIk,
  type LineArtGaitPose,
  type Vec,
} from "./lineArtRig.ts";

const INK = INK_SEPIA;
const PAPER_RIM = PAPER_CREAM_RIM;

export interface ComicFaceInput {
  readonly artic?: VocalArticSample;
  readonly singing: boolean;
  readonly performing?: boolean;
  readonly beat?: number;
  readonly level: number;
  readonly timeSec: number;
  readonly actionClip: string | null;
  readonly gaitGo?: number;
  readonly gaitPose?: LineArtGaitPose | null;
  readonly wheelSpinRad?: number;
  readonly secondaryDeflect?: number;
}

export interface ComicPerformerTextures {
  readonly bodyTexture: THREE.CanvasTexture;
  readonly emissiveTexture: THREE.CanvasTexture;
  readonly propTexture: THREE.CanvasTexture;
  readonly bodyAspect: number;
  readonly propAspect: number;
  readonly syncFace: (inp: ComicFaceInput) => void;
  readonly dispose: () => void;
}

const imagePromiseCache = new Map<string, Promise<HTMLImageElement | null>>();
const decodedImageCache = new Map<string, HTMLImageElement>();
const sheetMetaPromiseCache = new Map<
  string,
  Promise<{ cellWidth: number; cellHeight: number; fps: number; cels: readonly CardboardCelMeta[] } | null>
>();
const devCutoutRevByCast = new Map<string, number>();
const devDynamicSheets = new Map<string, { atlasUrl: string; metaUrl: string; fps: number }>();

/**
 * Dev-only hot-reload invalidator: busts decoded image & sheet metadata caches for `castId`
 * so newly dropped `#FF00FF` / `#00FF00` / `.svg` / `4x2` sketches appear on stage immediately.
 */
export function invalidateCastCutoutCache(
  castId: string,
  rev = Date.now(),
  mode?: "single" | "sheet-4x2" | "restore",
): void {
  const canon = canonicalCastId(castId);
  devCutoutRevByCast.set(canon, rev);
  if (mode === "sheet-4x2") {
    devDynamicSheets.set(canon, {
      atlasUrl: `/cast/${canon}/cardboard-acting-4x2.webp`,
      metaUrl: `/cast/${canon}/cardboard-acting-4x2.json`,
      fps: 12,
    });
  } else if (mode === "restore" || mode === "single") {
    if (canon !== "chip") devDynamicSheets.delete(canon);
  }
  const needle = `/cast/${canon}/`;
  for (const k of [...imagePromiseCache.keys()]) {
    if (k.includes(needle)) imagePromiseCache.delete(k);
  }
  for (const k of [...decodedImageCache.keys()]) {
    if (k.includes(needle)) decodedImageCache.delete(k);
  }
  for (const k of [...sheetMetaPromiseCache.keys()]) {
    if (k.includes(needle)) sheetMetaPromiseCache.delete(k);
  }
}

function withDevRev(url: string, canonId: string): string {
  const rev = devCutoutRevByCast.get(canonId);
  if (!rev) return url;
  return `${url}${url.includes("?") ? "&" : "?"}rev=${rev}`;
}

function loadCachedSheetMeta(
  url: string,
): Promise<{ cellWidth: number; cellHeight: number; fps: number; cels: readonly CardboardCelMeta[] } | null> {
  const pending = sheetMetaPromiseCache.get(url);
  if (pending) return pending;
  const p =
    typeof fetch === "function"
      ? fetch(url)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null);
  sheetMetaPromiseCache.set(url, p);
  return p;
}

function loadCachedCutoutImage(url: string): Promise<HTMLImageElement | null> {
  const existing = decodedImageCache.get(url);
  if (existing) return Promise.resolve(existing);
  const pending = imagePromiseCache.get(url);
  if (pending) return pending;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      decodedImageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = url;
  });
  imagePromiseCache.set(url, p);
  return p;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function paintPlaceholderCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accentHex: string,
  displayName: string,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  roundRectPath(ctx, w * 0.18, h * 0.12, w * 0.64, h * 0.84, 28);
  ctx.lineWidth = 20;
  ctx.strokeStyle = PAPER_RIM;
  ctx.stroke();
  ctx.fillStyle = accentHex || "#7E6551";
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = PAPER_RIM;
  ctx.font = "bold 16px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(displayName.slice(0, 12).toUpperCase(), w * 0.5, h * 0.52);
  ctx.restore();
}

function paintFallbackHeroCutout(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
): void {
  ctx.clearRect(0, 0, w, h);
  const pad = 18;
  const availW = w - pad * 2;
  const availH = h - pad - 6;
  const scale = Math.min(availW / Math.max(1, img.naturalWidth), availH / Math.max(1, img.naturalHeight));
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = (w - dw) * 0.5;
  const dy = h - 6 - dh;

  // Multi-offset silhouette dilation for cream scissor-cut rim + sepia contour on guest/farm cutouts
  ctx.save();
  for (const [radius, col] of [
    [10, PAPER_RIM],
    [4, INK],
  ] as const) {
    const tmp = document.createElement("canvas");
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext("2d");
    if (!tctx) continue;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      tctx.drawImage(img, dx + Math.cos(ang) * radius, dy + Math.sin(ang) * radius, dw, dh);
    }
    tctx.globalCompositeOperation = "source-in";
    tctx.fillStyle = col;
    tctx.fillRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0);
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function paintPropCard(
  pctx: CanvasRenderingContext2D,
  pw: number,
  ph: number,
  propKind: CutoutPropKind,
  accentHex: string,
): void {
  pctx.clearRect(0, 0, pw, ph);
  pctx.save();
  pctx.lineJoin = "round";
  pctx.lineCap = "round";

  if (propKind === "guitar" || propKind === "bass") {
    // Hand-inked stringless yardstick guitar (Fuzz) or 1-string washtub neck (Gruff) via open double-stroke limb
    drawOpenDoubleStrokeLimb(
      pctx,
      [
        [96, 212],
        [98, 120],
        [104, 34],
      ],
      {
        width: 22,
        penWidth: 5.5,
        fillColor: "#D49B4B",
        inkColor: INK,
        paperRim: true,
        paperRimWidth: 9,
        endGap: [0.2, 0.3],
      },
    );
    roundRectPath(pctx, 56, 138, 80, 86, 22);
    pctx.lineWidth = 16;
    pctx.strokeStyle = PAPER_RIM;
    pctx.stroke();
    pctx.fillStyle = propKind === "guitar" ? "#5B7FA6" : "#7F8892";
    pctx.fill();
    pctx.lineWidth = 5.5;
    pctx.strokeStyle = INK;
    pctx.stroke();
    if (propKind === "bass") {
      pctx.beginPath();
      pctx.moveTo(98, 36);
      pctx.lineTo(96, 218);
      pctx.strokeStyle = "#FFF5E4";
      pctx.lineWidth = 3;
      pctx.stroke();
    }
  } else if (propKind === "stick" || propKind === "mallet" || propKind === "pen" || propKind === "wand") {
    drawOpenDoubleStrokeLimb(
      pctx,
      [
        [78, 216],
        [102, 132],
        [126, 48],
      ],
      {
        width: 15,
        penWidth: 4.8,
        fillColor: propKind === "wand" ? "#3A3E47" : "#E0B462",
        inkColor: INK,
        paperRim: true,
        paperRimWidth: 8,
        endGap: [0.2, 0.4],
      },
    );
    pctx.beginPath();
    pctx.arc(128, 44, 15, 0, Math.PI * 2);
    pctx.lineWidth = 13;
    pctx.strokeStyle = PAPER_RIM;
    pctx.stroke();
    pctx.fillStyle = propKind === "wand" ? "#FF5C5C" : accentHex || "#FFE082";
    pctx.fill();
    pctx.lineWidth = 4.8;
    pctx.strokeStyle = INK;
    pctx.stroke();
  } else if (propKind === "clapper") {
    // Mini Studio 404 clapper slate tab
    roundRectPath(pctx, 42, 118, 108, 86, 10);
    pctx.lineWidth = 15;
    pctx.strokeStyle = PAPER_RIM;
    pctx.stroke();
    pctx.fillStyle = "#23262E";
    pctx.fill();
    pctx.lineWidth = 5;
    pctx.strokeStyle = INK;
    pctx.stroke();
    pctx.fillStyle = "#F5E9D0";
    pctx.fillRect(46, 122, 100, 18);
    pctx.fillStyle = INK;
    for (let sx = 54; sx < 140; sx += 22) {
      pctx.fillRect(sx, 122, 10, 18);
    }
    pctx.fillStyle = "#FFE082";
    pctx.font = "bold 16px monospace";
    pctx.textAlign = "center";
    pctx.fillText("404", 96, 174);
  } else if (propKind === "mic") {
    // Vintage handheld dynamic stage mic
    drawOpenDoubleStrokeLimb(
      pctx,
      [
        [86, 214],
        [96, 146],
        [106, 92],
      ],
      {
        width: 18,
        penWidth: 5,
        fillColor: "#5C636E",
        inkColor: INK,
        paperRim: true,
        paperRimWidth: 8,
      },
    );
    pctx.beginPath();
    pctx.arc(108, 76, 22, 0, Math.PI * 2);
    pctx.lineWidth = 14;
    pctx.strokeStyle = PAPER_RIM;
    pctx.stroke();
    pctx.fillStyle = "#D4CEC3";
    pctx.fill();
    pctx.lineWidth = 5;
    pctx.strokeStyle = INK;
    pctx.stroke();
  } else {
    // Musical eighth-note / rhythm card charm on spring tab (keeps canon arms completely unobstructed!)
    pctx.beginPath();
    pctx.arc(82, 168, 18, 0, Math.PI * 2);
    pctx.moveTo(96, 168);
    pctx.lineTo(96, 92);
    pctx.quadraticCurveTo(126, 102, 124, 128);
    pctx.lineWidth = 15;
    pctx.strokeStyle = PAPER_RIM;
    pctx.stroke();

    pctx.beginPath();
    pctx.arc(82, 168, 16, 0, Math.PI * 2);
    pctx.fillStyle = accentHex || "#F4C44E";
    pctx.fill();
    pctx.lineWidth = 5;
    pctx.strokeStyle = INK;
    pctx.stroke();

    pctx.beginPath();
    pctx.moveTo(95, 168);
    pctx.lineTo(95, 92);
    pctx.quadraticCurveTo(124, 102, 122, 126);
    pctx.lineWidth = 6;
    pctx.strokeStyle = INK;
    pctx.stroke();
  }

  pctx.restore();
}

function resolveMouthAccent(castId: string, accentHex: string): string {
  const id = canonicalCastId(castId);
  switch (id) {
    case "neon":
      return "#FF96D0";
    case "tabby":
    case "hertz":
    case "clank":
      return "#62F7FF";
    case "tracker":
    case "ozzi":
    case "zap":
      return "#6BFF9C";
    case "fuzz":
      return "#FF6B5B";
    default:
      return accentHex || "#FFE082";
  }
}

export function createComicPerformerTextures(
  castId: string,
  displayName: string,
  accentHex: string,
  fallbackHeroUrl?: string,
): ComicPerformerTextures | null {
  if (typeof document === "undefined") return null;

  const canonId = canonicalCastId(castId);
  const spec: CastCutoutSpec | undefined = getCastCutoutSpec(canonId);
  const sheetSpec = getCardboardSheetAtlasSpec(canonId);
  const landmarks = getCastLandmarkRig(canonId);
  const maskPoints = getCastMaskPoints(canonId);
  const W = sheetSpec ? 416 : (spec?.width ?? 400);
  const H = spec?.height ?? 576;

  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = W;
  baseCanvas.height = H;
  const bctx = baseCanvas.getContext("2d");

  const liveCanvas = document.createElement("canvas");
  liveCanvas.width = W;
  liveCanvas.height = H;
  const ctx = liveCanvas.getContext("2d");

  const emissiveCanvas = document.createElement("canvas");
  emissiveCanvas.width = W;
  emissiveCanvas.height = H;
  const ectx = emissiveCanvas.getContext("2d");

  const PW = 192;
  const PH = 256;
  const propCanvas = document.createElement("canvas");
  propCanvas.width = PW;
  propCanvas.height = PH;
  const pctx = propCanvas.getContext("2d");

  if (!bctx || !ctx || !ectx || !pctx) return null;

  const propKind: CutoutPropKind = spec?.propKind ?? "wave";
  const mouthCol = resolveMouthAccent(canonId, accentHex);

  paintPlaceholderCard(bctx, W, H, accentHex, displayName);
  paintPropCard(pctx, PW, PH, propKind, accentHex);

  const bodyTexture = new THREE.CanvasTexture(liveCanvas);
  bodyTexture.colorSpace = THREE.SRGBColorSpace;
  bodyTexture.needsUpdate = true;

  const emissiveTexture = new THREE.CanvasTexture(emissiveCanvas);
  emissiveTexture.colorSpace = THREE.SRGBColorSpace;
  emissiveTexture.needsUpdate = true;

  const propTexture = new THREE.CanvasTexture(propCanvas);
  propTexture.colorSpace = THREE.SRGBColorSpace;
  propTexture.needsUpdate = true;

  let disposed = false;
  let hasBaseArt = false;
  let sheetAtlasImg: HTMLImageElement | null = null;
  let sheetCels: readonly CardboardCelMeta[] | null = null;
  let sheetCellW = 416;
  let sheetCellH = 576;
  const effectiveSheet = devDynamicSheets.get(canonId) ?? sheetSpec;
  let sheetFps = effectiveSheet?.fps ?? 12;
  let lastKey = "";
  let latestInp: ComicFaceInput = { singing: false, level: 0, timeSec: 0, actionClip: "idle" };

  if (effectiveSheet) {
    void Promise.all([
      loadCachedCutoutImage(withDevRev(effectiveSheet.atlasUrl, canonId)),
      loadCachedSheetMeta(withDevRev(effectiveSheet.metaUrl, canonId)),
    ]).then(([atlas, meta]) => {
      if (disposed || !atlas || !meta || !Array.isArray(meta.cels) || meta.cels.length < 8) return;
      sheetAtlasImg = atlas;
      sheetCels = meta.cels;
      sheetCellW = meta.cellWidth || 416;
      sheetCellH = meta.cellHeight || 576;
      sheetFps = meta.fps || effectiveSheet.fps || 12;
      hasBaseArt = true;
      lastKey = "";
      syncFace(latestInp);
    });
  }

  const targetUrl = spec?.cutoutUrl ?? fallbackHeroUrl;
  if (targetUrl) {
    void loadCachedCutoutImage(withDevRev(targetUrl, canonId)).then((img) => {
      if (disposed || !img) return;
      if (spec) {
        bctx.clearRect(0, 0, W, H);
        bctx.drawImage(img, 0, 0, W, H);
      } else {
        paintFallbackHeroCutout(bctx, img, W, H);
      }
      hasBaseArt = true;
      lastKey = "";
      syncFace(latestInp);
    });
  }

  const syncFace = (inp: ComicFaceInput) => {
    latestInp = inp;
    const open = inp.singing && inp.artic ? clamp01(inp.artic.open) : inp.singing ? clamp01(inp.level * 0.75) : 0;
    const jaw = inp.singing && inp.artic ? clamp01(inp.artic.jaw) : open;
    const round = inp.singing && inp.artic ? clamp01(inp.artic.round) : 0;
    const width = inp.singing && inp.artic ? clamp01(inp.artic.lipWidth) : 0.5;
    const labio = inp.singing && inp.artic ? clamp01(inp.artic.labiodental) : 0;
    const f0 = inp.artic?.f0 ?? 220;
    const voicing = inp.artic?.voicing ?? (inp.singing ? 1 : 0);
    const blink = clamp01(naturalBlinkAmountAt(inp.timeSec, inp.singing));
    const clip = (inp.actionClip ?? "").toLowerCase();
    const happy =
      blink < 0.35 &&
      (clip === "bow" || clip === "jump" || clip === "clap" || clip === "cheer" || clip === "laugh");
    const gaitGo = clamp01(inp.gaitGo ?? 0);
    const gaitBucket = gaitGo > 0.08 && inp.gaitPose ? Math.round(inp.gaitPose.legSwingNorm * 8) : 99;
    const secDeflect = inp.secondaryDeflect ?? 0;
    const secBucket = Math.abs(secDeflect) > 0.06 ? Math.round(secDeflect * 6) : 0;
    const activeArmGesture =
      clip === "wave" || clip === "clap" || clip === "cheer" || clip === "conduct" || clip === "jump";
    const armBucket = activeArmGesture ? Math.round((inp.timeSec * 8) % 8) : 0;

    // 12 fps ("on twos") 4x2 stop-motion cardboard cel selection when a sheet atlas is loaded!
    const useCelSheet = Boolean(sheetAtlasImg && sheetCels && sheetCels.length >= 8);
    const celAnimated =
      useCelSheet &&
      (inp.singing || gaitGo > 0.1 || inp.level > 0.12 || (clip !== "" && clip !== "idle" && clip !== "stand"));
    const activeCelIdx = useCelSheet
      ? celAnimated
        ? Math.floor(Math.max(0, inp.timeSec) * sheetFps) % 8
        : 0
      : -1;
    const activeCelMeta = activeCelIdx >= 0 && sheetCels ? sheetCels[activeCelIdx] : undefined;
    const isMusicActive = Boolean(inp.performing) || inp.singing || inp.level > 0.08;
    const beatPhase = typeof inp.beat === "number" ? inp.beat : inp.timeSec * 1.85;
    const beatPulse01 = isMusicActive ? Math.pow(0.5 + 0.5 * Math.cos(beatPhase * Math.PI * 2), 2.2) : 0.15;
    const gazeBucket = Math.round(Math.sin(inp.timeSec * 1.45) * 4);
    const lightBeatBucket = Math.floor(Math.max(0, inp.timeSec) * 12) % 24;

    const q = (v: number) => Math.round(v * 20);
    const key = `${hasBaseArt ? 1 : 0}|${activeCelIdx}|${inp.singing ? 1 : 0}|${isMusicActive ? 1 : 0}|${happy ? 1 : 0}|${q(blink)}|${q(open)}|${q(jaw)}|${q(round)}|${q(width)}|${q(labio)}|${q(inp.level)}|${Math.round(f0 / 14)}|${gaitBucket}|${secBucket}|${armBucket}|${gazeBucket}|${lightBeatBucket}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, W, H);
    ectx.fillStyle = "#000000";
    ectx.fillRect(0, 0, W, H);
    if (useCelSheet && sheetAtlasImg && activeCelIdx >= 0) {
      const rIdx = Math.floor(activeCelIdx / 4);
      const cIdx = activeCelIdx % 4;
      ctx.drawImage(
        sheetAtlasImg,
        cIdx * sheetCellW,
        rIdx * sheetCellH,
        sheetCellW,
        sheetCellH,
        0,
        0,
        W,
        H,
      );
    } else {
      ctx.drawImage(baseCanvas, 0, 0);
    }

    // `line-art-animation` + `img2threejs` landmark-anchored gait, canon leg asymmetries & 2-bone IK!
    if (!useCelSheet && gaitGo > 0.1 && inp.gaitPose) {
      const p = inp.gaitPose;
      ctx.save();
      if (landmarks.leftLegKind === "tentacles") {
        // Moonbell's 4 waving seafoam/periwinkle ribbon tentacles anchored along her bell skirt hem!
        const hemY = landmarks.hipY * H;
        const colors = ["#7ED8D4", "#98B8F2", "#7ED8D4", "#B2A4F4"] as const;
        for (let tIdx = 0; tIdx < 4; tIdx++) {
          const ox = W * (0.33 + tIdx * 0.113);
          drawTentacleWave(ctx, [ox, hemY], (H - 18 - hemY) * (0.85 + 0.15 * gaitGo), inp.timeSec, tIdx * 1.35, colors[tIdx], {
            amplitude: 9 * gaitGo,
            paperRim: true,
          });
        }
      } else {
        const hipY = landmarks.hipY * H;
        const halfHip = landmarks.hipSpanX * 0.5 * W;
        const legKinds = [landmarks.leftLegKind, landmarks.rightLegKind] as const;
        for (const idx of [0, 1] as const) {
          const fo = p.feet[idx];
          const legKind = legKinds[idx];
          const hipPt: Vec = [W * 0.5 + (idx === 0 ? -halfHip : halfHip), hipY];
          const sx = hipPt[0] + (fo.ankle[0] - 40) * 1.18 * gaitGo;
          const sy = H - 20 - Math.max(0, 118.4 - fo.ankle[1]) * 1.65 * gaitGo;
          const anklePt: Vec = [sx, sy];
          const limbLen = Math.max(24, (H - 20 - hipY) * 0.54);
          const kneePt = solveTwoBoneIk(hipPt, anklePt, limbLen, limbLen, idx === 0 ? -1 : 1);

          if (legKind === "caster") {
            if (!fo.stance || gaitGo > 0.22) {
              drawCasterWheelLeg(ctx, hipPt, anklePt, inp.wheelSpinRad ?? inp.timeSec * 6, {
                scale: 2.15,
                paperRim: true,
              });
            }
          } else if (legKind === "wood") {
            if (!fo.stance || gaitGo > 0.22) {
              drawTurnedWoodLeg(ctx, hipPt, kneePt, anklePt, {
                scale: 2.05,
                paperRim: true,
              });
            }
          } else if (!fo.stance && Math.abs(fo.pitch) > 2) {
            drawOpenDoubleStrokeLimb(ctx, [hipPt, kneePt, anklePt], {
              width: 8.5 * gaitGo,
              penWidth: 2.8,
              fillColor: "#4A382D",
              paperRim: true,
            });
            drawInkBoot(ctx, anklePt, fo.pitch * 0.65 * gaitGo, "#3A281E", PAPER_RIM, {
              scale: 2.35 * gaitGo,
              paperRim: true,
            });
          }
        }
      }
      ctx.restore();
    }

    // 2-bone IK expressive arm gesture overlay anchored at cuff/shoulder masking points!
    if (!useCelSheet && activeArmGesture) {
      ctx.save();
      const shY = landmarks.shoulderY * H;
      const shX = W * maskPoints.rightCuffUv[0];
      const shoulder: Vec = [shX, shY];
      const wavePhase = inp.timeSec * 7.2;
      const handX = clamp(
        shX + W * (clip === "clap" ? -0.1 : 0.16) + Math.sin(wavePhase) * W * 0.055,
        22,
        W - 22,
      );
      const handY = clamp(
        shY - H * (clip === "clap" ? -0.04 : 0.14) + Math.cos(wavePhase) * H * 0.035,
        22,
        H - 40,
      );
      const wrist: Vec = [handX, handY];
      const seg = W * 0.135;
      const elbow = solveTwoBoneIk(shoulder, wrist, seg, seg, 1);
      drawOpenDoubleStrokeLimb(ctx, [shoulder, elbow, wrist], {
        width: 9.5,
        penWidth: 3.0,
        fillColor: mouthCol,
        paperRim: true,
      });
      ctx.restore();
    }

    // Damped `spring()` secondary feature motion (`ears`, `aerials`, `crest`, `cable`, `sticks`)!
    if (landmarks.secondaryKind !== "none" && landmarks.secondaryKind !== "tentacles" && Math.abs(secDeflect) > 0.06) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      const topY = Math.max(18, (spec?.eyeLineY ?? 0.26) * H - H * 0.12);
      const swayPx = secDeflect * 9;
      if (landmarks.secondaryKind === "aerials" || landmarks.secondaryKind === "ears" || landmarks.secondaryKind === "crest") {
        for (const side of [-1, 1] as const) {
          const bx = W * 0.5 + side * W * 0.12;
          ctx.beginPath();
          ctx.moveTo(bx, topY + 10);
          ctx.quadraticCurveTo(bx + swayPx * 0.6, topY - 4, bx + side * 6 + swayPx, topY - 14);
          ctx.stroke();
        }
      } else if (landmarks.secondaryKind === "cable") {
        const cx0 = W * 0.62;
        const cy0 = landmarks.hipY * H;
        ctx.beginPath();
        ctx.moveTo(cx0, cy0);
        ctx.quadraticCurveTo(cx0 + 12 + swayPx, cy0 + 22, cx0 + 6 + swayPx * 1.25, cy0 + 42);
        ctx.stroke();
      }
      ctx.restore();
    }

    const mouthCx = (activeCelMeta?.mouthCenter[0] ?? spec?.mouthCenter[0] ?? 0.5) * W;
    const mouthCy = (activeCelMeta?.mouthCenter[1] ?? spec?.mouthCenter[1] ?? 0.32) * H;
    const eyeY = (activeCelMeta?.eyeLineY ?? spec?.eyeLineY ?? 0.26) * H;
    const halfEyeSpan = (activeCelMeta?.eyeSpanX ?? spec?.eyeSpanX ?? 0.16) * 0.5 * W;
    const style = spec?.faceOverlayStyle ?? "subtle-mouth";
    const effOpen = Math.max(open, jaw * 0.85);
    const gazeX = Math.sin(inp.timeSec * 1.45) * (isMusicActive ? 3.8 : 2.2);
    const gazeY = Math.cos(inp.timeSec * 1.05) * 1.4;

    // 0. Alpha-Mapped Screen Aperture (`screenMaskRect`): clears frozen static painted eyes/waveforms
    //    down to dark recessed CRT/tablet glass so live animated faces & music waveforms own the screen 24/7!
    if (maskPoints.screenMaskRect && hasBaseArt && !useCelSheet) {
      const [scx, scy, swN, shN] = maskPoints.screenMaskRect;
      const sx = (scx - swN * 0.5) * W;
      const sy = (scy - shN * 0.5) * H;
      const sw = swN * W;
      const sh = shN * H;

      ctx.save();
      roundRectPath(ctx, sx, sy, sw, sh, 8);
      ctx.fillStyle = maskPoints.screenFillHex ?? "#12181C";
      ctx.fill();
      ctx.clip();

      // Subtle CRT/tablet scanlines + music-reactive bottom equalizer shimmer inside the alpha-masked glass!
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      for (let ly = sy + 2; ly < sy + sh; ly += 4) {
        ctx.fillRect(sx, ly, sw, 1.2);
      }
      if (isMusicActive && style !== "neon-rings") {
        const bars = 7;
        const bw = (sw - 12) / bars;
        for (let b = 0; b < bars; b++) {
          const bh =
            (2.5 +
              (0.4 + 0.6 * Math.abs(Math.sin(inp.timeSec * 7.5 + b * 1.15))) *
                (inp.singing ? 7 + effOpen * 9 : 4.5 * beatPulse01));
          ctx.fillStyle = mouthCol;
          ctx.globalAlpha = inp.singing ? 0.45 : 0.25;
          ctx.fillRect(sx + 6 + b * bw + 1, sy + sh - bh - 2, bw - 2.5, bh);

          ectx.fillStyle = mouthCol;
          ectx.globalAlpha = inp.singing ? 0.55 : 0.28;
          ectx.fillRect(sx + 6 + b * bw + 1, sy + sh - bh - 2, bw - 2.5, bh);
        }
        ectx.globalAlpha = 1;
      }
      // Diagonal curved-glass specular reflection streak
      ctx.globalAlpha = 0.09;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(sx + sw * 0.08, sy);
      ctx.lineTo(sx + sw * 0.24, sy);
      ctx.lineTo(sx + sw * 0.06, sy + sh);
      ctx.lineTo(sx - sw * 0.04, sy + sh);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 0b. Cue's chest script CRT: live scrolling emerald prompt lines reacting to the beat!
    if (canonId === "cue" && hasBaseArt) {
      const cx0 = 0.44 * W;
      const cy0 = 0.382 * H;
      const cw0 = 0.165 * W;
      const ch0 = 0.092 * H;
      for (const target of [ctx, ectx]) {
        target.save();
        roundRectPath(target, cx0, cy0, cw0, ch0, 5);
        if (target === ctx) {
          target.fillStyle = "#0F2617";
          target.fill();
        }
        target.clip();
        const scrollY = (inp.timeSec * (inp.singing ? 26 : 12)) % 10;
        target.strokeStyle = "#62FF98";
        target.lineWidth = 2.4;
        for (let row = -1; row < 5; row++) {
          const ry = cy0 + 6 + row * 10 - scrollY;
          const lineFrac = 0.45 + ((row + 7) % 3) * 0.18;
          target.globalAlpha = target === ectx ? (isMusicActive ? 0.85 : 0.4) : 0.9;
          target.beginPath();
          target.moveTo(cx0 + 6, ry);
          target.lineTo(cx0 + 6 + (cw0 - 12) * lineFrac, ry);
          target.stroke();
        }
        target.restore();
      }
    }

    // 0c. Diegetic electronic `lightPoints` masking layer -> painted onto BOTH diffuse & HDR `emissiveTexture`!
    if (maskPoints.lightPoints.length > 0) {
      for (let lIdx = 0; lIdx < maskPoints.lightPoints.length; lIdx++) {
        const lp = maskPoints.lightPoints[lIdx]!;
        const chase = 0.5 + 0.5 * Math.sin(inp.timeSec * 6.8 + lIdx * 2.1);
        const intensity =
          lp.trigger === "singing"
            ? inp.singing
              ? 0.75 + 0.25 * clamp01(open + inp.level * 0.5)
              : isMusicActive
                ? 0.28 + 0.35 * beatPulse01
                : 0.12
            : isMusicActive
              ? clamp01(0.35 + beatPulse01 * 0.5 + chase * 0.3)
              : 0.16 * chase;
        if (intensity <= 0.06) continue;
        const lx = lp.uv[0] * W;
        const ly = lp.uv[1] * H;
        const rad = Math.max(7, lp.radiusNorm * W);

        for (const [target, mul] of [
          [ctx, 0.82],
          [ectx, 1.0],
        ] as const) {
          target.save();
          const grad = target.createRadialGradient(lx, ly, 1, lx, ly, rad);
          grad.addColorStop(0, "#FFFFFF");
          grad.addColorStop(0.38, lp.colorHex);
          grad.addColorStop(1, "rgba(0,0,0,0)");
          target.globalAlpha = clamp01(intensity * mul);
          target.fillStyle = grad;
          target.beginPath();
          target.arc(lx, ly, rad, 0, Math.PI * 2);
          target.fill();
          target.restore();
        }
      }
    }

    // 1. Live Alpha-Mapped Screen Eyes / Twin-Rings / VFD (active 100% of the time on screen-masked Moppets!)
    if (style === "neon-rings") {
      // S-14 + S-36: Full-time glowing glass neon rings over recessed dark wire-grille + HDR emissiveTexture!
      const pitchNorm = clamp((f0 - 110) / 380, 0, 1);
      const basePulse = isMusicActive ? 0.05 * beatPulse01 : 0.015 * Math.sin(inp.timeSec * 3.2);
      const leftScale = 1 + basePulse + (inp.singing ? voicing * (0.09 + pitchNorm * 0.19) : 0);
      const rightScale = 1 + basePulse + (inp.singing ? clamp01(inp.level * 0.8 + open * 0.5) * 0.26 : 0);
      const eyeScaleY = Math.max(0.12, 1 - blink * 0.9);

      const drawTwinRing = (
        target: CanvasRenderingContext2D,
        rx: number,
        rScale: number,
        stroke: string,
        glow: string,
      ) => {
        target.save();
        target.translate(rx + gazeX * 0.45, eyeY + gazeY * 0.35);
        target.scale(rScale, rScale * eyeScaleY);
        target.strokeStyle = stroke;
        target.shadowColor = glow;
        target.shadowBlur = inp.singing ? 18 : 10;
        target.lineWidth = 6.5;
        target.beginPath();
        target.arc(0, 0, W * 0.066, 0, Math.PI * 2);
        target.stroke();
        target.restore();
      };
      for (const target of [ctx, ectx]) {
        drawTwinRing(target, mouthCx - halfEyeSpan, leftScale, "#62F7FF", "#00D9FF");
        drawTwinRing(target, mouthCx + halfEyeSpan, rightScale, "#FF6CB4", "#FF1F80");
        // Neon's tiny pink tube smile when resting (expands into vocal tube ellipse when singing)
        if (!inp.singing || effOpen <= 0.035) {
          target.save();
          target.strokeStyle = "#FF6CB4";
          target.shadowColor = "#FF1F80";
          target.shadowBlur = 8;
          target.lineCap = "round";
          target.lineWidth = 4.5;
          target.beginPath();
          target.moveTo(mouthCx - 11, mouthCy);
          target.lineTo(mouthCx + 11, mouthCy);
          target.stroke();
          target.restore();
        }
      }
    } else if (style === "tracker-vfd") {
      const colonOn = Math.floor(inp.timeSec * 2) % 2 === 0;
      const vfdText = blink > 0.55 ? "--:--" : colonOn ? "04:04" : "04 04";
      for (const target of [ctx, ectx]) {
        target.save();
        for (const side of [-1, 1] as const) {
          const vx = mouthCx + side * halfEyeSpan;
          if (target === ctx) {
            target.fillStyle = "#0B1912";
            roundRectPath(target, vx - 38, eyeY - 13, 76, 26, 5);
            target.fill();
          }
          target.fillStyle = "#6BFF9C";
          target.shadowColor = "#20D68A";
          target.shadowBlur = inp.singing ? 14 : 7;
          target.font = "bold 18px monospace";
          target.textAlign = "center";
          target.textBaseline = "middle";
          target.fillText(vfdText, vx, eyeY + 1);
        }
        target.restore();
      }
    } else if (maskPoints.screenMaskRect && !useCelSheet) {
      // Full-time glowing CRT / Cracked-Tablet Eyes (`Tabby`, `Hertz`, `Clank`, `Zap`) with true zero-ghosting blink & gaze!
      const eyeOpenScaleY = Math.max(0.08, 1 - blink * 0.92);
      const ringR = clamp(halfEyeSpan * 0.38, 8, 16) * (1 + (inp.singing ? effOpen * 0.14 : beatPulse01 * 0.06));
      for (const target of [ctx, ectx]) {
        target.save();
        target.lineCap = "round";
        for (const side of [-1, 1] as const) {
          const ex = mouthCx + side * halfEyeSpan + gazeX;
          const ey = eyeY + gazeY;
          target.strokeStyle = mouthCol;
          target.shadowColor = mouthCol;
          target.shadowBlur = inp.singing ? 16 : 9;
          target.lineWidth = canonId === "tabby" ? 5.6 : 4.8;
          if (happy || (inp.singing && f0 > 315 && blink < 0.3)) {
            target.beginPath();
            target.arc(ex, ey + 4, ringR, Math.PI * 1.12, Math.PI * 1.88);
            target.stroke();
          } else {
            target.save();
            target.translate(ex, ey);
            target.scale(1, eyeOpenScaleY);
            target.beginPath();
            target.arc(0, 0, ringR, 0, Math.PI * 2);
            target.stroke();
            target.restore();
          }
        }
        target.restore();
      }
    } else if (happy || blink > 0.45) {
      ctx.save();
      ctx.lineCap = "round";
      for (const side of [-1, 1] as const) {
        const ex = mouthCx + side * halfEyeSpan;
        if (happy) {
          ctx.strokeStyle = mouthCol;
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.arc(ex, eyeY + 4, Math.max(9, halfEyeSpan * 0.34), Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        } else {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(ex - 11, eyeY);
          ctx.lineTo(ex + 11, eyeY);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. Live CHIMERA Vocal-Tract Mouth / Oscilloscope / Beak Overlay (+ HDR emissive sync on screen mouths!)
    if (style === "ozzi-wave" && hasBaseArt) {
      // Ozzi's green radar oscilloscope mouth stays alive continuously with the music!
      const halfW = W * 0.095;
      const amp = inp.singing ? clamp(5 + effOpen * 22, 5, 24) : isMusicActive ? 3.5 + beatPulse01 * 7 : 2.5;
      const cycles = clamp(2.2 + (f0 - 140) / 140, 2, 5.2);
      for (const target of [ctx, ectx]) {
        target.save();
        target.translate(mouthCx, mouthCy);
        if (target === ctx) {
          roundRectPath(target, -halfW - 6, -26, (halfW + 6) * 2, 52, 10);
          target.fillStyle = "rgba(9, 32, 22, 0.92)";
          target.fill();
        }
        target.strokeStyle = "#5CFF9D";
        target.shadowColor = "#24FF7A";
        target.shadowBlur = 11;
        target.lineWidth = 4.2;
        target.beginPath();
        for (let px = -halfW; px <= halfW; px += 3) {
          const u = (px + halfW) / (halfW * 2);
          const env = Math.sin(u * Math.PI);
          const py = Math.sin(u * Math.PI * 2 * cycles + inp.timeSec * 16) * amp * env;
          if (px === -halfW) target.moveTo(px, py);
          else target.lineTo(px, py);
        }
        target.stroke();
        target.restore();
      }
    } else if (inp.singing && effOpen > 0.03) {
      ctx.save();
      ctx.translate(mouthCx, mouthCy);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Clean muzzle mask patch on Tabby so baked closed mouth seam never ghosts behind her open mouth!
      if (canonId === "tabby") {
        ctx.fillStyle = "#D6BDA3";
        ctx.beginPath();
        ctx.ellipse(0, 0, 24, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (style === "beak") {
        // Articulated felt/metal bird beak opening on vocal syllables
        const bw = clamp(W * 0.055, 14, 26);
        const bh = clamp(8 + effOpen * 24, 8, 30);
        ctx.beginPath();
        ctx.moveTo(-bw, 0);
        ctx.lineTo(0, -bh * 0.45);
        ctx.lineTo(bw, 0);
        ctx.lineTo(0, bh * 0.65);
        ctx.closePath();
        ctx.fillStyle = "#1E0D0E";
        ctx.fill();
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = canonId === "chip" ? "#F4B93B" : "#4A453F";
        ctx.stroke();
      } else if (labio >= 0.45 && effOpen < 0.44) {
        const halfW = clamp(W * 0.055, 14, 24);
        ctx.strokeStyle = mouthCol;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-halfW, 3);
        ctx.quadraticCurveTo(0, 11, halfW, 3);
        ctx.stroke();
        ctx.strokeStyle = PAPER_RIM;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.65, -2);
        ctx.lineTo(halfW * 0.65, -2);
        ctx.stroke();
      } else {
        const openAmp = Math.pow(clamp01(effOpen), 0.68);
        const rx =
          round >= 0.55
            ? clamp(W * (0.028 + openAmp * 0.018), 9, 20)
            : clamp(W * (0.04 + width * 0.028 - round * 0.015), 12, 28);
        const ry = clamp(H * (0.014 + openAmp * 0.036), 7, 24);

        ctx.fillStyle = "#18080B";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        if (ry >= 11) {
          ctx.save();
          ctx.clip();
          ctx.fillStyle = "#E06D70";
          ctx.beginPath();
          ctx.ellipse(0, ry * 0.68, rx * 0.66, ry * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.strokeStyle = mouthCol;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Emit glowing neon/CRT mouth rim onto `emissiveTexture` for screen/tube Moppets!
        if (maskPoints.screenMaskRect || style === "neon-rings") {
          ectx.save();
          ectx.translate(mouthCx, mouthCy);
          ectx.strokeStyle = mouthCol;
          ectx.shadowColor = mouthCol;
          ectx.shadowBlur = 12;
          ectx.lineWidth = 5;
          ectx.beginPath();
          ectx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ectx.stroke();
          ectx.restore();
        }
      }
      ctx.restore();
    }

    bodyTexture.needsUpdate = true;
    emissiveTexture.needsUpdate = true;
  };

  syncFace(latestInp);

  return {
    bodyTexture,
    emissiveTexture,
    propTexture,
    bodyAspect: W / H,
    propAspect: PW / PH,
    syncFace,
    dispose: () => {
      disposed = true;
      bodyTexture.dispose();
      emissiveTexture.dispose();
      propTexture.dispose();
    },
  };
}
