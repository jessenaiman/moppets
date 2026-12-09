/**
 * Procedural `paperkit-2d.js` paint callbacks & arch outline builders (`<120 LOC`).
 */
import { shade } from "../../../.agents/skills/papercraft/assets/lib/paperkit-2d.js";

export type PaperPaintFn = (P: any) => void;
const INK_DARK = "#2c1e16";

export const centeredRect = (w: number, h: number): [number, number][] => [
  [-w * 0.5, -h * 0.5],
  [w * 0.5, -h * 0.5],
  [w * 0.5, h * 0.5],
  [-w * 0.5, h * 0.5],
];

export const archWallOutline = (
  w: number,
  h: number,
  openings: readonly { readonly x0: number; readonly x1: number; readonly h: number }[],
): [number, number][] => {
  const sorted = [...openings].sort((a, b) => a.x0 - b.x0);
  const pts: [number, number][] = [[-w * 0.5, 0]];
  for (const op of sorted) pts.push([op.x0, 0], [op.x0, op.h], [op.x1, op.h], [op.x1, 0]);
  pts.push([w * 0.5, 0], [w * 0.5, h], [-w * 0.5, h]);
  return pts;
};

export const paintMainStageFloor = (): PaperPaintFn => (P) => {
  P.fill("#434b53");
  P.felt(0.75);
  const { x0, y0, y1, w, h } = P.box;
  const mx = (xm: number) => x0 + ((xm + 5.55) / 11.1) * w;
  const my = (zm: number) => y0 + ((5.05 - zm) / 11.15) * h;
  P.draw((c: CanvasRenderingContext2D) => {
    c.strokeStyle = "rgba(24, 28, 32, 0.34)";
    c.lineWidth = 0.03;
    for (let px = -4.8; px <= 4.8; px += 0.96) {
      c.beginPath(); c.moveTo(mx(px), y0); c.lineTo(mx(px), y1); c.stroke();
    }
    c.strokeStyle = "rgba(245, 236, 214, 0.26)";
    c.lineWidth = 0.04;
    c.setLineDash([0.24, 0.18]);
    c.strokeRect(mx(-4.5), my(4.75), mx(4.5) - mx(-4.5), my(-4.75) - my(4.75));
    c.setLineDash([]);
    c.strokeStyle = "#e8be5d";
    c.lineWidth = 0.085;
    for (const gx of [-4.5, -2.2, 0, 2.2, 4.5]) {
      for (const gz of [-4.5, -1.6, 1.2, 4.4]) {
        if (Math.abs(gx) === 2.2 && Math.abs(gz) === 4.5) continue;
        const px = mx(gx), py = my(gz);
        c.beginPath();
        c.moveTo(px, py + (gz <= 0 ? -0.26 : 0.26));
        c.lineTo(px, py);
        c.lineTo(px + (gx <= 0 ? 0.26 : -0.26), py);
        c.stroke();
      }
    }
    c.strokeStyle = INK_DARK;
    c.lineWidth = 0.055;
    c.beginPath();
    c.moveTo(mx(1.4), my(4.6));
    c.bezierCurveTo(mx(2.4), my(3.8), mx(3.3), my(4.4), mx(4.8), my(2.9));
    c.stroke();
  });
  P.innerShade("#21262b", { alpha: 0.24, blurPx: 12 });
};

export const paintWoodPlanks = (baseHex: string, plankCount = 7): PaperPaintFn => (P) => {
  P.fill(baseHex);
  P.felt(0.75);
  const { x0, x1, y0, w, h } = P.box;
  P.draw((c: CanvasRenderingContext2D) => {
    const step = h / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const py = y0 + i * step;
      c.fillStyle = shade(baseHex, i % 2 === 0 ? 0.04 : -0.05);
      c.fillRect(x0, py, w, step * 0.92);
      c.strokeStyle = "rgba(44, 30, 22, 0.42)";
      c.lineWidth = Math.max(0.012, h * 0.008);
      c.beginPath(); c.moveTo(x0, py + step * 0.95); c.lineTo(x1, py + step * 0.95); c.stroke();
    }
  });
  P.innerShade("#3a2210", { alpha: 0.18, blurPx: 8 });
};

export const paintAuditoriumCarpet = (): PaperPaintFn => (P) => {
  P.fill("#362c28");
  P.felt(0.75);
  const { x0, y0, w, h } = P.box;
  P.layer([[x0 + w * 0.41, y0], [x0 + w * 0.59, y0], [x0 + w * 0.59, y0 + h], [x0 + w * 0.41, y0 + h]], "#7c2d2a", { lip: 0.4, shadow: 0.4 });
  P.draw((c: CanvasRenderingContext2D) => { c.strokeStyle = "#d4a85c"; c.lineWidth = 0.05; c.strokeRect(x0 + w * 0.415, y0, w * 0.17, h); });
};

export const paintCardboardWall = (baseHex: string, accentHex: string): PaperPaintFn => (P) => {
  P.fill(baseHex);
  P.felt(0.8);
  const { x0, x1, y0, y1, w, h } = P.box;
  P.layer([[x0 + w * 0.02, y0 + h * 0.06], [x1 - w * 0.02, y0 + h * 0.06], [x1 - w * 0.02, y0 + h * 0.24], [x0 + w * 0.02, y0 + h * 0.24]], shade(baseHex, -0.14), { lip: 0.4, shadow: 0.5 });
  P.draw((c: CanvasRenderingContext2D) => {
    c.strokeStyle = accentHex;
    c.lineWidth = Math.max(0.014, h * 0.012);
    c.strokeRect(x0 + w * 0.03, y0 + h * 0.08, w * 0.94, h * 0.84);
  });
  P.innerShade("#352010", { alpha: 0.22, blurPx: 10 });
};

export const paintCurtainWing = (): PaperPaintFn => (P) => {
  P.fill("#8c2d2b");
  P.felt(0.75);
  const { x0, y0, w, h } = P.box;
  for (let i = 0; i < 4; i++) {
    const fx = x0 + (i + 0.12) * (w / 4);
    P.layer([[fx, y0 + h * 0.04], [fx + w / 5, y0 + h * 0.04], [fx + w / 5, y0 + h * 0.96], [fx, y0 + h * 0.96]], i % 2 === 0 ? "#9e3836" : "#70201f", { lip: 0.4, shadow: 0.5 });
  }
  P.innerShade("#2c1210", { alpha: 0.28, blurPx: 10 });
};

export const paintRiserFront = (): PaperPaintFn => (P) => {
  P.fill("#8a6443");
  P.felt(0.75);
  const { x0, y0, w, h } = P.box;
  P.draw((c: CanvasRenderingContext2D) => {
    c.fillStyle = "#e2b857"; c.fillRect(x0 + w * 0.56, y0 + h * 0.16, w * 0.36, h * 0.68);
    c.strokeStyle = INK_DARK; c.lineWidth = 0.015; c.strokeRect(x0 + w * 0.56, y0 + h * 0.16, w * 0.36, h * 0.68);
    c.fillStyle = INK_DARK; c.font = `bold ${Math.max(0.06, h * 0.24)}px monospace`;
    c.save(); c.translate(x0 + w * 0.59, y0 + h * 0.42); c.scale(1, -1); c.fillText("RISER · 404", 0, 0); c.restore();
  });
};

export const paintCrtFace = (): PaperPaintFn => (P) => {
  P.fill("#3b352e");
  P.felt(0.75);
  const { x0, y0, w, h } = P.box;
  for (let row = 0; row < 2; row++) {
    const ry = y0 + h * (0.08 + row * 0.46), rh = h * 0.38;
    P.layer([[x0 + w * 0.08, ry], [x0 + w * 0.92, ry], [x0 + w * 0.92, ry + rh], [x0 + w * 0.08, ry + rh]], "#c9bca4", { lip: 0.4, shadow: 0.4 });
    P.glow((g: CanvasRenderingContext2D) => g.fillRect(x0 + w * 0.16, ry + rh * 0.16, w * 0.56, rh * 0.68));
    P.draw((c: CanvasRenderingContext2D) => { c.fillStyle = row === 0 ? "#3f635e" : "#5e4c36"; c.fillRect(x0 + w * 0.16, ry + rh * 0.16, w * 0.56, rh * 0.68); });
  }
};

export const paintBoothConsoleDeck = (): PaperPaintFn => (P) => {
  P.fill("#3a4249");
  P.felt(0.75);
  const { x0, y0, w, h } = P.box;
  P.draw((c: CanvasRenderingContext2D) => {
    c.fillStyle = "#d9c7a6"; c.fillRect(x0 + w * 0.06, y0 + h * 0.7, w * 0.88, h * 0.2);
    for (let i = 0; i < 10; i++) {
      const fx = x0 + w * (0.09 + i * 0.085);
      c.fillStyle = "#1c1c1c"; c.fillRect(fx, y0 + h * 0.14, w * 0.025, h * 0.48);
      c.fillStyle = i % 2 === 0 ? "#d96b43" : "#e5c16c"; c.fillRect(fx - 0.015, y0 + h * (0.22 + (i % 3) * 0.1), w * 0.055, h * 0.08);
    }
  });
};
