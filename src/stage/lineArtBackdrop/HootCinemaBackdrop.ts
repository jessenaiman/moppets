import {
  el,
  pen,
  shape,
  blot,
  paint,
  inkDefs,
  run,
  f,
  pt,
  PAPER,
  type Vec,
} from "./lib/ink.ts";
import {
  seeded,
  pendulum,
  wobble,
  clamp,
  lerp,
  smooth,
} from "./lib/motion.ts";
import {
  palette,
  applyPalette,
  nightTint,
  rgb,
  mix,
  toRGB,
  type Palette,
} from "./lib/daynight.ts";

export const HOOT_VIEW_W = 960;
export const HOOT_VIEW_H = 540;
const SCENE_PEN = 0.85;
const DETAIL_PEN = 0.48;
const CARDBOARD_BASE = toRGB("#ebe2cf");
const BRASS_HEX = "#c9a255";
const LANTERN_WARM_HEX = "#f2b866";
const LANTERN_RED_HEX = "#c85644";
const PERCH_WOOD_HEX = "#8b6647";

export interface HootCinemaBackdropOptions {
  tauStart?: number;
  daySeconds?: number;
  capture?: boolean;
  frozenTau?: boolean;
}

export interface HootCinemaBackdropInstance {
  svg: SVGSVGElement;
  step: (t: number, dt: number) => void;
  setTau: (tau: number) => void;
  getTau: () => number;
  destroy: () => void;
}

function ensureBackdropStyles(): void {
  if (document.getElementById("hoot-cinema-backdrop-styles")) return;
  const style = document.createElement("style");
  style.id = "hoot-cinema-backdrop-styles";
  style.textContent = `
    .hoot-cinema-svg {
      display: block;
      width: 100%;
      height: 100%;
      user-select: none;
      touch-action: none;
    }
    .hoot-cinema-svg .pp {
      fill: var(--paper);
    }
    .hoot-cinema-card {
      width: min(96vw, calc((100vh - 32px) * 16 / 9));
      aspect-ratio: 16 / 9;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);
      background: #141210;
    }
    .hoot-cinema-stage-wrap {
      min-height: 100vh;
      margin: 0;
      display: grid;
      place-items: center;
      background: #ebe8e2;
    }
    body.hoot-capture .hoot-cinema-stage-wrap {
      background: #0d1222;
    }
    body.hoot-capture .hoot-cinema-card {
      width: 100vw;
      height: 100vh;
      border-radius: 0;
      box-shadow: none;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Blend day/twilight paper tone toward Studio 404 warm corrugated cardboard (#ebe2cf),
 * while preserving the full midnight indigo inversion at night.
 */
function cinemaPalette(tau: number): Palette {
  const P = palette(tau);
  const cardboardWeight = (1 - P.inkT) * 0.65;
  return {
    ...P,
    paper: mix(P.paper, CARDBOARD_BASE, cardboardWeight),
    top: mix(P.top, CARDBOARD_BASE, cardboardWeight * 0.25),
    bottom: mix(P.bottom, CARDBOARD_BASE, cardboardWeight * 0.35),
  };
}

function addRadialGlow(
  defs: SVGDefsElement,
  id: string,
  color: string,
  innerOpacity: number,
): void {
  const grad = el("radialGradient", { id }, defs);
  el(
    "stop",
    { offset: "0", "stop-color": color, "stop-opacity": innerOpacity },
    grad,
  );
  el(
    "stop",
    { offset: "0.45", "stop-color": color, "stop-opacity": innerOpacity * 0.45 },
    grad,
  );
  el("stop", { offset: "1", "stop-color": color, "stop-opacity": 0 }, grad);
}

/**
 * Build the Studio 404 Cardboard Old-Film-Cinema `/line-art-animation` backdrop
 * for "Hoot, Take 404".
 */
export function createHootCinemaBackdrop(
  container: HTMLElement,
  opts: HootCinemaBackdropOptions = {},
): HootCinemaBackdropInstance {
  ensureBackdropStyles();
  const rnd = seeded(404);

  let tau = opts.tauStart ?? 0.68;
  const daySeconds = Math.max(4, opts.daySeconds ?? 24);
  const frozenTau = opts.frozenTau ?? false;

  const svg = el(
    "svg",
    {
      viewBox: `0 0 ${HOOT_VIEW_W} ${HOOT_VIEW_H}`,
      class: "hoot-cinema-svg",
      role: "img",
      "aria-label":
        "Studio 404 cardboard old-film cinema line-art backdrop for Hoot, Take 404.",
    },
    container,
  );
  const ink = inkDefs(svg, "hoot");
  const defs = ink.defs;

  // Gradients for sky and warm screen-blended lights
  const skyGrad = el(
    "linearGradient",
    { id: "hoot-sky", x1: 0, y1: 0, x2: 0, y2: 1 },
    defs,
  );
  const skyTopStop = el("stop", { offset: 0 }, skyGrad);
  const skyBotStop = el("stop", { offset: 1 }, skyGrad);

  addRadialGlow(defs, "hoot-moonglow", "#e8e3ff", 0.38);
  addRadialGlow(defs, "hoot-lanternglow", "#ffcf7d", 0.72);
  addRadialGlow(defs, "hoot-fireflyglow", "#e8ff9c", 0.85);

  const layer = (parent: Element = svg, attrs: Record<string, string> = {}) =>
    el("g", attrs, parent);

  // Layer 1: Sky (outside ink filter so sky gradient stays smooth)
  const skyL = layer(svg);
  el(
    "rect",
    {
      x: -10,
      y: -10,
      width: HOOT_VIEW_W + 20,
      height: HOOT_VIEW_H + 20,
      fill: "url(#hoot-sky)",
    },
    skyL,
  );

  // Twinkling stars
  const starG = layer(skyL);
  const stars = Array.from({ length: 85 }, () => {
    const x = rnd(36, HOOT_VIEW_W - 36);
    const y = rnd(18, 285);
    const r = rnd(0.45, 1.25);
    const node = el(
      "circle",
      { cx: f(x), cy: f(y), r: f(r), fill: "#f6efd8" },
      starG,
    );
    const spark =
      r > 0.98
        ? el(
            "path",
            {
              d: `M${f(x - 3.2)} ${f(y)} L${f(x + 3.2)} ${f(y)} M${f(x)} ${f(y - 3.2)} L${f(x)} ${f(y + 3.2)}`,
              stroke: "#f6efd8",
              "stroke-width": "0.42",
              opacity: "0.65",
            },
            starG,
          )
        : null;
    return {
      node,
      spark,
      ph: rnd(0, 6.28),
      sp: rnd(0.8, 2.6),
    };
  });

  // Crescent moon with brass orbital rings
  const moonG = layer(skyL);
  const moonGlowCircle = el(
    "circle",
    { r: 82, fill: "url(#hoot-moonglow)" },
    moonG,
  );
  const orbitRing1 = el(
    "ellipse",
    {
      rx: 42,
      ry: 15,
      fill: "none",
      stroke: BRASS_HEX,
      "stroke-width": "0.9",
      "stroke-dasharray": "4 2.5",
      transform: "rotate(-18)",
    },
    moonG,
  );
  const orbitRing2 = el(
    "ellipse",
    {
      rx: 54,
      ry: 20,
      fill: "none",
      stroke: BRASS_HEX,
      "stroke-width": "0.6",
      opacity: "0.75",
      transform: "rotate(14)",
    },
    moonG,
  );
  const orbitBead = el("circle", { r: 2.1, fill: BRASS_HEX }, moonG);
  const moonCrescent = el(
    "path",
    {
      d: "M -6 -22 A 22 22 0 1 0 19 13 A 17 17 0 1 1 -6 -22 Z",
      fill: "#f5ecd3",
      stroke: "#d8cda8",
      "stroke-width": "0.75",
    },
    moonG,
  );

  // Far & mid mountain ridge silhouettes in diluted ink
  const farRidges = layer(skyL, { opacity: "0.36" });
  pen(farRidges, SCENE_PEN * 0.9).setAttribute(
    "d",
    "M24 358 Q110 318 195 304 Q275 290 340 318 Q415 272 490 282 Q575 294 645 262 Q730 238 820 286 Q885 316 936 302",
  );
  // Hatching strokes along far ridge
  const farHatch = [
    "M140 316 q22 -6 46 -2",
    "M435 284 q26 -4 48 4",
    "M675 266 q24 -4 44 6",
    "M795 282 q20 6 38 14",
  ];
  for (const d of farHatch) {
    pen(farRidges, DETAIL_PEN).setAttribute("d", d);
  }

  const midRidges = layer(skyL, { opacity: "0.52" });
  pen(midRidges, SCENE_PEN).setAttribute(
    "d",
    "M24 412 Q95 362 185 376 Q275 390 365 344 Q455 314 545 352 Q635 384 725 340 Q815 308 936 368",
  );

  // Layer 2: Scene with wobbly ink filter
  const scene = layer(svg, { filter: ink.filter });

  // Cardboard stage-flat subtle vertical crease & corner tape marks
  const cardboardStageL = layer(scene, { opacity: "0.28" });
  // Center fold crease
  const crease = pen(cardboardStageL, DETAIL_PEN);
  crease.setAttribute("stroke-dasharray", "6 5");
  crease.setAttribute("d", `M480 18 L480 ${HOOT_VIEW_H - 18}`);
  // Horizontal corrugated rib hints (very subtle)
  for (let y = 78; y < HOOT_VIEW_H - 40; y += 92) {
    const rib = pen(cardboardStageL, 0.32);
    rib.setAttribute("d", `M36 ${y} Q480 ${y + 1.5} 924 ${y}`);
  }

  // Swaying pine canopy silhouettes framing left & right stage wings
  const pineL = layer(scene);
  interface PineTree {
    x: number;
    baseY: number;
    height: number;
    spread: number;
    phase: number;
    tiers: number;
    trunk: SVGPathElement;
    boughs: SVGPathElement[];
  }
  const pineSpecs: Array<[number, number, number, number, number]> = [
    [68, 476, 250, 48, 0.2],
    [132, 478, 295, 58, 1.1],
    [206, 480, 210, 44, 2.3],
    [762, 480, 215, 45, 0.7],
    [832, 478, 300, 60, 1.8],
    [894, 476, 245, 46, 2.9],
  ];
  const pines: PineTree[] = pineSpecs.map(([x, baseY, height, spread, phase], idx) => {
    const tiers = 5;
    const trunk = pen(pineL, SCENE_PEN * 1.15);
    const boughs: SVGPathElement[] = [];
    for (let i = 0; i < tiers; i++) {
      const bough = shape(pineL, SCENE_PEN * 0.9);
      bough.setAttribute("opacity", idx % 2 === 0 ? "0.95" : "0.88");
      boughs.push(bough);
    }
    return { x, baseY, height, spread, phase, tiers, trunk, boughs };
  });

  // Overhead festival string lanterns
  const lanternL = layer(scene);
  const glowL = layer(svg, {
    style: "mix-blend-mode:screen;pointer-events:none",
  });
  const festoonCord = pen(lanternL, SCENE_PEN * 0.95);
  const lanternCount = 7;
  const lanterns = Array.from({ length: lanternCount }, (_, i) => {
    const u = (i + 0.5) / lanternCount;
    const anchorX = lerp(74, HOOT_VIEW_W - 74, u);
    const sag = Math.sin(Math.PI * u) * 44;
    const anchorY = 46 + sag;
    const len = 24 + (i % 2) * 8;
    const grp = layer(lanternL);
    const cord = pen(grp, DETAIL_PEN);
    const capTop = blot(grp);
    const body = paint(
      grp,
      i % 2 === 0 ? LANTERN_WARM_HEX : LANTERN_RED_HEX,
      SCENE_PEN * 0.85,
    );
    const rib = pen(grp, DETAIL_PEN * 0.85);
    const capBot = blot(grp);
    const glowNode = el(
      "circle",
      {
        cx: f(anchorX),
        cy: f(anchorY + len + 10),
        r: f(52 + (i % 2) * 10),
        fill: "url(#hoot-lanternglow)",
      },
      glowL,
    );
    return {
      anchorX,
      anchorY,
      len,
      phase: i * 0.9,
      isWarm: i % 2 === 0,
      pend: pendulum(11 + (i % 3) * 1.5, 1.15, (i - 3) * 0.03),
      grp,
      cord,
      capTop,
      body,
      rib,
      capBot,
      glowNode,
    };
  });

  // Drifting fireflies and moths
  const crittersL = layer(scene, { style: "pointer-events:none" });
  const critters = Array.from({ length: 18 }, (_, i) => {
    const isMoth = i < 6;
    const anchorLantern = lanterns[i % lanterns.length];
    const baseX = isMoth
      ? anchorLantern.anchorX
      : rnd(80, HOOT_VIEW_W - 80);
    const baseY = isMoth
      ? anchorLantern.anchorY + anchorLantern.len + 18
      : rnd(260, 466);
    const node = isMoth
      ? pen(crittersL, DETAIL_PEN * 0.9)
      : el("circle", { r: "1.6", fill: "#f2ffa8" }, crittersL);
    const glow = isMoth
      ? null
      : el(
          "circle",
          { r: "14", fill: "url(#hoot-fireflyglow)" },
          glowL,
        );
    return {
      isMoth,
      baseX,
      baseY,
      rx: isMoth ? rnd(14, 28) : rnd(22, 56),
      ry: isMoth ? rnd(8, 16) : rnd(10, 24),
      sp: rnd(0.45, 1.1),
      ph: rnd(0, 6.28),
      node,
      glow,
    };
  });

  // Wooden owl-perch foreground rail (Stage 404 perch for Tally)
  const perchL = layer(scene);
  const perchPostL = paint(perchL, PERCH_WOOD_HEX, SCENE_PEN);
  perchPostL.setAttribute("d", "M162 472 L178 472 L182 544 L158 544 Z");
  const perchPostR = paint(perchL, PERCH_WOOD_HEX, SCENE_PEN);
  perchPostR.setAttribute("d", "M782 472 L798 472 L802 544 L778 544 Z");

  const perchRail = paint(perchL, PERCH_WOOD_HEX, SCENE_PEN * 1.1);
  perchRail.setAttribute(
    "d",
    "M82 464 Q480 460 878 464 L882 478 Q480 475 78 478 Z",
  );
  // Wood grain & brass nail rivets on the owl perch
  pen(perchL, DETAIL_PEN).setAttribute(
    "d",
    "M120 469 Q260 467 390 470 M450 468 Q610 466 740 469 M167 488 L169 532 M791 488 L789 532",
  );
  const perchRivets = [
    [170, 471],
    [790, 471],
    [96, 471],
    [864, 471],
  ].map(([rx, ry]) =>
    el(
      "circle",
      { cx: rx, cy: ry, r: 2.1, fill: BRASS_HEX, stroke: "currentColor", "stroke-width": 0.45 },
      perchL,
    ),
  );

  // Old-film cinema sprocket-margin & stage-flat corner frame
  const filmFrameL = layer(scene, { opacity: "0.42" });
  // Left & right vertical film margin rules
  pen(filmFrameL, DETAIL_PEN).setAttribute(
    `d`,
    `M26 12 L26 ${HOOT_VIEW_H - 12} M${HOOT_VIEW_W - 26} 12 L${HOOT_VIEW_W - 26} ${HOOT_VIEW_H - 12}`,
  );
  // Sprocket holes along both margins
  for (let y = 20; y < HOOT_VIEW_H - 22; y += 26) {
    el(
      "rect",
      {
        x: 9,
        y,
        width: 11,
        height: 15,
        rx: 2,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": DETAIL_PEN,
      },
      filmFrameL,
    );
    el(
      "rect",
      {
        x: HOOT_VIEW_W - 20,
        y,
        width: 11,
        height: 15,
        rx: 2,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": DETAIL_PEN,
      },
      filmFrameL,
    );
  }

  // Wind state (pointer reactive + gentle ambient breeze)
  let wind = 0.25;
  let windTarget = 0.25;
  let lastPointerX: number | null = null;
  let lastPointerT = 0;

  const onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (lastPointerX !== null) {
      windTarget = clamp(
        windTarget +
          ((e.clientX - lastPointerX) / Math.max(8, now - lastPointerT)) * 0.75,
        -2.2,
        2.2,
      );
    }
    lastPointerX = e.clientX;
    lastPointerT = now;
  };
  svg.addEventListener("pointermove", onPointerMove);

  // Interactive lantern poke
  lanterns.forEach((l) => {
    l.grp.style.cursor = "pointer";
    l.grp.addEventListener("pointerdown", () => l.pend.kick(2.2));
  });

  function drawFestoon(windVal: number, t: number): void {
    const pts: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x = lerp(52, HOOT_VIEW_W - 52, u);
      const sag = Math.sin(Math.PI * u) * 46 + windVal * 2.2 * Math.sin(Math.PI * u) * Math.sin(t * 1.1);
      pts.push([x, 42 + sag]);
    }
    festoonCord.setAttribute("d", "M" + pts.map(pt).join(" L"));
  }

  function step(t: number, dt: number): void {
    const safeDt = clamp(dt || 1 / 60, 0.001, 0.05);
    if (!frozenTau) {
      tau = (tau + safeDt / daySeconds) % 1;
    }

    const P = cinemaPalette(tau);
    applyPalette(svg, P);
    skyTopStop.setAttribute("stop-color", rgb(P.top));
    skyBotStop.setAttribute("stop-color", rgb(P.bottom));

    windTarget = lerp(
      windTarget,
      0.22 + 0.24 * Math.sin(t * 0.27) + 0.14 * Math.sin(t * 0.73),
      0.015,
    );
    wind = lerp(wind, windTarget, 0.06);

    // Stars
    starG.setAttribute("opacity", f(P.night));
    if (P.night > 0.01) {
      for (const s of stars) {
        const tw = 0.52 + 0.48 * Math.sin(t * s.sp + s.ph);
        s.node.setAttribute("opacity", f(tw));
        if (s.spark) s.spark.setAttribute("opacity", f(tw * 0.72));
      }
    }

    // Moon arc + brass orbital rings
    // Visible from evening (tau ~ 0.68) across midnight (0.0) to dawn (0.26)
    const moonU = ((tau - 0.65 + 1) % 1) / 0.6;
    const moonVis = clamp(
      smooth(0.64, 0.71, tau) + smooth(0.27, 0.2, tau),
      0,
      1,
    );
    const clampedU = clamp(moonU, 0, 1);
    const moonX = lerp(150, 810, clampedU);
    const moonY = 230 - 148 * Math.sin(Math.PI * clampedU);
    moonG.setAttribute(
      "transform",
      `translate(${f(moonX)} ${f(moonY)})`,
    );
    moonG.setAttribute("opacity", f(Math.max(0.22, moonVis)));
    moonGlowCircle.setAttribute("opacity", f(0.35 + 0.65 * P.night));

    const brassTint = nightTint(BRASS_HEX, P, 0.35);
    orbitRing1.setAttribute("stroke", brassTint);
    orbitRing2.setAttribute("stroke", brassTint);
    orbitBead.setAttribute("fill", brassTint);
    const orbitAngle = t * 0.45;
    orbitBead.setAttribute("cx", f(Math.cos(orbitAngle) * 42));
    orbitBead.setAttribute("cy", f(Math.sin(orbitAngle) * 15));
    moonCrescent.setAttribute("opacity", f(0.85 + 0.15 * P.night));

    // Swaying pine canopy
    for (const p of pines) {
      const sway =
        (wind * 4.2 + wobble(t + p.phase, 0.55) * 2.5) * (p.height / 260);
      const topX = p.x + sway;
      const topY = p.baseY - p.height;
      p.trunk.setAttribute(
        "d",
        `M${f(p.x)} ${f(p.baseY)} Q${f(p.x + sway * 0.4)} ${f(p.baseY - p.height * 0.5)} ${f(topX)} ${f(topY)}`,
      );
      for (let i = 0; i < p.tiers; i++) {
        const u = (i + 1) / (p.tiers + 0.5);
        const cy = lerp(p.baseY - 34, topY + 12, u);
        const cx = lerp(p.x, topX, u) + sway * 0.18 * u;
        const w = p.spread * (1 - u * 0.68);
        const h = (p.height / p.tiers) * 0.72;
        p.boughs[i].setAttribute(
          "d",
          `M${f(cx)} ${f(cy - h)} Q${f(cx + w * 0.6)} ${f(cy - h * 0.2)} ${f(cx + w)} ${f(cy)} Q${f(cx)} ${f(cy + 6)} ${f(cx - w)} ${f(cy)} Q${f(cx - w * 0.6)} ${f(cy - h * 0.2)} ${f(cx)} ${f(cy - h)} Z`,
        );
      }
    }

    // Overhead festival string lanterns
    drawFestoon(wind, t);
    const litAmount = smooth(0.18, 0.62, P.lamp);
    const warmFill = nightTint(LANTERN_WARM_HEX, P, 0.22);
    const redFill = nightTint(LANTERN_RED_HEX, P, 0.32);

    for (const l of lanterns) {
      const gust = wind * 0.65 + wobble(t + l.phase, 0.85) * 0.25;
      const angle = l.pend.step(gust, safeDt);
      const deg = (angle * 180) / Math.PI;
      l.grp.setAttribute(
        "transform",
        `translate(${f(l.anchorX)} ${f(l.anchorY)}) rotate(${f(deg)})`,
      );
      l.cord.setAttribute("d", `M0 0 L0 ${f(l.len)}`);
      l.capTop.setAttribute(
        "d",
        `M-5 ${f(l.len)} L5 ${f(l.len)} L4 ${f(l.len + 3)} L-4 ${f(l.len + 3)} Z`,
      );
      l.body.setAttribute(
        "d",
        `M-7 ${f(l.len + 3)} Q-11 ${f(l.len + 12)} -6 ${f(l.len + 21)} L6 ${f(l.len + 21)} Q11 ${f(l.len + 12)} 7 ${f(l.len + 3)} Z`,
      );
      l.body.setAttribute(
        "fill",
        litAmount > 0.25
          ? rgb(
              mix(
                toRGB(l.isWarm ? warmFill : redFill),
                toRGB("#ffe19c"),
                litAmount * 0.68,
              ),
            )
          : l.isWarm
            ? warmFill
            : redFill,
      );
      l.rib.setAttribute(
        "d",
        `M-8.5 ${f(l.len + 9)} Q0 ${f(l.len + 11)} 8.5 ${f(l.len + 9)} M-8.5 ${f(l.len + 15)} Q0 ${f(l.len + 17)} 8.5 ${f(l.len + 15)}`,
      );
      l.capBot.setAttribute(
        "d",
        `M-4 ${f(l.len + 21)} L4 ${f(l.len + 21)} L3 ${f(l.len + 24)} L-3 ${f(l.len + 24)} Z`,
      );

      const gx = l.anchorX - Math.sin(angle) * (l.len + 12);
      const gy = l.anchorY + Math.cos(angle) * (l.len + 12);
      const flicker = 0.88 + 0.12 * wobble(t * 2.2 + l.phase);
      l.glowNode.setAttribute("cx", f(gx));
      l.glowNode.setAttribute("cy", f(gy));
      l.glowNode.setAttribute("opacity", f(litAmount * flicker));
    }

    // Fireflies and moths
    const critterVis = smooth(0.15, 0.72, P.night);
    crittersL.setAttribute("opacity", f(critterVis));
    for (const c of critters) {
      const x =
        c.baseX +
        Math.sin(t * c.sp + c.ph) * c.rx +
        wobble(t * 0.6 + c.ph) * 8;
      const y =
        c.baseY +
        Math.cos(t * c.sp * 1.3 + c.ph) * c.ry +
        wobble(t * 0.8 + c.ph) * 5;
      if (c.isMoth) {
        const wing = 2.2 + 1.8 * Math.abs(Math.sin(t * 14 + c.ph));
        c.node.setAttribute(
          "d",
          `M${f(x - wing)} ${f(y - 1.5)} Q${f(x)} ${f(y + 1.5)} ${f(x + wing)} ${f(y - 1.5)}`,
        );
      } else {
        const pulse = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.3 + c.ph));
        c.node.setAttribute("cx", f(x));
        c.node.setAttribute("cy", f(y));
        c.node.setAttribute("opacity", f(pulse));
        if (c.glow) {
          c.glow.setAttribute("cx", f(x));
          c.glow.setAttribute("cy", f(y));
          c.glow.setAttribute("opacity", f(critterVis * pulse * 0.85));
        }
      }
    }

    // Perch wood tint at night
    const woodTint = nightTint(PERCH_WOOD_HEX, P, 0.45);
    perchPostL.setAttribute("fill", woodTint);
    perchPostR.setAttribute("fill", woodTint);
    perchRail.setAttribute("fill", woodTint);
    for (const r of perchRivets) {
      r.setAttribute("fill", brassTint);
    }
  }

  return {
    svg,
    step,
    setTau(nextTau: number) {
      tau = ((nextTau % 1) + 1) % 1;
    },
    getTau() {
      return tau;
    },
    destroy() {
      svg.removeEventListener("pointermove", onPointerMove);
      svg.remove();
    },
  };
}

/**
 * Mount the standalone Hoot Cinema Backdrop page (used on `/backdrop-hoot` or `?backdrop=hoot-cinema`).
 * Supports `?debug` (`window.__step(seconds)`), `?capture`, `?start=0.68`, `?day=24`, `?tau=...`, `?t=...`.
 */
export function mountHootCinemaBackdropPage(root: HTMLElement): () => void {
  const q = new URLSearchParams(location.search);
  if (q.has("capture")) {
    document.body.classList.add("hoot-capture");
  }

  const wrap = document.createElement("div");
  wrap.className = "hoot-cinema-stage-wrap";
  const card = document.createElement("div");
  card.className = "hoot-cinema-card";
  wrap.appendChild(card);
  root.replaceChildren(wrap);

  const tauStart = q.has("tau")
    ? Number(q.get("tau"))
    : q.has("start")
      ? Number(q.get("start"))
      : 0.68;
  const daySeconds = q.has("day") ? Number(q.get("day")) : 24;

  const instance = createHootCinemaBackdrop(card, {
    tauStart: Number.isFinite(tauStart) ? tauStart : 0.68,
    daySeconds: Number.isFinite(daySeconds) ? daySeconds : 24,
    capture: q.has("capture"),
    frozenTau: q.has("tau"),
  });

  const stopRun = run((t, dt) => {
    instance.step(t, dt);
  });

  return () => {
    stopRun();
    instance.destroy();
  };
}
