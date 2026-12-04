/**
 * Handcrafted `xikhar/papercraft` 3D Diorama Primitives & Layered Cardstock Prints
 * for Studio 404 (100% WebGL2 + NodeBuilder safe — zero `THREE.ShaderMaterial`).
 *
 * Follows the 12 `xikhar/papercraft` material laws:
 *  - Real cardstock thickness (0.025–0.045m extruded kraft core + printed faces)
 *  - Dead-matte diffuse paper surfaces (`roughness: 0.90–0.96, metalness: 0.0`)
 *  - Layered collage prints (3–5 value steps, lit-side pale paper lip, warm drop shadow, quiet paper fibre)
 *  - Crisp dark-ink cut edges (`#221712`) + pale lit-side cut highlight (`#F7EAD3`)
 *  - Slotted cross-cards (`+` / `T`), folded theatre seats, open catwalk trusses, wheeled A-frame flat wagons
 */
import * as THREE from "three";

export type Studio404PrintKind =
  | "auditorium-concrete"
  | "lobby-checkerboard"
  | "kraft-wood"
  | "theatre-seat-back"
  | "artdeco-pilaster"
  | "artdeco-chandelier"
  | "artdeco-box-office"
  | "catwalk-truss"
  | "milk-crate"
  | "scenic-flat-moonlit"
  | "scenic-flat-studio404"
  | "standby-go-cue"
  | "prop-mirror"
  | "spark-pit-cutaway"
  | "gobo-blanket"
  | "brass-floor-pocket";

function createSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Adds quiet paper fibre grain across any Canvas2D print (never loud static noise). */
function addPaperFibre(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, count = 600): void {
  const rand = createSeededRand(seed);
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 1.5 + rand() * 3.5;
    ctx.fillStyle = i % 2 === 0 ? "rgba(34, 23, 18, 0.045)" : "rgba(255, 248, 234, 0.065)";
    ctx.fillRect(x, y, len, 1.2);
  }
}

/** Draws a layered collage card inset with a pale lit-side lip (top-left) and warm shadow (bottom-right). */
function drawPaperLayerRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  opts?: { readonly lip?: string; readonly ink?: string; readonly shadowOffset?: number },
): void {
  const so = opts?.shadowOffset ?? 3;
  ctx.fillStyle = "rgba(58, 34, 18, 0.28)";
  ctx.fillRect(x + so, y + so, w, h);

  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);

  // Pale lit-side cut lip (top & left edge)
  ctx.fillStyle = opts?.lip ?? "rgba(247, 234, 211, 0.65)";
  ctx.fillRect(x, y, w, 2);
  ctx.fillRect(x, y, 2, h);

  if (opts?.ink !== "") {
    ctx.strokeStyle = opts?.ink ?? "#221712";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }
}

export function createLayeredCardstockTexture(kind: Studio404PrintKind): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const isTall =
    kind === "scenic-flat-moonlit" ||
    kind === "scenic-flat-studio404" ||
    kind === "artdeco-pilaster" ||
    kind === "artdeco-chandelier" ||
    kind === "prop-mirror";
  const w = 256;
  const h = isTall ? 384 : 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  switch (kind) {
    case "lobby-checkerboard": {
      // 1920s Art-Deco cream marble & espresso oak checkerboard with muted brass inlay
      const tile = 32;
      for (let y = 0; y < h; y += tile) {
        for (let x = 0; x < w; x += tile) {
          const even = ((x / tile + y / tile) & 1) === 0;
          ctx.fillStyle = even ? "#DFD1B8" : "#3A3029";
          ctx.fillRect(x, y, tile, tile);
          // Subtle veined marble / wood grain
          ctx.fillStyle = even ? "rgba(182, 160, 128, 0.22)" : "rgba(220, 195, 155, 0.08)";
          ctx.fillRect(x + 4, y + 12, tile - 8, 2);
          ctx.strokeStyle = "rgba(184, 142, 78, 0.28)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
        }
      }
      break;
    }

    case "auditorium-concrete": {
      // Dark warm matte auditorium concrete — no bright foreground border!
      ctx.fillStyle = "#3E3934";
      ctx.fillRect(0, 0, w, h);
      // Subtle poured-concrete slab joints & warm aisle runner center band
      ctx.fillStyle = "#48423C";
      for (let y = 0; y < h; y += 64) {
        ctx.fillRect(0, y, w, 62);
        ctx.fillStyle = "rgba(30, 22, 18, 0.28)";
        ctx.fillRect(0, y + 62, w, 2);
        ctx.fillStyle = "#48423C";
      }
      // Subtle burgundy-and-brass woven aisle runner hint in center strip
      ctx.fillStyle = "rgba(110, 32, 38, 0.35)";
      ctx.fillRect(88, 0, 80, h);
      ctx.fillStyle = "rgba(196, 152, 86, 0.42)";
      ctx.fillRect(92, 0, 3, h);
      ctx.fillRect(161, 0, 3, h);
      break;
    }

    case "kraft-wood": {
      ctx.fillStyle = "#C89F70";
      ctx.fillRect(0, 0, w, h);
      for (let p = 0; p < 8; p++) {
        ctx.fillStyle = p % 2 === 0 ? "rgba(89, 67, 50, 0.16)" : "rgba(246, 232, 206, 0.14)";
        ctx.fillRect(0, p * 32, w, 30);
        ctx.fillStyle = "rgba(34, 23, 18, 0.2)";
        ctx.fillRect(0, p * 32 + 30, w, 2);
      }
      break;
    }

    case "theatre-seat-back": {
      // Hand-printed folded velvet theatre seat back with quilted ribs & wood frame
      ctx.fillStyle = "#5A3D2B"; // wood outer trim
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 14, 14, w - 28, h - 28, "#7B1E26", { shadowOffset: 4 });
      drawPaperLayerRect(ctx, 26, 26, w - 52, h - 52, "#922630", { shadowOffset: 3 });
      // Vertical velvet pleats
      for (let x = 44; x < w - 44; x += 26) {
        ctx.fillStyle = "rgba(42, 10, 14, 0.32)";
        ctx.fillRect(x, 30, 5, h - 60);
        ctx.fillStyle = "rgba(245, 198, 185, 0.18)";
        ctx.fillRect(x + 5, 30, 2, h - 60);
      }
      // Brass seat number medallion near top
      ctx.fillStyle = "#C99A56";
      ctx.beginPath();
      ctx.arc(w / 2, 54, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#221712";
      ctx.font = "bold 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText("404", w / 2, 59);
      break;
    }

    case "artdeco-pilaster": {
      // 1920s Art-Deco fluted cream & brass column with stepped sunburst capital
      ctx.fillStyle = "#C89F70";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 12, 12, w - 24, h - 24, "#E9DAC0", { shadowOffset: 4 });
      // Stepped Art-Deco capital at top
      drawPaperLayerRect(ctx, 18, 18, w - 36, 54, "#C99A56", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 34, 28, w - 68, 34, "#E5BD72", { shadowOffset: 2 });
      // Sunburst fan lines in capital
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 2;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2, 62);
        ctx.lineTo(w / 2 + i * 24, 26);
        ctx.stroke();
      }
      // Vertical flutes
      for (let x = 34; x < w - 34; x += 28) {
        drawPaperLayerRect(ctx, x, 82, 18, 232, "#D8C4A3", { shadowOffset: 2 });
      }
      // Stepped plinth base
      drawPaperLayerRect(ctx, 18, 322, w - 36, 46, "#3A3029", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 28, 330, w - 56, 12, "#C99A56", { shadowOffset: 2 });
      break;
    }

    case "artdeco-chandelier": {
      // Tiered geometric Art-Deco brass & warm crystal chandelier print
      ctx.fillStyle = "#C99A56";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 14, 18, w - 28, 68, "#DFB86B", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 36, 94, w - 72, 104, "#F5E2B8", { shadowOffset: 4 });
      drawPaperLayerRect(ctx, 64, 206, w - 128, 96, "#FFE6A3", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 96, 308, w - 192, 54, "#C99A56", { shadowOffset: 2 });
      // Geometric crystal ribs
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 3;
      for (let x = 52; x <= w - 52; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 96);
        ctx.lineTo(x, 196);
        ctx.stroke();
      }
      break;
    }

    case "artdeco-box-office": {
      // 1920s Art-Deco Lobby Ticket Booth with brass bars & warm backlit window
      ctx.fillStyle = "#594332";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 10, 10, w - 20, h - 20, "#6E4F38", { shadowOffset: 4 });
      // Header sign
      drawPaperLayerRect(ctx, 22, 18, w - 44, 38, "#C99A56", { shadowOffset: 3 });
      ctx.fillStyle = "#221712";
      ctx.font = "bold 18px monospace";
      ctx.textAlign = "center";
      ctx.fillText("BOX OFFICE 404", w / 2, 43);
      // Warm backlit ticket window
      drawPaperLayerRect(ctx, 28, 68, w - 56, 102, "#FFE5A8", { shadowOffset: 3 });
      // Brass Art-Deco grille bars
      ctx.fillStyle = "#C99A56";
      for (let x = 54; x <= w - 54; x += 28) {
        ctx.fillRect(x, 70, 5, 98);
      }
      // Arch talk-hole
      ctx.fillStyle = "#221712";
      ctx.beginPath();
      ctx.arc(w / 2, 138, 16, Math.PI, 0);
      ctx.fill();
      // Lower paneled counter
      drawPaperLayerRect(ctx, 22, 180, w - 44, 58, "#4A3426", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 34, 192, w - 68, 34, "#8C6342", { shadowOffset: 2 });
      break;
    }

    case "catwalk-truss": {
      // Riveted steel catwalk girder print with punched cross-braces & rivets
      ctx.fillStyle = "#3C424B";
      ctx.fillRect(0, 0, w, h);
      // Top & bottom flanges
      drawPaperLayerRect(ctx, 0, 8, w, 34, "#4C5561", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 0, h - 42, w, 34, "#4C5561", { shadowOffset: 3 });
      // Rivets along flanges
      ctx.fillStyle = "#C99A56";
      for (let x = 16; x < w; x += 32) {
        ctx.beginPath();
        ctx.arc(x, 25, 4, 0, Math.PI * 2);
        ctx.arc(x, h - 25, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Diagonal truss webbing
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 8;
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 42);
        ctx.lineTo(x + 64, h - 42);
        ctx.moveTo(x + 64, 42);
        ctx.lineTo(x, h - 42);
        ctx.stroke();
      }
      break;
    }

    case "milk-crate": {
      // Iconic cobalt-blue Studio 404 counterweight milk crate on folded cardstock
      ctx.fillStyle = "#1D4ED8";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 10, 10, w - 20, h - 20, "#2563EB", { shadowOffset: 3 });
      // Punched square lattice holes (dark shadow pockets)
      for (let gy = 30; gy < h - 30; gy += 36) {
        for (let gx = 28; gx < w - 28; gx += 36) {
          ctx.fillStyle = "#0F1E46";
          ctx.fillRect(gx, gy, 24, 24);
          ctx.strokeStyle = "#93C5FD";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(gx, gy, 24, 24);
        }
      }
      // Handle slot at top
      ctx.fillStyle = "#0F1E46";
      ctx.fillRect(78, 16, 100, 18);
      break;
    }

    case "scenic-flat-moonlit": {
      // Multi-layer hand-painted theatre night-sky flat with kraft frame & brass brads
      ctx.fillStyle = "#C89F70";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 12, 12, w - 24, h - 24, "#F5E7CE", { shadowOffset: 4 });
      drawPaperLayerRect(ctx, 24, 24, w - 48, h - 48, "#223352", { shadowOffset: 3 });
      // Layered paper clouds
      ctx.fillStyle = "#3A527A";
      ctx.beginPath();
      ctx.arc(82, 118, 28, 0, Math.PI * 2);
      ctx.arc(114, 114, 34, 0, Math.PI * 2);
      ctx.arc(146, 122, 24, 0, Math.PI * 2);
      ctx.fill();
      // Golden moon cutout
      ctx.fillStyle = "#F4CF7B";
      ctx.beginPath();
      ctx.arc(176, 86, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // 3-value stepped hills
      const hillColors = ["#2B4F3B", "#3E6B4E", "#5A8B64"];
      hillColors.forEach((col, i) => {
        const baseY = 250 + i * 32;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(24, baseY);
        ctx.quadraticCurveTo(96 + i * 18, baseY - 48, 174, baseY - 12);
        ctx.quadraticCurveTo(210, baseY - 28, w - 24, baseY - 8);
        ctx.lineTo(w - 24, h - 24);
        ctx.lineTo(24, h - 24);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#221712";
        ctx.lineWidth = 2;
        ctx.stroke();
      });
      // Brass corner brads
      ctx.fillStyle = "#C99A56";
      for (const [bx, by] of [
        [20, 20],
        [w - 20, 20],
        [20, h - 20],
        [w - 20, h - 20],
      ]) {
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "scenic-flat-studio404": {
      // Hand-painted 1979 Studio 404 Proscenium & Sunburst Poster Flat
      ctx.fillStyle = "#C89F70";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 12, 12, w - 24, h - 24, "#F5E7CE", { shadowOffset: 4 });
      drawPaperLayerRect(ctx, 24, 24, w - 48, h - 48, "#7B1E26", { shadowOffset: 3 });
      // Cream sunburst rays
      ctx.fillStyle = "#E8B966";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(w / 2, 152);
        ctx.lineTo(w / 2 + Math.cos(a) * 95, 152 + Math.sin(a) * 95);
        ctx.lineTo(w / 2 + Math.cos(a + 0.18) * 95, 152 + Math.sin(a + 0.18) * 95);
        ctx.closePath();
        ctx.fill();
      }
      // Central medallion
      ctx.fillStyle = "#F5E7CE";
      ctx.beginPath();
      ctx.arc(w / 2, 152, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#221712";
      ctx.font = "bold 24px monospace";
      ctx.textAlign = "center";
      ctx.fillText("STUDIO", w / 2, 145);
      ctx.fillText("404", w / 2, 174);
      // Lower marquee card
      drawPaperLayerRect(ctx, 42, 248, w - 84, 82, "#E6D5B8", { shadowOffset: 3 });
      ctx.fillStyle = "#7B1E26";
      ctx.font = "bold 16px monospace";
      ctx.fillText("OPENING DAY", w / 2, 282);
      ctx.fillStyle = "#221712";
      ctx.font = "bold 13px monospace";
      ctx.fillText("STAGE A · 1979", w / 2, 308);
      break;
    }

    case "standby-go-cue": {
      ctx.fillStyle = "#2B2F36";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 12, 16, w - 24, 96, "#8F1D24", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 12, 134, w - 24, 96, "#1E7A56", { shadowOffset: 3 });
      ctx.fillStyle = "#FDE68A";
      ctx.font = "bold 28px monospace";
      ctx.textAlign = "center";
      ctx.fillText("STANDBY", w / 2, 74);
      ctx.fillStyle = "#D1FAE5";
      ctx.fillText("GO", w / 2, 192);
      break;
    }

    case "prop-mirror": {
      // Cracked vintage dressing-room mirror with kraft frame & vanity bulbs
      ctx.fillStyle = "#594332";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 18, 18, w - 36, h - 36, "#B9C9D4", { shadowOffset: 4 });
      // Diagonal reflection bands
      ctx.fillStyle = "rgba(255, 250, 240, 0.45)";
      ctx.beginPath();
      ctx.moveTo(40, 20);
      ctx.lineTo(110, 20);
      ctx.lineTo(30, 190);
      ctx.lineTo(20, 140);
      ctx.closePath();
      ctx.fill();
      // Classic hairline crack
      ctx.strokeStyle = "#221712";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(190, 42);
      ctx.lineTo(148, 112);
      ctx.lineTo(164, 152);
      ctx.lineTo(110, 210);
      ctx.stroke();
      // Vanity bulbs around frame
      ctx.fillStyle = "#FFE59E";
      for (let y = 36; y <= h - 36; y += 52) {
        ctx.beginPath();
        ctx.arc(11, y, 7, 0, Math.PI * 2);
        ctx.arc(w - 11, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case "spark-pit-cutaway": {
      // Sub-stage teal laboratory visible inside the recessed Spark Pit hatch
      ctx.fillStyle = "#1E4B4C";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 14, 14, w - 28, h - 28, "#2A6664", { shadowOffset: 4 });
      // Mini workbench & glowing oscilloscope
      drawPaperLayerRect(ctx, 28, 130, 132, 76, "#8C6342", { shadowOffset: 3 });
      drawPaperLayerRect(ctx, 42, 82, 64, 48, "#222B33", { shadowOffset: 2 });
      ctx.fillStyle = "#34D399";
      ctx.fillRect(50, 92, 48, 28);
      // Coiled XLR cables
      ctx.strokeStyle = "#18181B";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(196, 178, 24, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case "gobo-blanket": {
      // Quilted moving-blanket acoustic gobo (`LOC-09` Quiet Box)
      ctx.fillStyle = "#C89F70";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 14, 14, w - 28, h - 28, "#2A3A52", { shadowOffset: 4 });
      // Diamond stitch pattern
      ctx.strokeStyle = "rgba(230, 213, 184, 0.28)";
      ctx.lineWidth = 2;
      for (let i = -h; i < w + h; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 16);
        ctx.lineTo(i + h, h - 16);
        ctx.moveTo(i + h, 16);
        ctx.lineTo(i, h - 16);
        ctx.stroke();
      }
      break;
    }

    case "brass-floor-pocket": {
      ctx.fillStyle = "#B88A44";
      ctx.fillRect(0, 0, w, h);
      drawPaperLayerRect(ctx, 14, 14, w - 28, h - 28, "#C99A56", { shadowOffset: 3 });
      // Recessed finger pull & XLR port label
      drawPaperLayerRect(ctx, 88, 176, 80, 32, "#6E4F24", { shadowOffset: 2 });
      ctx.fillStyle = "#221712";
      ctx.font = "bold 20px monospace";
      ctx.textAlign = "center";
      ctx.fillText("XLR / TRS", w / 2, 112);
      ctx.font = "bold 14px monospace";
      ctx.fillText("POCKET 404", w / 2, 142);
      break;
    }
  }

  addPaperFibre(ctx, w, h, kind.length * 1973 + w, isTall ? 850 : 600);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface PapercraftTracker {
  trackGeo<T extends THREE.BufferGeometry>(g: T): T;
  trackMat<T extends THREE.Material>(m: T): T;
}

/**
 * Builds a real thick die-cut cardstock piece from a 2D `THREE.Shape`:
 * front/back printed material + warm kraft cut-edge core + crisp dark-ink outline.
 */
export function createDieCutCard(
  shape: THREE.Shape,
  thickness: number,
  faceMat: THREE.Material,
  edgeMat: THREE.Material,
  inkEdgeMat: THREE.LineBasicMaterial,
  tracker: PapercraftTracker,
  name: string,
): THREE.Mesh {
  const geo = tracker.trackGeo(
    new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 10,
    }),
  );
  // Center thickness along Z and normalize planar UVs to [0..1]
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb) {
    const spanX = Math.max(0.001, bb.max.x - bb.min.x);
    const spanY = Math.max(0.001, bb.max.y - bb.min.y);
    const uv = geo.getAttribute("uv");
    const pos = geo.getAttribute("position");
    if (uv && pos) {
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) - bb.min.x) / spanX, (pos.getY(i) - bb.min.y) / spanY);
      }
      uv.needsUpdate = true;
    }
  }

  const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const edges = tracker.trackGeo(new THREE.EdgesGeometry(geo, 28));
  mesh.add(new THREE.LineSegments(edges, inkEdgeMat));
  return mesh;
}

/**
 * Creates a rounded scalloped theatre seatback 2D silhouette (`xikhar/papercraft` chunky convex lobes).
 */
export function makeScallopedSeatBackShape(w: number, h: number): THREE.Shape {
  const hw = w * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw, h * 0.72);
  s.quadraticCurveTo(hw, h, 0, h);
  s.quadraticCurveTo(-hw, h, -hw, h * 0.72);
  s.closePath();
  return s;
}

/**
 * Creates an individual handcrafted folded cardstock theatre seat:
 * scalloped die-cut velvet backrest + folded horizontal cushion + twin wooden armrest panels.
 */
export function createFoldedTheatreSeat(params: {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly seatBackMat: THREE.Material;
  readonly cushionMat: THREE.Material;
  readonly woodMat: THREE.Material;
  readonly kraftEdgeMat: THREE.Material;
  readonly brassMat: THREE.Material;
  readonly inkEdgeMat: THREE.LineBasicMaterial;
  readonly isAisleEnd: boolean;
  readonly tracker: PapercraftTracker;
  readonly name: string;
}): THREE.Group {
  const { width, height, depth, seatBackMat, cushionMat, woodMat, kraftEdgeMat, brassMat, inkEdgeMat, isAisleEnd, tracker, name } =
    params;
  const seat = new THREE.Group();
  seat.name = name;

  // 1. Scalloped die-cut backrest tilted gently backward (-8 deg)
  const backShape = makeScallopedSeatBackShape(width * 0.9, height);
  const backMesh = createDieCutCard(backShape, 0.04, seatBackMat, kraftEdgeMat, inkEdgeMat, tracker, `${name}-back`);
  backMesh.position.set(0, 0.14, depth * 0.34);
  backMesh.rotation.x = -0.14;
  seat.add(backMesh);

  // 2. Folded seat cushion
  const cushionGeo = tracker.trackGeo(new THREE.BoxGeometry(width * 0.86, 0.09, depth * 0.62));
  const cushion = new THREE.Mesh(cushionGeo, cushionMat);
  cushion.position.set(0, 0.24, -depth * 0.02);
  cushion.castShadow = true;
  cushion.receiveShadow = true;
  cushion.add(new THREE.LineSegments(tracker.trackGeo(new THREE.EdgesGeometry(cushionGeo)), inkEdgeMat));
  seat.add(cushion);

  // 3. Twin folded timber cardstock armrests / stanchion sides
  const armGeo = tracker.trackGeo(new THREE.BoxGeometry(0.055, 0.42, depth * 0.68));
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(armGeo, woodMat);
    arm.position.set(side * (width * 0.47), 0.21, 0);
    arm.castShadow = true;
    arm.receiveShadow = true;
    arm.add(new THREE.LineSegments(tracker.trackGeo(new THREE.EdgesGeometry(armGeo)), inkEdgeMat));
    seat.add(arm);
  }

  // 4. Brass Art-Deco medallion on aisle-end armrest
  if (isAisleEnd) {
    const medGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10));
    const med = new THREE.Mesh(medGeo, brassMat);
    med.rotation.z = Math.PI * 0.5;
    med.position.set(width * 0.51, 0.32, -depth * 0.12);
    seat.add(med);
  }

  return seat;
}

/**
 * Creates a slotted double-cross 1920s Art-Deco cardstock chandelier (`structures.md` Section 3).
 * Two stepped silhouettes slotted at 90 deg (+ 24 deg yaw) with glowing 2700K bulb prisms.
 */
export function createArtDecoChandelier(params: {
  readonly faceMat: THREE.Material;
  readonly edgeMat: THREE.Material;
  readonly glowMat: THREE.Material;
  readonly brassMat: THREE.Material;
  readonly inkEdgeMat: THREE.LineBasicMaterial;
  readonly tracker: PapercraftTracker;
  readonly name: string;
}): THREE.Group {
  const { faceMat, edgeMat, glowMat, brassMat, inkEdgeMat, tracker, name } = params;
  const g = new THREE.Group();
  g.name = name;

  // Stepped 1920s Art-Deco silhouette
  const s = new THREE.Shape();
  s.moveTo(-0.18, 0.0);
  s.lineTo(0.18, 0.0);
  s.lineTo(0.28, 0.16);
  s.lineTo(0.56, 0.16);
  s.lineTo(0.68, 0.46);
  s.lineTo(0.46, 0.46);
  s.lineTo(0.46, 0.68);
  s.lineTo(-0.46, 0.68);
  s.lineTo(-0.46, 0.46);
  s.lineTo(-0.68, 0.46);
  s.lineTo(-0.56, 0.16);
  s.lineTo(-0.28, 0.16);
  s.closePath();

  const cardA = createDieCutCard(s, 0.03, faceMat, edgeMat, inkEdgeMat, tracker, `${name}-plane-a`);
  cardA.rotation.y = 0.42; // ~24 deg off-axis (`xikhar/papercraft`)
  g.add(cardA);

  const cardB = createDieCutCard(s, 0.03, faceMat, edgeMat, inkEdgeMat, tracker, `${name}-plane-b`);
  cardB.rotation.y = 0.42 + Math.PI * 0.5;
  g.add(cardB);

  // Slim brass suspension stem
  const stemGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.38, 8));
  const stem = new THREE.Mesh(stemGeo, brassMat);
  stem.position.set(0, 0.85, 0);
  g.add(stem);

  // 6 glowing warm Art-Deco bulb prisms around the crown
  const bulbGeo = tracker.trackGeo(new THREE.OctahedronGeometry(0.075, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.42;
    const bulb = new THREE.Mesh(bulbGeo, glowMat);
    bulb.position.set(Math.cos(a) * 0.54, 0.48, Math.sin(a) * 0.54);
    g.add(bulb);
  }

  return g;
}

/**
 * Creates a wheeled A-frame cardstock scenic flat wagon (`ACT-03` Scene Dock).
 */
export function createWheeledFlatWagon(params: {
  readonly id: string;
  readonly flatMat: THREE.Material;
  readonly kraftMat: THREE.Material;
  readonly timberMat: THREE.Material;
  readonly steelMat: THREE.Material;
  readonly inkEdgeMat: THREE.LineBasicMaterial;
  readonly tracker: PapercraftTracker;
}): THREE.Group {
  const { id, flatMat, kraftMat, timberMat, steelMat, inkEdgeMat, tracker } = params;
  const wagon = new THREE.Group();
  wagon.name = id;

  // 1. 4 die-cut spoked caster wheels
  const wheelGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 12));
  for (const [wx, wz] of [
    [-0.32, -0.36],
    [0.32, -0.36],
    [-0.32, 0.36],
    [0.32, 0.36],
  ] as const) {
    const wheel = new THREE.Mesh(wheelGeo, steelMat);
    wheel.rotation.z = Math.PI * 0.5;
    wheel.position.set(wx, 0.085, wz);
    wheel.castShadow = true;
    wagon.add(wheel);
  }

  // 2. Scarred timber deck plank
  const baseGeo = tracker.trackGeo(new THREE.BoxGeometry(0.84, 0.08, 0.96));
  const base = new THREE.Mesh(baseGeo, timberMat);
  base.position.set(0, 0.16, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  base.add(new THREE.LineSegments(tracker.trackGeo(new THREE.EdgesGeometry(baseGeo)), inkEdgeMat));
  wagon.add(base);

  // 3. Triangular A-frame kraft cardboard side buttresses (front & back)
  const aShape = new THREE.Shape();
  aShape.moveTo(-0.34, 0);
  aShape.lineTo(0.34, 0);
  aShape.lineTo(0.08, 1.35);
  aShape.lineTo(-0.08, 1.35);
  aShape.closePath();
  // Cut triangular window hole inside A-frame so it reads as open hand-cut cardstock!
  const hole = new THREE.Path();
  hole.moveTo(-0.18, 0.18);
  hole.lineTo(0.18, 0.18);
  hole.lineTo(0.0, 0.95);
  hole.closePath();
  aShape.holes.push(hole);

  for (const az of [-0.42, 0.42] as const) {
    const brace = createDieCutCard(aShape, 0.03, kraftMat, kraftMat, inkEdgeMat, tracker, `${id}-aframe-${az}`);
    brace.position.set(0, 0.2, az);
    wagon.add(brace);
  }

  // 4. Tall painted scenic flat slotted into the A-frame
  const flatGeo = tracker.trackGeo(new THREE.BoxGeometry(0.07, 1.88, 0.92));
  const flat = new THREE.Mesh(flatGeo, [flatMat, flatMat, kraftMat, kraftMat, kraftMat, kraftMat]);
  flat.name = `${id}-flat`;
  flat.position.set(0, 1.14, 0);
  flat.castShadow = true;
  flat.receiveShadow = true;
  flat.add(new THREE.LineSegments(tracker.trackGeo(new THREE.EdgesGeometry(flatGeo)), inkEdgeMat));
  wagon.add(flat);

  return wagon;
}
