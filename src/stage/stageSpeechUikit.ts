import { Container, Fullscreen, reversePainterSortStable, Svg, Text } from "@pmndrs/uikit";
import * as THREE from "three";
import type { TailSide } from "../choir/bubbles/index.ts";
import type { PlacedStageBalloon } from "./stageBubbleCanvas.ts";

export interface StageSpeechHud {
  readonly ready: Promise<void>;
  readonly sync: (balloons: readonly PlacedStageBalloon[], beat: number, dtSec: number, viewportH: number) => void;
  readonly clear: () => void;
  readonly dispose: () => void;
}

const MAX_BALLOONS = 6;
const MAX_DOTS = 6;
const MAX_WORDS = 24;

function tailSvg(side: TailSide, fill: string): string {
  const pts =
    side === "bottom" ? "0,0 20,0 7,15" :
    side === "top" ? "0,15 20,15 13,0" :
    side === "left" ? "15,0 15,20 0,7" :
    "0,0 0,20 15,13";
  const vb = side === "bottom" || side === "top" ? "0 0 20 15" : "0 0 15 20";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><polygon points="${pts}" fill="${fill}"/></svg>`;
}

interface BalloonSlot {
  readonly root: Container;
  readonly shadowBody: Container;
  readonly body: Container;
  readonly dots: readonly Container[];
  readonly speakerText: Text;
  readonly words: readonly Text[];
  readonly tailShadow: Svg;
  readonly tailFill: Svg;
  lastSide: TailSide | "";
}

const asObj = (node: unknown): THREE.Object3D => node as THREE.Object3D;
const addUi = (parent: unknown, ...kids: unknown[]): void => {
  asObj(parent).add(...kids.map(asObj));
};

function createBalloonSlot(): BalloonSlot {
  const root = new Container({ positionType: "absolute", display: "none", flexDirection: "column", pointerEvents: "none", depthTest: false, depthWrite: false, renderOrder: 900 });
  const shadowBody = new Container({
    positionType: "absolute", positionLeft: 0, positionTop: 3.5, width: "100%", height: "100%",
    backgroundColor: "#291709", borderRadius: 24, depthTest: false, depthWrite: false, renderOrder: 901,
  });
  const tailShadow = new Svg({ positionType: "absolute", width: 20, height: 15, depthTest: false, depthWrite: false, renderOrder: 901 });
  const tailFill = new Svg({ positionType: "absolute", width: 20, height: 15, depthTest: false, depthWrite: false, renderOrder: 903 });
  const body = new Container({
    positionType: "relative", width: "100%", backgroundColor: "#fff3cf", borderRadius: 24,
    paddingTop: 9, paddingBottom: 11, paddingLeft: 14, paddingRight: 14,
    flexDirection: "column", alignItems: "center", gapRow: 3, depthTest: false, depthWrite: false, renderOrder: 902,
  });
  const header = new Container({ flexDirection: "row", alignItems: "center", justifyContent: "center", gapColumn: 4, depthTest: false, depthWrite: false, renderOrder: 904 });
  const dots = Array.from({ length: MAX_DOTS }, () => {
    const d = new Container({ width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: "#4a2a0e", display: "none", depthTest: false, depthWrite: false, renderOrder: 905 });
    addUi(header, d);
    return d;
  });
  const speakerText = new Text({ text: "", fontWeight: "bold", fontSize: 10, letterSpacing: 1.2, color: "#795129", depthTest: false, depthWrite: false, renderOrder: 905 });
  addUi(header, speakerText);

  const wordRow = new Container({ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gapColumn: 5, gapRow: 2, width: "100%", depthTest: false, depthWrite: false, renderOrder: 904 });
  const words = Array.from({ length: MAX_WORDS }, () => {
    const w = new Text({ text: "", fontWeight: "bold", fontSize: 18, lineHeight: 1.24, color: "#28231d", display: "none", depthTest: false, depthWrite: false, renderOrder: 905 });
    addUi(wordRow, w);
    return w;
  });
  addUi(body, header, wordRow);
  addUi(root, shadowBody, tailShadow, body, tailFill);
  return { root, shadowBody, body, dots, speakerText, words, tailShadow, tailFill, lastSide: "" };
}

function positionTail(slot: BalloonSlot, b: PlacedStageBalloon, scale: number): void {
  const tw = Math.round(20 * scale);
  const th = Math.round(15 * scale);
  if (slot.lastSide !== b.tailSide) {
    slot.lastSide = b.tailSide;
    slot.tailShadow.setProperties({ content: tailSvg(b.tailSide, "#291709") });
    slot.tailFill.setProperties({ content: tailSvg(b.tailSide, "#fff3cf") });
  }
  if (b.tailSide === "bottom" || b.tailSide === "top") {
    const left = Math.round(Math.max(14 * scale, Math.min(b.widthPx - 34 * scale, b.tailOffsetPx - tw * 0.5)));
    if (b.tailSide === "bottom") {
      const bot = -Math.round(th - 2);
      slot.tailFill.setProperties({ width: tw, height: th, positionLeft: left, positionBottom: bot, positionTop: "auto", positionRight: "auto" });
      slot.tailShadow.setProperties({ width: tw, height: th, positionLeft: left, positionBottom: Math.round(bot - 3.5 * scale), positionTop: "auto", positionRight: "auto" });
    } else {
      const top = -Math.round(th - 2);
      slot.tailFill.setProperties({ width: tw, height: th, positionLeft: left, positionTop: top, positionBottom: "auto", positionRight: "auto" });
      slot.tailShadow.setProperties({ width: tw, height: th, positionLeft: left, positionTop: Math.round(top + 3.5 * scale), positionBottom: "auto", positionRight: "auto" });
    }
  } else {
    const top = Math.round(Math.max(14 * scale, Math.min(b.heightPx - 30 * scale, b.tailOffsetPx - tw * 0.5)));
    if (b.tailSide === "left") {
      const left = -Math.round(th - 2);
      slot.tailFill.setProperties({ width: th, height: tw, positionLeft: left, positionTop: top, positionRight: "auto", positionBottom: "auto" });
      slot.tailShadow.setProperties({ width: th, height: tw, positionLeft: left, positionTop: Math.round(top + 3.5 * scale), positionRight: "auto", positionBottom: "auto" });
    } else {
      const right = -Math.round(th - 2);
      slot.tailFill.setProperties({ width: th, height: tw, positionRight: right, positionTop: top, positionLeft: "auto", positionBottom: "auto" });
      slot.tailShadow.setProperties({ width: th, height: tw, positionRight: right, positionTop: Math.round(top + 3.5 * scale), positionLeft: "auto", positionBottom: "auto" });
    }
  }
}

function syncSlot(slot: BalloonSlot, b: PlacedStageBalloon, beat: number, scale: number): void {
  const rad = Math.round(23 * scale);
  slot.root.setProperties({ display: "flex", positionLeft: Math.round(b.leftPx), positionTop: Math.round(b.topPx), width: Math.round(b.widthPx), minHeight: Math.round(b.heightPx) });
  slot.shadowBody.setProperties({ positionTop: Math.round(3.5 * scale), borderRadius: rad });
  slot.body.setProperties({
    borderRadius: rad, minHeight: Math.round(b.heightPx),
    paddingTop: Math.round(9 * scale), paddingBottom: Math.round(11 * scale),
    paddingLeft: Math.round(14 * scale), paddingRight: Math.round(14 * scale),
  });
  for (let i = 0; i < MAX_DOTS; i++) {
    const col = b.speakerColors[i];
    slot.dots[i]!.setProperties(col ? { display: "flex", backgroundColor: col, width: Math.round(8 * scale), height: Math.round(8 * scale), borderRadius: Math.round(4 * scale) } : { display: "none" });
  }
  slot.speakerText.setProperties({ text: b.speakerLabel, fontSize: Math.max(9, Math.round(10 * scale)) });

  const spans = b.words.length ? b.words : b.text.split(/\s+/).filter(Boolean).map((text) => ({ text, startBeat: -1, endBeat: 9999 }));
  const fontPx = Math.max(13, Math.round(18 * scale));
  for (let i = 0; i < MAX_WORDS; i++) {
    const w = spans[i];
    if (!w) {
      slot.words[i]!.setProperties({ display: "none" });
      continue;
    }
    const speaking = beat >= w.startBeat - 0.05 && beat <= w.endBeat + 0.06;
    slot.words[i]!.setProperties({
      display: "flex", text: w.text, fontSize: fontPx, lineHeight: 1.24,
      color: speaking ? "#af3912" : "#28231d", transformTranslateY: speaking ? -1.5 * scale : 0,
    });
  }
  positionTail(slot, b, scale);
}

function prewarmMsdfAtlasPages(): Promise<void> {
  return new Promise<void>((res) => setTimeout(res, 60));
}

export function createStageSpeechHud(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): StageSpeechHud {
  renderer.localClippingEnabled = true;
  renderer.setTransparentSort(reversePainterSortStable);
  if (!camera.parent) scene.add(camera);

  const fullscreen = new Fullscreen(renderer, {
    distanceToCamera: camera.near + 0.12,
    pointerEvents: "none",
    flexDirection: "column",
    alignItems: "flex-start",
    justifyContent: "flex-start",
    depthTest: false,
    depthWrite: false,
  });
  const warmup = new Container({ positionType: "absolute", positionLeft: -9999, positionTop: -9999, opacity: 0, pointerEvents: "none" });
  addUi(warmup, new Text({ text: "M", fontWeight: "bold" }));
  addUi(fullscreen, warmup);

  const slots = Array.from({ length: MAX_BALLOONS }, () => {
    const slot = createBalloonSlot();
    addUi(fullscreen, slot.root);
    return slot;
  });
  addUi(camera, fullscreen);
  fullscreen.update(16);
  let disposed = false;
  const ready = prewarmMsdfAtlasPages().then(() => {
    if (!disposed && asObj(fullscreen).parent) fullscreen.update(16);
  });

  return {
    ready,
    sync(balloons, beat, dtSec, viewportH) {
      if (disposed) return;
      const scale = Math.max(0.75, Math.min(1.15, viewportH / 720));
      for (let i = 0; i < MAX_BALLOONS; i++) {
        const b = balloons[i];
        if (b) syncSlot(slots[i]!, b, beat, scale);
        else slots[i]!.root.setProperties({ display: "none" });
      }
      fullscreen.update(Math.max(1, dtSec * 1000));
      fullscreen.update(0);
    },
    clear() {
      if (disposed) return;
      for (const s of slots) s.root.setProperties({ display: "none" });
      fullscreen.update(16);
    },
    dispose() {
      disposed = true;
      camera.remove(asObj(fullscreen));
      fullscreen.dispose();
    },
  };
}
