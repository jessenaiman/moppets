/**
 * Canonical Single-Room Studio 404 2.5D Comic-Cardstock Pop-Up Soundstage (`Studio404PapercraftSet3D`).
 *
 * Replaces `studio404-stage-v3.glb` with tactile 5-layer `CutoutExtruder` pop-up flats,
 * `GateFoldRig` wings, `PopupHinge` risers, and an instant **`F` Fold-Flat Studio 404 Blueprint Map**
 * covering all 5 canonical Studio 404 zones:
 *  - Zone 01: Bare concrete & scarred timber plank stage deck + yellow gaffer `X` spikes + coiled XLR + `PullTabRailRig`
 *  - Zone 02: Stage-Left wood Control Booth (`STUDIO 404 · ON AIR`, `D-140` 12-ch TRS/XLR patch bay & cable/vinyl crate)
 *  - Zone 03: Upstage Centered Bare Wooden Drum Riser + 1990s CRT racks + Frontline Broadcast Ribbon Mic
 *  - Zone 04: Stage-Right Caretaker Repair Workbench (`2700K` gooseneck lamp, pegboard tools) + Rolling School AV Cart
 *  - Zone 05: Proscenium burgundy velvet wings + Blueprint Reverse Auditorium & Golden Hallway Doorway map
 *
 * Architectural illustration craft follows `line-art-animation` elevation rules + deterministic `Rough.js`
 * seeded brushwork (`seed` integer on every call) so offline 1080p MP4 renders never shimmer.
 */
import rough from "roughjs";
import type { RoughCanvas } from "roughjs/bin/canvas";
import type { Options as RoughOptions } from "roughjs/bin/core";
import * as THREE from "three";
import { CutoutExtruder, type ExtrudedCardGroup } from "./cutoutExtruder.ts";
import { GateFoldRig, PopupHinge, PullTabRailRig } from "./popupMechanisms.ts";

const INK = "#221712";
const PAPER_RIM = "#FFF5E4";
const PAPER_WARM = "#FBF0DC";

type Point2D = [number, number];

/** Deterministic LCG PRNG for woodgrain knots, stipple pits, and plank staggering (zero `Math.random()`). */
function createDeterministicRng(initialSeed: number): {
  next: () => number;
  range: (min: number, max: number) => number;
  seed: () => number;
} {
  let state = (initialSeed >>> 0) || 4041994;
  let roughSeed = (initialSeed & 0x3fffffff) || 1404;
  return {
    next(): number {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    },
    range(min: number, max: number): number {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return min + (state / 4294967296) * (max - min);
    },
    seed(): number {
      roughSeed = (roughSeed + 17) & 0x3fffffff;
      return roughSeed === 0 ? 1 : roughSeed;
    },
  };
}

function makeComicFlatTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, rc: RoughCanvas, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const rc = rough.canvas(c);
  draw(ctx, rc, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a die-cut `#FFF5E4` scissor-cut cardstock margin + double `#221712` sepia architectural ink frame.
 */
function drawDieCutCardFrame(
  ctx: CanvasRenderingContext2D,
  rc: RoughCanvas,
  nextSeed: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  extraSilhouette?: (ctx: CanvasRenderingContext2D) => void,
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const traceOuter = () => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (extraSilhouette) extraSilhouette(ctx);
  };

  // Wide cream scissor-cut border (`#FFF5E4`) so `CutoutExtruder` alphaTest (0.4) extrudes a crisp rim
  traceOuter();
  ctx.lineWidth = 24;
  ctx.strokeStyle = PAPER_RIM;
  ctx.stroke();
  ctx.fillStyle = PAPER_RIM;
  ctx.fill();

  // Warm interior backing fill
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(4, r - 2));
  ctx.fillStyle = fill;
  ctx.fill();

  // Hand-inked double sepia architectural elevation frame
  rc.rectangle(x + 2, y + 2, w - 4, h - 4, {
    seed: nextSeed(),
    roughness: 0.85,
    bowing: 0.7,
    stroke: INK,
    strokeWidth: 5.2,
  });
  rc.rectangle(x + 9, y + 9, w - 18, h - 18, {
    seed: nextSeed(),
    roughness: 0.65,
    bowing: 0.5,
    stroke: INK,
    strokeWidth: 1.6,
  });
  ctx.restore();
}

/** Draws a catenary-draped studio cable with sepia ink casing, drop shadow, and highlight core. */
function drawCatenaryCord(
  ctx: CanvasRenderingContext2D,
  rc: RoughCanvas,
  nextSeed: () => number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sag: number,
  color: string,
  width = 5.2,
): void {
  const mx = (x1 + x2) * 0.5;
  const my = Math.max(y1, y2) + sag;
  const q1x = x1 + (mx - x1) * 0.45;
  const q1y = y1 + (my - y1) * 0.78;
  const q2x = x2 + (mx - x2) * 0.45;
  const q2y = y2 + (my - y2) * 0.78;
  const pts: Point2D[] = [
    [x1, y1],
    [q1x, q1y],
    [mx, my],
    [q2x, q2y],
    [x2, y2],
  ];

  // Soft cast shadow on panel
  rc.curve(
    pts.map(([px, py]) => [px + 2, py + 4] as Point2D),
    {
      seed: nextSeed(),
      roughness: 0.45,
      stroke: "rgba(18, 12, 9, 0.42)",
      strokeWidth: width + 2.5,
    },
  );
  // Sepia ink outer casing
  rc.curve(pts, {
    seed: nextSeed(),
    roughness: 0.55,
    stroke: INK,
    strokeWidth: width + 3.2,
  });
  // Colored jacket core
  rc.curve(pts, {
    seed: nextSeed(),
    roughness: 0.4,
    stroke: color,
    strokeWidth: width,
  });

  // Inked strain-relief connector boots at both ends
  ctx.save();
  ctx.fillStyle = "#D4A459";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  for (const [bx, by] of [
    [x1, y1],
    [x2, y2],
  ] as const) {
    ctx.beginPath();
    ctx.arc(bx, by, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function createStageDeckTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(1024, 768, (ctx, rc, w, h) => {
    const rng = createDeterministicRng(4040101);
    const apronY = Math.round(h * 0.78);

    // Deep umber subfloor bed (Zero Persian rug!)
    ctx.fillStyle = "#261C16";
    ctx.fillRect(0, 0, w, h);

    // 1. Hand-sketched Rough.js scarred warehouse timber planks (`y <= 0.78 * h`)
    const plankPalette = ["#4E392B", "#433024", "#574031", "#3E2C21", "#4B3629", "#533C2D"];
    const plankH = 43;
    let rowIdx = 0;

    for (let y = 0; y < apronY; y += plankH) {
      const rowHeight = Math.min(plankH, apronY - y);
      let x = -Math.floor(((rowIdx * 137 + 53) % 190));
      let colIdx = 0;

      while (x < w) {
        const pw = 195 + Math.floor(((rowIdx * 71 + colIdx * 97) % 115));
        const drawX = Math.max(0, x);
        const drawW = Math.min(w, x + pw) - drawX;

        if (drawW > 6) {
          const fillCol = plankPalette[(rowIdx * 3 + colIdx * 5) % plankPalette.length]!;
          rc.rectangle(drawX + 1, y + 1, drawW - 2, rowHeight - 2, {
            seed: rng.seed(),
            roughness: 1.15,
            bowing: 0.85,
            fill: fillCol,
            fillStyle: "solid",
            stroke: INK,
            strokeWidth: 2.1,
          });

          // Subtle hachure shadow tucked along bottom plank seam
          if (rowHeight > 14) {
            rc.rectangle(drawX + 3, y + rowHeight - 9, Math.max(4, drawW - 6), 7, {
              seed: rng.seed(),
              roughness: 0.9,
              fill: "rgba(22, 14, 10, 0.34)",
              fillStyle: "hachure",
              hachureAngle: -32,
              hachureGap: 6,
              fillWeight: 1.1,
              stroke: "none",
            });
          }

          // Fine woodgrain ink curves (`line-art-animation` detail pen ~0.5x scene pen)
          if (drawW > 48 && rowHeight > 20) {
            for (let g = 0; g < 2; g++) {
              const gy = y + 10 + g * (rowHeight * 0.42) + rng.range(-2.5, 2.5);
              const bow = rng.range(-4.5, 4.5);
              rc.curve(
                [
                  [drawX + 8, gy],
                  [drawX + drawW * 0.36, gy + bow],
                  [drawX + drawW * 0.72, gy - bow * 0.7],
                  [drawX + drawW - 8, gy + rng.range(-2, 2)],
                ],
                {
                  seed: rng.seed(),
                  roughness: 0.85,
                  stroke: "rgba(34, 23, 18, 0.46)",
                  strokeWidth: 1.15,
                },
              );
            }

            // Occasional hand-inked timber knot oval
            if ((rowIdx + colIdx) % 4 === 1 && drawW > 110) {
              const kx = drawX + drawW * rng.range(0.32, 0.68);
              const ky = y + rowHeight * 0.52;
              rc.ellipse(kx, ky, 18, 8, {
                seed: rng.seed(),
                roughness: 0.9,
                fill: "#2F2018",
                fillStyle: "solid",
                stroke: INK,
                strokeWidth: 1.3,
              });
            }
          }

          // Plank-end iron nail dots on both sides of butt joints
          ctx.fillStyle = INK;
          if (x > 4 && x < w - 8 && rowHeight > 22) {
            for (const ny of [y + 10, y + rowHeight - 10]) {
              ctx.beginPath();
              ctx.arc(x - 6, ny, 2.1, 0, Math.PI * 2);
              ctx.arc(x + 6, ny, 2.1, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        x += pw;
        colIdx++;
      }

      // Scarred stage drag scuffs across center boards
      if (rowIdx >= 5 && rowIdx <= 10 && rowIdx % 2 === 0) {
        const sx = rng.range(240, 680);
        rc.line(sx, y + 15, sx + rng.range(38, 84), y + 18, {
          seed: rng.seed(),
          roughness: 1.2,
          stroke: "rgba(218, 178, 134, 0.16)",
          strokeWidth: 1.6,
        });
      }
      rowIdx++;
    }

    // 2. Front dark-slate concrete apron (`y > 0.78 * h`) + brass threshold strip + street cracks
    const apronH = h - apronY;
    rc.rectangle(0, apronY, w, apronH, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#31363E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3,
    });
    // Subtle hachure wear band along downstage concrete lip
    rc.rectangle(0, h - 34, w, 34, {
      seed: rng.seed(),
      roughness: 1.0,
      fill: "rgba(18, 20, 25, 0.42)",
      fillStyle: "hachure",
      hachureAngle: -48,
      hachureGap: 7,
      fillWeight: 1.2,
      stroke: "none",
    });

    // Concrete expansion joints
    for (const jx of [256, 512, 768]) {
      rc.line(jx, apronY + 6, jx, h, {
        seed: rng.seed(),
        roughness: 0.75,
        stroke: "rgba(20, 22, 26, 0.65)",
        strokeWidth: 2.0,
      });
    }

    // Hand-inked hairline concrete cracks (`line-art-animation` street elevation crack style)
    const cracks: { main: Point2D[]; spur?: Point2D[] }[] = [
      {
        main: [
          [142, apronY + 8],
          [154, apronY + 38],
          [139, apronY + 72],
          [161, apronY + 112],
        ],
        spur: [
          [154, apronY + 38],
          [178, apronY + 56],
          [192, apronY + 64],
        ],
      },
      {
        main: [
          [438, h - 4],
          [426, h - 44],
          [444, h - 78],
          [435, h - 108],
        ],
        spur: [
          [426, h - 44],
          [402, h - 62],
        ],
      },
      {
        main: [
          [694, apronY + 10],
          [712, apronY + 42],
          [704, apronY + 84],
          [726, apronY + 124],
        ],
        spur: [
          [712, apronY + 42],
          [738, apronY + 54],
        ],
      },
      {
        main: [
          [886, h - 8],
          [872, h - 48],
          [884, h - 82],
        ],
      },
    ];
    for (const cr of cracks) {
      rc.linearPath(
        cr.main.map(([cx, cy]) => [cx + 1.5, cy + 1] as Point2D),
        {
          seed: rng.seed(),
          roughness: 0.9,
          stroke: "rgba(216, 224, 234, 0.14)",
          strokeWidth: 1.1,
        },
      );
      rc.linearPath(cr.main, {
        seed: rng.seed(),
        roughness: 1.1,
        stroke: "#181B20",
        strokeWidth: 1.5,
      });
      if (cr.spur) {
        rc.linearPath(cr.spur, {
          seed: rng.seed(),
          roughness: 1.05,
          stroke: "#181B20",
          strokeWidth: 1.1,
        });
      }
    }

    // Scarred brass threshold strip with countersunk screws
    rc.rectangle(0, apronY - 7, w, 13, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#C99A54",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });
    rc.line(0, apronY - 3, w, apronY - 3, {
      seed: rng.seed(),
      roughness: 0.6,
      stroke: "rgba(255, 240, 198, 0.45)",
      strokeWidth: 1.5,
    });
    ctx.fillStyle = "#5A3F1E";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    for (let sx = 36; sx < w; sx += 76) {
      ctx.beginPath();
      ctx.arc(sx, apronY - 0.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Hand-sketched yellow gaffer-tape `X` stage spike marks
    const drawGafferX = (gx: number, gy: number, armLen: number, armHalfW: number, tilt: number) => {
      for (const baseAng of [Math.PI * 0.25 + tilt, -Math.PI * 0.25 + tilt]) {
        const ca = Math.cos(baseAng);
        const sa = Math.sin(baseAng);
        const nx = -sa;
        const ny = ca;
        const poly: Point2D[] = [
          [gx - ca * armLen + nx * armHalfW, gy - sa * armLen + ny * armHalfW],
          [gx + ca * armLen + nx * armHalfW, gy + sa * armLen + ny * armHalfW],
          [gx + ca * armLen - nx * armHalfW, gy + sa * armLen - ny * armHalfW],
          [gx - ca * armLen - nx * armHalfW, gy - sa * armLen - ny * armHalfW],
        ];
        rc.polygon(poly, {
          seed: rng.seed(),
          roughness: 1.15,
          bowing: 0.9,
          fill: "#E8B84B",
          fillStyle: "solid",
          stroke: INK,
          strokeWidth: 2.4,
        });
      }
    };

    drawGafferX(w * 0.5, h * 0.52, 28, 6.2, 0.03);
    drawGafferX(w * 0.33, h * 0.54, 24, 5.5, -0.05);
    drawGafferX(w * 0.67, h * 0.54, 24, 5.5, 0.04);

    // 4. Coiled studio XLR cable resting near the apron edge (stage-left downstage)
    const coilX = 196;
    const coilY = apronY - 56;
    for (let i = 0; i < 4; i++) {
      const ox = coilX + (i - 1.5) * 4.5;
      const oy = coilY + ((i % 2) - 0.5) * 3.5;
      const ew = 104 - i * 5;
      const eh = 56 - i * 3;
      const loopOpts: RoughOptions = {
        seed: rng.seed(),
        roughness: 1.05,
        bowing: 0.9,
        stroke: INK,
        strokeWidth: 7.5,
      };
      rc.ellipse(ox, oy, ew, eh, loopOpts);
      rc.ellipse(ox, oy, ew, eh, {
        seed: rng.seed(),
        roughness: 0.85,
        stroke: i % 2 === 0 ? "#2A3038" : "#363E48",
        strokeWidth: 3.6,
      });
    }
    // Yellow gaffer/velcro cable tie binding the coil
    rc.rectangle(coilX - 7, coilY + 19, 14, 15, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#E8B84B",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.0,
    });
    // Loose cable tail + 3-pin silver XLR barrel resting beside the coil
    rc.curve(
      [
        [coilX + 46, coilY + 8],
        [coilX + 74, coilY + 22],
        [coilX + 94, coilY + 18],
      ],
      { seed: rng.seed(), roughness: 0.8, stroke: INK, strokeWidth: 7.2 },
    );
    rc.curve(
      [
        [coilX + 46, coilY + 8],
        [coilX + 74, coilY + 22],
        [coilX + 94, coilY + 18],
      ],
      { seed: rng.seed(), roughness: 0.65, stroke: "#2E343D", strokeWidth: 3.5 },
    );
    rc.rectangle(coilX + 92, coilY + 12, 24, 11, {
      seed: rng.seed(),
      roughness: 0.75,
      fill: "#C4CCD4",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
  });
}

function createBlueprintOverlayTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(1024, 768, (ctx, _rc, w, h) => {
    ctx.fillStyle = "#182430";
    ctx.fillRect(0, 0, w, h);

    // Blueprint grid
    ctx.strokeStyle = "rgba(122, 214, 240, 0.18)";
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Dashed pop-up fold lines & 5 canonical Studio 404 soundstage zones!
    const drawZoneBox = (
      x: number,
      y: number,
      zw: number,
      zh: number,
      code: string,
      title: string,
      sub: string,
      accent: string,
    ) => {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(x, y, zw, zh);
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(12, 20, 28, 0.82)";
      ctx.fillRect(x + 8, y + 8, zw - 16, 52);
      ctx.fillStyle = accent;
      ctx.font = "bold 17px monospace";
      ctx.fillText(`${code} · ${title}`, x + 16, y + 30);
      ctx.fillStyle = "#E8F4F8";
      ctx.font = "14px monospace";
      ctx.fillText(sub, x + 16, y + 50);
      ctx.restore();
    };

    drawZoneBox(36, 92, 250, 390, "ZONE 02", "CONTROL BOOTH", "ON AIR · D-140 12-Ch TRS/XLR · Crates", "#FFBE73");
    drawZoneBox(308, 56, 408, 224, "ZONE 03", "DRUM RISER & CRT RACKS", "Bare Oak Riser · 90s Broadcast CRTs", "#62F7FF");
    drawZoneBox(308, 298, 408, 256, "ZONE 01", "BARE STAGE DECK", "Gaffer Spikes · Pull-Tab Rail · Mic", "#FFE082");
    drawZoneBox(738, 92, 250, 390, "ZONE 04", "REPAIR WORKBENCH", "2700K Lamp · Soldering · AV Cart", "#8CFF9E");
    drawZoneBox(180, 574, 664, 162, "ZONE 05", "AUDITORIUM & DOORS", "Burgundy Velvet Rows · 1-in Golden Hallway Stripe", "#FF8FA3");
  });
}

function createControlBoothTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(512, 512, (ctx, rc) => {
    const rng = createDeterministicRng(4040202);

    // 1. Die-cut `#FFF5E4` paper margin + double sepia ink frame with top ON AIR lightbox crown
    drawDieCutCardFrame(ctx, rc, rng.seed, 24, 42, 464, 450, 16, "#5C3B28", (c) => {
      c.roundRect(84, 22, 344, 48, 10);
    });

    // 2. Rough.js warm walnut acoustic vertical wood slats (`koshi` rhythm — every 4th slat structural)
    let slatIdx = 0;
    for (let sx = 38; sx <= 468; sx += 16) {
      const isMajor = slatIdx % 4 === 0;
      const sw = isMajor ? 10 : 7;
      const col = isMajor ? "#482D1D" : slatIdx % 2 === 0 ? "#6A4630" : "#563826";
      rc.rectangle(sx, 54, sw, 424, {
        seed: rng.seed(),
        roughness: 0.9,
        bowing: 0.6,
        fill: col,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: isMajor ? 2.0 : 1.2,
      });
      slatIdx++;
    }
    // Horizontal chair-rail timber batten dividing window wall & lower patch bay wall
    rc.rectangle(34, 302, 444, 14, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#42291A",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });

    // 3. Glowing vintage `STUDIO 404 · ON AIR` broadcast lightbox with hachure metal housing
    const signHalo = ctx.createRadialGradient(256, 68, 18, 256, 68, 195);
    signHalo.addColorStop(0, "rgba(255, 96, 78, 0.42)");
    signHalo.addColorStop(1, "rgba(255, 80, 64, 0)");
    ctx.fillStyle = signHalo;
    ctx.fillRect(36, 22, 440, 128);

    rc.rectangle(88, 28, 336, 74, {
      seed: rng.seed(),
      roughness: 0.95,
      fill: "#231E1D",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 4.2,
    });
    rc.rectangle(92, 32, 328, 66, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#423937",
      fillStyle: "hachure",
      hachureAngle: 42,
      hachureGap: 6,
      fillWeight: 1.3,
      stroke: INK,
      strokeWidth: 1.8,
    });
    // Illuminated red-amber glass lens (`emissiveMap` + HDR bloom target)
    rc.rectangle(104, 40, 304, 50, {
      seed: rng.seed(),
      roughness: 0.65,
      fill: "#FF4A42",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3.0,
    });
    ctx.fillStyle = "#FF7863";
    ctx.fillRect(112, 46, 288, 12);
    ctx.save();
    ctx.font = "bold 24px monospace";
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#5C120E";
    ctx.strokeText("STUDIO 404 · ON AIR", 256, 73);
    ctx.fillStyle = "#FFF9EE";
    ctx.fillText("STUDIO 404 · ON AIR", 256, 73);
    ctx.restore();

    // 4. Angled observation window with warm amber interior glow, engineer chair, VU bridge & faders
    const winX = 50;
    const winY = 118;
    const winW = 412;
    const winH = 174;

    // Outer angled booth window casing
    rc.rectangle(winX, winY, winW, winH, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#2C2019",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 4.2,
    });

    // Warm amber interior glass glow (clipped inside angled pane)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(winX + 12, winY + 10);
    ctx.lineTo(winX + winW - 12, winY + 10);
    ctx.lineTo(winX + winW - 20, winY + winH - 12);
    ctx.lineTo(winX + 20, winY + winH - 12);
    ctx.closePath();
    ctx.clip();

    const boothGlow = ctx.createRadialGradient(256, winY + 68, 16, 256, winY + 92, 230);
    boothGlow.addColorStop(0, "#FFEAB3");
    boothGlow.addColorStop(0.55, "#F2B661");
    boothGlow.addColorStop(1, "#A86631");
    ctx.fillStyle = boothGlow;
    ctx.fillRect(winX, winY, winW, winH);

    // Back booth acoustic wall subtle horizontal lines
    for (let by = winY + 26; by < winY + 118; by += 18) {
      rc.line(winX + 18, by, winX + winW - 18, by, {
        seed: rng.seed(),
        roughness: 0.7,
        stroke: "rgba(92, 52, 24, 0.22)",
        strokeWidth: 1.2,
      });
    }

    // Studio engineer swivel chair silhouette behind the console
    rc.rectangle(292, winY + 46, 58, 66, {
      seed: rng.seed(),
      roughness: 0.95,
      fill: "#3A261D",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });
    rc.rectangle(302, winY + 32, 38, 18, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#3A261D",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Curved chair armrests
    rc.line(282, winY + 92, 294, winY + 108, { seed: rng.seed(), stroke: INK, strokeWidth: 3.2 });
    rc.line(360, winY + 92, 348, winY + 108, { seed: rng.seed(), stroke: INK, strokeWidth: 3.2 });

    // VU meter bridge atop mixing console (`6` illuminated meters + ink needles)
    rc.rectangle(86, winY + 100, 296, 24, {
      seed: rng.seed(),
      roughness: 0.75,
      fill: "#22262E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });
    for (let m = 0; m < 6; m++) {
      const mx = 96 + m * 47;
      const my = winY + 105;
      ctx.fillStyle = m === 2 || m === 3 ? "#80FFEA" : "#FFE29A";
      ctx.fillRect(mx, my, 38, 14);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mx, my, 38, 14);
      // Tiny VU needle
      ctx.beginPath();
      ctx.moveTo(mx + 19, my + 13);
      ctx.lineTo(mx + 12 + ((m * 7) % 18), my + 3);
      ctx.stroke();
    }

    // Mixing console desk surface + 12 inked channel faders + talkback gooseneck mic
    rc.polygon(
      [
        [72, winY + 124],
        [406, winY + 124],
        [424, winY + 166],
        [58, winY + 166],
      ],
      {
        seed: rng.seed(),
        roughness: 0.85,
        fill: "#2D323C",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 3.0,
      },
    );
    for (let f = 0; f < 12; f++) {
      const fx = 90 + f * 25;
      const fy1 = winY + 131;
      const fy2 = winY + 157;
      ctx.strokeStyle = "#14171C";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(fx, fy1);
      ctx.lineTo(fx - 2, fy2);
      ctx.stroke();
      const capY = fy1 + 4 + ((f * 11 + 5) % 16);
      const capCol = f === 0 || f === 1 ? "#FF6B6B" : f >= 10 ? "#FFB84D" : PAPER_WARM;
      ctx.fillStyle = capCol;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fillRect(fx - 5, capY, 9, 5);
      ctx.strokeRect(fx - 5, capY, 9, 5);
    }
    // Talkback gooseneck mic silhouette on console right
    rc.curve(
      [
        [392, winY + 126],
        [404, winY + 96],
        [380, winY + 86],
      ],
      { seed: rng.seed(), roughness: 0.7, stroke: INK, strokeWidth: 2.6 },
    );
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(378, winY + 86, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Diagonal glass reflection strokes across the studio glass
    for (const [rx1, ry1, rx2, ry2, rw] of [
      [84, winY + 154, 166, winY + 18, 7],
      [112, winY + 154, 194, winY + 18, 3],
      [338, winY + 154, 412, winY + 32, 5],
    ] as const) {
      rc.line(rx1, ry1, rx2, ry2, {
        seed: rng.seed(),
        roughness: 0.55,
        stroke: "rgba(255, 250, 238, 0.48)",
        strokeWidth: rw,
      });
    }
    ctx.restore();

    // Center window mullion bar & crisp angled inner glass bezel
    rc.line(256, winY + 10, 256, winY + winH - 12, {
      seed: rng.seed(),
      roughness: 0.7,
      stroke: INK,
      strokeWidth: 4.5,
    });
    rc.polygon(
      [
        [winX + 12, winY + 10],
        [winX + winW - 12, winY + 10],
        [winX + winW - 20, winY + winH - 12],
        [winX + 20, winY + winH - 12],
      ],
      {
        seed: rng.seed(),
        roughness: 0.8,
        stroke: INK,
        strokeWidth: 3.4,
      },
    );

    // 5. `D-140 · 12-CH XLR/TRS` patch bay with 12 brass jacks + 4 catenary-draped colored patch cords
    const pbX = 48;
    const pbY = 324;
    const pbW = 250;
    const pbH = 148;

    rc.rectangle(pbX, pbY, pbW, pbH, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#242831",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3.8,
    });
    rc.rectangle(pbX + 4, pbY + 4, pbW - 8, pbH - 8, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "rgba(12, 14, 18, 0.45)",
      fillStyle: "hachure",
      hachureAngle: -42,
      hachureGap: 7,
      fillWeight: 1.1,
      stroke: "none",
    });

    // Header legend & paper scribble strip
    ctx.fillStyle = "#F0C978";
    ctx.font = "bold 14px monospace";
    ctx.textAlign = "left";
    ctx.fillText("D-140 · 12-CH XLR/TRS", pbX + 14, pbY + 22);

    rc.rectangle(pbX + 14, pbY + 29, pbW - 28, 13, {
      seed: rng.seed(),
      roughness: 0.6,
      fill: PAPER_WARM,
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 1.4,
    });

    const jackCoords: Point2D[] = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        const jx = pbX + 30 + c * 38;
        const jy = pbY + 62 + r * 38;
        jackCoords.push([jx, jy]);

        if (r === 0) {
          ctx.fillStyle = INK;
          ctx.font = "bold 9px monospace";
          ctx.textAlign = "center";
          ctx.fillText(String(c + 1).padStart(2, "0"), jx, pbY + 39);
        }

        rc.circle(jx, jy, 18, {
          seed: rng.seed(),
          roughness: 0.85,
          fill: "#C99A54",
          fillStyle: "solid",
          stroke: INK,
          strokeWidth: 2.2,
        });
        ctx.fillStyle = "#14110F";
        ctx.beginPath();
        ctx.arc(jx, jy, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4 catenary-draped colored patch cords (`cyan`, `amber`, `coral`, `mint` sag curves!)
    drawCatenaryCord(ctx, rc, rng.seed, jackCoords[0]![0], jackCoords[0]![1], jackCoords[8]![0], jackCoords[8]![1], 42, "#4BE8F5");
    drawCatenaryCord(ctx, rc, rng.seed, jackCoords[1]![0], jackCoords[1]![1], jackCoords[4]![0], jackCoords[4]![1], 56, "#FFB84D");
    drawCatenaryCord(ctx, rc, rng.seed, jackCoords[3]![0], jackCoords[3]![1], jackCoords[10]![0], jackCoords[10]![1], 44, "#FF6E6B");
    drawCatenaryCord(ctx, rc, rng.seed, jackCoords[5]![0], jackCoords[5]![1], jackCoords[11]![0], jackCoords[11]![1], 36, "#5CF2B2");

    // 6. Slatted wooden milk crate stuffed with coiled cables & tilted 12" vinyl sleeves
    const crX = 314;
    const crY = 352;
    const crW = 148;
    const crH = 122;

    // Contents drawn BEFORE front slats so wooden crate slats occlude them cleanly!
    // Tilted vinyl record sleeves + black LP edge peeking out
    const sleeves = [
      { x: crX + 14, y: crY - 30, w: 54, h: 66, tilt: -0.14, col: "#D95D4E" },
      { x: crX + 44, y: crY - 34, w: 56, h: 68, tilt: -0.04, col: "#4A82A8" },
      { x: crX + 76, y: crY - 26, w: 52, h: 64, tilt: 0.11, col: "#E3BE62" },
    ];
    for (const sl of sleeves) {
      ctx.save();
      ctx.translate(sl.x + sl.w * 0.5, sl.y + sl.h * 0.5);
      ctx.rotate(sl.tilt);
      rc.rectangle(-sl.w * 0.5, -sl.h * 0.5, sl.w, sl.h, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: sl.col,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.3,
      });
      // Cream center record label peeking inside sleeve
      rc.line(-sl.w * 0.34, -sl.h * 0.28, sl.w * 0.34, -sl.h * 0.28, {
        seed: rng.seed(),
        stroke: PAPER_WARM,
        strokeWidth: 3,
      });
      ctx.restore();
    }
    // Black vinyl LP disc rim peeking out of blue sleeve
    rc.arc(crX + 74, crY - 26, 42, 42, Math.PI * 1.08, Math.PI * 1.92, true, {
      seed: rng.seed(),
      roughness: 0.7,
      fill: "#1D1F24",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Coiled audio cables looping over crate rim
    for (const [cx, cy, col] of [
      [crX + 34, crY + 4, "#2A3038"],
      [crX + 114, crY + 2, "#3CA6A6"],
      [crX + 122, crY + 8, "#262B32"],
    ] as const) {
      rc.ellipse(cx, cy, 38, 28, {
        seed: rng.seed(),
        roughness: 1.0,
        stroke: INK,
        strokeWidth: 6.2,
      });
      rc.ellipse(cx, cy, 38, 28, {
        seed: rng.seed(),
        roughness: 0.85,
        stroke: col,
        strokeWidth: 3.0,
      });
    }

    // Crate dark interior shadow cavity
    ctx.fillStyle = "#2A1A11";
    ctx.fillRect(crX + 6, crY + 4, crW - 12, crH - 8);

    // Corner oak posts + 4 horizontal Rough.js wooden crate slats
    for (const px of [crX, crX + crW - 14]) {
      rc.rectangle(px, crY, 14, crH, {
        seed: rng.seed(),
        roughness: 1.0,
        fill: "#734C29",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.4,
      });
    }
    for (let s = 0; s < 4; s++) {
      const sy = crY + 4 + s * 30;
      rc.rectangle(crX - 2, sy, crW + 4, 22, {
        seed: rng.seed(),
        roughness: 1.05,
        fill: s % 2 === 0 ? "#9C6D3E" : "#8A5E34",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.5,
      });
      if (s === 0) {
        // Carry handle cutout slot in top slat
        rc.ellipse(crX + crW * 0.5, sy + 11, 44, 9, {
          seed: rng.seed(),
          roughness: 0.8,
          fill: "#2A1A11",
          fillStyle: "solid",
          stroke: INK,
          strokeWidth: 2.0,
        });
      }
      // Corner nail dots
      ctx.fillStyle = INK;
      for (const nx of [crX + 6, crX + crW - 6]) {
        ctx.beginPath();
        ctx.arc(nx, sy + 7, 1.8, 0, Math.PI * 2);
        ctx.arc(nx, sy + 15, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function createWorkbenchWingTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(512, 512, (ctx, rc) => {
    const rng = createDeterministicRng(4040404);

    // 1. Die-cut `#FFF5E4` paper margin + double sepia ink frame
    drawDieCutCardFrame(ctx, rc, rng.seed, 22, 34, 468, 458, 16, "#495059");

    // Subtle painted cinderblock / plaster workshop wall seams
    for (let wy = 88; wy < 470; wy += 44) {
      rc.line(34, wy, 478, wy, {
        seed: rng.seed(),
        roughness: 0.85,
        stroke: "rgba(28, 32, 38, 0.28)",
        strokeWidth: 1.3,
      });
    }

    // 2. Rough.js pegboard wall with inked hand-tool silhouettes hanging on hooks
    const pegX = 42;
    const pegY = 56;
    const pegW = 282;
    const pegH = 196;

    rc.rectangle(pegX, pegY, pegW, pegH, {
      seed: rng.seed(),
      roughness: 1.0,
      fill: "#75563C",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3.8,
    });
    rc.rectangle(pegX + 6, pegY + 6, pegW - 12, pegH - 12, {
      seed: rng.seed(),
      roughness: 0.8,
      stroke: "#4A3422",
      strokeWidth: 2.0,
    });

    // Deterministic pegboard hole matrix
    ctx.fillStyle = INK;
    for (let py = pegY + 20; py <= pegY + pegH - 18; py += 20) {
      for (let px = pegX + 20; px <= pegX + pegW - 18; px += 20) {
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Tool 1: Open-end box wrench on wire hook (`x = 78`)
    rc.rectangle(73, pegY + 42, 11, 82, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#B9C3CE",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.3,
    });
    rc.arc(78.5, pegY + 38, 26, 24, Math.PI * 0.2, Math.PI * 1.85, true, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#B9C3CE",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.3,
    });
    rc.circle(78.5, pegY + 126, 20, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#B9C3CE",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.3,
    });
    ctx.fillStyle = "#75563C";
    ctx.beginPath();
    ctx.arc(78.5, pegY + 126, 5, 0, Math.PI * 2);
    ctx.fill();

    // Tool 2: Needle-nose pliers (`x = 132`)
    rc.polygon(
      [
        [132, pegY + 30],
        [140, pegY + 68],
        [124, pegY + 68],
      ],
      {
        seed: rng.seed(),
        roughness: 0.85,
        fill: "#AEB8C4",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.2,
      },
    );
    rc.curve(
      [
        [128, pegY + 68],
        [116, pegY + 102],
        [119, pegY + 134],
      ],
      { seed: rng.seed(), roughness: 0.8, stroke: INK, strokeWidth: 7.5 },
    );
    rc.curve(
      [
        [128, pegY + 68],
        [116, pegY + 102],
        [119, pegY + 134],
      ],
      { seed: rng.seed(), roughness: 0.65, stroke: "#D9564A", strokeWidth: 4.0 },
    );
    rc.curve(
      [
        [136, pegY + 68],
        [148, pegY + 102],
        [145, pegY + 134],
      ],
      { seed: rng.seed(), roughness: 0.8, stroke: INK, strokeWidth: 7.5 },
    );
    rc.curve(
      [
        [136, pegY + 68],
        [148, pegY + 102],
        [145, pegY + 134],
      ],
      { seed: rng.seed(), roughness: 0.65, stroke: "#D9564A", strokeWidth: 4.0 },
    );

    // Tool 3: Vintage amber-handle screwdriver (`x = 182`)
    rc.rectangle(174, pegY + 34, 16, 44, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#E5A23C",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.3,
    });
    rc.line(179, pegY + 40, 179, pegY + 72, { seed: rng.seed(), stroke: INK, strokeWidth: 1.3 });
    rc.line(185, pegY + 40, 185, pegY + 72, { seed: rng.seed(), stroke: INK, strokeWidth: 1.3 });
    rc.line(182, pegY + 78, 182, pegY + 140, {
      seed: rng.seed(),
      roughness: 0.7,
      stroke: "#C8D2DC",
      strokeWidth: 4.5,
    });
    rc.line(182, pegY + 78, 182, pegY + 140, {
      seed: rng.seed(),
      roughness: 0.7,
      stroke: INK,
      strokeWidth: 1.8,
    });

    // Tool 4: Roll of yellow gaffer tape on peg (`x = 238, y = 104`)
    rc.circle(238, pegY + 62, 54, {
      seed: rng.seed(),
      roughness: 1.0,
      fill: "#E4B54A",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });
    rc.circle(238, pegY + 62, 26, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#75563C",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Torn gaffer tape tab hanging off the roll
    rc.polygon(
      [
        [260, pegY + 72],
        [272, pegY + 98],
        [258, pegY + 102],
        [250, pegY + 78],
      ],
      {
        seed: rng.seed(),
        roughness: 0.95,
        fill: "#E4B54A",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.0,
      },
    );

    // 3. Warm `2700K` brass gooseneck lamp + radial golden light cone
    const lampX = 250;
    const lampY = 142;

    // Conical + radial 2700K golden light pool washing onto the scarred oak bench
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lampX - 16, lampY + 8);
    ctx.lineTo(lampX + 18, lampY + 8);
    ctx.lineTo(328, 304);
    ctx.lineTo(84, 304);
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(lampX, lampY + 12, 6, lampX - 24, 248, 175);
    coneGrad.addColorStop(0, "rgba(255, 236, 166, 0.88)");
    coneGrad.addColorStop(0.52, "rgba(255, 206, 112, 0.36)");
    coneGrad.addColorStop(1, "rgba(255, 190, 92, 0)");
    ctx.fillStyle = coneGrad;
    ctx.fill();
    ctx.restore();

    // Flexible brass gooseneck arm clamped to bench back right
    rc.curve(
      [
        [302, 286],
        [324, 196],
        [296, 120],
        [lampX + 6, lampY - 8],
      ],
      { seed: rng.seed(), roughness: 0.75, stroke: INK, strokeWidth: 11.5 },
    );
    rc.curve(
      [
        [302, 286],
        [324, 196],
        [296, 120],
        [lampX + 6, lampY - 8],
      ],
      { seed: rng.seed(), roughness: 0.65, stroke: "#CFA054", strokeWidth: 6.2 },
    );
    // Brass bell shade + warm 2700K bulb core
    ctx.fillStyle = "#FFF7D6";
    ctx.beginPath();
    ctx.arc(lampX, lampY + 10, 10, 0, Math.PI * 2);
    ctx.fill();
    rc.arc(lampX, lampY + 8, 52, 42, Math.PI * 1.02, Math.PI * 1.98, true, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#D89A36",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.8,
    });
    rc.arc(lampX, lampY + 8, 50, 40, Math.PI * 1.08, Math.PI * 1.55, false, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#8C5B18",
      fillStyle: "hachure",
      hachureAngle: 55,
      hachureGap: 5,
      stroke: "none",
    });

    // 4. Scarred oak workbench + schematic blueprint + soldering iron in stand + glowing vacuum tube
    // Bench props resting on tabletop (`y = 286`)
    // (a) Spare glowing vacuum tube on octal socket (`x = 224`)
    const tubeHalo = ctx.createRadialGradient(228, 262, 2, 228, 262, 26);
    tubeHalo.addColorStop(0, "rgba(255, 178, 84, 0.85)");
    tubeHalo.addColorStop(1, "rgba(255, 150, 56, 0)");
    ctx.fillStyle = tubeHalo;
    ctx.beginPath();
    ctx.arc(228, 262, 26, 0, Math.PI * 2);
    ctx.fill();

    rc.rectangle(215, 274, 26, 12, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#2A1F1C",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    rc.arc(228, 274, 22, 52, Math.PI, Math.PI * 2, true, {
      seed: rng.seed(),
      roughness: 0.75,
      fill: "rgba(218, 240, 246, 0.72)",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Glowing orange-amber 2700K heater filament inside vacuum tube
    ctx.strokeStyle = "#FF9838";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(224, 272);
    ctx.lineTo(228, 255);
    ctx.lineTo(232, 272);
    ctx.stroke();

    // (b) Soldering iron in coiled wire stand (`x = 158`)
    rc.rectangle(144, 274, 34, 12, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#343942",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Spiral holder cage
    for (let c = 0; c < 3; c++) {
      rc.ellipse(162 + c * 5, 264 - c * 5, 14, 9, {
        seed: rng.seed(),
        roughness: 0.85,
        stroke: "#B8C2CC",
        strokeWidth: 1.8,
      });
    }
    // Pencil soldering iron shaft + insulated handle
    rc.line(136, 236, 180, 274, { seed: rng.seed(), stroke: INK, strokeWidth: 5.5 });
    rc.line(136, 236, 158, 255, { seed: rng.seed(), stroke: "#C95B48", strokeWidth: 3.4 });
    rc.line(158, 255, 180, 274, { seed: rng.seed(), stroke: "#C8D2DC", strokeWidth: 2.6 });
    // Tiny rosin-solder wisp of curl smoke
    rc.curve(
      [
        [181, 270],
        [187, 254],
        [180, 238],
        [186, 224],
      ],
      {
        seed: rng.seed(),
        roughness: 0.85,
        stroke: "rgba(245, 240, 228, 0.55)",
        strokeWidth: 1.5,
      },
    );

    // Scarred oak butcher-block tabletop & sturdy legs
    rc.rectangle(40, 286, 290, 32, {
      seed: rng.seed(),
      roughness: 1.05,
      fill: "#855936",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3.2,
    });
    rc.line(48, 298, 322, 298, {
      seed: rng.seed(),
      roughness: 0.9,
      stroke: "rgba(34, 23, 18, 0.45)",
      strokeWidth: 1.3,
    });
    for (const lx of [56, 292]) {
      rc.rectangle(lx, 318, 24, 156, {
        seed: rng.seed(),
        roughness: 1.0,
        fill: "#6B4528",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.8,
      });
    }
    // Lower wooden stretcher shelf + cardboard spare tubes box
    rc.rectangle(56, 418, 260, 16, {
      seed: rng.seed(),
      roughness: 0.95,
      fill: "#5E3C22",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.4,
    });
    rc.rectangle(102, 376, 86, 42, {
      seed: rng.seed(),
      roughness: 1.0,
      fill: "#B68C5A",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.3,
    });
    ctx.fillStyle = INK;
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "center";
    ctx.fillText("TUBES · 404", 145, 401);

    // (c) Cyanotype schematic blueprint sheet draped slightly over front oak lip (`x = 64`)
    rc.polygon(
      [
        [62, 280],
        [136, 280],
        [130, 332],
        [58, 326],
      ],
      {
        seed: rng.seed(),
        roughness: 0.9,
        fill: "#23577E",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.2,
      },
    );
    ctx.strokeStyle = "rgba(232, 248, 255, 0.85)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(66, 286, 58, 36);
    ctx.beginPath();
    ctx.arc(95, 304, 10, 0, Math.PI * 2);
    ctx.moveTo(72, 304);
    ctx.lineTo(118, 304);
    ctx.stroke();

    // 5. 3-shelf rolling metal school AV cart (`hachure` blue-slate steel + spoked casters + strap + 90s VCR)
    const cartX = 344;
    const shelfYs = [184, 298, 412] as const;

    // 90s VCR + stacked VHS archive tapes on the top shelf (`y = 128..184`)
    rc.rectangle(cartX + 8, 144, 86, 40, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#8A939E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.6,
    });
    // Dark VHS cassette loading slot + glowing green `12:00` VFD
    ctx.fillStyle = "#1D2026";
    ctx.fillRect(cartX + 14, 152, 46, 10);
    ctx.fillStyle = "#6DFFAC";
    ctx.fillRect(cartX + 64, 151, 24, 11);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cartX + 64, 151, 24, 11);
    // Stacked VHS tapes atop VCR
    rc.rectangle(cartX + 12, 128, 58, 14, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#D8CBB5",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.0,
    });
    rc.rectangle(cartX + 16, 114, 54, 14, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#B84C3E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.0,
    });

    // Spare tape boxes on middle shelf
    rc.rectangle(cartX + 16, 266, 68, 32, {
      seed: rng.seed(),
      roughness: 0.95,
      fill: "#34485C",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });

    // Tubular steel vertical legs
    for (const lx of [cartX + 6, cartX + 108]) {
      rc.rectangle(lx, 184, 11, 256, {
        seed: rng.seed(),
        roughness: 0.85,
        fill: "#2F4252",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.4,
      });
    }

    // 3 lipped steel trays with `Rough.js` `hachure` blue-slate shading
    for (const sy of shelfYs) {
      rc.rectangle(cartX, sy, 126, 20, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: "#394F63",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.6,
      });
      rc.rectangle(cartX + 2, sy + 2, 122, 16, {
        seed: rng.seed(),
        roughness: 0.85,
        fill: "#1F2E3B",
        fillStyle: "hachure",
        hachureAngle: -40,
        hachureGap: 5,
        fillWeight: 1.1,
        stroke: "none",
      });
    }

    // Woven mustard school AV safety strap buckled over the VCR & top shelf + school stencil
    rc.rectangle(cartX + 46, 112, 11, 94, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#CFA044",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.0,
    });
    // Brass strap buckle
    rc.rectangle(cartX + 44, 166, 15, 11, {
      seed: rng.seed(),
      roughness: 0.7,
      fill: "#E6C675",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 1.8,
    });
    ctx.fillStyle = "#F5E6C4";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText("SCHOOL AV-04", cartX + 63, 312);

    // Spoked rubber caster wheels at bottom (`y = 458`)
    for (const wx of [cartX + 16, cartX + 110]) {
      // Swivel fork
      rc.polygon(
        [
          [wx - 6, 440],
          [wx + 6, 440],
          [wx + 3, 458],
          [wx - 3, 458],
        ],
        {
          seed: rng.seed(),
          roughness: 0.8,
          fill: "#9BA6B2",
          fillStyle: "solid",
          stroke: INK,
          strokeWidth: 2.0,
        },
      );
      rc.circle(wx, 460, 26, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: "#23262C",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.4,
      });
      rc.circle(wx, 460, 14, {
        seed: rng.seed(),
        roughness: 0.8,
        fill: "#8E99A6",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 1.6,
      });
      // 6 fine inked wheel spokes
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      for (let sp = 0; sp < 3; sp++) {
        const a = (sp * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(wx - Math.cos(a) * 6.5, 460 - Math.sin(a) * 6.5);
        ctx.lineTo(wx + Math.cos(a) * 6.5, 460 + Math.sin(a) * 6.5);
        ctx.stroke();
      }
    }
  });
}

function createBackwallCrtRackTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(640, 448, (ctx, rc) => {
    const rng = createDeterministicRng(4040303);

    // 1. Die-cut `#FFF5E4` paper margin + top VHS tape stack silhouette
    drawDieCutCardFrame(ctx, rc, rng.seed, 22, 40, 596, 386, 16, "#272B33", (c) => {
      c.roundRect(62, 14, 152, 34, 6);
      c.roundRect(418, 18, 148, 30, 6);
    });

    // Stacked 1990s VHS tape slipcases perched atop the broadcast rack
    const topTapes = [
      { x: 68, y: 28, w: 140, h: 14, col: "#D8CCB6", label: "TAKE 1 · 1994" },
      { x: 76, y: 15, w: 128, h: 13, col: "#B84B3D", label: "BE KIND" },
      { x: 424, y: 27, w: 136, h: 14, col: "#354B60", label: "STUDY HALL" },
    ];
    for (const tp of topTapes) {
      rc.rectangle(tp.x, tp.y, tp.w, tp.h, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: tp.col,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.2,
      });
      rc.rectangle(tp.x + 18, tp.y + 2, tp.w - 36, tp.h - 4, {
        seed: rng.seed(),
        roughness: 0.6,
        fill: PAPER_WARM,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 1.1,
      });
      ctx.fillStyle = INK;
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(tp.label, tp.x + tp.w * 0.5, tp.y + tp.h - 4);
    }

    // 2. Rough.js slotted industrial steel rack uprights (`fillStyle: "hachure"`)
    for (const ux of [32, 221, 410, 594]) {
      rc.rectangle(ux, 48, 14, 368, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: "#3B414C",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.4,
      });
      rc.rectangle(ux + 1, 50, 12, 364, {
        seed: rng.seed(),
        roughness: 0.85,
        fill: "#1B1E24",
        fillStyle: "hachure",
        hachureAngle: -45,
        hachureGap: 5,
        fillWeight: 1.2,
        stroke: "none",
      });
      // Slotted EIA rack screw holes
      ctx.fillStyle = "#14161B";
      for (let hy = 58; hy <= 408; hy += 18) {
        ctx.fillRect(ux + 4, hy, 6, 4);
      }
    }

    // Horizontal steel shelf crossbars
    for (const sy of [50, 198, 344, 408]) {
      rc.rectangle(32, sy, 576, 8, {
        seed: rng.seed(),
        roughness: 0.8,
        fill: "#323741",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.0,
      });
    }

    // 3. 6 distinct 1990s curved-bezel broadcast CRT monitors & rack units
    const units = [
      { x: 50, y: 62, w: 166, h: 130, bezel: "#696358", tally: "#56F28D", mode: "bars" },
      { x: 239, y: 62, w: 166, h: 130, bezel: "#58544B", tally: "#56F28D", mode: "lissajous" },
      { x: 428, y: 62, w: 162, h: 130, bezel: "#645E53", tally: "#FFB84D", mode: "standby" },
      { x: 50, y: 210, w: 166, h: 128, bezel: "#5C574E", tally: "#FF5252", mode: "ch404" },
      { x: 239, y: 210, w: 166, h: 128, bezel: "#343944", tally: "#FF5252", mode: "timecodeVu" },
      { x: 428, y: 210, w: 162, h: 128, bezel: "#555148", tally: "#56F28D", mode: "waveform" },
    ] as const;

    for (const u of units) {
      // Molded broadcast bezel
      rc.rectangle(u.x, u.y, u.w, u.h, {
        seed: rng.seed(),
        roughness: 0.9,
        fill: u.bezel,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 3.2,
      });

      // Top tally LED indicator
      ctx.fillStyle = u.tally;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.rect(u.x + u.w * 0.5 - 9, u.y + 4, 18, 5);
      ctx.fill();
      ctx.stroke();

      if (u.mode === "timecodeVu") {
        // Master Timecode `04:04:00` + Dual Illuminated Analog VU Meters rack unit!
        rc.rectangle(u.x + 12, u.y + 14, u.w - 24, 34, {
          seed: rng.seed(),
          roughness: 0.7,
          fill: "#171212",
          fillStyle: "solid",
          stroke: INK,
          strokeWidth: 2.4,
        });
        ctx.fillStyle = "#FF6B4A";
        ctx.font = "bold 20px monospace";
        ctx.textAlign = "center";
        ctx.fillText("04:04:00", u.x + u.w * 0.5, u.y + 38);

        // Dual analog VU meters (`L` & `R`)
        for (let m = 0; m < 2; m++) {
          const vx = u.x + 14 + m * 72;
          const vy = u.y + 56;
          const vw = 66;
          const vh = 44;
          rc.rectangle(vx, vy, vw, vh, {
            seed: rng.seed(),
            roughness: 0.75,
            fill: "#FFE19C",
            fillStyle: "solid",
            stroke: INK,
            strokeWidth: 2.2,
          });
          // Curved dB scale + red overload arc
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(vx + vw * 0.5, vy + vh + 6, 36, Math.PI * 1.22, Math.PI * 1.62);
          ctx.stroke();
          ctx.strokeStyle = "#E03E36";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(vx + vw * 0.5, vy + vh + 6, 36, Math.PI * 1.62, Math.PI * 1.78);
          ctx.stroke();
          // Inked VU needle
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(vx + vw * 0.5, vy + vh - 3);
          ctx.lineTo(vx + (m === 0 ? 44 : 38), vy + 12);
          ctx.stroke();
        }
      } else {
        // Curved CRT phosphor glass aperture
        const sx = u.x + 13;
        const sy = u.y + 13;
        const sw = u.w - 26;
        const sh = u.h - 36;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(sx, sy, sw, sh, 12);
        ctx.fillStyle = u.mode === "standby" ? "#211408" : "#0D1A1C";
        ctx.fill();
        ctx.clip();

        if (u.mode === "bars") {
          // SMPTE 7-bar color pattern + lower PLUGE strip
          const cols = ["#F2F2F2", "#F0D248", "#50E3E8", "#5CE072", "#E25CD8", "#E34E4E", "#4666E8"];
          const bw = sw / cols.length;
          cols.forEach((col, idx) => {
            ctx.fillStyle = col;
            ctx.fillRect(sx + idx * bw, sy, bw + 0.8, sh * 0.76);
          });
          const pluge = ["#1B2A52", "#FFFFFF", "#321D56", "#131618"];
          const pw = sw / pluge.length;
          pluge.forEach((col, idx) => {
            ctx.fillStyle = col;
            ctx.fillRect(sx + idx * pw, sy + sh * 0.76, pw + 0.8, sh * 0.24);
          });
        } else if (u.mode === "lissajous") {
          // Graticule crosshair + glowing green Lissajous figure-8 & sine phosphor wave
          ctx.strokeStyle = "rgba(92, 255, 190, 0.22)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy + sh * 0.5);
          ctx.lineTo(sx + sw, sy + sh * 0.5);
          ctx.moveTo(sx + sw * 0.5, sy);
          ctx.lineTo(sx + sw * 0.5, sy + sh);
          ctx.stroke();

          const lissPts: Point2D[] = [];
          for (let i = 0; i <= 28; i++) {
            const t = (i / 28) * Math.PI * 2;
            lissPts.push([
              sx + sw * 0.5 + Math.sin(t * 2 + 0.4) * (sw * 0.34),
              sy + sh * 0.5 + Math.sin(t) * (sh * 0.33),
            ]);
          }
          rc.curve(lissPts, {
            seed: rng.seed(),
            roughness: 0.4,
            stroke: "#62FFBC",
            strokeWidth: 2.8,
          });
        } else if (u.mode === "standby") {
          // Warm amber monochrome `STAND BY` card
          ctx.strokeStyle = "#FFB654";
          ctx.lineWidth = 2.2;
          ctx.strokeRect(sx + 9, sy + 9, sw - 18, sh - 18);
          ctx.fillStyle = "#FFD17A";
          ctx.font = "bold 19px monospace";
          ctx.textAlign = "center";
          ctx.fillText("STAND BY", sx + sw * 0.5, sy + sh * 0.52);
          ctx.fillStyle = "#E89638";
          ctx.font = "bold 10px monospace";
          ctx.fillText("PLEASE WAIT", sx + sw * 0.5, sy + sh * 0.74);
        } else if (u.mode === "ch404") {
          // `CH 404` station test bullseye card
          ctx.strokeStyle = "rgba(98, 247, 255, 0.42)";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(sx + sw * 0.5, sy + sh * 0.5, sh * 0.38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#FFD166";
          ctx.font = "bold 23px monospace";
          ctx.textAlign = "center";
          ctx.fillText("CH 404", sx + sw * 0.5, sy + sh * 0.53);
          ctx.fillStyle = "#62F7FF";
          ctx.font = "bold 9px monospace";
          ctx.fillText("FOUND THINGS", sx + sw * 0.5, sy + sh * 0.76);
        } else {
          // Cyan broadcast luminance waveform scope
          ctx.strokeStyle = "rgba(98, 247, 255, 0.2)";
          ctx.lineWidth = 1;
          for (let gy = sy + 14; gy < sy + sh; gy += 16) {
            ctx.beginPath();
            ctx.moveTo(sx, gy);
            ctx.lineTo(sx + sw, gy);
            ctx.stroke();
          }
          const wavePts: Point2D[] = [];
          for (let px = 6; px <= sw - 6; px += 8) {
            const wy =
              sy +
              sh * 0.54 +
              Math.sin(px * 0.14) * 16 +
              Math.cos(px * 0.31) * 9;
            wavePts.push([sx + px, wy]);
          }
          rc.linearPath(wavePts, {
            seed: rng.seed(),
            roughness: 0.45,
            stroke: "#5CF5FF",
            strokeWidth: 2.6,
          });
        }

        // Subtle CRT scanlines + diagonal curved glass glint
        ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
        for (let ly = sy; ly < sy + sh; ly += 4) {
          ctx.fillRect(sx, ly, sw, 1.4);
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx + 10, sy + 28);
        ctx.lineTo(sx + 30, sy + 8);
        ctx.stroke();
        ctx.restore();

        // Inked curved CRT bezel lip
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.roundRect(sx, sy, sw, sh, 12);
        ctx.stroke();
      }

      // Bottom rotary trim knobs & pushbuttons along monitor chin
      const chinY = u.y + u.h - 12;
      for (let k = 0; k < 3; k++) {
        const kx = u.x + u.w - 18 - k * 18;
        ctx.fillStyle = "#2A2D34";
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(kx, chinY, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(kx, chinY);
        ctx.lineTo(kx + 3, chinY - 3);
        ctx.stroke();
      }
      // Power toggle button on left chin
      ctx.fillStyle = "#D4A459";
      ctx.fillRect(u.x + 14, chinY - 4, 12, 8);
      ctx.strokeRect(u.x + 14, chinY - 4, 12, 8);
    }

    // 4. Lower BNC patch/power distribution strip + draped BNC coax cables
    rc.rectangle(50, 354, 540, 50, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#22262E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.8,
    });
    // Illuminated amber rocker switch + row of silver BNC bayonet barrels
    ctx.fillStyle = "#FF6A48";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.fillRect(64, 368, 16, 22);
    ctx.strokeRect(64, 368, 16, 22);

    const bncXs: number[] = [];
    for (let b = 0; b < 10; b++) {
      const bx = 114 + b * 44;
      bncXs.push(bx);
      rc.circle(bx, 378, 13, {
        seed: rng.seed(),
        roughness: 0.75,
        fill: "#C4CCD4",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 1.9,
      });
    }

    // Draped BNC coax loops across the lower rack
    drawCatenaryCord(ctx, rc, rng.seed, bncXs[0]!, 378, bncXs[3]!, 378, 28, "#2E3540", 4.6);
    drawCatenaryCord(ctx, rc, rng.seed, bncXs[2]!, 378, bncXs[6]!, 378, 34, "#4A7899", 4.6);
    drawCatenaryCord(ctx, rc, rng.seed, bncXs[5]!, 378, bncXs[9]!, 378, 26, "#D9A848", 4.4);
  });
}

function createCurtainWingTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(256, 576, (ctx, rc, w, h) => {
    const rng = createDeterministicRng(4040505);
    const waistY = h * 0.56;

    // Scalloped die-cut velvet curtain silhouette with `#FFF5E4` scissor-cut paper border
    const traceCurtain = () => {
      ctx.beginPath();
      ctx.moveTo(22, 22);
      ctx.lineTo(w - 22, 22);
      ctx.quadraticCurveTo(w - 34, waistY, w - 20, h - 42);
      // 5 scalloped velvet pleats along the bottom hem
      const hemW = (w - 40) / 5;
      for (let i = 5; i >= 1; i--) {
        const xRight = 20 + i * hemW;
        const xLeft = 20 + (i - 1) * hemW;
        ctx.quadraticCurveTo((xRight + xLeft) * 0.5, h - 18, xLeft, h - 42);
      }
      ctx.quadraticCurveTo(34, waistY, 22, 22);
      ctx.closePath();
    };

    ctx.save();
    traceCurtain();
    ctx.lineWidth = 24;
    ctx.strokeStyle = PAPER_RIM;
    ctx.stroke();
    ctx.fillStyle = PAPER_RIM;
    ctx.fill();

    traceCurtain();
    ctx.fillStyle = "#6E1C2C";
    ctx.fill();
    ctx.clip();

    // 1. Draped burgundy velvet proscenium pleats + Rough.js diagonal hachure shadow in deep folds
    const pleatColors = ["#7C2133", "#561220", "#8B283B", "#4B0E1A", "#7E2234", "#591321"];
    const topStep = (w - 44) / 6;
    const waistStep = (w - 68) / 6;
    const botStep = (w - 40) / 6;

    for (let i = 0; i < 6; i++) {
      const tx1 = 22 + i * topStep;
      const tx2 = tx1 + topStep + 1;
      const wx1 = 34 + i * waistStep;
      const wx2 = wx1 + waistStep + 1;
      const bx1 = 20 + i * botStep;
      const bx2 = bx1 + botStep + 1;

      const poly: Point2D[] = [
        [tx1, 22],
        [tx2, 22],
        [wx2, waistY],
        [bx2, h - 18],
        [bx1, h - 18],
        [wx1, waistY],
      ];
      rc.polygon(poly, {
        seed: rng.seed(),
        roughness: 0.95,
        fill: pleatColors[i % pleatColors.length]!,
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.6,
      });

      // Deep fold diagonal hachure shadow in recessed velvet troughs
      if (i % 2 === 1) {
        rc.polygon(poly, {
          seed: rng.seed(),
          roughness: 1.05,
          fill: "#26060D",
          fillStyle: "hachure",
          hachureAngle: -56,
          hachureGap: 5.5,
          fillWeight: 1.35,
          stroke: "none",
        });
      }
    }

    // Ornate gold valence trim band at top header
    rc.rectangle(20, 22, w - 40, 24, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#D8A648",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.8,
    });
    for (let gx = 28; gx < w - 24; gx += 16) {
      rc.line(gx, 46, gx, 56, {
        seed: rng.seed(),
        roughness: 0.7,
        stroke: "#E6BC63",
        strokeWidth: 2.2,
      });
    }
    ctx.restore();

    // Crisp outer sepia ink silhouette around draped velvet
    ctx.save();
    traceCurtain();
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();

    // 2. Braided gold rope tie-back & hanging bullion tassel fringe
    const ropeCount = 8;
    const ropeStartX = 30;
    const ropeSpan = w - 60;
    for (let r = 0; r < ropeCount; r++) {
      const rx = ropeStartX + (r + 0.5) * (ropeSpan / ropeCount);
      const ry = waistY + Math.sin((r / (ropeCount - 1)) * Math.PI) * 10;
      rc.ellipse(rx, ry, 30, 18, {
        seed: rng.seed(),
        roughness: 0.85,
        fill: r % 2 === 0 ? "#E5B756" : "#C49133",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.4,
      });
    }

    // Hanging gold cord + turned tassel knot + flared bullion fringe skirt
    const tx = w * 0.62;
    const ty = waistY + 14;
    rc.line(tx, ty, tx, ty + 32, {
      seed: rng.seed(),
      roughness: 0.7,
      stroke: INK,
      strokeWidth: 6.5,
    });
    rc.line(tx, ty, tx, ty + 32, {
      seed: rng.seed(),
      roughness: 0.6,
      stroke: "#E5B756",
      strokeWidth: 3.2,
    });
    // Tassel crown bulb
    rc.circle(tx, ty + 38, 22, {
      seed: rng.seed(),
      roughness: 0.85,
      fill: "#D8A444",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.5,
    });
    // Tassel fringe skirt
    rc.polygon(
      [
        [tx - 10, ty + 46],
        [tx + 10, ty + 46],
        [tx + 20, ty + 96],
        [tx - 20, ty + 96],
      ],
      {
        seed: rng.seed(),
        roughness: 0.95,
        fill: "#E5B756",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.5,
      },
    );
    for (let f = -14; f <= 14; f += 5) {
      rc.line(tx + f * 0.55, ty + 49, tx + f, ty + 94, {
        seed: rng.seed(),
        roughness: 0.75,
        stroke: INK,
        strokeWidth: 1.3,
      });
    }
  });
}

function createBroadcastMicTexture(): THREE.CanvasTexture | null {
  return makeComicFlatTexture(192, 384, (ctx, rc, w, h) => {
    const rng = createDeterministicRng(4040606);
    const cx = w * 0.5;

    // 1. Scissor-cut `#FFF5E4` paper silhouette encompassing ribbon capsule, yoke, wrapped cord & iron base
    const traceSilhouette = () => {
      ctx.beginPath();
      // Cast-iron base
      ctx.ellipse(cx, h - 26, 58, 17, 0, 0, Math.PI * 2);
      // Stand + coiled XLR cable width envelope
      ctx.roundRect(cx - 19, 112, 38, h - 138, 12);
      // U-yoke + thumbwheels
      ctx.roundRect(cx - 42, 46, 84, 82, 26);
      // Top capsule dome
      ctx.roundRect(cx - 32, 24, 64, 90, 28);
    };

    ctx.save();
    traceSilhouette();
    ctx.lineWidth = 20;
    ctx.strokeStyle = PAPER_RIM;
    ctx.stroke();
    ctx.fillStyle = PAPER_RIM;
    ctx.fill();
    ctx.restore();

    // 2. Pitted cast-iron round base (`cy = h - 26`)
    rc.ellipse(cx, h - 25, 110, 30, {
      seed: rng.seed(),
      roughness: 1.0,
      fill: "#34302E",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 3.4,
    });
    rc.ellipse(cx, h - 29, 76, 18, {
      seed: rng.seed(),
      roughness: 0.9,
      fill: "#47423F",
      fillStyle: "hachure",
      hachureAngle: -35,
      hachureGap: 5,
      fillWeight: 1.2,
      stroke: INK,
      strokeWidth: 2.2,
    });
    // Deterministic cast-iron pit stipples
    ctx.fillStyle = INK;
    for (let p = 0; p < 18; p++) {
      const px = cx + rng.range(-42, 42);
      const py = h - 25 + rng.range(-7, 7);
      ctx.beginPath();
      ctx.arc(px, py, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Tubular chrome stand + brass clutch collar
    rc.rectangle(cx - 7, 120, 14, h - 150, {
      seed: rng.seed(),
      roughness: 0.75,
      fill: "#BCC6D0",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.8,
    });
    // Specular chrome highlight stripe
    ctx.fillStyle = "#EEF4FA";
    ctx.fillRect(cx - 3, 124, 3.5, h - 158);
    // Knurled brass height-adjustment clutch collar mid-stand
    rc.rectangle(cx - 10, 224, 20, 16, {
      seed: rng.seed(),
      roughness: 0.8,
      fill: "#CFA054",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.4,
    });

    // 4. Coiled XLR cord plugged under yoke & wrapped helically around the chrome stand!
    // 3-pin silver XLR connector plugged beneath the capsule
    rc.rectangle(cx - 6, 114, 12, 16, {
      seed: rng.seed(),
      roughness: 0.7,
      fill: "#D4DCE4",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.2,
    });
    const wrapYs = [132, 174, 214, 258, 304, 344] as const;
    for (let i = 0; i < wrapYs.length - 1; i++) {
      const yTop = wrapYs[i]!;
      const yBot = wrapYs[i + 1]!;
      const side = i % 2 === 0 ? 1 : -1;
      const pts: Point2D[] = [
        [cx - side * 8, yTop],
        [cx + side * 15, (yTop + yBot) * 0.5],
        [cx + side * 8, yBot],
      ];
      rc.curve(pts, {
        seed: rng.seed(),
        roughness: 0.7,
        stroke: INK,
        strokeWidth: 6.6,
      });
      rc.curve(pts, {
        seed: rng.seed(),
        roughness: 0.55,
        stroke: "#2C323B",
        strokeWidth: 3.2,
      });
    }

    // 5. Vintage chrome ribbon broadcast mic in U-shaped swivel yoke
    // Swivel U-yoke arms + knurled thumbscrews
    rc.arc(cx, 78, 72, 74, Math.PI * 0.08, Math.PI * 0.92, false, {
      seed: rng.seed(),
      roughness: 0.8,
      stroke: INK,
      strokeWidth: 8.5,
    });
    rc.arc(cx, 78, 72, 74, Math.PI * 0.08, Math.PI * 0.92, false, {
      seed: rng.seed(),
      roughness: 0.65,
      stroke: "#98A3B0",
      strokeWidth: 4.2,
    });
    for (const kx of [cx - 37, cx + 37]) {
      rc.circle(kx, 78, 12, {
        seed: rng.seed(),
        roughness: 0.8,
        fill: "#CFA054",
        fillStyle: "solid",
        stroke: INK,
        strokeWidth: 2.2,
      });
    }

    // Satin-chrome pill ribbon housing + dark acoustic silk + horizontal chrome louvers
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - 26, 28, 52, 76, 24);
    ctx.fillStyle = "#DFD8CC";
    ctx.fill();
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Inner dark burgundy/charcoal ribbon silk window
    ctx.beginPath();
    ctx.roundRect(cx - 19, 36, 38, 56, 16);
    ctx.fillStyle = "#24191A";
    ctx.fill();
    ctx.stroke();

    // Horizontal vintage ribbon grille ribs
    for (let gy = 43; gy <= 86; gy += 7) {
      rc.line(cx - 18, gy, cx + 18, gy, {
        seed: rng.seed(),
        roughness: 0.55,
        stroke: "#E6E0D6",
        strokeWidth: 2.6,
      });
      rc.line(cx - 18, gy + 2, cx + 18, gy + 2, {
        seed: rng.seed(),
        roughness: 0.5,
        stroke: INK,
        strokeWidth: 1.2,
      });
    }

    // Center vertical chrome spine bar + brass `404` call-letter lozenge badge
    rc.rectangle(cx - 3.5, 30, 7, 72, {
      seed: rng.seed(),
      roughness: 0.6,
      fill: "#EFEAE0",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 2.0,
    });
    rc.rectangle(cx - 14, 86, 28, 13, {
      seed: rng.seed(),
      roughness: 0.65,
      fill: "#D8A648",
      fillStyle: "solid",
      stroke: INK,
      strokeWidth: 1.8,
    });
    ctx.fillStyle = INK;
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.fillText("404", cx, 96);
    ctx.restore();
  });
}

export class Studio404PapercraftSet3D {
  readonly group = new THREE.Group();
  readonly micPivot = new THREE.Group();

  private readonly extruder = new CutoutExtruder({ thickness: 0.056 });
  private readonly cards: ExtrudedCardGroup[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly deckMesh: THREE.Mesh;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly blueprintMesh: THREE.Mesh;
  private readonly blueprintMat: THREE.MeshBasicMaterial;
  private readonly riserGroup = new THREE.Group();

  private readonly boothWingPivot = new THREE.Group();
  private readonly benchWingPivot = new THREE.Group();
  private readonly gateFold: GateFoldRig;
  private readonly backRackHinge: PopupHinge;
  private readonly curtainLeftHinge: PopupHinge;
  private readonly curtainRightHinge: PopupHinge;
  private readonly micHinge: PopupHinge;
  readonly pullTabRail: PullTabRailRig;

  private readonly syncLiveElectronics?: (timeSec: number, voiceEnergy: number, beatPulse: number) => void;
  private lastElectroTick = -1;

  constructor(riserCenterZ: number) {
    const deckTex = createStageDeckTexture();
    if (deckTex) this.textures.push(deckTex);
    this.deckMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      ...(deckTex ? { map: deckTex } : {}),
      roughness: 0.88,
      metalness: 0.04,
    });
    this.deckMesh = new THREE.Mesh(new THREE.PlaneGeometry(16.4, 11.2), this.deckMat);
    this.deckMesh.rotation.x = -Math.PI / 2;
    this.deckMesh.position.set(0, 0, -0.35);
    this.deckMesh.receiveShadow = true;
    this.deckMesh.name = "studio404-stage-floor";
    this.group.add(this.deckMesh);

    // Blueprint top-down zone map overlay (revealed smoothly in `F` Fold-Flat mode!)
    const bpTex = createBlueprintOverlayTexture();
    if (bpTex) this.textures.push(bpTex);
    this.blueprintMat = new THREE.MeshBasicMaterial({
      ...(bpTex ? { map: bpTex } : {}),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    this.blueprintMesh = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 10.2), this.blueprintMat);
    this.blueprintMesh.rotation.x = -Math.PI / 2;
    this.blueprintMesh.position.set(0, 0.012, -0.35);
    this.blueprintMesh.visible = false;
    this.group.add(this.blueprintMesh);

    // Zone 01: Recessed Pull-Tab Stage Rail
    this.pullTabRail = new PullTabRailRig(5.6, 0.62);
    this.group.add(this.pullTabRail.group);

    // Zone 03: Bare Scarred Oak Drum Riser (centered upstage)
    const riserPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.24, 1.38),
      new THREE.MeshStandardMaterial({ color: "#3B281E", roughness: 0.9, metalness: 0.04 }),
    );
    riserPlinth.position.set(0, 0.12, riserCenterZ);
    riserPlinth.castShadow = true;
    riserPlinth.receiveShadow = true;
    this.riserGroup.add(riserPlinth);

    const riserTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.05, 1.44),
      new THREE.MeshStandardMaterial({ color: "#A4784E", roughness: 0.82, metalness: 0.04 }),
    );
    riserTop.position.set(0, 0.255, riserCenterZ);
    riserTop.castShadow = true;
    riserTop.receiveShadow = true;
    this.riserGroup.add(riserTop);
    this.group.add(this.riserGroup);

    // Zone 03: Upstage 1990s CRT Storage Rack Pop-Up Flat (with selective HDR emissiveMap & live CRT animations!)
    const backRackPivot = new THREE.Group();
    backRackPivot.position.set(0, 0, -3.35);
    this.group.add(backRackPivot);
    const rackBaseTex = createBackwallCrtRackTexture();
    let rackLiveCtx: CanvasRenderingContext2D | null = null;
    let rackEmisCtx: CanvasRenderingContext2D | null = null;
    let rackLiveTex: THREE.CanvasTexture | null = null;
    let rackEmisTex: THREE.CanvasTexture | null = null;

    if (rackBaseTex && typeof document !== "undefined") {
      const rLiveCanvas = document.createElement("canvas");
      rLiveCanvas.width = 640;
      rLiveCanvas.height = 448;
      rackLiveCtx = rLiveCanvas.getContext("2d");
      rackLiveCtx?.drawImage(rackBaseTex.image as HTMLCanvasElement, 0, 0);

      const rEmisCanvas = document.createElement("canvas");
      rEmisCanvas.width = 640;
      rEmisCanvas.height = 448;
      rackEmisCtx = rEmisCanvas.getContext("2d");

      rackLiveTex = new THREE.CanvasTexture(rLiveCanvas);
      rackLiveTex.colorSpace = THREE.SRGBColorSpace;
      rackEmisTex = new THREE.CanvasTexture(rEmisCanvas);
      rackEmisTex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(rackBaseTex, rackLiveTex, rackEmisTex);

      const rackCard = this.extruder.createCard({
        texture: rackLiveTex,
        emissiveMap: rackEmisTex,
        emissiveIntensity: 1.85,
        aspect: 640 / 448,
        height: 3.35,
        thickness: 0.068,
      });
      this.cards.push(rackCard);
      backRackPivot.add(rackCard);
    }
    this.backRackHinge = new PopupHinge(backRackPivot, { foldLayer: 1, initiallyUp: true });

    // Zone 02 (Stage-Left Control Booth) & Zone 04 (Stage-Right Repair Workbench) GateFold Wings!
    this.boothWingPivot.position.set(-4.35, 0, -1.95);
    this.benchWingPivot.position.set(4.35, 0, -1.95);
    this.group.add(this.boothWingPivot, this.benchWingPivot);

    const boothBaseTex = createControlBoothTexture();
    let boothLiveCtx: CanvasRenderingContext2D | null = null;
    let boothEmisCtx: CanvasRenderingContext2D | null = null;
    let boothLiveTex: THREE.CanvasTexture | null = null;
    let boothEmisTex: THREE.CanvasTexture | null = null;

    if (boothBaseTex && typeof document !== "undefined") {
      const bLiveCanvas = document.createElement("canvas");
      bLiveCanvas.width = 512;
      bLiveCanvas.height = 512;
      boothLiveCtx = bLiveCanvas.getContext("2d");
      boothLiveCtx?.drawImage(boothBaseTex.image as HTMLCanvasElement, 0, 0);

      const bEmisCanvas = document.createElement("canvas");
      bEmisCanvas.width = 512;
      bEmisCanvas.height = 512;
      boothEmisCtx = bEmisCanvas.getContext("2d");

      boothLiveTex = new THREE.CanvasTexture(bLiveCanvas);
      boothLiveTex.colorSpace = THREE.SRGBColorSpace;
      boothEmisTex = new THREE.CanvasTexture(bEmisCanvas);
      boothEmisTex.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(boothBaseTex, boothLiveTex, boothEmisTex);

      const boothCard = this.extruder.createCard({
        texture: boothLiveTex,
        emissiveMap: boothEmisTex,
        emissiveIntensity: 1.9,
        aspect: 1,
        height: 3.45,
        thickness: 0.068,
      });
      this.cards.push(boothCard);
      this.boothWingPivot.add(boothCard);
    }

    const benchTex = createWorkbenchWingTexture();
    if (benchTex) {
      let benchEmisTex: THREE.CanvasTexture | null = null;
      if (typeof document !== "undefined") {
        const wEmis = document.createElement("canvas");
        wEmis.width = 512;
        wEmis.height = 512;
        const wectx = wEmis.getContext("2d");
        if (wectx) {
          wectx.fillStyle = "#000000";
          wectx.fillRect(0, 0, 512, 512);
          const lg = wectx.createRadialGradient(250, 150, 4, 240, 200, 95);
          lg.addColorStop(0, "#FFF2BA");
          lg.addColorStop(0.45, "#FFBE62");
          lg.addColorStop(1, "rgba(0,0,0,0)");
          wectx.fillStyle = lg;
          wectx.fillRect(140, 120, 200, 180);
          benchEmisTex = new THREE.CanvasTexture(wEmis);
          benchEmisTex.colorSpace = THREE.SRGBColorSpace;
          this.textures.push(benchEmisTex);
        }
      }
      this.textures.push(benchTex);
      const benchCard = this.extruder.createCard({
        texture: benchTex,
        emissiveMap: benchEmisTex,
        emissiveIntensity: benchEmisTex ? 1.45 : 0,
        aspect: 1,
        height: 3.45,
        thickness: 0.068,
      });
      this.cards.push(benchCard);
      this.benchWingPivot.add(benchCard);
    }

    if (rackBaseTex && rackLiveCtx && rackEmisCtx && rackLiveTex && rackEmisTex && boothBaseTex && boothLiveCtx && boothEmisCtx && boothLiveTex && boothEmisTex) {
      const rBase = rackBaseTex.image as HTMLCanvasElement;
      const bBase = boothBaseTex.image as HTMLCanvasElement;
      this.syncLiveElectronics = (timeSec: number, voiceEnergy: number, beatPulse: number) => {
        const energy = Math.max(0, Math.min(1, voiceEnergy));
        const pulse = Math.max(0, Math.min(1.4, beatPulse - 0.88) * 3.2);
        const drive = Math.min(1, 0.22 + energy * 0.85 + pulse * 0.45);

        // --- A. Rear 6-CRT Wall Live Screens + Selective HDR Emissive Mask ---
        rackLiveCtx.clearRect(0, 0, 640, 448);
        rackLiveCtx.drawImage(rBase, 0, 0);
        rackEmisCtx.fillStyle = "#000000";
        rackEmisCtx.fillRect(0, 0, 640, 448);

        // 1. Top Tally LEDs blinking on all 6 rack units
        const tallyDefs = [
          { x: 133, y: 66, col: "#56F28D", phase: 0 },
          { x: 322, y: 66, col: "#56F28D", phase: 1.2 },
          { x: 509, y: 66, col: "#FFB84D", phase: 2.1 },
          { x: 133, y: 214, col: "#FF5252", phase: 0.6 },
          { x: 322, y: 214, col: "#FF5252", phase: 1.8 },
          { x: 509, y: 214, col: "#56F28D", phase: 2.9 },
        ];
        for (const td of tallyDefs) {
          const on = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 4.2 + td.phase));
          for (const tgt of [rackLiveCtx, rackEmisCtx]) {
            tgt.save();
            tgt.globalAlpha = on;
            tgt.fillStyle = td.col;
            tgt.fillRect(td.x - 9, td.y, 18, 5);
            tgt.restore();
          }
        }

        // 2. CRT 0 (63,75,140,94): SMPTE Color Bars subtle HDR phosphor glow
        rackEmisCtx.save();
        rackEmisCtx.globalAlpha = 0.34 + drive * 0.22;
        rackEmisCtx.drawImage(rBase, 63, 75, 140, 94, 63, 75, 140, 94);
        rackEmisCtx.restore();

        // 3. CRT 1 (252,75,140,94): Live spinning green Lissajous figure-8 scope!
        for (const tgt of [rackLiveCtx, rackEmisCtx]) {
          tgt.save();
          tgt.beginPath();
          tgt.roundRect(252, 75, 140, 94, 10);
          if (tgt === rackLiveCtx) {
            tgt.fillStyle = "#0B1915";
            tgt.fill();
          }
          tgt.clip();
          tgt.strokeStyle = "#5CFF9D";
          tgt.shadowColor = "#24FF7A";
          tgt.shadowBlur = 9;
          tgt.lineWidth = 2.6;
          tgt.beginPath();
          const cx = 322;
          const cy = 122;
          const rx = 36 + drive * 16;
          const ry = 22 + drive * 12;
          for (let i = 0; i <= 48; i++) {
            const u = (i / 48) * Math.PI * 2;
            const px = cx + Math.sin(u * 2 + timeSec * 3.6) * rx;
            const py = cy + Math.sin(u * 3 + timeSec * 2.4) * ry;
            if (i === 0) tgt.moveTo(px, py);
            else tgt.lineTo(px, py);
          }
          tgt.stroke();
          tgt.restore();
        }

        // 4. CRT 2 (441,75,136,94): Live Amber Broadcast Monitor (`ON AIR` equalizer bars!)
        for (const tgt of [rackLiveCtx, rackEmisCtx]) {
          tgt.save();
          tgt.beginPath();
          tgt.roundRect(441, 75, 136, 94, 10);
          if (tgt === rackLiveCtx) {
            tgt.fillStyle = "#1E1207";
            tgt.fill();
          }
          tgt.clip();
          tgt.fillStyle = "#FFC45C";
          tgt.font = "bold 13px monospace";
          tgt.textAlign = "center";
          tgt.fillText(energy > 0.04 ? "ON AIR · 404" : "STAND BY", 509, 98);
          for (let b = 0; b < 6; b++) {
            const bh = 8 + (0.35 + 0.65 * Math.abs(Math.sin(timeSec * 6.8 + b * 0.95))) * (16 + drive * 32);
            tgt.fillStyle = b >= 4 ? "#FF684C" : "#FFB84D";
            tgt.fillRect(455 + b * 18, 160 - bh, 13, bh);
          }
          tgt.restore();
        }

        // 5. CRT 3 (63,223,140,92): `CH 404` 8-Band Teal-Cyan Music Spectrum!
        for (const tgt of [rackLiveCtx, rackEmisCtx]) {
          tgt.save();
          tgt.beginPath();
          tgt.roundRect(63, 223, 140, 92, 10);
          if (tgt === rackLiveCtx) {
            tgt.fillStyle = "#09181D";
            tgt.fill();
          }
          tgt.clip();
          tgt.fillStyle = "#68F5FF";
          tgt.font = "bold 12px monospace";
          tgt.fillText("CH 404", 74, 241);
          for (let b = 0; b < 8; b++) {
            const bh = 6 + (0.3 + 0.7 * Math.abs(Math.sin(timeSec * 8.2 + b * 0.8))) * (14 + drive * 42);
            tgt.fillStyle = b % 2 === 0 ? "#5CF2E6" : "#FF6CB4";
            tgt.fillRect(73 + b * 15, 307 - bh, 11, bh);
          }
          tgt.restore();
        }

        // 6. Unit 4 (239,210): Ticking `04:04:XX` VFD + Dual Swinging Analog VU Needles!
        const frames24 = String(Math.floor((timeSec * 12) % 24)).padStart(2, "0");
        for (const tgt of [rackLiveCtx, rackEmisCtx]) {
          tgt.save();
          if (tgt === rackLiveCtx) {
            tgt.fillStyle = "#171010";
            tgt.fillRect(253, 226, 138, 30);
          }
          tgt.fillStyle = "#FF6B4A";
          tgt.font = "bold 19px monospace";
          tgt.textAlign = "center";
          tgt.fillText(`04:04:${frames24}`, 322, 248);
          tgt.restore();
        }
        for (let m = 0; m < 2; m++) {
          const vx = 253 + m * 72;
          const vy = 266;
          rackEmisCtx.fillStyle = "rgba(255, 220, 142, 0.55)";
          rackEmisCtx.fillRect(vx + 2, vy + 2, 62, 40);
          const swing = -0.55 + drive * 0.95 + Math.sin(timeSec * 9.5 + m * 1.4) * (0.12 + drive * 0.22);
          rackLiveCtx.save();
          rackLiveCtx.fillStyle = "#FFE19C";
          rackLiveCtx.fillRect(vx + 6, vy + 8, 54, 30);
          rackLiveCtx.strokeStyle = INK;
          rackLiveCtx.lineWidth = 2.2;
          rackLiveCtx.beginPath();
          rackLiveCtx.moveTo(vx + 33, vy + 41);
          rackLiveCtx.lineTo(vx + 33 + Math.sin(swing) * 28, vy + 41 - Math.cos(swing) * 28);
          rackLiveCtx.stroke();
          rackLiveCtx.restore();
        }

        // 7. CRT 5 (441,223,136,92): Live Audio Oscilloscope Trace!
        for (const tgt of [rackLiveCtx, rackEmisCtx]) {
          tgt.save();
          tgt.beginPath();
          tgt.roundRect(441, 223, 136, 92, 10);
          if (tgt === rackLiveCtx) {
            tgt.fillStyle = "#0A1B19";
            tgt.fill();
          }
          tgt.clip();
          tgt.strokeStyle = "#5CF5C8";
          tgt.shadowColor = "#24FF9E";
          tgt.shadowBlur = 8;
          tgt.lineWidth = 2.8;
          tgt.beginPath();
          for (let px = 0; px <= 128; px += 4) {
            const u = px / 128;
            const env = Math.sin(u * Math.PI);
            const py = 269 + Math.sin(u * Math.PI * 6 + timeSec * 14) * (6 + drive * 24) * env;
            if (px === 0) tgt.moveTo(445 + px, py);
            else tgt.lineTo(445 + px, py);
          }
          tgt.stroke();
          tgt.restore();
        }

        rackLiveTex.needsUpdate = true;
        rackEmisTex.needsUpdate = true;

        // --- B. Stage-Left Control Booth `STUDIO 404 · ON AIR` + VU Bridge + Patch LEDs ---
        boothLiveCtx.clearRect(0, 0, 512, 512);
        boothLiveCtx.drawImage(bBase, 0, 0);
        boothEmisCtx.fillStyle = "#000000";
        boothEmisCtx.fillRect(0, 0, 512, 512);

        const onAirGlow = 0.55 + 0.45 * (0.4 + 0.6 * Math.sin(timeSec * 4.5)) * (0.5 + drive * 0.5);
        boothEmisCtx.save();
        boothEmisCtx.globalAlpha = Math.min(1, onAirGlow);
        boothEmisCtx.fillStyle = "#FF4A42";
        boothEmisCtx.fillRect(104, 40, 304, 50);
        boothEmisCtx.fillStyle = "#FFF6E8";
        boothEmisCtx.font = "bold 24px monospace";
        boothEmisCtx.textAlign = "center";
        boothEmisCtx.fillText("STUDIO 404 · ON AIR", 256, 73);
        // Warm booth window & 6 blinking console VU meters
        boothEmisCtx.globalAlpha = 0.26 + drive * 0.16;
        boothEmisCtx.fillStyle = "#FFCF7D";
        boothEmisCtx.fillRect(64, 130, 384, 148);
        for (let v = 0; v < 6; v++) {
          const level = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * 7.8 + v * 1.1));
          boothEmisCtx.globalAlpha = 0.45 + level * 0.55;
          boothEmisCtx.fillStyle = v === 5 && drive > 0.65 ? "#FF5252" : "#FFE89E";
          boothEmisCtx.fillRect(94 + v * 47, 222, 38, 16);
        }
        boothEmisCtx.restore();

        boothLiveTex.needsUpdate = true;
        boothEmisTex.needsUpdate = true;
      };
      this.syncLiveElectronics(0, 0.25, 1.0);
    }

    this.gateFold = new GateFoldRig(this.boothWingPivot, this.benchWingPivot, {
      openLeftYaw: 0.42,
      openRightYaw: -0.42,
      foldLayer: 2,
    });

    // Zone 05: Proscenium Pleated Burgundy Velvet Cardstock Curtains
    const curtainTex = createCurtainWingTexture();
    const curtainLeftPivot = new THREE.Group();
    curtainLeftPivot.position.set(-5.65, 0, -0.85);
    curtainLeftPivot.rotation.y = 0.18;
    const curtainRightPivot = new THREE.Group();
    curtainRightPivot.position.set(5.65, 0, -0.85);
    curtainRightPivot.rotation.y = -0.18;
    this.group.add(curtainLeftPivot, curtainRightPivot);

    if (curtainTex) {
      this.textures.push(curtainTex);
      for (const target of [curtainLeftPivot, curtainRightPivot]) {
        const cCard = this.extruder.createCard({
          texture: curtainTex,
          aspect: 256 / 576,
          height: 4.2,
          thickness: 0.055,
        });
        this.cards.push(cCard);
        target.add(cCard);
      }
    }
    this.curtainLeftHinge = new PopupHinge(curtainLeftPivot, { foldLayer: 3, initiallyUp: true });
    this.curtainRightHinge = new PopupHinge(curtainRightPivot, { foldLayer: 3, initiallyUp: true });

    // Draggable Frontline Rusted-Base Broadcast Boom Mic Card
    this.micPivot.position.set(-1.95, 0, 0.48);
    this.micPivot.userData.pickPropId = "broadcastMic";
    this.group.add(this.micPivot);
    const micHingeGroup = new THREE.Group();
    this.micPivot.add(micHingeGroup);

    const micTex = createBroadcastMicTexture();
    if (micTex) {
      this.textures.push(micTex);
      const micCard = this.extruder.createCard({
        texture: micTex,
        aspect: 192 / 384,
        height: 1.56,
        thickness: 0.036,
      });
      micCard.userData.frontMesh.userData.pickPropId = "broadcastMic";
      this.cards.push(micCard);
      micHingeGroup.add(micCard);
    }
    this.micHinge = new PopupHinge(micHingeGroup, { foldLayer: 4, initiallyUp: true });
  }

  update(params: {
    readonly showRiser: boolean;
    readonly riserWidth: number;
    readonly riserTopY: number;
    readonly micX: number;
    readonly micZ: number;
    readonly micScale: number;
    readonly leadActorX: number;
    readonly foldFlat: boolean;
    readonly timeSec?: number;
    readonly voiceEnergy?: number;
    readonly beatPulse?: number;
  }): void {
    const {
      showRiser,
      riserWidth,
      riserTopY,
      micX,
      micZ,
      micScale,
      leadActorX,
      foldFlat,
      timeSec = 0,
      voiceEnergy = 0,
      beatPulse = 1,
    } = params;

    if (!foldFlat && this.syncLiveElectronics) {
      const tick = Math.floor(Math.max(0, timeSec) * 16);
      if (tick !== this.lastElectroTick) {
        this.lastElectroTick = tick;
        this.syncLiveElectronics(timeSec, voiceEnergy, beatPulse);
      }
    }

    this.riserGroup.visible = showRiser && !foldFlat;
    if (showRiser) {
      this.riserGroup.scale.set(riserWidth, riserTopY / 0.28, 1);
    }

    this.blueprintMesh.visible = foldFlat || this.blueprintMat.opacity > 0.01;
    const targetBp = foldFlat ? 0.92 : 0;
    this.blueprintMat.opacity += (targetBp - this.blueprintMat.opacity) * 0.18;

    this.gateFold.sync(foldFlat);
    this.backRackHinge.setState(true, foldFlat);
    this.curtainLeftHinge.setState(true, foldFlat);
    this.curtainRightHinge.setState(true, foldFlat);
    this.micHinge.setState(true, foldFlat);

    this.micPivot.position.set(micX, 0, micZ);
    this.micPivot.scale.setScalar(micScale);
    this.pullTabRail.glideTo(leadActorX);
  }

  dispose(): void {
    this.gateFold.dispose();
    this.backRackHinge.dispose();
    this.curtainLeftHinge.dispose();
    this.curtainRightHinge.dispose();
    this.micHinge.dispose();
    this.pullTabRail.dispose();
    for (const c of this.cards) this.extruder.disposeCard(c);
    for (const t of this.textures) t.dispose();
    this.deckMesh.geometry.dispose();
    this.deckMat.dispose();
    this.blueprintMesh.geometry.dispose();
    this.blueprintMat.dispose();
  }
}
